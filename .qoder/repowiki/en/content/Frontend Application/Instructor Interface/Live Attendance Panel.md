# Live Attendance Panel

<cite>
**Referenced Files in This Document**
- [LiveAttendancePanel.jsx](file://frontend/src/components/instructor/LiveAttendancePanel.jsx)
- [socket.js](file://frontend/src/lib/socket.js)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
- [StatusBanner.jsx](file://frontend/src/components/ui/StatusBanner.jsx)
- [sockets.py](file://backend/app/sockets.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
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
The Live Attendance Panel is the instructor-facing interface for monitoring real-time student check-ins during an active attendance session. It combines:
- A live WebSocket feed that announces each on-chain-locked check-in.
- A REST-backed attendee roster used on page load and after reconnection.
- Identity-aware authorization so only the session conductor (or authorized observers) can watch live updates.
- Visual feedback for connection state, new check-ins, and errors.

This document explains how the panel manages state, handles real-time events, verifies student identity through the backend attendance flow, and integrates with the backend attendance system.

## Project Structure
The Live Attendance feature spans frontend React components, a Socket.IO client helper, and backend services, sockets, and API endpoints:

```mermaid
graph TB
subgraph "Frontend"
LAP["LiveAttendancePanel.jsx"]
SOCK["socket.js"]
MSG["attendanceMessages.js"]
BANNER["StatusBanner.jsx"]
end
subgraph "Backend"
WS["sockets.py"]
SVC["live_attendance.py"]
ATT["attendance.py"]
SES["sessions.py"]
end
LAP --> SOCK
LAP --> MSG
LAP --> BANNER
SOCK --> WS
ATT --> WS
ATT --> SVC
SES --> WS
SES --> SVC
```

**Diagram sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)

**Section sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)

## Core Components
- LiveAttendancePanel.jsx: React component managing UI state, WebSocket lifecycle, roster merging, and error display.
- socket.js: Client-side Socket.IO helper providing per-session connections, authentication handshakes, and retry logic.
- sockets.py: Backend Socket.IO handlers for connect, disconnect, join_session, and event emission helpers.
- live_attendance.py: Shared service for mirroring on-chain check-ins, building payloads, counting attendees, and listing all attendees.
- attendance.py: Student check-in endpoint performing identity verification, session nonce validation, device binding, and on-chain locking; emits live events.
- sessions.py: Session lifecycle endpoints including QR generation, session ending, and attendee listing.
- attendanceMessages.js: Human-readable error messages mapped from structured backend errors.
- StatusBanner.jsx: Reusable banner for success/warning/error/info states.

**Section sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

## Architecture Overview
The panel connects to a dedicated Socket.IO room per session and merges live events with the REST roster. The backend enforces JWT-based authentication at the socket handshake and role-based access for joining a session.

```mermaid
sequenceDiagram
participant Instructor as "Instructor Browser"
participant Panel as "LiveAttendancePanel.jsx"
participant ClientSock as "socket.js"
participant ServerSock as "sockets.py"
participant Service as "live_attendance.py"
participant API as "attendance.py / sessions.py"
Instructor->>Panel : Open session dashboard
Panel->>ClientSock : connectSession(sessionId)
ClientSock->>ServerSock : Socket.IO connect(auth={token})
ServerSock-->>ClientSock : connect or refuse
Panel->>ClientSock : joinSession(sessionId)
ClientSock->>ServerSock : emit("join_session", {session_id})
ServerSock->>Service : check_in_count(session_id)
ServerSock-->>Panel : "joined" {count, is_active}
Panel->>API : GET /session/<id>/attendees
API-->>Panel : {attendees[]}
Note over Panel,API : Roster merged into local state
API->>Service : record_check_in(...)
Service-->>API : AttendanceCheckIn row
API->>ServerSock : emit_checked_in(session_id, payload)
ServerSock-->>Panel : "student_checked_in"
Panel->>Panel : mergeRows + flash highlight
```

**Diagram sources**
- [LiveAttendancePanel.jsx:73-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L73-L161)
- [socket.js:31-70](file://frontend/src/lib/socket.js#L31-L70)
- [sockets.py:74-143](file://backend/app/sockets.py#L74-L143)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)
- [attendance.py:352-369](file://backend/app/api/attendance.py#L352-L369)
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)

## Detailed Component Analysis

### Frontend: LiveAttendancePanel.jsx
Responsibilities:
- Establishes a per-session Socket.IO connection and joins the session room.
- Loads the initial roster via REST and merges it with live events.
- Tracks connection status: connecting, live, reconnecting, refused.
- Highlights newly checked-in students briefly.
- Displays human-friendly errors using attendanceMessages.js and StatusBanner.

Key behaviors:
- Connection lifecycle: connectSession → joinSession → joined → loadAttendees.
- Event handling: student_checked_in merges rows and flashes; session_ended triggers final roster refresh and notifies parent.
- Error handling: join_error sets refused state; REST errors show warning banners.
- Time formatting uses Asia/Karachi timezone for consistent display.

```mermaid
flowchart TD
Start(["Mount Panel"]) --> Connect["connectSession(sessionId)"]
Connect --> Join["joinSession(sessionId)"]
Join --> Joined{"joined received?"}
Joined --> |Yes| LoadRoster["GET /session/<id>/attendees"]
Joined --> |No| Refused["Set status 'refused'"]
LoadRoster --> Merge["mergeRows(previous, data)"]
Merge --> Listen["Listen to events"]
Listen --> CheckedIn["student_checked_in"]
CheckedIn --> Update["mergeRows + flash"]
Listen --> Ended["session_ended"]
Ended --> FinalLoad["Final GET /attendees + notify parent"]
Refused --> ShowError["Show join error banner"]
```

**Diagram sources**
- [LiveAttendancePanel.jsx:69-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L69-L161)
- [LiveAttendancePanel.jsx:163-237](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L163-L237)

**Section sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)

### Frontend: socket.js
Responsibilities:
- Maintain one Socket.IO connection per session.
- Attach JWT token to the handshake.
- Retry on connection errors by refreshing the token.
- Provide joinSession and leaveSession helpers.

Key behaviors:
- connectSession returns null if no token is available (signed out).
- On connect_error, schedules a retry with a fresh token.
- leaveSession removes listeners and disconnects the socket.

```mermaid
flowchart TD
Entry["connectSession(sessionId)"] --> HasToken{"Has token?"}
HasToken --> |No| Null["Return null"]
HasToken --> |Yes| Existing{"Existing connection?"}
Existing --> |Yes| Use["Reuse socket<br/>update auth"]
Existing --> |No| Create["Create io({auth:{token}})"]
Create --> Store["Store in Map"]
Use --> Return["Return socket"]
Store --> Return
Return --> OnError["on('connect_error') -> retry with fresh token"]
```

**Diagram sources**
- [socket.js:31-80](file://frontend/src/lib/socket.js#L31-L80)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

### Backend: sockets.py
Responsibilities:
- Authenticate Socket.IO connections using JWT in the handshake.
- Authorize join_session based on roles and conductorship.
- Emit live events to the correct session room.

Key behaviors:
- handle_connect validates JWT and stores identity in _connections map.
- handle_join_session checks role and conductor_id; emits "joined" with count and is_active.
- emit_checked_in and emit_session_ended use safe emit wrapper to avoid blocking check-ins.

```mermaid
classDiagram
class Sockets {
+handle_connect(auth)
+handle_disconnect()
+handle_join_session(data)
+emit_checked_in(session_id, payload)
+emit_session_ended(session_id, count)
-_decode_token(token)
-_identity()
-_join_error(check, error, message)
-_safe_emit(event, session_id, payload)
}
class LiveAttendanceService {
+conductor_id(session)
+check_in_count(session_id) int
+record_check_in(session_id, student_id, ...)
+check_in_payload(check_in, count) dict
+attendees(session_id) list
}
Sockets --> LiveAttendanceService : "uses"
```

**Diagram sources**
- [sockets.py:49-167](file://backend/app/sockets.py#L49-L167)
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)

**Section sources**
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

### Backend: live_attendance.py
Responsibilities:
- Mirror on-chain attendance locally in an idempotent way.
- Build payloads consumed by the live panel.
- Count and list attendees for both live and REST flows.

Key behaviors:
- record_check_in ensures uniqueness per (session_id, student_id).
- check_in_payload enriches with user name and roll number, falling back to a default label when missing.
- attendees returns ordered list compatible with live events.

```mermaid
flowchart TD
Start(["record_check_in(session_id, student_id)"]) --> Exists{"Already exists?"}
Exists --> |Yes| ReturnExisting["Return existing row"]
Exists --> |No| Create["Create AttendanceCheckIn"]
Create --> Commit{"Commit success?"}
Commit --> |Yes| ReturnNew["Return new row"]
Commit --> |No| Rollback["Rollback and fetch winner"]
Rollback --> ReturnWinner["Return winning row"]
```

**Diagram sources**
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

**Section sources**
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)

### Backend: attendance.py
Responsibilities:
- Perform full student check-in workflow: identity verification, session nonce validation, device binding, on-chain lock.
- Mirror the lock locally and push a live event to watchers.

Key behaviors:
- Validates verification token, session nonce/code, device binding, and on-chain lock.
- Emits student_checked_in with enriched payload even if mirror fails (response still succeeds).

```mermaid
flowchart TD
Scan(["POST /attendance/scan"]) --> ValidateFields["Validate required fields"]
ValidateFields --> VerifyToken["Verify verification token"]
VerifyToken --> ResolveSession["Resolve session (QR or numeric code)"]
ResolveSession --> DeviceMatch["Validate device binding"]
DeviceMatch --> OnChainLock["Call blockchain.lock_attendance"]
OnChainLock --> Mirror["Mirror locally via live_attendance.record_check_in"]
Mirror --> Emit["Emit student_checked_in"]
Emit --> Respond["Return locked response"]
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)

**Section sources**
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)

### Backend: sessions.py
Responsibilities:
- Manage session lifecycle: start, QR polling, end, and attendee listing.
- Notify watchers when a session ends.

Key behaviors:
- end_session marks session ended, emits session_ended, and resolves workload outcomes.
- GET /session/<id>/attendees returns the same payload shape as live events.

**Section sources**
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)

### Frontend: Error Messaging and UI
- attendanceMessages.js maps structured backend errors to human-readable text.
- StatusBanner.jsx renders contextual banners for warnings/errors/info.

**Section sources**
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

## Dependency Analysis
The Live Attendance feature has clear layering:
- Frontend UI depends on socket.js and attendanceMessages.js.
- Backend sockets depend on live_attendance service for conductor resolution and counts.
- Check-in API depends on live_attendance for mirroring and payload construction.
- Session API depends on live_attendance for attendee listing and conductor checks.

```mermaid
graph LR
LAP["LiveAttendancePanel.jsx"] --> SOCK["socket.js"]
LAP --> MSG["attendanceMessages.js"]
SOCK --> WS["sockets.py"]
ATT["attendance.py"] --> WS
ATT --> SVC["live_attendance.py"]
SES["sessions.py"] --> WS
SES --> SVC
```

**Diagram sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)

**Section sources**
- [LiveAttendancePanel.jsx:1-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L1-L273)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)

## Performance Considerations
- Merging strategy: The panel merges incoming live events with the existing roster rather than replacing it, preventing dropped or duplicated rows during network transitions.
- Deduplication: Rows are keyed by student_id to ensure one entry per student.
- Sorting: Newest check-ins appear first using parsed timestamps.
- Flash effect: Temporary highlight improves visibility without heavy re-renders.
- Socket per session: One connection per watched session avoids cross-room event leakage and supports multiple concurrent dashboards.
- Safe emits: Backend emit helpers swallow exceptions to prevent slow or failed transports from impacting the core check-in path.
- Token refresh: Client retries with a fresh token on connection errors to minimize downtime.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Live updates unavailable (refused):
  - Cause: Missing or invalid JWT in the socket handshake.
  - Resolution: Sign in again; the panel will attempt to reconnect with a fresh token.
- Couldn't load the attendee list:
  - Cause: REST error fetching /session/<id>/attendees.
  - Resolution: Check backend availability and permissions; the panel shows a warning banner with a human-readable message.
- Reconnecting:
  - Cause: Socket.IO transport hiccup or server restart.
  - Resolution: The client automatically retries; the badge indicates reconnecting until live.
- Session ended:
  - Cause: Conductor closed the session.
  - Resolution: The panel loads the final roster and notifies the parent component; instructors should start a new session if needed.

Error mapping:
- Structured backend errors are translated into friendly messages via attendanceMessages.js.
- Socket join errors reuse the same message mapping for consistency across REST and WebSocket layers.

**Section sources**
- [LiveAttendancePanel.jsx:182-200](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L182-L200)
- [attendanceMessages.js:101-111](file://frontend/src/lib/attendanceMessages.js#L101-L111)
- [sockets.py:69-88](file://backend/app/sockets.py#L69-L88)

## Conclusion
The Live Attendance Panel provides a robust, real-time view of student check-ins during active sessions. It combines secure WebSocket communication, idempotent backend mirroring, and resilient frontend state management to deliver a reliable experience even under network instability. Instructors can monitor who has checked in, verify identity through the backend’s multi-step validation, and rely on clear error messaging and visual cues to manage large classes effectively.

[No sources needed since this section summarizes without analyzing specific files]