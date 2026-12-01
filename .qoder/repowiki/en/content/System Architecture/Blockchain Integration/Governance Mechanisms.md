# Governance Mechanisms

<cite>
**Referenced Files in This Document**   
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [governance.py (API)](file://backend/app/api/governance.py)
- [governance.py (service)](file://backend/app/services/governance.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [grades.py](file://backend/app/api/grades.py)
- [records.py](file://backend/app/api/records.py)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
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
This document explains the multi-signature governance system implemented by EduLedger. It covers:
- The on-chain GovernanceRegistry contract that permanently locks the system root administrative address.
- The shared role registry used to identify platform actors.
- The RecordAuditTrail contract that implements a two-party approval workflow for sensitive academic record changes.
- The backend API and services that connect web users, the database, IPFS, and the blockchain.
- The proposal lifecycle, including creation, approvals, execution, local mirroring, and rejection behavior.
- Security considerations around role management, vote tampering prevention, and emergency recovery.

The system is intentionally conservative: the root lock is one-time and permanent, proposals are anchored on-chain, and sensitive operations require multiple trusted parties before any change is applied.

## Project Structure
The governance mechanism spans three layers:
- Solidity contracts under `contracts/contracts/`.
- Backend Flask API endpoints under `backend/app/api/`.
- Backend blockchain clients and models under `backend/app/services/` and `backend/app/models/`.

```mermaid
graph TB
subgraph "Frontend / Mobile"
UI["User Interface"]
end
subgraph "Backend"
API_Gov["API: governance.py"]
API_Records["API: records.py"]
API_Grades["API: grades.py"]
Service_Audit["Service: audit_trail.py"]
Service_Gov["Service: governance.py"]
Model_Proposal["Model: proposal.py"]
DB[("Local Database")]
end
subgraph "Blockchain"
Contract_Reg["Contract: GovernanceRegistry"]
Contract_Roles["Contract: EduLedgerRoles"]
Contract_Audit["Contract: RecordAuditTrail"]
end
UI --> API_Gov
UI --> API_Records
UI --> API_Grades
API_Gov --> Service_Gov
API_Records --> Service_Audit
API_Grades --> Service_Audit
Service_Gov --> Contract_Reg
Service_Audit --> Contract_Audit
Contract_Reg --- Contract_Roles
Contract_Audit --- Contract_Roles
API_Records --> Model_Proposal
API_Grades --> Model_Proposal
Model_Proposal --> DB
```

**Diagram sources**
- [governance.py (API):1-201](file://backend/app/api/governance.py#L1-L201)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [governance.py (service):1-182](file://backend/app/services/governance.py#L1-L182)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

**Section sources**
- [governance.py (API):1-201](file://backend/app/api/governance.py#L1-L201)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [governance.py (service):1-182](file://backend/app/services/governance.py#L1-L182)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Core Components
This section summarizes the main building blocks of the governance system.

### GovernanceRegistry
- Purpose: Permanently lock the system root administrative address exactly once.
- Key properties:
  - `deployer`: only the deployer can call `lockRoot`.
  - `_rootAdmin`: locked root address; zero until initialized.
  - `_locked`: one-shot flag preventing re-locking.
- Important events:
  - `RootLocked(address rootAdmin)` emitted when the root is set.
- Errors:
  - `NotDeployer`, `RootAlreadyLocked`, `ZeroRootAddress`.

### EduLedgerRoles
- Purpose: Shared role registry using OpenZeppelin AccessControl.
- Roles:
  - `ADMIN_ROLE` (default admin).
  - `STUDENT_ROLE`, `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE`.
- Admin-only functions:
  - `registerRole(account, role)`.
  - `revokeRoleFrom(account, role)`.
- Utility:
  - `isKnownActor(account)` checks whether an address holds any platform role.

### RecordAuditTrail
- Purpose: Multi-signature audit trail for academic record changes.
- Approval model:
  - Instructor proposes a change; their own signature counts as signature 1.
  - One additional approval from HOD or Exam Controller reaches the threshold of 2 signatures.
  - When the threshold is reached, the proposal becomes Executed and emits `RecordUpdated`.
- Proposal fields:
  - ID, student ID, field name, old value, new value, IPFS CID, proposer, status, signature count, timestamps.
- Events:
  - `ProposalCreated`, `ProposalSigned`, `RecordUpdated`.
- Errors:
  - `NotAnApprover`, `ProposalNotFound`, `ProposalNotPending`, `AlreadySigned`, `EmptyField`, `EmptyIpfsCid`.

### Backend Governance Client
- Reads and writes to GovernanceRegistry through `backend/app/services/governance.py`.
- Uses the backend signer key configured as the deployer account.
- Exposes:
  - `is_locked()`, `root_admin()`, `root_status()`.
  - `lock_root(address)` which sends the one-time lock transaction and returns receipt metadata.

### Backend Audit Trail Client
- Reads and writes to RecordAuditTrail through `backend/app/services/audit_trail.py`.
- Uses separate signer keys for instructor, HOD, and exam controller roles.
- Exposes:
  - `propose_change(...)`: creates a proposal from the instructor signer.
  - `approve_proposal(proposal_id, role)`: approves from HOD or exam controller signer.
  - `get_proposal(proposal_id)`: reads current chain state.

### Local Proposal Mirror
- The `Proposal` model mirrors on-chain proposals for fast dashboard queries.
- States:
  - `Pending`, `Executed`, and local-only `Rejected` for grade corrections.
- Used by both generic record proposals and grade correction workflows.

**Section sources**
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [governance.py (service):1-182](file://backend/app/services/governance.py#L1-L182)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

## Architecture Overview
The governance architecture separates immutable on-chain state from convenient backend APIs and local mirrors.

```mermaid
sequenceDiagram
participant User as "Authenticated User"
participant API as "Flask API"
participant Service as "Blockchain Service"
participant Chain as "Solidity Contract"
participant DB as "Local Database"
Note over User,DB : System bootstrap
User->>API : POST /api/v1/auth/bootstrap/admin
API->>Service : lock_root(admin_root_address)
Service->>Chain : lockRoot(admin_root_address)
Chain-->>Service : RootLocked event + receipt
Service-->>API : {transaction_hash, block_number, root_admin}
API->>DB : Create ADMIN user if missing
API-->>User : 201 Bootstrap success
Note over User,DB : Record-change proposal
User->>API : POST /api/v1/records/propose
API->>Service : propose_change(studentId, field, oldValue, newValue, ipfsCid)
Service->>Chain : proposeChange(...)
Chain-->>Service : ProposalCreated + ProposalSigned
Service-->>API : {proposal_id, status, event}
API->>DB : Upsert Proposal mirror
API-->>User : 201 Proposal created
Note over User,DB : Approval and execution
User->>API : POST /api/v1/records/<id>/approve
API->>Service : approve_proposal(id, "hod")
Service->>Chain : approve(id)
Chain-->>Service : ProposalSigned + RecordUpdated
Service-->>API : {status=Executed, executed_at, event}
API->>DB : Update mirror status
API-->>User : 200 Approved and executed
```

**Diagram sources**
- [governance.py (API):72-201](file://backend/app/api/governance.py#L72-L201)
- [governance.py (service):108-182](file://backend/app/services/governance.py#L108-L182)
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

## Detailed Component Analysis

### GovernanceRegistry: Permanent Root Lock
The GovernanceRegistry enforces a one-time initialization of the system root. Only the deployer may call `lockRoot`, and once called, no further lock attempts are accepted.

```mermaid
flowchart TD
Start(["Call lockRoot(newRootAdmin)"]) --> CheckDeployer{"Caller == deployer?"}
CheckDeployer --> |No| RevertDeployer["Revert NotDeployer"]
CheckDeployer --> |Yes| CheckLocked{"Already locked?"}
CheckLocked --> |Yes| RevertLocked["Revert RootAlreadyLocked"]
CheckLocked --> |No| CheckZero{"newRootAdmin == zero address?"}
CheckZero --> |Yes| RevertZero["Revert ZeroRootAddress"]
CheckZero --> |No| SetState["Set _locked = true<br/>Set _rootAdmin = newRootAdmin"]
SetState --> EmitEvent["Emit RootLocked(newRootAdmin)"]
EmitEvent --> End(["Return"])
```

**Diagram sources**
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

Key behaviors:
- The root lock is irreversible.
- Tests verify initial unlocked state, successful locking, duplicate lock rejection, zero-address rejection, and non-deployer rejection.

**Section sources**
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [GovernanceRegistry.test.js:1-64](file://contracts/test/GovernanceRegistry.test.js#L1-L64)

### Role Management with EduLedgerRoles
EduLedgerRoles centralizes role definitions and uses AccessControl for permission checks.

```mermaid
classDiagram
class EduLedgerRoles {
+bytes32 ADMIN_ROLE
+bytes32 STUDENT_ROLE
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+constructor(admin)
+registerRole(account, role) void
+revokeRoleFrom(account, role) void
+isKnownActor(account) bool
}
```

**Diagram sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

Important points:
- The constructor grants `DEFAULT_ADMIN_ROLE` to the provided admin address.
- Role registration and revocation are restricted to the default admin.
- Contracts such as RecordAuditTrail define their own role constants but share the same naming convention and access-control pattern.

**Section sources**
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)

### RecordAuditTrail: Two-Signature Proposal Workflow
RecordAuditTrail implements the core multi-signature logic. An instructor proposes a change, and an approver (HOD or Exam Controller) co-signs it. Once two valid signatures exist, the proposal executes automatically.

```mermaid
flowchart TD
Propose["Instructor calls proposeChange(...)"] --> ValidateFields["Validate field and ipfsCid"]
ValidateFields --> CreateProposal["Create Proposal with status Pending<br/>signatureCount = 1"]
CreateProposal --> EmitCreated["Emit ProposalCreated"]
EmitCreated --> EmitProposerSigned["Emit ProposalSigned(count=1)"]
Approve["Approver calls approve(proposalId)"] --> CheckProposal["Check proposal exists and is Pending"]
CheckProposal --> CheckDoubleSign{"Signer already signed?"}
CheckDoubleSign --> |Yes| RevertDouble["Revert AlreadySigned"]
CheckDoubleSign --> |No| AddSignature["Mark signer as signed<br/>Increment signatureCount"]
AddSignature --> EmitApproved["Emit ProposalSigned(count)"]
EmitApproved --> Threshold{"signatureCount >= REQUIRED_SIGNATURES?"}
Threshold --> |No| WaitApproval["Proposal remains Pending"]
Threshold --> |Yes| Execute["Set status = Executed<br/>Set executedAt"]
Execute --> EmitUpdated["Emit RecordUpdated"]
```

**Diagram sources**
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

Key design decisions:
- The proposer’s own signature counts toward the threshold.
- Duplicate signing is prevented per address per proposal.
- Execution is automatic and cannot be vetoed after reaching the required signatures.
- The `RecordUpdated` event is the immutable audit anchor.

**Section sources**
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

### Backend Governance Bootstrap Flow
The bootstrap endpoint performs a secure one-time initialization:
1. Validates request fields and institutional email domain.
2. Checks the bootstrap secret.
3. Prevents conflicts with existing non-admin users.
4. Reads on-chain lock status without spending gas.
5. Calls `lockRoot` with the configured admin root address.
6. Creates or preserves the local ADMIN user.

```mermaid
sequenceDiagram
participant Client as "Bootstrap Client"
participant API as "POST /auth/bootstrap/admin"
participant GovSvc as "governance.service.lock_root"
participant Chain as "GovernanceRegistry"
participant DB as "Database"
Client->>API : {full_name, email, password, bootstrap_secret}
API->>API : Validate fields, email domain, bootstrap secret
API->>DB : Check existing user by email
API->>GovSvc : root_status()
alt Root already locked
GovSvc-->>API : locked=true
API-->>Client : 409 root_already_locked
else Root not locked
API->>GovSvc : lock_root(ADMIN_ROOT_ADDRESS)
GovSvc->>Chain : lockRoot(ADMIN_ROOT_ADDRESS)
Chain-->>GovSvc : RootLocked + receipt
GovSvc-->>API : {transaction_hash, block_number, root_admin}
API->>DB : Create ADMIN user if missing
API-->>Client : 201 bootstrap success
end
```

**Diagram sources**
- [governance.py (API):72-201](file://backend/app/api/governance.py#L72-L201)
- [governance.py (service):108-182](file://backend/app/services/governance.py#L108-L182)

**Section sources**
- [governance.py (API):1-201](file://backend/app/api/governance.py#L1-L201)
- [governance.py (service):1-182](file://backend/app/services/governance.py#L1-L182)

### Generic Record Change Proposal Flow
Generic record changes use `/api/v1/records/propose` and `/api/v1/records/<id>/approve`.

```mermaid
sequenceDiagram
participant Faculty as "Faculty User"
participant RecordsAPI as "POST /records/propose"
participant AuditSvc as "audit_trail.propose_change"
participant AuditChain as "RecordAuditTrail.proposeChange"
participant DB as "Proposal Mirror"
Faculty->>RecordsAPI : {studentId, field, oldValue, newValue, ipfsCid}
RecordsAPI->>RecordsAPI : Validate inputs
RecordsAPI->>AuditSvc : propose_change(...)
AuditSvc->>AuditChain : proposeChange(...)
AuditChain-->>AuditSvc : ProposalCreated + ProposalSigned
AuditSvc-->>RecordsAPI : {proposal_id, status, event}
RecordsAPI->>DB : Upsert Proposal mirror
RecordsAPI-->>Faculty : 201 Proposal created
participant Hod as "HOD User"
participant ApproveAPI as "POST /records/<id>/approve"
participant ApproveSvc as "audit_trail.approve_proposal"
Hod->>ApproveAPI : Approve on-chain proposal id
ApproveAPI->>ApproveAPI : Route validation and grade-correction guard
ApproveAPI->>ApproveSvc : approve_proposal(id, "hod")
ApproveSvc->>AuditChain : approve(id)
AuditChain-->>ApproveSvc : ProposalSigned + RecordUpdated
ApproveSvc-->>ApproveAPI : {status=Executed, executed_at}
ApproveAPI->>DB : Update mirror status
ApproveAPI-->>Hod : 200 Approved and executed
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

### Grade Correction Flow with Local Veto
Grade corrections add extra safeguards:
- A faculty member proposes a correction for a specific course grade.
- The corresponding grade row is locked by the proposal.
- Evidence is pinned to IPFS and its CID is stored on-chain.
- HOD approval executes the change and unlocks the grade.
- HOD rejection is off-chain only: the grade stays unchanged and the proposal mirror becomes `Rejected`.

```mermaid
flowchart TD
Start(["POST /grades/corrections"]) --> Validate["Validate student_id, course_code, new_grade, justification"]
Validate --> LockGrade["SELECT ... FOR UPDATE on Grade row"]
LockGrade --> Exists{"Grade exists and not locked?"}
Exists --> |No| ErrorLocked["Return error: grade not found or locked"]
Exists --> |Yes| PinEvidence["Pin evidence JSON to IPFS"]
PinEvidence --> OnChainPropose["audit_trail.propose_change(field='grade:<course>', old, new, ipfsCid)"]
OnChainPropose --> Mirror["Upsert Proposal mirror"]
Mirror --> ApplyLock["Set grade.locked_by_proposal_id"]
ApplyLock --> ReturnCreated["Return 201 correction created"]
subgraph "HOD Decision"
Approve["POST /grades/corrections/<id>/approve"] --> ChainApprove["approve_proposal(id, 'hod')"]
ChainApprove --> Executed{"On-chain status = Executed?"}
Executed --> |Yes| ApplyGrade["Update grade.grade_value<br/>Clear lock<br/>Update mirror status"]
Executed --> |No| ReturnPartial["Return error: not executed on-chain"]
Reject["POST /grades/corrections/<id>/reject"] --> OffChainReject["Set proposal.status = Rejected<br/>Store rejection_reason<br/>Clear grade lock"]
end
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:257-419](file://backend/app/api/grades.py#L257-L419)
- [proposal.py:21-83](file://backend/app/models/proposal.py#L21-L83)

Important notes:
- The on-chain proposal remains `Pending` even after an off-chain rejection.
- The local `Rejected` state prevents later misuse of the generic approve route.
- Row-level locking prevents concurrent proposals and approve/reject races.

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

### Time-Based Expiration and Veto Capabilities
Current implementation details:
- There is no on-chain time-based expiration for proposals.
- There is no on-chain veto function.
- Execution occurs immediately when the required number of signatures is reached.
- For grade corrections, the HOD can reject off-chain, releasing the local lock without changing on-chain state.

Implications:
- Pending proposals remain pending indefinitely unless approved or rejected locally.
- Auditors should treat the on-chain `RecordUpdated` event as the final authority for executed changes.
- Off-chain rejection is an administrative decision recorded locally, not a blockchain-enforced veto.

**Section sources**
- [RecordAuditTrail.sol:42-66](file://contracts/contracts/RecordAuditTrail.sol#L42-L66)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

### Audit Trail Generation
The audit trail is anchored by on-chain events:
- `ProposalCreated`: records who proposed, what changed, and where evidence is stored.
- `ProposalSigned`: records each valid signature, including the proposer’s initial signature.
- `RecordUpdated`: records the final executed change, timestamp, and evidence CID.

The backend service decodes these events and normalizes proposal data into consistent JSON shapes. The local `Proposal` table provides fast dashboards but is explicitly described as a mirror rather than the source of truth.

**Section sources**
- [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)
- [audit_trail.py:150-167](file://backend/app/services/audit_trail.py#L150-L167)
- [audit_trail.py:221-249](file://backend/app/services/audit_trail.py#L221-L249)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

## Dependency Analysis
The governance system has clear layering and explicit dependencies.

```mermaid
graph LR
API_Gov["API: governance.py"] --> Svc_Gov["Service: governance.py"]
API_Records["API: records.py"] --> Svc_Audit["Service: audit_trail.py"]
API_Grades["API: grades.py"] --> Svc_Audit
Svc_Audit --> Model_Proposal["Model: proposal.py"]
Svc_Gov --> Contract_Reg["Contract: GovernanceRegistry"]
Svc_Audit --> Contract_Audit["Contract: RecordAuditTrail"]
Contract_Audit --> Contract_Roles["Contract: EduLedgerRoles"]
```

**Diagram sources**
- [governance.py (API):1-201](file://backend/app/api/governance.py#L1-L201)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [governance.py (service):1-182](file://backend/app/services/governance.py#L1-L182)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)

Coupling and cohesion observations:
- API endpoints depend on services, not directly on Web3.
- Services encapsulate blockchain configuration, artifact loading, signing, and error mapping.
- Contracts are cohesive: GovernanceRegistry handles root initialization, RecordAuditTrail handles proposals, EduLedgerRoles defines shared roles.
- The local proposal model is loosely coupled to the chain; it mirrors state for performance and usability.

Potential risks:
- If the backend signer keys are misconfigured, transactions will fail with role-related errors.
- If the deployed contract addresses or ABIs are missing, services raise configuration errors.
- Local mirrors can drift if redeployments occur without resetting local state.

**Section sources**
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [governance.py (service):27-68](file://backend/app/services/governance.py#L27-L68)

## Performance Considerations
- Read-heavy dashboards use the local `Proposal` mirror instead of scanning chain history.
- View calls (`isLocked`, `rootAdmin`, `getProposal`) are cheap read-only operations.
- Write paths involve network latency and gas estimation; services add a gas buffer and wait for receipts.
- Grade correction flows hold database rows with `SELECT ... FOR UPDATE` to serialize concurrent operations on the same grade.
- Event decoding is wrapped with warnings suppressed because a single transaction may emit multiple events.

Recommendations:
- Keep the local mirror synchronized after deployments.
- Monitor blockchain connectivity and RPC timeouts.
- Avoid unnecessary repeated reads of the same proposal; cache results at the API layer when appropriate.
- Use the on-chain `getProposal` endpoint for authoritative state when consistency matters more than speed.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Bootstrap Fails Because Root Is Already Locked
Symptoms:
- Bootstrap returns a conflict indicating the root is already locked.
- The response includes the locked root address.

Likely causes:
- The system was bootstrapped previously on the same chain.
- A previous deployment locked the root to another address.

Resolution:
- Inspect the returned `rootAdmin`.
- Do not attempt another bootstrap; the contract rejects duplicate locks.
- If testing on a fresh chain, reset the chain or deploy a new GovernanceRegistry.

**Section sources**
- [governance.py (API):147-163](file://backend/app/api/governance.py#L147-L163)
- [governance.py (service):145-164](file://backend/app/services/governance.py#L145-L164)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

### Non-Deployer Tries to Lock Root
Symptoms:
- Error indicates the caller is not the deployer.
- The backend maps this to a blockchain error code.

Likely causes:
- `BACKEND_SIGNER_PRIVATE_KEY` does not match the GovernanceRegistry deployer account.

Resolution:
- Configure the backend signer to the deployer account.
- Verify the deployed contract address and ABI.

**Section sources**
- [governance.py (service):154-159](file://backend/app/services/governance.py#L154-L159)
- [GovernanceRegistry.sol:80-83](file://contracts/contracts/GovernanceRegistry.sol#L80-L83)

### Proposal Creation Fails With Missing Role
Symptoms:
- Audit trail error indicates the signer does not hold `INSTRUCTOR_ROLE`.

Likely causes:
- The instructor signer account lacks the required role on RecordAuditTrail.
- The wrong private key is configured.

Resolution:
- Grant `INSTRUCTOR_ROLE` to the configured instructor signer.
- Confirm the contract address and ABI are correct.

**Section sources**
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)
- [audit_trail.py:118-133](file://backend/app/services/audit_trail.py#L118-L133)
- [RecordAuditTrail.sol:172-180](file://contracts/contracts/RecordAuditTrail.sol#L172-L180)

### Approval Fails Because Signer Is Not an Approver
Symptoms:
- Audit trail error indicates the signer is not an approver.

Likely causes:
- The HOD or exam controller signer lacks `HOD_ROLE` or `EXAM_CONTROLLER_ROLE`.
- The wrong role string is passed to `approve_proposal`.

Resolution:
- Grant the correct approver role to the signer account.
- Ensure the API uses the correct role mapping.

**Section sources**
- [audit_trail.py:28-32](file://backend/app/services/audit_trail.py#L28-L32)
- [audit_trail.py:285-306](file://backend/app/services/audit_trail.py#L285-L306)
- [RecordAuditTrail.sol:137-143](file://contracts/contracts/RecordAuditTrail.sol#L137-L143)

### Duplicate Signature Attempt
Symptoms:
- Error indicates an address already signed the proposal.

Likely causes:
- The same approver address attempted to approve again.

Resolution:
- Do not retry approval for the same proposal.
- Check `hasSigned` on-chain before enabling the approve button in the UI.

**Section sources**
- [RecordAuditTrail.sol:217-227](file://contracts/contracts/RecordAuditTrail.sol#L217-L227)
- [RecordAuditTrail.sol:266-267](file://contracts/contracts/RecordAuditTrail.sol#L266-L267)

### Grade Correction Locked But No Local Mirror Found
Symptoms:
- Approve or reject fails because the grade row is locked but no local proposal mirror is found.

Likely causes:
- The proposal was created by another client or during a chain reset.
- The local mirror was not persisted or was cleared.

Resolution:
- Use the on-chain proposal ID from the grade lock.
- Recreate or reconcile the local mirror if necessary.
- Treat the on-chain state as authoritative.

**Section sources**
- [grades.py:268-295](file://backend/app/api/grades.py#L268-L295)
- [records.py:186-206](file://backend/app/api/records.py#L186-L206)

### Blockchain Unavailable or Not Configured
Symptoms:
- Errors indicate the blockchain node is unreachable or the contract address/ABI is unknown.

Likely causes:
- Hardhat node is not running.
- Contract deployment artifacts are missing.
- Configuration variables are incorrect.

Resolution:
- Start the local blockchain node.
- Run the appropriate deployment script.
- Verify `HARDHAT_RPC_URL`, `CONTRACT_ADDRESSES`, and artifact paths.

**Section sources**
- [governance.py (service):32-68](file://backend/app/services/governance.py#L32-L68)
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)

## Conclusion
EduLedger’s governance system combines a permanent on-chain root lock, role-based permissions, and a two-signature proposal workflow to protect sensitive academic records. The system emphasizes immutability, auditability, and clear separation between on-chain truth and backend convenience.

Key takeaways:
- The GovernanceRegistry lock is one-time and irreversible.
- RecordAuditTrail requires an instructor proposal plus one approver signature before execution.
- Grade corrections add local locking, IPFS evidence, and an off-chain rejection path.
- The backend maps blockchain errors to structured API responses and maintains a local proposal mirror for performance.
- Emergency recovery depends on protecting signer keys, preserving deployment artifacts, and understanding that on-chain state cannot be undone once executed.

For future enhancements, consider adding time-based proposal expiration, explicit veto mechanisms, and automated mirror reconciliation tools, while preserving the current security guarantees around signatures and role enforcement.

[No sources needed since this section summarizes without analyzing specific files]