# State Management & Data Flow

<cite>
**Referenced Files in This Document**
- [main.jsx](file://frontend/src/main.jsx)
- [App.jsx](file://frontend/src/App.jsx)
- [api.js](file://frontend/src/lib/api.js)
- [auth.js](file://frontend/src/lib/auth.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
- [camera.js](file://frontend/src/lib/camera.js)
- [LoginPage.jsx](file://frontend/src/pages/LoginPage.jsx)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [LiveSessionCard.jsx](file://frontend/src/components/instructor/LiveSessionCard.jsx)
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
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
This document explains how the frontend manages state and data flow for EduLedger. It covers:
- Local component state using React hooks
- Global-like authentication state through route context
- API client abstraction with error handling and token management
- Real-time updates via Socket.IO
- Camera access, form state, and multi-step flows
- Data fetching patterns, loading states, optimistic behavior, persistence, and memory cleanup

The application is a React SPA wrapped in `BrowserRouter`, with role-based protected routes, an HTTP API client, and a Socket.IO client for live attendance.

## Project Structure
At runtime, React renders the app inside a router. The root entry sets up routing, while `App.jsx` defines public routes, protected routes, and role guards. Feature pages own their local state and call shared libraries for API, authentication, sockets, and camera utilities.

```mermaid
graph TB
Entry["frontend/src/main.jsx"] --> Router["React Router<br/>BrowserRouter"]
Router --> App["frontend/src/App.jsx"]
App --> Protected["ProtectedRoutes<br/>role guard + user context"]
App --> Public["Public Routes<br/>login / register / setup"]
Protected --> Pages["Feature Pages<br/>Student / Instructor / HOD / Admin"]
Pages --> Api["lib/api.js"]
Pages --> Auth["lib/auth.js"]
Pages --> Sockets["lib/socket.js"]
Pages --> CameraHook["hooks/useCamera.js"]
CameraHook --> CameraLib["lib/camera.js"]
```

**Diagram sources**
- [main.jsx:8-14](file://frontend/src/main.jsx#L8-L14)
- [App.jsx:18-101](file://frontend/src/App.jsx#L18-L101)

**Section sources**
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)

## Core Components
- **API client**: Centralized fetch wrapper that attaches bearer tokens, normalizes errors into `ApiError`, handles file downloads, and redirects on unauthorized responses.
- **Authentication layer**: Stores the JWT in `localStorage` (with tab-only fallback), exposes login/load/logout helpers, maps roles to dashboard paths, and disconnects sockets on logout.
- **Socket manager**: Creates one socket per session room, re-authenticates on handshake failures, retries connection errors, and cleans up listeners and timers.
- **Camera hook**: Encapsulates `getUserMedia`, stream lifecycle, video attachment, retry logic, and error state.
- **Pages and components**: Own UI state, orchestrate API calls, manage step machines, polling, and real-time subscriptions.

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)

## Architecture Overview
The frontend follows a layered pattern:
- Presentation layer: Pages and components manage UI state and user interactions.
- Domain orchestration: Page-level functions coordinate steps, polling, and real-time events.
- Infrastructure layer: `api.js`, `auth.js`, `socket.js`, and `useCamera.js` provide reusable capabilities.

```mermaid
sequenceDiagram
participant User as "User"
participant Login as "LoginPage.jsx"
participant Auth as "lib/auth.js"
participant Api as "lib/api.js"
participant Router as "React Router"
participant App as "App.jsx"
User->>Login : Enter credentials and submit
Login->>Auth : login(email, password)
Auth->>Api : POST /auth/login
Api-->>Auth : { token, user }
Auth->>Auth : storeToken(token)
Auth-->>Login : user
Login->>Router : navigate(rolePath)
Router->>App : render protected route
App->>App : ProtectedRoutes loads user
App-->>User : Outlet with user context
```

**Diagram sources**
- [LoginPage.jsx:55-68](file://frontend/src/pages/LoginPage.jsx#L55-L68)
- [auth.js:51-62](file://frontend/src/lib/auth.js#L51-L62)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [App.jsx:18-71](file://frontend/src/App.jsx#L18-L71)

## Detailed Component Analysis

### Authentication State and Route Context
- `App.jsx` implements `ProtectedRoutes`:
  - Reads the stored token.
  - Calls `loadUser()` to validate the session and populate user context.
  - Shows loading or error states with retry and logout options.
  - Passes the authenticated user down via `Outlet context`.
- Role guards (`RoleRoute`) redirect users based on their role.

```mermaid
flowchart TD
Start(["Render ProtectedRoutes"]) --> HasToken{"Has token?"}
HasToken --> |No| Redirect["Navigate to /login"]
HasToken --> |Yes| LoadUser["Call loadUser()"]
LoadUser --> Loaded{"User loaded?"}
Loaded --> |No| ShowError["Show error with Retry/Logout"]
Loaded --> |Yes| ProvideContext["Provide user via Outlet context"]
ProvideContext --> End(["Render child routes"])
```

**Diagram sources**
- [App.jsx:18-71](file://frontend/src/App.jsx#L18-L71)

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:64-70](file://frontend/src/lib/auth.js#L64-L70)

### API Client Abstraction and Error Handling
- `api.js` provides:
  - A typed `ApiError` carrying status, code, check name, and details.
  - Automatic bearer token injection from `auth.js`.
  - JSON body serialization and multipart support for `FormData`.
  - Network error normalization.
  - Unauthorized response handling: clears session and redirects to `/login`, except when the backend explicitly signals a substitute token issue.
  - File download helper that extracts filename from headers.

```mermaid
flowchart TD
Call["api(path, options)"] --> BuildHeaders["Attach Authorization header"]
BuildHeaders --> Fetch["fetch(BASE + path)"]
Fetch --> Ok{"response.ok?"}
Ok --> |No| Handle401{"status === 401 and not substitute_token?"}
Handle401 --> |Yes| Logout["logout() + redirect"]
Handle401 --> |No| ThrowErr["throw ApiError(status, payload)"]
Ok --> |Yes| Parse["Parse JSON payload"]
Parse --> Return["Return payload"]
```

**Diagram sources**
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### Real-Time Data Updates via Socket.IO
- `socket.js` manages:
  - One socket per session ID, keyed by stringified session ID.
  - Re-authentication on handshake failure by refreshing the token before reconnecting.
  - Connection error retry with exponential backoff avoided; it uses a fixed interval.
  - Cleanup of listeners, timers, and disconnection on leave or logout.

```mermaid
sequenceDiagram
participant Panel as "LiveAttendancePanel"
participant Sock as "lib/socket.js"
participant Server as "Backend Socket.IO"
Panel->>Sock : joinSession(sessionId)
Sock->>Sock : connectSession(sessionId)
Sock->>Server : io({ auth : { token } })
Server-->>Sock : connect_error (if invalid/expired token)
Sock->>Sock : refresh token and reconnect
Sock->>Server : emit("join_session", { session_id })
Server-->>Panel : student_checked_in / session_ended
```

**Diagram sources**
- [socket.js:31-85](file://frontend/src/lib/socket.js#L31-L85)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

### Camera Hook Implementation
- `useCamera.js` encapsulates:
  - Video element reference and media stream reference.
  - Lifecycle-aware acquisition of `getUserMedia`.
  - Auto-play and muted inline playback.
  - Error and ready states, plus a retry function.
  - Proper cleanup of tracks on unmount.

```mermaid
flowchart TD
Init["useCamera(facingMode)"] --> CheckAPI{"mediaDevices available?"}
CheckAPI --> |No| SetError["Set status=error"]
CheckAPI --> |Yes| GetUser["getUserMedia(video)"]
GetUser --> Success{"Stream acquired?"}
Success --> |No| SetError
Success --> |Yes| Attach["Attach stream to <video>"]
Attach --> Play["video.play()"]
Play --> Ready["Set status=ready"]
Ready --> Cleanup["On unmount: stop tracks"]
```

**Diagram sources**
- [useCamera.js:8-67](file://frontend/src/hooks/useCamera.js#L8-L67)

**Section sources**
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)

### Form State Handling and Multi-Step Flows
- Student attendance flow:
  - Uses a step machine (`IDLE`, `CAMERA`, `VERIFYING`, `SCANNER`, `SUCCESS`).
  - Manages device registration state, enrollment flow, verification token, scan result, and error states.
  - Persists device and student IDs in `localStorage` with in-memory fallback.
  - Handles both QR scanning and manual numeric code submission.
  - Treats specific backend codes as success cases (e.g., already locked).

```mermaid
stateDiagram-v2
[*] --> Idle
Idle --> Camera : "Start attendance"
Camera --> Verifying : "Capture face"
Verifying --> Scanner : "Identity verified"
Verifying --> Camera : "Try again"
Verifying --> Scanner : "Enroll face and continue"
Scanner --> Success : "Scan or enter code"
Scanner --> Verifying : "Re-verify"
Success --> Idle : "Done"
```

**Diagram sources**
- [StudentPage.jsx:17-83](file://frontend/src/pages/StudentPage.jsx#L17-L83)
- [StudentPage.jsx:126-229](file://frontend/src/pages/StudentPage.jsx#L126-L229)

**Section sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)

### Live Session Management and Polling
- Instructor page:
  - Polls faculty classes every few seconds.
  - Starts a session and displays a live session card.
- Live session card:
  - Polls the rotating QR endpoint.
  - Computes countdown using server time offset.
  - Ends sessions and handles backend-closed scenarios.
  - Integrates with the live attendance panel for real-time roster updates.

```mermaid
sequenceDiagram
participant Inst as "InstructorPage.jsx"
participant Card as "LiveSessionCard.jsx"
participant Api as "lib/api.js"
participant Panel as "LiveAttendancePanel"
Inst->>Api : GET /workload/faculty/classes
Api-->>Inst : classes[]
Inst->>Api : POST /session/start
Api-->>Inst : session metadata
Inst->>Card : render with session
Card->>Api : GET /session/ : id/qr (every 2s)
Api-->>Card : qr image, nonce, rotation_seconds
Card->>Panel : sessionId
Panel->>Panel : subscribe via socket.js
Card->>Api : POST /session/ : id/end
Api-->>Card : count
Card-->>Inst : onEnded(reason)
```

**Diagram sources**
- [InstructorPage.jsx:43-87](file://frontend/src/pages/InstructorPage.jsx#L43-L87)
- [LiveSessionCard.jsx:43-78](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L78)
- [LiveSessionCard.jsx:98-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L98-L126)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveSessionCard.jsx:1-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L1-L269)

### Data Fetching Patterns, Loading States, and Optimistic Updates
- **Loading states**:
  - Login page shows checking and submitting states.
  - Protected routes show a spinner while validating the user.
  - Student page shows spinners during identity verification and enrollment.
  - Live session card shows initial loading until the first QR poll succeeds.
- **Optimistic updates**:
  - Ending a session sets internal flags before the API call to prevent race conditions with QR polling.
  - Already-locked attendance is treated as success even if the backend rejects duplicate scans.
- **Error handling**:
  - API errors are normalized and surfaced via banners.
  - Camera errors are translated into human-readable messages.
  - Socket handshake failures trigger token refresh and reconnection.

**Section sources**
- [LoginPage.jsx:19-68](file://frontend/src/pages/LoginPage.jsx#L19-L68)
- [App.jsx:24-69](file://frontend/src/App.jsx#L24-L69)
- [StudentPage.jsx:126-229](file://frontend/src/pages/StudentPage.jsx#L126-L229)
- [LiveSessionCard.jsx:98-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L98-L126)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)

## Dependency Analysis
The following diagram shows key module dependencies and relationships:

```mermaid
graph LR
App["App.jsx"] --> Auth["lib/auth.js"]
LoginPage["LoginPage.jsx"] --> Auth
LoginPage --> Api["lib/api.js"]
StudentPage["StudentPage.jsx"] --> Api
StudentPage --> CameraHook["hooks/useCamera.js"]
FaceCaptureCard["FaceCaptureCard.jsx"] --> CameraHook
CameraHook --> CameraLib["lib/camera.js"]
InstructorPage["InstructorPage.jsx"] --> Api
LiveSessionCard["LiveSessionCard.jsx"] --> Api
Api --> Auth
Socket["lib/socket.js"] --> Auth
```

**Diagram sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveSessionCard.jsx:1-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L1-L269)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Performance Considerations
- **Polling intervals**:
  - Faculty classes are polled every 5 seconds; QR rotation is polled every 2 seconds. These intervals balance responsiveness with network load.
- **Connection pooling**:
  - Socket connections are keyed by session ID to avoid duplicates and ensure one socket per room.
- **Memory cleanup**:
  - Camera streams are stopped on unmount.
  - Socket listeners and timers are cleared on leave/disconnect.
  - Abort checks (`active`, `cancelled`, `stoppedRef`) prevent state updates after unmount.
- **State minimization**:
  - Local state is kept close to where it is used; global state is limited to authentication and route context.
- **Storage resilience**:
  - Token storage falls back to in-memory when `localStorage` is unavailable, preventing crashes in restricted environments.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- **Unauthorized or expired token**:
  - The API client logs out and redirects to `/login` unless the backend indicates a substitute token issue.
- **Camera permission or hardware issues**:
  - Use `describeCameraError` to map browser errors to friendly messages and offer retry or cancel actions.
- **Socket handshake failures**:
  - The socket manager refreshes the token and retries connection; ensure the user remains logged in.
- **Already-locked attendance**:
  - Treated as success; display appropriate messaging without blocking the user.
- **Session ended remotely**:
  - Live session card stops polling and notifies the parent component to return to class selection.

**Section sources**
- [api.js:53-61](file://frontend/src/lib/api.js#L53-L61)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [StudentPage.jsx:144-176](file://frontend/src/pages/StudentPage.jsx#L144-L176)
- [LiveSessionCard.jsx:57-66](file://frontend/src/components/instructor/LiveSessionCard.jsx#L57-L66)

## Conclusion
EduLedger’s frontend uses a pragmatic state model:
- Local React state for UI and workflow control
- Route context for authenticated user information
- A robust API client for consistent error handling and token management
- A resilient Socket.IO client for real-time attendance updates
- A reusable camera hook with proper lifecycle management

These patterns produce clear data flows, predictable loading and error states, and safe cleanup of resources, making the system maintainable and user-friendly.