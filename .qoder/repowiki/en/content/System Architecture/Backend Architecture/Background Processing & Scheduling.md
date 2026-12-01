# Background Processing & Scheduling

<cite>
**Referenced Files in This Document**
- [scheduler.py](file://backend/app/scheduler.py)
- [sockets.py](file://backend/app/sockets.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [config.py](file://backend/app/config.py)
- [extensions.py](file://backend/app/extensions.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [socket.js](file://frontend/src/lib/socket.js)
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
This document explains the background job processing and real-time communication systems used by the attendance and workload modules. It covers:

- APScheduler configuration, job lifecycle, and scheduling strategy.
- Job responsibilities: nonce rotation, auto-flagging unconducted classes, and timetable occurrence generation.
- WebSocket-based live attendance updates, connection authentication, room management, and event broadcasting.
- Persistence patterns for jobs and events, retry behavior, and error recovery.
- Practical examples for recurring tasks, long-running processes, and worker process considerations.
- Scalability guidance for high-concurrency environments and monitoring approaches.

The system is intentionally simple: a single in-process scheduler thread runs alongside Flask, while Socket.IO with a Redis-backed message queue enables live attendance updates across multiple server processes.

## Project Structure
The relevant backend components are organized under `backend/app`:

- `app/scheduler.py` defines APScheduler jobs and their startup logic.
- `app/sockets.py` implements Socket.IO handlers for live attendance rooms.
- `app/services/live_attendance.py` centralizes check-in persistence and roster logic shared by APIs and sockets.
- `app/api/attendance.py` handles student check-ins and emits live events after on-chain locking.
- `app/api/sessions.py` manages session lifecycle, QR rotation, and session closure.
- `app/config.py` provides environment-driven configuration for scheduling intervals, thresholds, and infrastructure.
- `app/extensions.py` initializes SQLAlchemy and SocketIO with threading mode.
- The frontend uses `frontend/src/lib/socket.js` to connect, authenticate, join rooms, and reconnect.

```mermaid
graph TB
Client["Frontend Client"] --> API["Flask REST API"]
Client --> WS["Socket.IO Client"]
API --> Scheduler["APScheduler Jobs"]
API --> LiveService["Live Attendance Service"]
LiveService --> DB["Database"]
WS --> SocketHandlers["Socket.IO Handlers"]
SocketHandlers --> LiveService
SocketHandlers --> Room["Session Rooms"]
Scheduler --> DB
Scheduler --> Workload["Workload Ledger Integration"]
```

**Diagram sources**
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)

**Section sources**
- [scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [config.py:23-63](file://backend/app/config.py#L23-L63)

## Core Components
- APScheduler background jobs:
  - Rotate expired nonces for active sessions at a configured interval.
  - Auto-flag unconducted classes and resolve started-but-unlogged classes.
  - Generate timetable occurrences on startup and daily at a scheduled time.
- WebSocket server:
  - JWT-authenticated connections.
  - Per-session rooms with role-based access control.
  - Event emission for student check-ins and session end.
- Live attendance service:
  - Idempotent check-in mirroring from on-chain locks.
  - Roster queries and payload construction for UI consumption.

Key configuration values include rotation intervals, scheduler enablement, scheduler polling interval, unconducted threshold minutes, and Redis URL for Socket.IO messaging.

**Section sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)
- [config.py:41-63](file://backend/app/config.py#L41-L63)

## Architecture Overview
The system integrates three main layers:

- REST API layer:
  - Student check-in endpoint performs validation, blockchain lock, local mirror, and live event emission.
  - Session endpoints manage start, QR rotation, end, and attendee retrieval.
- Background job layer:
  - APScheduler runs in-process, rotating nonces, auto-flagging unconducted classes, and generating occurrences.
- Real-time layer:
  - Socket.IO handlers authenticate clients, authorize room joins, and broadcast events to session rooms.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant API as "REST API /attendance/scan"
participant Blockchain as "Blockchain Lock"
participant Service as "Live Attendance Service"
participant Sockets as "WebSocket Server"
participant Instructor as "Instructor Panel"
Student->>API : POST /attendance/scan
API->>Blockchain : lock_attendance(student_id, session_id)
Blockchain-->>API : {transaction_hash, block_number}
API->>Service : record_check_in(session_id, student_id, tx_hash)
Service-->>API : check_in row
API->>Sockets : emit_checked_in(session_id, payload)
Sockets-->>Instructor : "student_checked_in" event
API-->>Student : {status : locked, checked_in_at, ...}
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### APScheduler Configuration and Job Lifecycle
APScheduler is initialized once per process through `init_scheduler`. It creates a daemon-threaded `BackgroundScheduler`, registers three jobs, starts the scheduler, and registers an exit hook to shut it down cleanly.

- Rotation job:
  - Trigger: interval every `ATTENDANCE_ROTATION_SECONDS`.
  - Behavior: rotates expired nonces for active sessions; idempotent within a window; lazy fallback exists in the QR endpoint.
- Auto-flag job:
  - Trigger: interval every `SCHEDULER_INTERVAL_SECONDS`.
  - Behavior: flags unconducted classes on-chain and resolves started-but-unlogged classes from attendance evidence; closes live sessions past class end times.
- Occurrence generation job:
  - Trigger: cron daily at 00:05 in timetable timezone; immediate fill on startup.
  - Behavior: generates rolling future horizon for the active term without chain writes.

Configuration controls:
- `SCHEDULER_ENABLED`: disables all jobs when false (tests/scripts).
- `ATTENDANCE_ROTATION_SECONDS`: nonce rotation cadence.
- `SCHEDULER_INTERVAL_SECONDS`: auto-flag sweep cadence.
- `UNCONDUCTED_THRESHOLD_MINUTES`: grace period before unconducted flagging.

```mermaid
flowchart TD
Start([App Startup]) --> CheckEnabled{"SCHEDULER_ENABLED?"}
CheckEnabled --> |No| NoJobs["Skip Scheduler"]
CheckEnabled --> |Yes| CreateScheduler["Create BackgroundScheduler"]
CreateScheduler --> AddRotation["Add rotate_expired_nonces<br/>interval job"]
CreateScheduler --> AddAutoFlag["Add flag_unconducted_classes<br/>interval job"]
CreateScheduler --> AddOccurrences["Add generate_occurrences<br/>cron job + immediate fill"]
AddRotation --> StartScheduler["Start Scheduler"]
AddAutoFlag --> StartScheduler
AddOccurrences --> StartScheduler
StartScheduler --> ExitHook["Register atexit shutdown"]
ExitHook --> Running([Jobs Running])
```

**Diagram sources**
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [config.py:51-63](file://backend/app/config.py#L51-L63)

**Section sources**
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [config.py:51-63](file://backend/app/config.py#L51-L63)

### Job Responsibilities and Error Handling

#### Nonce Rotation
- Scans active sessions whose nonce expiry has passed.
- Rotates each expired nonce and commits changes.
- Swallows exceptions and rolls back on failure; logs errors without killing the job.

```mermaid
flowchart TD
Entry([rotate_expired_nonces]) --> Context["Enter app context"]
Context --> QueryExpired["Query active sessions with expired nonce"]
QueryExpired --> HasExpired{"Any expired?"}
HasExpired --> |No| ReturnZero["Return 0"]
HasExpired --> |Yes| RotateLoop["For each session: rotate_nonce()"]
RotateLoop --> Commit["Commit transaction"]
Commit --> LogRotate["Log rotated count"]
LogRotate --> ReturnCount["Return number rotated"]
QueryExpired --> |Exception| Rollback["Rollback and log exception"]
Rollback --> ReturnZero
```

**Diagram sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

**Section sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

#### Auto-Flag Unconducted Classes
- Identifies overdue classes using two rules:
  - Null end_time: startTime exceeded threshold with no SessionLog.
  - Non-null end_time: end_time passed with no SessionLog and no session ever started.
- For each overdue class:
  - Attempts on-chain logging via workload ledger.
  - On success, persists a local SessionLog with transaction hash.
- Resolves started-but-unlogged classes:
  - Closes live sessions past class end time.
  - Resolves outcome based on attendance evidence.
- Transactional boundaries:
  - Chain writes precede local writes.
  - Failed chain writes are skipped with warnings; other classes continue.
  - Successful operations commit together; failures rollback.

```mermaid
flowchart TD
Entry([flag_unconducted_classes]) --> Now["Get current time"]
Now --> Overdue["Find overdue classes"]
Overdue --> LoopOverdue{"For each overdue class"}
LoopOverdue --> LockRow["Lock row for update"]
LockRow --> SkipChecks{"Cancelled or already logged?"}
SkipChecks --> |Yes| NextOverdue["Next class"]
SkipChecks --> |No| ChainWrite["log_workload(UNCONDUCTED)"]
ChainWrite --> ChainOK{"Chain write success?"}
ChainOK --> |No| WarnSkip["Warn and skip"]
ChainOK --> |Yes| PersistLog["Persist SessionLog with tx hash"]
PersistLog --> NextOverdue
NextOverdue --> StartedClasses["Find started-but-unlogged classes"]
StartedClasses --> CloseSessions["Close live sessions"]
CloseSessions --> ResolveOutcome["Resolve outcome from evidence"]
ResolveOutcome --> CommitAll{"Any flagged/resolved/closed?"}
CommitAll --> |Yes| Commit["Commit"]
CommitAll --> |No| End([Exit])
Commit --> End
```

**Diagram sources**
- [scheduler.py:88-153](file://backend/app/scheduler.py#L88-L153)
- [scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)

**Section sources**
- [scheduler.py:88-153](file://backend/app/scheduler.py#L88-L153)
- [scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)

#### Timetable Occurrence Generation
- Finds the active term.
- Generates occurrences for the term’s rolling horizon.
- Commits results and logs summary.
- Rolls back and logs on exception.

**Section sources**
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)

### WebSocket Server Implementation

#### Connection Authentication
- Requires a valid JWT in the handshake payload.
- Decodes token using configured secret and algorithm.
- Stores identity in a process-local map keyed by socket ID.
- Refuses connections with missing or invalid tokens.

#### Room Management and Authorization
- One room per session named `session:<id>`.
- Join authorization:
  - Faculty conducting the session can join.
  - HOD and ADMIN roles can observe any session.
  - Others receive a structured join error.
- On successful join, emits a confirmation with session metadata and current check-in count.

#### Event Broadcasting
- Emits `student_checked_in` when a student checks in.
- Emits `session_ended` when the conductor ends the session.
- All emits are wrapped in safe helpers that swallow exceptions and log failures, ensuring core attendance flow remains unaffected by transport issues.

```mermaid
sequenceDiagram
participant Client as "Instructor Panel"
participant Socket as "Socket.IO Handler"
participant Auth as "JWT Decoder"
participant Room as "Room Manager"
participant Service as "Live Attendance Service"
Client->>Socket : connect(auth={token})
Socket->>Auth : decode(token)
Auth-->>Socket : claims or None
alt Valid token
Socket->>Socket : store identity in _connections
Socket-->>Client : connected
Client->>Socket : join_session({session_id})
Socket->>Service : conductor_id(session)
Service-->>Socket : conductor user_id
alt Authorized
Socket->>Room : join_room("session : <id>")
Socket->>Service : check_in_count(session_id)
Service-->>Socket : count
Socket-->>Client : joined{session_id, room, role, count, is_active}
else Unauthorized
Socket-->>Client : join_error{check, error, message}
end
else Invalid token
Socket-->>Client : refused
end
```

**Diagram sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)

**Section sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

### Live Attendance Service
- `record_check_in`:
  - Idempotent per `(session_id, student_id)`.
  - Persists check-in row with optional on-chain transaction hash and method metadata.
  - Handles concurrent integrity errors by rolling back and returning existing row.
- `check_in_count`:
  - Returns total check-ins for a session.
- `attendees`:
  - Returns ordered list of check-ins with UI-friendly payload.
- `conductor_id`:
  - Determines session conductor:
    - For faculty workload sessions prefixed with `workload-`, looks up WorkloadSession conductor.
    - Otherwise uses ScheduledClass professor.

```mermaid
classDiagram
class LiveAttendanceService {
+conductor_id(session) int|None
+record_check_in(session_id, student_id, onchain_tx_hash, method, device_verified) AttendanceCheckIn
+check_in_count(session_id) int
+check_in_payload(check_in, count) dict
+attendees(session_id) list[dict]
}
class AttendanceCheckIn {
+int session_id
+int student_id
+string onchain_tx_hash
+string method
+bool device_verified
+datetime checked_in_at
}
class AttendanceSession {
+int id
+string class_id
+bool is_active
+datetime ended_at
}
class ScheduledClass {
+int id
+int professor_id
}
class WorkloadSession {
+int id
+int conductor_id
+int attendance_session_id
}
LiveAttendanceService --> AttendanceCheckIn : "creates/queries"
LiveAttendanceService --> AttendanceSession : "reads"
LiveAttendanceService --> ScheduledClass : "reads"
LiveAttendanceService --> WorkloadSession : "reads"
```

**Diagram sources**
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)

**Section sources**
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)

### Frontend WebSocket Client
- Connects with JWT in handshake payload.
- Manages per-session socket instances and retries on connection errors.
- Joins session rooms and disconnects on panel unmount or logout.

```mermaid
sequenceDiagram
participant UI as "Instructor UI"
participant SocketJS as "socket.js"
participant Server as "Backend Socket.IO"
UI->>SocketJS : joinSession(sessionId)
SocketJS->>Server : connect(auth={token})
Server-->>SocketJS : connected or connect_error
alt Connected
SocketJS->>Server : emit("join_session", {session_id})
Server-->>SocketJS : "joined"{session_id, room, role, count, is_active}
Server-->>SocketJS : "student_checked_in"{payload}
Server-->>SocketJS : "session_ended"{count}
else Reconnect
SocketJS->>SocketJS : retryTimer set
SocketJS->>Server : connect(auth={fresh_token})
end
```

**Diagram sources**
- [socket.js:36-85](file://frontend/src/lib/socket.js#L36-L85)

**Section sources**
- [socket.js:36-85](file://frontend/src/lib/socket.js#L36-L85)

## Dependency Analysis
The following diagram shows key dependencies between components:

```mermaid
graph LR
Config["config.py"] --> Scheduler["scheduler.py"]
Extensions["extensions.py"] --> Sockets["sockets.py"]
Extensions --> API_Attendance["api/attendance.py"]
Extensions --> API_Sessions["api/sessions.py"]
Services_Live["services/live_attendance.py"] --> Sockets
Services_Live --> API_Attendance
Services_Live --> API_Sessions
Scheduler --> Services_Occurrences["services/occurrences.py"]
Scheduler --> Services_Workload["services/workload.py"]
```

**Diagram sources**
- [config.py:23-63](file://backend/app/config.py#L23-L63)
- [extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [sockets.py:31-34](file://backend/app/sockets.py#L31-L34)
- [attendance.py:14-27](file://backend/app/api/attendance.py#L14-L27)
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [scheduler.py:43-48](file://backend/app/scheduler.py#L43-L48)

**Section sources**
- [extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [sockets.py:31-34](file://backend/app/sockets.py#L31-L34)
- [attendance.py:14-27](file://backend/app/api/attendance.py#L14-L27)
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [scheduler.py:43-48](file://backend/app/scheduler.py#L43-L48)

## Performance Considerations
- In-process scheduler:
  - Simple and reliable for single-process deployments.
  - Avoids external broker complexity but does not scale across multiple workers.
- Interval jobs:
  - Use `max_instances=1` and `coalesce=True` to prevent overlapping executions.
  - Misfire grace times allow controlled handling of missed triggers.
- WebSocket scalability:
  - Socket.IO uses `async_mode="threading"` to avoid monkey-patching and keep APScheduler, web3, and database drivers compatible.
  - Redis URL backs the message queue so events survive across multiple server processes.
  - When Redis is unavailable, events degrade to process-local scope.
- Database interactions:
  - Jobs wrap operations in app contexts and use explicit transactions with rollback on failure.
  - Lazy nonce rotation in the QR endpoint reduces pressure on the background job.

Recommendations:
- For multi-worker deployments, consider moving long-running or stateful jobs to a dedicated task queue (e.g., Celery) with persistent job storage and distributed execution.
- Monitor misfired jobs and failed emits; instrument metrics for job durations, error rates, and queue depths.
- Tune rotation intervals and scheduler intervals based on expected session volume and network latency.

**Section sources**
- [extensions.py:8-12](file://backend/app/extensions.py#L8-L12)
- [config.py:34-39](file://backend/app/config.py#L34-L39)
- [scheduler.py:283-311](file://backend/app/scheduler.py#L283-L311)

## Troubleshooting Guide
Common issues and recovery strategies:

- Socket connection refused:
  - Cause: missing or invalid JWT in handshake.
  - Action: ensure client sends a valid token; handle `connect_error` and retry with fresh token.
- Join session unauthorized:
  - Cause: insufficient role or not the session conductor.
  - Action: verify user role and conductor identity; inspect `join_error` payload.
- Emit failures:
  - Cause: Redis unreachable or transport issues.
  - Action: check Redis connectivity; emits are swallowed and logged; attendance flow continues unaffected.
- Job failures:
  - Cause: transient database errors or chain write failures.
  - Action: review logs; jobs roll back and retry on next tick; chain failures are skipped with warnings.
- Stale QR codes:
  - Cause: background job lagged behind.
  - Action: QR endpoint lazily rotates expired nonces; ensure rotation interval is reasonable.

Operational tips:
- Disable scheduler in tests and scripts via `SCHEDULER_ENABLED=false`.
- Use environment variables to adjust rotation and scheduling intervals locally.
- Monitor application logs for job exceptions and emit errors.

**Section sources**
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)
- [scheduler.py:82-85](file://backend/app/scheduler.py#L82-L85)
- [scheduler.py:248-251](file://backend/app/scheduler.py#L248-L251)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)

## Conclusion
The background processing and real-time communication systems provide a pragmatic balance between simplicity and reliability:

- APScheduler runs in-process, managing nonce rotation, unconducted class auto-flagging, and timetable occurrence generation with clear error handling and transactional safety.
- WebSocket handlers authenticate clients, enforce role-based access, and broadcast live attendance events to session rooms, degrading gracefully when transport or Redis fails.
- The live attendance service centralizes persistence and roster logic, ensuring consistency across REST and WebSocket paths.
- For high-concurrency scenarios, consider migrating to a distributed task queue and adding comprehensive monitoring for job performance, error rates, and queue health.