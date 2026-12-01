# WebSocket Real-time Communication

<cite>
**Referenced Files in This Document**
- [sockets.py](file://backend/app/sockets.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [auth.py](file://backend/app/services/auth.py)
- [socket.js](file://frontend/src/lib/socket.js)
- [LiveAttendancePanel.jsx](file://frontend/src/components/instructor/LiveAttendancePanel.jsx)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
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
This document explains the real-time attendance system built with Socket.IO. It covers how the backend authenticates WebSocket connections, manages per-session rooms, broadcasts live check-ins, and notifies observers when a session ends. It also documents the client-side connection lifecycle, event subscription model, message shapes, reconnection behavior, and security considerations for high-concurrency classroom environments.

The implementation is split between:
- Backend: Flask + Flask-SocketIO handlers, JWT handshake validation, session authorization, and event emission helpers.
- Frontend: A per-session Socket.IO client wrapper that connects, joins rooms, merges live events with REST roster data, and handles reconnection and logout.

## Project Structure
The WebSocket feature touches both backend and frontend modules:

```mermaid
graph TB
subgraph "Backend"
Sockets["Flask-SocketIO Handlers<br/>authentication, join, emit"]
LiveService["Live Attendance Service<br/>check-in mirror, payload, attendees"]
AttendanceAPI["REST Attendance API<br/>scan flow triggers live event"]
SessionsAPI["REST Session API<br/>start, QR, end, attendees"]
AuthService["Auth Service<br/>JWT decode, role checks"]
end
subgraph "Frontend"
SocketClient["Socket Client Wrapper<br/>connect, join, reconnect"]
Panel["Instructor Live Panel<br/>UI state, merge rows"]
AuthClient["Auth Utilities<br/>token access, logout"]
end
Panel --> SocketClient
SocketClient --> AuthClient
AttendanceAPI --> Sockets
SessionsAPI --> Sockets
Sockets --> LiveService
Sockets --> AuthService
```

**Diagram sources**
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [auth.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)

**Section sources**
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Core Components
- **WebSocket server**: Authenticates each connection using a JWT passed in the Socket.IO handshake, tracks active connections, authorizes room joins, and emits live events to session rooms.
- **Live attendance service**: Mirrors on-chain check-ins locally, builds consistent payloads, counts attendees, and exposes the full attendee list.
- **REST attendance API**: Performs identity verification, nonce/code validation, device binding, and on-chain locking; then mirrors the lock and emits a live check-in event.
- **REST session API**: Starts sessions, serves rotating QR codes, ends sessions, and returns the current attendee roster.
- **Client socket wrapper**: Creates one Socket.IO connection per watched session, sends the latest JWT, joins the correct room, and implements retry logic for refused handshakes and transport errors.
- **Instructor panel**: Subscribes to joined, join_error, student_checked_in, and session_ended events; merges live events with the REST roster; and displays connection status.

**Section sources**
- [sockets.py:44-167](file://backend/app/sockets.py#L44-L167)
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [socket.js:27-86](file://frontend/src/lib/socket.js#L27-L86)
- [LiveAttendancePanel.jsx:33-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L33-L161)

## Architecture Overview
The real-time attendance flow combines REST and WebSocket paths:

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant REST as "REST Attendance API"
participant Chain as "Blockchain Lock"
participant WS as "WebSocket Server"
participant Room as "Session Room"
participant Instructor as "Instructor Panel"
Student->>REST : POST /attendance/scan
REST->>Chain : lock_attendance(student_id, session_id)
Chain-->>REST : transaction_hash, block_number
REST->>WS : emit_checked_in(session_id, payload)
WS->>Room : broadcast "student_checked_in"
Room-->>Instructor : update roster row
Instructor->>REST : GET /session/<id>/attendees (catch-up)
REST-->>Instructor : merged roster
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)
- [LiveAttendancePanel.jsx:73-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L73-L161)

## Detailed Component Analysis

### WebSocket Server: Authentication, Rooms, and Events
The server enforces strict authentication at the Socket.IO handshake layer. Only connections carrying a valid, unexpired API JWT are accepted. After authentication, the server stores the connection’s user identity in an in-process map keyed by the Socket.IO session ID.

Key behaviors:
- Handshake requires `auth.token`. Missing or invalid tokens cause immediate refusal.
- `join_session` validates the requested session, ensures the caller is either the session conductor or an observer role, and joins the corresponding room.
- The server emits `joined`, `join_error`, `student_checked_in`, and `session_ended` events.
- Emission helpers never raise exceptions so that failed transports do not break the core check-in flow.

```mermaid
flowchart TD
Start(["Socket.IO connect"]) --> Decode["Decode JWT from handshake"]
Decode --> Valid{"Valid token and user_id?"}
Valid --> |No| Refuse["Refuse connection"]
Valid --> |Yes| Store["Store connection identity"]
Store --> Accept["Accept connection"]
Accept --> JoinReq{"join_session received?"}
JoinReq --> |No| Idle["Idle"]
JoinReq --> Validate["Validate session_id and role"]
Validate --> Allowed{"Allowed to watch?"}
Allowed --> |No| JoinError["Emit join_error"]
Allowed --> |Yes| JoinRoom["Join session:<id> room"]
JoinRoom --> Joined["Emit joined with count and activity"]
```

**Diagram sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)

**Section sources**
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [sockets.py:44-88](file://backend/app/sockets.py#L44-L88)
- [sockets.py:98-167](file://backend/app/sockets.py#L98-L167)

### Live Attendance Service: Check-in Mirror and Payloads
The live attendance service centralizes rules for who conducts a session and how check-ins are recorded and reported. It provides:
- Conductor resolution for regular classes and workload-based substitute sessions.
- Idempotent local mirroring of on-chain locks.
- Consistent payload construction including name, roll number, timestamp, and running count.
- A stable attendee list used by both REST endpoints and live UI merging.

```mermaid
classDiagram
class LiveAttendance {
+conductor_id(session) int?
+record_check_in(session_id, student_id, tx_hash, method, device_verified) AttendanceCheckIn
+check_in_count(session_id) int
+check_in_payload(check_in, count) dict
+attendees(session_id) list[dict]
}
class AttendanceCheckIn {
+int session_id
+int student_id
+string checked_in_at
+string onchain_tx_hash
+string method
+bool device_verified
}
LiveAttendance --> AttendanceCheckIn : "reads/writes"
```

**Diagram sources**
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)

**Section sources**
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [live_attendance.py:36-88](file://backend/app/services/live_attendance.py#L36-L88)
- [live_attendance.py:91-124](file://backend/app/services/live_attendance.py#L91-L124)

### REST Attendance API: Scan Flow and Live Event Trigger
The scan endpoint performs a fixed sequence of validations before committing an on-chain lock:
1. Verify the short-lived verification token and match it to the authenticated student.
2. Resolve and validate the session and its rotating nonce or numeric code.
3. Enforce device binding.
4. Check whether the attendance is already locked on-chain, then call the blockchain lock function.
5. Mirror the lock locally and emit a `student_checked_in` event to the session room.

```mermaid
sequenceDiagram
participant Client as "Student Client"
participant Scan as "POST /attendance/scan"
participant Token as "Verification Token"
participant Session as "Session + Nonce"
participant Device as "Device Binding"
participant Chain as "Blockchain"
participant Emit as "emit_checked_in"
Client->>Scan : verification_token, device_id, session_id, nonce_or_code
Scan->>Token : verify(token)
Token-->>Scan : claims
Scan->>Session : resolve and validate
Session-->>Scan : session
Scan->>Device : check device_id
Device-->>Scan : ok or error
Scan->>Chain : lock_attendance(student_id, session_id)
Chain-->>Scan : result
Scan->>Emit : record_check_in + emit_checked_in(payload)
Emit-->>Scan : success
Scan-->>Client : locked response with checked_in_at
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

**Section sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)

### REST Session API: Lifecycle and End-of-Session Broadcast
The session API supports starting a session, serving a rotating QR code, ending a session, and returning the attendee roster. Ending a session:
- Validates that only the conductor can close it.
- Marks the session ended.
- Emits `session_ended` to all watchers.
- Resolves the final workload outcome.

```mermaid
flowchart TD
Start(["POST /session/<id>/end"]) --> Authorize["Conductor check"]
Authorize --> MarkEnd["Mark session ended"]
MarkEnd --> Count["Count attendees"]
Count --> Broadcast["Emit session_ended(session_id, count)"]
Broadcast --> Resolve["Resolve workload outcome"]
Resolve --> Response["Return ended session and count"]
```

**Diagram sources**
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sockets.py:151-153](file://backend/app/sockets.py#L151-L153)

**Section sources**
- [sessions.py:60-153](file://backend/app/api/sessions.py#L60-L153)
- [sessions.py:155-236](file://backend/app/api/sessions.py#L155-L236)

### Client-Side Connection Handling and Event Subscription
The frontend maintains one Socket.IO connection per watched session. It:
- Retrieves the current JWT before connecting.
- Reuses existing sockets for the same session.
- Updates the handshake token on every attempt.
- Implements custom retry logic for refused handshakes and transport errors.
- Joins the session room and subscribes to `joined`, `join_error`, `student_checked_in`, and `session_ended`.

```mermaid
sequenceDiagram
participant Panel as "LiveAttendancePanel"
participant SocketLib as "socket.js"
participant IO as "Socket.IO Client"
participant Server as "WebSocket Server"
Panel->>SocketLib : connectSession(sessionId)
SocketLib->>IO : io({ path, auth : { token } })
IO->>Server : connect with JWT
Server-->>IO : connect or connect_error
IO-->>SocketLib : connect_error handler
SocketLib->>IO : retry after delay with fresh token
Panel->>SocketLib : joinSession(sessionId)
SocketLib->>Server : emit join_session
Server-->>Panel : joined / join_error
Server-->>Panel : student_checked_in
Server-->>Panel : session_ended
```

**Diagram sources**
- [socket.js:31-86](file://frontend/src/lib/socket.js#L31-L86)
- [LiveAttendancePanel.jsx:84-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L84-L161)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [LiveAttendancePanel.jsx:33-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L33-L161)

### Message Formats and Error Mapping
The instructor panel expects:
- `joined`: includes session identifier, room name, role, current count, and activity flag.
- `join_error`: structured error with check, error code, and human-readable message.
- `student_checked_in`: includes student identifier, display name, roll number, timestamp, and running count.
- `session_ended`: includes session identifier and final count.

Human-readable messages for attendance-related errors are mapped on the frontend through a centralized message table. This keeps error wording consistent across REST and WebSocket layers.

**Section sources**
- [sockets.py:69-71](file://backend/app/sockets.py#L69-L71)
- [sockets.py:134-143](file://backend/app/sockets.py#L134-L143)
- [live_attendance.py:91-108](file://backend/app/services/live_attendance.py#L91-L108)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)

### Authentication Flow for WebSocket Connections
WebSocket authentication uses the same JWT secret and HS256 algorithm as the REST routes. The differences are:
- The token is sent in the Socket.IO handshake payload rather than an HTTP header.
- The server decodes the token during `connect` and rejects connections without a valid `user_id`.
- Role-based authorization is enforced when joining a session room.

```mermaid
flowchart TD
ClientConnect["Client connects with auth.token"] --> ServerDecode["Server decodes JWT"]
ServerDecode --> Valid{"Valid and unexpired?"}
Valid --> |No| Reject["Reject connection"]
Valid --> |Yes| MapIdentity["Map request.sid to user_id and role"]
MapIdentity --> Ready["Connection ready for join_session"]
```

**Diagram sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [auth.py:37-126](file://backend/app/services/auth.py#L37-L126)

**Section sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [auth.py:37-126](file://backend/app/services/auth.py#L37-L126)

### Security Considerations
- **Handshake-only authentication**: Unauthenticated sockets never reach event handlers, reducing exposure.
- **Role-based room access**: Only the session conductor or authorized observers may join a live session room.
- **JWT validation**: Both REST and WebSocket paths use the same secret and algorithm, ensuring consistent trust boundaries.
- **Transport security**: In production, the Socket.IO endpoint should be served over HTTPS behind a reverse proxy to protect tokens and payloads.
- **Error safety**: Emission helpers swallow exceptions so that transport failures cannot compromise the core attendance lock flow.

**Section sources**
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)
- [auth.py:37-126](file://backend/app/services/auth.py#L37-L126)

## Dependency Analysis
The WebSocket feature depends on several backend services and frontend utilities:

```mermaid
graph LR
Sockets["sockets.py"] --> Extensions["extensions.py"]
Sockets --> Models["models.py"]
Sockets --> LiveService["services/live_attendance.py"]
AttendanceAPI["api/attendance.py"] --> Sockets
SessionsAPI["api/sessions.py"] --> Sockets
SocketClient["lib/socket.js"] --> AuthClient["lib/auth.js"]
Panel["components/instructor/LiveAttendancePanel.jsx"] --> SocketClient
Panel --> AttendanceMessages["lib/attendanceMessages.js"]
```

**Diagram sources**
- [sockets.py:24-35](file://backend/app/sockets.py#L24-L35)
- [attendance.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [socket.js:15-17](file://frontend/src/lib/socket.js#L15-L17)
- [LiveAttendancePanel.jsx:1-6](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L6)

**Section sources**
- [sockets.py:24-35](file://backend/app/sockets.py#L24-L35)
- [attendance.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [socket.js:15-17](file://frontend/src/lib/socket.js#L15-L17)
- [LiveAttendancePanel.jsx:1-6](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L6)

## Performance Considerations
- **Per-room broadcasting**: Each session has exactly one room, so broadcasts scale with the number of active watchers rather than all connected clients.
- **One socket per session**: The client maintains one Socket.IO connection per watched session, preventing cross-session event leakage and allowing multiple panels to coexist.
- **Event-driven updates**: Students appear in the instructor dashboard immediately after on-chain locking, avoiding polling overhead.
- **Catch-up via REST**: On join and reconnect, the panel fetches the attendee roster, ensuring no missed check-ins while the transport was down.
- **Idempotent mirroring**: Local check-in records are idempotent per session and student, protecting against duplicate scans.
- **Safe emissions**: Failed WebSocket emissions are logged but do not fail the attendance lock, keeping the critical path fast.

Recommendations for high concurrency:
- Use a scalable Socket.IO adapter (for example, Redis-backed) if running multiple backend processes.
- Monitor room sizes and consider read-only observer limits for HOD/Admin dashboards.
- Keep the JWT lifetime reasonable and refresh tokens proactively on the client.
- Profile database queries for large rosters and add indexes where needed.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

- **Connection refused at handshake**: The client did not send a valid JWT, or the token expired. Ensure the stored token is refreshed before connecting.
- **Join error with insufficient role**: The caller is not the session conductor and does not have observer privileges.
- **Join error with not session conductor**: A faculty member tried to join another professor’s session.
- **Join error with missing fields**: The `session_id` was missing or invalid.
- **Roster not updating**: The socket disconnected or the backend could not emit to the room. The panel shows a reconnecting state and retries automatically.
- **Student appears twice**: The panel merges incoming events with the REST roster by student identifier, so duplicates are deduplicated.
- **QR code mismatch**: The QR rotated or the code expired; rescan or refresh the projector view.

Useful references:
- WebSocket connection and reconnection logic.
- Instructor panel event handling and status states.
- Human-readable error mapping for attendance flows.
- Authentication utilities for token access and logout.

**Section sources**
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [LiveAttendancePanel.jsx:105-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L105-L161)
- [attendanceMessages.js:11-99](file://frontend/src/lib/attendanceMessages.js#L11-L99)
- [auth.js:35-45](file://frontend/src/lib/auth.js#L35-L45)

## Conclusion
The real-time attendance system combines secure Socket.IO handshakes, per-session rooms, and event-driven updates to deliver live instructor dashboards. The backend validates identities and roles, mirrors on-chain check-ins, and safely broadcasts events. The frontend maintains per-session connections, handles reconnection, and merges live events with REST data for a robust user experience. For production-scale deployments, attention to transport security, scalable adapters, token refresh strategies, and monitoring will ensure reliable performance under high concurrency.