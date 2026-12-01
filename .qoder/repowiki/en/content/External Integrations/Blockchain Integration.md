# Blockchain Integration

<cite>
**Referenced Files in This Document**
- [blockchain.py](file://backend/app/services/blockchain.py)
- [governance.py](file://backend/app/services/governance.py)
- [workload.py](file://backend/app/services/workload.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [governance_api.py](file://backend/app/api/governance.py)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [deploy-attendance.js](file://contracts/scripts/deploy-attendance.js)
- [deploy-governance.js](file://contracts/scripts/deploy-governance.js)
- [deploy-workload.js](file://contracts/scripts/deploy-workload.js)
- [config.py](file://backend/app/config.py)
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
This document explains how the EduLedger backend integrates with Ethereum smart contracts using Web3.py. It covers:
- Ethereum network configuration and contract artifact loading
- Contract interaction patterns for attendance anchoring, governance bootstrap, and workload tracking
- Transaction signing, gas estimation, error handling, and receipt processing
- Role-based access control on-chain and its mapping to backend permissions
- Event-driven synchronization considerations and real-time monitoring guidance

The system uses a single trusted backend signer for write operations. Read-only calls are performed through an HTTP RPC provider, while writes are signed locally and submitted as raw transactions.

## Project Structure
The blockchain integration spans three layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Smart contracts | Immutable anchors, role checks, events, and errors | `AttendanceLedger.sol`, `GovernanceRegistry.sol`, `WorkloadLedger.sol`, `EduLedgerRoles.sol` |
| Backend services | Web3.py client, transaction building/signing, error mapping | `blockchain.py`, `governance.py`, `workload.py` |
| API endpoints | Request validation, business logic, chain calls, response formatting | `attendance.py`, `governance_api.py` |
| Configuration | RPC URL, chain ID, contract addresses, signer keys, artifacts | `config.py` |
| Deployment scripts | Deploy contracts, grant roles, export ABI + address | `deploy-attendance.js`, `deploy-governance.js`, `deploy-workload.js` |

```mermaid
graph TB
Client["Frontend / Mobile App"] --> API["Flask API"]
API --> Services["Web3.py Services"]
Services --> Contracts["Solidity Contracts"]
Services --> Chain["Ethereum Node (Hardhat RPC)"]
API --> DB["Local Database"]
API --> Sockets["Live Session Events"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)
- [governance_api.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)

**Section sources**
- [config.py:84-123](file://backend/app/config.py#L84-L123)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)
- [governance.py:1-12](file://backend/app/services/governance.py#L1-L12)
- [workload.py:1-14](file://backend/app/services/workload.py#L1-L14)

## Core Components
The integration is centered around three on-chain modules:

| Module | Purpose | Backend Service | Main Methods |
|---|---|---|---|
| AttendanceLedger | Anchors one immutable PRESENT record per student+session pair | `blockchain.py` | `isLocked()`, `lockAttendance()` |
| GovernanceRegistry | Locks the system root administrative address exactly once | `governance.py` | `isLocked()`, `rootAdmin()`, `lockRoot()` |
| WorkloadLedger | Anchors one immutable workload outcome per scheduled class | `workload.py` | `getWorkloadLog()`, `logWorkload()` |

All write paths use the same pattern:
1. Load the contract from the deployed artifact or configured address.
2. Estimate gas.
3. Build a transaction with nonce, chain ID, gas price, and signer.
4. Sign and send the raw transaction.
5. Wait for the receipt and validate success.
6. Return canonical metadata such as transaction hash, block number, and timestamp.

**Section sources**
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [governance.py:71-181](file://backend/app/services/governance.py#L71-L181)
- [workload.py:107-196](file://backend/app/services/workload.py#L107-L196)

## Architecture Overview
The backend acts as a trusted anchor operator. Clients authenticate off-chain; the backend validates identity, session state, device binding, and on-chain lock status before submitting a signed transaction.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant Service as "Web3.py Service"
participant Contract as "Smart Contract"
participant Chain as "Ethereum Node"
Client->>API : "Submit check-in request"
API->>API : "Validate token, session, device"
API->>Service : "Check on-chain lock"
Service->>Contract : "Call view method"
Contract-->>Service : "Lock status"
Service-->>API : "Not locked"
API->>Service : "Build and sign transaction"
Service->>Chain : "Send raw transaction"
Chain-->>Service : "Transaction receipt"
Service-->>API : "Receipt + block metadata"
API-->>Client : "Success response with transaction hash"
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

## Detailed Component Analysis

### Ethereum Network Configuration
Configuration is environment-driven. The backend reads:
- RPC endpoint
- Chain ID
- Contract addresses
- Signer private key
- Optional explicit artifact paths
- Governance bootstrap secret and root admin address

Key configuration fields include:
- `HARDHAT_RPC_URL`: Ethereum node HTTP endpoint.
- `CHAIN_ID`: Network identifier used when building transactions.
- `CONTRACT_ADDRESSES`: Map of module names to deployed contract addresses.
- `BACKEND_SIGNER_PRIVATE_KEY`: Private key used to sign all backend-initiated writes.
- `ATTENDANCE_LEDGER_ARTIFACT`, `GOVERNANCE_REGISTRY_ARTIFACT`, `WORKLOAD_LEDGER_ARTIFACT`: Optional overrides for ABI and address files.
- `BOOTSTRAP_ADMIN_SECRET`: Secret required by the one-time admin bootstrap endpoint.
- `ADMIN_ROOT_ADDRESS`: Address permanently locked as the system root by `GovernanceRegistry`.

```mermaid
flowchart TD
Start(["Backend Startup"]) --> LoadEnv["Load .env and configuration"]
LoadEnv --> RPC["Read HARDHAT_RPC_URL"]
LoadEnv --> ChainID["Read CHAIN_ID"]
LoadEnv --> Addresses["Read CONTRACT_ADDRESSES"]
LoadEnv --> Signer["Read BACKEND_SIGNER_PRIVATE_KEY"]
LoadEnv --> Artifacts["Read optional artifact paths"]
LoadEnv --> Governance["Read BOOTSTRAP_ADMIN_SECRET and ADMIN_ROOT_ADDRESS"]
RPC --> Ready["Ready for Web3.py calls"]
ChainID --> Ready
Addresses --> Ready
Signer --> Ready
Artifacts --> Ready
Governance --> Ready
```

**Diagram sources**
- [config.py:84-123](file://backend/app/config.py#L84-L123)

**Section sources**
- [config.py:23-123](file://backend/app/config.py#L23-L123)

### Contract Interaction Patterns

#### Attendance Anchoring
The attendance flow enforces immutability:
- A student can be recorded present for a session only once.
- The backend first checks `isLocked()` to avoid unnecessary transactions.
- If unlocked, it submits `lockAttendance()` signed by the backend signer.
- The contract emits `AttendanceLocked` and reverts on duplicate attempts.

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant API as "Attendance API"
participant BC as "Blockchain Service"
participant Ledger as "AttendanceLedger"
Student->>API : "POST /attendance/scan"
API->>BC : "isLocked(studentId, sessionId)"
BC->>Ledger : "isLocked()"
Ledger-->>BC : "false"
API->>BC : "lockAttendance(studentId, sessionId)"
BC->>Ledger : "lockAttendance()"
Ledger-->>BC : "Event : AttendanceLocked"
BC-->>API : "transaction_hash, block_number, locked_at"
API-->>Student : "locked response"
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [AttendanceLedger.sol:67-101](file://contracts/contracts/AttendanceLedger.sol#L67-L101)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)

#### Governance Bootstrap
The governance bootstrap is a one-time operation:
- The frontend calls `/api/v1/auth/bootstrap/admin`.
- The backend verifies the shared bootstrap secret and institutional email domain.
- It reads the current on-chain root state.
- It sends `lockRoot(newRootAdmin)` signed by the deployer account.
- Only after the chain write succeeds does it create or reuse the local ADMIN user.

```mermaid
sequenceDiagram
participant Admin as "System Admin"
participant API as "Governance API"
participant GovSvc as "Governance Service"
participant Registry as "GovernanceRegistry"
Admin->>API : "POST /auth/bootstrap/admin"
API->>API : "Verify bootstrap_secret and email"
API->>GovSvc : "root_status()"
GovSvc->>Registry : "isLocked(), rootAdmin()"
Registry-->>GovSvc : "Unlocked"
API->>GovSvc : "lockRoot(ADMIN_ROOT_ADDRESS)"
GovSvc->>Registry : "lockRoot(address)"
Registry-->>GovSvc : "Event : RootLocked"
GovSvc-->>API : "receipt + root_admin"
API-->>Admin : "201 created with transactionHash"
```

**Diagram sources**
- [governance_api.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [GovernanceRegistry.sol:80-111](file://contracts/contracts/GovernanceRegistry.sol#L80-L111)

**Section sources**
- [governance_api.py:1-200](file://backend/app/api/governance.py#L1-L200)
- [governance.py:1-181](file://backend/app/services/governance.py#L1-L181)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

#### Workload Tracking
Workload anchoring records the final outcome of a scheduled class:
- Possible statuses: conducted, conducted with zero students, unconducted.
- The backend maps local status names to Solidity enum indices.
- It prevents duplicate logs and returns canonical metadata.
- Higher-level logic derives whether a class was conducted based on attendance evidence.

```mermaid
flowchart TD
Start(["Class Outcome Resolution"]) --> CheckExisting["Has on-chain log?"]
CheckExisting --> |Yes| Done["No new anchor"]
CheckExisting --> |No| HasCheckins["Any attendance check-ins?"]
HasCheckins --> |Yes| Conducted["Anchor CONDUCTED"]
HasCheckins --> |No| Started["Was a session started?"]
Started --> |No| Unconducted["Anchor UNCONDUCTED"]
Started --> |Yes| ZeroStudents["Anchor CONDUCTED_ZERO_STUDENTS"]
Conducted --> Done
Unconducted --> Done
ZeroStudents --> Done
```

**Diagram sources**
- [workload.py:295-355](file://backend/app/services/workload.py#L295-L355)
- [WorkloadLedger.sol:38-143](file://contracts/contracts/WorkloadLedger.sol#L38-L143)

**Section sources**
- [workload.py:107-196](file://backend/app/services/workload.py#L107-L196)
- [workload.py:295-355](file://backend/app/services/workload.py#L295-L355)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

### Contract Deployment Examples

#### Deploying AttendanceLedger
The deployment script:
- Deploys `AttendanceLedger` with an admin address.
- Grants `BACKEND_ROLE` to the deployer.
- Exports the contract name, network, chain ID, address, deployer, roles, and ABI to `contracts/deployed/AttendanceLedger.json`.

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant Hardhat as "Hardhat Script"
participant Chain as "Local Chain"
participant FS as "Filesystem"
Dev->>Hardhat : "npm run deploy : attendance"
Hardhat->>Chain : "Deploy AttendanceLedger(admin)"
Chain-->>Hardhat : "Address"
Hardhat->>Chain : "Grant BACKEND_ROLE(deployer)"
Hardhat->>FS : "Write AttendanceLedger.json"
```

**Diagram sources**
- [deploy-attendance.js:23-69](file://contracts/scripts/deploy-attendance.js#L23-L69)

**Section sources**
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)

#### Deploying GovernanceRegistry
The governance deployment script:
- Deploys `GovernanceRegistry` without locking the root.
- Prints current root state.
- Exports the registry’s address, deployer, roles, and ABI.
- Instructs setting `GOVERNANCE_CONTRACT_ADDRESS` in the backend environment.

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant Hardhat as "Hardhat Script"
participant Chain as "Local Chain"
participant FS as "Filesystem"
Dev->>Hardhat : "npm run deploy : governance"
Hardhat->>Chain : "Deploy GovernanceRegistry()"
Chain-->>Hardhat : "Address"
Hardhat->>Chain : "Query isLocked(), rootAdmin()"
Hardhat->>FS : "Write GovernanceRegistry.json"
```

**Diagram sources**
- [deploy-governance.js:33-74](file://contracts/scripts/deploy-governance.js#L33-L74)

**Section sources**
- [deploy-governance.js:1-86](file://contracts/scripts/deploy-governance.js#L1-L86)

#### Deploying WorkloadLedger
The workload deployment script mirrors the attendance pattern:
- Deploys `WorkloadLedger` with an admin address.
- Grants `BACKEND_ROLE` to the deployer.
- Exports the workload ledger artifact for the backend.

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant Hardhat as "Hardhat Script"
participant Chain as "Local Chain"
participant FS as "Filesystem"
Dev->>Hardhat : "npm run deploy : workload"
Hardhat->>Chain : "Deploy WorkloadLedger(admin)"
Chain-->>Hardhat : "Address"
Hardhat->>Chain : "Grant BACKEND_ROLE(deployer)"
Hardhat->>FS : "Write WorkloadLedger.json"
```

**Diagram sources**
- [deploy-workload.js:23-70](file://contracts/scripts/deploy-workload.js#L23-L70)

**Section sources**
- [deploy-workload.js:1-81](file://contracts/scripts/deploy-workload.js#L1-L81)

### Method Invocation and Error Handling

#### Attendance Method Invocation
The attendance service:
- Connects to the RPC and loads the attendance ledger ABI and address.
- Reads `isLocked()` before writing.
- Estimates gas, builds a transaction, signs it, sends it, and waits for the receipt.
- Maps `AttendanceAlreadyLocked` to a specific error code.
- Returns transaction hash, block number, locked timestamp, and signer address.

```mermaid
flowchart TD
Entry(["lock_attendance(student_id, session_id)"]) --> Load["Load W3 and contract"]
Load --> Signer["Create signer from private key"]
Signer --> Estimate["Estimate gas"]
Estimate --> Build["Build transaction"]
Build --> Sign["Sign transaction"]
Sign --> Send["Send raw transaction"]
Send --> Receipt["Wait for receipt"]
Receipt --> Success{"Receipt status == 1?"}
Success --> |No| Revert["Raise blockchain_error"]
Success --> |Yes| Block["Read block timestamp"]
Block --> Return["Return metadata"]
```

**Diagram sources**
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

**Section sources**
- [blockchain.py:30-139](file://backend/app/services/blockchain.py#L30-L139)

#### Governance Method Invocation
The governance service:
- Validates the proposed root address.
- Loads the registry and connects to the node.
- Sends `lockRoot(address)` from the deployer signer.
- Maps revert reasons such as `RootAlreadyLocked`, `NotDeployer`, and `ZeroRootAddress`.
- Returns transaction hash, block number, locked timestamp, root admin address, and signer.

```mermaid
flowchart TD
Entry(["lock_root(address)"]) --> Validate["Validate address"]
Validate --> Load["Load W3 and registry"]
Load --> Estimate["Estimate gas"]
Estimate --> Build["Build transaction"]
Build --> Sign["Sign transaction"]
Sign --> Send["Send raw transaction"]
Send --> Receipt["Wait for receipt"]
Receipt --> Success{"Receipt status == 1?"}
Success --> |No| Revert["Raise blockchain_error"]
Success --> |Yes| Block["Read block timestamp"]
Block --> Return["Return metadata"]
```

**Diagram sources**
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)

**Section sources**
- [governance.py:32-181](file://backend/app/services/governance.py#L32-L181)

#### Workload Method Invocation
The workload service:
- Maps local status strings to Solidity enum indices.
- Builds and signs `logWorkload(classId, professorId, statusIndex)`.
- Handles `WorkloadAlreadyLogged` and generic blockchain errors.
- Provides read helpers for existing workload logs.

```mermaid
flowchart TD
Entry(["log_workload(class_id, professor_id, status)"]) --> Map["Map status to enum index"]
Map --> Load["Load W3 and workload ledger"]
Load --> Estimate["Estimate gas"]
Estimate --> Build["Build transaction"]
Build --> Sign["Sign transaction"]
Sign --> Send["Send raw transaction"]
Send --> Receipt["Wait for receipt"]
Receipt --> Success{"Receipt status == 1?"}
Success --> |No| Revert["Raise blockchain_error"]
Success --> |Yes| Block["Read block timestamp"]
Block --> Return["Return metadata"]
```

**Diagram sources**
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

**Section sources**
- [workload.py:68-196](file://backend/app/services/workload.py#L68-L196)

### Event Subscription and Real-Time Synchronization
The current implementation focuses on synchronous call-and-send flows. Event subscription is not implemented in the referenced services. For real-time synchronization, the recommended approach is:

- Subscribe to `AttendanceLocked` to update live dashboards and audit views.
- Subscribe to `RootLocked` to reflect governance bootstrap completion.
- Subscribe to `WorkloadLogged` to refresh faculty workload reports.
- Use event filters by indexed parameters such as `studentId`, `sessionId`, `classId`, and `professorId`.
- Persist event receipts alongside local records for reconciliation.

```mermaid
flowchart TD
Node["Ethereum Node"] --> Filter["Filter Events"]
Filter --> Attendance["AttendanceLocked"]
Filter --> Governance["RootLocked"]
Filter --> Workload["WorkloadLogged"]
Attendance --> Sync["Sync Live Panel"]
Governance --> Sync
Workload --> Sync
```

[No sources needed since this diagram shows conceptual workflow, not actual code structure]

### Role-Based Access Control and Backend Permissions

#### On-Chain Roles
| Contract | Role | Meaning | Who Holds It |
|---|---|---|---|
| `AttendanceLedger` | `BACKEND_ROLE` | Can anchor attendance | Backend signer (local demo: deployer) |
| `WorkloadLedger` | `BACKEND_ROLE` | Can anchor workload outcomes | Backend signer (local demo: deployer) |
| `GovernanceRegistry` | Deployer-only | Can call `lockRoot` once | Account that deployed the registry |
| `EduLedgerRoles` | Platform roles | Student, instructor, HOD, exam controller | Managed by admin via role registry |

```mermaid
classDiagram
class AttendanceLedger {
+BACKEND_ROLE
+lockAttendance(studentId, sessionId)
+isLocked(studentId, sessionId) bool
}
class WorkloadLedger {
+BACKEND_ROLE
+logWorkload(classId, professorId, status)
+getWorkloadLog(classId)
}
class GovernanceRegistry {
+deployer
+lockRoot(newRootAdmin)
+rootAdmin() address
+isLocked() bool
}
class EduLedgerRoles {
+ADMIN_ROLE
+STUDENT_ROLE
+INSTRUCTOR_ROLE
+HOD_ROLE
+EXAM_CONTROLLER_ROLE
+registerRole(account, role)
+revokeRoleFrom(account, role)
+isKnownActor(account) bool
}
AttendanceLedger <.. EduLedgerRoles : "uses AccessControl"
WorkloadLedger <.. EduLedgerRoles : "uses AccessControl"
```

**Diagram sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)
- [WorkloadLedger.sol:26-143](file://contracts/contracts/WorkloadLedger.sol#L26-L143)
- [GovernanceRegistry.sol:24-111](file://contracts/contracts/GovernanceRegistry.sol#L24-L111)
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

#### Mapping to Backend Permissions
- Write operations require the backend signer to hold `BACKEND_ROLE` on attendance and workload contracts.
- Governance bootstrap requires the backend signer to be the deployer of `GovernanceRegistry`.
- Platform roles defined in `EduLedgerRoles` represent actors whose wallet addresses hold matching roles; these roles can be consumed by feature contracts or external tooling.
- The backend itself does not enforce platform roles for attendance or workload anchoring; it relies on the contract’s `onlyRole(BACKEND_ROLE)` modifier.

**Section sources**
- [AttendanceLedger.sol:6-21](file://contracts/contracts/AttendanceLedger.sol#L6-L21)
- [WorkloadLedger.sol:6-25](file://contracts/contracts/WorkloadLedger.sol#L6-L25)
- [GovernanceRegistry.sol:4-23](file://contracts/contracts/GovernanceRegistry.sol#L4-L23)
- [EduLedgerRoles.sol:6-18](file://contracts/contracts/EduLedgerRoles.sol#L6-L18)

## Dependency Analysis
The backend depends on:
- Flask application context for configuration.
- Web3.py for RPC connectivity, contract ABIs, transaction building, signing, and receipt polling.
- Local database for attendance sessions, check-ins, users, and workload-related entities.
- Socket layer for live attendance updates.

```mermaid
graph LR
Config["config.py"] --> Blockchain["blockchain.py"]
Config --> Governance["governance.py"]
Config --> Workload["workload.py"]
AttendanceAPI["attendance.py"] --> Blockchain
GovernanceAPI["governance_api.py"] --> Governance
WorkloadLogic["workload.py"] --> Workload
Blockchain --> Web3["Web3.py"]
Governance --> Web3
Workload --> Web3
```

**Diagram sources**
- [config.py:84-123](file://backend/app/config.py#L84-L123)
- [blockchain.py:10-14](file://backend/app/services/blockchain.py#L10-L14)
- [governance.py:14-18](file://backend/app/services/governance.py#L14-L18)
- [workload.py:16-21](file://backend/app/services/workload.py#L16-L21)
- [attendance.py:12-29](file://backend/app/api/attendance.py#L12-L29)
- [governance_api.py:13-25](file://backend/app/api/governance.py#L13-L25)

**Section sources**
- [blockchain.py:10-14](file://backend/app/services/blockchain.py#L10-L14)
- [governance.py:14-18](file://backend/app/services/governance.py#L14-L18)
- [workload.py:16-21](file://backend/app/services/workload.py#L16-L21)

## Performance Considerations
- Gas estimation includes a safety margin and fixed overhead to reduce underestimation failures.
- Transactions use `w3.eth.gas_price`, which may vary with network congestion.
- View calls are lightweight but still incur RPC latency; caching read results can reduce repeated queries.
- Duplicate prevention (`isLocked`, pre-checks) avoids unnecessary transactions.
- For production, consider:
  - Using a dedicated transaction sender with stable nonce management.
  - Caching recent block timestamps and gas prices where appropriate.
  - Batching non-critical reads.
  - Monitoring RPC timeouts and retry policies.

**Section sources**
- [blockchain.py:97-107](file://backend/app/services/blockchain.py#L97-L107)
- [governance.py:132-140](file://backend/app/services/governance.py#L132-L140)
- [workload.py:127-139](file://backend/app/services/workload.py#L127-L139)

## Troubleshooting Guide

### Common Blockchain Errors
| Error Code | Cause | Typical Fix |
|---|---|---|
| `blockchain_unavailable` | RPC unreachable or node not running | Start the local node and verify `HARDHAT_RPC_URL` |
| `blockchain_not_configured` | Missing contract address or ABI | Run the relevant deployment script or set the contract address env var |
| `attendance_already_locked` | Duplicate attendance attempt | Reject resubmission and return the existing on-chain record |
| `root_already_locked` | Governance already bootstrapped | Do not call bootstrap again; read the locked root address |
| `not_deployer` | Wrong signer for `lockRoot` | Use the deployer private key for governance bootstrap |
| `invalid_root_address` | Zero address or malformed address | Provide a valid non-zero Ethereum address |
| `workload_already_logged` | Duplicate workload entry | Skip re-anchoring and read the existing log |
| `blockchain_error` | Generic transaction failure | Inspect receipt status and revert reason |

**Section sources**
- [blockchain.py:21-28](file://backend/app/services/blockchain.py#L21-L28)
- [blockchain.py:41-68](file://backend/app/services/blockchain.py#L41-L68)
- [blockchain.py:112-130](file://backend/app/services/blockchain.py#L112-L130)
- [governance.py:37-40](file://backend/app/services/governance.py#L37-L40)
- [governance.py:147-171](file://backend/app/services/governance.py#L147-L171)
- [workload.py:54-61](file://backend/app/services/workload.py#L54-L61)
- [workload.py:146-162](file://backend/app/services/workload.py#L146-L162)

### Debugging Checklist
1. Verify the local Ethereum node is running at `HARDHAT_RPC_URL`.
2. Confirm the correct `CHAIN_ID` is configured.
3. Ensure the backend signer holds `BACKEND_ROLE` on attendance and workload contracts.
4. Confirm the governance bootstrap signer is the deployer of `GovernanceRegistry`.
5. Check that deployed artifacts exist or that contract addresses are explicitly set.
6. Inspect transaction hashes returned by successful calls.
7. Review event emissions for attendance, governance, and workload anchors.

**Section sources**
- [config.py:84-123](file://backend/app/config.py#L84-L123)
- [deploy-attendance.js:36-48](file://contracts/scripts/deploy-attendance.js#L36-L48)
- [deploy-workload.js:36-49](file://contracts/scripts/deploy-workload.js#L36-L49)
- [deploy-governance.js:46-53](file://contracts/scripts/deploy-governance.js#L46-L53)

## Conclusion
EduLedger’s blockchain integration uses a clear separation of responsibilities:
- Smart contracts provide immutable anchors, role enforcement, and events.
- Backend services encapsulate Web3.py interactions, transaction signing, and error mapping.
- API endpoints orchestrate business rules, validation, and user-facing responses.
- Configuration centralizes network, signer, and contract settings.

For production hardening, extend event subscription, improve nonce and gas management, add robust retry and monitoring, and ensure the backend signer is securely managed outside the process memory. The current design already establishes a strong foundation for tamper-resistant attendance, governance bootstrap, and workload tracking.