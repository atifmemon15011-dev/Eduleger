# Blockchain Integration

<cite>
**Referenced Files in This Document**   
- [blockchain.py](file://backend/app/services/blockchain.py)
- [ipfs.py](file://backend/app/services/ipfs.py)
- [governance.py](file://backend/app/services/governance.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [workload.py](file://backend/app/services/workload.py)
- [ipfs_api.py](file://backend/app/api/ipfs.py)
- [governance_api.py](file://backend/app/api/governance.py)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [accounts.json](file://contracts/deployed/accounts.json)
- [hardhat.config.js](file://contracts/hardhat.config.js)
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
This document describes the blockchain integration layer for the EduLedger platform. The backend uses Web3.py to interact with Solidity smart contracts deployed on a local Hardhat network, while IPFS is used for decentralized evidence storage. The system combines:

- A zero-proxy attendance anchor that prevents resubmission of student attendance.
- A multi-signature audit trail where record changes require an instructor proposal plus one approver signature.
- A permanent governance registry that locks the system root administrative address once.
- An immutable faculty workload ledger anchored by the trusted backend signer.
- CID-based evidence management through a local IPFS daemon with a Web3.Storage fallback.

The design emphasizes immutability, role-based access control, clear error codes, and deterministic anchoring of critical academic records.

## Project Structure
The blockchain integration spans three layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Smart contracts | On-chain state, roles, events, and errors | `AttendanceLedger.sol`, `RecordAuditTrail.sol`, `GovernanceRegistry.sol`, `EduLedgerRoles.sol`, `WorkloadLedger.sol` |
| Backend services | Web3.py clients, transaction signing, IPFS uploads, governance bootstrap | `blockchain.py`, `audit_trail.py`, `workload.py`, `ipfs.py`, `governance.py` |
| API endpoints | HTTP entry points exposing chain writes and IPFS uploads | `governance_api.py`, `ipfs_api.py` |

```mermaid
graph TB
Client["HTTP Client"] --> API_IPFS["IPFS API<br/>POST /api/v1/ipfs/upload"]
Client --> API_Gov["Governance API<br/>GET /api/v1/governance/status<br/>POST /api/v1/auth/bootstrap/admin"]
Client --> InternalServices["Internal Services"]
subgraph "Backend"
API_IPFS --> Svc_IPFS["services/ipfs.py"]
API_Gov --> Svc_Gov["services/governance.py"]
InternalServices --> Svc_Blockchain["services/blockchain.py"]
InternalServices --> Svc_Audit["services/audit_trail.py"]
InternalServices --> Svc_Workload["services/workload.py"]
end
subgraph "Blockchain"
Contract_Att["AttendanceLedger.sol"]
Contract_Audit["RecordAuditTrail.sol"]
Contract_Gov["GovernanceRegistry.sol"]
Contract_Workload["WorkloadLedger.sol"]
Contract_Roles["EduLedgerRoles.sol"]
end
Svc_IPFS --> IPFS["Local Kubo or Web3.Storage"]
Svc_Blockchain --> Contract_Att
Svc_Audit --> Contract_Audit
Svc_Gov --> Contract_Gov
Svc_Workload --> Contract_Workload
Contract_Att -.-> Contract_Roles
Contract_Audit -.-> Contract_Roles
Contract_Workload -.-> Contract_Roles
```

**Diagram sources**
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [governance_api.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [audit_trail.py:72-108](file://backend/app/services/audit_trail.py#L72-L108)
- [workload.py:107-136](file://backend/app/services/workload.py#L107-L136)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)
- [RecordAuditTrail.sol:24-276](file://contracts/contracts/RecordAuditTrail.sol#L24-L276)
- [GovernanceRegistry.sol:24-111](file://contracts/contracts/GovernanceRegistry.sol#L24-L111)
- [WorkloadLedger.sol:26-142](file://contracts/contracts/WorkloadLedger.sol#L26-L142)
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

**Section sources**
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [governance.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [workload.py:1-136](file://backend/app/services/workload.py#L1-L136)
- [ipfs_api.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [governance_api.py:1-201](file://backend/app/api/governance.py#L1-L201)

## Core Components
The integration has five core components:

| Component | Purpose | Blockchain Interaction | Storage |
|---|---|---|---|
| Attendance anchor | Prevents duplicate attendance per student+session | `isLocked()`, `lockAttendance()` | `AttendanceLedger.sol` |
| Multi-sig audit trail | Propose and approve academic record changes | `proposeChange()`, `approve()`, `getProposal()` | `RecordAuditTrail.sol` |
| Governance registry | One-time lock of the system root admin | `isLocked()`, `rootAdmin()`, `lockRoot()` | `GovernanceRegistry.sol` |
| Workload ledger | Anchor final class outcome per scheduled class | `logWorkload()`, `getWorkloadLog()` | `WorkloadLedger.sol` |
| IPFS evidence client | Pin justification documents and return CIDs | None directly; CIDs are later anchored on-chain | Local Kubo or Web3.Storage |

**Section sources**
- [AttendanceLedger.sol:6-101](file://contracts/contracts/AttendanceLedger.sol#L6-L101)
- [RecordAuditTrail.sol:6-276](file://contracts/contracts/RecordAuditTrail.sol#L6-L276)
- [GovernanceRegistry.sol:4-111](file://contracts/contracts/GovernanceRegistry.sol#L4-L111)
- [WorkloadLedger.sol:6-142](file://contracts/contracts/WorkloadLedger.sol#L6-L142)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)

## Architecture Overview
At runtime, the backend acts as a controlled bridge between application workflows and immutable on-chain state:

1. **Configuration and connection**: Each service loads the RPC URL, contract ABI, and contract address from Flask configuration or generated deployment artifacts.
2. **Read-only calls**: View functions such as `isLocked()` and `rootAdmin()` are executed without transactions.
3. **Transaction signing**: Write functions are built, gas-estimated, signed by a configured private key, sent, and waited on via receipt polling.
4. **Event decoding**: Successful transactions decode emitted events to extract IDs, timestamps, and execution results.
5. **Error mapping**: Revert reasons and infrastructure failures are converted into machine-readable error codes.
6. **IPFS fallback**: Evidence files are first uploaded to a local IPFS daemon; if unreachable, they fall back to Web3.Storage.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant Service as "Web3 Service"
participant Node as "Hardhat RPC"
participant Contract as "Solidity Contract"
participant IPFS as "IPFS Daemon or Web3.Storage"
Client->>API : "Request requiring blockchain action"
API->>Service : "Call service function"
Service->>Node : "Connect and load ABI/address"
alt "View call"
Service->>Contract : "Call view function"
Contract-->>Service : "Return value"
Service-->>API : "Normalized result"
else "Write call"
Service->>Contract : "Estimate gas"
Service->>Service : "Build + sign transaction"
Service->>Node : "Send raw transaction"
Node-->>Service : "Receipt"
Service->>Contract : "Decode events"
Service-->>API : "Chain result"
end
Client->>API : "Upload evidence document"
API->>IPFS : "Multipart upload"
IPFS-->>API : "CID"
API-->>Client : "CID + gateway URL"
```

**Diagram sources**
- [blockchain.py:35-139](file://backend/app/services/blockchain.py#L35-L139)
- [audit_trail.py:72-201](file://backend/app/services/audit_trail.py#L72-L201)
- [governance.py:32-181](file://backend/app/services/governance.py#L32-L181)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)

## Detailed Component Analysis

### Attendance Ledger Integration
The attendance anchor enforces a no-resubmission rule: each student+session pair can be locked exactly once.

#### Contract Design
- Uses OpenZeppelin `AccessControl`.
- Grants `BACKEND_ROLE` to the trusted backend signer.
- Emits `AttendanceLocked` when a PRESENT record is anchored.
- Reverts with `AttendanceAlreadyLocked` on duplicate attempts.

```mermaid
classDiagram
class AttendanceLedger {
+bytes32 BACKEND_ROLE
-mapping studentId_to_sessionId_to_bool _locked
+constructor(admin)
+lockAttendance(studentId, sessionId)
+isLocked(studentId, sessionId) bool
<<event>> AttendanceLocked
<<error>> AttendanceAlreadyLocked
}
```

**Diagram sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)

#### Backend Client
- Loads the contract artifact and connects to the Hardhat RPC.
- Reads `isLocked()` before writing to avoid unnecessary transactions.
- Signs `lockAttendance()` using `BACKEND_SIGNER_PRIVATE_KEY`.
- Estimates gas, adds a safety margin, and waits for the receipt.
- Maps reverts to `attendance_already_locked` or generic `blockchain_error`.

```mermaid
flowchart TD
Start(["lock_attendance"]) --> Load["Load W3 + contract"]
Load --> Signer["Create signer from private key"]
Signer --> Estimate["Estimate gas for lockAttendance"]
Estimate --> Build["Build transaction with nonce, chainId, gasPrice"]
Build --> Sign["Sign transaction"]
Sign --> Send["Send raw transaction"]
Send --> Wait["Wait for receipt"]
Wait --> Status{"Receipt status == 1?"}
Status --> |No| Error["Raise BlockchainError"]
Status --> |Yes| Block["Read block timestamp"]
Block --> Return(["Return hash, blockNumber, lockedAt, signer"])
```

**Diagram sources**
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

**Section sources**
- [AttendanceLedger.sol:6-101](file://contracts/contracts/AttendanceLedger.sol#L6-L101)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)

### Multi-Signature Audit Trail Integration
The audit trail implements a two-signature workflow: an instructor proposes a change, and an HOD or Exam Controller approves it. Once the threshold is reached, the proposal executes and emits an immutable `RecordUpdated` event.

#### Contract Design
- Roles: `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE`.
- Proposal lifecycle: `Pending` → `Executed`.
- Requires `REQUIRED_SIGNATURES = 2`.
- Stores IPFS CID alongside the proposed field change.
- Emits `ProposalCreated`, `ProposalSigned`, and `RecordUpdated`.

```mermaid
stateDiagram-v2
[*] --> Pending : "proposeChange()"
Pending --> Executed : "approve() reaches REQUIRED_SIGNATURES"
Executed --> [*]
```

**Diagram sources**
- [RecordAuditTrail.sol:47-66](file://contracts/contracts/RecordAuditTrail.sol#L47-L66)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)

#### Backend Client
- Uses role-specific private keys: instructor for proposals, HOD or exam controller for approvals.
- Decodes custom Solidity errors into structured `AuditTrailError` codes.
- Normalizes struct returns from `getProposal()` across tuple and mapping encodings.
- Returns decoded events and normalized proposal state.

```mermaid
sequenceDiagram
participant Instructor as "Instructor Signer"
participant Approver as "HOD/Exam Controller Signer"
participant Service as "audit_trail.py"
participant Contract as "RecordAuditTrail.sol"
Instructor->>Service : "propose_change(studentId, field, oldValue, newValue, ipfsCid)"
Service->>Contract : "proposeChange(...)"
Contract-->>Service : "ProposalCreated + ProposalSigned"
Service-->>Instructor : "proposal_id, transaction_hash, proposal"
Approver->>Service : "approve_proposal(proposalId, role)"
Service->>Contract : "approve(proposalId)"
Contract-->>Service : "ProposalSigned (+ RecordUpdated if threshold reached)"
Service-->>Approver : "status, signatureCount, executedAt, event"
```

**Diagram sources**
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)

**Section sources**
- [RecordAuditTrail.sol:6-276](file://contracts/contracts/RecordAuditTrail.sol#L6-L276)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

### Governance Registry Integration
The governance registry is a one-shot initialization contract. It stores the deployer address and allows only the deployer to lock the system root administrative address. After locking, no unlock or transfer exists.

#### Contract Design
- Immutable `deployer`.
- Private `_rootAdmin` and `_locked`.
- Errors: `NotDeployer`, `RootAlreadyLocked`, `ZeroRootAddress`.
- Events: `RootLocked`.

```mermaid
classDiagram
class GovernanceRegistry {
+address deployer
-address _rootAdmin
-bool _locked
+constructor()
+lockRoot(newRootAdmin)
+rootAdmin() address
+isLocked() bool
<<event>> RootLocked
<<error>> NotDeployer
<<error>> RootAlreadyLocked
<<error>> ZeroRootAddress
}
```

**Diagram sources**
- [GovernanceRegistry.sol:24-111](file://contracts/contracts/GovernanceRegistry.sol#L24-L111)

#### Backend Client and API
- `lock_root()` validates the candidate address and signs the transaction with the backend signer.
- The API endpoint `/api/v1/auth/bootstrap/admin` performs shared-secret validation, email domain checks, on-chain lock, then database creation.
- Chain-first semantics ensure the contract is the authority for one-time bootstrap.

```mermaid
sequenceDiagram
participant Admin as "System Admin Bootstrap Caller"
participant API as "governance_api.py"
participant Service as "governance.py"
participant Contract as "GovernanceRegistry.sol"
Admin->>API : "POST /auth/bootstrap/admin"
API->>API : "Validate bootstrap_secret + email"
API->>Service : "root_status()"
Service->>Contract : "isLocked(), rootAdmin()"
Contract-->>Service : "locked, rootAdmin"
alt "Already locked"
Service-->>API : "BlockchainError"
API-->>Admin : "409 root_already_locked"
else "Unlock path"
API->>Service : "lock_root(ADMIN_ROOT_ADDRESS)"
Service->>Contract : "lockRoot(address)"
Contract-->>Service : "RootLocked"
Service-->>API : "receipt"
API->>API : "Create ADMIN user"
API-->>Admin : "201 with transactionHash"
end
```

**Diagram sources**
- [governance_api.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [GovernanceRegistry.sol:4-111](file://contracts/contracts/GovernanceRegistry.sol#L4-L111)
- [governance.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [governance_api.py:1-201](file://backend/app/api/governance.py#L1-L201)

### Workload Ledger Integration
The workload ledger anchors the final outcome of a scheduled class. Like attendance, it enforces one immutable entry per class.

#### Contract Design
- `BACKEND_ROLE` controls `logWorkload()`.
- `WorkloadStatus`: `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, `UNCONDUCTED`.
- Emits `WorkloadLogged`.
- Reverts with `WorkloadAlreadyLogged` on duplicates.

```mermaid
classDiagram
class WorkloadLedger {
+bytes32 BACKEND_ROLE
+enum WorkloadStatus
-mapping classId_to_WorkloadLog _logs
-mapping classId_to_bool _logged
+constructor(admin)
+logWorkload(classId, professorId, status)
+getWorkloadLog(classId) (logged, status, professorId, timestamp)
<<event>> WorkloadLogged
<<error>> WorkloadAlreadyLogged
}
```

**Diagram sources**
- [WorkloadLedger.sol:26-142](file://contracts/contracts/WorkloadLedger.sol#L26-L142)

#### Backend Client
- Validates workload status against a status index.
- Signs `logWorkload()` with the backend signer.
- Returns transaction hash, block number, and timestamp.

**Section sources**
- [WorkloadLedger.sol:6-142](file://contracts/contracts/WorkloadLedger.sol#L6-L142)
- [workload.py:1-136](file://backend/app/services/workload.py#L1-L136)

### IPFS Integration and CID-Based Evidence Management
Evidence documents are pinned to IPFS before their CID is referenced by on-chain proposals.

#### Upload Strategy
- Primary target: local Kubo daemon at `IPFS_API_URL`.
- Fallback: Web3.Storage free tier with `WEB3_STORAGE_TOKEN`.
- API endpoint accepts multipart form data with allowed file types and a 10 MB limit.
- Returns both the CID and a public gateway URL.

```mermaid
flowchart TD
Start(["upload_to_ipfs(file_bytes, filename)"]) --> TryLocal["Try local Kubo daemon"]
TryLocal --> LocalOK{"Local success?"}
LocalOK --> |Yes| ReturnCID["Return CID"]
LocalOK --> |No| CheckReachable{"Is failure 'daemon_unreachable'?"}
CheckReachable --> |No| RaiseLocal["Raise IPFSUploadError"]
CheckReachable --> |Yes| TryWeb3["Try Web3.Storage upload"]
TryWeb3 --> Web3OK{"Web3.Storage success?"}
Web3OK --> |Yes| ReturnCID
Web3OK --> |No| Combine["Raise combined 'ipfs_upload_failed' error"]
```

**Diagram sources**
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

#### API Endpoint
- Validates file presence, extension, MIME type, and size.
- Calls `upload_to_ipfs`.
- Converts `IPFSUploadError` into a standardized API error response.

**Section sources**
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [ipfs_api.py:1-84](file://backend/app/api/ipfs.py#L1-L84)

### Role-Based Access Control Patterns
Role management follows consistent patterns across contracts:

| Contract | Roles | Access Pattern |
|---|---|---|
| `AttendanceLedger` | `BACKEND_ROLE`, `DEFAULT_ADMIN_ROLE` | Only backend signer can anchor attendance |
| `RecordAuditTrail` | `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE`, `DEFAULT_ADMIN_ROLE` | Instructors propose; HOD/Exam Controller approve |
| `WorkloadLedger` | `BACKEND_ROLE`, `DEFAULT_ADMIN_ROLE` | Only backend signer can log workload |
| `EduLedgerRoles` | `ADMIN_ROLE`, `STUDENT_ROLE`, `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE` | Shared role registry for platform actors |

```mermaid
classDiagram
class EduLedgerRoles {
+bytes32 ADMIN_ROLE
+bytes32 STUDENT_ROLE
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+registerRole(account, role)
+revokeRoleFrom(account, role)
+isKnownActor(account) bool
}
class AttendanceLedger {
+bytes32 BACKEND_ROLE
}
class RecordAuditTrail {
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
}
class WorkloadLedger {
+bytes32 BACKEND_ROLE
}
AttendanceLedger --> EduLedgerRoles : "uses role identifiers"
RecordAuditTrail --> EduLedgerRoles : "uses role identifiers"
WorkloadLedger --> EduLedgerRoles : "uses role identifiers"
```

**Diagram sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)
- [AttendanceLedger.sol:27-28](file://contracts/contracts/AttendanceLedger.sol#L27-L28)
- [RecordAuditTrail.sol:29-36](file://contracts/contracts/RecordAuditTrail.sol#L29-L36)
- [WorkloadLedger.sol:31-32](file://contracts/contracts/WorkloadLedger.sol#L31-L32)

**Section sources**
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [AttendanceLedger.sol:22-28](file://contracts/contracts/AttendanceLedger.sol#L22-L28)
- [RecordAuditTrail.sol:29-36](file://contracts/contracts/RecordAuditTrail.sol#L29-L36)
- [WorkloadLedger.sol:31-32](file://contracts/contracts/WorkloadLedger.sol#L31-L32)

### Audit Trail Anchoring Mechanisms
The audit trail anchors academic integrity through three mechanisms:

1. **Evidence anchoring**: IPFS CID is required during proposal creation.
2. **Signature anchoring**: Each valid signature increments `signatureCount`; proposer starts at one.
3. **Execution anchoring**: When `REQUIRED_SIGNATURES` is reached, `RecordUpdated` is emitted with field, values, timestamp, and CID.

```mermaid
flowchart TD
Start(["Academic record change needed"]) --> Evidence["Pin evidence to IPFS"]
Evidence --> Proposal["Instructor proposes change with CID"]
Proposal --> Approval["HOD or Exam Controller approves"]
Approval --> Threshold{"signatureCount >= REQUIRED_SIGNATURES?"}
Threshold --> |No| Pending["Proposal remains Pending"]
Threshold --> |Yes| Execute["Emit RecordUpdated"]
Execute --> Immutable["Immutable on-chain audit anchor"]
```

**Diagram sources**
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)

**Section sources**
- [RecordAuditTrail.sol:6-276](file://contracts/contracts/RecordAuditTrail.sol#L6-L276)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

## Dependency Analysis
The backend services depend on:

- Flask configuration for RPC URLs, contract addresses, private keys, and feature flags.
- Generated deployment artifacts under `contracts/deployed`.
- Hardhat network configuration for local development.
- External services: local IPFS daemon and optional Web3.Storage.

```mermaid
graph LR
Config["Flask Config"] --> Blockchain["blockchain.py"]
Config --> Governance["governance.py"]
Config --> AuditTrail["audit_trail.py"]
Config --> Workload["workload.py"]
Config --> IPFSService["ipfs.py"]
Artifacts["deployed/*.json"] --> Blockchain
Artifacts --> Governance
Artifacts --> AuditTrail
Artifacts --> Workload
Hardhat["hardhat.config.js"] --> Network["Local Hardhat Network"]
Blockchain --> Network
Governance --> Network
AuditTrail --> Network
Workload --> Network
IPFSService --> Kubo["Local Kubo Daemon"]
IPFSService --> Web3Storage["Web3.Storage"]
```

**Diagram sources**
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)
- [governance.py:27-68](file://backend/app/services/governance.py#L27-L68)
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [workload.py:107-136](file://backend/app/services/workload.py#L107-L136)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)
- [hardhat.config.js:7-29](file://contracts/hardhat.config.js#L7-L29)

**Section sources**
- [hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [accounts.json:1-35](file://contracts/deployed/accounts.json#L1-L35)

## Performance Considerations
The current implementation includes several performance-related behaviors:

| Area | Current Behavior | Implication |
|---|---|---|
| RPC timeout | Web3 provider uses a short request timeout | Reduces hanging connections but may fail under slow networks |
| Gas estimation | Contracts estimate gas and add a multiplier plus fixed buffer | Improves reliability at the cost of slightly higher gas usage |
| Receipt waiting | Transactions wait up to 30 seconds for receipts | Protects against indefinite hangs but can delay responses |
| IPFS timeouts | Local daemon uses shorter connect/read timeouts; Web3.Storage uses longer timeouts | Balances responsiveness with resilience |
| Read calls | View functions are called before writes | Avoids unnecessary transactions and reduces chain load |

Recommendations:

- Cache contract instances within request scopes to avoid repeated artifact loading.
- Implement retry logic with exponential backoff for transient RPC failures.
- Monitor gas price trends and consider dynamic gas pricing strategies.
- Add metrics around transaction success rate, receipt wait time, and IPFS upload latency.
- Consider batching multiple independent operations off-chain before anchoring aggregate hashes on-chain.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Blockchain Unavailable
**Symptoms**:
- `blockchain_unavailable` errors.
- Health checks report missing blockchain dependencies.

**Likely causes**:
- Hardhat node not running.
- Incorrect `HARDHAT_RPC_URL`.
- Proxy or firewall blocking localhost RPC.

**Resolution**:
- Start the local Hardhat node.
- Verify `http://127.0.0.1:8545` responds.
- Confirm `CHAIN_ID` matches the deployed network.

**Section sources**
- [blockchain.py:35-49](file://backend/app/services/blockchain.py#L35-L49)
- [governance.py:32-46](file://backend/app/services/governance.py#L32-L46)
- [audit_trail.py:72-86](file://backend/app/services/audit_trail.py#L72-L86)

### Contract Not Configured
**Symptoms**:
- `blockchain_not_configured` or module-specific not-configured errors.
- Missing contract address or ABI.

**Likely causes**:
- Deployment artifacts not generated.
- Contract address not set in configuration.

**Resolution**:
- Run the appropriate deployment script.
- Set the contract address environment variable.
- Ensure `contracts/deployed/*.json` exists.

**Section sources**
- [blockchain.py:51-68](file://backend/app/services/blockchain.py#L51-L68)
- [governance.py:48-65](file://backend/app/services/governance.py#L48-L65)
- [audit_trail.py:88-105](file://backend/app/services/audit_trail.py#L88-L105)

### Duplicate Attendance or Workload
**Symptoms**:
- `attendance_already_locked`.
- `root_already_locked`.
- Generic revert indicating already logged state.

**Likely causes**:
- Race condition between pre-check and transaction.
- Retry of the same operation.

**Resolution**:
- Treat these as idempotent failures.
- Do not retry blindly.
- Use the returned chain metadata to reconcile state.

**Section sources**
- [blockchain.py:112-130](file://backend/app/services/blockchain.py#L112-L130)
- [governance.py:147-171](file://backend/app/services/governance.py#L147-L171)

### Invalid Role or Unauthorized Call
**Symptoms**:
- `not_instructor`, `not_an_approver`, or AccessControl errors.

**Likely causes**:
- Wrong private key configured for the role.
- Account lacks required role on-chain.

**Resolution**:
- Verify the correct signer private key is loaded.
- Grant roles through the admin account.
- Confirm the deployed accounts match expectations.

**Section sources**
- [audit_trail.py:118-133](file://backend/app/services/audit_trail.py#L118-L133)
- [accounts.json:7-33](file://contracts/deployed/accounts.json#L7-L33)

### IPFS Upload Failures
**Symptoms**:
- `ipfs_daemon_unreachable`.
- `web3_storage_unauthorized`.
- `ipfs_upload_failed`.

**Likely causes**:
- Local IPFS daemon not running.
- Missing or invalid `WEB3_STORAGE_TOKEN`.
- File type or size policy violation.

**Resolution**:
- Start the local IPFS daemon.
- Configure `WEB3_STORAGE_TOKEN`.
- Validate file extension and size before upload.

**Section sources**
- [ipfs.py:37-119](file://backend/app/services/ipfs.py#L37-L119)
- [ipfs_api.py:41-81](file://backend/app/api/ipfs.py#L41-L81)

## Conclusion
The EduLedger blockchain integration layer provides a robust foundation for immutable academic records. The backend uses Web3.py to interact with Solidity contracts, enforcing strict role-based access, one-time governance initialization, and multi-signature approval workflows. IPFS integration ensures evidence is decentralized and content-addressable, while on-chain events provide verifiable audit trails.

For production readiness, the system should expand beyond local Hardhat testing to include:

- Multi-network configuration with explicit chain IDs.
- Secure private key management outside environment variables.
- Robust retry and monitoring for blockchain and IPFS operations.
- Event indexing for efficient off-chain reconciliation.
- Clear operational runbooks for deployment, bootstrap, and recovery.

[No sources needed since this section summarizes without analyzing specific files]