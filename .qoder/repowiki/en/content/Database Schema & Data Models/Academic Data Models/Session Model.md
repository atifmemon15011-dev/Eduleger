# Session Model

<cite>
**Referenced Files in This Document**
- [session.py](file://backend/app/models/session.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [timetable.py](file://backend/app/models/timetable.py)
- [student.py](file://backend/app/models/student.py)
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
This document describes the data model and runtime behavior of live attendance sessions in the system. A session represents one live class period during which students can check in through a rotating QR code or an equivalent six-digit numeric code. The design emphasizes:

- **Security**: rotating nonces, short-lived codes, device binding, and on-chain anchoring prevent replay, duplication, and unauthorized check-ins.
- **Lifecycle clarity**: explicit creation, active rotation, expiration handling, and completion states.
- **Real-time tracking**: local mirrors of on-chain locks enable live rosters without constant blockchain reads.
- **Immutable records**: each successful check-in is anchored on-chain so it cannot be resubmitted or altered.

The core entities are `AttendanceSession` and `AttendanceCheckIn`, with supporting services for code derivation, device-bound identity verification, and blockchain anchoring.

## Project Structure
The session feature spans models, API endpoints, services, and a Solidity contract:

```mermaid
graph TB
subgraph "Backend"
SessModel["AttendanceSession<br/>AttendanceCheckIn"]
SessionsAPI["Session Endpoints"]
AttendanceAPI["Attendance Scan Endpoint"]
LiveSvc["Live Attendance Service"]
CodeSvc["Rolling Code Service"]
DeviceSvc["Device Credential Service"]
ChainSvc["Blockchain Client"]
end
subgraph "On-chain"
Ledger["AttendanceLedger.sol"]
end
SessionsAPI --> SessModel
AttendanceAPI --> CodeSvc
AttendanceAPI --> LiveSvc
AttendanceAPI --> ChainSvc
LiveSvc --> SessModel
ChainSvc --> Ledger
```

**Diagram sources**
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:22-102](file://contracts/contracts/AttendanceLedger.sol#L22-L102)

**Section sources**
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)

## Core Components
The session domain centers on two database models and several supporting services:

| Entity / Service | Responsibility | Key Fields / Behavior |
|---|---|---|
| `AttendanceSession` | Represents one live class session with a rotating nonce | `class_id`, `start_time`, `current_nonce`, `nonce_expires_at`, `is_active`, `ended_at`; supports rotation, expiry checks, and ending |
| `AttendanceCheckIn` | Mirrors one successful, on-chain-locked student check-in | `session_id`, `student_id`, `checked_in_at`, `onchain_tx_hash`, `method`, `device_verified`; unique per `(session_id, student_id)` |
| `attendance_code` | Derives and validates rolling six-digit codes from nonces | HMAC-based deterministic code, wrong-attempt rate limiting, code-only session resolution |
| `device_credential` | Manages device-bound identity challenges and secrets | Secret enrollment, single-use challenge issuance/consumption, Redis-backed fallback |
| `live_attendance` | Roster operations and conductor identification | Record mirroring, attendee listing, payload formatting |
| `blockchain` | On-chain client for `AttendanceLedger` | Read lock state, sign and submit `lockAttendance`, return transaction metadata |
| `AttendanceLedger.sol` | Immutable on-chain anchor | Prevents duplicate locks per student+session pair |

**Section sources**
- [session.py:22-134](file://backend/app/models/session.py#L22-L134)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [live_attendance.py:36-124](file://backend/app/services/live_attendance.py#L36-L124)
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:22-102](file://contracts/contracts/AttendanceLedger.sol#L22-L102)

## Architecture Overview
The session lifecycle connects instructor actions, projector polling, student scans, real-time updates, and immutable anchoring:

```mermaid
sequenceDiagram
participant Instructor as "Instructor UI"
participant SessionsAPI as "POST /session/start"
participant DB as "Database"
participant Projector as "Projector Poll"
participant QR as "QR Endpoint"
participant Student as "Student App"
participant AttendanceAPI as "POST /attendance/scan"
participant CodeSvc as "Code Service"
participant ChainSvc as "Blockchain Client"
participant Ledger as "AttendanceLedger.sol"
participant LiveSvc as "Live Attendance Service"
participant Socket as "Live Panel"
Instructor->>SessionsAPI : Start session for class
SessionsAPI->>DB : Create AttendanceSession + rotate nonce
Projector->>QR : Poll /session/<id>/qr
QR-->>Projector : QR image + current nonce + numeric code
Student->>AttendanceAPI : Submit verification_token + device_id + (nonce or numeric_code)
AttendanceAPI->>CodeSvc : Validate code/nonce and session state
AttendanceAPI->>ChainSvc : Check isLocked(student, session)
ChainSvc->>Ledger : isLocked()
Ledger-->>ChainSvc : locked?
AttendanceAPI->>ChainSvc : lockAttendance(student, session)
ChainSvc->>Ledger : lockAttendance()
Ledger-->>ChainSvc : tx hash, block number
AttendanceAPI->>LiveSvc : record_check_in(...)
LiveSvc-->>Socket : Emit student_checked_in event
Socket-->>Instructor : Update live roster
```

**Diagram sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

## Detailed Component Analysis

### Data Model: AttendanceSession and AttendanceCheckIn
`AttendanceSession` tracks one live class with a rotating secret nonce. It exposes methods to end the session, rotate the nonce with a TTL, and check expiry. `AttendanceCheckIn` mirrors an on-chain lock locally, ensuring idempotency via a unique constraint on `(session_id, student_id)`.

```mermaid
classDiagram
class AttendanceSession {
+int id
+string class_id
+datetime start_time
+string current_nonce
+datetime nonce_expires_at
+bool is_active
+datetime ended_at
+end(now) void
+rotate_nonce(now, ttl_seconds) void
+nonce_is_expired(now) bool
+to_dict() dict
}
class AttendanceCheckIn {
+int id
+int session_id
+int student_id
+datetime checked_in_at
+string onchain_tx_hash
+string method
+bool device_verified
+to_dict() dict
}
AttendanceSession "1" -- "many" AttendanceCheckIn : "has many check-ins"
```

**Diagram sources**
- [session.py:33-82](file://backend/app/models/session.py#L33-L82)
- [session.py:84-134](file://backend/app/models/session.py#L84-L134)

**Section sources**
- [session.py:22-134](file://backend/app/models/session.py#L22-L134)

### Session Lifecycle and State Transitions
A session moves through these states:

- **Created**: An instructor starts a session; a new `AttendanceSession` is created with an initial nonce and TTL.
- **Active**: Nonce rotates periodically; QR endpoint serves fresh images and numeric codes.
- **Expired**: The nonce expires before rotation catches up; scans reject with nonce/code mismatch or expired errors.
- **Ended**: The conductor ends the session; no more scans or rotations; workload resolution determines final outcome.

```mermaid
stateDiagram-v2
[*] --> Created
Created --> Active : "rotate_nonce()"
Active --> Active : "rotate_nonce() while active"
Active --> Expired : "nonce_expires_at reached"
Active --> Ended : "end_session()"
Expired --> Ended : "end_session()"
Ended --> [*]
```

**Diagram sources**
- [session.py:49-69](file://backend/app/models/session.py#L49-L69)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

**Section sources**
- [session.py:49-69](file://backend/app/models/session.py#L49-L69)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

### Session Creation Flow
When an instructor starts a session:

1. Validate `class_id` and ownership by the authenticated faculty.
2. Pass schedule gate validation.
3. Close any previous active session for that class.
4. Create a new `AttendanceSession` and rotate its nonce with configured TTL.
5. Return session details, QR poll URL, and rotation interval.

```mermaid
flowchart TD
Start(["POST /api/v1/session/start"]) --> ValidateClass["Validate class_id and ownership"]
ValidateClass --> GateCheck["Schedule gate check"]
GateCheck --> GateOK{"Gate allowed?"}
GateOK --> |No| Error["Return error response"]
GateOK --> |Yes| ClosePrev["Close previous active session(s)"]
ClosePrev --> CreateSession["Create AttendanceSession"]
CreateSession --> RotateNonce["Rotate nonce with TTL"]
RotateNonce --> Commit["Commit to DB"]
Commit --> Respond["Return session + qr_poll_url + rotation_seconds"]
```

**Diagram sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)

### QR Code Generation and Rotation
The projector polls `/session/<id>/qr` every 1–2 seconds. Each response includes:

- A base64 PNG QR image encoding `{"session_id": <id>, "nonce": "<current>"}`.
- The current six-digit numeric code derived from the same nonce.
- Expiry time and server time to help clients render before rotation.
- Cache headers preventing caching.

Rotation occurs primarily via a background scheduler; the QR endpoint lazily rotates if the nonce has expired.

```mermaid
flowchart TD
Poll(["GET /session/<id>/qr"]) --> LoadSession["Load AttendanceSession"]
LoadSession --> Active{"is_active?"}
Active --> |No| Conflict["Return 409 not active"]
Active --> |Yes| Stale{"nonce expired?"}
Stale --> |Yes| LazyRotate["rotate_nonce(ttl)"]
Stale --> |No| BuildPayload["Build JSON payload"]
BuildPayload --> QRImage["Generate QR PNG data URI"]
NumericCode["Derive numeric_code from nonce"] --> QRImage
QRImage --> NoStore["Set Cache-Control: no-store"]
NoStore --> Response["Return QR + numeric_code + expiry"]
```

**Diagram sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)

**Section sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)

### Attendance Check-in Process
A student scan performs a strict sequence of validations:

1. Verify the short-lived verification token matches the authenticated student.
2. Resolve the session and validate the nonce or numeric code against the current rotating value.
3. Enforce device binding: the submitted `device_id` must match the student’s registered device.
4. Check on-chain lock state to prevent duplicates.
5. Anchor attendance on-chain and mirror the check-in locally.
6. Emit a real-time event to the instructor’s live panel.

```mermaid
flowchart TD
Scan(["POST /attendance/scan"]) --> TokenVerify["Verify verification_token"]
TokenVerify --> ResolveSession["Resolve session by ID or code"]
ResolveSession --> SessionState{"Session active and not ended?"}
SessionState --> |No| RejectSession["Reject: session_ended / inactive"]
SessionState --> |Yes| CodeNonce["Validate nonce or numeric_code"]
CodeNonce --> DeviceBind["Validate device_id == student.device_id"]
DeviceBind --> OnChainPrecheck["Check isLocked(student, session)"]
OnChainPrecheck --> LockTx["Submit lockAttendance()"]
LockTx --> Mirror["record_check_in(...)"]
Mirror --> Emit["Emit student_checked_in event"]
Emit --> Success["Return locked status + tx metadata"]
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [attendance_code.py:128-155](file://backend/app/services/attendance_code.py#L128-L155)
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

**Section sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)

### Security Features

#### Rotating Nonces and Replay Prevention
- Nonces combine a hex timestamp prefix with a URL-safe random suffix.
- Each nonce has a TTL; expired nonces cause rejection.
- The QR payload includes both session ID and nonce; the numeric code is deterministically derived from the same nonce.
- Wrong code attempts are rate-limited per session and globally for code-only scans.

```mermaid
flowchart TD
Generate["generate_nonce(timestamp + random)"] --> Store["Store current_nonce + nonce_expires_at"]
Store --> Rotate["rotate_nonce(ttl)"]
Rotate --> Validate["code_matches(session.nonce)"]
Validate --> RateLimit["too_many_attempts()"]
RateLimit --> Accept["Accept valid scan"]
RateLimit --> Reject["Reject after threshold"]
```

**Diagram sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

**Section sources**
- [session.py:22-69](file://backend/app/models/session.py#L22-L69)
- [attendance_code.py:103-231](file://backend/app/services/attendance_code.py#L103-L231)

#### Device Binding and Identity Verification
- Students enroll a device and receive a device-bound secret stored securely on the device.
- The server issues a single-use challenge; the device responds with an HMAC over the challenge and device ID.
- Successful verification yields a short-lived JWT used only for attendance scanning.
- During scan, the submitted `device_id` must match the student’s registered device.

```mermaid
sequenceDiagram
participant App as "Student App"
participant DeviceSvc as "Device Credential Service"
participant Auth as "Identity Verification"
participant Scan as "Attendance Scan"
App->>DeviceSvc : enroll(device) -> secret
App->>DeviceSvc : issue_challenge(student_id)
DeviceSvc-->>App : challenge + ttl
App->>DeviceSvc : verify-identity-device(HMAC(secret, challenge : device_id))
DeviceSvc-->>Auth : challenge consumed
Auth-->>App : verification_token (short TTL)
App->>Scan : verification_token + device_id + nonce/code
Scan->>Scan : device_id == student.device_id
Scan-->>App : locked or error
```

**Diagram sources**
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:313-335](file://backend/app/api/attendance.py#L313-L335)

**Section sources**
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:313-335](file://backend/app/api/attendance.py#L313-L335)

#### Blockchain Anchoring
- Before writing locally, the backend checks `isLocked(student, session)` on-chain.
- If unlocked, the backend signs and submits `lockAttendance(student, session)`.
- The contract enforces exactly one lock per student+session pair.
- The backend returns transaction hash, block number, and timestamp; the local mirror stores the hash.

```mermaid
sequenceDiagram
participant Backend as "Backend"
participant Contract as "AttendanceLedger.sol"
Backend->>Contract : isLocked(studentId, sessionId)
Contract-->>Backend : false
Backend->>Contract : lockAttendance(studentId, sessionId)
Contract-->>Backend : emit AttendanceLocked
Backend-->>Backend : store onchain_tx_hash in AttendanceCheckIn
```

**Diagram sources**
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [session.py:109-111](file://backend/app/models/session.py#L109-L111)

**Section sources**
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [session.py:109-111](file://backend/app/models/session.py#L109-L111)

### Relationships Between Sessions, Courses, Instructors, and Attendance Records
- A session is tied to a `ScheduledClass` via `class_id`. The timetable model defines courses, sections, offerings, slots, and instructors (`faculty_id`).
- The conductor of a session is determined by the professor of the referenced scheduled class, or by workload session metadata when using workload-scoped sessions.
- Each `AttendanceCheckIn` links a student to a session and records the on-chain transaction hash and method.

```mermaid
erDiagram
ATTENDANCE_SESSIONS {
int id PK
string class_id
datetime start_time
string current_nonce
datetime nonce_expires_at
boolean is_active
datetime ended_at
}
ATTENDANCE_CHECK_INS {
int id PK
int session_id FK
int student_id
datetime checked_in_at
string onchain_tx_hash
string method
boolean device_verified
}
TIMETABLE_SLOTS {
int id PK
int offering_id FK
int course_id FK
int faculty_id FK
int room_id FK
int day_of_week
int period_id FK
}
COURSES {
int id PK
string code
string title
string department
boolean is_lab
}
STUDENTS {
int id PK
string name
string device_id
string device_secret
json face_embedding
json periocular_embedding
}
ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_CHECK_INS : "has many"
TIMETABLE_SLOTS }o--|| COURSES : "belongs to"
TIMETABLE_SLOTS }o--|| STUDENTS : "instructor (faculty_id)"
```

**Diagram sources**
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [timetable.py:215-247](file://backend/app/models/timetable.py#L215-L247)
- [timetable.py:117-140](file://backend/app/models/timetable.py#L117-L140)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)

**Section sources**
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [timetable.py:117-140](file://backend/app/models/timetable.py#L117-L140)
- [timetable.py:215-247](file://backend/app/models/timetable.py#L215-L247)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [live_attendance.py:36-56](file://backend/app/services/live_attendance.py#L36-L56)

### Real-Time Attendance Tracking
- After a successful on-chain lock, the backend mirrors the check-in locally and emits a `student_checked_in` event.
- The live panel displays attendees oldest-first, with running counts.
- Reconnects reload the attendee list via `/session/<id>/attendees`.

```mermaid
sequenceDiagram
participant Scan as "Attendance Scan"
participant Live as "Live Attendance Service"
participant Socket as "Socket Emitter"
participant Panel as "Instructor Live Panel"
Scan->>Live : record_check_in(session_id, student_id, tx_hash, method, device_verified)
Live-->>Scan : AttendanceCheckIn row
Scan->>Socket : emit_checked_in(session_id, payload)
Socket-->>Panel : student_checked_in event
Panel-->>Panel : update roster + count
```

**Diagram sources**
- [attendance.py:352-369](file://backend/app/api/attendance.py#L352-L369)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [live_attendance.py:111-124](file://backend/app/services/live_attendance.py#L111-L124)

**Section sources**
- [attendance.py:352-369](file://backend/app/api/attendance.py#L352-L369)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [live_attendance.py:111-124](file://backend/app/services/live_attendance.py#L111-L124)

## Dependency Analysis
Key dependencies and coupling:

- `AttendanceSession` depends on utility functions for timestamps and nonce generation.
- `AttendanceCheckIn` depends on `AttendanceSession` via foreign key and cascade delete.
- `attendance_code` depends on app configuration (`SECRET_KEY`) and optionally Redis for rate limiting.
- `device_credential` depends on Redis for single-use challenges and falls back to process memory.
- `blockchain` depends on Web3, deployed contract artifact, and backend signer configuration.
- `live_attendance` depends on multiple models and provides shared logic for attendance recording and roster queries.

```mermaid
graph LR
SessionsAPI["sessions.py"] --> Models["models/session.py"]
AttendanceAPI["attendance.py"] --> CodeSvc["services/attendance_code.py"]
AttendanceAPI --> ChainSvc["services/blockchain.py"]
AttendanceAPI --> LiveSvc["services/live_attendance.py"]
LiveSvc --> Models
CodeSvc --> Models
ChainSvc --> Contract["AttendanceLedger.sol"]
```

**Diagram sources**
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

**Section sources**
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

## Performance Considerations
- **Nonce rotation**: Background job rotates nonces at a configured interval; lazy rotation on QR endpoint avoids extra writes unless needed.
- **Rate limiting**: Wrong code attempts use Redis where available; otherwise fall back to in-memory counters per process.
- **Blockchain calls**: Pre-check `isLocked` reduces unnecessary transactions; gas estimation and receipt waiting are bounded by timeouts.
- **Local mirror**: Attending rosters read from the database rather than replaying chain events, improving responsiveness.
- **Cache control**: QR responses disable caching to ensure freshness.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their diagnostics:

| Symptom | Likely Cause | Resolution |
|---|---|---|
| QR does not update | Scheduler not running or nonce TTL too long | Ensure rotation config is set; verify background job runs |
| Student sees “code_mismatch” | Scanned code expired or rotated | Prompt student to rescan QR |
| “Too many attempts” | Repeated wrong codes | Wait for TTL window or switch to QR scanning |
| “Device mismatch” | Submitted `device_id` differs from enrolled device | Re-register device or ensure correct device is used |
| “Attendance already locked” | Duplicate submission or race condition | No action needed; record exists on-chain |
| “Blockchain unavailable” | Node unreachable or contract not configured | Start local node, deploy contract, configure addresses |

**Section sources**
- [attendance.py:250-350](file://backend/app/api/attendance.py#L250-L350)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [blockchain.py:35-68](file://backend/app/services/blockchain.py#L35-L68)

## Conclusion
The session model provides a secure, auditable, and real-time attendance system. Rotating nonces and device-bound identity verification protect against replay and spoofing. On-chain anchoring guarantees immutability and prevents duplicate check-ins. Local mirrors and socket events deliver responsive live rosters while preserving strong security guarantees. Proper configuration of rotation intervals, Redis availability, and blockchain connectivity is essential for reliable operation.

[No sources needed since this section summarizes without analyzing specific files]