# Student Interface

<cite>
**Referenced Files in This Document**
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [QrScannerCard.jsx](file://frontend/src/components/student/QrScannerCard.jsx)
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
- [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx)
- [CodeEntryForm.jsx](file://frontend/src/components/student/CodeEntryForm.jsx)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
- [camera.js](file://frontend/src/lib/camera.js)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [PageLayout.jsx](file://frontend/src/components/PageLayout.jsx)
- [Card.jsx](file://frontend/src/components/ui/Card.jsx)
- [Button.jsx](file://frontend/src/components/ui/Button.jsx)
- [StatusBanner.jsx](file://frontend/src/components/ui/StatusBanner.jsx)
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
This document explains the student-facing interface for marking attendance with biometric verification, QR scanning, device registration, and manual code entry. It covers the dashboard layout, navigation shell, camera integration, QR decoding flow, real-time status updates, error handling, and responsive design considerations. The goal is to help students understand how their face photo, device identity, live QR code, and on-chain lock work together to record attendance securely.

## Project Structure
The student experience lives primarily in the React frontend:
- A role-based page renders the student dashboard.
- Small reusable components implement device registration, face capture, QR scanning, and manual code entry.
- A camera hook manages browser camera access.
- Shared UI primitives provide cards, buttons, banners, and a layout shell.
- Message helpers translate backend errors into readable text.

```mermaid
graph TB
StudentPage["StudentPage.jsx<br/>Dashboard state machine"] --> DeviceRegistrationCard["DeviceRegistrationCard.jsx"]
StudentPage --> FaceCaptureCard["FaceCaptureCard.jsx"]
StudentPage --> QrScannerCard["QrScannerCard.jsx"]
StudentPage --> CodeEntryForm["CodeEntryForm.jsx"]
FaceCaptureCard --> useCamera["useCamera.js"]
QrScannerCard --> useCamera
useCamera --> BrowserCamera["Browser Camera API"]
StudentPage --> AttendanceMessages["attendanceMessages.js"]
StudentPage --> PageLayout["PageLayout.jsx"]
StudentPage --> Card["Card.jsx"]
StudentPage --> Button["Button.jsx"]
StudentPage --> StatusBanner["StatusBanner.jsx"]
```

**Diagram sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [CodeEntryForm.jsx:1-68](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L68)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

**Section sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

## Core Components
- Student dashboard page: orchestrates device registration, identity verification, QR scanning, manual code entry, and success display.
- Device registration card: collects the student ID once and binds it to this browser.
- Face capture card: starts the front camera, previews the stream, and captures a PNG data URL.
- QR scanner card: continuously decodes frames using jsQR, enforces a verification window, and submits scan results.
- Manual code entry form: accepts a six-digit numeric code as an alternative to scanning.
- Camera hook: wraps `getUserMedia`, handles permissions, and exposes retry logic.
- Error messaging: maps structured backend errors to human-readable messages.

Key responsibilities:
- State machine controls the Mark Attendance flow: idle → camera → verifying → scanner → success.
- Local storage persists device and student identifiers across visits.
- Tokenized verification window limits QR submission time.
- Already-locked attendance is treated as success when the backend rejects duplicate submissions.

**Section sources**
- [StudentPage.jsx:17-23](file://frontend/src/pages/StudentPage.jsx#L17-L23)
- [StudentPage.jsx:64-95](file://frontend/src/pages/StudentPage.jsx#L64-L95)
- [StudentPage.jsx:97-124](file://frontend/src/pages/StudentPage.jsx#L97-L124)
- [StudentPage.jsx:126-184](file://frontend/src/pages/StudentPage.jsx#L126-L184)
- [StudentPage.jsx:186-229](file://frontend/src/pages/StudentPage.jsx#L186-L229)
- [StudentPage.jsx:242-450](file://frontend/src/pages/StudentPage.jsx#L242-L450)
- [DeviceRegistrationCard.jsx:7-18](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L18)
- [FaceCaptureCard.jsx:8-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L8-L24)
- [QrScannerCard.jsx:12-29](file://frontend/src/components/student/QrScannerCard.jsx#L12-L29)
- [CodeEntryForm.jsx:13-17](file://frontend/src/components/student/CodeEntryForm.jsx#L13-L17)
- [useCamera.js:3-7](file://frontend/src/hooks/useCamera.js#L3-L7)
- [attendanceMessages.js:1-10](file://frontend/src/lib/attendanceMessages.js#L1-L10)

## Architecture Overview
The student attendance workflow combines local camera input, short-lived verification tokens, QR decoding, and backend attendance locking.

```mermaid
sequenceDiagram
participant Student as "Student"
participant Dashboard as "StudentPage.jsx"
participant Face as "FaceCaptureCard.jsx"
participant CameraHook as "useCamera.js"
participant Scanner as "QrScannerCard.jsx"
participant CodeForm as "CodeEntryForm.jsx"
participant Backend as "Backend APIs"
participant Blockchain as "On-chain Lock"
Student->>Dashboard : Open Student Dashboard
Dashboard->>Dashboard : Check stored device + student ID
alt Not registered
Student->>Dashboard : Enter Student ID
Dashboard->>Backend : POST /student/register-device
Backend-->>Dashboard : Success or binding error
Dashboard->>Dashboard : Persist device + student ID
end
Student->>Dashboard : Start Mark Attendance
Dashboard->>Face : Show camera preview
Face->>CameraHook : Request front camera
CameraHook-->>Face : Ready or error
Student->>Face : Capture Photo
Face-->>Dashboard : Data URL image
Dashboard->>Backend : POST /attendance/verify-identity
alt Enrollment required
Dashboard->>Backend : POST /student/enroll-face
Backend-->>Dashboard : Template created
end
Backend-->>Dashboard : Verification token + expires_in
Dashboard->>Scanner : Show QR scanner with countdown
alt QR scanned
Scanner-->>Dashboard : {session_id, nonce}
else Manual code
Student->>CodeForm : Type 6-digit code
CodeForm-->>Dashboard : numeric_code
end
Dashboard->>Backend : POST /attendance/scan
Backend->>Blockchain : Lock attendance
Blockchain-->>Backend : Block number / transaction hash
Backend-->>Dashboard : Attendance result
Dashboard-->>Student : Attendance Locked ✅
```

**Diagram sources**
- [StudentPage.jsx:97-184](file://frontend/src/pages/StudentPage.jsx#L97-L184)
- [StudentPage.jsx:186-229](file://frontend/src/pages/StudentPage.jsx#L186-L229)
- [FaceCaptureCard.jsx:16-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L16-L24)
- [useCamera.js:20-53](file://frontend/src/hooks/useCamera.js#L20-L53)
- [QrScannerCard.jsx:58-91](file://frontend/src/components/student/QrScannerCard.jsx#L58-L91)
- [CodeEntryForm.jsx:22-25](file://frontend/src/components/student/CodeEntryForm.jsx#L22-L25)

## Detailed Component Analysis

### Student Dashboard Layout and Navigation
The student dashboard uses a shared layout that shows the role badge, logout action, and content area. The student view displays:
- A registration banner when the device is not bound.
- A compact “Mark attendance” card.
- Step-by-step panels for camera capture, verification, QR scanning, and success confirmation.
- A fallback manual code entry form when scanning is unavailable.

Navigation is minimal for students: the layout provides a logout button and links for staff roles; the student page focuses on the attendance flow rather than multiple tabs.

```mermaid
flowchart TD
Start(["Open Student Dashboard"]) --> CheckReg{"Device + Student ID Stored?"}
CheckReg --> |No| ShowReg["Show Device Registration Card"]
CheckReg --> |Yes| ShowAttendance["Show Mark Attendance Card"]
ShowReg --> Register["Submit Student ID"]
Register --> RegSuccess{"Registration Successful?"}
RegSuccess --> |Yes| ShowAttendance
RegSuccess --> |No| ShowRegError["Show Registration Error"]
ShowAttendance --> StartFlow["Start Mark Attendance"]
StartFlow --> CameraStep["Capture Face"]
CameraStep --> VerifyStep["Verify Identity"]
VerifyStep --> ScannerStep["Scan QR or Enter Code"]
ScannerStep --> SuccessStep["Attendance Locked"]
SuccessStep --> End(["Done"])
```

**Diagram sources**
- [StudentPage.jsx:242-450](file://frontend/src/pages/StudentPage.jsx#L242-L450)
- [PageLayout.jsx:15-38](file://frontend/src/components/PageLayout.jsx#L15-L38)

**Section sources**
- [StudentPage.jsx:64-95](file://frontend/src/pages/StudentPage.jsx#L64-L95)
- [StudentPage.jsx:242-450](file://frontend/src/pages/StudentPage.jsx#L242-L450)
- [PageLayout.jsx:15-38](file://frontend/src/components/PageLayout.jsx#L15-L38)

### Device Registration Workflow
The device registration card collects a numeric student ID and calls the backend to bind the current browser’s device identifier. On success, the dashboard stores both values locally so future visits skip registration. If another device is already bound, the UI offers a demo shortcut to adopt the existing device ID.

Key behaviors:
- Validates positive integer student IDs.
- Shows loading state during registration.
- Displays structured error messages from the backend.
- Persists identifiers safely, falling back to memory-only if storage is unavailable.

```mermaid
flowchart TD
Input["Enter Student ID"] --> Validate{"Valid Positive Integer?"}
Validate --> |No| Disabled["Register Button Disabled"]
Validate --> |Yes| Submit["POST /student/register-device"]
Submit --> Bound{"Binding Success?"}
Bound --> |Yes| Persist["Persist device_id + student_id"]
Persist --> Success["Show Registration Success Banner"]
Bound --> |No| Error["Show Registration Error"]
Error --> DemoShortcut{"Bound to Another Device?"}
DemoShortcut --> |Yes| Adopt["Adopt Existing Device ID (Demo)"]
Adopt --> Persist
DemoShortcut --> |No| Retry["Try Again or Cancel"]
```

**Diagram sources**
- [DeviceRegistrationCard.jsx:19-47](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L19-L47)
- [DeviceRegistrationCard.jsx:49-60](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L49-L60)
- [StudentPage.jsx:97-124](file://frontend/src/pages/StudentPage.jsx#L97-L124)

**Section sources**
- [DeviceRegistrationCard.jsx:7-60](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L60)
- [StudentPage.jsx:97-124](file://frontend/src/pages/StudentPage.jsx#L97-L124)

### Face Capture for Biometric Enrollment
The face capture component requests the front-facing camera, draws the video frame onto a hidden canvas, and returns a PNG data URL. The parent dashboard sends this image to verify identity. If enrollment is required, the same captured image can be used to create a demo face template before continuing.

Important details:
- Uses the user-facing camera by default.
- Disables capture until the camera stream is ready.
- Provides clear error messaging for permission or hardware issues.
- Supports retrying camera access without reloading the page.

```mermaid
sequenceDiagram
participant User as "Student"
participant Face as "FaceCaptureCard.jsx"
participant Hook as "useCamera.js"
participant Canvas as "Hidden Canvas"
participant Dashboard as "StudentPage.jsx"
User->>Face : Click Capture Photo
Face->>Hook : Get front camera stream
Hook-->>Face : Stream ready
Face->>Canvas : Draw video frame
Canvas-->>Face : PNG data URL
Face-->>Dashboard : onCapture(imageDataUrl)
Dashboard->>Dashboard : Call verifyIdentity(imageDataUrl)
```

**Diagram sources**
- [FaceCaptureCard.jsx:16-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L16-L24)
- [useCamera.js:20-53](file://frontend/src/hooks/useCamera.js#L20-L53)
- [StudentPage.jsx:126-140](file://frontend/src/pages/StudentPage.jsx#L126-L140)

**Section sources**
- [FaceCaptureCard.jsx:8-62](file://frontend/src/components/student/FaceCaptureCard.jsx#L8-L62)
- [useCamera.js:3-67](file://frontend/src/hooks/useCamera.js#L3-L67)
- [StudentPage.jsx:126-140](file://frontend/src/pages/StudentPage.jsx#L126-L140)

### QR Code Scanning Implementation
The QR scanner continuously reads camera frames, decodes them with jsQR, validates the expected JSON payload, and submits the session and nonce to the backend. While submission is in progress, scanning is paused to avoid duplicate locks. A verification window countdown ensures only fresh codes are accepted.

Implementation highlights:
- Decoding loop runs via `requestAnimationFrame` for smooth performance.
- Only QR payloads matching `{session_id, nonce}` are accepted.
- A locked flag prevents repeated scans after one successful decode.
- When the verification window expires, the UI prompts re-verification.

```mermaid
flowchart TD
Start(["Camera Ready"]) --> Loop["requestAnimationFrame Tick"]
Loop --> Frame["Draw Video Frame to Canvas"]
Frame --> Decode["jsQR Decode Frame"]
Decode --> Valid{"Valid Attendance QR?"}
Valid --> |No| Hint["Show Hint: Point at Instructor's QR"]
Hint --> Loop
Valid --> |Yes| Submit["onScan({session_id, nonce})"]
Submit --> Busy["Set Submission Busy"]
Busy --> Locked["Lock Scan Until Response"]
Locked --> Response{"Backend Response"}
Response --> |Success| Done(["Attendance Locked"])
Response --> |Error| ShowError["Show Attendance Error"]
ShowError --> Unlock["Unlock Scan"]
Unlock --> Loop
```

**Diagram sources**
- [QrScannerCard.jsx:58-91](file://frontend/src/components/student/QrScannerCard.jsx#L58-L91)
- [QrScannerCard.jsx:93-178](file://frontend/src/components/student/QrScannerCard.jsx#L93-L178)
- [StudentPage.jsx:144-184](file://frontend/src/pages/StudentPage.jsx#L144-L184)

**Section sources**
- [QrScannerCard.jsx:12-91](file://frontend/src/components/student/QrScannerCard.jsx#L12-L91)
- [QrScannerCard.jsx:93-178](file://frontend/src/components/student/QrScannerCard.jsx#L93-L178)
- [StudentPage.jsx:144-184](file://frontend/src/pages/StudentPage.jsx#L144-L184)

### Manual Code Entry Form
When scanning is difficult, students can type the six-digit code shown on the projector. The form groups digits visually, restricts input to numbers, and disables submission until exactly six digits are entered. Submitting sends only the numeric code; the backend resolves the active session.

User interaction notes:
- Auto-focuses the input when switching to code mode.
- Shows attendance errors returned by the backend.
- Allows returning to QR scanning.

```mermaid
flowchart TD
Enter["Type Digits"] --> Format["Group Into '123 456'"]
Format --> Length{"Exactly 6 Digits?"}
Length --> |No| Wait["Keep Waiting"]
Length --> |Yes| Submit["Submit Numeric Code"]
Submit --> Backend["POST /attendance/scan with numeric_code"]
Backend --> Result{"Success or Error"}
Result --> |Success| AttendanceLocked["Attendance Locked"]
Result --> |Error| ShowError["Show Attendance Error"]
```

**Diagram sources**
- [CodeEntryForm.jsx:8-11](file://frontend/src/components/student/CodeEntryForm.jsx#L8-L11)
- [CodeEntryForm.jsx:22-55](file://frontend/src/components/student/CodeEntryForm.jsx#L22-L55)
- [StudentPage.jsx:183-184](file://frontend/src/pages/StudentPage.jsx#L183-L184)

**Section sources**
- [CodeEntryForm.jsx:6-65](file://frontend/src/components/student/CodeEntryForm.jsx#L6-L65)
- [StudentPage.jsx:183-184](file://frontend/src/pages/StudentPage.jsx#L183-L184)

### Real-Time Attendance Status Updates
Real-time updates for live rosters are handled through a Socket.IO client module. Although the student attendance flow primarily relies on HTTP responses, the socket layer demonstrates how the application connects per session, authenticates handshakes, joins rooms, and retries refused connections. For student-facing attendance confirmation, the primary real-time signal is the immediate response from `/attendance/scan`, which includes chain metadata such as block number and transaction hash.

Relevant capabilities:
- One socket per watched session.
- Authentication token passed during handshake.
- Automatic retry on connection errors.
- Clean disconnect on logout or panel unmount.

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [StudentPage.jsx:144-184](file://frontend/src/pages/StudentPage.jsx#L144-L184)

## Dependency Analysis
The student interface has clear boundaries between presentation, camera access, and error translation:

```mermaid
graph LR
StudentPage["StudentPage.jsx"] --> DeviceReg["DeviceRegistrationCard.jsx"]
StudentPage --> FaceCap["FaceCaptureCard.jsx"]
StudentPage --> QrScan["QrScannerCard.jsx"]
StudentPage --> CodeEntry["CodeEntryForm.jsx"]
FaceCap --> CameraHook["useCamera.js"]
QrScan --> CameraHook
QrScan --> JsQR["jsQR Library"]
StudentPage --> Messages["attendanceMessages.js"]
StudentPage --> Layout["PageLayout.jsx"]
StudentPage --> UiCard["Card.jsx"]
StudentPage --> UiButton["Button.jsx"]
StudentPage --> UiBanner["StatusBanner.jsx"]
```

**Diagram sources**
- [StudentPage.jsx:1-12](file://frontend/src/pages/StudentPage.jsx#L1-L12)
- [QrScannerCard.jsx:1-8](file://frontend/src/components/student/QrScannerCard.jsx#L1-L8)
- [FaceCaptureCard.jsx:1-6](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L6)
- [useCamera.js:1-7](file://frontend/src/hooks/useCamera.js#L1-L7)
- [attendanceMessages.js:1-10](file://frontend/src/lib/attendanceMessages.js#L1-L10)
- [PageLayout.jsx:1-3](file://frontend/src/components/PageLayout.jsx#L1-L3)
- [Card.jsx:1-4](file://frontend/src/components/ui/Card.jsx#L1-L4)
- [Button.jsx:1-1](file://frontend/src/components/ui/Button.jsx#L1-L1)
- [StatusBanner.jsx:1-8](file://frontend/src/components/ui/StatusBanner.jsx#L1-L8)

**Section sources**
- [StudentPage.jsx:1-12](file://frontend/src/pages/StudentPage.jsx#L1-L12)
- [QrScannerCard.jsx:1-8](file://frontend/src/components/student/QrScannerCard.jsx#L1-L8)
- [FaceCaptureCard.jsx:1-6](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L6)
- [useCamera.js:1-7](file://frontend/src/hooks/useCamera.js#L1-L7)
- [attendanceMessages.js:1-10](file://frontend/src/lib/attendanceMessages.js#L1-L10)

## Performance Considerations
- QR decoding runs in a tight animation loop; the implementation avoids heavy processing by drawing only when enough video data is available and skipping unreadable frames.
- Submission pauses decoding to prevent duplicate blockchain transactions.
- Camera streams are stopped on component unmount to free resources.
- The verification window is enforced locally using timestamps, reducing reliance on server clock skew.
- Local storage is wrapped in try/catch to keep the UI functional even when storage is unavailable.

Recommendations:
- Keep the QR frame size reasonable; large canvases increase CPU usage.
- Avoid unnecessary re-renders by keeping state changes minimal around the scanning loop.
- Prefer explicit cancel actions to stop camera streams promptly.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Camera Permission Denied
Symptoms:
- Camera preview shows an error banner.
- Buttons to retry or cancel appear.

Resolution:
- Allow camera access in browser settings.
- Ensure the site is served over a secure origin.
- Close other apps using the camera.

**Section sources**
- [camera.js:1-15](file://frontend/src/lib/camera.js#L1-L15)
- [useCamera.js:20-53](file://frontend/src/hooks/useCamera.js#L20-L53)
- [FaceCaptureCard.jsx:38-50](file://frontend/src/components/student/FaceCaptureCard.jsx#L38-L50)
- [QrScannerCard.jsx:132-145](file://frontend/src/components/student/QrScannerCard.jsx#L132-L145)

### No Usable Camera Found
Symptoms:
- Error message indicates no usable camera.

Resolution:
- Connect an external camera or enable built-in camera permissions.
- Try a different browser or device.

**Section sources**
- [camera.js:7-9](file://frontend/src/lib/camera.js#L7-L9)

### Verification Window Expired
Symptoms:
- Scanner shows “window expired”.
- Prompt asks to verify face again.

Resolution:
- Re-capture your face to get a new verification token.
- Quickly scan the latest QR code projected by the instructor.

**Section sources**
- [QrScannerCard.jsx:93-170](file://frontend/src/components/student/QrScannerCard.jsx#L93-L170)
- [StudentPage.jsx:339-363](file://frontend/src/pages/StudentPage.jsx#L339-L363)

### Attendance Already Locked
Symptoms:
- Backend rejects duplicate scan with an already-locked code.
- UI still shows attendance as successfully locked.

Resolution:
- No action needed; you are marked present.
- Review the displayed block number and transaction hash if provided.

**Section sources**
- [StudentPage.jsx:159-173](file://frontend/src/pages/StudentPage.jsx#L159-L173)
- [attendanceMessages.js:63-65](file://frontend/src/lib/attendanceMessages.js#L63-L65)

### Device Binding Issues
Symptoms:
- Registration fails because another device is already bound.
- Or the device does not match the registered device.

Resolution:
- Use the demo shortcut to adopt the existing device ID when available.
- Otherwise, ask an administrator to rebind the correct device.

**Section sources**
- [StudentPage.jsx:116-124](file://frontend/src/pages/StudentPage.jsx#L116-L124)
- [DeviceRegistrationCard.jsx:49-60](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L49-L60)
- [attendanceMessages.js:71-77](file://frontend/src/lib/attendanceMessages.js#L71-L77)

### Invalid or Rotated QR Code
Symptoms:
- Hint says the QR is not an attendance code.
- Backend reports nonce mismatch or expiration.

Resolution:
- Point at the instructor’s live QR code.
- Scan quickly before the code rotates.

**Section sources**
- [QrScannerCard.jsx:73-80](file://frontend/src/components/student/QrScannerCard.jsx#L73-L80)
- [attendanceMessages.js:32-45](file://frontend/src/lib/attendanceMessages.js#L32-L45)

## Conclusion
The student interface implements a secure, stepwise attendance flow: register the device once, capture a face photo, verify identity, scan the live QR code or enter the projected code, and receive an on-chain confirmation. Camera access is managed centrally, QR decoding is optimized for mobile browsers, and error messages are translated into actionable guidance. The dashboard remains simple for students while providing robust fallbacks and clear feedback throughout the process.

[No sources needed since this section summarizes without analyzing specific files]