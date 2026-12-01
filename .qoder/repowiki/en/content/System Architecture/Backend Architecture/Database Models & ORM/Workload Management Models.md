# Workload Management Models

<cite>
**Referenced Files in This Document**
- [workload.py](file://backend/app/models/workload.py)
- [workload_service.py](file://backend/app/services/workload.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [faculty_api.py](file://backend/app/api/faculty.py)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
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
This document explains the faculty workload tracking system implemented in this repository. It focuses on four core entities:

- **ScheduledClass**: a timetable slot assigned to a professor.
- **WorkloadSession**: the live class meeting, including who is conducting it and which attendance session carries its rotating QR nonce.
- **SessionLog**: the final, immutable outcome of a scheduled class, anchored on-chain.
- **SubstituteToken**: a short-lived signed authorization allowing another faculty member to conduct a specific class.

The system connects three layers:

- **Database models** define the persistent state.
- **Backend services** implement workload calculation, substitute token handling, and blockchain anchoring.
- **Solidity contract `WorkloadLedger`** provides an immutable, one-entry-per-class anchor for auditability.

The design separates two concepts:

- **Credited professor**: the person whose workload hours are credited (normally the scheduled professor).
- **Conductor**: the person actually running the class (the scheduled professor or a substitute who redeemed a token).

This distinction supports the substitute teacher credit system while keeping audit records clear.

## Project Structure
The workload module spans backend models, services, API endpoints, and a Solidity contract:

```mermaid
graph TB
subgraph "Backend"
Models["Models<br/>ScheduledClass, WorkloadSession,<br/>SessionLog, SubstituteToken"]
FacultyAPI["Faculty API<br/>session start / scan / zero-attendance<br/>substitute issue / redeem"]
WorkloadService["Workload Service<br/>anchor, resolve, read chain"]
SubstituteService["Substitute Token Service<br/>mint, verify JWT"]
end
subgraph "Blockchain"
Contract["WorkloadLedger.sol<br/>logWorkload(), getWorkloadLog()"]
end
Models --> FacultyAPI
FacultyAPI --> WorkloadService
FacultyAPI --> SubstituteService
WorkloadService --> Contract
```

**Diagram sources**
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [faculty_api.py:138-571](file://backend/app/api/faculty.py#L138-L571)
- [workload_service.py:107-355](file://backend/app/services/workload.py#L107-L355)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [WorkloadLedger.sol:104-142](file://contracts/contracts/WorkloadLedger.sol#L104-L142)

**Section sources**
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [faculty_api.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

## Core Components
The workload system is built around four database entities.

### ScheduledClass
A scheduled class represents a planned teaching slot. It stores:

- The professor responsible for the class.
- Room and course identifiers.
- Start and optional end time.
- Optional references to timetable slots, terms, and session groups.
- Day-of-week metadata.

It also exposes a JSON-friendly view used by API responses.

**Key responsibilities**

- Define the canonical workload owner.
- Provide scheduling context for session verification.
- Serve as the primary key for workload outcomes.

**Section sources**
- [workload.py:40-93](file://backend/app/models/workload.py#L40-L93)

### WorkloadSession
A workload session represents the active meeting of a scheduled class. It links:

- A `ScheduledClass`.
- An `AttendanceSession`, which holds the rotating QR nonce.
- The conductor, who may be the scheduled professor or a substitute.
- Start time and active status.

Only one active workload session exists per class at a time; starting a new session deactivates previous ones.

**Key responsibilities**

- Track who is currently conducting the class.
- Connect workload sessions to the existing attendance QR flow.
- Support substitute coverage without changing workload credit rules.

**Section sources**
- [workload.py:95-135](file://backend/app/models/workload.py#L95-L135)
- [faculty_api.py:89-125](file://backend/app/api/faculty.py#L89-L125)

### SessionLog
A session log is the final outcome of a scheduled class. It stores:

- The class identifier.
- Status: conducted, conducted with zero students, or unconducted.
- Credited professor.
- Actual conductor.
- Timestamp.
- On-chain transaction hash.

The model includes logic to mark whether a logged outcome involved substitution.

**Key responsibilities**

- Record immutable workload outcomes.
- Separate workload credit from actual conduct.
- Point to the blockchain record that anchors the outcome.

**Section sources**
- [workload.py:137-184](file://backend/app/models/workload.py#L137-L184)

### SubstituteToken
A substitute token is a short-lived JWT authorizing a named substitute to cover one specific class. It tracks:

- Issuer (scheduled professor).
- Redeemer (null until redemption).
- Target class.
- Token string.
- Expiration and redemption timestamps.

The service layer mints and verifies tokens using a shared secret and purpose claim.

**Key responsibilities**

- Issue temporary authority for substitute conduct.
- Prevent replay across token types through a purpose claim.
- Persist redemption state for auditability.

**Section sources**
- [workload.py:186-219](file://backend/app/models/workload.py#L186-L219)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)

## Architecture Overview
The workload architecture connects classroom scheduling, live attendance, substitute authorization, and blockchain anchoring.

```mermaid
sequenceDiagram
participant Professor as "Professor"
participant API as "Faculty API"
participant DB as "Database"
participant Attendance as "Attendance Session"
participant Chain as "WorkloadLedger Contract"
Professor->>API : "Start live session"
API->>DB : "Create AttendanceSession + WorkloadSession"
API-->>Professor : "QR poll URL"
Note over Attendance : "Background job rotates QR nonce"
Student->>API : "Scan QR with session_id and nonce"
API->>DB : "Validate session and nonce"
API->>Chain : "logWorkload(CONDUCTED)"
Chain-->>API : "Transaction receipt"
API->>DB : "Persist SessionLog"
API-->>Student : "Conducted result"
```

**Diagram sources**
- [faculty_api.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [faculty_api.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload_service.py:107-171](file://backend/app/services/workload.py#L107-L171)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

## Detailed Component Analysis

### Workload Calculation Algorithm
Workload calculation is not a simple hour counter. Instead, each scheduled class receives exactly one final workload outcome anchored on-chain. The algorithm derives the outcome from attendance evidence and session activity.

#### Outcome Derivation Rules
- If any attendance session for the class has at least one check-in, the outcome is **CONDUCTED**.
- If a session was started but no check-ins were captured, the outcome can be **CONDUCTED_ZERO_STUDENTS**.
- If no session was started before the deadline, the background process marks the class **UNCONDUCTED**.
- Once an outcome is anchored, it cannot be overwritten.

```mermaid
flowchart TD
Start(["Resolve Class Outcome"]) --> CheckCancelled["Is occurrence cancelled?"]
CheckCancelled --> |Yes| EndNone["Return None"]
CheckCancelled --> |No| TryConducted["Try ensure_workload_outcome"]
TryConducted --> HasCheckIn{"Any check-ins?"}
HasCheckIn --> |Yes| AnchorConducted["Anchor CONDUCTED"]
AnchorConducted --> ReturnConducted["Return SessionLog"]
HasCheckIn --> |No| CheckStarted{"Was a session started?"}
CheckStarted --> |No| EndNone
CheckStarted --> |Yes| RequireClosed{"Require closed session?"}
RequireClosed --> |Yes| StillLive{"Any active session?"}
StillLive --> |Yes| EndNone
StillLive --> |No| ZeroStudents["Anchor CONDUCTED_ZERO_STUDENTS"]
RequireClosed --> |No| ZeroStudents
ZeroStudents --> ReturnZero["Return SessionLog"]
```

**Diagram sources**
- [workload_service.py:295-347](file://backend/app/services/workload.py#L295-L347)

**Section sources**
- [workload_service.py:225-355](file://backend/app/services/workload.py#L225-L355)

### Substitute Teacher Credit System
The substitute system separates two roles:

| Concept | Meaning |
|---|---|
| Credited professor | The professor whose workload is credited; normally the scheduled professor. |
| Conductor | The person actually conducting the class; may be a substitute. |
| Substituted flag | Indicates whether the conductor differs from the scheduled professor. |

When a substitute redeems a token:

1. The token proves the substitute is authorized for that specific class.
2. The live session starts with the substitute as conductor.
3. The workload outcome still credits the scheduled professor.
4. The session log records both the credited professor and the conductor.

This preserves fairness: substitutes can run classes, but workload credit remains tied to the original schedule unless policy changes elsewhere.

**Section sources**
- [workload.py:151-180](file://backend/app/models/workload.py#L151-L180)
- [faculty_api.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [workload_service.py:261-273](file://backend/app/services/workload.py#L261-L273)

### Session Verification Process
The session verification process ensures that only valid scans conclude a class.

#### QR-Based Scan Flow
1. A student submits a session ID and nonce.
2. The backend validates:
   - Session exists.
   - Session is active.
   - Nonce matches the current rotating nonce.
   - Nonce has not expired.
   - The session belongs to a faculty workload session.
3. If valid and the class has no final log, the backend anchors **CONDUCTED** on-chain.
4. The local `SessionLog` is persisted with the conductor recorded separately.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant API as "Faculty API"
participant DB as "Database"
participant Chain as "WorkloadLedger"
Student->>API : "POST scan(session_id, nonce)"
API->>DB : "Load AttendanceSession"
API->>API : "Validate active, nonce match, expiry"
API->>DB : "Find WorkloadSession"
API->>DB : "Load ScheduledClass"
API->>Chain : "logWorkload(class_id, professor_id, CONDUCTED)"
Chain-->>API : "Receipt"
API->>DB : "Create SessionLog"
API-->>Student : "Conducted response"
```

**Diagram sources**
- [faculty_api.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload_service.py:107-171](file://backend/app/services/workload.py#L107-L171)

**Section sources**
- [faculty_api.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload_service.py:244-258](file://backend/app/services/workload.py#L244-L258)

### Relationship Between Scheduled Classes and Session Logs
A `ScheduledClass` is the planning entity. A `SessionLog` is the final outcome. They are connected through:

- `SessionLog.class_id` referencing `ScheduledClass.id`.
- `ScheduledClass.session_logs` backref.
- `WorkloadSession.class_id` linking the live session to the scheduled class.
- `WorkloadSession.attendance_session_id` linking to the attendance QR session.

```mermaid
erDiagram
SCHEDULED_CLASSES {
int id PK
int professor_id
string room
datetime start_time
datetime end_time
int slot_id
int term_id
string session_group_id
string course_code
}
WORKLOAD_SESSIONS {
int id PK
int class_id FK
int attendance_session_id FK
int conductor_id
datetime started_at
boolean is_active
}
SESSION_LOGS {
int id PK
int class_id FK
string status
int professor_id
int conducted_by
datetime timestamp
string onchain_tx_hash
}
SUBSTITUTE_TOKENS {
int id PK
int issued_by
int redeemed_by
int class_id FK
string token
datetime expires_at
datetime redeemed_at
}
SCHEDULED_CLASSES ||--o{ WORKLOAD_SESSIONS : "has"
SCHEDULED_CLASSES ||--o{ SESSION_LOGS : "outcomes"
SCHEDULED_CLASSES ||--o{ SUBSTITUTE_TOKENS : "covered by"
```

**Diagram sources**
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)

**Section sources**
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)

### Blockchain Anchoring Integration
The backend writes workload outcomes to the `WorkloadLedger` contract. The contract enforces:

- Only the trusted backend role can anchor entries.
- Exactly one entry per class.
- Immutable status values: `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, `UNCONDUCTED`.
- Event emission for audit trails.

The backend:

- Loads the contract ABI and address.
- Signs transactions with the backend signer.
- Estimates gas and sends the transaction.
- Reads receipts and block data.
- Persists the transaction hash in `SessionLog.onchain_tx_hash`.

```mermaid
sequenceDiagram
participant Backend as "Workload Service"
participant Web3 as "Web3 Provider"
participant Contract as "WorkloadLedger"
Backend->>Web3 : "Connect RPC"
Backend->>Contract : "estimateGas(logWorkload)"
Backend->>Contract : "logWorkload(classId, professorId, status)"
Contract-->>Backend : "Transaction hash"
Backend->>Web3 : "Wait for receipt"
Backend->>Backend : "Persist SessionLog"
```

**Diagram sources**
- [workload_service.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [workload_service.py:107-171](file://backend/app/services/workload.py#L107-L171)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

**Section sources**
- [workload_service.py:68-171](file://backend/app/services/workload.py#L68-L171)
- [WorkloadLedger.sol:26-142](file://contracts/contracts/WorkloadLedger.sol#L26-L142)

### Substitute Token Redemption Workflow
The substitute workflow consists of two phases: issuance and redemption.

#### Issuance
1. The scheduled professor issues a token for a named substitute and a specific class.
2. The service creates a JWT with:
   - Purpose: faculty substitute.
   - Substitute identity.
   - Class identifier.
   - Issuer identity.
   - Expiration.
3. The token and expiration are stored in `SubstituteToken`.

#### Redemption
1. The substitute presents the token.
2. The service verifies the JWT signature, purpose, and expiration.
3. The API checks:
   - Token belongs to the redeemer.
   - Token exists in the database.
   - Token has not been redeemed.
   - Class has not already concluded.
4. On success, the token is marked redeemed and a live session starts with the substitute as conductor.

```mermaid
sequenceDiagram
participant Professor as "Professor"
participant API as "Faculty API"
participant TokenSvc as "Substitute Token Service"
participant DB as "Database"
Professor->>API : "Issue token(substitute_id, class_id)"
API->>TokenSvc : "Mint JWT"
TokenSvc-->>API : "token, expires_at"
API->>DB : "Store SubstituteToken"
API-->>Professor : "Token response"
Note over Professor : "Substitute uses token within TTL"
Substitute->>API : "Redeem(token)"
API->>TokenSvc : "Verify JWT"
TokenSvc-->>API : "Claims"
API->>DB : "Mark token redeemed"
API->>DB : "Start live session as conductor"
API-->>Substitute : "Redeemed response"
```

**Diagram sources**
- [faculty_api.py:400-476](file://backend/app/api/faculty.py#L400-L476)
- [faculty_api.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)

**Section sources**
- [faculty_api.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)

## Dependency Analysis
The workload module has clear layered dependencies.

```mermaid
graph LR
FacultyAPI["faculty.py"] --> WorkloadService["services/workload.py"]
FacultyAPI --> SubstituteService["services/substitute_token.py"]
WorkloadService --> Models["models/workload.py"]
WorkloadService --> AttendanceModels["models/attendance"]
WorkloadService --> Contract["WorkloadLedger.sol"]
SubstituteService --> JWT["JWT library"]
```

**Diagram sources**
- [faculty_api.py:42-61](file://backend/app/api/faculty.py#L42-L61)
- [workload_service.py:24-36](file://backend/app/services/workload.py#L24-L36)
- [substitute_token.py:12-15](file://backend/app/services/substitute_token.py#L12-L15)

### Coupling and Cohesion
- **High cohesion**: Each file has a focused responsibility.
- **Low coupling**: Services abstract blockchain and JWT details.
- **Clear boundaries**: Models store state; services implement logic; APIs handle HTTP concerns.

### External Dependencies
- **Web3**: interacts with the Ethereum-compatible blockchain.
- **JWT**: signs and verifies substitute tokens.
- **Flask**: request handling and configuration access.
- **SQLAlchemy ORM**: database persistence.

**Section sources**
- [faculty_api.py:1-673](file://backend/app/api/faculty.py#L1-L673)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)

## Performance Considerations
- **One anchor per class**: The contract prevents duplicate logs, reducing redundant chain writes.
- **Grace windows**: Session matching uses configurable grace periods to tolerate small timing differences.
- **Nonce rotation**: QR nonces rotate automatically, avoiding manual nonce management.
- **Idempotent operations**: Scans for already-logged classes return existing results instead of retrying the chain.
- **Gas estimation**: The backend estimates gas and adds a safety margin before sending transactions.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Errors and Resolutions

| Symptom | Likely Cause | Resolution |
|---|---|---|
| Class already logged | A workload outcome was already anchored on-chain. | Do not restart the same class; inspect the existing `SessionLog`. |
| Blockchain unavailable | RPC endpoint unreachable or node not running. | Start the local blockchain node and verify the RPC URL. |
| Workload ledger not configured | Contract address or ABI missing. | Deploy the contract and configure the artifact path or address. |
| Invalid substitute token | Wrong purpose, expired, malformed, or wrong redeemer. | Reissue a fresh token from the scheduled professor. |
| Not a workload session | QR scanned belongs to a regular attendance session. | Use the faculty workload session QR, not a generic attendance QR. |
| Session inactive | QR rotated or session ended. | Start a new live session and rescan the updated QR. |

**Section sources**
- [faculty_api.py:66-78](file://backend/app/api/faculty.py#L66-L78)
- [workload_service.py:54-61](file://backend/app/services/workload.py#L54-L61)
- [workload_service.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [substitute_token.py:20-35](file://backend/app/services/substitute_token.py#L20-L35)

## Conclusion
The faculty workload tracking system combines reliable scheduling, live attendance verification, substitute authorization, and immutable blockchain anchoring. Its main strengths are:

- Clear separation between workload credit and actual conduct.
- Deterministic workload outcome derivation from attendance evidence.
- Secure, short-lived substitute tokens with purpose binding.
- One immutable workload record per class on-chain.
- Consistent error shapes and audit-ready session logs.

For future extensions, the system is well positioned to support additional workload policies, such as adjusted credit rules for substitutes, while preserving the immutable anchor provided by `WorkloadLedger`.

[No sources needed since this section summarizes without analyzing specific files]