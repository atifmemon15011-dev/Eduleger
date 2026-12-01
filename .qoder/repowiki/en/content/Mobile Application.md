# Mobile Application

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [mobile/README.md](file://mobile/README.md)
- [mobile/app.json](file://mobile/app.json)
- [mobile/package.json](file://mobile/package.json)
- [mobile/src/app/_layout.tsx](file://mobile/src/app/_layout.tsx)
- [mobile/src/app/index.tsx](file://mobile/src/app/index.tsx)
- [mobile/src/app/login.jsx](file://mobile/src/app/login.jsx)
- [mobile/src/app/register.jsx](file://mobile/src/app/register.jsx)
- [mobile/src/app/attendance.jsx](file://mobile/src/app/attendance.jsx)
- [mobile/lib/api.js](file://mobile/lib/api.js)
- [mobile/lib/auth.js](file://mobile/lib/auth.js)
- [mobile/lib/device.js](file://mobile/lib/device.js)
- [mobile/lib/attendance.js](file://mobile/lib/attendance.js)
- [mobile/lib/messages.js](file://mobile/lib/messages.js)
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
This document describes the Expo/React Native mobile application that implements the student-facing experience for EduLedger. The app provides secure student authentication, one-time device identity binding, biometric verification, QR code scanning and numeric code entry for attendance, and submission of attendance to a backend service that anchors results on-chain. It also documents platform-specific behavior, build and deployment guidance, testing notes, and performance considerations.

The mobile app is part of a larger system that includes smart contracts, a Flask backend, and a web portal. The mobile client communicates only with the existing backend API and does not require backend changes for its screens.

**Section sources**
- [README.md:1-18](file://README.md#L1-L18)
- [mobile/README.md:1-7](file://mobile/README.md#L1-L7)

## Project Structure
The mobile project follows an Expo Router layout under `mobile/src/app`, with shared logic in `mobile/lib`. Key responsibilities are split by file:

- Routing and role-based guards: `src/app/_layout.tsx`
- Student home and device setup: `src/app/index.tsx`
- Login and registration: `src/app/login.jsx`, `src/app/register.jsx`
- Attendance flow: `src/app/attendance.jsx`
- HTTP client and structured errors: `lib/api.js`
- Session persistence and auth state: `lib/auth.js`
- Device identity and secret storage: `lib/device.js`
- Biometrics, HMAC identity, QR parsing, and scan submission: `lib/attendance.js`
- User-facing strings and error messages: `lib/messages.js`
- App metadata, plugins, and permissions: `app.json`
- Dependencies and scripts: `package.json`

```mermaid
graph TB
subgraph "Mobile App"
Layout["_layout.tsx"]
Home["index.tsx"]
Login["login.jsx"]
Register["register.jsx"]
Attendance["attendance.jsx"]
end
subgraph "Shared Libraries"
Api["api.js"]
Auth["auth.js"]
Device["device.js"]
AttendanceLib["attendance.js"]
Messages["messages.js"]
end
subgraph "Platform"
AppJson["app.json"]
Package["package.json"]
end
Layout --> Home
Layout --> Attendance
Layout --> Login
Layout --> Register
Home --> Device
Attendance --> AttendanceLib
AttendanceLib --> Device
AttendanceLib --> Api
Login --> Api
Register --> Api
Auth --> Api
Attendance --> Messages
Home --> Messages
Login --> Messages
Register --> Messages
AttendanceLib --> Messages
Device --> Messages
AppJson --> Layout
Package --> Layout
```

**Diagram sources**
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)
- [mobile/src/app/index.tsx:1-99](file://mobile/src/app/index.tsx#L1-L99)
- [mobile/src/app/login.jsx:1-55](file://mobile/src/app/login.jsx#L1-L55)
- [mobile/src/app/register.jsx:1-85](file://mobile/src/app/register.jsx#L1-L85)
- [mobile/src/app/attendance.jsx:1-342](file://mobile/src/app/attendance.jsx#L1-L342)
- [mobile/lib/api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [mobile/lib/device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [mobile/lib/attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)
- [mobile/lib/messages.js:1-253](file://mobile/lib/messages.js#L1-L253)
- [mobile/app.json:1-57](file://mobile/app.json#L1-L57)
- [mobile/package.json:1-48](file://mobile/package.json#L1-L48)

**Section sources**
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)
- [mobile/src/app/index.tsx:1-99](file://mobile/src/app/index.tsx#L1-L99)
- [mobile/src/app/login.jsx:1-55](file://mobile/src/app/login.jsx#L1-L55)
- [mobile/src/app/register.jsx:1-85](file://mobile/src/app/register.jsx#L1-L85)
- [mobile/src/app/attendance.jsx:1-342](file://mobile/src/app/attendance.jsx#L1-L342)
- [mobile/lib/api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [mobile/lib/device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [mobile/lib/attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)
- [mobile/lib/messages.js:1-253](file://mobile/lib/messages.js#L1-L253)
- [mobile/app.json:1-57](file://mobile/app.json#L1-L57)
- [mobile/package.json:1-48](file://mobile/package.json#L1-L48)

## Core Components
- Navigation and route protection: The root layout restores the session, enforces student-only access for protected routes, and renders login/register for non-students.
- Authentication: Secure session persistence using `expo-secure-store`, token refresh via `/auth/me`, and logout handling.
- Device identity: One-time device binding and enrollment, with a biometric-protected secret stored locally.
- Attendance flow: Two-step process — biometric identity verification followed by QR or numeric code submission.
- Network layer: Centralized fetch wrapper with bearer tokens, timeouts, structured errors, and 401 policy.
- Messaging: Centralized user-facing strings and error-code mapping.

**Section sources**
- [mobile/src/app/_layout.tsx:11-46](file://mobile/src/app/_layout.tsx#L11-L46)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [mobile/lib/device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [mobile/src/app/attendance.jsx:1-342](file://mobile/src/app/attendance.jsx#L1-L342)
- [mobile/lib/api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [mobile/lib/messages.js:1-253](file://mobile/lib/messages.js#L1-L253)

## Architecture Overview
The mobile app is a React Native client built with Expo Router. It authenticates students, binds the device once, verifies identity through biometrics, scans a rotating QR code or enters a numeric code, and submits attendance to the backend. The backend performs checks including session nonce validation, device binding, and on-chain locking.

```mermaid
sequenceDiagram
participant Student as "Student"
participant App as "Attendance Screen"
participant Bio as "LocalAuthentication"
participant Store as "SecureStore"
participant Client as "api.js"
participant Backend as "Flask API"
participant Chain as "Blockchain"
Student->>App : Open Mark Attendance
App->>Bio : Prompt biometric check
Bio-->>App : Success or failure
App->>Store : Read device secret (biometric-gated)
Store-->>App : Secret or error
App->>Client : GET challenge
Client->>Backend : /students/identity/challenge
Backend-->>Client : {challenge, expires_in}
App->>Client : POST verify identity with HMAC response
Client->>Backend : /students/verify-identity-device
Backend-->>Client : {verification_token, expires_in}
App->>App : Start 30s countdown
Student->>App : Scan QR or enter code
App->>Client : POST /attendance/scan
Client->>Backend : verification_token + device_id + session/nonce/code
Backend->>Chain : Lock attendance
Chain-->>Backend : Transaction result
Backend-->>Client : Check-in result
Client-->>App : Success payload
App-->>Student : Success screen
```

**Diagram sources**
- [mobile/src/app/attendance.jsx:88-127](file://mobile/src/app/attendance.jsx#L88-L127)
- [mobile/lib/attendance.js:121-183](file://mobile/lib/attendance.js#L121-L183)
- [mobile/lib/device.js:103-115](file://mobile/lib/device.js#L103-L115)
- [mobile/lib/api.js:22-86](file://mobile/lib/api.js#L22-L86)
- [README.md:175-233](file://README.md#L175-L233)

## Detailed Component Analysis

### Navigation and Role-Based Access
The root layout initializes session restoration, protects student-only routes, and redirects non-students to login. Protected screens include Home, Attendance, and Timetable for students; Login and Register for non-students.

```mermaid
flowchart TD
Start(["App Launch"]) --> Restore["Restore Session"]
Restore --> Loading{"Loading Complete?"}
Loading --> |No| Spinner["Show restoring indicator"]
Loading --> |Yes| Guard{"User is STUDENT?"}
Guard --> |Yes| StudentRoutes["Render index, attendance, timetable"]
Guard --> |No| AuthRoutes["Render login, register"]
StudentRoutes --> End(["Ready"])
AuthRoutes --> End
```

**Diagram sources**
- [mobile/src/app/_layout.tsx:11-46](file://mobile/src/app/_layout.tsx#L11-L46)

**Section sources**
- [mobile/src/app/_layout.tsx:11-46](file://mobile/src/app/_layout.tsx#L11-L46)

### Authentication and Session Management
Authentication persists a JWT token and user profile securely. On startup, it restores the session, validates it against `/auth/me`, and enforces student-only access. Logout clears in-memory state and secure storage.

```mermaid
flowchart TD
A["Login(email,password)"] --> B["POST /auth/login"]
B --> C{"Token present?"}
C --> |No| E["Throw missing token error"]
C --> |Yes| D["GET /auth/me"]
D --> F{"Role is STUDENT?"}
F --> |No| G["Logout and show students-only message"]
F --> |Yes| H["Persist session in SecureStore"]
H --> I["Update UI state"]
```

**Diagram sources**
- [mobile/lib/auth.js:94-114](file://mobile/lib/auth.js#L94-L114)
- [mobile/lib/auth.js:116-146](file://mobile/lib/auth.js#L116-L146)

**Section sources**
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [mobile/src/app/login.jsx:9-55](file://mobile/src/app/login.jsx#L9-L55)
- [mobile/src/app/register.jsx:25-85](file://mobile/src/app/register.jsx#L25-L85)

### Device Identity and Enrollment
Device identity consists of a device ID and a one-time secret. The device ID is generated and stored securely. Enrollment binds the device to the student account and stores the server-provided secret behind biometric protection when supported.

```mermaid
flowchart TD
S["Home mounts"] --> Check["Check enrolled marker"]
Check --> Enrolled{"Enrolled?"}
Enrolled --> |Yes| Ready["Enable Mark Attendance"]
Enrolled --> |No| Bind["POST /student/register-device"]
Bind --> Enroll["POST /students/device/enroll"]
Enroll --> Secret{"Secret received?"}
Secret --> |No| Error["Show enrollment error"]
Secret --> |Yes| Protect["Store secret with biometric protection"]
Protect --> Marker["Write enrolled marker"]
Marker --> Ready
```

**Diagram sources**
- [mobile/src/app/index.tsx:24-49](file://mobile/src/app/index.tsx#L24-L49)
- [mobile/lib/device.js:41-100](file://mobile/lib/device.js#L41-L100)

**Section sources**
- [mobile/src/app/index.tsx:1-99](file://mobile/src/app/index.tsx#L1-L99)
- [mobile/lib/device.js:1-116](file://mobile/lib/device.js#L1-L116)

### Biometric Authentication Flow
Biometric prompts are used to unlock the device secret and to verify identity before issuing a short-lived verification token. The app detects available modalities and surfaces appropriate labels while delegating modality selection to the OS.

```mermaid
sequenceDiagram
participant UI as "Attendance Screen"
participant LA as "LocalAuthentication"
participant SS as "SecureStore"
participant AL as "attendance.js"
participant API as "api.js"
participant BE as "Backend"
UI->>LA : hasHardwareAsync/isEnrolled/supportedTypes
LA-->>UI : Biometric capabilities
UI->>LA : authenticateAsync(promptMessage, disableDeviceFallback)
LA-->>UI : success/failure
UI->>SS : getItemAsync(secretOptions)
SS-->>UI : secret or error
UI->>AL : verifyDeviceIdentity()
AL->>API : GET /students/identity/challenge
API-->>AL : challenge
AL->>BE : POST /students/verify-identity-device
BE-->>AL : verification_token, expires_in
AL-->>UI : token, deviceId, expiresAt
```

**Diagram sources**
- [mobile/src/app/attendance.jsx:46-104](file://mobile/src/app/attendance.jsx#L46-L104)
- [mobile/lib/attendance.js:75-148](file://mobile/lib/attendance.js#L75-L148)
- [mobile/lib/device.js:103-115](file://mobile/lib/device.js#L103-L115)

**Section sources**
- [mobile/src/app/attendance.jsx:46-104](file://mobile/src/app/attendance.jsx#L46-L104)
- [mobile/lib/attendance.js:75-148](file://mobile/lib/attendance.js#L75-L148)

### QR Code Scanning and Numeric Code Submission
The attendance screen automatically requests camera permission when entering scan mode. It parses QR payloads containing session ID and nonce, or accepts a typed six-digit code. Submission sends either QR data or numeric code along with the verification token and device ID.

```mermaid
flowchart TD
EnterScan["Enter Scan Step"] --> Perm["Request Camera Permission"]
Perm --> Granted{"Permission granted?"}
Granted --> |No| Manual["Show manual code entry"]
Granted --> |Yes| Camera["Start CameraView"]
Camera --> Detect["onBarcodeScanned(data)"]
Detect --> Parse["parseQrPayload(data)"]
Parse --> Valid{"Valid QR?"}
Valid --> |No| Hint["Show 'not attendance code' hint"]
Valid --> |Yes| Submit["submitAttendanceScan(sessionId, nonce)"]
Manual --> Input["Validate 6-digit code and optional session number"]
Input --> Submit
Submit --> Result{"Success?"}
Result --> |Yes| Success["Show success screen"]
Result --> |No| Failure["Show retry/restart actions"]
```

**Diagram sources**
- [mobile/src/app/attendance.jsx:129-154](file://mobile/src/app/attendance.jsx#L129-L154)
- [mobile/lib/attendance.js:150-183](file://mobile/lib/attendance.js#L150-L183)

**Section sources**
- [mobile/src/app/attendance.jsx:129-154](file://mobile/src/app/attendance.jsx#L129-L154)
- [mobile/lib/attendance.js:150-183](file://mobile/lib/attendance.js#L150-L183)

### Attendance Submission and On-Chain Locking
The attendance submission composes the request body based on input source: QR scan includes session ID and nonce; numeric code includes numeric_code and optionally session ID. The backend validates identity token, session nonce, device binding, and then locks attendance on-chain.

```mermaid
sequenceDiagram
participant App as "attendance.jsx"
participant Lib as "attendance.js"
participant Net as "api.js"
participant BE as "Backend"
participant BC as "Blockchain"
App->>Lib : submitAttendanceScan({token, deviceId, sessionId?, nonce?, numericCode?})
Lib->>Net : POST /attendance/scan
Net->>BE : verification_token + device_id + session/nonce or numeric_code
BE->>BE : Validate token, session, nonce, device
BE->>BC : lockAttendance(student, session)
BC-->>BE : tx hash, block, timestamp
BE-->>Net : {session_id, checked_in_at, transaction_hash, block_number}
Net-->>Lib : payload
Lib-->>App : result
App-->>App : Show success screen
```

**Diagram sources**
- [mobile/src/app/attendance.jsx:106-127](file://mobile/src/app/attendance.jsx#L106-L127)
- [mobile/lib/attendance.js:171-183](file://mobile/lib/attendance.js#L171-L183)
- [mobile/lib/api.js:22-86](file://mobile/lib/api.js#L22-L86)
- [README.md:216-233](file://README.md#L216-L233)

**Section sources**
- [mobile/src/app/attendance.jsx:106-127](file://mobile/src/app/attendance.jsx#L106-L127)
- [mobile/lib/attendance.js:171-183](file://mobile/lib/attendance.js#L171-L183)
- [README.md:216-233](file://README.md#L216-L233)

### Platform-Specific Considerations
- iOS Face ID requires a development build; Expo Go limitations apply.
- Android may prompt twice during identity verification due to SecureStore behavior.
- Biometric fallback to passcode is disabled to meet device-bound identity requirements.
- SecureStore is unavailable in browsers; the app targets Android and iOS.
- Camera permission is required for QR scanning.

**Section sources**
- [mobile/README.md:70-78](file://mobile/README.md#L70-L78)
- [mobile/app.json:26-49](file://mobile/app.json#L26-L49)
- [mobile/lib/attendance.js:96-119](file://mobile/lib/attendance.js#L96-L119)

## Dependency Analysis
The mobile app depends on Expo SDK packages for routing, camera, local authentication, secure store, crypto, and status bar. The runtime dependencies enable biometric prompts, secure storage, QR scanning, and network communication.

```mermaid
graph LR
ExpoRouter["expo-router"] --> Routes["Navigation & Screens"]
ExpoCamera["expo-camera"] --> Scanner["QR Scanning"]
LocalAuth["expo-local-authentication"] --> Biometrics["Biometric Prompts"]
SecureStore["expo-secure-store"] --> Secrets["Secure Storage"]
Crypto["expo-crypto"] --> HMAC["HMAC Identity"]
Api["lib/api.js"] --> Backend["Flask API"]
Auth["lib/auth.js"] --> Session["JWT Session"]
Device["lib/device.js"] --> Enrollment["Device Binding"]
AttendanceLib["lib/attendance.js"] --> ScanFlow["Attendance Flow"]
```

**Diagram sources**
- [mobile/package.json:5-33](file://mobile/package.json#L5-L33)
- [mobile/lib/api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [mobile/lib/device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [mobile/lib/attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)

**Section sources**
- [mobile/package.json:1-48](file://mobile/package.json#L1-L48)

## Performance Considerations
- Network timeout: All API calls time out after 20 seconds to avoid hanging UI.
- Token lifecycle: Verification tokens have a short lifetime; the app starts the countdown only after the token is minted to avoid wasting TTL during biometric prompts.
- Concurrency control: Device enrollment uses a shared promise to prevent duplicate enrollment attempts.
- Minimal re-renders: State updates are scoped to small components; camera permission is requested only when needed.
- Avoid unnecessary prompts: The app avoids triggering biometric prompts just to check enrollment state.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:

- Missing API URL: Ensure `EXPO_PUBLIC_API_URL` is set in `mobile/.env` and restart Expo.
- Network connectivity: Verify the phone and PC are on the same Wi-Fi, the backend listens on `0.0.0.0:5000`, and firewall rules allow inbound TCP 5000.
- Expo tunnel vs LAN: An Expo tunnel exposes Metro, not the Flask API; the phone must still reach the configured backend URL.
- Camera permission denied: Use the manual code entry option or grant camera access in system settings.
- Biometric failures: On iOS, use a development build; on Android, expect two prompts during identity verification; ensure biometrics are enrolled.
- Device enrollment blocked: If the account already has a device secret bound to another phone, an administrator must rebind the device.

**Section sources**
- [mobile/README.md:19-38](file://mobile/README.md#L19-L38)
- [mobile/README.md:40-58](file://mobile/README.md#L40-L58)
- [mobile/lib/api.js:22-62](file://mobile/lib/api.js#L22-L62)
- [mobile/lib/messages.js:172-243](file://mobile/lib/messages.js#L172-L243)

## Conclusion
The mobile application delivers a secure, student-focused attendance experience by combining biometric identity verification, device binding, QR scanning, and numeric code entry. It integrates tightly with the backend’s structured error model and on-chain locking mechanism. The architecture emphasizes security through secure storage, short-lived tokens, and platform-appropriate biometric flows, while providing clear user feedback and robust error handling.

[No sources needed since this section summarizes without analyzing specific files]