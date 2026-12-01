# Workload Tracking Interface

<cite>
**Referenced Files in This Document**
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)
- [workload.py (models)](file://backend/app/models/workload.py)
- [workload.py (service)](file://backend/app/services/workload.py)
- [faculty.py](file://backend/app/api/faculty.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [WorkloadTab.jsx](file://frontend/src/components/instructor/WorkloadTab.jsx)
- [ScheduledClassCard.jsx](file://frontend/src/components/instructor/ScheduledClassCard.jsx)
- [RedeemSubstituteCard.jsx](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx)
- [ZeroAttendanceAction.jsx](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx)
- [workload.js](file://frontend/src/lib/workload.js)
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
The Workload Tracking Interface is the instructor-facing surface for Module 3 of EduLedger. It lets instructors:
- View their scheduled classes and live session status.
- Start a rotating QR attendance session for a class.
- Track whether a class was conducted, had zero students, or was unconducted.
- Issue short-lived substitute keys to cover one specific class.
- Redeem a colleague’s substitute key to conduct a covered class.
- See immutable workload outcomes anchored on the blockchain workload ledger.

At its core, the interface reuses the existing attendance engine for QR rotation and student check-ins, while adding faculty-specific session ownership, substitute authorization, and an on-chain workload anchor that records the final outcome per scheduled class.

## Project Structure
The workload feature spans three layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Frontend UI | Instructor dashboard, live session view, substitute issuance/redemption, error messages | `WorkloadTab.jsx`, `ScheduledClassCard.jsx`, `RedeemSubstituteCard.jsx`, `ZeroAttendanceAction.jsx`, `workload.js` |
| Backend API & Service | Faculty endpoints, substitute JWTs, workload anchoring, attendance-session bridging | `faculty.py`, `sessions.py`, `workload.py (service)`, `substitute_token.py` |
| Blockchain Contract | Immutable workload ledger with role-based anchoring | `WorkloadLedger.sol`, `WorkloadLedger.test.js` |

```mermaid
graph TB
UI["Instructor UI<br/>WorkloadTab.jsx"] --> API["Faculty API<br/>faculty.py"]
UI --> SessionAPI["Session API<br/>sessions.py"]
API --> Service["Workload Service<br/>services/workload.py"]
API --> SubService["Substitute Token Service<br/>substitute_token.py"]
Service --> DB["Local Database Models<br/>models/workload.py"]
Service --> Chain["Workload Ledger Contract<br/>WorkloadLedger.sol"]
SessionAPI --> DB
```

**Diagram sources**
- [WorkloadTab.jsx:1-230](file://frontend/src/components/instructor/WorkloadTab.jsx#L1-L230)
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [workload.py (service):1-356](file://backend/app/services/workload.py#L1-L356)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [workload.py (models):1-219](file://backend/app/models/workload.py#L1-L219)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

**Section sources**
- [WorkloadTab.jsx:1-230](file://frontend/src/components/instructor/WorkloadTab.jsx#L1-L230)
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [workload.py (service):1-356](file://backend/app/services/workload.py#L1-L356)
- [workload.py (models):1-219](file://backend/app/models/workload.py#L1-L219)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

## Core Components
The workload system is built around four database models, one contract, and two major service flows.

### Data Model Overview
| Model / Contract | Purpose | Important Fields / Methods |
|---|---|---|
| `ScheduledClass` | One timetable slot assigned to a professor | `id`, `professor_id`, `room`, `start_time`, `course_code` |
| `WorkloadSession` | Live meeting of a scheduled class and who conducts it | `class_id`, `attendance_session_id`, `conductor_id`, `is_active` |
| `SessionLog` | Final on-chain-anchored outcome | `class_id`, `status`, `professor_id`, `conducted_by`, `onchain_tx_hash` |
| `SubstituteToken` | Short-lived signed authorization for one class | `issued_by`, `redeemed_by`, `class_id`, `token`, `expires_at` |
| `WorkloadLedger` | Immutable on-chain record of workload outcome | `logWorkload(classId, professorId, status)`, `getWorkloadLog(classId)` |

```mermaid
classDiagram
class ScheduledClass {
+int id
+int professor_id
+string room
+datetime start_time
+string course_code
+to_dict()
}
class WorkloadSession {
+int id
+int class_id
+int attendance_session_id
+int conductor_id
+datetime started_at
+bool is_active
+to_dict()
}
class SessionLog {
+int id
+int class_id
+string status
+int professor_id
+int conducted_by
+datetime timestamp
+string onchain_tx_hash
+to_dict()
}
class SubstituteToken {
+int id
+int issued_by
+int redeemed_by
+int class_id
+string token
+datetime expires_at
+datetime redeemed_at
+to_dict()
}
class WorkloadLedger {
+logWorkload(classId, professorId, status)
+getWorkloadLog(classId)
}
ScheduledClass "1" o-- "*" WorkloadSession : "has live sessions"
ScheduledClass "1" o-- "*" SessionLog : "final outcomes"
SubstituteToken "*" --> "1" ScheduledClass : "covers"
WorkloadLedger <.. SessionLog : "anchors"
```

**Diagram sources**
- [workload.py (models):40-219](file://backend/app/models/workload.py#L40-L219)
- [WorkloadLedger.sol:26-144](file://contracts/contracts/WorkloadLedger.sol#L26-L144)

**Section sources**
- [workload.py (models):1-219](file://backend/app/models/workload.py#L1-L219)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

## Architecture Overview
The workload flow connects instructor actions to attendance evidence and finally to an immutable blockchain record.

```mermaid
sequenceDiagram
participant Instructor as "Instructor UI"
participant FacultyAPI as "Faculty API"
participant SessionAPI as "Session API"
participant WorkloadService as "Workload Service"
participant DB as "Local Database"
participant Contract as "WorkloadLedger Contract"
Instructor->>FacultyAPI : "Start session for class"
FacultyAPI->>DB : "Create AttendanceSession + WorkloadSession"
FacultyAPI-->>Instructor : "QR poll URL + rotation seconds"
Instructor->>SessionAPI : "Poll QR"
SessionAPI-->>Instructor : "Current nonce + QR image"
Student->>FacultyAPI : "Scan session + nonce"
FacultyAPI->>WorkloadService : "Anchor CONDUCTED"
WorkloadService->>Contract : "logWorkload(classId, professorId, CONDUCTED)"
Contract-->>WorkloadService : "Transaction receipt"
WorkloadService->>DB : "Persist SessionLog"
WorkloadService-->>FacultyAPI : "Session log + tx hash"
FacultyAPI-->>Instructor : "Outcome recorded"
```

**Diagram sources**
- [faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [workload.py (service):107-171](file://backend/app/services/workload.py#L107-L171)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

## Detailed Component Analysis

### Instructor Dashboard and Class Cards
The instructor dashboard shows:
- A redeem-substitute card for covering colleagues or delegating own classes.
- The live session projector when a session is active.
- A list of the instructor’s scheduled classes with badges showing “Awaiting session”, “Session live”, or a final outcome.

Key behaviors:
- Starting a session creates a live QR session and marks the class as live.
- Once a workload outcome is anchored, the card switches from action buttons to an immutable outcome summary.
- When a substitute is conducting, the UI labels the session as “Live · substitute covering”.

```mermaid
flowchart TD
Start(["Load My Classes"]) --> HasOutcome{"Final outcome exists?"}
HasOutcome --> |Yes| ShowOutcome["Show Conducted / Zero Attendance / Unconducted badge"]
HasOutcome --> |No| IsLive{"Is a live session running?"}
IsLive --> |Yes| ShowLive["Show Live Session Card"]
IsLive --> |No| ShowActions["Show Start Session + Declare Zero Attendance"]
ShowActions --> StartSession["Call /faculty/session/start"]
StartSession --> ShowLive
ShowLive --> EndSession["End session or student scan"]
EndSession --> OutcomeResolved["Outcome anchored on-chain"]
OutcomeResolved --> ShowOutcome
```

**Diagram sources**
- [WorkloadTab.jsx:33-170](file://frontend/src/components/instructor/WorkloadTab.jsx#L33-L170)
- [ScheduledClassCard.jsx:25-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L25-L136)

**Section sources**
- [WorkloadTab.jsx:1-230](file://frontend/src/components/instructor/WorkloadTab.jsx#L1-L230)
- [ScheduledClassCard.jsx:1-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L1-L136)

### Workload Calculation Algorithm
The workload calculation determines the final status of a scheduled class. There are three possible statuses:

| Status | Meaning | How It Is Reached |
|---|---|---|
| `CONDUCTED` | At least one student scanned the live QR | First valid student scan anchors the class |
| `CONDUCTED_ZERO_STUDENTS` | The class was held but no students attended | Professor or substitute declares zero attendance |
| `UNCONDUCTED` | No meaningful session activity before deadline | Background auto-flag path; local model mirrors contract enum |

The algorithm is implemented in the workload service:

```mermaid
flowchart TD
Entry(["Resolve class outcome"]) --> Cancelled{"Occurrence cancelled?"}
Cancelled --> |Yes| ExitNone["Return None"]
Cancelled --> |No| CheckExisting{"SessionLog already exists?"}
CheckExisting --> |Yes| ExitNone
CheckExisting --> |No| EnsureConducted["ensure_workload_outcome"]
EnsureConducted --> HasCheckIns{"Any AttendanceCheckIn across sessions?"}
HasCheckIns --> |Yes| AnchorConducted["Anchor CONDUCTED on-chain"]
HasCheckIns --> |No| SessionsStarted{"Any attendance sessions started?"}
SessionsStarted --> |No| ExitNone
SessionsStarted --> |Yes| RequireClosed{"require_closed flag?"}
RequireClosed --> |Yes| StillLive{"Any active session still open?"}
StillLive --> |Yes| ExitNone
StillLive --> |No| HasCaptured{"Any captured check-ins?"}
HasCaptured --> |Yes| ExitNone
HasCaptured --> |No| AnchorZero["Anchor CONDUCTED_ZERO_STUDENTS"]
AnchorConducted --> Done(["Return SessionLog"])
AnchorZero --> Done
```

**Diagram sources**
- [workload.py (service):295-355](file://backend/app/services/workload.py#L295-L355)

**Section sources**
- [workload.py (service):289-355](file://backend/app/services/workload.py#L289-L355)

### Credit Tracking Mechanism
Credit tracking separates two roles:
- **Credited professor**: The primary professor assigned to the scheduled class.
- **Conductor**: The person actually teaching the session, which may be the primary professor or a substitute.

Rules:
- Workload credit always goes to `ScheduledClass.professor_id`.
- `SessionLog.conducted_by` records who conducted the class.
- If a substitute covers the class, the UI displays both the credited professor and the conductor.
- Legacy rows preserve original chain credit; new rows use the scheduled professor as the credited user.

```mermaid
flowchart TD
Class["ScheduledClass.professor_id"] --> Credit["SessionLog.professor_id"]
Conductor["WorkloadSession.conductor_id"] --> ConductedBy["SessionLog.conducted_by"]
Substitute{"Substitute conducting?"} --> |Yes| ShowBoth["UI shows credited professor + conductor"]
Substitute --> |No| ShowPrimary["UI shows primary professor"]
```

**Diagram sources**
- [workload.py (models):137-183](file://backend/app/models/workload.py#L137-L183)
- [workload.py (service):261-273](file://backend/app/services/workload.py#L261-L273)
- [WorkloadTab.jsx:179-229](file://frontend/src/components/instructor/WorkloadTab.jsx#L179-L229)

**Section sources**
- [workload.py (models):137-183](file://backend/app/models/workload.py#L137-L183)
- [workload.py (service):261-273](file://backend/app/services/workload.py#L261-L273)
- [WorkloadTab.jsx:179-229](file://frontend/src/components/instructor/WorkloadTab.jsx#L179-L229)

### Integration With the Blockchain Workload Ledger
The backend integrates with `WorkloadLedger.sol` through a Web3 client:

- The backend loads the deployed contract ABI and address.
- Transactions are signed by a trusted backend signer holding `BACKEND_ROLE`.
- `logWorkload` writes exactly one immutable entry per class.
- `getWorkloadLog` is used to check whether a class has already been logged.
- Local `SessionLog` rows store the transaction hash linking them to the chain.

```mermaid
sequenceDiagram
participant Service as "Workload Service"
participant Web3 as "Web3 Provider"
participant Contract as "WorkloadLedger.sol"
participant DB as "Local DB"
Service->>Web3 : "Connect to HARDHAT_RPC_URL"
Service->>Contract : "logWorkload(classId, professorId, statusIndex)"
Contract-->>Service : "Receipt or revert"
Service->>DB : "Insert SessionLog with onchain_tx_hash"
Service-->>Caller : "transaction_hash, block_number, logged_at"
```

**Diagram sources**
- [workload.py (service):63-104](file://backend/app/services/workload.py#L63-L104)
- [workload.py (service):107-171](file://backend/app/services/workload.py#L107-L171)
- [workload.py (service):199-222](file://backend/app/services/workload.py#L199-L222)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

**Section sources**
- [workload.py (service):63-171](file://backend/app/services/workload.py#L63-L171)
- [workload.py (service):199-222](file://backend/app/services/workload.py#L199-L222)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

### Substitute Teacher Assignments
The substitute workflow has two sides: issuing and redeeming.

#### Issuing a Substitute Key
- Only the scheduled professor can issue a key.
- The substitute must be another faculty member in the same department.
- The key is a signed JWT valid for a configured lifetime (default 30 minutes).
- The key authorizes exactly one class and one named substitute.

#### Redeeming a Substitute Key
- The substitute logs in as themselves and pastes the full key.
- The backend verifies the JWT, checks expiration, purpose, and redemption state.
- On success, the substitute becomes the session conductor, while workload credit remains with the primary professor.

```mermaid
sequenceDiagram
participant Primary as "Primary Professor"
participant FacultyAPI as "Faculty API"
participant SubService as "Substitute Token Service"
participant Colleague as "Colleague Substitute"
participant UI as "RedeemSubstituteCard"
Primary->>FacultyAPI : "Issue substitute key"
FacultyAPI->>SubService : "mint(substitute_id, class_id)"
SubService-->>FacultyAPI : "JWT token"
FacultyAPI-->>Primary : "Token + expiry"
Primary-->>Colleague : "Share token"
Colleague->>UI : "Paste token"
UI->>FacultyAPI : "Redeem token"
FacultyAPI->>SubService : "verify(token)"
FacultyAPI->>FacultyAPI : "Mark token redeemed + start session"
FacultyAPI-->>Colleague : "Session started as conductor"
```

**Diagram sources**
- [faculty.py:400-476](file://backend/app/api/faculty.py#L400-L476)
- [faculty.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [RedeemSubstituteCard.jsx:21-122](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L21-L122)
- [RedeemSubstituteCard.jsx:124-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L124-L284)

**Section sources**
- [faculty.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [RedeemSubstituteCard.jsx:1-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L1-L284)

### Zero Attendance Declaration
Declaring zero attendance is a deliberate, irreversible action because it anchors `CONDUCTED_ZERO_STUDENTS` on-chain.

Requirements:
- A live session must exist for the class.
- The caller must be the current conductor.
- The underlying attendance session must still be active.
- The class must not already have a final workload entry.

The frontend adds a confirmation dialog to prevent accidental declarations.

```mermaid
flowchart TD
Click["Click Declare Zero Attendance"] --> Confirm["Show confirmation dialog"]
Confirm --> Confirmed{"User confirms?"}
Confirmed --> |No| Cancel["Cancel"]
Confirmed --> |Yes| CallAPI["POST /faculty/session/zero-attendance"]
CallAPI --> Validate["Validate session + conductor + active session"]
Validate --> Valid{"Valid?"}
Valid --> |No| Error["Show workload error"]
Valid --> |Yes| Anchor["Anchor CONDUCTED_ZERO_STUDENTS on-chain"]
Anchor --> Success["Show outcome + transaction hash"]
```

**Diagram sources**
- [ZeroAttendanceAction.jsx:17-104](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L17-L104)
- [faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)

**Section sources**
- [ZeroAttendanceAction.jsx:1-104](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L1-L104)
- [faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)

### Workload Analytics and Reporting
The interface supports several analytics and reporting surfaces:

| Surface | What It Shows | Source |
|---|---|---|
| Instructor class list | Scheduled classes, room, time, day-of-week, and final outcome | `/faculty/classes` |
| Live session view | Current QR, numeric code, attendees, countdown, and end button | `/session/<id>/qr`, `/session/<id>/attendees` |
| Admin/HOD logs | Every `SessionLog` entry with conductor name, class details, and lateness | `/faculty/logs` |
| Frontend helpers | Status metadata, date formatting, error descriptions, short hashes | `workload.js` |

```mermaid
graph LR
Classes["My Classes<br/>/faculty/classes"] --> Dashboard["Instructor Dashboard"]
Logs["All Logs<br/>/faculty/logs"] --> Audit["Admin / HOD Audit View"]
Live["Live Session<br/>/session/<id>/qr"] --> Analytics["Conducted vs Zero Attendance"]
Analytics --> Reports["Workload Distribution Across Courses"]
```

**Diagram sources**
- [faculty.py:604-672](file://backend/app/api/faculty.py#L604-L672)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [workload.js:31-72](file://frontend/src/lib/workload.js#L31-L72)

**Section sources**
- [faculty.py:604-672](file://backend/app/api/faculty.py#L604-L672)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [workload.js:1-154](file://frontend/src/lib/workload.js#L1-L154)

## Dependency Analysis
The workload module has clear layering and limited coupling:

- The frontend depends on API endpoints and shared workload helpers.
- The faculty API depends on authentication, timetable gates, substitute tokens, and the workload service.
- The workload service depends on local models and the blockchain contract.
- The contract is independent and only exposes role-gated anchoring and read views.

```mermaid
graph TB
Frontend["Frontend Components"] --> FacultyAPI["Faculty API"]
Frontend --> SessionAPI["Session API"]
FacultyAPI --> Auth["Auth Service"]
FacultyAPI --> Timetable["Timetable Gates"]
FacultyAPI --> Substitute["Substitute Token Service"]
FacultyAPI --> WorkloadService["Workload Service"]
WorkloadService --> Models["Workload Models"]
WorkloadService --> Contract["WorkloadLedger Contract"]
```

**Diagram sources**
- [faculty.py:37-64](file://backend/app/api/faculty.py#L37-L64)
- [workload.py (service):20-36](file://backend/app/services/workload.py#L20-L36)
- [WorkloadLedger.sol:26-33](file://contracts/contracts/WorkloadLedger.sol#L26-L33)

**Section sources**
- [faculty.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload.py (service):1-356](file://backend/app/services/workload.py#L1-L356)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

## Performance Considerations
- QR polling is designed for frequent updates; responses include rotation timing so the UI can refresh before the nonce changes.
- The workload service estimates gas and adds a buffer when submitting `logWorkload`, reducing the chance of underfunded transactions.
- Idempotency is important: scanning again after a class is already logged returns the existing result rather than resubmitting to the chain.
- Local `SessionLog` queries avoid unnecessary blockchain calls; the contract is only touched when anchoring a new outcome.
- The background scheduler and lazy QR rotation cooperate without fighting each other, minimizing redundant writes.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their meanings:

| Area | Symptom | Likely Cause | Resolution |
|---|---|---|---|
| Blockchain integration | `blockchain_unavailable` | Hardhat node not running or RPC unreachable | Start the local blockchain node and verify `HARDHAT_RPC_URL` |
| Contract configuration | `workload_ledger_not_configured` | Contract not deployed or address missing | Deploy `WorkloadLedger` and set `WORKLOAD_LEDGER_CONTRACT_ADDRESS` |
| Duplicate logging | `workload_already_logged` | Class already has an on-chain entry | Refresh the page; do not retry the same action |
| Substitute token | `substitute_token_expired` | Key older than 30 minutes | Ask the primary professor to issue a new key |
| Substitute identity | `substitute_mismatch` | Token issued to another colleague | Use the key issued to your account |
| Session state | `session_inactive` | Live session ended or replaced | Start a new session for the class |
| Ownership | `not_class_professor` | Trying to start or issue a substitute for another professor’s class | Use the correct professor account |
| Zero attendance | `session_not_started` | Declaring zero attendance without a live session | Start the session first |

Frontend error messages are localized through `describeWorkloadError`, mapping backend check/code pairs to human-readable text.

**Section sources**
- [workload.js:78-154](file://frontend/src/lib/workload.js#L78-L154)
- [faculty.py:66-77](file://backend/app/api/faculty.py#L66-L77)
- [workload.py (service):54-60](file://backend/app/services/workload.py#L54-L60)

## Conclusion
The Workload Tracking Interface provides a complete, auditable workflow for instructor workload management. It combines familiar classroom operations—starting a session, projecting a QR code, taking attendance, and ending a class—with strong governance: substitute authorization, separation of conductor and credited professor, and immutable on-chain outcomes. Instructors can track their teaching load, substitutes can cover classes safely, and administrators can audit workload distribution across courses using the same data model that backs the blockchain ledger.

[No sources needed since this section summarizes without analyzing specific files]