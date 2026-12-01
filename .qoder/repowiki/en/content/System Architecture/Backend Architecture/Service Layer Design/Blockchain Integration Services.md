# Blockchain Integration Services

<cite>
**Referenced Files in This Document**
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [governance.py](file://backend/app/services/governance.py)
- [workload.py](file://backend/app/services/workload.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [records.py](file://backend/app/api/records.py)
- [governance.py (API)](file://backend/app/api/governance.py)
- [deploy.js](file://contracts/scripts/deploy.js)
- [deploy-attendance.js](file://contracts/scripts/deploy-attendance.js)
- [deploy-workload.js](file://contracts/scripts/deploy-workload.js)
- [deploy-governance.js](file://contracts/scripts/deploy-governance.js)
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
10. [Appendices](#appendices)

## Introduction
This document explains the blockchain integration services for EduLedger, focusing on three core modules:

- **AttendanceLedger**: an immutable anchor for student attendance per session.
- **RecordAuditTrail**: a multi-signature audit trail for academic record changes.
- **WorkloadLedger**: an immutable anchor for faculty workload outcomes.

It also covers the **GovernanceRegistry**, which locks the system root administrative address once and permanently. The backend uses Web3.py to read contracts, sign transactions with a trusted backend signer, and mirror selected state into the application database. Contracts use OpenZeppelin AccessControl where appropriate and define explicit errors, events, and role-based access.

The goal is to make these systems understandable for both developers and non-technical stakeholders while preserving precise implementation details from the repository.

## Project Structure
At a high level, the blockchain integration spans four layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Smart contracts | On-chain rules, roles, events, and immutability guarantees | `AttendanceLedger.sol`, `RecordAuditTrail.sol`, `WorkloadLedger.sol`, `GovernanceRegistry.sol` |
| Deployment scripts | Deploy contracts, grant roles, export ABI + address artifacts | `deploy-attendance.js`, `deploy.js`, `deploy-workload.js`, `deploy-governance.js` |
| Backend services | Web3.py client logic, transaction signing, gas estimation, error mapping | `blockchain.py`, `governance.py`, `workload.py` |
| Backend APIs | HTTP endpoints that orchestrate identity checks, proposals, approvals, and workload anchoring | `attendance.py`, `records.py`, `governance.py` |

```mermaid
graph TB
Client["Frontend / Mobile App"] --> API["Flask API"]
API --> AttendanceService["Attendance Service<br/>blockchain.py"]
API --> RecordsService["Records Service<br/>audit_trail.py (via records.py)"]
API --> WorkloadService["Workload Service<br/>workload.py"]
API --> GovernanceService["Governance Service<br/>governance.py"]
AttendanceService --> Chain["Ethereum Node"]
WorkloadService --> Chain
GovernanceService --> Chain
RecordsService --> Chain
Chain --> Contracts["On-Chain Contracts"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [records.py:56-280](file://backend/app/api/records.py#L56-L280)
- [governance.py (API):42-201](file://backend/app/api/governance.py#L42-L201)
- [blockchain.py:21-139](file://backend/app/services/blockchain.py#L21-L139)
- [workload.py:107-196](file://backend/app/services/workload.py#L107-L196)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

## Core Components
The blockchain layer consists of four contracts and three backend service clients:

| Component | Purpose | Key Roles or Rules | Main Events |
|---|---|---|---|
| `AttendanceLedger` | Anchors one immutable PRESENT record per student+session pair | `BACKEND_ROLE` may call `lockAttendance`; duplicate pairs revert | `AttendanceLocked` |
| `RecordAuditTrail` | Multi-signature proposal workflow for academic record changes | `INSTRUCTOR_ROLE` proposes; `HOD_ROLE` or `EXAM_CONTROLLER_ROLE` approve; threshold is two signatures | `ProposalCreated`, `ProposalSigned`, `RecordUpdated` |
| `WorkloadLedger` | Anchors one immutable workload outcome per scheduled class | `BACKEND_ROLE` calls `logWorkload`; duplicate classes revert | `WorkloadLogged` |
| `GovernanceRegistry` | One-time permanent lock of the system root admin address | Only deployer can call `lockRoot`; lock is irreversible | `RootLocked` |

### Web3.py Implementation Patterns
All three backend service clients follow the same pattern:

1. Load RPC URL from configuration.
2. Create a Web3 provider with a short timeout.
3. Check connectivity before loading contract artifacts.
4. Read ABI and address from deployment artifacts or environment overrides.
5. Build a typed contract instance.
6. For write operations: estimate gas, build transaction, set nonce, chain ID, and gas price, then sign and send via the backend signer.
7. Wait for receipt and map reverts to domain-specific errors.

This pattern appears in:

- `blockchain.py`: AttendanceLedger client.
- `governance.py`: GovernanceRegistry client.
- `workload.py`: WorkloadLedger client.

**Section sources**
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [governance.py:32-68](file://backend/app/services/governance.py#L32-L68)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [workload.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

## Architecture Overview
The system separates concerns between on-chain truth and off-chain convenience:

- **On-chain truth**: Attendance locks, workload logs, proposal states, and governance lock are anchored on Ethereum-compatible chains.
- **Off-chain convenience**: The Flask backend handles identity verification, session management, IPFS evidence references, local mirrors, and user-facing APIs.
- **Role separation**:
  - Backend signer anchors attendance and workload.
  - Instructors propose changes.
  - HOD or Exam Controller approves changes.
  - System Admin bootstrap is protected by a secret plus the one-time on-chain governance lock.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant API as "Flask Attendance API"
participant BC as "Blockchain Service"
participant Chain as "Ethereum Node"
participant Ledger as "AttendanceLedger"
Student->>API : POST /api/v1/attendance/scan
API->>API : Validate token, session, nonce/code, device
API->>BC : isLocked(studentId, sessionId)
BC->>Chain : Call isLocked()
Chain-->>BC : False
API->>BC : lockAttendance(studentId, sessionId)
BC->>Chain : Send signed transaction
Chain->>Ledger : lockAttendance()
Ledger-->>Chain : Emit AttendanceLocked
Chain-->>BC : Receipt
BC-->>API : Transaction hash, block number, timestamp
API-->>Student : Locked response
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [AttendanceLedger.sol:67-84](file://contracts/contracts/AttendanceLedger.sol#L67-L84)

## Detailed Component Analysis

### AttendanceLedger
`AttendanceLedger` implements a zero-proxy attendance anchor. Each student+session pair can be locked exactly once. The backend holds `BACKEND_ROLE` and is the only caller allowed to call `lockAttendance`. If the same pair is submitted again, the contract reverts with `AttendanceAlreadyLocked`.

Key design points:

- **Immutability**: Once locked, the entry cannot be overwritten or removed.
- **No-resubmission guarantee**: Enforced on-chain through a boolean lock mapping.
- **Event anchoring**: `AttendanceLocked` emits the student ID, session ID, and block timestamp.
- **View function**: `isLocked` allows clients to check before submitting a transaction.

```mermaid
flowchart TD
Start(["lockAttendance(studentId, sessionId)"]) --> CheckLocked{"Already locked?"}
CheckLocked --> |Yes| Revert["Revert AttendanceAlreadyLocked"]
CheckLocked --> |No| SetLock["Set _locked[studentId][sessionId] = true"]
SetLock --> Emit["Emit AttendanceLocked"]
Emit --> End(["Return"])
```

**Diagram sources**
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

#### Backend Attendance Flow
The attendance API endpoint performs validation in a fixed order:

1. Verify the short-lived verification token.
2. Resolve and validate the session and rotating nonce or numeric code.
3. Bind the request to the student’s registered device.
4. Check the on-chain lock.
5. Submit the backend-signed transaction.
6. Mirror the check-in locally and emit a live update.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AttendanceAPI as "attendance.py"
participant Blockchain as "blockchain.py"
participant Contract as "AttendanceLedger"
Client->>AttendanceAPI : scan()
AttendanceAPI->>AttendanceAPI : verify_token, session_nonce, device_match
AttendanceAPI->>Blockchain : is_locked(student_id, session_id)
Blockchain->>Contract : isLocked()
Contract-->>Blockchain : bool
AttendanceAPI->>Blockchain : lock_attendance(student_id, session_id)
Blockchain->>Contract : lockAttendance()
Contract-->>Blockchain : Event
Blockchain-->>AttendanceAPI : tx_hash, block_number, locked_at
AttendanceAPI-->>Client : Locked response
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

**Section sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:21-139](file://backend/app/services/blockchain.py#L21-L139)

### RecordAuditTrail
`RecordAuditTrail` implements a multi-signature anti-tamper audit trail. An instructor creates a proposal with supporting evidence referenced by an IPFS CID. The proposer’s signature counts as one signature. A second valid signature from either the HOD or Exam Controller triggers automatic execution and emits `RecordUpdated`.

Key design points:

- **Roles**: `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE`, and `DEFAULT_ADMIN_ROLE`.
- **Threshold**: Two signatures are required.
- **States**: Proposals start as `Pending` and become `Executed` when the threshold is reached.
- **Evidence**: Every executed change includes the IPFS CID of supporting documentation.
- **Errors**: Explicit errors for invalid approvers, missing proposals, already-executed proposals, duplicate signatures, empty fields, and missing IPFS CIDs.

```mermaid
classDiagram
class RecordAuditTrail {
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+uint256 REQUIRED_SIGNATURES
+proposeChange(studentId, field, oldValue, newValue, ipfsCid) uint256
+approve(proposalId) void
+getProposal(proposalId) Proposal
+hasSigned(proposalId, account) bool
+proposalCount() uint256
}
class Proposal {
+uint256 id
+uint256 studentId
+string field
+string oldValue
+string newValue
+string ipfsCid
+address proposer
+ProposalStatus status
+uint8 signatureCount
+uint256 createdAt
+uint256 executedAt
}
RecordAuditTrail --> Proposal : "stores"
```

**Diagram sources**
- [RecordAuditTrail.sol:24-79](file://contracts/contracts/RecordAuditTrail.sol#L24-L79)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

#### Proposal Lifecycle
```mermaid
stateDiagram-v2
[*] --> Pending : "Instructor proposes"
Pending --> Executed : "HOD or Exam Controller approves<br/>signature count reaches threshold"
Executed --> [*]
```

**Diagram sources**
- [RecordAuditTrail.sol:47-66](file://contracts/contracts/RecordAuditTrail.sol#L47-L66)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

#### Backend Records API
The records API exposes:

- `POST /api/v1/records/propose`: Instructor proposes a change.
- `POST /api/v1/records/<id>/approve`: HOD co-signs.
- `GET /api/v1/records/<id>`: Reads the authoritative on-chain proposal.
- `GET /api/v1/records/pending`: Lists locally mirrored pending proposals.

The local `Proposal` table is a fast mirror; the contract remains the source of truth.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant RecordsAPI as "records.py"
participant AuditTrail as "audit_trail.py"
participant Contract as "RecordAuditTrail"
Instructor->>RecordsAPI : propose()
RecordsAPI->>AuditTrail : propose_change(...)
AuditTrail->>Contract : proposeChange(...)
Contract-->>AuditTrail : ProposalCreated event
AuditTrail-->>RecordsAPI : proposal_id, status, tx_hash
RecordsAPI->>RecordsAPI : Upsert local mirror
RecordsAPI-->>Instructor : Created proposal
Note over RecordsAPI,Contract : Approval follows the same flow with approve()
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

**Section sources**
- [RecordAuditTrail.sol:24-277](file://contracts/contracts/RecordAuditTrail.sol#L24-L277)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)

### WorkloadLedger
`WorkloadLedger` anchors one immutable workload outcome per scheduled class. The backend determines whether a class was conducted, conducted with zero students, or unconducted, then writes the final status on-chain.

Key design points:

- **Statuses**: `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, `UNCONDUCTED`.
- **One-entry rule**: Duplicate class IDs revert with `WorkloadAlreadyLogged`.
- **Backend-only writer**: Only `BACKEND_ROLE` can call `logWorkload`.
- **Views**: `getWorkloadLog` returns logged status, professor ID, and timestamp.

```mermaid
flowchart TD
Start(["logWorkload(classId, professorId, status)"]) --> AlreadyLogged{"Already logged?"}
AlreadyLogged --> |Yes| Revert["Revert WorkloadAlreadyLogged"]
AlreadyLogged --> |No| WriteEntry["Write WorkloadLog"]
WriteEntry --> Emit["Emit WorkloadLogged"]
Emit --> End(["Return"])
```

**Diagram sources**
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

#### Workload Outcome Derivation
The workload service derives the final outcome from attendance evidence and session state:

- If any attendance session for the class has at least one check-in, the class is anchored as `CONDUCTED`.
- If sessions were started but no check-ins exist, the class may be anchored as `CONDUCTED_ZERO_STUDENTS`.
- If no sessions were started, the outcome belongs to the unconducted path.

```mermaid
flowchart TD
Start(["ensure_workload_outcome(scheduled_class)"]) --> Cancelled{"Cancelled?"}
Cancelled --> |Yes| ReturnNone["Return None"]
Cancelled --> |No| HasSessionLog{"Existing SessionLog?"}
HasSessionLog --> |Yes| ReturnNone
HasSessionLog --> |No| HasCheckIns{"Any check-ins?"}
HasCheckIns --> |Yes| AnchorConducted["Anchor CONDUCTED"]
HasCheckIns --> |No| ReturnNone
AnchorConducted --> End(["Return SessionLog"])
ReturnNone --> End
```

**Diagram sources**
- [workload.py:295-315](file://backend/app/services/workload.py#L295-L315)

**Section sources**
- [WorkloadLedger.sol:26-143](file://contracts/contracts/WorkloadLedger.sol#L26-L143)
- [workload.py:107-356](file://backend/app/services/workload.py#L107-L356)

### GovernanceRegistry
`GovernanceRegistry` is the one-time bootstrap anchor. It stores the deployer address and locks the system root admin address exactly once. There is no unlock, transfer, or owner override.

Key design points:

- **Deployer-only lock**: Only the deployer can call `lockRoot`.
- **Irreversible**: Once locked, subsequent calls revert with `RootAlreadyLocked`.
- **Zero-address protection**: Locking the zero address reverts with `ZeroRootAddress`.
- **Bootstrap integration**: The backend’s bootstrap endpoint writes the on-chain lock first, then creates the local ADMIN user.

```mermaid
flowchart TD
Start(["lockRoot(newRootAdmin)"]) --> IsDeployer{"Caller is deployer?"}
IsDeployer --> |No| NotDeployer["Revert NotDeployer"]
IsDeployer --> |Yes| AlreadyLocked{"Already locked?"}
AlreadyLocked --> |Yes| RootAlreadyLocked["Revert RootAlreadyLocked"]
AlreadyLocked --> |No| ZeroAddress{"newRootAdmin == zero address?"}
ZeroAddress --> |Yes| ZeroRootAddress["Revert ZeroRootAddress"]
ZeroAddress --> |No| SetState["Set _locked = true<br/>Set _rootAdmin"]
SetState --> Emit["Emit RootLocked"]
Emit --> End(["Return"])
```

**Diagram sources**
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

#### Backend Governance Bootstrap
The governance API exposes:

- `GET /api/v1/governance/status`: Public view of the on-chain root lock and whether an ADMIN exists.
- `POST /api/v1/auth/bootstrap/admin`: One-time bootstrap using a shared secret and on-chain lock.

```mermaid
sequenceDiagram
participant Admin as "System Admin"
participant GovernanceAPI as "governance.py (API)"
participant GovernanceService as "governance.py (service)"
participant Registry as "GovernanceRegistry"
Admin->>GovernanceAPI : bootstrap_admin()
GovernanceAPI->>GovernanceAPI : Validate secret, email, existing user
GovernanceAPI->>GovernanceService : root_status()
GovernanceService->>Registry : isLocked(), rootAdmin()
Registry-->>GovernanceService : unlocked
GovernanceAPI->>GovernanceService : lock_root(admin_address)
GovernanceService->>Registry : lockRoot(admin_address)
Registry-->>GovernanceService : RootLocked event
GovernanceService-->>GovernanceAPI : receipt
GovernanceAPI->>GovernanceAPI : Create or reuse ADMIN user
GovernanceAPI-->>Admin : Bootstrapped response
```

**Diagram sources**
- [governance.py (API):72-201](file://backend/app/api/governance.py#L72-L201)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [GovernanceRegistry.sol:24-112](file://contracts/contracts/GovernanceRegistry.sol#L24-L112)
- [governance.py (API):1-201](file://backend/app/api/governance.py#L1-L201)
- [governance.py:1-182](file://backend/app/services/governance.py#L1-L182)

## Dependency Analysis
The contracts depend on OpenZeppelin AccessControl where role-based access is needed. The backend depends on Web3.py and deployment artifacts. The APIs depend on services, which in turn depend on contracts.

```mermaid
graph LR
AttendanceAPI["attendance.py"] --> BlockchainService["blockchain.py"]
RecordsAPI["records.py"] --> AuditTrailService["audit_trail.py"]
WorkloadAPI["session/workload endpoints"] --> WorkloadService["workload.py"]
GovernanceAPI["governance.py (API)"] --> GovernanceService["governance.py (service)"]
BlockchainService --> AttendanceLedger["AttendanceLedger.sol"]
WorkloadService --> WorkloadLedger["WorkloadLedger.sol"]
GovernanceService --> GovernanceRegistry["GovernanceRegistry.sol"]
AuditTrailService --> RecordAuditTrail["RecordAuditTrail.sol"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [records.py:56-280](file://backend/app/api/records.py#L56-L280)
- [workload.py:107-356](file://backend/app/services/workload.py#L107-L356)
- [governance.py (API):42-201](file://backend/app/api/governance.py#L42-L201)
- [blockchain.py:21-139](file://backend/app/services/blockchain.py#L21-L139)
- [workload.py:54-196](file://backend/app/services/workload.py#L54-L196)
- [governance.py:32-181](file://backend/app/services/governance.py#L32-L181)

**Section sources**
- [AttendanceLedger.sol:4-101](file://contracts/contracts/AttendanceLedger.sol#L4-L101)
- [RecordAuditTrail.sol:4-277](file://contracts/contracts/RecordAuditTrail.sol#L4-L277)
- [WorkloadLedger.sol:4-143](file://contracts/contracts/WorkloadLedger.sol#L4-L143)
- [GovernanceRegistry.sol:1-112](file://contracts/contracts/GovernanceRegistry.sol#L1-L112)

## Performance Considerations
Several patterns in this codebase affect performance under high-frequency operations:

| Area | Current Behavior | Implication | Optimization Opportunity |
|---|---|---|---|
| Provider creation | Each service method creates a new Web3 provider and connects to the node. | Extra connection overhead per call. | Reuse a single provider per process or per request scope. |
| Gas estimation | Transactions estimate gas and add a buffer plus a fixed extra amount. | Reduces reverts due to underestimated gas but increases cost. | Use dynamic buffers based on historical receipts or network conditions. |
| Nonce handling | Nonce is fetched immediately before building each transaction. | Safe against stale nonces but adds an extra RPC call. | Maintain a nonce manager if batching or parallel signing is introduced. |
| Event subscription | No persistent event listener is implemented in the analyzed files. | Clients must poll or rely on immediate responses. | Add WebSocket or long-lived listeners for `AttendanceLocked`, `RecordUpdated`, `WorkloadLogged`, and `RootLocked`. |
| Local mirroring | Some state is mirrored locally for fast queries. | Improves dashboard performance but introduces sync complexity. | Keep the contract as source of truth and refresh mirrors after confirmed receipts. |
| Timeout behavior | Provider requests use a short timeout. | Fast failure detection but may fail under transient load. | Add retry logic with exponential backoff for read-heavy paths. |

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Blockchain Errors and Responses

| Error Code | Where It Appears | Meaning | Typical Fix |
|---|---|---|---|
| `blockchain_unavailable` | `blockchain.py`, `governance.py`, `workload.py` | Cannot reach the Ethereum node. | Start the Hardhat node, verify RPC URL, check proxy/firewall. |
| `blockchain_not_configured` | `blockchain.py` | AttendanceLedger address or ABI is missing. | Run `npm run deploy:attendance` or set the contract artifact path. |
| `attendance_already_locked` | `blockchain.py`, `attendance.py` | Student+session pair is already locked. | Do not resubmit; treat as success or return existing anchor. |
| `workload_ledger_not_configured` | `workload.py` | WorkloadLedger address or ABI is missing. | Run `npm run deploy:workload` or set the artifact path. |
| `workload_already_logged` | `workload.py` | Class workload is already logged. | Treat as idempotent; do not overwrite. |
| `root_already_locked` | `governance.py (API)` | System root is already locked. | Skip bootstrap; inspect current root admin. |
| `invalid_root_address` | `governance.py (service)` | Root address is invalid or zero. | Provide a valid non-zero Ethereum address. |
| `not_deployer` | `governance.py (service)` | Backend signer is not the registry deployer. | Configure `BACKEND_SIGNER_PRIVATE_KEY` to match the deployer. |

### Transaction Signing Failures
When signing fails, the backend maps exceptions to structured errors:

- Network failures become `blockchain_unavailable`.
- Contract reverts are parsed for known error names such as `AttendanceAlreadyLocked`, `WorkloadAlreadyLogged`, `RootAlreadyLocked`, `NotDeployer`, and `ZeroRootAddress`.
- Receipt status is checked; a failed receipt becomes a generic `blockchain_error`.

```mermaid
flowchart TD
Start(["Send signed transaction"]) --> WaitReceipt["Wait for receipt"]
WaitReceipt --> ReceiptOK{"receipt.status == 1?"}
ReceiptOK --> |No| MapError["Map exception or receipt failure"]
ReceiptOK --> |Yes| ExtractBlock["Read block timestamp"]
ExtractBlock --> ReturnResult["Return tx_hash, block_number, timestamp"]
MapError --> ReturnError["Raise BlockchainError / WorkloadError / GovernanceError"]
```

**Diagram sources**
- [blockchain.py:96-139](file://backend/app/services/blockchain.py#L96-L139)
- [workload.py:126-171](file://backend/app/services/workload.py#L126-L171)
- [governance.py:131-181](file://backend/app/services/governance.py#L131-L181)

### Event Subscription Gaps
The analyzed backend services do not implement persistent event listeners. This means:

- Real-time dashboards may need polling or additional WebSocket infrastructure.
- Off-chain mirrors should be refreshed after successful receipts rather than relying solely on event streams.
- Monitoring tools should watch the relevant events directly on-chain for audit purposes.

[No sources needed since this section provides general guidance]

## Conclusion
EduLedger’s blockchain integration combines immutable on-chain anchors with flexible off-chain workflows:

- **AttendanceLedger** prevents duplicate attendance submissions.
- **RecordAuditTrail** enforces multi-signature approval for academic record changes.
- **WorkloadLedger** anchors faculty workload outcomes derived from attendance evidence.
- **GovernanceRegistry** makes the system root initialization permanent and verifiable.

The backend uses consistent Web3.py patterns for connectivity, artifact loading, gas estimation, transaction signing, and error mapping. For production-scale operations, consider adding persistent event subscriptions, connection pooling, robust retry logic, and clearer monitoring around gas usage and node health.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Practical Deployment Examples

#### Deploy AttendanceLedger
Run the attendance deployment script from the contracts directory. The script deploys `AttendanceLedger`, grants `BACKEND_ROLE` to the deployer, and exports the address and ABI.

**Section sources**
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)
- [AttendanceLedger.sol:57-61](file://contracts/contracts/AttendanceLedger.sol#L57-L61)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

#### Deploy RecordAuditTrail
Run the audit trail deployment script. It deploys `RecordAuditTrail`, grants `INSTRUCTOR_ROLE`, `HOD_ROLE`, and `EXAM_CONTROLLER_ROLE` to seeded accounts, and exports the artifact.

**Section sources**
- [deploy.js:1-100](file://contracts/scripts/deploy.js#L1-L100)
- [RecordAuditTrail.sol:149-153](file://contracts/contracts/RecordAuditTrail.sol#L149-L153)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

#### Deploy WorkloadLedger
Run the workload deployment script. It deploys `WorkloadLedger`, grants `BACKEND_ROLE` to the deployer, and exports the artifact.

**Section sources**
- [deploy-workload.js:1-81](file://contracts/scripts/deploy-workload.js#L1-L81)
- [WorkloadLedger.sol:82-86](file://contracts/contracts/WorkloadLedger.sol#L82-L86)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

#### Deploy GovernanceRegistry
Run the governance deployment script. It deploys `GovernanceRegistry` unlocked and prints the deployer-only lock information. The actual root lock happens through the backend bootstrap endpoint.

**Section sources**
- [deploy-governance.js:1-86](file://contracts/scripts/deploy-governance.js#L1-L86)
- [GovernanceRegistry.sol:64-66](file://contracts/contracts/GovernanceRegistry.sol#L64-L66)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

### Executing Transactions

#### Lock Attendance
1. Verify student identity and obtain a short-lived verification token.
2. Submit `/api/v1/attendance/scan` with the token, device ID, session ID, and nonce or numeric code.
3. The backend checks `isLocked`, signs `lockAttendance`, and returns the transaction hash.

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

#### Approve a Record Change
1. Instructor proposes a change via `/api/v1/records/propose`.
2. HOD approves via `/api/v1/records/<id>/approve`.
3. When the signature threshold is reached, `RecordUpdated` is emitted.

**Section sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

#### Anchor Workload
1. Determine the workload outcome from attendance evidence.
2. Call the workload service to log the final status.
3. The backend writes the on-chain entry and mirrors it locally.

**Section sources**
- [workload.py:199-222](file://backend/app/services/workload.py#L199-L222)
- [workload.py:295-356](file://backend/app/services/workload.py#L295-L356)

#### Bootstrap System Admin
1. Call `/api/v1/auth/bootstrap/admin` with the bootstrap secret, admin details, and root address.
2. The backend verifies the secret and institutional email.
3. The backend locks the root on-chain, then creates or reuses the ADMIN user.

**Section sources**
- [governance.py (API):72-201](file://backend/app/api/governance.py#L72-L201)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)

### Monitoring Blockchain Events
Recommended events to monitor:

| Contract | Event | Meaning |
|---|---|---|
| `AttendanceLedger` | `AttendanceLocked` | Student attendance anchored for a session. |
| `RecordAuditTrail` | `ProposalCreated` | New record-change proposal. |
| `RecordAuditTrail` | `ProposalSigned` | Signature collected for a proposal. |
| `RecordAuditTrail` | `RecordUpdated` | Proposal executed and record change anchored. |
| `WorkloadLedger` | `WorkloadLogged` | Final workload outcome anchored for a class. |
| `GovernanceRegistry` | `RootLocked` | System root admin address permanently locked. |

[No sources needed since this section provides general guidance]