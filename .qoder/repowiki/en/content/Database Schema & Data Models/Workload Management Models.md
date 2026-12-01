# Workload Management Models

<cite>
**Referenced Files in This Document**
- [workload.py](file://backend/app/models/workload.py)
- [session.py](file://backend/app/models/session.py)
- [timetable.py](file://backend/app/models/timetable.py)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [workload service](file://backend/app/services/workload.py)
- [substitute token service](file://backend/app/services/substitute_token.py)
- [faculty API](file://backend/app/api/faculty.py)
- [attendance session API](file://backend/app/api/sessions.py)
- [blockchain client](file://backend/app/services/blockchain.py)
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
This document explains the data model and business logic behind the faculty workload management system. It focuses on four core models:

- `ScheduledClass`: a planned teaching slot.
- `WorkloadSession`: the live class meeting, including who is conducting it.
- `SessionLog`: the final, immutable outcome anchored on-chain.
- `SubstituteToken`: a short-lived authorization allowing another faculty member to conduct a scheduled class.

It also documents how these models relate to attendance sessions, student check-ins, substitute credit rules, and the on-chain `WorkloadLedger` contract. The goal is to make clear how a scheduled class becomes a verified workload record, when substitutes are credited versus recorded as conductors, and how blockchain anchoring guarantees immutability.

## Project Structure
The workload module spans database models, backend services, REST endpoints, and an Ethereum smart contract:

- **Models**: define `ScheduledClass`, `WorkloadSession`, `SessionLog`, `SubstituteToken`, plus related attendance and timetable entities.
- **Services**: implement on-chain anchoring, substitute JWT minting/verification, and workload outcome resolution.
- **APIs**: expose faculty workflows for starting sessions, scanning QR codes, declaring zero attendance, issuing/redeeming substitute tokens, and listing logs.
- **Contract**: provides the immutable on-chain anchor for each scheduled class.

```mermaid
graph TB
subgraph "Backend Models"
SC["ScheduledClass"]
WS["WorkloadSession"]
SL["SessionLog"]
ST["SubstituteToken"]
AS["AttendanceSession"]
ACI["AttendanceCheckIn"]
TS["TimetableSlot"]
end
subgraph "Backend Services"
WLS["Workload Service"]
STS["Substitute Token Service"]
BC["Blockchain Client"]
end
subgraph "APIs"
FAC["Faculty API"]
SES["Attendance Session API"]
end
subgraph "On-Chain"
WL["WorkloadLedger.sol"]
end
SC --> WS
SC --> SL
WS --> AS
AS --> ACI
SC --> TS
FAC --> WLS
FAC --> STS
SES --> WLS
WLS --> WL
STS --> ST
```

**Diagram sources**
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [timetable.py:215-248](file://backend/app/models/timetable.py#L215-L248)
- [workload service:107-356](file://backend/app/services/workload.py#L107-L356)
- [substitute token service:38-83](file://backend/app/services/substitute_token.py#L38-L83)
- [faculty API:138-571](file://backend/app/api/faculty.py#L138-L571)
- [attendance session API:60-204](file://backend/app/api/sessions.py#L60-L204)
- [WorkloadLedger.sol:26-143](file://contracts/contracts/WorkloadLedger.sol#L26-L143)

**Section sources**
- [workload.py:1-26](file://backend/app/models/workload.py#L1-L26)
- [workload service:1-14](file://backend/app/services/workload.py#L1-L14)
- [faculty API:1-35](file://backend/app/api/faculty.py#L1-L35)

## Core Components
This section summarizes the primary data structures and their responsibilities.

### ScheduledClass
A scheduled teaching slot links a professor, room, course code, timing, and optional timetable metadata. It is the canonical source of truth for which professor should be credited with workload.

Key attributes and relationships:
- Primary key `id`.
- `professor_id` references the credited professor.
- `room`, `start_time`, `end_time`.
- Optional `slot_id` referencing `TimetableSlot`.
- Optional `term_id`, `session_group_id`.
- `course_code` exposed as `course_id` synonym for compatibility.

Business meaning:
- Represents one planned class occurrence.
- Determines workload credit through its `professor_id`.
- Can be linked to timetable grid cells for scheduling constraints.

**Section sources**
- [workload.py:40-93](file://backend/app/models/workload.py#L40-L93)
- [timetable.py:215-248](file://backend/app/models/timetable.py#L215-L248)

### WorkloadSession
Represents the live meeting of a scheduled class and tracks who is currently conducting it.

Key attributes and relationships:
- `class_id` references `ScheduledClass`.
- `attendance_session_id` references `AttendanceSession`, linking to the rotating QR nonce.
- `conductor_id` records who started or redeemed the session.
- `started_at`, `is_active`.

Business meaning:
- Only one active `WorkloadSession` per class at a time.
- Starting a new session deactivates previous ones.
- Conductor identity matters for session control and audit, but workload credit remains tied to `ScheduledClass.professor_id`.

**Section sources**
- [workload.py:95-135](file://backend/app/models/workload.py#L95-L135)
- [faculty API:89-125](file://backend/app/api/faculty.py#L89-L125)

### SessionLog
The final, on-chain-anchored outcome of a scheduled class.

Key attributes and relationships:
- `class_id` references `ScheduledClass`.
- `status`: one of `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, `UNCONDUCTED`.
- `professor_id`: the credited professor (primary professor by default).
- `conducted_by`: the actual conductor (may be a substitute).
- `timestamp`, `onchain_tx_hash`.

Business meaning:
- Mirrors the immutable on-chain entry.
- Distinguishes between who is credited (`professor_id`) and who conducted (`conducted_by`).
- Enables derived fields such as `substituted` in serialization.

**Section sources**
- [workload.py:137-184](file://backend/app/models/workload.py#L137-L184)

### SubstituteToken
A short-lived signed authorization allowing a named substitute to cover one specific class.

Key attributes and relationships:
- `issued_by`: the scheduled professor.
- `redeemed_by`: null until redemption.
- `class_id`: the covered scheduled class.
- `token`: unique JWT string.
- `expires_at`, `redeemed_at`.

Business meaning:
- Tokens are minted by the scheduled professor for a specific substitute and class.
- Redeemable once within a configured TTL.
- Redemption starts a live session with the substitute as conductor while preserving primary professor credit.

**Section sources**
- [workload.py:186-219](file://backend/app/models/workload.py#L186-L219)
- [substitute token service:38-83](file://backend/app/services/substitute_token.py#L38-L83)
- [faculty API:400-571](file://backend/app/api/faculty.py#L400-L571)

### Related Attendance Models
Although not part of the workload models themselves, attendance models are essential to understanding verification and credit calculation.

- `AttendanceSession`: live attendance session with rotating nonce.
- `AttendanceCheckIn`: one student’s successful, on-chain-locked check-in.

Relationships:
- `WorkloadSession.attendance_session_id` points to an `AttendanceSession`.
- `AttendanceCheckIn.session_id` points to an `AttendanceSession`.
- Workload outcome derivation uses check-ins across all relevant sessions.

**Section sources**
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)

## Architecture Overview
The workload system connects scheduled classes, live sessions, attendance evidence, substitute authorization, and an immutable on-chain ledger.

```mermaid
sequenceDiagram
participant Professor as "Professor"
participant FacultyAPI as "Faculty API"
participant DB as "Database"
participant WorkloadService as "Workload Service"
participant Contract as "WorkloadLedger Contract"
Professor->>FacultyAPI : "Start session for class"
FacultyAPI->>DB : "Create AttendanceSession + WorkloadSession"
FacultyAPI-->>Professor : "Return session + QR poll URL"
Student->>FacultyAPI : "Scan QR (session_id + nonce)"
FacultyAPI->>DB : "Validate session + nonce"
FacultyAPI->>WorkloadService : "Anchor CONDUCTED if needed"
WorkloadService->>Contract : "logWorkload(classId, professorId, status)"
Contract-->>WorkloadService : "Transaction receipt"
WorkloadService->>DB : "Persist SessionLog"
FacultyAPI-->>Student : "Conducted result"
```

**Diagram sources**
- [faculty API:138-314](file://backend/app/api/faculty.py#L138-L314)
- [workload service:107-222](file://backend/app/services/workload.py#L107-L222)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

## Detailed Component Analysis

### Data Model Relationships
The following diagram shows the core workload entities and their relationships to attendance and timetable models.

```mermaid
erDiagram
SCHEDULED_CLASS {
int id PK
int professor_id
string room
datetime start_time
datetime end_time
int slot_id FK
int term_id FK
string session_group_id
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
ATTENDANCE_CHECK_IN {
int id PK
int session_id FK
int student_id
datetime checked_in_at
string onchain_tx_hash
string method
boolean device_verified
}
TIMETABLE_SLOT {
int id PK
int offering_id FK
int course_id FK
int faculty_id FK
int room_id FK
int day_of_week
int period_id FK
string session_group_id
}
SCHEDULED_CLASS ||--o{ WORKLOAD_SESSION : "has live sessions"
SCHEDULED_CLASS ||--o{ SESSION_LOG : "final outcomes"
SCHEDULED_CLASS ||--o{ SUBSTITUTE_TOKEN : "covered by tokens"
WORKLOAD_SESSION ||--|| ATTENDANCE_SESSION : "links to rotating QR"
ATTENDANCE_SESSION ||--o{ ATTENDANCE_CHECK_IN : "student check-ins"
SCHEDULED_CLASS ||--o| TIMETABLE_SLOT : "optional schedule cell"
```

**Diagram sources**
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [timetable.py:215-248](file://backend/app/models/timetable.py#L215-L248)

### Session Verification Workflow
The session verification workflow ensures that only valid, live QR scans can trigger workload anchoring.

```mermaid
flowchart TD
Start(["Student scan request"]) --> ValidateFields["Validate session_id and nonce"]
ValidateFields --> FindSession["Find AttendanceSession"]
FindSession --> SessionExists{"Session exists?"}
SessionExists --> |No| ErrorNotFound["Return session_not_found"]
SessionExists --> |Yes| CheckActive["Check is_active"]
CheckActive --> Active{"Session active?"}
Active --> |No| ErrorInactive["Return session_inactive"]
Active --> |Yes| CompareNonce["Compare scanned nonce with current_nonce"]
CompareNonce --> NonceMatch{"Nonce matches?"}
NonceMatch --> |No| ErrorMismatch["Return nonce_mismatch"]
NonceMatch --> |Yes| CheckExpiry["Check nonce expiry"]
CheckExpiry --> Expired{"Nonce expired?"}
Expired --> |Yes| ErrorExpired["Return nonce_expired"]
Expired --> |Yes| End(["End"])
Expired --> |No| VerifyWorkload["Verify this is a workload session"]
VerifyWorkload --> IsWorkload{"Linked to WorkloadSession?"}
IsWorkload --> |No| ErrorNotWorkload["Return not_a_workload_session"]
IsWorkload --> |Yes| ResolveClass["Resolve ScheduledClass"]
ResolveClass --> ClassFound{"Class found?"}
ClassFound --> |No| ErrorClassNotFound["Return class_not_found"]
ClassFound --> |Yes| CheckExistingLog["Check existing SessionLog"]
CheckExistingLog --> AlreadyLogged{"Already logged?"}
AlreadyLogged --> |Yes| ReturnAlready["Return already_logged"]
AlreadyLogged --> |No| AnchorConducted["Anchor CONDUCTED on-chain"]
AnchorConducted --> PersistLog["Persist SessionLog"]
PersistLog --> Success(["Return conducted result"])
```

**Diagram sources**
- [faculty API:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload service:199-222](file://backend/app/services/workload.py#L199-L222)

### Substitute Teacher Credit System
The substitute system separates two concepts:

- **Credited professor**: always the primary professor from `ScheduledClass.professor_id`.
- **Conducted by**: the person who actually ran the session, either the primary professor or a substitute who redeemed a token.

```mermaid
flowchart TD
Issue(["Professor issues substitute token"]) --> MintJWT["Mint HS256 JWT with purpose 'faculty_substitute'"]
MintJWT --> StoreToken["Store SubstituteToken row"]
StoreToken --> Redeem(["Substitute redeems token"])
Redeem --> VerifyClaims["Verify JWT claims and identity"]
VerifyClaims --> OneShot["Mark token redeemed (one-shot)"]
OneShot --> StartSession["Start live session with substitute as conductor"]
StartSession --> ConductedScan(["Student scans substitute's session"])
ConductedScan --> OnChainCredit["Anchor CONDUCTED with primary professor as professorId"]
OnChainCredit --> RecordConductor["Record substitute as conductedBy"]
```

**Diagram sources**
- [substitute token service:38-83](file://backend/app/services/substitute_token.py#L38-L83)
- [faculty API:400-571](file://backend/app/api/faculty.py#L400-L571)
- [workload service:199-222](file://backend/app/services/workload.py#L199-L222)

### On-Chain Workload Anchoring Mechanisms
The on-chain mechanism guarantees one immutable workload entry per scheduled class.

Key behaviors:
- Only the backend signer with `BACKEND_ROLE` can call `logWorkload`.
- Each `classId` can be logged exactly once; duplicate attempts revert with `WorkloadAlreadyLogged`.
- The backend first writes on-chain, then persists a local `SessionLog` row with `onchain_tx_hash`.
- Status values map directly to the contract enum: `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, `UNCONDUCTED`.

```mermaid
sequenceDiagram
participant Backend as "Backend"
participant Contract as "WorkloadLedger"
participant DB as "Database"
Backend->>Contract : "logWorkload(classId, professorId, status)"
Contract->>Contract : "Check _logged[classId]"
Contract-->>Backend : "Revert if already logged"
Contract-->>Backend : "Emit WorkloadLogged event"
Backend->>DB : "Persist SessionLog with onchain_tx_hash"
```

**Diagram sources**
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)
- [workload service:107-171](file://backend/app/services/workload.py#L107-L171)
- [workload service:199-222](file://backend/app/services/workload.py#L199-L222)

### Relationship Between Scheduled Classes and Actual Session Logs
The relationship is indirect but deterministic:

1. A `ScheduledClass` may have zero or more `WorkloadSession` rows over time.
2. Each `WorkloadSession` links to an `AttendanceSession`.
3. An `AttendanceSession` may accumulate multiple `AttendanceCheckIn` rows.
4. If any relevant session has at least one check-in, the class outcome becomes `CONDUCTED`.
5. If a session was started but no check-ins exist, the outcome can become `CONDUCTED_ZERO_STUDENTS`.
6. If no session activity occurs before the deadline, the background process marks it `UNCONDUCTED`.

```mermaid
flowchart TD
SC["ScheduledClass"] --> WS["WorkloadSession"]
WS --> AS["AttendanceSession"]
AS --> ACI["AttendanceCheckIn"]
SC --> SL["SessionLog"]
ACI --> HasCheckIns{"Any check-ins?"}
HasCheckIns --> |Yes| Conducted["CONDUCTED"]
HasCheckIns --> |No| Started{"Session started?"}
Started --> |No| Unconducted["UNCONDUCTED"]
Started --> |Yes| ZeroStudents["CONDUCTED_ZERO_STUDENTS"]
```

**Diagram sources**
- [workload service:225-356](file://backend/app/services/workload.py#L225-L356)

### Entity Relationship Diagram Showing Flow from Scheduled Classes to Verified Workloads
This diagram combines the full flow from planning to verification.

```mermaid
graph TB
Timetable["TimetableSlot"] --> Scheduled["ScheduledClass"]
Scheduled --> LiveSession["WorkloadSession"]
LiveSession --> QRSession["AttendanceSession"]
QRSession --> CheckIns["AttendanceCheckIn"]
Scheduled --> Outcome["SessionLog"]
Outcome --> Chain["WorkloadLedger on-chain entry"]
subgraph "Planning"
Timetable
Scheduled
end
subgraph "Live Execution"
LiveSession
QRSession
CheckIns
end
subgraph "Verification"
Outcome
Chain
end
```

**Diagram sources**
- [timetable.py:215-248](file://backend/app/models/timetable.py#L215-L248)
- [workload.py:40-184](file://backend/app/models/workload.py#L40-L184)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [WorkloadLedger.sol:45-68](file://contracts/contracts/WorkloadLedger.sol#L45-L68)

## Dependency Analysis
The workload system has clear layering:

- **API layer**: validates requests, enforces roles, and coordinates flows.
- **Service layer**: implements business rules, blockchain interaction, and JWT handling.
- **Model layer**: stores persistent state and exposes JSON-friendly views.
- **Contract layer**: provides immutable anchors and access control.

```mermaid
graph LR
FacultyAPI["Faculty API"] --> WorkloadService["Workload Service"]
FacultyAPI --> SubstituteService["Substitute Token Service"]
SessionsAPI["Attendance Session API"] --> WorkloadService
WorkloadService --> BlockchainClient["Blockchain Client"]
WorkloadService --> Models["Workload & Attendance Models"]
SubstituteService --> Models
Models --> Database["Relational Database"]
BlockchainClient --> Contract["WorkloadLedger Contract"]
```

**Diagram sources**
- [faculty API:138-571](file://backend/app/api/faculty.py#L138-L571)
- [attendance session API:155-204](file://backend/app/api/sessions.py#L155-L204)
- [workload service:107-356](file://backend/app/services/workload.py#L107-L356)
- [substitute token service:38-83](file://backend/app/services/substitute_token.py#L38-L83)
- [blockchain client:85-139](file://backend/app/services/blockchain.py#L85-L139)

**Section sources**
- [workload service:1-14](file://backend/app/services/workload.py#L1-L14)
- [faculty API:1-35](file://backend/app/api/faculty.py#L1-L35)

## Performance Considerations
- **One active session per class**: both `AttendanceSession` and `WorkloadSession` enforce single-active semantics, reducing concurrency complexity.
- **Rotating nonces**: short TTL nonces prevent replay attacks without requiring heavy cryptographic checks at scan time.
- **Idempotent anchoring**: the contract rejects duplicate workload entries, so retries are safe.
- **Local mirror rows**: `SessionLog` and `AttendanceCheckIn` provide fast local reads without repeated chain queries.
- **Grace windows**: session start grace periods allow flexible scheduling while keeping outcome derivation deterministic.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

| Symptom | Likely Cause | Resolution |
|---|---|---|
| Scan returns `nonce_mismatch` | Scanned QR is stale | Rescan the projector QR |
| Scan returns `nonce_expired` | Rotation lagged beyond TTL | Refresh QR and rescan |
| Scan returns `not_a_workload_session` | QR belongs to regular attendance, not workload | Use faculty workload session start |
| Zero attendance returns `session_not_started` | No live session for the class | Start session first |
| Redeem returns `substitute_mismatch` | JWT `sub` claim does not match caller | Ensure correct substitute redeems |
| Redeem returns `token_already_redeemed` | Token used once | Issue a new token |
| Workload anchor fails with `workload_already_logged` | Class already anchored on-chain | Treat as idempotent success |
| Blockchain unavailable | RPC unreachable or contract not deployed | Start node and deploy contracts |

**Section sources**
- [faculty API:201-397](file://backend/app/api/faculty.py#L201-L397)
- [workload service:107-196](file://backend/app/services/workload.py#L107-L196)
- [blockchain client:21-82](file://backend/app/services/blockchain.py#L21-L82)

## Conclusion
The faculty workload management system cleanly separates planning, execution, verification, and immutability:

- `ScheduledClass` defines who should be credited.
- `WorkloadSession` tracks who is conducting the live class.
- `AttendanceSession` and `AttendanceCheckIn` provide verifiable attendance evidence.
- `SessionLog` mirrors the immutable on-chain outcome.
- `SubstituteToken` enables authorized coverage while preserving primary professor credit.
- `WorkloadLedger.sol` guarantees one immutable workload entry per class.

Together, these components ensure that workload tracking is auditable, tamper-resistant, and aligned with real classroom activity.

[No sources needed since this section summarizes without analyzing specific files]