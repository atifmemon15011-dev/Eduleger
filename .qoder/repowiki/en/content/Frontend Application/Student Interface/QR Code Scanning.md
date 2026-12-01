# QR Code Scanning

<cite>
**Referenced Files in This Document**   
- [QrScannerCard.jsx](file://frontend/src/components/student/QrScannerCard.jsx)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
- [camera.js](file://frontend/src/lib/camera.js)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
- [attendance.py](file://backend/app/api/attendance.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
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
9. [Accessibility Considerations](#accessibility-considerations)
10. [Conclusion](#conclusion)

## Introduction
This document explains the student-facing QR code scanning flow used to mark attendance. It covers the React `QrScannerCard` component, browser camera integration, QR detection and validation, real-time scanning feedback, error handling, the identity verification token flow, backend attendance submission, and mobile/device considerations. The goal is to help developers understand how a scanned QR payload becomes an on-chain-anchored attendance record while keeping the user experience clear and reliable.

## Project Structure
The QR scanning feature spans the frontend React application and the Flask backend:

- Frontend components and hooks manage camera access, frame decoding, UI state, and API calls.
- Backend endpoints validate identity, session nonces, device binding, and blockchain locking.
- Shared message utilities translate structured backend errors into readable UI text.

```mermaid
graph TB
subgraph "Frontend"
SP["StudentPage.jsx"]
QSC["QrScannerCard.jsx"]
UC["useCamera.js"]
CAM["camera.js"]
MSG["attendanceMessages.js"]
end
subgraph "Backend"
API["attendance.py"]
VC["verification_token.py"]
AC["attendance_code.py"]
end
SP --> QSC
QSC --> UC
QSC --> CAM
QSC --> MSG
SP --> API
API --> VC
API --> AC
```

**Diagram sources**
- [StudentPage.jsx:130-168](file://frontend/src/pages/StudentPage.jsx#L130-L168)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

**Section sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [StudentPage.jsx:130-168](file://frontend/src/pages/StudentPage.jsx#L130-L168)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)

## Core Components
- `QrScannerCard`: Renders the live camera view, decodes frames with `jsQR`, validates attendance QR payloads, shows countdown and scanning hints, and calls the parent’s `onScan` callback when a valid code is detected.
- `useCamera`: A React hook that requests camera permissions via `navigator.mediaDevices.getUserMedia`, attaches the stream to a `<video>` element, handles permission/hardware errors, and exposes a retry function.
- `camera.js`: Converts low-level browser camera errors into human-readable messages for the UI.
- `StudentPage.jsx`: Orchestrates the full flow: face verification, token management, QR scanning, attendance submission, and success/error states.
- `attendance.py`: Implements `/attendance/verify-identity` and `/attendance/scan`, including nonce rotation, code fallback, device binding, and on-chain locking.
- `verification_token.py`: Mints and verifies short-lived JWTs used only for attendance verification.
- `attendance_code.py`: Derives and validates rotating 6-digit codes, supports code-only scans, and tracks wrong attempts with Redis or in-memory fallback.

**Section sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [StudentPage.jsx:130-168](file://frontend/src/pages/StudentPage.jsx#L130-L168)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

## Architecture Overview
The attendance scan is a two-phase process:

1. Identity verification: The student proves their identity (face or WebAuthn stub). The backend returns a short-lived verification token valid for about 30 seconds.
2. QR scanning and submission: The student scans the instructor’s projected QR. The frontend parses the QR, then submits the verification token, device ID, session ID, and nonce to `/attendance/scan`. The backend validates everything and locks attendance on-chain.

```mermaid
sequenceDiagram
participant Student as "Student Browser"
participant Page as "StudentPage.jsx"
participant Scanner as "QrScannerCard.jsx"
participant Camera as "useCamera.js"
participant Api as "Backend /api/v1/attendance"
participant Token as "verification_token.py"
participant Code as "attendance_code.py"
participant Chain as "Blockchain"
Student->>Page : Start attendance flow
Page->>Api : POST verify-identity
Api->>Token : mint()
Token-->>Api : {verification_token, expires_in}
Api-->>Page : verification_token + deadline
Page->>Scanner : Render scanner with expiresAt/windowSeconds
Scanner->>Camera : Start environment camera
Camera-->>Scanner : status=ready
Scanner->>Scanner : Decode frames with jsQR
Scanner->>Page : onScan({session_id, nonce})
Page->>Api : POST /attendance/scan
Api->>Token : verify(token)
Api->>Code : Validate session + nonce/code
Api->>Chain : lock_attendance()
Chain-->>Api : transaction_hash
Api-->>Page : locked result
Page-->>Student : Success screen
```

**Diagram sources**
- [StudentPage.jsx:130-168](file://frontend/src/pages/StudentPage.jsx#L130-L168)
- [QrScannerCard.jsx:30-91](file://frontend/src/components/student/QrScannerCard.jsx#L30-L91)
- [useCamera.js:15-63](file://frontend/src/hooks/useCamera.js#L15-L63)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [verification_token.py:35-79](file://backend/app/services/verification_token.py#L35-L79)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

## Detailed Component Analysis

### QrScannerCard Component
`QrScannerCard` is responsible for:
- Starting the rear camera using `useCamera("environment")`.
- Continuously drawing video frames onto a hidden canvas.
- Decoding QR data with `jsQR`.
- Parsing compact JSON payloads containing `session_id` and `nonce`.
- Preventing duplicate submissions while busy or after a successful scan.
- Showing scanning overlays, countdown progress, expired-window prompts, and camera error recovery.

Key behaviors:
- Frame loop runs via `requestAnimationFrame` and pauses during submission.
- A local timer updates the remaining verification window based on `expiresAt`.
- Invalid QR content sets a hint guiding the user to point at the instructor’s projection.
- When the verification window expires, it prompts re-verification through `onReverify`.

```mermaid
flowchart TD
Start(["Render QrScannerCard"]) --> Init["Initialize refs/state<br/>start countdown timer"]
Init --> CameraReady{"Camera ready?"}
CameraReady --> |No| ShowError["Show camera error banner<br/>Retry/Cancel"]
CameraReady --> |Yes| Loop["requestAnimationFrame loop"]
Loop --> Draw["Draw video frame to canvas"]
Draw --> Decode["jsQR decode(frame)"]
Decode --> Valid{"Valid attendance QR?"}
Valid --> |No| Hint["Set hint: not an attendance code"]
Valid --> |Yes| Submit["Lock submission flag<br/>Call onScan(payload)"]
Submit --> Busy{"Busy?"}
Busy --> |Yes| Wait["Pause decoding until submission completes"]
Busy --> |No| Continue["Continue scanning"]
Hint --> Loop
Wait --> Loop
Continue --> Loop
ShowError --> End(["Component unmounted"])
Loop --> End
```

**Diagram sources**
- [QrScannerCard.jsx:30-91](file://frontend/src/components/student/QrScannerCard.jsx#L30-L91)
- [QrScannerCard.jsx:93-189](file://frontend/src/components/student/QrScannerCard.jsx#L93-L189)

**Section sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)

### Camera Integration with Browser APIs
`useCamera` encapsulates:
- Permission request via `navigator.mediaDevices.getUserMedia`.
- Attaching the media stream to a `<video>` element.
- Handling autoplay policies by relying on muted and inline playback.
- Cleaning up tracks on unmount.
- Exposing `status` (`starting`, `ready`, `error`) and a `retry()` function.

Error mapping:
- `camera.js` translates common `DOMException` names like `NotAllowedError`, `NotFoundError`, and `NotReadableError` into friendly messages.

```mermaid
classDiagram
class UseCameraHook {
+videoRef
+streamRef
+status : "starting | ready | error"
+error
+retry()
}
class CameraDescriber {
+describeCameraError(error) string
}
UseCameraHook --> CameraDescriber : "uses for UI messages"
```

**Diagram sources**
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)

**Section sources**
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)

### QR Code Detection and Processing
Detection pipeline:
1. Video frames are drawn to a canvas.
2. `jsQR` decodes the image data.
3. The decoded text is parsed as JSON.
4. The payload must contain an integer `session_id` and a string `nonce`; otherwise, it is ignored.

Validation rules:
- Only attendance QRs are accepted; other QRs produce a hint.
- While the submission is in flight, further scans are ignored to prevent duplicates.

```mermaid
flowchart TD
Frame["Video frame"] --> Canvas["Draw to canvas"]
Canvas --> Jsqr["jsQR.decode(imageData)"]
Jsqr --> Text{"Decoded text exists?"}
Text --> |No| NextFrame["Next frame"]
Text --> |Yes| Parse["JSON.parse(text)"]
Parse --> Fields{"Has session_id (int) and nonce (string)?"}
Fields --> |No| Hint["Show hint"]
Fields --> |Yes| Payload["Return {session_id, nonce}"]
Hint --> NextFrame
Payload --> Submit["Call onScan(payload)"]
```

**Diagram sources**
- [QrScannerCard.jsx:12-23](file://frontend/src/components/student/QrScannerCard.jsx#L12-L23)
- [QrScannerCard.jsx:62-91](file://frontend/src/components/student/QrScannerCard.jsx#L62-L91)

**Section sources**
- [QrScannerCard.jsx:12-23](file://frontend/src/components/student/QrScannerCard.jsx#L12-L23)
- [QrScannerCard.jsx:62-91](file://frontend/src/components/student/QrScannerCard.jsx#L62-L91)

### Attendance Submission Process
The frontend orchestrates the submission:
- After face verification, `StudentPage.jsx` stores the verification token and its local deadline.
- On successful QR parsing, it posts `/attendance/scan` with the verification token, device ID, session ID, and nonce.
- If the backend reports `attendance_already_locked`, the UI treats it as success because the student is already marked present.

```mermaid
sequenceDiagram
participant Page as "StudentPage.jsx"
participant Scanner as "QrScannerCard.jsx"
participant Api as "POST /attendance/scan"
participant Backend as "attendance.py"
Scanner->>Page : onScan({session_id, nonce})
Page->>Api : {verification_token, device_id, session_id, nonce}
Api->>Backend : Validate token, session, nonce, device, chain lock
Backend-->>Api : Locked result or error
Api-->>Page : Result
Page->>Page : Handle already_locked as success
```

**Diagram sources**
- [StudentPage.jsx:142-168](file://frontend/src/pages/StudentPage.jsx#L142-L168)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

**Section sources**
- [StudentPage.jsx:142-168](file://frontend/src/pages/StudentPage.jsx#L142-L168)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Backend Validation Flow
`/attendance/scan` performs checks in a fixed order:
- (a) Verification token validity and subject match.
- (b) Session existence/activity, nonce/code matching, and expiration.
- (c) Device binding match.
- (d) Blockchain lock idempotency and submission.

On success, the backend mirrors the check-in locally, emits a live update to the instructor panel, and returns transaction details.

```mermaid
flowchart TD
Start(["POST /attendance/scan"]) --> Required["Validate required fields"]
Required --> Token["Verify verification_token"]
Token --> SessionNonce{"QR nonce or numeric_code?"}
SessionNonce --> |QR| CheckNonce["Check current_nonce matches"]
SessionNonce --> |Code| ResolveCode["Resolve session from code"]
CheckNonce --> SessionActive["Session active and not ended"]
ResolveCode --> SessionActive
SessionActive --> Device["Match registered device_id"]
Device --> Chain["Check and lock on-chain"]
Chain --> Mirror["Mirror locally + emit live update"]
Mirror --> Response["Return locked result"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

### Identity Verification Token Flow
The verification token is a short-lived JWT issued after successful biometric or device authentication:
- Minted by `/attendance/verify-identity`.
- Consumed by `/attendance/scan`.
- Enforced to have purpose `attendance_verification` and a limited lifetime.

```mermaid
classDiagram
class VerificationTokenService {
+mint(student_id, method, device_id, ttl_seconds) tuple
+verify(token) dict
}
class AttendanceApi {
+verify_identity()
+scan()
}
AttendanceApi --> VerificationTokenService : "uses"
```

**Diagram sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

## Dependency Analysis
The QR scanning feature has clear layering:
- UI layer: `QrScannerCard` depends on `useCamera`, `jsQR`, and shared UI components.
- Orchestration layer: `StudentPage.jsx` manages token lifecycle and submission.
- Backend layer: `attendance.py` coordinates token verification, session/nonce logic, device binding, and blockchain interaction.
- Utilities: `attendanceMessages.js` maps backend errors to user-friendly text.

```mermaid
graph LR
QSC["QrScannerCard.jsx"] --> UC["useCamera.js"]
QSC --> MSG["attendanceMessages.js"]
SP["StudentPage.jsx"] --> QSC
SP --> MSG
SP --> API["attendance.py"]
API --> VC["verification_token.py"]
API --> AC["attendance_code.py"]
```

**Diagram sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [StudentPage.jsx:130-168](file://frontend/src/pages/StudentPage.jsx#L130-L168)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

**Section sources**
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [StudentPage.jsx:130-168](file://frontend/src/pages/StudentPage.jsx#L130-L168)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)

## Performance Considerations
- Frame decoding frequency: The scanner uses `requestAnimationFrame` and a 250ms tick interval for the countdown. Avoid heavy per-frame work beyond drawing and decoding.
- Canvas configuration: The canvas context is created with `willReadFrequently: true`, which can improve performance when repeatedly reading pixel data.
- Mobile devices: Prefer the rear camera (`environment`) for QR scanning; ensure the video element is sized appropriately and avoid unnecessary layout thrashing.
- Network latency: The UI disables further scanning while the submission is in flight to prevent duplicate requests and reduce network contention.
- Error resilience: Camera acquisition failures are retriable; the UI provides explicit retry and cancel actions.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Camera Issues
Common causes and remedies:
- Permission denied: The browser blocked camera access. Allow camera permissions for the site and retry.
- No usable camera: The device lacks a camera or the requested facing mode is unavailable. Try switching cameras or checking device settings.
- Camera busy: Another app or tab is using the camera. Close competing applications and retry.

UI behavior:
- `useCamera` sets `status="error"` and populates `error`.
- `camera.js` converts error names into readable messages.
- `QrScannerCard` displays a camera error banner with Retry and Cancel buttons.

**Section sources**
- [useCamera.js:20-53](file://frontend/src/hooks/useCamera.js#L20-L53)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [QrScannerCard.jsx:132-145](file://frontend/src/components/student/QrScannerCard.jsx#L132-L145)

### QR Not Detected or Invalid
Symptoms:
- Hint text indicates the scanned QR is not an attendance code.
- The QR may be rotated or expired.

Remedies:
- Point directly at the instructor’s projected QR.
- Rescan quickly before the nonce rotates.
- Ensure adequate lighting and focus.

**Section sources**
- [QrScannerCard.jsx:73-80](file://frontend/src/components/student/QrScannerCard.jsx#L73-L80)
- [attendance.py:299-311](file://backend/app/api/attendance.py#L299-L311)

### Verification Window Expired
Symptoms:
- The countdown reaches zero and the UI prompts re-verification.

Remedies:
- Re-run face verification to obtain a new token.
- Scan the QR promptly within the 30-second window.

**Section sources**
- [QrScannerCard.jsx:93-170](file://frontend/src/components/student/QrScannerCard.jsx#L93-L170)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

### Backend Errors During Submission
Common backend errors and meanings:
- Missing or conflicting fields: Ensure either `nonce` or `numeric_code` is sent, along with required fields.
- Invalid or expired verification token: Re-verify identity.
- Session not found/inactive/ended: The session may have ended or changed; scan the latest QR.
- Nonce mismatch/expired: The QR rotated; rescan immediately.
- Wrong code or too many attempts: Use QR scanning or wait for the rate limit window.
- Device mismatch or not bound: Register or rebind the device.
- Attendance already locked: The student is already marked present; treat as success.

User-facing messages are provided by `attendanceMessages.js`.

**Section sources**
- [attendance.py:200-389](file://backend/app/api/attendance.py#L200-L389)
- [attendanceMessages.js:11-99](file://frontend/src/lib/attendanceMessages.js#L11-L99)

## Accessibility Considerations
- Screen reader support:
  - Status banners should announce errors and warnings clearly.
  - Countdown and progress indicators should include accessible labels where possible.
  - Buttons such as Retry, Cancel, and Verify Face Again should have descriptive labels.
- Keyboard navigation:
  - Ensure all interactive controls are reachable via keyboard.
  - Provide visible focus indicators.
- Visual contrast:
  - Overlay text and scanning guides should maintain sufficient contrast against the video background.
- Motion sensitivity:
  - Animations like the scanning line should respect reduced motion preferences if implemented.

[No sources needed since this section provides general guidance]

## Conclusion
The QR scanning feature combines a robust React camera integration, efficient frame decoding, strict QR payload validation, and a secure backend verification pipeline. The design emphasizes security through short-lived tokens, rotating nonces, device binding, and on-chain anchoring, while providing clear user feedback and resilient error handling. For optimal results on mobile devices, ensure proper camera permissions, good lighting, and quick scanning within the verification window.

[No sources needed since this section summarizes without analyzing specific files]