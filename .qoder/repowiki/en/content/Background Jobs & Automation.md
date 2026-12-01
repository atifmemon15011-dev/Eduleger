# Background Jobs & Automation

<cite>
**Referenced Files in This Document**
- [scheduler.py](file://backend/app/scheduler.py)
- [config.py](file://backend/app/config.py)
- [session.py](file://backend/app/models/session.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [occurrences.py](file://backend/app/services/occurrences.py)
- [workload.py](file://backend/app/services/workload.py)
- [attendance.py](file://backend/app/api/attendance.py)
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
This document explains the background job scheduling and automated workflows that keep live attendance sessions secure, timetable occurrences consistent, and faculty workload outcomes anchored on-chain. It covers:

- APScheduler configuration and lifecycle
- Nonce rotation automation for live attendance sessions
- Background task management patterns
- Session lifecycle management
- Data synchronization between chain and local state
- Cleanup and maintenance tasks
- Error handling strategies and retry behavior
- Monitoring and alerting signals through structured logging
- Live attendance processing pipeline
- Occurrence tracking and generation mechanisms

The system uses a single in-process `BackgroundScheduler` so jobs run alongside Flask without requiring an external job broker.

## Project Structure
The relevant background automation lives under the backend application:

```mermaid
graph TB
Scheduler["app/scheduler.py<br/>APScheduler jobs"] --> Config["app/config.py<br/>SCHEDULER_ENABLED,<br/>rotation/threshold settings"]
Scheduler --> SessionModel["app/models/session.py<br/>AttendanceSession nonce<br/>and lifecycle"]
Scheduler --> OccurrencesSvc["app/services/occurrences.py<br/>timetable occurrence<br/>generation and closures"]
Scheduler --> WorkloadSvc["app/services/workload.py<br/>on-chain workload<br/>logging and outcome"]
AttendanceAPI["app/api/attendance.py<br/>student check-in API"] --> LiveAttendanceSvc["app/services/live_attendance.py<br/>check-in mirror<br/>and roster"]
AttendanceAPI --> Blockchain["blockchain client<br/>(external contract)"]
LiveAttendanceSvc --> DB["PostgreSQL / SQLite"]
Scheduler --> DB
WorkloadSvc --> DB
OccurrencesSvc --> DB
```

**Diagram sources**
- [scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [config.py:41-63](file://backend/app/config.py#L41-L63)
- [session.py:33-69](file://backend/app/models/session.py#L33-L69)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

**Section sources**
- [scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [config.py:41-63](file://backend/app/config.py#L41-L63)

## Core Components
The background automation is centered around three scheduled jobs:

| Job | Trigger | Purpose | Key Behavior |
|---|---|---|---|
| Rotate expired nonces | Interval every `ATTENDANCE_ROTATION_SECONDS` | Refresh QR/nonces for active attendance sessions | Finds active sessions whose `nonce_expires_at` has passed and rotates their nonce; commits once per batch |
| Flag un-conducted classes | Interval every `SCHEDULER_INTERVAL_SECONDS` | Auto-flag overdue classes as UNCONDUCTED and resolve started-but-unended classes | Anchors UNCONDUCTED on-chain when appropriate, closes live sessions, then resolves CONDUCTED or CONDUCTED_ZERO_STUDENTS based on evidence |
| Generate occurrences | Startup plus daily cron at 00:05 timetable-local time | Fill the active term’s rolling future horizon | Creates `ScheduledClass` rows from timetable slots while respecting closures, cancellations, and existing occurrences |

Configuration values controlling these jobs include:

| Setting | Default | Meaning |
|---|---:|---|
| `SCHEDULER_ENABLED` | `true` | Enables or disables all background jobs |
| `ATTENDANCE_ROTATION_SECONDS` | `10` | Rotation window for session nonces |
| `SCHEDULER_INTERVAL_SECONDS` | `60` | Sweep interval for auto-flagging and outcome resolution |
| `UNCONDUCTED_THRESHOLD_MINUTES` | `15` | Grace period before a class with no start is auto-flagged UNCONDUCTED |
| `TIMETABLE_WINDOW_DAYS` | `21` | Rolling horizon for occurrence generation |
| `TIMETABLE_TIMEZONE` | `Asia/Karachi` | Local timezone used by cron-based occurrence generation |

**Section sources**
- [scheduler.py:9-34](file://backend/app/scheduler.py#L9-L34)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [config.py:41-63](file://backend/app/config.py#L41-L63)

## Architecture Overview
The scheduler owns process-wide background work. Each job runs inside its own Flask app context, isolates database transactions, and logs failures instead of crashing the process. External dependencies such as the blockchain node are treated as unreliable: failures are converted into typed errors and skipped per-class rather than stopping the entire sweep.

```mermaid
sequenceDiagram
participant App as "Flask App"
participant Scheduler as "BackgroundScheduler"
participant RotateJob as "rotate_expired_nonces"
participant AutoFlagJob as "flag_unconducted_classes"
participant OccurrencesJob as "generate_occurrences"
participant DB as "Database"
participant Workload as "WorkloadLedger Client"
App->>Scheduler : init_scheduler(app)
Scheduler->>Scheduler : add_job(rotate_expired_nonces, interval)
Scheduler->>Scheduler : add_job(flag_unconducted_classes, interval)
Scheduler->>Scheduler : add_job(generate_occurrences, cron 00 : 05)
Scheduler->>OccurrencesJob : generate_occurrences(app)
OccurrencesJob->>DB : create ScheduledClass rows
Note over Scheduler,DB : Jobs run independently in daemon threads
Scheduler->>RotateJob : tick
RotateJob->>DB : find active sessions with expired nonce
RotateJob->>DB : rotate_nonce() and commit
RotateJob-->>Scheduler : rotated count
Scheduler->>AutoFlagJob : tick
AutoFlagJob->>DB : find overdue and unresolved classes
AutoFlagJob->>Workload : log_workload(class_id, professor_id, UNCONDUCTED)
Workload-->>AutoFlagJob : transaction hash or error
AutoFlagJob->>DB : write SessionLog or skip on error
AutoFlagJob->>DB : close live sessions and resolve outcome
AutoFlagJob-->>Scheduler : flagged/resolved counts
```

**Diagram sources**
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

## Detailed Component Analysis

### APScheduler Configuration and Lifecycle
The scheduler is created once per process. If `SCHEDULER_ENABLED` is false, no job is registered; tests call job functions directly. The scheduler is stored in `app.extensions["scheduler"]`, started immediately, and shut down via `atexit`.

Key behaviors:
- One shared `BackgroundScheduler` instance per process
- Idempotent job IDs prevent duplicate registration
- `max_instances=1` prevents overlapping executions
- `coalesce=True` merges missed ticks where possible
- Misfire grace times differ per job to tolerate short outages
- Immediate occurrence generation runs at startup, followed by daily cron execution

```mermaid
flowchart TD
Start(["init_scheduler(app)"]) --> CheckEnabled{"SCHEDULER_ENABLED true?"}
CheckEnabled --> |No| ReturnNone["Return None"]
CheckEnabled --> |Yes| CheckExisting{"Already has scheduler?"}
CheckExisting --> |Yes| ReturnExisting["Return existing scheduler"]
CheckExisting --> |No| CreateScheduler["Create BackgroundScheduler(daemon=True)"]
CreateScheduler --> AddRotation["Add rotate_expired_nonces job"]
AddRotation --> AddAutoFlag["Add flag_unconducted_classes job"]
AddAutoFlag --> AddOccurrences["Add generate_occurrences cron job"]
AddOccurrences --> RunStartupFill["Run generate_occurrences(app) immediately"]
RunStartupFill --> StartScheduler["scheduler.start()"]
StartScheduler --> RegisterShutdown["Register atexit shutdown"]
RegisterShutdown --> StoreExtension["Store in app.extensions['scheduler']"]
StoreExtension --> LogStart["Log configured intervals"]
LogStart --> End(["Return scheduler"])
```

**Diagram sources**
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [config.py:51-55](file://backend/app/config.py#L51-L55)

### Nonce Rotation Automation
Live attendance sessions use a rotating nonce so a screenshot of the QR code cannot be replayed after the window expires. The rotation job:

1. Queries active `AttendanceSession` rows where `nonce_expires_at <= now`
2. Calls `rotate_nonce(now, ttl_seconds)` on each
3. Commits once if any session was rotated
4. Returns the number of rotated sessions
5. Rolls back and logs exceptions without killing the job

The model generates a nonce composed of a timestamp prefix and a URL-safe random suffix, then extends the expiry by the configured rotation window.

```mermaid
flowchart TD
Tick(["Nonce rotation job tick"]) --> Now["Read current UTC time"]
Now --> QueryExpired["Query active sessions with expired nonce"]
QueryExpired --> HasExpired{"Any expired sessions?"}
HasExpired --> |No| ReturnZero["Return 0"]
HasExpired --> |Yes| ForEach["For each expired session"]
ForEach --> Rotate["Call session.rotate_nonce(now, ttl_seconds)"]
Rotate --> Commit["Commit transaction"]
Commit --> LogRotated["Log rotated count"]
LogRotated --> ReturnCount["Return rotated count"]
QueryExpired --> Exception["Exception during job"]
Exception --> Rollback["Rollback session"]
Rollback --> LogFailure["Log exception"]
LogFailure --> ReturnZero
```

**Diagram sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)

**Section sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [session.py:22-69](file://backend/app/models/session.py#L22-L69)
- [config.py:42-44](file://backend/app/config.py#L42-L44)

### Background Task Management Patterns
The background jobs follow consistent patterns:

| Pattern | Implementation |
|---|---|
| App context isolation | Each job wraps work in `with app.app_context()` |
| Transaction safety | Database writes are committed only when successful; failures rollback |
| Per-item resilience | A failure for one class does not block others |
| Typed errors | Blockchain and workload operations raise domain-specific exceptions |
| Logging over raising | Jobs log warnings or exceptions and return safe defaults |
| Idempotency | Rotations and occurrence generation avoid duplicating work |
| Graceful degradation | Redis and blockchain failures degrade locally or are retried on next tick |

**Section sources**
- [scheduler.py:65-85](file://backend/app/scheduler.py#L65-L85)
- [scheduler.py:186-251](file://backend/app/scheduler.py#L186-L251)
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)
- [workload.py:54-60](file://backend/app/services/workload.py#L54-L60)

### Session Lifecycle Management
An `AttendanceSession` represents a live class session with a rotating nonce. Its lifecycle includes:

- Creation with a fresh nonce and expiration window
- Active scanning while `is_active` is true and nonce is valid
- Explicit end by the conductor, setting `ended_at` and deactivating the session
- Automatic closure by the auto-flag sweep when the class end time passes
- Rotation by the background job until the session becomes inactive

```mermaid
stateDiagram-v2
[*] --> Created : "start session"
Created --> Active : "nonce valid"
Active --> Active : "scan + rotate nonce"
Active --> Ended : "conductor ends session"
Active --> Ended : "class end_time passed (auto-close)"
Ended --> [*]
```

**Diagram sources**
- [session.py:33-69](file://backend/app/models/session.py#L33-L69)
- [scheduler.py:132-153](file://backend/app/scheduler.py#L132-L153)

**Section sources**
- [session.py:33-69](file://backend/app/models/session.py#L33-L69)
- [scheduler.py:132-153](file://backend/app/scheduler.py#L132-L153)

### Live Attendance Processing Pipeline
The student check-in flow validates identity, session, device binding, and on-chain lock before mirroring the result locally and emitting it to the live panel.

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant API as "/attendance/scan"
participant Token as "Verification Token"
participant Session as "AttendanceSession"
participant Code as "Numeric Code Resolver"
participant Chain as "AttendanceLedger Contract"
participant Mirror as "live_attendance.record_check_in"
participant Socket as "emit_checked_in"
Student->>API : POST verification_token, device_id, session_id, nonce_or_code
API->>Token : verify(token)
Token-->>API : claims
API->>Code : resolve numeric_code if sent without session_id
Code-->>API : session or error
API->>Session : validate active, not ended, nonce/code match
API->>Chain : is_locked(student_id, session_id)
Chain-->>API : locked or false
API->>Chain : lock_attendance(student_id, session_id)
Chain-->>API : transaction_hash, block_number
API->>Mirror : record_check_in(session_id, student_id, tx_hash)
Mirror-->>API : check_in row
API->>Socket : emit_checked_in(session_id, payload)
Socket-->>API : fire-and-forget
API-->>Student : locked response with checked_in_at
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)

### Occurrence Tracking and Generation
Occurrence generation materializes future `ScheduledClass` rows from timetable slots for the active term. It respects:

- Weekday matching
- Term boundaries
- Calendar closures
- Existing occurrences
- Cancellation audit entries
- Department-scoped closures
- Locking strategy using PostgreSQL advisory locks

```mermaid
flowchart TD
Start(["generate_for_term(term_id, window_days)"]) --> ValidateWindow["Validate TIMETABLE_WINDOW_DAYS"]
ValidateWindow --> AdvisoryLock["Acquire pg_advisory_xact_lock"]
AdvisoryLock --> LoadTerm["Load active Term"]
LoadTerm --> LoadSlots["Load TimetableSlot rows for term"]
LoadSlots --> LoadClosures["Load CalendarClosure rows"]
LoadClosures --> LoadExisting["Snapshot existing ScheduledClass keys"]
LoadExisting --> LoopDays["Loop offset 1..window_days"]
LoopDays --> SkipWeekend{"Weekday > 4 or outside term?"}
SkipWeekend --> |Yes| NextDay["Skip day"]
SkipWeekend --> |No| LoopSlots["Loop slots for weekday"]
LoopSlots --> SkipClosure{"Department closure matches?"}
SkipClosure --> |Yes| CountClosed["Increment skipped_closed"]
SkipClosure --> |No| SkipExisting{"(slot_id, date) already exists?"}
SkipExisting --> |Yes| CountExisting["Increment skipped_existing"]
SkipExisting --> |No| ComputeTimes["Compute period start/end"]
ComputeTimes --> CreateRow["Create ScheduledClass row"]
CreateRow --> MarkSeen["Mark key as seen"]
MarkSeen --> NextSlot["Next slot"]
NextSlot --> NextSlotDone{"More slots?"}
NextSlotDone --> |Yes| LoopSlots
NextSlotDone --> |No| NextDay
NextDay --> NextDayDone{"More days?"}
NextDayDone --> |Yes| LoopDays
NextDayDone --> |No| Flush["db.session.flush()"]
Flush --> ReturnCounts["Return created/skipped counts"]
```

**Diagram sources**
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:30-33](file://backend/app/services/occurrences.py#L30-L33)

**Section sources**
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)

### Data Synchronization Processes
The system maintains two layers of truth:

1. **On-chain ledger**: Attendance locks and workload outcomes
2. **Local database**: Fast queries, live panel data, and operational history

Synchronization rules:

- Attendance lock happens on-chain first; the local mirror is written afterward
- Failed mirror writes are logged but do not invalidate the on-chain lock
- Workload outcomes are anchored on-chain before local `SessionLog` rows are added
- Duplicate chain writes are handled idempotently
- Live attendance events are emitted asynchronously and are fire-and-forget

**Section sources**
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [workload.py:199-222](file://backend/app/services/workload.py#L199-L222)

### Cleanup and Maintenance Tasks
Cleanup and maintenance responsibilities include:

- Closing live attendance sessions when a class end time passes
- Deactivating `WorkloadSession` rows associated with closed classes
- Generating occurrences only for future dates within the active term
- Skipping occurrences already present, cancelled, or inside calendar closures
- Preserving immutable history by keeping `SessionLog` rows even when occurrences are removed by closures

**Section sources**
- [scheduler.py:132-153](file://backend/app/scheduler.py#L132-L153)
- [occurrences.py:167-223](file://backend/app/services/occurrences.py#L167-L223)
- [occurrences.py:391-448](file://backend/app/services/occurrences.py#L391-L448)

## Dependency Analysis
The background jobs depend on models, services, and external systems. Coupling is intentional: jobs coordinate across attendance, workload, and timetable domains.

```mermaid
graph LR
Scheduler["scheduler.py"] --> SessionModel["models/session.py"]
Scheduler --> OccurrencesSvc["services/occurrences.py"]
Scheduler --> WorkloadSvc["services/workload.py"]
Scheduler --> Config["config.py"]
AttendanceAPI["api/attendance.py"] --> LiveAttendanceSvc["services/live_attendance.py"]
AttendanceAPI --> Blockchain["blockchain client"]
LiveAttendanceSvc --> SessionModel
WorkloadSvc --> SessionModel
WorkloadSvc --> OccurrencesSvc
```

**Diagram sources**
- [scheduler.py:41-48](file://backend/app/scheduler.py#L41-L48)
- [attendance.py:14-28](file://backend/app/api/attendance.py#L14-L28)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [workload.py:23-36](file://backend/app/services/workload.py#L23-L36)

**Section sources**
- [scheduler.py:41-48](file://backend/app/scheduler.py#L41-L48)
- [attendance.py:14-28](file://backend/app/api/attendance.py#L14-L28)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [workload.py:23-36](file://backend/app/services/workload.py#L23-L36)

## Performance Considerations
- **Single scheduler instance**: Avoids multiple daemon threads and duplicate jobs
- **Coalesced intervals**: Reduces load when the process is busy or delayed
- **Batched nonce rotation**: Commits once per sweep instead of per session
- **Advisory locking**: Serializes occurrence writes on PostgreSQL to prevent race conditions
- **Fire-and-forget event emission**: Keeps the attendance scan response fast even if WebSocket delivery fails
- **Grace periods**: `SESSION_START_GRACE_MINUTES` allows flexible session-start windows without premature cleanup
- **Misfire grace times**: Allow short outages without aggressive retries

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Background Jobs Not Running
Check whether the scheduler is enabled and whether the process has started it:

- Verify `SCHEDULER_ENABLED` is true
- Confirm `init_scheduler(app)` is called during application startup
- Inspect startup logs for the background job initialization message
- In tests, jobs are disabled intentionally; call job functions directly

**Section sources**
- [config.py:51-55](file://backend/app/config.py#L51-L55)
- [scheduler.py:271-280](file://backend/app/scheduler.py#L271-L280)

### Nonce Rotation Not Refreshing
If students see expired nonces:

- Check `ATTENDANCE_ROTATION_SECONDS`
- Look for nonce rotation job exceptions in logs
- Confirm sessions are still marked active
- Verify the QR display is refreshed after rotation
- Remember the scan endpoint also rejects expired nonces explicitly

**Section sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [attendance.py:299-311](file://backend/app/api/attendance.py#L299-L311)

### Auto-Flag Not Marking Classes UNCONDUCTED
Possible causes:

- `UNCONDUCTED_THRESHOLD_MINUTES` is too large
- The class has a `SessionLog` already
- The class is cancelled in occurrence audit
- The blockchain write failed and was skipped
- The class end time has not yet passed for classes with an end time

**Section sources**
- [scheduler.py:88-112](file://backend/app/scheduler.py#L88-L112)
- [scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

### Occurrence Generation Failing
Check:

- Whether an active term exists
- Whether `TIMETABLE_WINDOW_DAYS` is valid
- Whether PostgreSQL advisory locks are available
- Whether calendar closures or cancellations are skipping expected rows
- Logs for occurrence generation exceptions

**Section sources**
- [scheduler.py:254-268](file://backend/app/scheduler.py#L254-L268)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:30-33](file://backend/app/services/occurrences.py#L30-L33)

### Live Attendance Mirror Failure
A failed local mirror does not undo the on-chain lock:

- The response still reports the chain lock
- The server logs the mirror failure
- The student may receive the server’s current time as `checked_in_at`
- Reconnect the live panel to rebuild the roster from the database

**Section sources**
- [attendance.py:352-377](file://backend/app/api/attendance.py#L352-L377)

### Blockchain Unavailable
When the blockchain node is unreachable:

- Attendance lock returns a blockchain-related error
- Workload logging raises `WorkloadError` with a machine-readable code
- Auto-flag skips the affected class and logs a warning
- The next scheduler tick retries the class

**Section sources**
- [attendance.py:337-350](file://backend/app/api/attendance.py#L337-L350)
- [workload.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)
- [scheduler.py:203-213](file://backend/app/scheduler.py#L203-L213)

## Conclusion
The background job system provides reliable, resilient automation for live attendance security, timetable consistency, and faculty workload accounting. APScheduler coordinates three core jobs that operate safely with isolated contexts, bounded retries, and clear logging. The design treats external systems like the blockchain and WebSocket layer as potentially unreliable, ensuring that failures are contained, observable, and retriable without compromising the primary on-chain record. For production operation, monitor scheduler startup logs, nonce rotation exceptions, auto-flag warnings, occurrence generation results, and blockchain connectivity indicators.