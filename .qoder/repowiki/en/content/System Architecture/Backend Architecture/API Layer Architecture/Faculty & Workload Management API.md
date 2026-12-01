# Faculty & Workload Management API

<cite>
**Referenced Files in This Document**
- [faculty.py](file://backend/app/api/faculty.py)
- [workload.py](file://backend/app/models/workload.py)
- [workload_service.py](file://backend/app/services/workload.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [timetable.py](file://backend/app/services/timetable.py)
- [session_model.py](file://backend/app/models/session.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [WorkloadLedger.json](file://contracts/deployed/WorkloadLedger.json)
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
This document provides comprehensive API documentation for the faculty profile and workload management subsystem. It covers:
- Faculty role permissions and profile data model.
- Faculty workload scheduling endpoints.
- Live session conduct verification through rotating QR sessions.
- Substitute teacher credit management via short-lived JWT tokens.
- On-chain workload anchoring using the `WorkloadLedger` contract.
- Workload calculation algorithms, including attendance-driven outcomes, zero-attendance declarations, and late-start calculations.

The system separates three concerns:
- **API layer**: validates requests, enforces roles, and coordinates business logic.
- **Service layer**: computes workload outcomes, manages substitute tokens, and interacts with the blockchain.
- **Contract layer**: immutably anchors one final workload outcome per scheduled class.

## Project Structure
The relevant code is split across Flask API routes, SQLAlchemy models, domain services, and Solidity contracts:
- `backend/app/api/faculty.py` defines the REST endpoints.
- `backend/app/models/workload.py` defines scheduled classes, live workload sessions, session logs, and substitute tokens.
- `backend/app/models/session.py` defines attendance sessions and check-ins reused by faculty sessions.
- `backend/app/services/workload.py` implements on-chain anchoring and workload outcome derivation.
- `backend/app/services/substitute_token.py` issues and verifies substitute authorization JWTs.
- `backend/app/services/timetable.py` validates schedules and enforces start-time gates.
- `backend/app/models/auth.py` defines users, roles, and faculty profiles.
- `contracts/contracts/WorkloadLedger.sol` is the immutable on-chain ledger.
- `contracts/deployed/WorkloadLedger.json` contains the deployed address, ABI, and backend role mapping.

```mermaid
graph TB
Client["Client App"] --> API["Flask API<br/>faculty.py"]
API --> Models["SQLAlchemy Models<br/>workload.py, session.py, auth.py"]
API --> Services["Domain Services<br/>workload.py, substitute_token.py, timetable.py"]
Services --> Blockchain["Web3 / WorkloadLedger<br/>WorkloadLedger.sol"]
Models --> DB["Relational Database"]
```

**Diagram sources**
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [auth_models.py:1-193](file://backend/app/models/auth.py#L1-L193)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [timetable.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

**Section sources**
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [auth_models.py:1-193](file://backend/app/models/auth.py#L1-L193)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [timetable.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

## Core Components

### Faculty Role Permissions
- Roles are defined as an enum with values `ADMIN`, `HOD`, `FACULTY`, and `STUDENT`.
- The `User` model stores the role, email, full name, department, active status, and optional IPFS profile metadata.
- `FacultyProfile` links a faculty user to their institutional employee ID and optional IPFS profile CID.
- Faculty-only endpoints use the `FACULTY` role guard; student scans use the `STUDENT` role guard; admin/HOD log queries use `HOD` or `ADMIN`.

Key permission rules:
- Only the authenticated professor can start a session for their own scheduled class.
- Only the named substitute can redeem a substitute token.
- Only the current session conductor can declare zero attendance.
- Admin/HOD can read all session logs.

**Section sources**
- [auth_models.py:28-40](file://backend/app/models/auth.py#L28-L40)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth_models.py:132-157](file://backend/app/models/auth.py#L132-L157)
- [faculty.py:138-139](file://backend/app/api/faculty.py#L138-L139)
- [faculty.py:201-202](file://backend/app/api/faculty.py#L201-L202)
- [faculty.py:635-636](file://backend/app/api/faculty.py#L635-L636)

### Faculty Profile Data Model
The faculty profile is a lean extension of the core user account:
- `user_id`: one-to-one link to `User`.
- `employee_id`: unique institutional identifier.
- `profile_cid`: optional IPFS CID of pinned non-sensitive profile metadata.

The profile is returned alongside colleague listings and is used to resolve scheduled professors from uploaded timetable rows.

**Section sources**
- [auth_models.py:132-157](file://backend/app/models/auth.py#L132-L157)
- [timetable.py:99-110](file://backend/app/services/timetable.py#L99-L110)
- [faculty.py:586-601](file://backend/app/api/faculty.py#L586-L601)

### Workload Scheduling Data Model
Scheduled classes represent dated occurrences tied to a professor, room, course code, and time window:
- `professor_id`: credited professor.
- `room`, `course_code`, `day_of_week`, `start_time`, `end_time`.
- Optional references to timetable slots, terms, and session groups.

Live workload sessions track who is currently conducting the class and which attendance session carries its rotating QR:
- `class_id`: linked scheduled class.
- `attendance_session_id`: reused Module 1 attendance session.
- `conductor_id`: actual conductor (professor or substitute).
- `started_at`, `is_active`.

Final outcomes are recorded in `SessionLog`:
- `status`: `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, or `UNCONDUCTED`.
- `professor_id`: credited professor.
- `conducted_by`: actual conductor.
- `onchain_tx_hash`: pointer to the immutable on-chain entry.

Substitute tokens are stored as signed authorizations:
- `issued_by`: issuing professor.
- `redeemed_by`: redeemer (null until redeemed).
- `class_id`: covered class.
- `token`: HS256 JWT string.
- `expires_at`, `redeemed_at`.

```mermaid
erDiagram
USER {
int id PK
enum role
string email UK
string full_name
string department
boolean is_active
}
FACULTY_PROFILE {
int id PK
int user_id FK
string employee_id UK
string profile_cid
}
SCHEDULED_CLASS {
int id PK
int professor_id FK
string room
datetime start_time
datetime end_time
int day_of_week
string course_code
}
WORKLOAD_SESSION {
int id PK
int class_id FK
int attendance_session_id FK
int conductor_id
datetime started_at
boolean is_active
}
SESSION_LOG {
int id PK
int class_id FK
string status
int professor_id
int conducted_by
datetime timestamp
string onchain_tx_hash
}
SUBSTITUTE_TOKEN {
int id PK
int issued_by
int redeemed_by
int class_id FK
string token UK
datetime expires_at
datetime redeemed_at
}
ATTENDANCE_SESSION {
int id PK
string class_id
datetime start_time
string current_nonce
datetime nonce_expires_at
boolean is_active
datetime ended_at
}
USER ||--o{ FACULTY_PROFILE : "has"
USER ||--o{ SCHEDULED_CLASS : "scheduled"
SCHEDULED_CLASS ||--o{ WORKLOAD_SESSION : "has live session"
SCHEDULED_CLASS ||--o{ SESSION_LOG : "final outcome"
WORKLOAD_SESSION }o--|| ATTENDANCE_SESSION : "reuses QR session"
SUBSTITUTE_TOKEN }o--|| SCHEDULED_CLASS : "covers"
```

**Diagram sources**
- [auth_models.py:71-157](file://backend/app/models/auth.py#L71-L157)
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [session_model.py:33-81](file://backend/app/models/session.py#L33-L81)

**Section sources**
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [auth_models.py:71-157](file://backend/app/models/auth.py#L71-L157)

## Architecture Overview
The faculty workload system integrates three layers:

1. **REST API Layer** (`faculty.py`)
   - Validates request payloads.
   - Enforces role-based access control.
   - Coordinates session lifecycle and substitute token flows.
   - Delegates blockchain anchoring and workload computation to services.

2. **Service Layer**
   - `services/workload.py`: connects to the blockchain, signs transactions, derives workload outcomes, and persists `SessionLog`.
   - `services/substitute_token.py`: mints and verifies HS256 JWTs scoped to a specific substitute, class, and purpose.
   - `services/timetable.py`: validates schedule fields, resolves local times, and enforces the session start gate.

3. **Blockchain Layer** (`WorkloadLedger.sol`)
   - Stores exactly one immutable workload entry per class.
   - Uses OpenZeppelin AccessControl so only the backend signer may anchor entries.
   - Reverts duplicate submissions with `WorkloadAlreadyLogged`.

```mermaid
sequenceDiagram
participant Professor as "Professor Client"
participant API as "faculty.py"
participant Timetable as "timetable.py"
participant Service as "workload.py"
participant Contract as "WorkloadLedger.sol"
Professor->>API : POST /api/v1/faculty/session/start
API->>API : validate class_id, ownership
API->>Timetable : start_gate(scheduled_class)
Timetable-->>API : allowed or error
API->>API : create AttendanceSession + WorkloadSession
API-->>Professor : session, qr_poll_url
Note over Professor,API : Student scans rotating QR later
```

**Diagram sources**
- [faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [workload_service.py:199-222](file://backend/app/services/workload.py#L199-L222)
- [WorkloadLedger.sol:92-113](file://contracts/contracts/WorkloadLedger.sol#L92-L113)

**Section sources**
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [timetable.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

## Detailed Component Analysis

### Faculty Session Start
**Endpoint:** `POST /api/v1/faculty/session/start`  
**Role:** `FACULTY`  
**Purpose:** Start a live session for a scheduled class and expose a rotating QR.

Request body:
- `class_id`: positive integer identifying the scheduled class.

Validation flow:
1. Validate `class_id`.
2. Load `ScheduledClass`; reject if missing.
3. Verify caller owns the class.
4. Reject if a final workload entry already exists.
5. Apply the timetable start gate.
6. Create an `AttendanceSession` and a `WorkloadSession`.
7. Return session metadata and the QR polling URL.

```mermaid
flowchart TD
Start(["POST /faculty/session/start"]) --> Validate["Validate class_id"]
Validate --> LoadClass["Load ScheduledClass"]
LoadClass --> Exists{"Class exists?"}
Exists --> |No| ClassNotFound["Return class_not_found"]
Exists --> |Yes| Ownership{"Caller is professor?"}
Ownership --> |No| NotOwner["Return not_class_professor"]
Ownership --> |Yes| AlreadyLogged{"SessionLog exists?"}
AlreadyLogged --> |Yes| AlreadyLoggedErr["Return class_already_logged"]
AlreadyLogged --> |No| StartGate["Apply start_gate()"]
StartGate --> GateAllowed{"Start allowed?"}
GateAllowed --> |No| GateError["Return schedule error"]
GateAllowed --> |Yes| CreateSessions["Create AttendanceSession + WorkloadSession"]
CreateSessions --> Success["Return session + qr_poll_url"]
```

**Diagram sources**
- [faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)

Response fields include:
- `session`: attendance session metadata.
- `workload_session`: live workload session metadata.
- `scheduled_class`: class metadata.
- `qr_poll_url`: endpoint to poll the rotating QR.
- `rotation_seconds`: configured rotation interval.

**Section sources**
- [faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [session_model.py:33-81](file://backend/app/models/session.py#L33-L81)
- [workload.py:95-134](file://backend/app/models/workload.py#L95-L134)

### Student Scan and Session Conduct Verification
**Endpoint:** `POST /api/v1/faculty/session/scan`  
**Role:** `STUDENT`  
**Purpose:** Prove that a live faculty session was attended by at least one student and anchor `CONDUCTED` on-chain.

Request body:
- `session_id`: integer attendance session ID.
- `nonce`: scanned rotating nonce.

Validation order:
1. Load authenticated student.
2. Validate required fields.
3. Load `AttendanceSession`; verify it exists and is active.
4. Verify the scanned nonce matches the current nonce.
5. Verify the nonce has not expired.
6. Ensure the session belongs to a faculty workload session.
7. If no `SessionLog` exists, anchor `CONDUCTED` on-chain.
8. Return idempotent success if the class is already logged.

```mermaid
sequenceDiagram
participant Student as "Student Client"
participant API as "faculty.py"
participant DB as "Database"
participant Service as "workload.py"
participant Contract as "WorkloadLedger.sol"
Student->>API : POST /faculty/session/scan
API->>DB : load AttendanceSession
API->>API : verify nonce match + expiry
API->>DB : verify WorkloadSession linkage
API->>DB : check SessionLog
alt No existing log
API->>Service : anchor_session_log(CONDUCTED)
Service->>Contract : logWorkload(classId, professorId, CONDUCTED)
Contract-->>Service : transaction receipt
Service-->>API : chain result
API->>DB : persist SessionLog
API-->>Student : conducted + tx hash
else Already logged
API-->>Student : already_logged
end
```

**Diagram sources**
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload_service.py:107-171](file://backend/app/services/workload.py#L107-L171)
- [workload_service.py:199-222](file://backend/app/services/workload.py#L199-L222)
- [WorkloadLedger.sol:92-113](file://contracts/contracts/WorkloadLedger.sol#L92-L113)

Response fields include:
- `status`: `conducted` or `already_logged`.
- `student_id`.
- `session_log`.
- `transaction_hash`, `block_number`, `logged_at`, `signer`.

**Section sources**
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload_service.py:107-171](file://backend/app/services/workload.py#L107-L171)

### Zero-Attendance Declaration
**Endpoint:** `POST /api/v1/faculty/session/zero-attendance`  
**Role:** `FACULTY`  
**Purpose:** Allow the current session conductor to declare that the class was held with zero students, anchoring `CONDUCTED_ZERO_STUDENTS`.

Request body:
- `class_id`: positive integer.

Validation flow:
1. Validate `class_id`.
2. Load `ScheduledClass`.
3. Load active `WorkloadSession` for the class.
4. Verify caller is the session conductor.
5. Verify the underlying attendance session is still active.
6. Reject if a final workload entry already exists.
7. Anchor `CONDUCTED_ZERO_STUDENTS` on-chain.

```mermaid
flowchart TD
Start(["POST /faculty/session/zero-attendance"]) --> Validate["Validate class_id"]
Validate --> LoadClass["Load ScheduledClass"]
LoadClass --> Exists{"Class exists?"}
Exists --> |No| NotFound["Return class_not_found"]
Exists --> |Yes| LoadSession["Load active WorkloadSession"]
LoadSession --> Active{"Active session?"}
Active --> |No| NotStarted["Return session_not_started"]
Active --> |Yes| Conductor{"Caller is conductor?"}
Conductor --> |No| NotConductor["Return not_session_conductor"]
Conductor --> |Yes| AttendanceActive{"Attendance session active?"}
AttendanceActive --> |No| Inactive["Return session_inactive"]
Inactive --> End(["End"])
AttendanceActive --> |Yes| AlreadyLogged{"SessionLog exists?"}
AlreadyLogged --> |Yes| Logged["Return workload_already_logged"]
AlreadyLogged --> |No| Anchor["Anchor CONDUCTED_ZERO_STUDENTS"]
Anchor --> Success["Return conducted_zero_students"]
```

**Diagram sources**
- [faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)
- [workload_service.py:199-222](file://backend/app/services/workload.py#L199-L222)

**Section sources**
- [faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)
- [workload_service.py:199-222](file://backend/app/services/workload.py#L199-L222)

### Substitute Teacher Credit Management
#### Issue Substitute Token
**Endpoint:** `POST /api/v1/faculty/substitute/issue`  
**Role:** `FACULTY`  
**Purpose:** Mint a short-lived HS256 JWT authorizing another faculty member to cover one specific class.

Request body:
- `class_id`: positive integer.
- `substitute_id`: positive integer of another faculty user.

Validation flow:
1. Validate both IDs.
2. Load `ScheduledClass`.
3. Verify caller is the scheduled professor.
4. Reject self-issuance.
5. Verify the substitute exists and has role `FACULTY`.
6. Mint a JWT with claims: `sub`, `purpose`, `class_id`, `issued_by`, `iat`, `exp`.
7. Persist `SubstituteToken` with expiration.

#### Redeem Substitute Token
**Endpoint:** `POST /api/v1/faculty/substitute/redeem`  
**Role:** `FACULTY`  
**Purpose:** Redeem a valid substitute token and start the live session as the substitute.

Request body:
- `token`: HS256 JWT.

Validation flow:
1. Validate token presence.
2. Decode and verify JWT purpose and signature.
3. Verify token subject matches the authenticated substitute.
4. Load persisted token record.
5. Reject if token not found or already redeemed.
6. Load `ScheduledClass`.
7. Reject if a final workload entry already exists.
8. Apply the timetable start gate.
9. Mark token redeemed and start the live session with the substitute as conductor.

```mermaid
sequenceDiagram
participant Professor as "Primary Professor"
participant Sub as "Substitute Professor"
participant API as "faculty.py"
participant TokenSvc as "substitute_token.py"
participant DB as "Database"
Professor->>API : POST /faculty/substitute/issue
API->>API : validate ownership + substitute role
API->>TokenSvc : mint(substitute_id, class_id)
TokenSvc-->>API : jwt + expires_at
API->>DB : save SubstituteToken
API-->>Professor : substitute_token + expires_at
Sub->>API : POST /faculty/substitute/redeem
API->>TokenSvc : verify(token)
TokenSvc-->>API : claims
API->>DB : load SubstituteToken
API->>API : validate subject + redemption state
API->>API : start_gate()
API->>DB : mark redeemed + start session
API-->>Sub : redeemed + qr_poll_url
```

**Diagram sources**
- [faculty.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)

JWT claims:
- `sub`: substitute user ID.
- `purpose`: fixed value indicating substitute authorization.
- `class_id`: covered class.
- `issued_by`: issuing professor.
- `iat`: issue time.
- `exp`: expiration time.

Expiration is configurable via `SUBSTITUTE_TOKEN_MINUTES`.

**Section sources**
- [faculty.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [workload.py:186-219](file://backend/app/models/workload.py#L186-L219)

### Faculty Colleagues and Classes
**Endpoints:**
- `GET /api/v1/faculty/colleagues`
- `GET /api/v1/faculty/classes`

`colleagues`:
- Returns other `FACULTY` users in the same department as the caller.
- Excludes the caller.
- Returns empty list when the caller has no department.

`classes`:
- Returns the authenticated faculty's scheduled occurrences.
- Mirrors final outcomes from `SessionLog`.
- Does not call the blockchain directly.

**Section sources**
- [faculty.py:574-632](file://backend/app/api/faculty.py#L574-L632)

### Session Logs and Late Calculations
**Endpoint:** `GET /api/v1/faculty/logs`  
**Roles:** `HOD`, `ADMIN`  
**Purpose:** Read every `SessionLog` entry with conductor names, class details, and late metrics.

Late calculation algorithm:
1. For each `CONDUCTED` or `CONDUCTED_ZERO_STUDENTS` log, compute the earliest real session start among all sessions opened for the class.
2. Compare the actual start against the scheduled start in the configured timetable timezone.
3. Compute whole minutes after the scheduled start.
4. Mark `late` true if the delay exceeds `LATE_AFTER_MINUTES`.

```mermaid
flowchart TD
Start(["GET /faculty/logs"]) --> LoadLogs["Load SessionLog + conductor"]
LoadLogs --> FilterConducted["Filter CONDUCTED / CONDUCTED_ZERO_STUDENTS"]
FilterConducted --> FirstStarts["Compute first_session_starts()"]
FirstStarts --> Lateness["For each conducted log:<br/>compute lateness()"]
Lateness --> BuildEntries["Build log entries with late + lateMinutes"]
BuildEntries --> Response["Return logs + count"]
```

**Diagram sources**
- [faculty.py:635-672](file://backend/app/api/faculty.py#L635-L672)
- [timetable.py:181-229](file://backend/app/services/timetable.py#L181-L229)

**Section sources**
- [faculty.py:635-672](file://backend/app/api/faculty.py#L635-L672)
- [timetable.py:181-229](file://backend/app/services/timetable.py#L181-L229)

## Dependency Analysis

```mermaid
graph LR
API_Faculty["api/faculty.py"] --> Model_Workload["models/workload.py"]
API_Faculty --> Model_Session["models/session.py"]
API_Faculty --> Model_Auth["models/auth.py"]
API_Faculty --> Service_Workload["services/workload.py"]
API_Faculty --> Service_Substitute["services/substitute_token.py"]
API_Faculty --> Service_Timetable["services/timetable.py"]
Service_Workload --> Contract_Workload["contracts/WorkloadLedger.sol"]
Service_Workload --> Model_AttendanceCheckIn["models/session.py"]
```

**Diagram sources**
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [auth_models.py:1-193](file://backend/app/models/auth.py#L1-L193)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [timetable.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

**Section sources**
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)

## Performance Considerations
- **Rotating QR sessions reuse existing attendance machinery**, avoiding duplication of nonce rotation logic.
- **Blockchain calls are bounded**: connection checks, artifact loading, gas estimation, transaction signing, and receipt waiting have explicit timeouts and error handling.
- **Idempotency**:
  - A class can be anchored only once on-chain.
  - Duplicate scans return `already_logged` without re-anchoring.
  - Substitute tokens are single-use.
- **Database locking**: the timetable start gate uses row-level locking to serialize concurrent start attempts.
- **Timezone safety**: timetable validation rejects ambiguous or nonexistent local times rather than silently guessing offsets.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Error Shapes
All failures follow a consistent shape: `{error, check, message}`. The `check` field identifies the failing stage, such as:
- `request`: input validation failure.
- `class`: unknown scheduled class.
- `professor`: ownership or conductor mismatch.
- `session_nonce`: attendance session or nonce gate failure.
- `session`: live session state failure.
- `session_log`: final workload already logged.
- `substitute_token`: invalid, expired, wrong-purpose, or already-redeemed token.
- `substitute`: substitute identity or role mismatch.
- `workload_ledger`: blockchain unreachable or unconfigured.
- `schedule`: invalid schedule configuration or timing gate failure.
- `timetable`: occurrence removed or cancelled.

### Workload Anchoring Failures
- `blockchain_unavailable`: the Hardhat RPC node is unreachable or misconfigured.
- `workload_ledger_not_configured`: the deployed contract address or ABI is missing.
- `invalid_status`: unknown workload status passed to the contract.
- `workload_already_logged`: the class already has an on-chain entry.
- `blockchain_error`: transaction reverted or failed.

### Substitute Token Failures
- `substitute_token_invalid`: malformed or unsigned token.
- `substitute_token_expired`: token expired beyond `SUBSTITUTE_TOKEN_MINUTES`.
- `substitute_token_wrong_purpose`: token not issued for substitute authorization.
- `substitute_mismatch`: token subject does not match the redeemer.
- `token_not_found`: token was not issued by the API.
- `token_already_redeemed`: token was already used.

### Schedule and Timing Failures
- `too_early`: session started before the grace window before `start_time`.
- `too_late`: session attempted after `end_time`.
- `invalid_schedule`: weekday mismatch for dated occurrences.
- `occurrence_cancelled`: the scheduled occurrence was cancelled.

**Section sources**
- [faculty.py:66-77](file://backend/app/api/faculty.py#L66-L77)
- [faculty.py:151-198](file://backend/app/api/faculty.py#L151-L198)
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)
- [faculty.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [workload_service.py:54-171](file://backend/app/services/workload.py#L54-L171)
- [substitute_token.py:20-82](file://backend/app/services/substitute_token.py#L20-L82)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)

## Conclusion
The Faculty & Workload Management API provides a secure, auditable workflow for managing faculty sessions, verifying attendance, assigning substitute coverage, and anchoring immutable workload outcomes on-chain. Its design emphasizes:
- Clear role boundaries between faculty, students, HODs, and admins.
- Reuse of the existing attendance session infrastructure for rotating QR security.
- Deterministic workload outcome derivation based on attendance evidence and manual zero-attendance declarations.
- Immutable on-chain records enforced by `WorkloadLedger.sol`.
- Consistent error shapes and idempotent operations suitable for production-grade automation.

[No sources needed since this section summarizes without analyzing specific files]