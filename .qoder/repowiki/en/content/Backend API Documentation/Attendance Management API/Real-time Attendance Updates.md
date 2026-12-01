# Real-time Attendance Updates

<cite>
**Referenced Files in This Document**
- [sockets.py](file://backend/app/sockets.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [config.py](file://backend/app/config.py)
- [socket.js](file://frontend/src/lib/socket.js)
- [LiveAttendancePanel.jsx](file://frontend/src/components/instructor/LiveAttendancePanel.jsx)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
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
This document explains the real-time attendance update system built with Socket.IO. It covers how the backend authenticates WebSocket connections, manages per-session rooms, broadcasts live check-in events, and handles session lifecycle signals. It also documents the client-side integration for instructor dashboards: establishing authenticated connections, subscribing to session rooms, handling `student_checked_in` events, updating UI state, and managing reconnection and error states.

The system is designed so that a student’s on-chain attendance lock is mirrored locally and immediately pushed to instructors watching the same session. If WebSocket delivery fails, the REST roster remains available as a fallback, ensuring the dashboard still shows accurate attendance even when live transport is unavailable.

## Project Structure
The real-time attendance feature spans three main layers:

- Backend WebSocket layer: connection authentication, room management, and event broadcasting.
- Backend business layer: attendance mirroring, payload construction, and conductor authorization.
- Frontend client layer: Socket.IO client wrapper, session subscription, and live panel rendering.

```mermaid
graph TB
subgraph "Frontend"
Panel["LiveAttendancePanel.jsx"]
Client["socket.js"]
Messages["attendanceMessages.js"]
end
subgraph "Backend"
Sockets["sockets.py"]
Service["services/live_attendance.py"]
API["api/attendance.py"]
Config["app/config.py"]
end
Panel --> Client
Client --> Sockets
API --> Service
API --> Sockets
Sockets --> Service
Config -.-> Sockets
```

**Diagram sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [config.py:31-40](file://backend/app/config.py#L31-L40)

**Section sources**
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [socket.js:1-14](file://frontend/src/lib/socket.js#L1-L14)
- [config.py:31-40](file://backend/app/config.py#L31-L40)

## Core Components
- **Socket.IO server (`sockets.py`)**: Authenticates connections using JWT, tracks active socket identities, authorizes session joins, creates per-session rooms, and emits live events.
- **Live attendance service (`live_attendance.py`)**: Mirrors on-chain check-ins, computes running counts, builds payloads consumed by both REST endpoints and live events, and determines who conducts a session.
- **Attendance scan API (`attendance.py`)**: Validates student identity, session nonce/code, device binding, and on-chain lock; then mirrors the lock and emits `student_checked_in`.
- **Client wrapper (`socket.js`)**: Manages one Socket.IO connection per watched session, attaches JWT, retries refused handshakes, and exposes join/leave helpers.
- **Instructor panel (`LiveAttendancePanel.jsx`)**: Subscribes to a session, merges live events with the REST roster, highlights new rows, and reacts to `session_ended`.
- **Error messaging (`attendanceMessages.js`)**: Maps structured backend errors to human-readable messages used by both student flows and live join failures.

**Section sources**
- [sockets.py:24-41](file://backend/app/sockets.py#L24-L41)
- [live_attendance.py:19-33](file://backend/app/services/live_attendance.py#L19-L33)
- [attendance.py:10-29](file://backend/app/api/attendance.py#L10-L29)
- [socket.js:15-25](file://frontend/src/lib/socket.js#L15-L25)
- [LiveAttendancePanel.jsx:1-10](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L10)
- [attendanceMessages.js:1-10](file://frontend/src/lib/attendanceMessages.js#L1-L10)

## Architecture Overview
The real-time flow starts when a student completes an attendance scan. The backend locks attendance on-chain, mirrors it locally, and broadcasts a `student_checked_in` event to all watchers in the session room. Instructors see their dashboard update without refreshing.

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant API as "attendance.py /scan"
participant Chain as "Blockchain"
participant Service as "live_attendance.py"
participant WS as "sockets.py"
participant Panel as "LiveAttendancePanel.jsx"
Student->>API : POST /attendance/scan
API->>Chain : lockAttendance(student_id, session_id)
Chain-->>API : transaction result
API->>Service : record_check_in(...)
Service-->>API : local check-in row
API->>WS : emit_checked_in(session_id, payload)
WS->>Panel : "student_checked_in"
Panel->>Panel : mergeRows + highlight row
Panel-->>Student : updated live roster
```

**Diagram sources**
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)
- [live_attendance.py:58-88](file://backend/app/services/live_attendance.py#L58-L88)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)
- [LiveAttendancePanel.jsx:119-134](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L119-L134)

## Detailed Component Analysis

### Socket.IO Server: Authentication, Rooms, and Events
The server enforces strict access rules:
- Every connection must include a valid JWT in the handshake payload.
- Only the session conductor (FACULTY) or observers (HOD, ADMIN) may join a session room.
- Each session uses a deterministic room name `session:<id>`.
- Emission helpers never raise; broadcast failures are logged but do not break attendance locking.

Key responsibilities:
- Decode and validate JWT during `connect`.
- Track socket identities in an in-process map keyed by socket ID.
- Authorize `join_session` requests and respond with `joined` or `join_error`.
- Emit `student_checked_in` and `session_ended` to the correct room.

```mermaid
flowchart TD
Start(["Socket connects"]) --> Auth["Decode JWT from auth.token"]
Auth --> Valid{"Valid token and user_id?"}
Valid --> |No| Refuse["Return False<br/>Connection refused"]
Valid --> |Yes| Store["Store {user_id, role}"]
Store --> Join["handle_join_session(data)"]
Join --> Validate["Validate session_id and session existence"]
Validate --> RoleCheck{"Role allowed?"}
RoleCheck --> |No| JoinError["emit 'join_error'"]
RoleCheck --> |Yes| Room["join_room('session:<id>')"]
Room --> Joined["emit 'joined' with count and is_active"]
```

**Diagram sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)

**Section sources**
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [sockets.py:44-47](file://backend/app/sockets.py#L44-L47)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)

### Live Attendance Service: Mirroring, Payloads, and Conductor Logic
The service centralizes attendance logic shared by the API, sockets, and REST endpoints:
- `record_check_in` mirrors an on-chain lock into the local database and is idempotent per `(session_id, student_id)`.
- `check_in_count` returns the current number of students checked in.
- `check_in_payload` builds the shape consumed by the live panel, including student name, roll number, timestamp, and running count.
- `attendees` returns the full ordered list for page loads and reconnects.
- `conductor_id` determines who owns the session, supporting both regular sessions and workload sessions where a substitute may be conducting.

```mermaid
classDiagram
class LiveAttendanceService {
+conductor_id(session) int?
+record_check_in(session_id, student_id, tx_hash?, method?, device_verified?)
+check_in_count(session_id) int
+check_in_payload(check_in, count) dict
+attendees(session_id) list[dict]
}
class AttendanceCheckIn {
+session_id
+student_id
+onchain_tx_hash
+method
+device_verified
+checked_in_at
}
LiveAttendanceService --> AttendanceCheckIn : "reads/writes"
```

**Diagram sources**
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [live_attendance.py:58-88](file://backend/app/services/live_attendance.py#L58-L88)
- [live_attendance.py:91-108](file://backend/app/services/live_attendance.py#L91-L108)
- [live_attendance.py:111-124](file://backend/app/services/live_attendance.py#L111-L124)

**Section sources**
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [live_attendance.py:58-88](file://backend/app/services/live_attendance.py#L58-L88)
- [live_attendance.py:91-108](file://backend/app/services/live_attendance.py#L91-L108)
- [live_attendance.py:111-124](file://backend/app/services/live_attendance.py#L111-L124)

### Attendance Scan API: From Check-in to Live Broadcast
The `/attendance/scan` endpoint performs validation in a fixed order:
1. Verify the short-lived verification token and match it to the authenticated student.
2. Resolve and validate the session and rotating nonce or numeric code.
3. Bind and verify the device.
4. Lock attendance on-chain.

After a successful on-chain lock, the API:
- Mirrors the check-in locally through `live_attendance.record_check_in`.
- Builds the live payload through `live_attendance.check_in_payload`.
- Emits `student_checked_in` via `sockets.emit_checked_in`.
- Returns a response containing blockchain details and the mirrored `checked_in_at` timestamp.

```mermaid
flowchart TD
Enter(["POST /attendance/scan"]) --> ValidateToken["Validate verification_token and student identity"]
ValidateToken --> ValidateSession["Resolve session and validate nonce/code"]
ValidateSession --> ValidateDevice["Validate device binding"]
ValidateDevice --> OnChain["Call blockchain.lock_attendance"]
OnChain --> Mirror["record_check_in(...)"]
Mirror --> BuildPayload["check_in_payload(...)"]
BuildPayload --> Emit["emit_checked_in(...)"]
Emit --> Response["Return locked status and timestamps"]
```

**Diagram sources**
- [attendance.py:167-199](file://backend/app/api/attendance.py#L167-L199)
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [attendance.py:352-389](file://backend/app/api/attendance.py#L352-L389)

**Section sources**
- [attendance.py:167-199](file://backend/app/api/attendance.py#L167-L199)
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [attendance.py:352-389](file://backend/app/api/attendance.py#L352-L389)

### Client-Side WebSocket Integration
The frontend maintains one Socket.IO connection per watched session:
- `connectSession(sessionId)` obtains the current JWT and either reuses an existing socket or creates a new one with `auth: { token }`.
- `joinSession(sessionId)` emits `join_session` to subscribe to the session room.
- `leaveSession(sessionId)` removes listeners, disconnects, and cleans up retry timers.
- `disconnectSocket()` closes all active session sockets, typically on logout.

Reconnection behavior:
- A refused handshake triggers a custom retry loop because Socket.IO does not automatically retry namespace-level connection refusals.
- Transport hiccups keep the connection active and rely on Socket.IO’s built-in retry.
- The client refreshes the JWT before each retry attempt.

```mermaid
sequenceDiagram
participant Panel as "LiveAttendancePanel.jsx"
participant Client as "socket.js"
participant Server as "sockets.py"
Panel->>Client : connectSession(sessionId)
Client->>Client : getToken()
alt No token
Client-->>Panel : null
else Token present
Client->>Server : io({ path : "/socket.io", auth : { token } })
Server-->>Client : connect or refuse
Client->>Client : handle connect_error with retry
Panel->>Client : joinSession(sessionId)
Client->>Server : emit "join_session"
Server-->>Client : "joined" or "join_error"
end
```

**Diagram sources**
- [socket.js:31-62](file://frontend/src/lib/socket.js#L31-L62)
- [socket.js:64-85](file://frontend/src/lib/socket.js#L64-L85)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)

**Section sources**
- [socket.js:1-14](file://frontend/src/lib/socket.js#L1-L14)
- [socket.js:31-62](file://frontend/src/lib/socket.js#L31-L62)
- [socket.js:64-85](file://frontend/src/lib/socket.js#L64-L85)

### Instructor Dashboard: Live Roster and Event Handling
The instructor panel subscribes to a session and merges live events with the REST roster:
- On connection, it calls `joinSession`, sets status to connecting, and loads the attendee list.
- On `joined`, it switches to live mode and catches up by loading attendees again.
- On `student_checked_in`, it merges the incoming row, deduplicates by `student_id`, sorts newest first, and highlights the new row briefly.
- On `session_ended`, it reloads the final roster and notifies the parent component.
- On connection issues, it updates the UI to show reconnecting or offline states.

```mermaid
flowchart TD
Mount["Component mounts"] --> Connect["connectSession(sessionId)"]
Connect --> Join["joinSession(sessionId)"]
Join --> Load["Load /session/<id>/attendees"]
Load --> StateJoined["On 'joined': set status 'live'"]
StateJoined --> Listen["Listen to events"]
Listen --> CheckedIn["On 'student_checked_in': mergeRows + flash"]
Listen --> Ended["On 'session_ended': reload roster + notify parent"]
Listen --> Error["On disconnect/connect_error: set status 'reconnecting'"]
```

**Diagram sources**
- [LiveAttendancePanel.jsx:69-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L69-L161)
- [LiveAttendancePanel.jsx:119-140](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L119-L140)

**Section sources**
- [LiveAttendancePanel.jsx:33-59](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L33-L59)
- [LiveAttendancePanel.jsx:69-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L69-L161)
- [LiveAttendancePanel.jsx:163-237](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L163-L237)

## Dependency Analysis
The real-time attendance system has clear boundaries:
- The API depends on the blockchain service for anchoring and on the live attendance service for mirroring and payload building.
- The live attendance service is reused by the API, sockets, and REST endpoints to avoid duplicated rules.
- The sockets module depends on the live attendance service only for conductor checks and count queries; it does not duplicate attendance logic.
- The frontend depends on the client wrapper for connection lifecycle and on the panel for UI state and event merging.

```mermaid
graph LR
API["api/attendance.py"] --> Blockchain["blockchain service"]
API --> Service["services/live_attendance.py"]
API --> Sockets["sockets.py"]
Sockets --> Service
Panel["LiveAttendancePanel.jsx"] --> Client["socket.js"]
Client --> Sockets
```

**Diagram sources**
- [attendance.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [sockets.py:31-34](file://backend/app/sockets.py#L31-L34)
- [socket.js:15-16](file://frontend/src/lib/socket.js#L15-L16)
- [LiveAttendancePanel.jsx:3-5](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L3-L5)

**Section sources**
- [attendance.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [sockets.py:31-34](file://backend/app/sockets.py#L31-L34)
- [socket.js:15-16](file://frontend/src/lib/socket.js#L15-L16)
- [LiveAttendancePanel.jsx:3-5](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L3-L5)

## Performance Considerations
- **Emit resilience**: The `_safe_emit` helper swallows exceptions and logs them, ensuring that WebSocket transport or Redis queue failures do not slow down or fail the attendance lock.
- **Room isolation**: One room per session prevents cross-session event leakage and keeps UI updates scoped correctly.
- **Client deduplication**: The panel merges incoming events by `student_id`, avoiding duplicate rows when REST and WebSocket data overlap.
- **Per-session sockets**: Maintaining one socket per watched session avoids mixing events between multiple live panels.
- **Redis-backed queue**: The configuration indicates Redis backs the Socket.IO message queue, allowing live events to survive across processes while degrading gracefully when Redis is unavailable.

**Section sources**
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)
- [sockets.py:44-47](file://backend/app/sockets.py#L44-L47)
- [LiveAttendancePanel.jsx:38-49](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L38-L49)
- [socket.js:9-14](file://frontend/src/lib/socket.js#L9-L14)
- [config.py:34-40](file://backend/app/config.py#L34-L40)

## Troubleshooting Guide

### Connection Failures and Reconnection
- **Refused handshake**: Occurs when the JWT is missing, malformed, or expired. The client detects `connect_error` and retries after a delay, refreshing the token before reconnecting.
- **Transport hiccups**: Socket.IO retries automatically; the panel shows a reconnecting status until the connection is restored.
- **Signed out**: If no token is available, `connectSession` returns null and the panel displays a refusal state with a user-friendly message.

Recommended actions:
- Ensure the stored JWT is refreshed before attempting to reconnect.
- Verify that the backend JWT secret and expiration settings are consistent.
- Confirm that the Vite proxy forwards `/socket.io` to Flask in development.

**Section sources**
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [socket.js:31-40](file://frontend/src/lib/socket.js#L31-L40)
- [LiveAttendancePanel.jsx:87-98](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L87-L98)

### Session Join Errors
The server responds with a structured `join_error` containing `check`, `error`, and `message`:
- `auth/not_authenticated`: Missing or invalid token.
- `request/missing_fields`: Missing or invalid `session_id`.
- `session/session_not_found`: Session does not exist.
- `role/insufficient_role`: User role cannot watch live sessions.
- `conductor/not_session_conductor`: User is not the conductor of the session.

The panel maps these errors to readable text using the same error description mechanism used by other parts of the application.

**Section sources**
- [sockets.py:69-72](file://backend/app/sockets.py#L69-L72)
- [sockets.py:101-131](file://backend/app/sockets.py#L101-L131)
- [attendanceMessages.js:92-99](file://frontend/src/lib/attendanceMessages.js#L92-L99)
- [LiveAttendancePanel.jsx:263-272](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L263-L272)

### Event Processing and Fallbacks
- **Live event failure**: If emitting `student_checked_in` fails, the backend logs the issue but does not fail the attendance lock. The instructor panel can still catch up by reloading the attendee list.
- **REST fallback**: The panel always loads `/session/<id>/attendees` after joining and on reconnect, ensuring missed events are recovered.
- **Duplicate prevention**: Incoming events are merged by `student_id`, so replays or overlapping REST/WebSocket data do not create duplicates.

**Section sources**
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)
- [attendance.py:352-389](file://backend/app/api/attendance.py#L352-L389)
- [LiveAttendancePanel.jsx:73-82](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L73-L82)
- [LiveAttendancePanel.jsx:105-112](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L105-L112)
- [LiveAttendancePanel.jsx:38-49](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L38-L49)

## Conclusion
The real-time attendance system combines secure WebSocket authentication, precise room-based broadcasting, and resilient client-side state management. Students’ on-chain attendance locks are mirrored locally and immediately reflected on instructor dashboards. When WebSocket communication fails, the REST roster provides a reliable fallback, and the UI clearly communicates connection and authorization states. The design prioritizes correctness and availability: critical attendance operations remain unaffected by transport or queue issues, while live updates provide immediate feedback for instructors.