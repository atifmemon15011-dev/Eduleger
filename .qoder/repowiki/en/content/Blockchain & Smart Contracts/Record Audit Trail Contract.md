# Record Audit Trail Contract

<cite>
**Referenced Files in This Document**   
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [records.py](file://backend/app/api/records.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [ipfs.py](file://backend/app/services/ipfs.py)
- [governance.py](file://backend/app/services/governance.py)
- [governance_api.py](file://backend/app/api/governance.py)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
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
The RecordAuditTrail smart contract is the on-chain governance layer for academic record changes in EduLedger. It implements a multi-signature model where an instructor proposes a change and one approved authority (Head of Department or Exam Controller) co-signs it. Once two valid signatures are collected, the proposal auto-executes and emits an immutable `RecordUpdated` event that serves as the audit anchor. Supporting evidence is stored off-chain via IPFS, and its content identifier is anchored on-chain. The backend provides role-based API endpoints that mirror proposal state locally while treating the blockchain as the authoritative source.

This document explains:
- The multi-signature governance model and roles.
- Proposal creation, approval, and execution workflows.
- Time-based fields used by the contract and how expiration should be handled at the application layer.
- Integration with IPFS for evidence storage.
- Security implications and governance participant management guidance.
- Concrete examples of academic record modification flows.

## Project Structure
The relevant implementation spans Solidity contracts, backend services, API routes, data models, tests, and deployment utilities:

```mermaid
graph TB
subgraph "Smart Contracts"
RAT["RecordAuditTrail.sol"]
GR["GovernanceRegistry.sol"]
end
subgraph "Backend Services"
AT["services/audit_trail.py"]
IPFS["services/ipfs.py"]
GOV_SVC["services/governance.py"]
end
subgraph "Backend API"
REC_API["api/records.py"]
GOV_API["api/governance.py"]
end
subgraph "Data Layer"
MODEL["models/proposal.py"]
end
subgraph "Tests"
TEST["test/RecordAuditTrail.test.js"]
end
RAT --> AT
GR --> GOV_SVC
AT --> REC_API
IPFS --> REC_API
MODEL --> REC_API
TEST --> RAT
```

**Diagram sources**
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [governance.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [RecordAuditTrail.test.js:1-273](file://contracts/test/RecordAuditTrail.test.js#L1-L273)

**Section sources**
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)

## Core Components
The core components form a layered system:

| Component | Responsibility | Key Behavior |
|---|---|---|
| `RecordAuditTrail` | Multi-sig governance contract | Stores proposals, enforces roles, counts signatures, auto-executes when threshold is reached, emits immutable audit events. |
| `GovernanceRegistry` | System root bootstrap contract | Locks the system admin address once; used during platform initialization. |
| `audit_trail.py` | Backend client for `RecordAuditTrail` | Signs transactions using role-specific private keys, decodes events, normalizes proposal data, maps Solidity errors to application errors. |
| `records.py` | REST API for proposals | Validates input, calls on-chain functions, mirrors proposal state locally, protects endpoints by user role. |
| `proposal.py` | Local database model | Mirrors on-chain proposal state for fast dashboard queries; supports local-only rejection state for grade corrections. |
| `ipfs.py` | Evidence storage client | Pins justification documents to IPFS via a local Kubo daemon or Web3.Storage fallback. |
| `governance.py` / `governance_api.py` | System bootstrap integration | Locks the system root on-chain before creating the first ADMIN account. |

**Section sources**
- [RecordAuditTrail.sol:24-153](file://contracts/contracts/RecordAuditTrail.sol#L24-L153)
- [GovernanceRegistry.sol:24-95](file://contracts/contracts/GovernanceRegistry.sol#L24-L95)
- [audit_trail.py:28-55](file://backend/app/services/audit_trail.py#L28-L55)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [proposal.py:1-28](file://backend/app/models/proposal.py#L1-L28)
- [ipfs.py:1-11](file://backend/app/services/ipfs.py#L1-L11)

## Architecture Overview
The end-to-end flow starts with an instructor proposing a change, continues with an approver co-signing, and ends with an immutable on-chain audit event. Evidence is pinned to IPFS before being referenced on-chain.

```mermaid
sequenceDiagram
participant Instructor as "Instructor Client"
participant Backend as "Flask API<br/>records.py"
participant Service as "Audit Trail Service<br/>audit_trail.py"
participant Chain as "RecordAuditTrail.sol"
participant Approver as "HOD Client"
participant IPFS as "IPFS Storage"
Instructor->>IPFS : Upload justification evidence
IPFS-->>Instructor : Return CID
Instructor->>Backend : POST /records/propose {studentId, field, oldValue, newValue, ipfsCid}
Backend->>Service : propose_change(...)
Service->>Chain : proposeChange(...) signed by INSTRUCTOR_ROLE signer
Chain-->>Service : ProposalCreated + ProposalSigned
Service-->>Backend : On-chain proposal id + status
Backend-->>Instructor : 201 Pending proposal
Approver->>Backend : POST /records/<id>/approve
Backend->>Service : approve_proposal(proposal_id, "hod")
Service->>Chain : approve(...) signed by HOD_ROLE signer
Chain-->>Service : ProposalSigned + RecordUpdated
Service-->>Backend : Executed status + signature count
Backend-->>Approver : 200 Executed proposal
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [ipfs.py:122-147](file://backend/app/services/ipfs.py#L122-L147)

## Detailed Component Analysis

### Smart Contract: RecordAuditTrail
`RecordAuditTrail` is an OpenZeppelin `AccessControl`-based contract that manages academic record-change proposals. It defines three module roles:
- `INSTRUCTOR_ROLE`: can create proposals.
- `HOD_ROLE`: can approve proposals.
- `EXAM_CONTROLLER_ROLE`: can approve proposals.

The contract requires exactly two valid signatures:
1. The proposer’s own signature is recorded automatically when the proposal is created.
2. One additional approval from an authorized approver.

When the signature count reaches `REQUIRED_SIGNATURES`, the proposal transitions from `Pending` to `Executed`, records the block timestamp, and emits `RecordUpdated`.

#### Data Model
The on-chain `Proposal` struct stores:
- Numeric identifiers: `id`, `studentId`.
- Change description: `field`, `oldValue`, `newValue`.
- Off-chain evidence reference: `ipfsCid`.
- Governance metadata: `proposer`, `status`, `signatureCount`, `createdAt`, `executedAt`.

```mermaid
classDiagram
class RecordAuditTrail {
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+uint256 REQUIRED_SIGNATURES
+constructor(admin)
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
class AccessControl {
+grantRole(role, account)
+hasRole(role, account) bool
}
RecordAuditTrail --> Proposal : "stores"
RecordAuditTrail --|> AccessControl : "extends"
```

**Diagram sources**
- [RecordAuditTrail.sol:24-66](file://contracts/contracts/RecordAuditTrail.sol#L24-L66)
- [RecordAuditTrail.sol:172-276](file://contracts/contracts/RecordAuditTrail.sol#L172-L276)

#### Events and Errors
Key events:
- `ProposalCreated`: emitted when an instructor creates a proposal.
- `ProposalSigned`: emitted for every accepted signature, including the proposer’s initial signature.
- `RecordUpdated`: emitted when the proposal executes; this is the immutable audit anchor.

Key custom errors:
- `NotAnApprover`: caller lacks HOD or Exam Controller role.
- `ProposalNotFound`: invalid proposal id.
- `ProposalNotPending`: proposal already executed.
- `AlreadySigned`: same address tries to sign twice.
- `EmptyField`: missing record field.
- `EmptyIpfsCid`: missing evidence CID.

**Section sources**
- [RecordAuditTrail.sol:85-131](file://contracts/contracts/RecordAuditTrail.sol#L85-L131)
- [RecordAuditTrail.sol:137-153](file://contracts/contracts/RecordAuditTrail.sol#L137-L153)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

### Backend Service: Audit Trail Client
The backend service abstracts web3 interactions and ensures that transactions are signed by role-specific accounts rather than the backend’s generic key. It:
- Loads the deployed contract artifact and ABI.
- Connects to the configured Hardhat RPC.
- Sends transactions using `INSTRUCTOR_SIGNER_PRIVATE_KEY` for proposals and `HOD_SIGNER_PRIVATE_KEY` or `EXAM_CONTROLLER_SIGNER_PRIVATE_KEY` for approvals.
- Decodes Solidity custom errors into machine-readable `AuditTrailError` codes.
- Normalizes on-chain proposal structs into JSON-friendly dictionaries.

```mermaid
flowchart TD
Start(["API Request"]) --> LoadContract["Load RecordAuditTrail artifact<br/>and connect to RPC"]
LoadContract --> SelectSigner{"Action type?"}
SelectSigner --> |Propose| UseInstructor["Use INSTRUCTOR_SIGNER_PRIVATE_KEY"]
SelectSigner --> |Approve| UseApprover["Use HOD or Exam Controller signer"]
UseInstructor --> SendTx["Send signed transaction"]
UseApprover --> SendTx
SendTx --> DecodeEvents["Decode ProposalCreated / RecordUpdated events"]
DecodeEvents --> Normalize["Normalize proposal struct to dict"]
Normalize --> ReturnResult["Return result with tx hash, status, and event data"]
```

**Diagram sources**
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [audit_trail.py:169-201](file://backend/app/services/audit_trail.py#L169-L201)
- [audit_trail.py:221-249](file://backend/app/services/audit_trail.py#L221-L249)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)

**Section sources**
- [audit_trail.py:1-55](file://backend/app/services/audit_trail.py#L1-L55)
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [audit_trail.py:169-201](file://backend/app/services/audit_trail.py#L169-L201)
- [audit_trail.py:221-321](file://backend/app/services/audit_trail.py#L221-L321)

### API Layer: Record Proposals
The `/api/v1/records` endpoints implement the user-facing workflow:

| Endpoint | Role Requirement | Purpose |
|---|---:|---|
| `POST /api/v1/records/propose` | `FACULTY` | Create a proposal on-chain and mirror it locally. |
| `POST /api/v1/records/<id>/approve` | `HOD` | Co-sign a pending proposal; if threshold is reached, the contract auto-executes. |
| `GET /api/v1/records/<id>` | Authenticated | Read the authoritative on-chain proposal state. |
| `GET /api/v1/records/pending` | `FACULTY`, `HOD`, `ADMIN` | List locally mirrored pending proposals for dashboards. |

Important validation rules:
- `studentId` must be a positive integer.
- `field` must be a non-empty string.
- `ipfsCid` must be provided and non-empty.
- Course-specific grades prefixed with `grade:` are rejected here and must use the dedicated grade correction flow.

The endpoint writes to the blockchain first and only then updates the local mirror, ensuring chain failures do not leave inconsistent local state.

```mermaid
flowchart TD
Request["POST /records/propose"] --> Validate["Validate studentId, field, ipfsCid"]
Validate --> GradeCheck{"Field starts with 'grade:'?"}
GradeCheck --> |Yes| RejectGrade["Reject: use /grades/corrections"]
GradeCheck --> |No| CallService["Call audit_trail.propose_change"]
CallService --> UpsertMirror["Upsert local Proposal row by onchain_proposal_id"]
UpsertMirror --> Response["Return 201 with proposal details"]
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)

**Section sources**
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [records.py:248-279](file://backend/app/api/records.py#L248-L279)

### Local Proposal Model
The `Proposal` model is a local mirror of on-chain state. Its responsibilities include:
- Storing student ID, field, old/new values, IPFS CID, on-chain proposal ID, status, and timestamps.
- Supporting local-only rejection state for grade corrections.
- Providing a dictionary representation that matches on-chain naming conventions.

The mirror is intentionally secondary: per-proposal reads go directly to the contract, while the mirror enables efficient listing of pending proposals.

**Section sources**
- [proposal.py:1-28](file://backend/app/models/proposal.py#L1-L28)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

### IPFS Evidence Integration
Evidence files such as medical certificates or justification documents are uploaded to IPFS before their CID is included in a proposal. The service:
1. Attempts to pin the file to a local Kubo IPFS daemon.
2. Falls back to Web3.Storage if the local daemon is unreachable.
3. Returns the content identifier, which the frontend includes in the proposal request.

This design keeps heavy evidence off-chain while anchoring its cryptographic reference on-chain.

```mermaid
flowchart TD
File["Evidence File"] --> TryLocal["Try local Kubo IPFS daemon"]
TryLocal --> LocalSuccess{"Local success?"}
LocalSuccess --> |Yes| ReturnCID["Return CID"]
LocalSuccess --> |No| TryWeb3["Try Web3.Storage upload"]
TryWeb3 --> Web3Success{"Web3.Storage success?"}
Web3Success --> |Yes| ReturnCID
Web3Success --> |No| RaiseError["Raise IPFSUploadError"]
```

**Diagram sources**
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)
- [ipfs.py:122-147](file://backend/app/services/ipfs.py#L122-L147)

**Section sources**
- [ipfs.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [ipfs.py:37-147](file://backend/app/services/ipfs.py#L37-L147)

### System Bootstrap: GovernanceRegistry
Although separate from the record-audit workflow, `GovernanceRegistry` establishes the permanent system root administrative address. The backend’s bootstrap endpoint:
1. Validates the bootstrap secret and institutional email.
2. Checks whether the chain root is already locked.
3. Calls `lockRoot` with the configured admin address.
4. Creates or reuses the local ADMIN account after the on-chain lock succeeds.

This ensures that the chain itself prevents repeated bootstrap attempts.

**Section sources**
- [GovernanceRegistry.sol:24-95](file://contracts/contracts/GovernanceRegistry.sol#L24-L95)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [governance_api.py:72-200](file://backend/app/api/governance.py#L72-L200)

### Test Coverage
The test suite validates:
- Role assignment during deployment.
- Proposal creation by instructors.
- Rejection of unauthorized proposers.
- Validation of empty fields and empty IPFS CIDs.
- Approval by HOD leading to execution.
- Rejection of duplicate approvals.
- Rejection of unauthorized approvers.
- Edge case where an instructor also holds an approver role cannot double-sign.
- Full proposal retrieval and post-execution state.

**Section sources**
- [RecordAuditTrail.test.js:35-82](file://contracts/test/RecordAuditTrail.test.js#L35-L82)
- [RecordAuditTrail.test.js:84-129](file://contracts/test/RecordAuditTrail.test.js#L84-L129)
- [RecordAuditTrail.test.js:131-214](file://contracts/test/RecordAuditTrail.test.js#L131-L214)
- [RecordAuditTrail.test.js:216-271](file://contracts/test/RecordAuditTrail.test.js#L216-L271)

## Dependency Analysis
The following diagram shows how the backend depends on the smart contracts and how the API routes coordinate with services and models.

```mermaid
graph LR
API_Records["api/records.py"] --> Service_Audit["services/audit_trail.py"]
API_Records --> Model_Proposal["models/proposal.py"]
Service_Audit --> Contract_RAT["RecordAuditTrail.sol"]
API_Governance["api/governance.py"] --> Service_Gov["services/governance.py"]
Service_Gov --> Contract_GR["GovernanceRegistry.sol"]
API_Records --> IPFS_Service["services/ipfs.py"]
```

**Diagram sources**
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [governance.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [governance_api.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

### Coupling and Cohesion
- `RecordAuditTrail` is self-contained and uses OpenZeppelin access control for role enforcement.
- The backend service layer isolates web3 logic, error mapping, and event decoding.
- API routes focus on HTTP concerns, authentication, validation, and local mirror synchronization.
- The local `Proposal` model improves query performance but does not replace on-chain state.

### External Dependencies
- OpenZeppelin `AccessControl`.
- Hardhat network for development and testing.
- Local Kubo IPFS daemon with Web3.Storage fallback.
- Flask, SQLAlchemy, and web3.py in the backend.

**Section sources**
- [RecordAuditTrail.sol:4-24](file://contracts/contracts/RecordAuditTrail.sol#L4-L24)
- [audit_trail.py:1-11](file://backend/app/services/audit_trail.py#L1-L11)
- [ipfs.py:1-11](file://backend/app/services/ipfs.py#L1-L11)

## Performance Considerations
- **On-chain reads vs local mirror**: Per-proposal reads use the contract to guarantee truthfulness; listing pending proposals uses the local table to avoid scanning chain history.
- **Gas estimation buffer**: Transactions estimate gas and add a safety margin plus a fixed overhead.
- **Event decoding warnings**: Event processing suppresses expected warnings when multiple events are emitted in one transaction.
- **Timeouts**: Blockchain and IPFS operations use explicit timeouts to fail fast under infrastructure issues.
- **Proposal numbering**: Proposal IDs are 1-based and reset on redeployment; the backend upserts local rows by on-chain ID to handle redeployments safely.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Error Scenarios

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `AccessControlUnauthorizedAccount` when proposing | Caller lacks `INSTRUCTOR_ROLE` | Grant `INSTRUCTOR_ROLE` to the instructor account. |
| `NotAnApprover` when approving | Caller lacks `HOD_ROLE` or `EXAM_CONTROLLER_ROLE` | Ensure the approver account has the correct role. |
| `ProposalNotPending` | Proposal already executed or invalid id | Check proposal status and id; only pending proposals can be approved. |
| `AlreadySigned` | Same address signs the same proposal twice | Prevent duplicate approval UI actions; the proposer’s signature is automatic. |
| `EmptyField` | Missing or blank record field | Require a non-empty field in the frontend. |
| `EmptyIpfsCid` | Missing evidence CID | Upload evidence to IPFS first and include the CID. |
| `blockchain_unavailable` | Hardhat node unreachable or misconfigured RPC | Start the Hardhat node and verify `HARDHAT_RPC_URL`. |
| `audit_trail_not_configured` | Missing deployed contract address or ABI | Run the audit-trail deployment script or set the contract address configuration. |
| `ipfs_daemon_unreachable` | Local IPFS daemon not running | Start the local IPFS daemon or configure Web3.Storage fallback. |
| `root_already_locked` | System root already initialized | Do not run bootstrap again; read the existing root admin. |

### Debugging Workflow
1. Verify the backend health and blockchain connectivity.
2. Confirm the deployed contract address and ABI are available.
3. Check role assignments for instructor and approver accounts.
4. Inspect the on-chain proposal using the per-proposal endpoint.
5. Review emitted events for `ProposalCreated`, `ProposalSigned`, and `RecordUpdated`.
6. If evidence is missing, upload to IPFS and retry the proposal.

**Section sources**
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [governance_api.py:27-39](file://backend/app/api/governance.py#L27-L39)

## Conclusion
The RecordAuditTrail contract provides a secure, multi-signature governance mechanism for academic record changes. By requiring an instructor proposal and one authorized approval, it prevents unilateral tampering while keeping the process lightweight. The immutable `RecordUpdated` event anchors each approved change on-chain, and IPFS integration ensures supporting evidence remains accessible and verifiable. The backend cleanly separates HTTP routing, role-based authorization, blockchain interaction, and local mirroring, making the system both auditable and practical for university administration.

For ongoing governance:
- Carefully manage role grants for instructors, HODs, and exam controllers.
- Treat the blockchain as the source of truth and use the local mirror only for performance.
- Pin evidence to IPFS before proposing changes.
- Monitor events and proposal states rather than relying solely on local state.
- Plan application-layer expiration policies around `createdAt` and `executedAt` if business rules require time-bound proposals, since the contract itself does not enforce expiration.

[No sources needed since this section summarizes without analyzing specific files]