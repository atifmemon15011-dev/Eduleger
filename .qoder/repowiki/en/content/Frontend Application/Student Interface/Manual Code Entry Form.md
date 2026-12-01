# Manual Code Entry Form

<cite>
**Referenced Files in This Document**   
- [CodeEntryForm.jsx](file://frontend/src/components/student/CodeEntryForm.jsx)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [QrScannerCard.jsx](file://frontend/src/components/student/QrScannerCard.jsx)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
- [attendance.py](file://backend/app/api/attendance.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
This document explains the manual code entry form used when a student cannot scan the instructor’s live QR code. The component captures a six-digit numeric code displayed on the projector, validates it locally, and submits it through the same attendance workflow as QR scanning. It is designed to be mobile-friendly, accessible, and resilient to common user input mistakes.

The manual entry path is a fallback: students first attempt QR scanning; if that fails or is unavailable, they can switch to typing the code. Both paths ultimately call the backend attendance endpoint, which verifies identity, session state, rotating codes, device binding, and on-chain locking.

## Project Structure
The manual code entry feature spans the student-facing React UI and the backend attendance API:

```mermaid
graph TB
subgraph "Frontend"
StudentPage["StudentPage.jsx<br/>Attendance flow controller"]
QrScanner["QrScannerCard.jsx<br/>QR scanning UI"]
CodeEntry["CodeEntryForm.jsx<br/>Manual code entry UI"]
Messages["attendanceMessages.js<br/>Human-readable error mapping"]
end
subgraph "Backend"
AttendanceApi["attendance.py<br/>POST /attendance/scan"]
AttendanceCode["attendance_code.py<br/>Rolling 6-digit code logic"]
end
StudentPage --> QrScanner
StudentPage --> CodeEntry
QrScanner --> AttendanceApi
CodeEntry --> AttendanceApi
AttendanceApi --> AttendanceCode
CodeEntry --> Messages
QrScanner --> Messages
```

**Diagram sources**
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [CodeEntryForm.jsx:1-67](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L67)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

**Section sources**
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [CodeEntryForm.jsx:1-67](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L67)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

## Core Components
- **CodeEntryForm**: A small React form that accepts exactly six digits, groups them for readability, disables submission until complete, and forwards the raw digit string to its parent.
- **StudentPage**: Controls the overall attendance flow, switches between QR scanning and manual code entry, manages verification tokens, submission state, and error display.
- **QrScannerCard**: The primary QR-scanning interface; it exposes an “Enter code instead” action that activates the manual entry form.
- **attendanceMessages**: Maps structured backend errors to friendly messages shown in banners.
- **attendance.py**: Backend endpoint handling both QR and manual code submissions, including code-only resolution and rate limiting.
- **attendance_code.py**: Implements the rolling six-digit code derivation, matching, brute-force protection, and code-only session lookup.

**Section sources**
- [CodeEntryForm.jsx:1-67](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L67)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

## Architecture Overview
The manual code entry form does not directly call the backend itself. Instead, it participates in the student attendance flow controlled by `StudentPage`. When the user types the code and submits, `StudentPage` sends the attendance request using the existing verification token and device context. The backend then resolves the code to a live session and performs the full attendance check-in.

```mermaid
sequenceDiagram
participant User as "Student"
participant Page as "StudentPage.jsx"
participant Form as "CodeEntryForm.jsx"
participant Api as "attendance.py"
participant CodeSvc as "attendance_code.py"
User->>Form : "Type 6-digit code"
Form->>Form : "Validate length and digits"
User->>Form : "Submit"
Form->>Page : "onSubmit(digits)"
Page->>Api : "POST /attendance/scan with numeric_code"
Api->>CodeSvc : "sessions_showing(numeric_code)"
CodeSvc-->>Api : "Matching session or none"
Api->>Api : "Verify token, session, device, on-chain lock"
Api-->>Page : "locked result or structured error"
Page-->>User : "Success banner or StatusBanner error"
```

**Diagram sources**
- [CodeEntryForm.jsx:18-25](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L25)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:136-155](file://backend/app/services/attendance_code.py#L136-L155)

## Detailed Component Analysis

### CodeEntryForm Implementation
`CodeEntryForm` is a focused presentation component:

- **State**: Holds the raw digit string and derives whether the form is complete.
- **Input validation**:
  - Only digits are accepted; non-digits are removed on change.
  - Input is limited to six characters plus one extra slot for the space used for grouping.
  - Submission is disabled until exactly six digits are entered.
- **Display formatting**:
  - Digits are grouped as three spaces three for easier reading against a projector.
- **Submission behavior**:
  - Prevents default form submission.
  - Calls `onSubmit` only when the code is complete and the parent is not busy.
- **Fallback navigation**:
  - Provides a button to return to QR scanning via `onCancel`.
- **Disabled state**:
  - Disables the input and fallback button while the parent is processing.

```mermaid
flowchart TD
Start(["Render CodeEntryForm"]) --> Label["Show label for 6-digit code"]
Label --> Input["Numeric input with grouping"]
Input --> Change["Filter non-digits and limit to 6 digits"]
Change --> Complete{"Exactly 6 digits?"}
Complete --> |No| DisableSubmit["Disable Submit"]
Complete --> |Yes| EnableSubmit["Enable Submit"]
DisableSubmit --> SubmitEvent["User presses Submit"]
EnableSubmit --> SubmitEvent
SubmitEvent --> BusyCheck{"Parent busy?"}
BusyCheck --> |Yes| Ignore["Ignore submit"]
BusyCheck --> |No| CallSubmit["Call onSubmit(digits)"]
CallSubmit --> End(["Flow continues in parent"])
Ignore --> End
```

**Diagram sources**
- [CodeEntryForm.jsx:6-25](file://frontend/src/components/student/CodeEntryForm.jsx#L6-L25)
- [CodeEntryForm.jsx:27-55](file://frontend/src/components/student/CodeEntryForm.jsx#L27-L55)

**Section sources**
- [CodeEntryForm.jsx:6-25](file://frontend/src/components/student/CodeEntryForm.jsx#L6-L25)
- [CodeEntryForm.jsx:27-55](file://frontend/src/components/student/CodeEntryForm.jsx#L27-L55)

### Input Validation and Code Format Verification
Client-side validation ensures:

- Only numeric characters are stored.
- The maximum useful length is six digits.
- The form visually groups digits as `123 456`, improving readability without changing the submitted value.
- The submit button remains disabled until the exact required length is reached.

Backend-side verification normalizes and compares the code:

- The backend accepts integers or strings.
- Invalid lengths or non-numeric values are rejected.
- The submitted code is compared in constant time against the current session code derived from HMAC-SHA256 of the secret key and session nonce.
- For code-only submissions, the backend finds the live session currently showing that code.

```mermaid
flowchart TD
ClientInput["Client receives keystroke"] --> Filter["Remove non-digits"]
Filter --> Limit["Limit to 6 digits"]
Limit --> Display["Display grouped format"]
Display --> Submit["Submit raw digits"]
Submit --> BackendNormalize["Normalize submitted code"]
BackendNormalize --> ValidFormat{"Valid 6-digit format?"}
ValidFormat --> |No| Reject["Reject as invalid"]
ValidFormat --> |Yes| Compare["Compare with current session code"]
Compare --> Match{"Matches current code?"}
Match --> |No| WrongCode["Record wrong attempt and reject"]
Match --> |Yes| Proceed["Proceed to session/device/on-chain checks"]
```

**Diagram sources**
- [CodeEntryForm.jsx:8-11](file://frontend/src/components/student/CodeEntryForm.jsx#L8-L11)
- [CodeEntryForm.jsx:40-51](file://frontend/src/components/student/CodeEntryForm.jsx#L40-L51)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [attendance_code.py:115-125](file://backend/app/services/attendance_code.py#L115-L125)

**Section sources**
- [CodeEntryForm.jsx:8-11](file://frontend/src/components/student/CodeEntryForm.jsx#L8-L11)
- [CodeEntryForm.jsx:40-51](file://frontend/src/components/student/CodeEntryForm.jsx#L40-L51)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [attendance_code.py:115-125](file://backend/app/services/attendance_code.py#L115-L125)

### Submission Handling and Integration with Attendance Workflow
The manual code entry form delegates submission to `StudentPage`:

1. The student enters the code.
2. `CodeEntryForm` calls `onSubmit` with the raw six-digit string.
3. `StudentPage` is already in the scanner step after successful face verification and has a valid verification token.
4. `StudentPage` sends the attendance request with `numeric_code` instead of a QR nonce.
5. The backend resolves the code to a live session and runs the full attendance pipeline.

```mermaid
sequenceDiagram
participant Form as "CodeEntryForm"
participant Page as "StudentPage"
participant Api as "attendance.py"
Form->>Page : "onSubmit(digits)"
Page->>Page : "Use existing verification token and device context"
Page->>Api : "POST /attendance/scan { numeric_code }"
Api-->>Page : "locked or error"
Page->>Page : "Update success/error state"
```

**Diagram sources**
- [CodeEntryForm.jsx:18-25](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L25)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:167-227](file://backend/app/api/attendance.py#L167-L227)

**Section sources**
- [CodeEntryForm.jsx:18-25](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L25)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:167-227](file://backend/app/api/attendance.py#L167-L227)

### Fallback Attendance Mechanism When QR Scanning Is Unavailable
The QR scanner is the preferred method because it carries both `session_id` and `nonce`. If scanning fails due to camera issues, lighting, rotation lag, or user preference, the UI offers manual entry:

- `QrScannerCard` displays an “Enter code instead” option.
- `StudentPage` toggles into code mode and renders `CodeEntryForm`.
- The manual path uses the same verification token and device context.
- The backend supports code-only submissions by resolving the code to the live session currently displaying it.

```mermaid
flowchart TD
Start(["Student opens Mark Attendance"]) --> Camera["Start camera and QR scan"]
Camera --> ScanOk{"QR scanned successfully?"}
ScanOk --> |Yes| SubmitScan["Submit QR payload"]
ScanOk --> |No| ShowManual["Show Enter code instead"]
ShowManual --> ManualMode["Render CodeEntryForm"]
ManualMode --> TypeCode["Type 6-digit code"]
TypeCode --> SubmitCode["Submit numeric_code"]
SubmitScan --> Backend["attendance.py handles scan"]
SubmitCode --> Backend
Backend --> Result["Locked or error"]
```

**Diagram sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:250-255](file://backend/app/api/attendance.py#L250-L255)

**Section sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:250-255](file://backend/app/api/attendance.py#L250-L255)

### Error Handling for Invalid Codes
Error handling occurs at multiple layers:

- **Client-side**: The form prevents submission until six digits are entered.
- **Backend code resolution**:
  - No matching live session: returns a code mismatch error.
  - Multiple sessions show the same code: returns an ambiguous code conflict.
  - Too many wrong code-only attempts: returns a rate-limit response.
- **Backend session code comparison**:
  - Wrong or expired code: records a wrong attempt and returns a mismatch error.
  - Session ended or inactive: returns lifecycle errors.
- **UI feedback**:
  - Errors are passed back to `StudentPage` and rendered through `StatusBanner`.
  - Human-readable text comes from `attendanceMessages.describeApiError`.

```mermaid
flowchart TD
Submit["Submit numeric_code"] --> Resolve["Resolve code to session"]
Resolve --> NoMatch{"No live session shows code?"}
NoMatch --> |Yes| Mismatch["code_mismatch"]
NoMatch --> |No| Ambiguous{"Multiple sessions match?"}
Ambiguous --> |Yes| Conflict["ambiguous_code"]
Ambiguous --> |No| RateLimit{"Too many wrong code-only attempts?"}
RateLimit --> |Yes| Throttle["too_many_attempts"]
RateLimit --> |No| Compare["Compare with current session code"]
Compare --> Wrong{"Wrong or expired?"}
Wrong --> |Yes| RecordWrong["Record wrong attempt + code_mismatch"]
Wrong --> |No| Continue["Continue to device and on-chain checks"]
```

**Diagram sources**
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [attendance.py:278-311](file://backend/app/api/attendance.py#L278-L311)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [attendanceMessages.js:32-45](file://frontend/src/lib/attendanceMessages.js#L32-L45)

**Section sources**
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [attendance.py:278-311](file://backend/app/api/attendance.py#L278-L311)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [attendanceMessages.js:32-45](file://frontend/src/lib/attendanceMessages.js#L32-L45)

### User Feedback Mechanisms
Feedback is layered:

- **Immediate input feedback**:
  - Numeric keyboard on mobile devices.
  - Grouped digit display.
  - Disabled submit until complete.
- **Busy state feedback**:
  - Parent controls disable the form during submission.
  - The QR scanner also pauses decoding while submission is in flight.
- **Error feedback**:
  - Errors are wrapped in a `StatusBanner`.
  - `describeApiError` converts structured backend errors into readable messages.
- **Success feedback**:
  - Successful attendance locking is handled by the parent flow and typically results in a success state rather than inline form output.

```mermaid
classDiagram
class CodeEntryForm {
+busy
+error
+onSubmit(digits)
+onCancel()
}
class StudentPage {
+step
+token
+submitBusy
+flowError
+handleCode(digits)
}
class QrScannerCard {
+busy
+error
+onScan(payload)
+onCancel()
}
class StatusBanner {
+tone
+title
+detail
}
class AttendanceMessages {
+describeApiError(error)
}
CodeEntryForm --> StudentPage : "calls onSubmit/onCancel"
QrScannerCard --> StudentPage : "calls onScan/onCancel"
CodeEntryForm --> StatusBanner : "displays error"
QrScannerCard --> StatusBanner : "displays error"
CodeEntryForm --> AttendanceMessages : "describes API error"
QrScannerCard --> AttendanceMessages : "describes API error"
```

**Diagram sources**
- [CodeEntryForm.jsx:18-67](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L67)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [QrScannerCard.jsx:97-189](file://frontend/src/components/student/QrScannerCard.jsx#L97-L189)
- [attendanceMessages.js:101-111](file://frontend/src/lib/attendanceMessages.js#L101-L111)

**Section sources**
- [CodeEntryForm.jsx:18-67](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L67)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [QrScannerCard.jsx:97-189](file://frontend/src/components/student/QrScannerCard.jsx#L97-L189)
- [attendanceMessages.js:101-111](file://frontend/src/lib/attendanceMessages.js#L101-L111)

### Accessibility Features and Keyboard Navigation Support
Accessibility characteristics of the manual code entry form include:

- **Label association**: The input has an explicit `id` and associated label, improving screen reader context.
- **Semantic form structure**: The component renders a `<form>` with a submit handler, allowing standard form submission behavior.
- **Focus management**: The input is auto-focused when rendered, reducing steps for keyboard users.
- **ARIA considerations**:
  - The input uses `inputMode="numeric"` for mobile keyboards.
  - `autoComplete="one-time-code"` may assist password managers and accessibility tools.
  - The fallback button is a native `<button type="button">`, avoiding accidental form submission.
- **Keyboard interaction**:
  - Users can tab to the input and submit button.
  - Pressing Enter submits the form when the code is complete.
  - The parent page provides keyboard navigation for tabs elsewhere, but the manual form itself relies on standard HTML form behavior.

Mobile-friendly input patterns include:

- Numeric-only filtering.
- Mobile numeric keyboard hint.
- Large, centered monospace digits for easy reading.
- Placeholder example showing the expected grouped format.

**Section sources**
- [CodeEntryForm.jsx:27-65](file://frontend/src/components/student/CodeEntryForm.jsx#L27-L65)

## Dependency Analysis
The manual code entry feature depends on several components and services:

- **Component dependencies**:
  - `Button` for submit and fallback actions.
  - `StatusBanner` for error display.
  - `attendanceMessages.describeApiError` for human-readable error text.
- **Parent integration**:
  - `StudentPage` owns the attendance flow state and passes props to `CodeEntryForm`.
- **Backend dependencies**:
  - `attendance.py` handles the `/attendance/scan` endpoint.
  - `attendance_code.py` implements code derivation, matching, and brute-force protection.

```mermaid
graph LR
CodeEntry["CodeEntryForm.jsx"] --> Button["ui/Button.jsx"]
CodeEntry --> Banner["ui/StatusBanner.jsx"]
CodeEntry --> Messages["attendanceMessages.js"]
CodeEntry --> StudentPage["StudentPage.jsx"]
StudentPage --> AttendanceApi["attendance.py"]
AttendanceApi --> AttendanceCode["attendance_code.py"]
```

**Diagram sources**
- [CodeEntryForm.jsx:1-4](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L4)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

**Section sources**
- [CodeEntryForm.jsx:1-4](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L4)
- [StudentPage.jsx:339-388](file://frontend/src/pages/StudentPage.jsx#L339-L388)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

## Performance Considerations
- **Client-side validation is lightweight**: Filtering non-digits and limiting length avoids unnecessary network requests.
- **Submission is guarded by completeness and busy state**: Prevents duplicate or premature submissions.
- **Backend code matching is efficient**: Uses normalized comparison and constant-time hashing where appropriate.
- **Brute-force protection reduces abuse**: Per-session and code-only attempt limits prevent rapid guessing.
- **Redis fallback**: If Redis is unreachable, the system falls back to process memory for counters, preserving single-process protection while logging a warning.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

- **Submit button never enables**:
  - Cause: Fewer than six digits entered.
  - Fix: Enter exactly six digits; the form ignores non-digits automatically.
- **Code mismatch error**:
  - Cause: The code rotated, was typed incorrectly, or no live session shows it.
  - Fix: Read the projector again and resubmit quickly.
- **Ambiguous code error**:
  - Cause: Two classes are showing the same code at the same time.
  - Fix: Try scanning the QR or wait a few seconds and try again.
- **Too many wrong attempts**:
  - Cause: Repeated incorrect code entries triggered rate limiting.
  - Fix: Wait a few minutes or use QR scanning if available.
- **Session ended or inactive**:
  - Cause: The instructor ended the session or it is no longer active.
  - Fix: Ask the instructor to start a new session.
- **Device mismatch or not bound**:
  - Cause: The browser device is not registered or does not match the student’s registered device.
  - Fix: Register the device and ensure the correct student profile is active.
- **Blockchain unavailable**:
  - Cause: The blockchain node could not be reached.
  - Fix: Ensure the backend blockchain service is running and retry.

**Section sources**
- [attendanceMessages.js:11-99](file://frontend/src/lib/attendanceMessages.js#L11-L99)
- [attendance.py:250-350](file://backend/app/api/attendance.py#L250-L350)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

## Conclusion
The manual code entry form is a compact, mobile-friendly fallback for attendance marking. It enforces strict client-side input rules, integrates cleanly with the parent attendance flow, and relies on the backend’s robust code resolution and security checks. Its design emphasizes clarity, accessibility, and resilience: users get immediate feedback, clear error messages, and a reliable path to mark attendance even when QR scanning is not possible.

[No sources needed since this section summarizes without analyzing specific files]