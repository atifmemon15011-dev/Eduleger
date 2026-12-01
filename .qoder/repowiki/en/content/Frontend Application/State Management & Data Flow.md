# State Management & Data Flow

<cite>
**Referenced Files in This Document**
- [main.jsx](file://frontend/src/main.jsx)
- [App.jsx](file://frontend/src/App.jsx)
- [api.js](file://frontend/src/lib/api.js)
- [auth.js](file://frontend/src/lib/auth.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
- [LoginPage.jsx](file://frontend/src/pages/LoginPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [LiveAttendancePanel.jsx](file://frontend/src/components/instructor/LiveAttendancePanel.jsx)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
- [authMessages.js](file://frontend/src/lib/authMessages.js)
- [vite.config.js](file://frontend/vite.config.js)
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
This document explains the frontend state management and data flow architecture for the EduLedger application. It focuses on:

- The REST API client and how it handles authentication, errors, and file downloads.
- JWT-based authentication state, including login, token persistence, role-based routing, and logout.
- WebSocket connection handling using Socket.IO for live attendance updates.
- Device integration through the `useCamera` hook for camera access and stream lifecycle management.
- Synchronization between local UI state and server state, including optimistic updates and error recovery.
- Error handling strategies and user-facing message mapping.
- Real-time collaboration features such as live check-in rosters and session lifecycle events.

The goal is to make these patterns clear for both developers and non-technical readers who need to understand how the frontend keeps the UI consistent with backend state while providing a responsive experience.

## Project Structure
The relevant frontend code is organized into layers:

- Entry point and routing: `main.jsx`, `App.jsx`.
- Core libraries: `lib/api.js`, `lib/auth.js`, `lib/socket.js`, `lib/attendanceMessages.js`, `lib/authMessages.js`.
- Custom hooks: `hooks/useCamera.js`.
- Pages: `pages/LoginPage.jsx`, `pages/InstructorPage.jsx`.
- Feature components: `components/instructor/LiveAttendancePanel.jsx`.
- Development proxy configuration: `vite.config.js`.

```mermaid
graph TB
Main["main.jsx"] --> App["App.jsx"]
App --> LoginPage["LoginPage.jsx"]
App --> InstructorPage["InstructorPage.jsx"]
InstructorPage --> LiveAttendancePanel["LiveAttendancePanel.jsx"]
App --> AuthLib["lib/auth.js"]
LoginPage --> ApiLib["lib/api.js"]
InstructorPage --> ApiLib
LiveAttendancePanel --> ApiLib
LiveAttendancePanel --> SocketLib["lib/socket.js"]
ApiLib --> AuthLib
SocketLib --> AuthLib
LoginPage --> AttendanceMessages["lib/attendanceMessages.js"]
InstructorPage --> AttendanceMessages
LoginPage --> AuthMessages["lib/authMessages.js"]
App --> ViteConfig["vite.config.js"]
```

**Diagram sources**
- [main.jsx:8-14](file://frontend/src/main.jsx#L8-L14)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [authMessages.js:1-59](file://frontend/src/lib/authMessages.js#L1-L59)
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

**Section sources**
- [main.jsx:8-14](file://frontend/src/main.jsx#L8-L14)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

## Core Components
This section summarizes the core modules that implement state management and data flow.

### REST API Client (`lib/api.js`)
- Provides a typed fetch wrapper around `/api/v1`.
- Automatically attaches the JWT bearer token when available.
- Throws a structured `ApiError` containing status, error code, check name, and details.
- Handles network failures and non-JSON responses gracefully.
- On HTTP 401 (except specific domain checks), it logs out the user and redirects to `/login`.
- Includes a download helper for authenticated blob retrieval with filename extraction.

Key responsibilities:
- Centralized request/response handling.
- Consistent error shape for UI consumers.
- Token injection without leaking credentials into URLs.
- Redirect logic tied to authentication state.

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### Authentication State (`lib/auth.js`)
- Stores the JWT token in `localStorage` with a fallback to in-memory storage if browser storage is blocked.
- Exposes `getToken`, `login`, `loadUser`, `logout`, and `getRolePath`.
- Validates login responses to ensure a token and supported role are present.
- Loads the current user profile via `/auth/me`.
- Clears the socket connection on logout to avoid orphaned authenticated connections.

Key responsibilities:
- Secure token persistence and retrieval.
- Role-to-route mapping.
- Session cleanup during logout.

**Section sources**
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)

### WebSocket Connection Manager (`lib/socket.js`)
- Manages one Socket.IO connection per watched session.
- Sends the current JWT token as `auth.token` during handshake.
- Retries refused handshakes by refreshing the token before reconnecting.
- Tracks active sockets and cleans up listeners and timers.
- Provides `connectSession`, `joinSession`, `leaveSession`, and `disconnectSocket`.

Key responsibilities:
- Per-session connection isolation.
- Robust reconnection and token refresh.
- Lifecycle management for real-time features.

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

### Camera Hook (`hooks/useCamera.js`)
- Requests camera access using `getUserMedia`.
- Attaches the media stream to a provided `<video>` element reference.
- Manages stream lifecycle: start on mount, stop on unmount.
- Exposes status, error, and a retry function.
- Handles missing APIs, permission errors, and autoplay policies.

Key responsibilities:
- Device integration abstraction.
- Safe resource cleanup.
- User-friendly error states.

**Section sources**
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)

### Routing and Protected Routes (`App.jsx`)
- Wraps protected routes with a guard that loads the user profile from the stored token.
- Displays loading and error states while validating the account.
- Uses role-based route guards to redirect users to their correct dashboard.
- Integrates public pages like login, registration, and setup outside the protected layer.

Key responsibilities:
- Route-level authentication.
- Role-based navigation.
- User context propagation to child routes.

**Section sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)

### Login Page (`pages/LoginPage.jsx`)
- Calls `login` to authenticate and stores the token via `auth.js`.
- Navigates to the appropriate role path after successful login.
- Checks system initialization status and shows setup guidance when needed.
- Displays user-friendly errors using message mappers.

Key responsibilities:
- Authentication workflow.
- System readiness hints.
- Error presentation.

**Section sources**
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)

### Instructor Dashboard (`pages/InstructorPage.jsx`)
- Polls faculty classes periodically.
- Starts live attendance sessions via REST.
- Renders the live session card and delegates real-time roster updates to `LiveAttendancePanel`.
- Shows workload and grade correction tabs.

Key responsibilities:
- Session orchestration.
- Tabbed dashboard state.
- Integration with live attendance panel.

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)

### Live Attendance Panel (`components/instructor/LiveAttendancePanel.jsx`)
- Connects to the Socket.IO room for a specific session.
- Loads the attendee list via REST and merges it with live events.
- Deduplicates rows by student ID and sorts by newest first.
- Highlights newly checked-in students briefly.
- Reports connection status and handles session end events.

Key responsibilities:
- Real-time roster synchronization.
- Optimistic UI updates for new check-ins.
- Error and connection state reporting.

**Section sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)

### Error Message Mappers
- `attendanceMessages.js`: Maps structured backend errors to human-readable messages for attendance flows.
- `authMessages.js`: Maps structured backend errors to human-readable messages for registration and bootstrap flows.

Key responsibilities:
- Consistent user-facing error messaging.
- Layer-appropriate wording for shared error codes.

**Section sources**
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [authMessages.js:1-59](file://frontend/src/lib/authMessages.js#L1-L59)

### Development Proxy (`vite.config.js`)
- Proxies `/api` calls to Flask backend.
- Proxies `/socket.io` with WebSocket support for live attendance in development.

Key responsibilities:
- Same-origin development environment.
- WebSocket upgrade support.

**Section sources**
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

## Architecture Overview
The frontend follows a layered architecture:

- **Routing Layer**: React Router manages page navigation and role-based access.
- **State Layer**: Local component state holds UI state; tokens and roles are managed centrally.
- **Data Layer**: REST API client handles JSON endpoints; WebSocket manager handles real-time events.
- **Integration Layer**: Camera hook integrates device capabilities; message mappers translate backend errors.

```mermaid
graph TB
Browser["Browser"] --> Router["React Router"]
Router --> ProtectedRoutes["Protected Routes"]
ProtectedRoutes --> Dashboards["Dashboards<br/>Student / Instructor / HOD / Admin"]
Dashboards --> ApiClient["REST API Client"]
Dashboards --> SocketManager["WebSocket Manager"]
ApiClient --> Backend["Flask Backend"]
SocketManager --> Backend
Dashboards --> CameraHook["useCamera Hook"]
ApiClient --> ErrorMapper["Error Mappers"]
SocketManager --> ErrorMapper
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [socket.js:31-62](file://frontend/src/lib/socket.js#L31-L62)
- [useCamera.js:8-67](file://frontend/src/hooks/useCamera.js#L8-L67)
- [attendanceMessages.js:105-110](file://frontend/src/lib/attendanceMessages.js#L105-L110)

## Detailed Component Analysis

### Authentication Flow
The authentication flow combines REST login, token persistence, and route protection.

```mermaid
sequenceDiagram
participant User as "User"
participant Login as "LoginPage"
participant Auth as "auth.js"
participant Api as "api.js"
participant Router as "App.jsx"
User->>Login : Enter email and password
Login->>Auth : login(email, password)
Auth->>Api : POST /auth/login
Api-->>Auth : { token, user }
Auth->>Auth : storeToken(token)
Auth-->>Login : user object
Login->>Router : navigate(getRolePath(user.role))
Router->>Auth : loadUser()
Auth->>Api : GET /auth/me
Api-->>Auth : { user }
Auth-->>Router : user object
Router->>Router : render role-specific dashboard
```

**Diagram sources**
- [LoginPage.jsx:55-67](file://frontend/src/pages/LoginPage.jsx#L55-L67)
- [auth.js:51-62](file://frontend/src/lib/auth.js#L51-L62)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [App.jsx:24-36](file://frontend/src/App.jsx#L24-L36)

**Section sources**
- [LoginPage.jsx:55-67](file://frontend/src/pages/LoginPage.jsx#L55-L67)
- [auth.js:51-62](file://frontend/src/lib/auth.js#L51-L62)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [App.jsx:24-36](file://frontend/src/App.jsx#L24-L36)

### REST API Client Behavior
The API client centralizes request handling and error shaping.

```mermaid
flowchart TD
Start(["Call api(path, options)"]) --> BuildOptions["Build headers and body"]
BuildOptions --> AddToken{"Has token?"}
AddToken --> |Yes| AttachBearer["Attach Authorization header"]
AddToken --> |No| SkipBearer["Skip bearer header"]
AttachBearer --> Fetch["fetch(BASE + path, options)"]
SkipBearer --> Fetch
Fetch --> TryJson{"Response JSON parseable?"}
TryJson --> |Yes| ParseJson["Parse payload"]
TryJson --> |No| EmptyPayload["Use null payload"]
ParseJson --> CheckStatus{"response.ok?"}
EmptyPayload --> CheckStatus
CheckStatus --> |No| Handle401{"status === 401 and not substitute_token?"}
Handle401 --> |Yes| LogoutAndRedirect["logout() and redirect to /login"]
Handle401 --> |No| ThrowApiError["throw ApiError(status, payload)"]
CheckStatus --> |Yes| ReturnPayload["return payload"]
LogoutAndRedirect --> ThrowApiError
```

**Diagram sources**
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

### WebSocket Connection Handling
The WebSocket manager ensures robust real-time communication for live attendance.

```mermaid
sequenceDiagram
participant Panel as "LiveAttendancePanel"
participant Socket as "socket.js"
participant Server as "Backend Socket.IO"
Panel->>Socket : connectSession(sessionId)
Socket->>Socket : getToken()
alt No token
Socket-->>Panel : null
else Has token
Socket->>Server : io({ path : "/socket.io", auth : { token } })
Server-->>Socket : connect_error (if handshake refused)
Socket->>Socket : retry with fresh token
Socket->>Server : join_session({ session_id })
Server-->>Socket : joined
Socket-->>Panel : socket instance
Panel->>Panel : loadAttendees()
Server-->>Panel : student_checked_in
Panel->>Panel : mergeRows(previous, incoming)
Server-->>Panel : session_ended
Panel->>Panel : final roster update and notify parent
end
```

**Diagram sources**
- [socket.js:31-62](file://frontend/src/lib/socket.js#L31-L62)
- [LiveAttendancePanel.jsx:84-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L84-L161)

**Section sources**
- [socket.js:31-62](file://frontend/src/lib/socket.js#L31-L62)
- [LiveAttendancePanel.jsx:84-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L84-L161)

### Camera Integration
The camera hook abstracts device access and stream lifecycle.

```mermaid
flowchart TD
Init["useCamera(facingMode)"] --> CheckAPI{"mediaDevices.getUserMedia available?"}
CheckAPI --> |No| SetError["setStatus('error') and setError(err)"]
CheckAPI --> |Yes| RequestStream["navigator.mediaDevices.getUserMedia(video)"]
RequestStream --> StreamOk{"Stream acquired?"}
StreamOk --> |No| SetError
StreamOk --> |Yes| AttachStream["Attach stream to videoRef"]
AttachStream --> PlayVideo["video.play()"]
PlayVideo --> Ready["setStatus('ready')"]
Ready --> Cleanup["onUnmount: stop tracks"]
```

**Diagram sources**
- [useCamera.js:15-63](file://frontend/src/hooks/useCamera.js#L15-L63)

**Section sources**
- [useCamera.js:15-63](file://frontend/src/hooks/useCamera.js#L15-L63)

### Data Synchronization Patterns
The live attendance panel demonstrates optimistic updates and reconciliation:

- Initial roster is loaded from REST.
- Live events are merged into local state without replacing previous data.
- Rows are deduplicated by student ID.
- New check-ins trigger visual feedback (flash effect).
- Reconnections reload the roster to catch missed events.

```mermaid
flowchart TD
LoadRoster["Load attendees from REST"] --> MergeIncoming["Merge incoming event rows"]
MergeIncoming --> Deduplicate["Deduplicate by student_id"]
Deduplicate --> SortNewest["Sort by checked_in_at descending"]
SortNewest --> UpdateUI["Update UI and flash new row"]
UpdateUI --> Reconnect{"Reconnected?"}
Reconnect --> |Yes| ReloadRoster["Reload full roster"]
Reconnect --> |No| WaitEvent["Wait for next event"]
```

**Diagram sources**
- [LiveAttendancePanel.jsx:38-49](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L38-L49)
- [LiveAttendancePanel.jsx:119-134](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L119-L134)
- [LiveAttendancePanel.jsx:142-154](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L142-L154)

**Section sources**
- [LiveAttendancePanel.jsx:38-49](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L38-L49)
- [LiveAttendancePanel.jsx:119-134](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L119-L134)
- [LiveAttendancePanel.jsx:142-154](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L142-L154)

### Error Handling Strategies
Errors are handled at multiple layers:

- Network errors throw `ApiError` with a generic message.
- HTTP 401 triggers logout and redirection unless it is a specific domain error.
- Structured backend errors include `check` and `error` fields.
- Message mappers convert structured errors into user-friendly text.
- WebSocket join errors are displayed with contextual guidance.

```mermaid
flowchart TD
ApiCall["REST or WebSocket call"] --> Response{"Response type"}
Response --> |HTTP Error| ApiError["ApiError(status, payload)"]
Response --> |Network Failure| ApiError
Response --> |Structured Error| MapMessage["Map check/error to human text"]
ApiError --> Handle401{"Is 401 and not substitute_token?"}
Handle401 --> |Yes| Logout["logout() and redirect"]
Handle401 --> |No| ShowBanner["Show StatusBanner with mapped message"]
MapMessage --> ShowBanner
```

**Diagram sources**
- [api.js:12-22](file://frontend/src/lib/api.js#L12-L22)
- [api.js:53-62](file://frontend/src/lib/api.js#L53-L62)
- [attendanceMessages.js:105-110](file://frontend/src/lib/attendanceMessages.js#L105-L110)
- [authMessages.js:53-58](file://frontend/src/lib/authMessages.js#L53-L58)

**Section sources**
- [api.js:12-22](file://frontend/src/lib/api.js#L12-L22)
- [api.js:53-62](file://frontend/src/lib/api.js#L53-L62)
- [attendanceMessages.js:105-110](file://frontend/src/lib/attendanceMessages.js#L105-L110)
- [authMessages.js:53-58](file://frontend/src/lib/authMessages.js#L53-L58)

## Dependency Analysis
The frontend dependencies form a clear hierarchy:

- `App.jsx` depends on `auth.js` for route protection and role mapping.
- `LoginPage.jsx` depends on `api.js` and `auth.js` for authentication.
- `InstructorPage.jsx` depends on `api.js` for session management and class polling.
- `LiveAttendancePanel.jsx` depends on `api.js` for roster loading and `socket.js` for live events.
- `socket.js` depends on `auth.js` for token injection.
- All error paths depend on message mappers for user-friendly output.

```mermaid
graph LR
App["App.jsx"] --> Auth["auth.js"]
LoginPage["LoginPage.jsx"] --> Api["api.js"]
LoginPage --> Auth
InstructorPage["InstructorPage.jsx"] --> Api
LivePanel["LiveAttendancePanel.jsx"] --> Api
LivePanel --> Socket["socket.js"]
Socket --> Auth
Api --> Messages["attendanceMessages.js / authMessages.js"]
Socket --> Messages
```

**Diagram sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [authMessages.js:1-59](file://frontend/src/lib/authMessages.js#L1-L59)

**Section sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [authMessages.js:1-59](file://frontend/src/lib/authMessages.js#L1-L59)

## Performance Considerations
- **Polling Interval**: The instructor dashboard polls faculty classes every five seconds. This balances freshness with network load.
- **Optimistic Updates**: Live check-ins are applied immediately to the UI, reducing perceived latency.
- **Deduplication**: Merging rows by student ID prevents duplicate entries and reduces unnecessary re-renders.
- **Connection Isolation**: One socket per session avoids cross-session data leakage and limits reconnection overhead.
- **Token Refresh**: Refused handshakes trigger token refresh before retry, minimizing failed attempts due to stale tokens.
- **Stream Cleanup**: The camera hook stops tracks on unmount to prevent memory leaks and battery drain.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their resolution paths:

- **Cannot reach backend**: Network errors indicate the Flask server may be down or the proxy misconfigured. Verify the backend is running and the Vite proxy targets are correct.
- **Authentication failures**: If login fails or the token is invalid, the API client logs out and redirects to `/login`. Ensure the backend returns a valid token and supported role.
- **Live attendance unavailable**: If the socket handshake is refused, the panel shows an offline state. Check that the user is logged in and the backend Socket.IO service is reachable.
- **Camera not available**: If `getUserMedia` is unsupported or permissions are denied, the camera hook sets an error state. Use a secure origin and grant camera permissions.
- **Export or attendance errors**: Structured backend errors are mapped to readable messages. Use the detailed error information to diagnose configuration or policy issues.

**Section sources**
- [api.js:36-64](file://frontend/src/lib/api.js#L36-L64)
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [useCamera.js:20-53](file://frontend/src/hooks/useCamera.js#L20-L53)
- [attendanceMessages.js:105-110](file://frontend/src/lib/attendanceMessages.js#L105-L110)
- [authMessages.js:53-58](file://frontend/src/lib/authMessages.js#L53-L58)

## Conclusion
The EduLedger frontend implements a clear separation of concerns:

- REST requests are centralized and consistently error-handled.
- Authentication state is persisted securely and integrated with routing.
- Real-time features use isolated WebSocket connections with robust reconnection logic.
- Device integration is abstracted behind a reusable hook.
- Data synchronization uses optimistic updates and reconciliation to maintain UI responsiveness.
- Error messages are mapped to user-friendly text across all layers.

This architecture supports scalable real-time collaboration, reliable authentication, and a smooth user experience even under network or device constraints.

[No sources needed since this section summarizes without analyzing specific files]