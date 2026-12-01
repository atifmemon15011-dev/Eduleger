# Session Management API

<cite>
**Referenced Files in This Document**
- [sessions.py](file://backend/app/api/sessions.py)
- [session.py](file://backend/app/models/session.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [workload.py](file://backend/app/services/workload.py)
- [sockets.py](file://backend/app/sockets.py)
- [config.py](file://backend/app/config.py)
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
This document describes the live session management API used to run, monitor, and close attendance sessions for classes. It covers:

- Starting a new session for a scheduled class.
- Generating rotating QR codes and numeric attendance codes.
- Ending a session early and enforcing end-time behavior.
- Querying active attendees and session status.
- Managing concurrent sessions across multiple classes.
- Tracking session state, nonce rotation, code expiration, and conductor ownership.
- Connecting attendance records to sessions and workload outcomes.
- Receiving real-time updates through WebSocket events.

The system is designed so that a projector displays a short-lived QR code, students scan it or type the matching 6-digit code, and the instructor’s live panel shows check-ins as they happen.

## Project Structure
The session management feature spans several backend modules:

- REST endpoints for session lifecycle are defined under the session API module.
- The session model stores active sessions, nonces, and check-in records.
- Attendance code services derive and validate the rotating numeric code.
- Live attendance utilities manage check-in mirroring and roster queries.
- Attendance scanning validates student identity, device binding, and on-chain locks.
- Workload services resolve whether a class was conducted or had zero students.
- WebSocket handlers broadcast live roster updates and session closure.

```mermaid
graph TB
Client["Instructor / Student Clients"] --> SessionsAPI["Session REST Endpoints"]
Client --> AttendanceScan["Attendance Scan Endpoint"]
Client --> SocketClient["WebSocket Client"]
SessionsAPI --> SessionModel["AttendanceSession Model"]
SessionsAPI --> AttendanceCodeService["Attendance Code Service"]
SessionsAPI --> LiveAttendanceService["Live Attendance Service"]
SessionsAPI --> WorkloadService["Workload Service"]
AttendanceScan --> AttendanceCodeService
AttendanceScan --> Blockchain["On-chain Locks"]
AttendanceScan --> LiveAttendanceService
LiveAttendanceService --> SocketHandler["WebSocket Handler"]
SessionsAPI --> SocketHandler
```

**Diagram sources**
- [sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [session.py:33-133](file://backend/app/models/session.py#L33-L133)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:36-123](file://backend/app/services/live_attendance.py#L36-L123)
- [workload.py:318-355](file://backend/app/services/workload.py#L318-L355)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

**Section sources**
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

## Core Components
The session management system is built around these core components:

| Component | Responsibility | Key Behavior |
|---|---|---|
| Session REST API | Start, query, and end sessions; serve rotating QR data | Enforces faculty ownership, schedule gate, one active session per class, and conductor-only ending |
| Attendance Session Model | Stores session metadata and nonce state | Tracks active/inactive status, start time, current nonce, nonce expiry, and explicit end time |
| Attendance Code Service | Derives and validates the 6-digit code from the nonce | Uses HMAC-SHA256, supports code-only scans, and enforces wrong-attempt limits |
| Live Attendance Service | Mirrors on-chain check-ins and builds roster payloads | Provides conductor lookup, idempotent check-in recording, attendee listing, and count tracking |
| Attendance Scan Endpoint | Validates student identity, device, nonce/code, and on-chain lock | Returns structured errors by validation phase and emits live updates |
| Workload Service | Resolves final class outcome after session ends | Chooses between conducted and zero-student outcomes based on check-ins |
| WebSocket Handler | Broadcasts live roster changes and session closure | Requires JWT handshake, authorizes observers, and sends per-session room events |

**Section sources**
- [sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [session.py:33-133](file://backend/app/models/session.py#L33-L133)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:36-123](file://backend/app/services/live_attendance.py#L36-L123)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [workload.py:318-355](file://backend/app/services/workload.py#L318-L355)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

## Architecture Overview
The session lifecycle flows through REST endpoints, model state, optional blockchain anchoring, and WebSocket broadcasts.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant SessionsAPI as "Session REST API"
participant Scheduler as "Nonce Rotation"
participant Projector as "Projector UI"
participant Student as "Student App"
participant AttendanceScan as "Attendance Scan Endpoint"
participant Blockchain as "On-chain Lock"
participant LiveRoster as "Live Attendance Service"
participant WebSocket as "WebSocket Handler"
Instructor->>SessionsAPI : POST /api/v1/session/start
SessionsAPI-->>Instructor : {session, qr_poll_url, rotation_seconds}
Projector->>SessionsAPI : GET /api/v1/session/{id}/qr
SessionsAPI->>Scheduler : Rotate expired nonce if needed
SessionsAPI-->>Projector : {current_nonce, numeric_code, qr_image, nonce_expires_at}
Student->>AttendanceScan : POST /api/v1/attendance/scan
AttendanceScan->>Blockchain : lock_attendance()
Blockchain-->>AttendanceScan : {transaction_hash, block_number}
AttendanceScan->>LiveRoster : record_check_in()
AttendanceScan->>WebSocket : emit_checked_in()
WebSocket-->>Instructor : "student_checked_in"
Instructor->>SessionsAPI : POST /api/v1/session/{id}/end
SessionsAPI->>LiveRoster : emit_session_ended()
SessionsAPI->>WebSocket : "session_ended"
```

**Diagram sources**
- [sessions.py:60-204](file://backend/app/api/sessions.py#L60-L204)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Session Lifecycle Endpoints

#### Start a New Session
`POST /api/v1/session/start`

- **Authentication**: Faculty role required.
- **Request body**: `class_id`, which must be a positive integer representing a `ScheduledClass.id`.
- **Validation**:
  - Rejects invalid or out-of-range `class_id`.
  - Ensures the authenticated faculty owns the scheduled class.
  - Runs the timetable schedule gate before allowing a session to start.
- **Concurrency rule**: Only one active session per class is allowed. If another session is still active, it is deactivated before creating the new session.
- **Nonce setup**: A fresh nonce is generated with an expiry window derived from `ATTENDANCE_ROTATION_SECONDS`.
- **Response**: Returns the session object, the QR polling URL, and the rotation interval.

```mermaid
flowchart TD
Start(["Start Session"]) --> ValidateBody["Validate class_id"]
ValidateBody --> LoadClass["Load ScheduledClass"]
LoadClass --> OwnershipCheck{"Authenticated faculty owns class?"}
OwnershipCheck --> |No| ErrorNotOwner["Return not_class_professor"]
OwnershipCheck --> |Yes| ScheduleGate["Run schedule gate"]
ScheduleGate --> GateDenied{"Schedule gate denied?"}
GateDenied --> |Yes| ErrorGate["Return schedule denial"]
GateDenied --> |No| ClosePrevious["Deactivate previous active sessions for class"]
ClosePrevious --> CreateSession["Create AttendanceSession"]
CreateSession --> RotateNonce["Generate nonce and set expiry"]
RotateNonce --> Commit["Commit session"]
Commit --> Response["Return session, qr_poll_url, rotation_seconds"]
```

**Diagram sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)

#### Get Rotating QR Code
`GET /api/v1/session/{session_id}/qr`

- **Authentication**: Faculty role required.
- **Purpose**: Return the current QR image, numeric code, nonce, and expiry for a live session.
- **Behavior**:
  - Returns 404 for unknown sessions.
  - Returns 409 for inactive or replaced sessions.
  - Lazily rotates the nonce if it has expired but the background scheduler has not yet done so.
  - Generates a compact JSON payload containing `session_id` and `nonce`, then renders it as a base64 PNG data URI.
  - Includes `Cache-Control: no-store` to prevent caching of stale QR images.
- **Use case**: The projector should poll this endpoint every 1–2 seconds and replace the displayed QR image when the response changes.

```mermaid
flowchart TD
QrStart(["Get QR"]) --> LoadSession["Load session by id"]
LoadSession --> SessionExists{"Session exists?"}
SessionExists --> |No| NotFound["Return 404"]
SessionExists --> |Yes| IsActive{"Session is active?"}
IsActive --> |No| Conflict["Return 409"]
IsActive --> |Yes| RefreshNonce["Rotate nonce if expired"]
RefreshNonce --> BuildPayload["Build session_id + nonce payload"]
BuildPayload --> RenderQR["Render base64 PNG QR image"]
RenderQR --> SetHeaders["Set Cache-Control: no-store"]
SetHeaders --> QrResponse["Return QR, numeric_code, nonce_expires_at"]
```

**Diagram sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)

**Section sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)

#### End a Session Early
`POST /api/v1/session/{session_id}/end`

- **Authentication**: Faculty role required.
- **Ownership rule**: Only the conductor may end the session. For regular sessions, the conductor is the professor of the associated class; for workload sessions, it can be a substitute who redeemed a token.
- **Idempotency**: Ending a session twice is safe; only the first call performs the closure work.
- **Effects**:
  - Marks the session inactive and sets `ended_at`.
  - Emits a `session_ended` WebSocket event with the current check-in count.
  - Resolves the underlying class outcome through the workload service.
  - If the workload resolution fails, returns a workload error while keeping the session ended.
- **Outcome rules**:
  - If any session for the class has at least one verified capture, the class is resolved as conducted.
  - If no captures exist and no session is still live, the class is resolved as conducted with zero students.

```mermaid
flowchart TD
EndStart(["End Session"]) --> LoadSession["Load session"]
LoadSession --> Exists{"Session exists?"}
Exists --> |No| NotFound["Return 404"]
Exists --> |Yes| ConductorCheck{"Authenticated user is conductor?"}
ConductorCheck --> |No| Forbidden["Return not_session_conductor"]
ConductorCheck --> |Yes| AlreadyEnded{"Session already ended?"}
AlreadyEnded --> |No| MarkEnded["Mark inactive and set ended_at"]
AlreadyEnded --> |Yes| SkipMark["Skip marking"]
MarkEnded --> CountAttendees["Count check-ins"]
SkipMark --> CountAttendees
CountAttendees --> EmitEnded["Emit session_ended event"]
EmitEnded --> ResolveWorkload["Resolve class outcome"]
ResolveWorkload --> WorkloadError{"Workload error?"}
WorkloadError --> |Yes| ReturnWorkloadError["Return workload error"]
WorkloadError --> |No| Success["Return session, count, ended_at"]
```

**Diagram sources**
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [workload.py:350-355](file://backend/app/services/workload.py#L350-L355)

**Section sources**
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [workload.py:350-355](file://backend/app/services/workload.py#L350-L355)

#### Query Attendees
`GET /api/v1/session/{session_id}/attendees`

- **Authentication**: Faculty, HOD, or ADMIN roles allowed.
- **Faculty restriction**: Faculty can only view sessions they conduct.
- **Response**: Returns the session ID, active status, attendee count, and a list of attendees ordered oldest first.
- **Use case**: Used on page load and after WebSocket reconnect to rebuild the live roster without replaying all events.

**Section sources**
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)
- [live_attendance.py:111-123](file://backend/app/services/live_attendance.py#L111-L123)

### Rotating QR Code and Numeric Code System

#### Nonce Generation and Rotation
- Each session stores a `current_nonce` and `nonce_expires_at`.
- Nonces are generated using a timestamp prefix plus a cryptographically random suffix.
- Rotation extends the nonce lifetime by `ATTENDANCE_ROTATION_SECONDS`.
- Two rotation mechanisms exist:
  - Background scheduler rotates expired nonces periodically.
  - Lazy refresh occurs when a QR request detects an expired nonce.

```mermaid
flowchart TD
NonceStart(["Nonce Lifecycle"]) --> Generate["Generate timestamp + random nonce"]
Generate --> SetExpiry["Set nonce_expires_at = now + rotation_seconds"]
SetExpiry --> ActiveUse["Active session uses current_nonce"]
ActiveUse --> ExpiryCheck{"Nonce expired?"}
ExpiryCheck --> |No| ContinueUse["Continue using current_nonce"]
ExpiryCheck --> |Yes| Rotate["rotate_nonce()"]
Rotate --> NewExpiry["Extend expiry by rotation_seconds"]
NewExpiry --> ContinueUse
```

**Diagram sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)

**Section sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)

#### Numeric Code Derivation
- The 6-digit numeric code is derived deterministically from the session’s current nonce using HMAC-SHA256 and a secret key.
- Students who cannot scan the QR can type the numeric code instead.
- Code derivation is constant-time compared using secure comparison helpers.

**Section sources**
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)
- [attendance_code.py:128-133](file://backend/app/services/attendance_code.py#L128-L133)

#### Code Matching and Ambiguity Handling
- When a student submits only a numeric code without a session ID, the system finds all live sessions whose current code matches.
- If no session matches, it counts as a wrong code-only attempt.
- If multiple sessions match, it returns a conflict error because the code is ambiguous.
- Wrong attempts are rate-limited per student to reduce brute-force risk.

```mermaid
flowchart TD
CodeOnlyStart(["Code-only Scan"]) --> Normalize["Normalize submitted code"]
Normalize --> RateLimit{"Too many code-only attempts?"}
RateLimit --> |Yes| TooMany["Return too_many_attempts"]
RateLimit --> |No| FindSessions["Find live sessions showing this code"]
FindSessions --> NoMatch{"No match?"}
NoMatch --> |Yes| RecordWrong["Record wrong code-only attempt"]
RecordWrong --> Mismatch["Return code_mismatch"]
NoMatch --> |No| MultipleMatches{"Multiple matches?"}
MultipleMatches --> |Yes| Ambiguous["Return ambiguous_code"]
MultipleMatches --> |No| UseSession["Use matched session"]
```

**Diagram sources**
- [attendance_code.py:136-155](file://backend/app/services/attendance_code.py#L136-L155)
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)

**Section sources**
- [attendance_code.py:136-155](file://backend/app/services/attendance_code.py#L136-L155)
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)

### Session State Management

#### Active vs Inactive Status
- `is_active` indicates whether a session is currently accepting scans and nonce rotation.
- A session becomes inactive either because:
  - A newer session replaced it for the same class.
  - The conductor explicitly ended it.
- Explicitly ended sessions also have `ended_at` set, distinguishing replacement from intentional closure.

#### End Time Enforcement
- Scans reject sessions where `ended_at` is set with a dedicated `session_ended` error.
- Inactive sessions return `session_inactive`.
- QR polling rejects inactive sessions with a conflict response so projectors stop polling.

**Section sources**
- [session.py:43-56](file://backend/app/models/session.py#L43-L56)
- [attendance.py:264-277](file://backend/app/api/attendance.py#L264-L277)
- [sessions.py:124-128](file://backend/app/api/sessions.py#L124-L128)

### Concurrent Session Support

#### One Active Session Per Class
- Starting a session deactivates any existing active session for the same class.
- This prevents overlapping attendance windows for the same scheduled class.

#### Multiple Classes Can Run Simultaneously
- Different `class_id` values can each have their own active session.
- The QR code includes both `session_id` and `nonce`, so scanners bind to the correct session even when multiple classes are running.

#### Code Ambiguity Across Classes
- If two different classes generate the same numeric code at the same time, the code-only path returns an ambiguity error.
- QR-based scans remain safer because they include the session identifier.

**Section sources**
- [sessions.py:88-94](file://backend/app/api/sessions.py#L88-L94)
- [attendance.py:60-66](file://backend/app/api/attendance.py#L60-L66)

### Relationship Between Sessions and Attendance Records

#### Check-In Model
- Each successful check-in creates an `AttendanceCheckIn` row linked to a session and student.
- Rows are unique per `(session_id, student_id)` to prevent duplicate check-ins.
- The model stores the on-chain transaction hash and method metadata.

#### Idempotent Check-In Recording
- The live attendance service checks for an existing row before inserting.
- If a concurrent scan races, it rolls back and returns the existing row.

#### Real-Time Roster Updates
- After a successful on-chain lock, the backend mirrors the check-in locally.
- It then emits a `student_checked_in` event to the session’s WebSocket room.
- The live panel receives the student name, roll number, checked-in timestamp, and running count.

```mermaid
sequenceDiagram
participant Scanner as "Student Scanner"
participant ScanAPI as "Attendance Scan Endpoint"
participant Ledger as "Blockchain"
participant Mirror as "Live Attendance Service"
participant Room as "WebSocket Room"
Scanner->>ScanAPI : POST /attendance/scan
ScanAPI->>Ledger : lock_attendance()
Ledger-->>ScanAPI : transaction_hash
ScanAPI->>Mirror : record_check_in()
Mirror-->>ScanAPI : AttendanceCheckIn
ScanAPI->>Room : emit_checked_in(payload)
Room-->>Scanner : "student_checked_in"
```

**Diagram sources**
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-148](file://backend/app/sockets.py#L146-L148)

**Section sources**
- [session.py:84-133](file://backend/app/models/session.py#L84-L133)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)

### WebSocket Events

#### Connection and Authorization
- WebSocket connections require a valid JWT in the handshake payload.
- Connections without a valid token are refused immediately.
- The server tracks connection identity in memory for the lifetime of the socket.

#### Joining a Session Room
- Clients emit `join_session` with a session ID.
- Allowed roles:
  - FACULTY conducting the session.
  - HOD or ADMIN as observers.
- On success, the client receives a `joined` event with session metadata and current attendee count.

#### Live Events
- `student_checked_in`: Emitted whenever a student successfully checks in.
- `session_ended`: Emitted when the conductor closes the session.
- `join_error`: Emitted when join authorization fails.

```mermaid
stateDiagram-v2
[*] --> Disconnected
Disconnected --> Authenticated : "connect with valid JWT"
Authenticated --> Joined : "join_session(session_id)"
Authenticated --> Refused : "invalid token"
Joined --> Watching : "receive student_checked_in"
Watching --> Ended : "receive session_ended"
Refused --> Disconnected : "disconnect"
Ended --> Disconnected : "disconnect"
```

**Diagram sources**
- [sockets.py:74-143](file://backend/app/sockets.py#L74-L143)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

**Section sources**
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

## Dependency Analysis

```mermaid
graph LR
SessionsAPI["sessions.py"] --> SessionModel["models/session.py"]
SessionsAPI --> AttendanceCode["services/attendance_code.py"]
SessionsAPI --> LiveAttendance["services/live_attendance.py"]
SessionsAPI --> Workload["services/workload.py"]
SessionsAPI --> Sockets["sockets.py"]
AttendanceScan["api/attendance.py"] --> AttendanceCode
AttendanceScan --> LiveAttendance
AttendanceScan --> Sockets
LiveAttendance --> SessionModel
Workload --> SessionModel
```

**Diagram sources**
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [attendance.py:14-27](file://backend/app/api/attendance.py#L14-L27)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [workload.py:23-36](file://backend/app/services/workload.py#L23-L36)
- [sockets.py:31-33](file://backend/app/sockets.py#L31-L33)

**Section sources**
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [attendance.py:14-27](file://backend/app/api/attendance.py#L14-L27)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [workload.py:23-36](file://backend/app/services/workload.py#L23-L36)
- [sockets.py:31-33](file://backend/app/sockets.py#L31-L33)

## Performance Considerations

- **QR polling frequency**: The QR endpoint is designed for frequent polling (every 1–2 seconds). Clients should avoid excessive bursts and rely on the returned `rotation_seconds` and `nonce_expires_at` to render updates efficiently.
- **Nonce rotation**: The background scheduler rotates expired nonces, while the QR endpoint provides lazy rotation as a fallback. This avoids contention and ensures active sessions keep fresh nonces.
- **Redis fallback for wrong-code counters**: Wrong-attempt tracking prefers Redis for distributed safety but falls back to process-local memory if Redis is unreachable. This protects against single-process brute force while remaining resilient.
- **WebSocket emissions are non-blocking**: Emitting live events never raises; failures are logged but do not affect the attendance check-in itself.
- **One active session per class**: Prevents conflicting attendance windows and simplifies session resolution logic.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Session Errors

| Scenario | Expected Behavior | Likely Cause | Resolution |
|---|---|---|---|
| Starting a session for a class you do not own | Returns `not_class_professor` | Faculty role is present but does not own the scheduled class | Authenticate as the correct professor |
| Starting a session outside the allowed schedule window | Returns schedule gate denial | Timetable gate denies the start | Wait until the scheduled start window |
| QR endpoint returns 404 | Session does not exist | Invalid or deleted session ID | Use the session ID returned by `/session/start` |
| QR endpoint returns 409 | Session is no longer active | Session was replaced or ended | Start a new session or stop polling |
| Attendance scan returns `session_ended` | Session was explicitly closed | Conductor called `/session/{id}/end` | Start a new session |
| Attendance scan returns `session_inactive` | Session is active=false but not explicitly ended | A newer session replaced it | Start a new session |
| Attendance scan returns `code_mismatch` | Numeric code does not match current nonce | QR rotated or code expired | Read the latest QR or numeric code |
| Attendance scan returns `ambiguous_code` | Multiple sessions show the same numeric code | Concurrent classes generated the same code | Prefer QR scanning or wait for nonce rotation |
| Attendance scan returns `too_many_attempts` | Too many wrong codes | Brute-force protection triggered | Wait for the attempt window or use QR scanning |
| WebSocket join returns `not_session_conductor` | Faculty tried to watch another faculty member’s session | Not the conductor | Use HOD/ADMIN role or join your own session |

### Debugging Checklist

1. Verify the session is active by checking `is_active` and `ended_at`.
2. Confirm the QR endpoint returns a current nonce and numeric code.
3. Ensure the student’s verification token matches the authenticated student.
4. Confirm the device ID matches the student’s registered device.
5. Check whether the on-chain lock already exists for the student and session.
6. Inspect WebSocket join authorization and observer roles.
7. Review wrong-code attempt counters if code-only scanning is failing repeatedly.

**Section sources**
- [sessions.py:75-82](file://backend/app/api/sessions.py#L75-L82)
- [sessions.py:124-128](file://backend/app/api/sessions.py#L124-L128)
- [attendance.py:264-311](file://backend/app/api/attendance.py#L264-L311)
- [attendance.py:337-350](file://backend/app/api/attendance.py#L337-L350)
- [sockets.py:113-131](file://backend/app/sockets.py#L113-L131)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)

## Conclusion
The session management API provides a secure, rotating-credential system for live classroom attendance. It enforces clear ownership rules, prevents overlapping sessions per class, and supports multiple concurrent classes through session-scoped nonces and QR payloads. The combination of deterministic numeric codes, HMAC-based validation, wrong-attempt rate limiting, and on-chain locking ensures robust security. Real-time WebSocket updates give instructors immediate visibility into attendance progress, while workload resolution ties session outcomes to broader academic records.

For reliable operation:
- Poll the QR endpoint frequently but responsibly.
- Prefer QR scanning over numeric code entry when possible.
- Handle 409 responses gracefully by stopping polling for inactive sessions.
- Use WebSocket reconnection logic to recover live roster updates.
- Treat session ending as the authoritative boundary for attendance collection.

[No sources needed since this section summarizes without analyzing specific files]