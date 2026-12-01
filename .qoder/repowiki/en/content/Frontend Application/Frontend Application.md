# Frontend Application

<cite>
**Referenced Files in This Document**
- [main.jsx](file://frontend/src/main.jsx)
- [App.jsx](file://frontend/src/App.jsx)
- [package.json](file://frontend/package.json)
- [vite.config.js](file://frontend/vite.config.js)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [HodPage.jsx](file://frontend/src/pages/HodPage.jsx)
- [AdminPage.jsx](file://frontend/src/pages/AdminPage.jsx)
- [CodeEntryForm.jsx](file://frontend/src/components/student/CodeEntryForm.jsx)
- [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx)
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
- [QrScannerCard.jsx](file://frontend/src/components/student/QrScannerCard.jsx)
- [Button.jsx](file://frontend/src/components/ui/Button.jsx)
- [Card.jsx](file://frontend/src/components/ui/Card.jsx)
- [Spinner.jsx](file://frontend/src/components/ui/Spinner.jsx)
- [StatusBanner.jsx](file://frontend/src/components/ui/StatusBanner.jsx)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [api.js](file://frontend/src/lib/api.js)
- [auth.js](file://frontend/src/lib/auth.js)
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
This document describes the React + Vite frontend application for EduLedger. It explains how routing, role-based access control, and dashboards are organized; how students verify identity, register devices, and scan attendance codes; how instructors manage live sessions; how HODs review approvals; and how admins monitor system state. It also documents UI components, camera integration, QR scanning, real-time updates via Socket.IO, responsive design, accessibility, and browser compatibility.

## Project Structure
The frontend is a React 18 application built with Vite and styled with Tailwind CSS. The entry point renders the router and global styles. Routing is centralized in the root component, which enforces authentication and role-based access. Pages implement role-specific dashboards, while reusable UI primitives live under shared components.

```mermaid
graph TB
Main["main.jsx<br/>React entry"] --> Router["BrowserRouter"]
Router --> App["App.jsx<br/>Routes + guards"]
App --> Student["StudentPage.jsx"]
App --> Instructor["InstructorPage.jsx"]
App --> Hod["HodPage.jsx"]
App --> Admin["AdminPage.jsx"]
App --> Timetable["Timetable.jsx"]
App --> Attendance["Attendance.jsx"]
App --> Login["LoginPage.jsx"]
App --> Register["RegisterPage.jsx"]
App --> Setup["SetupPage.jsx"]
```

**Diagram sources**
- [main.jsx:8-14](file://frontend/src/main.jsx#L8-L14)
- [App.jsx:81-103](file://frontend/src/App.jsx#L81-L103)

**Section sources**
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [package.json:1-28](file://frontend/package.json#L1-L28)
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

## Core Components
- Authentication and routing guard:
  - Protected routes load the current user from the backend and pass it through context.
  - RoleRoute restricts pages to specific roles or role arrays.
  - Unauthenticated users are redirected to login; unknown routes redirect to login.
- API client:
  - Adds Bearer tokens, throws structured ApiError objects, and handles 401 by logging out.
- Socket.IO client:
  - Creates one socket per session, authenticates handshakes with the stored token, and retries refused connections.

Key responsibilities:
- App.jsx: route definitions, protected routes, role enforcement.
- lib/api.js: HTTP wrapper and error model.
- lib/auth.js: token storage, logout, role path mapping.
- lib/socket.js: session-scoped Socket.IO connections.

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [api.js:1-64](file://frontend/src/lib/api.js#L1-L64)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Architecture Overview
The application follows a layered structure:
- Presentation layer: React pages and components.
- State layer: Local component state plus context-passed user data.
- Integration layer: REST API calls and WebSocket events.
- Infrastructure: Vite dev server proxying API and Socket.IO to Flask.

```mermaid
graph TB
subgraph "Browser"
UI["React Pages & Components"]
Router["react-router-dom"]
Auth["lib/auth.js"]
Http["lib/api.js"]
Sock["lib/socket.js"]
end
subgraph "Vite Dev Server"
Proxy["Proxy /api and /socket.io"]
end
subgraph "Backend (Flask)"
API["REST Endpoints"]
WS["Socket.IO Server"]
end
UI --> Router
UI --> Http
UI --> Sock
Http --> Proxy
Sock --> Proxy
Proxy --> API
Proxy --> WS
```

**Diagram sources**
- [App.jsx:81-103](file://frontend/src/App.jsx#L81-L103)
- [api.js:1-64](file://frontend/src/lib/api.js#L1-L64)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [vite.config.js:8-24](file://frontend/vite.config.js#L8-L24)

## Detailed Component Analysis

### Routing and Role-Based Access Control
- Public routes: login, registration endpoints, setup.
- Protected routes: student, instructor, hod, admin, timetable, attendance.
- Role enforcement:
  - RoleRoute checks the user’s role against allowed values.
  - getRolePath maps roles to default dashboard paths.

```mermaid
flowchart TD
Start(["Navigate"]) --> CheckToken{"Has token?"}
CheckToken --> |No| ToLogin["Redirect to /login"]
CheckToken --> |Yes| LoadUser["Load current user"]
LoadUser --> Error{"Load failed?"}
Error --> |Yes| ShowError["Show retry/logout"]
Error --> |No| RoleCheck{"Allowed role?"}
RoleCheck --> |No| RedirectRole["Redirect to role path"]
RoleCheck --> |Yes| RenderOutlet["Render page"]
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:47-49](file://frontend/src/lib/auth.js#L47-L49)

**Section sources**
- [App.jsx:18-103](file://frontend/src/App.jsx#L18-L103)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)

### Student Interface: Device Registration, Face Capture, and Attendance Scanning
StudentPage orchestrates:
- One-time device registration bound to a student ID.
- Identity verification using a captured face image.
- QR code scanning or manual 6-digit code entry.
- On-chain attendance confirmation display.

```mermaid
sequenceDiagram
participant U as "Student"
participant SP as "StudentPage.jsx"
participant DC as "DeviceRegistrationCard.jsx"
participant FC as "FaceCaptureCard.jsx"
participant QS as "QrScannerCard.jsx"
participant CE as "CodeEntryForm.jsx"
participant API as "lib/api.js"
U->>DC : Enter student ID and register device
DC->>API : POST /student/register-device
API-->>DC : Success or error
U->>FC : Capture photo
FC-->>SP : onCapture(image)
SP->>API : POST /attendance/verify-identity
API-->>SP : {verification_token, expires_in, deadline}
alt QR mode
U->>QS : Scan projected QR
QS-->>SP : onScan({session_id, nonce})
else Code mode
U->>CE : Type 6-digit code
CE-->>SP : onSubmit(code)
end
SP->>API : POST /attendance/scan
API-->>SP : Attendance result
SP-->>U : Show locked attendance
```

**Diagram sources**
- [StudentPage.jsx:97-218](file://frontend/src/pages/StudentPage.jsx#L97-L218)
- [DeviceRegistrationCard.jsx:12-63](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L12-L63)
- [FaceCaptureCard.jsx:12-65](file://frontend/src/components/student/FaceCaptureCard.jsx#L12-L65)
- [QrScannerCard.jsx:30-91](file://frontend/src/components/student/QrScannerCard.jsx#L30-L91)
- [CodeEntryForm.jsx:18-67](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L67)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

#### Student Page Flow
```mermaid
flowchart TD
Idle["Idle"] --> Camera["Capture Face"]
Camera --> Verifying["Verify Identity"]
Verifying --> Scanner["Scan QR or Enter Code"]
Scanner --> Success["Attendance Locked"]
Verifying --> Enroll["Demo Enrollment (if needed)"]
Enroll --> Verifying
Success --> Idle
```

**Diagram sources**
- [StudentPage.jsx:17-23](file://frontend/src/pages/StudentPage.jsx#L17-L23)
- [StudentPage.jsx:242-450](file://frontend/src/pages/StudentPage.jsx#L242-L450)

**Section sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)
- [CodeEntryForm.jsx:1-68](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L68)

### Instructor Dashboard: Live Session Management
InstructorPage provides:
- Polling for scheduled classes.
- Starting a live session that projects rotating QR codes.
- Exporting reports.
- Workload tab and grade correction requests.

```mermaid
sequenceDiagram
participant I as "Instructor"
participant IP as "InstructorPage.jsx"
participant LSC as "LiveSessionCard.jsx"
participant API as "lib/api.js"
I->>IP : Select class and start session
IP->>API : POST /session/start
API-->>IP : Session metadata
IP->>LSC : Render live session
Note over LSC : Projects rotating QR and tracks attendees
```

**Diagram sources**
- [InstructorPage.jsx:68-87](file://frontend/src/pages/InstructorPage.jsx#L68-L87)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)

### HOD Panel: Approvals and Timetable Tools
HodPage includes:
- Timetable upload card for CSV/XLSX imports.
- Institution export tool.
- Grade corrections review panel.
- Workload audit log.

```mermaid
flowchart TD
Upload["Upload Timetable File"] --> Validate["Validate file type and columns"]
Validate --> Submit["POST /hod/timetable/upload"]
Submit --> Result["Show created/rejected rows"]
```

**Diagram sources**
- [HodPage.jsx:12-132](file://frontend/src/pages/HodPage.jsx#L12-L132)

**Section sources**
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)

### Admin Tools: Governance Status and Oversight
AdminPage exposes:
- Governance status readout.
- Institution export.
- Read-only grade corrections oversight.
- System-wide workload audit log.

```mermaid
sequenceDiagram
participant A as "Admin"
participant AP as "AdminPage.jsx"
participant GSC as "GovernanceStatusCard.jsx"
participant API as "lib/api.js"
A->>GSC : Refresh governance status
GSC->>API : GET /governance/status
API-->>GSC : Status object
GSC-->>A : Display lock/admin/root address
```

**Diagram sources**
- [AdminPage.jsx:12-63](file://frontend/src/pages/AdminPage.jsx#L12-L63)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)

### UI Component Library
Shared primitives used across dashboards:

- Button
  - Props: variant, loading, disabled, type, className, children, ...rest.
  - Behavior: shows Spinner when loading; disables when loading or disabled; supports primary/secondary/danger variants.
  - Events: forwards all click-related props via rest spread.

- Card
  - Props: title, description, footer, className, children.
  - Behavior: optional header sections; consistent padding and border styling.

- Spinner
  - Props: className.
  - Behavior: accessible loading indicator with role="status".

- StatusBanner
  - Props: tone, title, detail, className, children.
  - Behavior: semantic alert/status region; supports success/error/warning/info tones.

```mermaid
classDiagram
class Button {
+variant
+loading
+disabled
+type
+className
+children
+onClick()
}
class Card {
+title
+description
+footer
+className
+children
}
class Spinner {
+className
}
class StatusBanner {
+tone
+title
+detail
+className
+children
}
```

**Diagram sources**
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)
- [Spinner.jsx:1-11](file://frontend/src/components/ui/Spinner.jsx#L1-L11)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

**Section sources**
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)
- [Spinner.jsx:1-11](file://frontend/src/components/ui/Spinner.jsx#L1-L11)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

### Camera Integration and QR Scanning
- useCamera hook:
  - Opens getUserMedia with facingMode support.
  - Manages stream lifecycle and errors.
  - Provides videoRef, status, error, and retry.

- FaceCaptureCard:
  - Draws the active video frame onto a hidden canvas and returns a PNG data URL.

- QrScannerCard:
  - Continuously decodes frames using jsQR.
  - Parses compact JSON payload containing session_id and nonce.
  - Shows countdown timer and prevents duplicate submissions.

```mermaid
flowchart TD
Start["Start Camera"] --> Ready{"Stream ready?"}
Ready --> |No| Error["Show camera error + retry"]
Ready --> |Yes| Decode["Decode frames with jsQR"]
Decode --> Valid{"Valid attendance QR?"}
Valid --> |No| Hint["Hint: point at instructor's QR"]
Valid --> |Yes| Submit["onScan(payload)"]
Submit --> Busy{"Submission busy?"}
Busy --> |Yes| Wait["Pause decoding until done"]
Busy --> |No| Done["Proceed to attendance lock"]
```

**Diagram sources**
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [FaceCaptureCard.jsx:12-65](file://frontend/src/components/student/FaceCaptureCard.jsx#L12-L65)
- [QrScannerCard.jsx:10-91](file://frontend/src/components/student/QrScannerCard.jsx#L10-L91)

**Section sources**
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [QrScannerCard.jsx:1-189](file://frontend/src/components/student/QrScannerCard.jsx#L1-L189)

### Real-Time Updates via Socket.IO
- connectSession(sessionId):
  - Returns null if no token.
  - Reuses existing sockets per session and refreshes auth token before reconnect.
  - Retries refused handshakes every 3 seconds.

- joinSession(sessionId):
  - Emits join_session with the session id.

- leaveSession(sessionId):
  - Removes listeners and disconnects.

```mermaid
sequenceDiagram
participant IP as "InstructorPage.jsx"
participant SOCK as "lib/socket.js"
participant WS as "Socket.IO Server"
IP->>SOCK : connectSession(sessionId)
SOCK->>WS : io(path="/socket.io", auth={token})
WS-->>SOCK : connect_error (if token invalid)
SOCK->>WS : retry after RETRY_MS
IP->>SOCK : joinSession(sessionId)
SOCK->>WS : emit("join_session", {session_id})
```

**Diagram sources**
- [socket.js:31-86](file://frontend/src/lib/socket.js#L31-L86)
- [InstructorPage.jsx:68-87](file://frontend/src/pages/InstructorPage.jsx#L68-L87)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Dependency Analysis
Frontend dependencies include React, react-router-dom, socket.io-client, jsqr, and Tailwind CSS. Vite proxies API and Socket.IO to the Flask backend during development.

```mermaid
graph LR
Pkg["package.json"] --> React["react"]
Pkg --> RRD["react-router-dom"]
Pkg --> SIO["socket.io-client"]
Pkg --> JSQR["jsqr"]
Pkg --> TW["tailwindcss"]
Vite["vite.config.js"] --> ProxyAPI["Proxy /api -> Flask"]
Vite --> ProxyWS["Proxy /socket.io -> Flask"]
```

**Diagram sources**
- [package.json:14-26](file://frontend/package.json#L14-L26)
- [vite.config.js:8-24](file://frontend/vite.config.js#L8-L24)

**Section sources**
- [package.json:1-28](file://frontend/package.json#L1-L28)
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

## Performance Considerations
- Camera decoding loop:
  - Uses requestAnimationFrame and willReadFrequently canvas context to optimize frame processing.
  - Pauses decoding while submission is in flight to avoid redundant work.
- Polling:
  - Instructor classes are polled at a fixed interval; debouncing is implicit via in-flight guard.
- Socket.IO:
  - One connection per session avoids cross-session event leakage.
  - Retry logic mitigates transient network issues.
- Token handling:
  - Tokens are refreshed before reconnection attempts to reduce 401 churn.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Camera unavailable:
  - Ensure HTTPS or localhost origin; check browser permissions; use retry flow.
- QR not recognized:
  - Point at the instructor’s projected QR; ensure lighting and focus; switch to manual code entry.
- Verification window expired:
  - Re-verify face to obtain a new token.
- Network/backend unreachable:
  - Verify Flask is running on port 5000 and Vite proxy is configured.
- 401 Unauthorized:
  - Application logs out and redirects to login; re-authenticate.

**Section sources**
- [FaceCaptureCard.jsx:38-51](file://frontend/src/components/student/FaceCaptureCard.jsx#L38-L51)
- [QrScannerCard.jsx:132-145](file://frontend/src/components/student/QrScannerCard.jsx#L132-L145)
- [QrScannerCard.jsx:164-170](file://frontend/src/components/student/QrScannerCard.jsx#L164-L170)
- [api.js:36-64](file://frontend/src/lib/api.js#L36-L64)

## Conclusion
The frontend implements a secure, role-aware interface for student attendance, instructor session management, HOD approvals, and admin oversight. It integrates camera capture, QR scanning, and real-time updates while maintaining clear separation between presentation, state, and integration layers. The design emphasizes usability, accessibility, and resilience to common runtime conditions.