# Governance Workflow Endpoints

<cite>
**Referenced Files in This Document**
- [governance.py](file://backend/app/api/governance.py)
- [records.py](file://backend/app/api/records.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [governance_service.py](file://backend/app/services/governance.py)
- [blockchain_service.py](file://backend/app/services/blockchain.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [test_record_proposal.py](file://backend/test_record_proposal.py)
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
This document specifies the multi-signature governance workflow endpoints for EduLedger’s Module 2 audit trail and Phase 0.5 system bootstrap. It covers:

- System root bootstrap and on-chain lock management.
- Record-change proposal submission by faculty.
- HOD approval workflow with automatic execution when two signatures are collected.
- Role-based permissions for faculty, HOD, and exam controller roles.
- Time-based state transitions anchored on-chain through immutable events.
- Integration with smart contracts for immutable record anchoring and IPFS evidence references.

The API is versioned under `/api/v1`. The backend mirrors on-chain proposals locally to support dashboards while treating the blockchain as the source of truth for authoritative state.

## Project Structure
The governance workflow spans Flask API routes, a local database model, blockchain service clients, and Solidity contracts:

```mermaid
graph TB
subgraph "Flask Backend"
A["API: /api/v1/governance/*"]
B["API: /api/v1/records/*"]
C["Model: Proposal"]
D["Service: Governance (root lock)"]
E["Service: Audit Trail (on-chain client)"]
end
subgraph "Blockchain Layer"
F["Contract: GovernanceRegistry"]
G["Contract: RecordAuditTrail"]
end
A --> D
B --> E
D --> F
E --> G
C -. "local mirror" .-> B
```

**Diagram sources**
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [governance_service.py:71-181](file://backend/app/services/governance.py#L71-L181)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [GovernanceRegistry.sol:80-110](file://contracts/contracts/GovernanceRegistry.sol#L80-L110)

**Section sources**
- [governance.py:1-200](file://backend/app/api/governance.py#L1-L200)
- [records.py:1-279](file://backend/app/api/records.py#L1-L279)
- [proposal.py:1-82](file://backend/app/models/proposal.py#L1-L82)
- [governance_service.py:1-181](file://backend/app/services/governance.py#L1-L181)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

## Core Components
- System bootstrap endpoint locks the system root address on-chain before creating an ADMIN user.
- Record-change proposal endpoint anchors a change request on-chain and mirrors it locally.
- Approval endpoint allows HOD to co-sign; once two valid signatures exist, the contract auto-executes the change.
- Proposal model stores a local mirror used for dashboard queries while the chain remains authoritative.
- Blockchain services encapsulate Web3 calls, gas estimation, transaction signing, and error mapping.

Key responsibilities:
- `GET /api/v1/governance/status`: public status of the on-chain root lock and whether an ADMIN exists.
- `POST /api/v1/auth/bootstrap/admin`: one-time bootstrap protected by a shared secret and on-chain lock.
- `POST /api/v1/records/propose`: faculty proposes a record change with IPFS evidence CID.
- `POST /api/v1/records/<id>/approve`: HOD approves; auto-execution occurs at threshold.
- `GET /api/v1/records/<id>`: authoritative proposal view from the contract.
- `GET /api/v1/records/pending`: list of locally mirrored pending proposals.

**Section sources**
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [governance_service.py:71-181](file://backend/app/services/governance.py#L71-L181)

## Architecture Overview
The governance lifecycle combines HTTP endpoints, role checks, blockchain transactions, and immutable events:

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant Auth as "Auth Layer"
participant Chain as "Blockchain Node"
participant Registry as "GovernanceRegistry"
participant Audit as "RecordAuditTrail"
Note over Client,API : Bootstrap flow
Client->>API : POST /auth/bootstrap/admin
API->>Auth : validate bootstrap secret
API->>Chain : call GovernanceRegistry.lockRoot()
Chain-->>Registry : write permanent root lock
Registry-->>Chain : RootLocked event
Chain-->>API : receipt + rootAdmin
API-->>Client : 201 {user, locked, transactionHash}
Note over Client,API : Proposal flow
Client->>API : POST /records/propose
API->>Auth : require FACULTY
API->>Chain : call RecordAuditTrail.proposeChange()
Chain-->>Audit : ProposalCreated + ProposalSigned(1)
Chain-->>API : proposalId + tx hash
API-->>Client : 201 {status : Pending, proposal, event}
Note over Client,API : Approval flow
Client->>API : POST /records/<id>/approve
API->>Auth : require HOD
API->>Chain : call RecordAuditTrail.approve()
Chain-->>Audit : ProposalSigned(2) + RecordUpdated
Chain-->>API : executedAt + event
API-->>Client : 200 {status : Executed, signatureCount : 2}
```

**Diagram sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [records.py:56-245](file://backend/app/api/records.py#L56-L245)

## Detailed Component Analysis

### System Bootstrap Endpoints
These endpoints initialize the system root on-chain and create the first ADMIN account.

- `GET /api/v1/governance/status`
  - Purpose: Publicly report whether the system root is locked and whether an ADMIN user exists.
  - Authentication: None.
  - Success response fields:
    - `locked`: boolean indicating on-chain lock state.
    - `rootAdmin`: string Ethereum address of the locked root admin.
    - `adminUserExists`: boolean presence of an ADMIN user in the database.
  - Error responses:
    - 503 when the blockchain node is unreachable or the GovernanceRegistry address/ABI is unknown.

- `POST /api/v1/auth/bootstrap/admin`
  - Purpose: One-time bootstrap that locks the system root on-chain and creates or reuses an ADMIN account.
  - Authentication: None; protected by a shared bootstrap secret and on-chain lock.
  - Request body fields:
    - `full_name`: string.
    - `email`: institutional email string.
    - `password`: plain text password hashed server-side.
    - `bootstrap_secret`: must match configured secret.
  - Validation and behavior:
    - Missing fields return 400.
    - Invalid institutional domain returns 400.
    - Wrong bootstrap secret returns 403.
    - If root already locked on-chain, returns 409 with root admin details.
    - Chain write happens first; DB update follows.
  - Success response fields:
    - `message`: human-readable result.
    - `user`: created or existing ADMIN user object.
    - `created`: boolean indicating whether a new user was created.
    - `locked`: always true after success.
    - `rootAdmin`: locked root address.
    - `transactionHash`, `blockNumber`, `lockedAt`, `signer`: blockchain metadata.

```mermaid
flowchart TD
Start(["Bootstrap Entry"]) --> ValidateFields["Validate full_name, email, password, bootstrap_secret"]
ValidateFields --> SecretCheck{"Secret matches?"}
SecretCheck --> |No| Return403["Return 403 invalid_bootstrap_secret"]
SecretCheck --> |Yes| EmailDomain["Validate institutional email domain"]
EmailDomain --> DomainOK{"Valid domain?"}
DomainOK --> |No| Return400["Return 400 invalid_email_domain"]
DomainOK --> CheckExisting["Check existing user by email"]
CheckExisting --> ExistingConflict{"Existing non-ADMIN?"}
ExistingConflict --> |Yes| Return409User["Return 409 email_already_registered"]
ExistingConflict --> |No| ReadLock["Read GovernanceRegistry.isLocked()"]
ReadLock --> AlreadyLocked{"Already locked?"}
AlreadyLocked --> |Yes| Return409Chain["Return 409 root_already_locked"]
AlreadyLocked --> |No| LockRoot["Call GovernanceRegistry.lockRoot()"]
LockRoot --> CreateOrReuse["Create ADMIN or reuse existing"]
CreateOrReuse --> Return201["Return 201 with user + chain receipt"]
```

**Diagram sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)

**Section sources**
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [governance_service.py:71-181](file://backend/app/services/governance.py#L71-L181)

### Record Change Proposals
Faculty can propose changes to student records. Each proposal includes an IPFS CID referencing supporting evidence.

- `POST /api/v1/records/propose`
  - Purpose: Anchor a record-change proposal on-chain and mirror it locally.
  - Authentication: Required; role `FACULTY`.
  - Request body fields:
    - `studentId`: positive integer.
    - `field`: non-empty string describing the field being changed.
    - `oldValue`: current value string.
    - `newValue`: proposed value string.
    - `ipfsCid`: non-empty string referencing pinned evidence.
  - Validation rules:
    - Missing or invalid fields return 400.
    - Course-specific grades using `grade:<course_code>` must use the grade corrections flow instead.
  - Behavior:
    - On-chain `proposeChange()` runs first; only then is the local mirror updated.
    - Local mirror upserts by on-chain proposal id to handle redeployments.
  - Success response fields:
    - `status`: typically `Pending`.
    - `proposer_id`: authenticated faculty user id.
    - `proposal`: camelCase proposal object mirroring contract struct.
    - `onchain_proposal_id`: unique id on RecordAuditTrail.
    - `mirror_action`: `created` or `updated`.
    - `transaction_hash`, `block_number`, `signer`, `event`: blockchain metadata.

```mermaid
flowchart TD
PStart(["Propose Entry"]) --> ValidateInput["Validate studentId, field, ipfsCid"]
ValidateInput --> GradeCheck{"field starts with 'grade:'?"}
GradeCheck --> |Yes| RedirectGrades["Return 400 use_grade_corrections"]
GradeCheck --> |No| CallChain["Call RecordAuditTrail.proposeChange()"]
CallChain --> MirrorUpsert["Upsert local Proposal by onchain_proposal_id"]
MirrorUpsert --> CommitDB{"Commit successful?"}
CommitDB --> |No| Return502["Return 502 proposal_mirror_failed"]
CommitDB --> |Yes| Return201["Return 201 with proposal + event"]
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

**Section sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

### HOD Approval Workflow
HOD approvals co-sign proposals. Once two valid signatures exist, the contract auto-executes the change and emits an immutable event.

- `POST /api/v1/records/<proposal_id>/approve`
  - Purpose: Co-sign a pending proposal; auto-execute upon reaching required signatures.
  - Authentication: Required; role `HOD`.
  - URL parameter:
    - `proposal_id`: on-chain proposal id (not local primary key).
  - Body: ignored; signer role comes from token.
  - Validation and behavior:
    - If the proposal does not exist locally, the endpoint reads field from the contract.
    - Grade correction proposals (`grade:<course_code>`) must be approved via the grade corrections flow.
    - Rejected grade corrections cannot be approved.
    - Duplicate approvals are rejected.
  - Success response fields:
    - `status`: `Executed` when threshold reached.
    - `proposal_id`: on-chain id.
    - `transaction_hash`, `block_number`, `signer`, `role`, `signature_count`.
    - `executed_at`: timestamp when executed.
    - `record_updated`: boolean indicating `RecordUpdated` event emission.
    - `event`: event payload including student id, field, old/new values, timestamp, and ipfs cid.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Records API"
participant DB as "Local Proposal Mirror"
participant Chain as "Blockchain Node"
participant Contract as "RecordAuditTrail"
Client->>API : POST /records/<id>/approve
API->>DB : Lookup by onchain_proposal_id
alt Local row exists
DB-->>API : field + status
else No local row
API->>Chain : getProposal(id)
Chain-->>API : field
end
API->>API : Reject if grade : <course_code> or rejected
API->>Chain : approve(id)
Chain-->>Contract : increment signatureCount
alt signatureCount >= REQUIRED_SIGNATURES
Contract-->>Chain : emit RecordUpdated
Chain-->>API : executedAt + event
else Still pending
Chain-->>API : Pending status
end
API->>DB : Update mirror status if present
API-->>Client : 200 with status + event
```

**Diagram sources**
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

**Section sources**
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

### Proposal Query Endpoints
- `GET /api/v1/records/<proposal_id>`
  - Purpose: Authoritative proposal details read directly from the contract.
  - Authentication: Required.
  - Response: Full proposal object including status, signature count, proposer, timestamps, and ipfs cid.

- `GET /api/v1/records/pending`
  - Purpose: List locally mirrored proposals still in `Pending` state for dashboards.
  - Authentication: Required; roles `FACULTY`, `HOD`, `ADMIN`.
  - Response: Array of pending proposals plus count.

**Section sources**
- [records.py:248-279](file://backend/app/api/records.py#L248-L279)

### Data Model: Proposal
The local `Proposal` model mirrors on-chain state for fast dashboard queries. It uses snake_case columns but emits camelCase JSON matching the contract struct.

Key fields:
- `id`: local primary key.
- `student_id`: target student id.
- `field`: record field being changed.
- `old_value`, `new_value`: strings representing current and proposed values.
- `ipfs_cid`: CID of evidence pinned via IPFS.
- `onchain_proposal_id`: unique id on RecordAuditTrail.
- `status`: `Pending`, `Executed`, or local-only `Rejected`.
- `created_at`: creation timestamp.
- Optional grade-correction fields: `proposer_id`, `justification`, `rejection_reason`.

```mermaid
classDiagram
class Proposal {
+int id
+int student_id
+string field
+string old_value
+string new_value
+string ipfs_cid
+int onchain_proposal_id
+string status
+datetime created_at
+int proposer_id
+string justification
+string rejection_reason
+to_dict() dict
}
```

**Diagram sources**
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

**Section sources**
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

### Smart Contract Integration
- GovernanceRegistry
  - Provides a one-time permanent lock of the system root administrative address.
  - Only the deployer can call `lockRoot`; subsequent attempts revert.
  - Views expose `isLocked()` and `rootAdmin()`.

- RecordAuditTrail
  - Multi-sig audit trail requiring two signatures: the instructor’s automatic signature plus one approval from HOD or Exam Controller.
  - Auto-executes when threshold reached and emits `RecordUpdated`.
  - Roles:
    - `INSTRUCTOR_ROLE`: may propose changes.
    - `HOD_ROLE`: may approve.
    - `EXAM_CONTROLLER_ROLE`: may approve.
    - `DEFAULT_ADMIN_ROLE`: manages roles.

```mermaid
classDiagram
class GovernanceRegistry {
+address deployer
+function lockRoot(newRootAdmin) external
+function rootAdmin() external view returns (address)
+function isLocked() external view returns (bool)
<<immutable root lock>>
}
class RecordAuditTrail {
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+uint256 REQUIRED_SIGNATURES
+function proposeChange(studentId, field, oldValue, newValue, ipfsCid) external returns (uint256)
+function approve(proposalId) external
+function getProposal(proposalId) external view returns (Proposal)
+function hasSigned(proposalId, account) external view returns (bool)
+function proposalCount() external view returns (uint256)
<<multi-sig audit trail>>
}
GovernanceRegistry <.. RecordAuditTrail : "separate module contracts"
```

**Diagram sources**
- [GovernanceRegistry.sol:24-110](file://contracts/contracts/GovernanceRegistry.sol#L24-L110)
- [RecordAuditTrail.sol:24-278](file://contracts/contracts/RecordAuditTrail.sol#L24-L278)

**Section sources**
- [GovernanceRegistry.sol:24-110](file://contracts/contracts/GovernanceRegistry.sol#L24-L110)
- [RecordAuditTrail.sol:24-278](file://contracts/contracts/RecordAuditTrail.sol#L24-L278)

## Dependency Analysis
The governance workflow depends on:

- API layer routing and authentication.
- Service layer for blockchain interactions.
- Database model for local proposal mirroring.
- Solidity contracts enforcing immutability and multi-sig logic.

```mermaid
graph LR
RecordsAPI["records.py"] --> AuditService["audit_trail service"]
GovernanceAPI["governance.py"] --> GovernanceService["governance.py service"]
AuditService --> BlockchainError["blockchain.py BlockchainError"]
GovernanceService --> BlockchainError
RecordsAPI --> ProposalModel["models/proposal.py"]
AuditService --> RecordAuditTrail["RecordAuditTrail.sol"]
GovernanceService --> GovernanceRegistry["GovernanceRegistry.sol"]
```

**Diagram sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [blockchain_service.py:21-140](file://backend/app/services/blockchain.py#L21-L140)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [GovernanceRegistry.sol:80-110](file://contracts/contracts/GovernanceRegistry.sol#L80-L110)

**Section sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [blockchain_service.py:21-140](file://backend/app/services/blockchain.py#L21-L140)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [GovernanceRegistry.sol:80-110](file://contracts/contracts/GovernanceRegistry.sol#L80-L110)

## Performance Considerations
- On-chain writes are expensive; the backend performs pre-checks where possible (e.g., reading lock status before attempting bootstrap).
- Gas estimation includes a safety margin to reduce revert risk due to network congestion.
- Local proposal mirroring reduces dashboard load by avoiding chain scans for listing pending proposals.
- Transaction receipts are awaited with timeouts to avoid hanging requests.
- IPFS evidence is referenced by CID rather than embedded, minimizing on-chain storage costs.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:

- Bootstrap disabled:
  - Symptom: 503 with message indicating bootstrap secret is not set.
  - Resolution: Configure `BOOTSTRAP_ADMIN_SECRET` and ensure the backend signer is the registry deployer.

- Root already locked:
  - Symptom: 409 with root admin address returned.
  - Resolution: Do not re-bootstrap; use existing root admin.

- Invalid institutional email domain:
  - Symptom: 400 with domain validation error.
  - Resolution: Use an email belonging to the configured institutional domain.

- Missing evidence CID:
  - Symptom: 400 missing_fields during proposal submission.
  - Resolution: Pin evidence via IPFS and include the CID in the proposal request.

- Course-specific grade corrections:
  - Symptom: 400 use_grade_corrections when proposing `grade:<course_code>`.
  - Resolution: Use the dedicated grade corrections flow.

- Unauthorized approver:
  - Symptom: 403 insufficient_role when non-HOD attempts approval.
  - Resolution: Authenticate as HOD; ADMIN cannot approve per policy.

- Unknown proposal id:
  - Symptom: 404 proposal_not_found.
  - Resolution: Verify the on-chain proposal id used in the URL.

- Blockchain unavailable:
  - Symptom: 503 blockchain_unavailable or blockchain_not_configured.
  - Resolution: Ensure Hardhat node is running and contract addresses/ABIs are configured.

**Section sources**
- [governance.py:27-39](file://backend/app/api/governance.py#L27-L39)
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [blockchain_service.py:21-140](file://backend/app/services/blockchain.py#L21-L140)

## Conclusion
EduLedger’s governance workflow enforces trust through multi-signature approvals and immutable on-chain anchors. Faculty initiate changes with verifiable evidence, HOD approvals finalize them, and the blockchain records every step. The system bootstrap ensures a permanent root lock, preventing unauthorized reconfiguration. Together, these components provide a robust, auditable governance process suitable for academic record integrity.

[No sources needed since this section summarizes without analyzing specific files]