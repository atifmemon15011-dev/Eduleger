# Workload Ledger Contract

<cite>
**Referenced Files in This Document**
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [WorkloadLedger.json](file://contracts/deployed/WorkloadLedger.json)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)
- [workload.py](file://backend/app/services/workload.py)
- [workload models](file://backend/app/models/workload.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [faculty API](file://backend/app/api/faculty.py)
- [frontend workload helpers](file://frontend/src/lib/workload.js)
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
The Workload Ledger is the on-chain anchor for faculty teaching activity. Its purpose is to record exactly one immutable final outcome per scheduled class: whether it was conducted with student attendance, conducted with zero students, or unconducted. The contract does not manage attendance itself; instead, a trusted backend derives the outcome from off-chain evidence and writes an immutable record that credit, audit, and dispute processes rely on.

Key design goals are:
- One immutable entry per scheduled class.
- Only a trusted backend signer may write workload outcomes.
- Clear separation between who is credited (the scheduled professor) and who conducted the session (the professor or a substitute).
- A substitute authorization system that lets another faculty member start a live session without changing workload credit.
- Deterministic status derivation from attendance evidence, with idempotent anchoring.

## Project Structure
The workload feature spans four layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Smart contract | Immutable on-chain anchor for workload outcomes | `WorkloadLedger.sol`, `WorkloadLedger.json` |
| Backend service | Derives outcome, signs transactions, persists local records | `workload.py`, `workload models` |
| Substitute authorization | Issues and verifies short-lived JWTs for substitutes | `substitute_token.py` |
| Frontend | Displays workload status, hashes, substitute tokens, and error messages | `frontend workload helpers` |

```mermaid
graph TB
subgraph "Frontend"
UI["Faculty UI<br/>Workload tab"]
end
subgraph "Backend"
API["Faculty API"]
Service["Workload Service"]
DB["Local Database<br/>ScheduledClass / SessionLog / WorkloadSession / SubstituteToken"]
Token["Substitute Token JWT"]
end
subgraph "Blockchain"
Contract["WorkloadLedger.sol"]
end
UI --> API
API --> Service
API --> DB
API --> Token
Service --> Contract
Service --> DB
```

**Diagram sources**
- [workload.py:107-196](file://backend/app/services/workload.py#L107-L196)
- [workload models:40-219](file://backend/app/models/workload.py#L40-L219)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [WorkloadLedger.sol:26-143](file://contracts/contracts/WorkloadLedger.sol#L26-L143)

**Section sources**
- [WorkloadLedger.sol:6-25](file://contracts/contracts/WorkloadLedger.sol#L6-L25)
- [workload.py:1-14](file://backend/app/services/workload.py#L1-L14)
- [workload models:1-26](file://backend/app/models/workload.py#L1-L26)

## Core Components
The workload system has five core components:

| Component | Purpose | On-chain or Off-chain |
|---|---|---|
| Scheduled class | Represents a timetable slot assigned to a professor | Off-chain |
| Workload session | Tracks the live conductor during a class meeting | Off-chain |
| Session log | Permanent local mirror of the on-chain workload outcome | Off-chain |
| Substitute token | Short-lived JWT authorizing a named substitute to start a session | Off-chain |
| Workload ledger | Immutable anchor of the final class outcome | On-chain |

### On-chain Data Model
The contract stores one anchored entry per class.

| Field | Type | Meaning |
|---|---|---|
| `professorId` | `uint256` | Faculty member credited for the workload |
| `status` | `WorkloadStatus` enum index | Final outcome of the class |
| `timestamp` | `uint256` | Block timestamp when the entry was anchored |

The three statuses are:
- `CONDUCTED`: at least one student scanned the live QR.
- `CONDUCTED_ZERO_STUDENTS`: the session was started but no student attended.
- `UNCONDUCTED`: no valid session activity before the deadline.

### Off-chain Data Model
The backend uses four related tables:

| Table | Role | Important Fields |
|---|---|---|
| `scheduled_classes` | Timetable slot and primary professor | `id`, `professor_id`, `room`, `start_time`, `course_code` |
| `workload_sessions` | Live meeting conductor and linked attendance session | `class_id`, `attendance_session_id`, `conductor_id`, `is_active` |
| `session_logs` | Final outcome tied to an on-chain transaction | `class_id`, `status`, `professor_id`, `conducted_by`, `onchain_tx_hash` |
| `substitute_tokens` | One-shot authorization for a substitute | `issued_by`, `redeemed_by`, `class_id`, `token`, `expires_at` |

**Section sources**
- [WorkloadLedger.sol:38-60](file://contracts/contracts/WorkloadLedger.sol#L38-L60)
- [workload models:40-219](file://backend/app/models/workload.py#L40-L219)

## Architecture Overview
The workload architecture separates trust, evidence, and presentation:

```mermaid
sequenceDiagram
participant Professor as "Scheduled Professor"
participant Substitute as "Substitute Faculty"
participant Student as "Student"
participant API as "Faculty API"
participant Service as "Workload Service"
participant DB as "Local Database"
participant Chain as "WorkloadLedger Contract"
Professor->>API : "Issue substitute token"
API->>DB : "Store substitute token"
API-->>Professor : "JWT with class and substitute identity"
Substitute->>API : "Redeem token and start session"
API->>DB : "Mark token redeemed"
API->>DB : "Create active workload session"
API-->>Substitute : "Live session ID"
Student->>API : "Scan QR and check in"
API->>DB : "Record AttendanceCheckIn"
API->>Service : "Ensure workload outcome"
Service->>Chain : "logWorkload(classId, professorId, CONDUCTED)"
Chain-->>Service : "Transaction receipt"
Service->>DB : "Persist SessionLog with tx hash"
```

**Diagram sources**
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [faculty API:509-547](file://backend/app/api/faculty.py#L509-L547)
- [workload.py:199-222](file://backend/app/services/workload.py#L199-L222)
- [workload.py:295-315](file://backend/app/services/workload.py#L295-L315)
- [WorkloadLedger.sol:92-113](file://contracts/contracts/WorkloadLedger.sol#L92-L113)

## Detailed Component Analysis

### WorkloadLedger Smart Contract
The contract is a minimal, tamper-resistant anchor. It extends OpenZeppelin AccessControl and exposes only two user-facing functions:

| Function | Access | Behavior |
|---|---|---|
| `logWorkload(classId, professorId, status)` | `BACKEND_ROLE` | Writes one immutable workload entry per class and emits `WorkloadLogged` |
| `getWorkloadLog(classId)` | Anyone | Reads whether a class has been logged and returns its status, credited professor, and timestamp |

#### Security Properties
- Only the backend signer can anchor workloads.
- Each class can be logged exactly once.
- Repeated calls revert with `WorkloadAlreadyLogged`.
- Unauthorized callers revert with `AccessControlUnauthorizedAccount`.
- The event provides an auditable trail for indexers and clients.

```mermaid
flowchart TD
Start(["Call logWorkload"]) --> CheckRole["Check BACKEND_ROLE"]
CheckRole --> |Not authorized| RevertAuth["Revert AccessControlUnauthorizedAccount"]
CheckRole --> |Authorized| CheckLogged["Check _logged[classId]"]
CheckLogged --> |Already logged| RevertDuplicate["Revert WorkloadAlreadyLogged"]
CheckLogged --> |Not logged| WriteEntry["Write _logged and _logs"]
WriteEntry --> EmitEvent["Emit WorkloadLogged"]
EmitEvent --> End(["Return"])
```

**Diagram sources**
- [WorkloadLedger.sol:92-113](file://contracts/contracts/WorkloadLedger.sol#L92-L113)

#### Status Mapping
The Solidity enum order matters because the backend maps string status names to integer indices:

| Enum Index | Status Name | Meaning |
|---:|---|---|
| 0 | `CONDUCTED` | At least one student scanned the live QR |
| 1 | `CONDUCTED_ZERO_STUDENTS` | Session started but no attendance captured |
| 2 | `UNCONDUCTED` | No qualifying session activity before the deadline |

**Section sources**
- [WorkloadLedger.sol:26-143](file://contracts/contracts/WorkloadLedger.sol#L26-L143)
- [WorkloadLedger.test.js:27-64](file://contracts/test/WorkloadLedger.test.js#L27-L64)

### Backend Workload Service
The backend owns both the business logic for deriving workload outcomes and the Web3 client that signs and submits transactions.

#### Key Responsibilities
- Load the deployed contract artifact and address.
- Map backend status strings to Solidity enum indices.
- Estimate gas, build, sign, send, and wait for the `logWorkload` transaction.
- Convert blockchain errors into structured `WorkloadError` objects.
- Persist a local `SessionLog` row only after a successful on-chain write.
- Derive whether a class should be `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, or left for the unconducted path.

#### Anchoring Flow
```mermaid
flowchart TD
Input["Scheduled class + status"] --> Validate["Validate status mapping"]
Validate --> Connect["Connect to blockchain node"]
Connect --> LoadContract["Load ABI and address"]
LoadContract --> Signer["Load backend signer"]
Signer --> Estimate["Estimate gas"]
Estimate --> Build["Build signed transaction"]
Build --> Send["Send raw transaction"]
Send --> Wait["Wait for receipt"]
Wait --> Success{"Receipt status OK?"}
Success --> |No| Error["Raise WorkloadError"]
Success --> |Yes| Return["Return tx hash, block number, timestamp"]
```

**Diagram sources**
- [workload.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

#### Outcome Derivation
The service centralizes how scheduled classes become on-chain entries:

| Condition | Result |
|---|---|
| Class already has a `SessionLog` | No change |
| Cancelled occurrence | No workload outcome |
| Any attendance session has check-ins | Anchor `CONDUCTED` |
| Session started, no check-ins, and allowed to close | Anchor `CONDUCTED_ZERO_STUDENTS` |
| No session started | Leave for background unconducted handling |

```mermaid
flowchart TD
Start(["resolve_class_outcome"]) --> Cancelled{"Cancelled?"}
Cancelled --> |Yes| None["Return None"]
Cancelled --> |No| Ensure["ensure_workload_outcome"]
Ensure --> HasCheckins{"Any check-ins?"}
HasCheckins --> |Yes| Conducted["Anchor CONDUCTED"]
HasCheckins --> |No| Started{"Session started?"}
Started --> |No| None
Started --> |Yes| RequireClosed{"require_closed and still live?"}
RequireClosed --> |Yes| None
RequireClosed --> |No| ZeroStudents["Anchor CONDUCTED_ZERO_STUDENTS"]
```

**Diagram sources**
- [workload.py:295-315](file://backend/app/services/workload.py#L295-L315)
- [workload.py:318-347](file://backend/app/services/workload.py#L318-L347)

**Section sources**
- [workload.py:42-51](file://backend/app/services/workload.py#L42-L51)
- [workload.py:107-196](file://backend/app/services/workload.py#L107-L196)
- [workload.py:199-356](file://backend/app/services/workload.py#L199-L356)

### Substitute Credit Management System
The substitute system allows another faculty member to conduct a class while preserving workload credit for the scheduled professor.

#### Substitute Token Lifecycle
1. **Issuance**: The scheduled professor issues a JWT containing the substitute’s identity, the target class, issuer identity, and expiration.
2. **Storage**: The token is stored in `substitute_tokens` so redemption is one-shot.
3. **Verification**: The backend validates signature, purpose, expiry, and intended use.
4. **Redemption**: The substitute redeems the token, becomes the live conductor, and starts the workload session.
5. **Credit Rule**: Even though the substitute conducts, the on-chain workload credits the scheduled professor.

```mermaid
sequenceDiagram
participant Prof as "Scheduled Professor"
participant API as "Faculty API"
participant Store as "SubstituteToken Store"
participant Sub as "Substitute"
participant Service as "Workload Service"
participant Chain as "WorkloadLedger"
Prof->>API : "Issue token for substitute and class"
API->>Store : "Persist token with expires_at"
API-->>Prof : "JWT"
Sub->>API : "Redeem token"
API->>Store : "Verify and mark redeemed"
API->>Service : "Start workload session with substitute conductor"
Service->>Chain : "logWorkload(..., credited professor, CONDUCTED)"
Chain-->>Service : "Immutable anchor"
```

**Diagram sources**
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [faculty API:509-547](file://backend/app/api/faculty.py#L509-L547)
- [workload models:186-219](file://backend/app/models/workload.py#L186-L219)
- [workload.py:199-222](file://backend/app/services/workload.py#L199-L222)

#### Conductor vs Credited Professor
The system distinguishes two roles:

| Concept | Stored In | Meaning |
|---|---|---|
| Credited professor | `ScheduledClass.professor_id` and `SessionLog.professor_id` | Faculty member receiving workload credit |
| Live conductor | `WorkloadSession.conductor_id` and `SessionLog.conducted_by` | Person who actually ran the session |

This distinction prevents substitute coverage from shifting credit away from the scheduled professor.

**Section sources**
- [workload models:95-134](file://backend/app/models/workload.py#L95-L134)
- [workload models:137-184](file://backend/app/models/workload.py#L137-L184)
- [workload models:186-219](file://backend/app/models/workload.py#L186-L219)
- [substitute_token.py:1-82](file://backend/app/services/substitute_token.py#L1-L82)
- [faculty API:509-547](file://backend/app/api/faculty.py#L509-L547)

### Recording Workloads and Preventing Manipulation
The system prevents workload manipulation through layered checks:

| Layer | Protection |
|---|---|
| Frontend | Shows clear error messages for already-logged classes, invalid tokens, expired tokens, and missing fields |
| Backend API | Validates ownership, session state, token validity, and existing `SessionLog` rows |
| Backend service | Uses deterministic outcome rules and idempotent anchoring |
| Blockchain contract | Enforces one immutable entry per class and restricts writers to `BACKEND_ROLE` |

```mermaid
flowchart TD
User["User Action"] --> API["API Validation"]
API --> State["Off-chain State Checks"]
State --> Evidence["Attendance Evidence"]
Evidence --> Service["Workload Service"]
Service --> Chain["On-chain logWorkload"]
Chain --> Immutable["Immutable Entry"]
Immutable --> Audit["Audit and Dispute Resolution"]
API --> |Invalid| Reject["Reject with structured error"]
State --> |Already logged| Reject
Evidence --> |No evidence| UnconductedPath["Unconducted or zero-student path"]
```

**Diagram sources**
- [frontend workload helpers:78-153](file://frontend/src/lib/workload.js#L78-L153)
- [workload.py:276-347](file://backend/app/services/workload.py#L276-L347)
- [WorkloadLedger.sol:92-113](file://contracts/contracts/WorkloadLedger.sol#L92-L113)

**Section sources**
- [frontend workload helpers:78-153](file://frontend/src/lib/workload.js#L78-L153)
- [workload.py:276-347](file://backend/app/services/workload.py#L276-L347)
- [WorkloadLedger.sol:74-76](file://contracts/contracts/WorkloadLedger.sol#L74-L76)

### Relationship Between Scheduled Classes and Verified Sessions
A scheduled class is a timetable slot. A verified session is the live meeting that produces attendance evidence. The relationship is:

- A `ScheduledClass` identifies the course, room, time, and primary professor.
- A `WorkloadSession` links a live `AttendanceSession` to a `ScheduledClass` and tracks the current conductor.
- A `SessionLog` records the final outcome and ties it to an on-chain transaction.
- Attendance check-ins determine whether the outcome is `CONDUCTED`.
- If a session starts but no check-ins occur, the system may record `CONDUCTED_ZERO_STUDENTS`.
- If no session occurs before the deadline, the background process marks the class `UNCONDUCTED`.

```mermaid
erDiagram
SCHEDULED_CLASSES {
int id PK
int professor_id
string room
datetime start_time
string course_code
}
WORKLOAD_SESSIONS {
int id PK
int class_id FK
int attendance_session_id FK
int conductor_id
boolean is_active
}
SESSION_LOGS {
int id PK
int class_id FK
string status
int professor_id
int conducted_by
string onchain_tx_hash
}
SUBSTITUTE_TOKENS {
int id PK
int issued_by
int redeemed_by
int class_id FK
string token
datetime expires_at
}
SCHEDULED_CLASSES ||--o{ WORKLOAD_SESSIONS : "has live sessions"
SCHEDULED_CLASSES ||--o{ SESSION_LOGS : "has final outcome"
SCHEDULED_CLASSES ||--o{ SUBSTITUTE_TOKENS : "covered by substitute"
```

**Diagram sources**
- [workload models:40-219](file://backend/app/models/workload.py#L40-L219)

**Section sources**
- [workload models:40-219](file://backend/app/models/workload.py#L40-L219)
- [workload.py:225-273](file://backend/app/services/workload.py#L225-L273)

## Dependency Analysis
The workload module depends on several external contracts and services:

```mermaid
graph LR
WorkloadService["Workload Service"] --> Web3["Web3 Provider"]
WorkloadService --> WorkloadContract["WorkloadLedger Contract"]
WorkloadService --> LocalDB["Local Database"]
FacultyAPI["Faculty API"] --> WorkloadService
SubstituteTokenService["Substitute Token Service"] --> FacultyAPI
Frontend["Frontend Workload Helpers"] --> FacultyAPI
```

**Diagram sources**
- [workload.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [frontend workload helpers:1-19](file://frontend/src/lib/workload.js#L1-L19)

### Coupling and Cohesion
- The smart contract is intentionally low-coupling: it only manages role access and immutable logs.
- The backend service is cohesive around workload anchoring and outcome derivation.
- Substitute authorization is decoupled as a JWT-based service reused across the system.
- The frontend is loosely coupled through REST endpoints and human-readable error mappings.

### External Dependencies
- OpenZeppelin AccessControl for role management.
- Hardhat/Ethers for deployment and testing.
- Web3.py for backend blockchain interaction.
- PyJWT for substitute token minting and verification.

**Section sources**
- [WorkloadLedger.sol:4-5](file://contracts/contracts/WorkloadLedger.sol#L4-L5)
- [WorkloadLedger.json:164-231](file://contracts/deployed/WorkloadLedger.json#L164-L231)
- [workload.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [substitute_token.py:12-14](file://backend/app/services/substitute_token.py#L12-L14)

## Performance Considerations
The implementation includes several gas and operational optimizations:

| Area | Strategy | Rationale |
|---|---|---|
| Single write per class | `_logged` flag plus mapping guard | Prevents duplicate storage writes and reverts early |
| Minimal storage layout | Small struct with `uint256`, enum, and timestamp | Reduces SSTORE cost |
| Event emission | `WorkloadLogged` event | Cheaper than storing full history on-chain |
| Backend gas estimation | Dynamic gas estimate with margin | Avoids underestimation failures |
| Idempotent anchoring | Pre-check via `getWorkloadLog` and contract revert handling | Reduces wasted retries |
| Read-only views | `getWorkloadLog` is `view` | Free off-chain reads |
| Structured errors | Machine-readable `WorkloadError` codes | Faster debugging and retry logic |

Recommended additional considerations:
- Batch multiple workload anchors if the backend needs to backfill historical data.
- Cache recent `getWorkloadLog` results off-chain to reduce RPC calls.
- Monitor `blockchain_unavailable` and `workload_ledger_not_configured` errors in production monitoring.
- Use event indexing rather than repeated view calls for large-scale audits.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Errors and Resolutions

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `WorkloadAlreadyLogged` | Attempting to log the same class twice | Do not resubmit; read the existing on-chain entry |
| `AccessControlUnauthorizedAccount` | Backend signer lacks `BACKEND_ROLE` | Grant `BACKEND_ROLE` to the backend account |
| `blockchain_unavailable` | Hardhat node unreachable or wrong RPC | Start the local node and verify `HARDHAT_RPC_URL` |
| `workload_ledger_not_configured` | Missing contract address or ABI | Deploy the contract and set `WORKLOAD_LEDGER_CONTRACT_ADDRESS` |
| `invalid_status` | Unknown status string passed to `logWorkload` | Use one of the mapped status names |
| `token_already_redeemed` | Substitute token used more than once | Issue a new token |
| `substitute_token_expired` | Token lifetime exceeded | Ask the professor to issue a fresh token |
| `substitute_mismatch` | Token issued for a different substitute | Use the correct token for the intended substitute |
| `class_already_logged` | Session log already exists locally | Refresh UI and inspect the existing `SessionLog` |

### Workflow-Specific Diagnostics

#### Faculty Teaching Activity Anchored On-chain
- Verify the backend signer has `BACKEND_ROLE`.
- Confirm the scheduled class has attendance evidence or a valid zero-attendance declaration.
- Check the returned `transaction_hash` against the blockchain explorer.
- Compare the on-chain `professorId` with the scheduled professor.

#### Session Verification Process
- Ensure the attendance session is associated with the correct `ScheduledClass`.
- Confirm at least one `AttendanceCheckIn` exists for `CONDUCTED`.
- For zero attendance, ensure the session was started and no later live session blocks closure.

#### Substitute Credit Management
- Validate the JWT purpose claim is `faculty_substitute`.
- Confirm the token is not expired and not already redeemed.
- Verify the live conductor differs from the credited professor only when a substitute is involved.
- Ensure the on-chain `professorId` remains the scheduled professor even when a substitute conducts.

**Section sources**
- [WorkloadLedger.sol:74-76](file://contracts/contracts/WorkloadLedger.sol#L74-L76)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)
- [workload.py:107-196](file://backend/app/services/workload.py#L107-L196)
- [substitute_token.py:62-82](file://backend/app/services/substitute_token.py#L62-L82)
- [frontend workload helpers:78-153](file://frontend/src/lib/workload.js#L78-L153)

## Conclusion
The Workload Ledger provides a secure, minimal, and auditable anchor for faculty workload. Its strength lies in simplicity: one immutable entry per class, strict role-based writing, and clear separation between conductors and credited professors. The backend derives outcomes deterministically from attendance evidence, while the substitute system enables flexible coverage without compromising credit integrity. Together, these components form a robust foundation for workload tracking, verification, and dispute resolution.

[No sources needed since this section summarizes without analyzing specific files]