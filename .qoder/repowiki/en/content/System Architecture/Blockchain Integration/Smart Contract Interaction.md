# Smart Contract Interaction

<cite>
**Referenced Files in This Document**
- [blockchain.py](file://backend/app/services/blockchain.py)
- [config.py](file://backend/app/config.py)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [AttendanceLedger.json](file://contracts/deployed/AttendanceLedger.json)
- [RecordAuditTrail.json](file://contracts/deployed/RecordAuditTrail.json)
- [WorkloadLedger.json](file://contracts/deployed/WorkloadLedger.json)
- [deploy-attendance.js](file://contracts/scripts/deploy-attendance.js)
- [deploy-workload.js](file://contracts/scripts/deploy-workload.js)
- [deploy-governance.js](file://contracts/scripts/deploy-governance.js)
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
10. [Appendices](#appendices)

## Introduction
This document explains how the backend interacts with the EduLedger smart contracts using Web3.py. It covers:
- Connecting to Ethereum networks through a configured RPC endpoint.
- Reading contract state and executing write transactions.
- Signing transactions with private keys for role-controlled operations.
- Gas estimation, transaction submission, receipt handling, and error mapping.
- The contract abstraction layer around AttendanceLedger, RecordAuditTrail, WorkloadLedger, and EduLedgerRoles.
- Event subscription patterns for attendance submissions, grade proposals, and workload verifications.
- Configuration for local development, testnets, and mainnet.
- Account management strategies for the backend signer and academic roles.

The current production-ready integration focuses on the AttendanceLedger client; the other contracts are available as Solidity modules and deployment artifacts that can be wired into similar Python clients.

## Project Structure
The relevant parts of the repository are split between:
- Backend Python service: Web3 connection, artifact loading, signing, and API-facing blockchain helpers.
- Solidity contracts: AttendanceLedger, RecordAuditTrail, WorkloadLedger, and EduLedgerRoles.
- Hardhat deployment scripts and artifacts: addresses, ABIs, chain IDs, and role mappings written under `contracts/deployed`.

```mermaid
graph TB
subgraph "Backend"
BConf["Config<br/>HARDHAT_RPC_URL, CHAIN_ID,<br/>CONTRACT_ADDRESSES"]
BChain["Blockchain Client<br/>Web3 + ABI loader"]
BAPI["API Layer<br/>Attendance / Workload / Audit APIs"]
end
subgraph "Contracts"
CAttend["AttendanceLedger"]
CAudit["RecordAuditTrail"]
CWork["WorkloadLedger"]
CRoles["EduLedgerRoles"]
end
subgraph "Hardhat Artifacts"
AAttend["AttendanceLedger.json"]
AAudit["RecordAuditTrail.json"]
AWork["WorkloadLedger.json"]
end
subgraph "Ethereum Network"
RPC["RPC Node<br/>Local Hardhat / Testnet / Mainnet"]
end
BConf --> BChain
BChain --> AAttend
BChain --> AAudit
BChain --> AWork
BChain --> RPC
BAPI --> BChain
BChain --> CAttend
BChain --> CAudit
BChain --> CWork
BChain --> CRoles
```

**Diagram sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [config.py:84-146](file://backend/app/config.py#L84-L146)
- [AttendanceLedger.json:1-14](file://contracts/deployed/AttendanceLedger.json#L1-L14)
- [RecordAuditTrail.json:1-21](file://contracts/deployed/RecordAuditTrail.json#L1-L21)
- [WorkloadLedger.json:1-13](file://contracts/deployed/WorkloadLedger.json#L1-L13)

**Section sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [config.py:84-146](file://backend/app/config.py#L84-L146)
- [hardhat.config.js:18-28](file://contracts/hardhat.config.js#L18-L28)

## Core Components
The core interaction layer is implemented in the backend blockchain service. It:
- Loads the Web3 provider from configuration.
- Reads the deployed contract ABI and address from Hardhat artifacts.
- Exposes read-only methods and signed write methods.
- Maps low-level exceptions to application-level errors.

Key responsibilities:
- Connection validation against the configured RPC URL.
- Artifact discovery via environment or default paths.
- Address resolution from configuration or artifact metadata.
- Transaction building, gas estimation, signing, sending, and receipt polling.
- Error classification for unavailable nodes, missing configuration, and reverted transactions.

**Section sources**
- [blockchain.py:21-71](file://backend/app/services/blockchain.py#L21-L71)
- [config.py:84-105](file://backend/app/config.py#L84-L105)

## Architecture Overview
The system follows a clear separation:
- Contracts define immutable anchors and governance rules.
- Deployment scripts publish contracts and export ABIs plus addresses.
- The backend loads these artifacts and uses Web3.py to interact with the network.
- Role checks are enforced on-chain; the backend signs only when it holds the required role.

```mermaid
sequenceDiagram
participant API as "Backend API"
participant BC as "Blockchain Service"
participant W3 as "Web3 Provider"
participant Net as "Ethereum Network"
participant CL as "Contract Ledger"
API->>BC : Request to anchor attendance
BC->>W3 : Connect to HARDHAT_RPC_URL
W3-->>BC : Connected
BC->>W3 : Load ABI and address
W3-->>BC : Contract instance
BC->>CL : Call isLocked(studentId, sessionId)
CL-->>BC : Boolean result
BC->>W3 : Estimate gas for lockAttendance()
W3-->>BC : Gas estimate
BC->>W3 : Build + sign transaction
W3->>Net : Send raw transaction
Net-->>W3 : Receipt
W3-->>BC : Receipt status
BC-->>API : Anchored record metadata
```

**Diagram sources**
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

## Detailed Component Analysis

### Blockchain Service: Web3.py Integration
The blockchain service provides:
- `_load_ledger`: connects to the RPC, validates connectivity, loads ABI and address, and returns a typed contract instance.
- `is_locked`: reads whether a student+session pair is already anchored.
- `lock_attendance`: estimates gas, builds a transaction, signs it with the backend signer, sends it, waits for the receipt, and returns canonical metadata.

Important implementation details:
- Network availability is checked before loading artifacts.
- The contract address may come from configuration or the deployed artifact.
- The ABI must exist; otherwise, a configuration error is raised.
- Transactions use the configured chain ID and nonce from the signer account.
- Gas is estimated and then padded before submission.
- Receipt status is validated; reverts are surfaced as application errors.

```mermaid
flowchart TD
Start(["Function Entry"]) --> LoadLedger["Load Web3 + Contract Instance"]
LoadLedger --> CheckConnected{"RPC reachable?"}
CheckConnected --> |No| RaiseUnavailable["Raise blockchain_unavailable"]
CheckConnected --> |Yes| LoadArtifact["Load ABI + Address"]
LoadArtifact --> HasAddress{"Address present?"}
HasAddress --> |No| RaiseNotConfigured["Raise blockchain_not_configured"]
HasAddress --> |Yes| HasABI{"ABI present?"}
HasABI --> |No| RaiseMissingABI["Raise blockchain_not_configured"]
HasABI --> |Yes| ReturnInstance["Return w3 + contract"]
```

**Diagram sources**
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)

**Section sources**
- [blockchain.py:21-71](file://backend/app/services/blockchain.py#L21-L71)

### AttendanceLedger: Zero-Proxy Attendance Anchor
AttendanceLedger enforces an immutable “PRESENT” record per student and session:
- Only the backend (BACKEND_ROLE) can call `lockAttendance`.
- Each student+session pair can be locked exactly once.
- Repeated attempts revert with `AttendanceAlreadyLocked`.
- An event `AttendanceLocked` emits the canonical anchor.

```mermaid
classDiagram
class AttendanceLedger {
+bytes32 BACKEND_ROLE
+bool isLocked(studentId, sessionId)
+void lockAttendance(studentId, sessionId)
<<AccessControl>>
}
class AttendanceLockedEvent {
+uint256 studentId
+uint256 sessionId
+uint256 timestamp
}
class AttendanceAlreadyLockedError {
+uint256 studentId
+uint256 sessionId
}
AttendanceLedger --> AttendanceLockedEvent : "emits"
AttendanceLedger --> AttendanceAlreadyLockedError : "reverts"
```

**Diagram sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [AttendanceLedger.json:14-87](file://contracts/deployed/AttendanceLedger.json#L14-L87)

### RecordAuditTrail: Multi-Signature Proposal Workflow
RecordAuditTrail implements a two-signature workflow for academic record changes:
- Instructors propose changes with supporting IPFS evidence.
- HOD or Exam Controller approves pending proposals.
- Once the threshold is reached, the proposal executes and emits `RecordUpdated`.

```mermaid
stateDiagram-v2
[*] --> Pending
Pending --> Executed : "Approval reaches REQUIRED_SIGNATURES"
Executed --> [*]
```

**Diagram sources**
- [RecordAuditTrail.sol:42-66](file://contracts/contracts/RecordAuditTrail.sol#L42-L66)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)

Key behaviors:
- Proposals include student identifier, field name, old value, new value, and IPFS CID.
- Duplicate signatures are rejected.
- Approvals require valid roles.
- Execution emits an immutable audit event.

**Section sources**
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [RecordAuditTrail.json:115-229](file://contracts/deployed/RecordAuditTrail.json#L115-L229)

### WorkloadLedger: Faculty Workload Anchor
WorkloadLedger records one immutable outcome per scheduled class:
- Backend logs CONDUCTED, CONDUCTED_ZERO_STUDENTS, or UNCONDUCTED.
- Resubmission for the same class reverts with `WorkloadAlreadyLogged`.
- A view function returns logged status and associated metadata.

```mermaid
classDiagram
class WorkloadLedger {
+bytes32 BACKEND_ROLE
+getWorkloadLog(classId)
+void logWorkload(classId, professorId, status)
<<AccessControl>>
}
class WorkloadStatus {
<<enum>>
CONDUCTED
CONDUCTED_ZERO_STUDENTS
UNCONDUCTED
}
class WorkloadLoggedEvent {
+uint256 classId
+uint256 professorId
+WorkloadStatus status
+uint256 timestamp
}
class WorkloadAlreadyLoggedError {
+uint256 classId
}
WorkloadLedger --> WorkloadStatus : "uses"
WorkloadLedger --> WorkloadLoggedEvent : "emits"
WorkloadLedger --> WorkloadAlreadyLoggedError : "reverts"
```

**Diagram sources**
- [WorkloadLedger.sol:26-142](file://contracts/contracts/WorkloadLedger.sol#L26-L142)

**Section sources**
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [WorkloadLedger.json:59-162](file://contracts/deployed/WorkloadLedger.json#L59-L162)

### EduLedgerRoles: Shared Role Registry
EduLedgerRoles centralizes platform roles:
- Student, Instructor, HOD, Exam Controller, Admin.
- Admin grants and revokes roles.
- Utility check for known actors.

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
<<AccessControl>>
}
```

**Diagram sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

**Section sources**
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)

### Web3.py Implementation Patterns

#### Connecting to Ethereum Networks
The backend uses:
- `HARDHAT_RPC_URL` for the RPC endpoint.
- `CHAIN_ID` for transaction chain identification.
- `CONTRACT_ADDRESSES` for contract lookup.
- Optional artifact path overrides for each module.

For local development, the default is a Hardhat node at `http://127.0.0.1:8545` with chain ID `31337`. For testnets or mainnet, update the RPC URL and chain ID accordingly.

**Section sources**
- [config.py:96-105](file://backend/app/config.py#L96-L105)
- [hardhat.config.js:18-28](file://contracts/hardhat.config.js#L18-L28)

#### Transaction Signing with Private Keys
The backend signer:
- Uses `BACKEND_SIGNER_PRIVATE_KEY` to create a Web3 account.
- Signs transactions for functions restricted by `BACKEND_ROLE`.
- Requires the signer address to hold the appropriate role on-chain.

For academic workflows:
- Instructor, HOD, and Exam Controller private keys are configurable.
- These keys should match the accounts granted corresponding roles during deployment.

**Section sources**
- [config.py:84-146](file://backend/app/config.py#L84-L146)
- [blockchain.py:92-110](file://backend/app/services/blockchain.py#L92-L110)

#### Method Invocation on Deployed Contracts
Reads:
- Use `.call()` for view functions such as `isLocked`.

Writes:
- Estimate gas.
- Build transaction with sender, nonce, chain ID, gas, and gas price.
- Sign with the private key.
- Send raw transaction and wait for receipt.

**Section sources**
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)

#### Reading Contract State
Example pattern:
- Load contract instance.
- Call view method with typed parameters.
- Convert result to Python type.

**Section sources**
- [blockchain.py:74-82](file://backend/app/services/blockchain.py#L74-L82)

#### Executing Write Transactions
Example pattern:
- Estimate gas for the target function.
- Build transaction with required fields.
- Sign and send.
- Wait for receipt and validate status.

**Section sources**
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

#### Handling Gas Estimation
Gas is estimated from the contract function and then padded before submission. This reduces the risk of out-of-gas failures while avoiding excessive overestimation.

**Section sources**
- [blockchain.py:97-107](file://backend/app/services/blockchain.py#L97-L107)

#### Managing Transaction Receipts
Receipt handling includes:
- Waiting for confirmation with a timeout.
- Checking receipt status.
- Extracting block number and timestamp.
- Returning canonical transaction hash.

**Section sources**
- [blockchain.py:110-139](file://backend/app/services/blockchain.py#L110-L139)

### Event Subscription Mechanisms
Although the current backend service does not implement event listeners, the contracts emit events suitable for subscription:

- AttendanceLedger: `AttendanceLocked(studentId, sessionId, timestamp)`
- RecordAuditTrail: `ProposalCreated`, `ProposalSigned`, `RecordUpdated`
- WorkloadLedger: `WorkloadLogged(classId, professorId, status, timestamp)`

Recommended Web3.py patterns:
- Create contract instances with ABI and address.
- Subscribe to events using `contract.events.<EventName>().subscribe(...)`.
- Filter by indexed parameters such as `studentId`, `sessionId`, `proposalId`, or `classId`.
- Process events asynchronously to avoid blocking the application.

```mermaid
sequenceDiagram
participant App as "Application"
participant W3 as "Web3 Provider"
participant CL as "Contract Events"
App->>W3 : Subscribe to AttendanceLocked
W3->>CL : Attach listener
CL-->>W3 : Event data
W3-->>App : Emit attendance submission
App->>App : Update off-chain state
```

**Diagram sources**
- [AttendanceLedger.sol:41-43](file://contracts/contracts/AttendanceLedger.sol#L41-L43)
- [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)
- [WorkloadLedger.sol:66-68](file://contracts/contracts/WorkloadLedger.sol#L66-L68)

**Section sources**
- [AttendanceLedger.sol:41-43](file://contracts/contracts/AttendanceLedger.sol#L41-L43)
- [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)
- [WorkloadLedger.sol:66-68](file://contracts/contracts/WorkloadLedger.sol#L66-L68)

### Configuration Options for Different Networks

#### Local Development
Defaults:
- RPC: `http://127.0.0.1:8545`
- Chain ID: `31337`
- Backend signer: Hardhat account #0
- Contract addresses: loaded from `contracts/deployed/*.json`

Deployment flow:
- Run local Hardhat node.
- Deploy contracts using Hardhat scripts.
- Export ABIs and addresses.
- Configure backend to point at local RPC.

**Section sources**
- [config.py:96-105](file://backend/app/config.py#L96-L105)
- [deploy-attendance.js:23-71](file://contracts/scripts/deploy-attendance.js#L23-L71)
- [deploy-workload.js:23-73](file://contracts/scripts/deploy-workload.js#L23-L73)
- [deploy-governance.js:33-77](file://contracts/scripts/deploy-governance.js#L33-L77)

#### Testnets and Mainnet
To connect to external networks:
- Set `HARDHAT_RPC_URL` to the desired provider URL.
- Set `CHAIN_ID` to the target network’s chain ID.
- Provide `CONTRACT_ADDRESSES` for each deployed contract.
- Replace private keys with secure production keys.
- Ensure the backend signer holds required roles on the target network.

Note: The current configuration defaults are intended for local testing and must not be used in production.

**Section sources**
- [config.py:84-105](file://backend/app/config.py#L84-L105)

### Account Management Strategies

#### Backend Signer
- `BACKEND_SIGNER_PRIVATE_KEY` signs backend-only actions like anchoring attendance or workload.
- The signer must hold `BACKEND_ROLE` on AttendanceLedger and WorkloadLedger.
- For local development, the deployer account is used as a convenience.

#### Academic Roles
- `INSTRUCTOR_SIGNER_PRIVATE_KEY` proposes record changes.
- `HOD_SIGNER_PRIVATE_KEY` approves proposals.
- `EXAM_CONTROLLER_SIGNER_PRIVATE_KEY` approves proposals.
- These keys should correspond to accounts granted matching roles during deployment.

#### Role Assignment
- Contracts use OpenZeppelin AccessControl.
- Deployment scripts grant `BACKEND_ROLE` to the deployer for local demos.
- Production deployments should grant roles explicitly to operational accounts.

**Section sources**
- [config.py:84-146](file://backend/app/config.py#L84-L146)
- [deploy-attendance.js:36-48](file://contracts/scripts/deploy-attendance.js#L36-L48)
- [deploy-workload.js:36-49](file://contracts/scripts/deploy-workload.js#L36-L49)

## Dependency Analysis
The backend blockchain service depends on:
- Flask application configuration.
- Web3.py for Ethereum interaction.
- Hardhat deployment artifacts for ABI and address resolution.
- Environment variables for network and account configuration.

```mermaid
graph LR
Conf["config.py"] --> BC["blockchain.py"]
ArtAttend["AttendanceLedger.json"] --> BC
ArtAudit["RecordAuditTrail.json"] --> BC
ArtWork["WorkloadLedger.json"] --> BC
BC --> W3["web3.Web3"]
BC --> Attend["AttendanceLedger.sol"]
BC --> Audit["RecordAuditTrail.sol"]
BC --> Work["WorkloadLedger.sol"]
BC --> Roles["EduLedgerRoles.sol"]
```

**Diagram sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [config.py:84-146](file://backend/app/config.py#L84-L146)

**Section sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [config.py:84-146](file://backend/app/config.py#L84-L146)

## Performance Considerations
- Prefer `.call()` for read-only queries to avoid unnecessary transactions.
- Cache contract instances where appropriate to reduce repeated artifact loading.
- Use event subscriptions instead of polling for real-time updates.
- Tune gas padding based on observed transaction behavior.
- Monitor RPC latency and adjust timeouts for production environments.
- Batch reads where possible to reduce network round trips.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Network Failures
Symptoms:
- Cannot reach the blockchain node.
- Provider connection errors.

Actions:
- Verify `HARDHAT_RPC_URL` points to a running node.
- Check firewall and proxy settings.
- Confirm the node is listening on the expected interface and port.

**Section sources**
- [blockchain.py:37-49](file://backend/app/services/blockchain.py#L37-L49)

### Missing Contract Configuration
Symptoms:
- Contract address unknown.
- ABI not found.

Actions:
- Run the appropriate Hardhat deployment script.
- Ensure `contracts/deployed/*.json` exists.
- Override artifact paths via configuration if necessary.

**Section sources**
- [blockchain.py:51-68](file://backend/app/services/blockchain.py#L51-L68)
- [deploy-attendance.js:50-71](file://contracts/scripts/deploy-attendance.js#L50-L71)
- [deploy-workload.js:51-73](file://contracts/scripts/deploy-workload.js#L51-L73)

### Insufficient Gas or Reverted Transactions
Symptoms:
- Transaction fails due to insufficient gas.
- On-chain revert with custom error.

Actions:
- Increase gas limit or adjust gas price.
- Review contract revert reasons such as duplicate locks or unauthorized access.
- Validate that the signer holds the required role.

**Section sources**
- [blockchain.py:97-139](file://backend/app/services/blockchain.py#L97-L139)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

### Role Authorization Errors
Symptoms:
- Unauthorized account errors.
- Function calls fail due to missing roles.

Actions:
- Grant required roles using admin functions.
- Ensure the correct signer is used for each operation.
- Verify deployment scripts assigned roles appropriately.

**Section sources**
- [AttendanceLedger.sol:27-28](file://contracts/contracts/AttendanceLedger.sol#L27-L28)
- [RecordAuditTrail.sol:29-36](file://contracts/contracts/RecordAuditTrail.sol#L29-L36)
- [WorkloadLedger.sol:31-32](file://contracts/contracts/WorkloadLedger.sol#L31-L32)

## Conclusion
The EduLedger backend integrates with Ethereum through a focused Web3.py client that loads Hardhat artifacts, validates network connectivity, and performs safe read and write operations. AttendanceLedger provides the strongest immutability guarantee for attendance anchors, while RecordAuditTrail introduces a multi-signature audit trail for academic changes. WorkloadLedger anchors faculty workload outcomes, and EduLedgerRoles centralizes identity and permissions.

For production readiness:
- Secure private keys and restrict them to trusted services.
- Configure explicit contract addresses and chain IDs.
- Implement robust event subscriptions for real-time monitoring.
- Add comprehensive error handling and observability.
- Test thoroughly across local, testnet, and mainnet environments.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Practical Example Paths

#### Reading Contract State
- AttendanceLedger `isLocked` call path: [blockchain.py:74-82](file://backend/app/services/blockchain.py#L74-L82)

#### Executing Write Transactions
- AttendanceLedger `lockAttendance` flow path: [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

#### Gas Estimation
- Gas estimation and padding path: [blockchain.py:97-107](file://backend/app/services/blockchain.py#L97-L107)

#### Transaction Receipt Handling
- Receipt polling and metadata extraction path: [blockchain.py:110-139](file://backend/app/services/blockchain.py#L110-L139)

#### Event Subscription Targets
- Attendance events: [AttendanceLedger.sol:41-43](file://contracts/contracts/AttendanceLedger.sol#L41-L43)
- Audit trail events: [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)
- Workload events: [WorkloadLedger.sol:66-68](file://contracts/contracts/WorkloadLedger.sol#L66-L68)