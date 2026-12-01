# Proposal Model

<cite>
**Referenced Files in This Document**   
- [proposal.py](file://backend/app/models/proposal.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [records.py](file://backend/app/api/records.py)
- [ipfs.py](file://backend/app/api/ipfs.py)
- [services_ipfs.py](file://backend/app/services/ipfs.py)
- [PendingApprovalsCard.jsx](file://frontend/src/components/hod/PendingApprovalsCard.jsx)
- [records.js](file://frontend/src/lib/records.js)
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
This document describes the data model and workflow for the Proposal entity that implements multi-signature governance over academic record changes. The system combines:

- A local database mirror for fast dashboard queries.
- An on-chain `RecordAuditTrail` contract as the authoritative source of truth.
- IPFS-based evidence storage for tamper-proof justification documents.
- Collaborative approval by HOD and Exam Controller roles.
- Frontend components that drive proposal creation, signature collection, and execution feedback.

The Proposal lifecycle starts when an instructor proposes a change, continues while signatures are collected, and ends when the required threshold is reached and the change executes on-chain. There is no on-chain rejection state; grade corrections may be rejected locally before reaching the audit trail.

## Project Structure
The Proposal implementation spans backend models, services, API endpoints, Solidity contracts, frontend UI, and IPFS integration:

```mermaid
graph TB
subgraph "Frontend"
FAC["Instructor UI"]
HOD_UI["HOD PendingApprovalsCard"]
RECORDS_LIB["records.js"]
end
subgraph "Backend API"
RECORDS_API["records.py<br/>propose / approve / get / pending"]
IPFS_API["ipfs.py<br/>upload"]
end
subgraph "Backend Services"
AUDIT["audit_trail.py<br/>RecordAuditTrail client"]
IPFS_SVC["services/ipfs.py<br/>IPFS pinning"]
end
subgraph "Data Layer"
DB_PROPOSAL["models/proposal.py<br/>Proposal table"]
DB_RECORDS["Local proposals table"]
end
subgraph "Blockchain"
CONTRACT["RecordAuditTrail.sol"]
end
FAC --> RECORDS_LIB
FAC --> IPFS_API
FAC --> RECORDS_API
HOD_UI --> RECORDS_API
RECORDS_API --> AUDIT
RECORDS_API --> DB_PROPOSAL
IPFS_API --> IPFS_SVC
AUDIT --> CONTRACT
DB_PROPOSAL --> DB_RECORDS
```

**Diagram sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [ipfs.py:29-41](file://backend/app/api/ipfs.py#L29-L41)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [services_ipfs.py:1-37](file://backend/app/services/ipfs.py#L1-L37)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [PendingApprovalsCard.jsx:71-181](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L71-L181)
- [records.js:28-38](file://frontend/src/lib/records.js#L28-L38)

**Section sources**
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [proposal.py:1-16](file://backend/app/models/proposal.py#L1-L16)

## Core Components
The Proposal model has two synchronized layers:

| Layer | Responsibility | Source of Truth |
|---|---|---|
| Local `Proposal` model | Mirrors on-chain proposals for fast listing and dashboard UX | Not authoritative; refreshed by API calls |
| On-chain `RecordAuditTrail.Proposal` | Stores immutable proposal state, signatures, timestamps, and execution events | Authoritative |
| IPFS evidence | Stores supporting documents referenced by CID | Evidence integrity via content addressing |
| Backend services | Translate authenticated requests into role-specific blockchain transactions | Orchestrates flow |
| Frontend components | Drive proposal creation, evidence upload, approval actions, and status display | User interaction layer |

Key design rules:

- The chain remains the source of truth for proposal state, signature count, and execution.
- The local `proposals` table exists to avoid scanning chain history for pending lists.
- Evidence must be pinned to IPFS before proposing; the CID is anchored on-chain.
- Approval is restricted to configured approver signers; the current API route enforces HOD authentication.
- Grade corrections use a specialized correction flow; generic `/records/propose` rejects course-specific grade fields.

**Section sources**
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [audit_trail.py:1-11](file://backend/app/services/audit_trail.py#L1-L11)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)

## Architecture Overview
The Proposal architecture connects user roles, backend APIs, blockchain roles, and off-chain evidence storage.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant Frontend as "Frontend"
participant RecordsAPI as "records.py"
participant AuditService as "audit_trail.py"
participant Contract as "RecordAuditTrail.sol"
participant IPFSAPI as "ipfs.py"
participant IPFSService as "services/ipfs.py"
participant HOD as "HOD"
Instructor->>Frontend : Upload evidence file
Frontend->>IPFSAPI : POST /api/v1/ipfs/upload
IPFSAPI->>IPFSService : Pin file to IPFS
IPFSService-->>IPFSAPI : Return CID and gateway URL
IPFSAPI-->>Frontend : {cid, gateway_url}
Instructor->>RecordsAPI : POST /api/v1/records/propose
RecordsAPI->>AuditService : propose_change(studentId, field, oldValue, newValue, ipfsCid)
AuditService->>Contract : proposeChange()
Contract-->>AuditService : ProposalCreated + ProposalSigned
AuditService-->>RecordsAPI : proposal_id, status, event
RecordsAPI->>RecordsAPI : Upsert local Proposal mirror
RecordsAPI-->>Instructor : 201 with proposal details
HOD->>RecordsAPI : POST /api/v1/records/<id>/approve
RecordsAPI->>AuditService : approve_proposal(id, "hod")
AuditService->>Contract : approve()
Contract-->>AuditService : RecordUpdated (threshold reached)
AuditService-->>RecordsAPI : executed status, signature_count
RecordsAPI->>RecordsAPI : Sync local mirror status
RecordsAPI-->>HOD : Execution result
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [ipfs.py:29-41](file://backend/app/api/ipfs.py#L29-L41)
- [services_ipfs.py:1-37](file://backend/app/services/ipfs.py#L1-L37)

## Detailed Component Analysis

### Proposal Data Model
The local `Proposal` model mirrors the on-chain proposal structure while adding local-only fields for administrative purposes.

| Field | Purpose | Notes |
|---|---|---|
| `id` | Primary key of the local row | Distinct from on-chain proposal id |
| `student_id` | Student whose record is changing | Intentionally not a foreign key to students |
| `field` | Record field being changed | Examples include attendance or generic grade fields |
| `old_value` | Current value before change | Stored as string |
| `new_value` | Proposed value after change | Stored as string |
| `ipfs_cid` | CID of pinned justification evidence | Required for audit trail |
| `onchain_proposal_id` | Join key to `RecordAuditTrail` proposal id | Unique index |
| `status` | Lifecycle state | `Pending`, `Executed`, or local-only `Rejected` |
| `created_at` | Creation timestamp | Used for ordering pending proposals |
| `proposer_id` | Local faculty proposer for grade corrections | Not persisted in current mirror schema |
| `justification` | Human-readable justification text | Grade-correction specific |
| `rejection_reason` | HOD rejection reason | Grade-correction specific |

The `to_dict()` method emits camelCase keys matching the on-chain struct so API consumers see consistent naming between local and chain views.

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
class ProposalStatus {
<<enum>>
Pending
Executed
Rejected
}
Proposal --> ProposalStatus : "uses"
```

**Diagram sources**
- [proposal.py:21-28](file://backend/app/models/proposal.py#L21-L28)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

**Section sources**
- [proposal.py:1-16](file://backend/app/models/proposal.py#L1-L16)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

### On-Chain Proposal State
The `RecordAuditTrail` contract defines the authoritative proposal lifecycle.

Key contract elements:

- Roles: `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE`.
- Required signatures: `REQUIRED_SIGNATURES = 2`.
- Proposal states: `Pending` and `Executed`.
- Proposer’s own signature counts as one; one additional approval triggers execution.
- Events anchor immutable audit records: `ProposalCreated`, `ProposalSigned`, `RecordUpdated`.
- No on-chain rejection state; rejection is handled off-chain for grade corrections.

```mermaid
stateDiagram-v2
[*] --> Pending
Pending --> Executed : "signatureCount >= REQUIRED_SIGNATURES"
Executed --> [*]
```

**Diagram sources**
- [RecordAuditTrail.sol:42-66](file://contracts/contracts/RecordAuditTrail.sol#L42-L66)
- [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)
- [RecordAuditTrail.sol:42-66](file://contracts/contracts/RecordAuditTrail.sol#L42-L66)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

### Proposal Lifecycle Workflow
The lifecycle proceeds through creation, evidence anchoring, signature collection, and execution.

```mermaid
flowchart TD
Start(["Start"]) --> PrepareEvidence["Prepare justification evidence"]
PrepareEvidence --> UploadIPFS["Upload evidence to IPFS"]
UploadIPFS --> GetCID["Receive IPFS CID"]
GetCID --> CreateProposal["Create proposal via /records/propose"]
CreateProposal --> AnchorOnChain["Anchor proposal on RecordAuditTrail"]
AnchorOnChain --> CollectSignatures["Collect second signature"]
CollectSignatures --> ThresholdReached{"Signature count >= 2?"}
ThresholdReached --> |No| WaitApproval["Wait for HOD or Exam Controller approval"]
ThresholdReached --> |Yes| ExecuteChange["Auto-execute change and emit RecordUpdated"]
ExecuteChange --> UpdateMirror["Sync local Proposal mirror"]
UpdateMirror --> End(["End"])
WaitApproval --> CollectSignatures
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)

### Signature Collection Mechanism
Signature collection is enforced by the contract and mirrored by the backend:

- The instructor’s proposal call automatically records one signature.
- An approver must hold `HOD_ROLE` or `EXAM_CONTROLLER_ROLE`.
- Each address can sign only once per proposal.
- When the signature count reaches `REQUIRED_SIGNATURES`, the proposal transitions to `Executed`.
- The backend maps contract reverts to structured error codes such as `already_signed`, `not_an_approver`, and `proposal_not_pending`.

```mermaid
flowchart TD
ApproveCall["Approve called"] --> CheckRole["Check approver role"]
CheckRole --> RoleValid{"Caller is HOD or Exam Controller?"}
RoleValid --> |No| RejectNotApprover["Reject: not_an_approver"]
RoleValid --> |Yes| LoadProposal["Load proposal from chain"]
LoadProposal --> Exists{"Proposal exists?"}
Exists --> |No| RejectNotFound["Reject: proposal_not_found"]
Exists --> |Yes| PendingCheck{"Proposal is Pending?"}
PendingCheck --> |No| RejectNotPending["Reject: proposal_not_pending"]
PendingCheck --> |Yes| AlreadySignedCheck{"Already signed?"}
AlreadySignedCheck --> |Yes| RejectAlreadySigned["Reject: already_signed"]
AlreadySignedCheck --> |No| AddSignature["Increment signatureCount"]
AddSignature --> Threshold{"signatureCount >= 2?"}
Threshold --> |No| EmitSigned["Emit ProposalSigned"]
Threshold --> |Yes| SetExecuted["Set status Executed and executedAt"]
SetExecuted --> EmitRecordUpdated["Emit RecordUpdated"]
EmitSigned --> End(["Done"])
EmitRecordUpdated --> End
RejectNotApprover --> End
RejectNotFound --> End
RejectNotPending --> End
RejectAlreadySigned --> End
```

**Diagram sources**
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

**Section sources**
- [RecordAuditTrail.sol:137-143](file://contracts/contracts/RecordAuditTrail.sol#L137-L143)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)
- [audit_trail.py:28-55](file://backend/app/services/audit_trail.py#L28-L55)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

### Approval Thresholds and Time-Based Expiration
- Approval threshold: exactly two valid signatures are required.
- The first signature is implicit from the instructor who creates the proposal.
- The second signature comes from an approved HOD or Exam Controller signer.
- There is no time-based expiration in the contract or backend logic.
- A proposal remains `Pending` indefinitely until either approved or rejected off-chain.
- For grade corrections, the backend supports a local `Rejected` state that prevents further approval through the generic records endpoint.

**Section sources**
- [RecordAuditTrail.sol:42-51](file://contracts/contracts/RecordAuditTrail.sol#L42-L51)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [proposal.py:21-28](file://backend/app/models/proposal.py#L21-L28)
- [records.py:186-206](file://backend/app/api/records.py#L186-L206)

### Integration with HOD and Exam Controller Roles
The contract defines both HOD and Exam Controller as approvers, but the current backend approval endpoint restricts approval to the HOD role:

- Contract-level approvers: `HOD_ROLE` and `EXAM_CONTROLLER_ROLE`.
- Backend approval route: requires `HOD` authentication.
- Backend service maps role names to signer configuration keys: `hod` and `exam_controller`.
- The frontend HOD component displays pending approvals and triggers the approve action.

```mermaid
graph LR
INSTRUCTOR["INSTRUCTOR_ROLE"] --> PROPOSE["proposeChange()"]
HOD["HOD_ROLE"] --> APPROVE["approve()"]
EXAM["EXAM_CONTROLLER_ROLE"] --> APPROVE
APPROVE --> EXECUTE["Execute if signatureCount >= 2"]
```

**Diagram sources**
- [RecordAuditTrail.sol:29-36](file://contracts/contracts/RecordAuditTrail.sol#L29-L36)
- [RecordAuditTrail.sol:137-143](file://contracts/contracts/RecordAuditTrail.sol#L137-L143)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)
- [audit_trail.py:28-32](file://backend/app/services/audit_trail.py#L28-L32)
- [records.py:170-184](file://backend/app/api/records.py#L170-L184)

**Section sources**
- [RecordAuditTrail.sol:29-36](file://contracts/contracts/RecordAuditTrail.sol#L29-L36)
- [audit_trail.py:28-32](file://backend/app/services/audit_trail.py#L28-L32)
- [records.py:170-184](file://backend/app/api/records.py#L170-L184)
- [PendingApprovalsCard.jsx:71-181](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L71-L181)

### Evidence Storage Integration with IPFS
Evidence is stored off-chain using IPFS and referenced on-chain by CID:

- Frontend uploads evidence via `/api/v1/ipfs/upload`.
- Backend validates file type and size.
- Service pins files to a local IPFS daemon, falling back to Web3.Storage.
- The returned CID is included in the proposal payload.
- The contract stores the CID as part of the proposal and emits it in `RecordUpdated`.
- Frontend renders the CID and provides a gateway link for viewing evidence.

```mermaid
flowchart TD
FileSelect["Select evidence file"] --> Validate["Validate type and size"]
Validate --> Upload["POST /api/v1/ipfs/upload"]
Upload --> LocalIPFS["Try local IPFS daemon"]
LocalIPFS --> Fallback{"Local daemon reachable?"}
Fallback --> |No| Web3Storage["Fallback to Web3.Storage"]
Fallback --> |Yes| PinSuccess["Pin success"]
Web3Storage --> Success["Return CID"]
PinSuccess --> Success
Success --> UseCID["Use CID in proposal"]
```

**Diagram sources**
- [ipfs.py:19-41](file://backend/app/api/ipfs.py#L19-L41)
- [services_ipfs.py:1-37](file://backend/app/services/ipfs.py#L1-L37)
- [records.py:83-105](file://backend/app/api/records.py#L83-L105)
- [RecordAuditTrail.sol:172-200](file://contracts/contracts/RecordAuditTrail.sol#L172-L200)
- [records.js:28-38](file://frontend/src/lib/records.js#L28-L38)

**Section sources**
- [ipfs.py:1-41](file://backend/app/api/ipfs.py#L1-L41)
- [services_ipfs.py:1-37](file://backend/app/services/ipfs.py#L1-L37)
- [records.py:83-105](file://backend/app/api/records.py#L83-L105)
- [RecordAuditTrail.sol:172-200](file://contracts/contracts/RecordAuditTrail.sol#L172-L200)
- [records.js:13-55](file://frontend/src/lib/records.js#L13-L55)

### Example Workflows

#### Proposal Creation
1. Instructor prepares justification evidence.
2. Frontend uploads evidence to IPFS and receives a CID.
3. Instructor submits a proposal with student ID, field, old value, new value, and CID.
4. Backend sends `proposeChange()` using the instructor signer.
5. Contract emits `ProposalCreated` and `ProposalSigned`.
6. Backend upserts the local `Proposal` mirror.
7. Response includes on-chain proposal ID, transaction hash, block number, and status.

**Section sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [RecordAuditTrail.sol:172-200](file://contracts/contracts/RecordAuditTrail.sol#L172-L200)

#### Signature Collection and Approval
1. HOD opens the pending approvals dashboard.
2. HOD reviews proposal details and evidence CID.
3. HOD clicks Approve & Sign.
4. Backend calls `approve_proposal(proposal_id, "hod")`.
5. Contract increments signature count.
6. If threshold is reached, contract sets status to `Executed` and emits `RecordUpdated`.
7. Backend syncs the local mirror and returns execution metadata.

**Section sources**
- [PendingApprovalsCard.jsx:71-181](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L71-L181)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

#### Execution Upon Approval
Execution is automatic when the signature threshold is met. The `RecordUpdated` event contains:

- Student ID.
- Changed field.
- Old value.
- New value.
- Execution timestamp.
- IPFS CID of evidence.

Downstream systems should treat this event as the immutable audit anchor.

**Section sources**
- [RecordAuditTrail.sol:99-109](file://contracts/contracts/RecordAuditTrail.sol#L99-L109)
- [RecordAuditTrail.sol:229-241](file://contracts/contracts/RecordAuditTrail.sol#L229-L241)
- [audit_trail.py:308-321](file://backend/app/services/audit_trail.py#L308-L321)

### Audit Trail Requirements and Tamper-Proof Record Keeping
The audit trail requirements are implemented through layered immutability:

- Off-chain evidence is pinned to IPFS, providing content-addressed integrity.
- The CID is stored on-chain, binding evidence to the proposal.
- Proposal creation, signatures, and execution are recorded as blockchain events.
- The local database mirror supports dashboards but does not override chain state.
- Errors are mapped to structured codes for debugging and operational visibility.

Recommended audit practices:

- Always verify the CID resolves to expected evidence before approving.
- Treat `RecordUpdated` as the canonical record of applied changes.
- Keep local mirrors consistent by syncing after successful approvals.
- Preserve transaction hashes and block numbers for forensic review.
- Do not rely solely on the local `proposals` table for authoritative state.

**Section sources**
- [proposal.py:1-16](file://backend/app/models/proposal.py#L1-L16)
- [RecordAuditTrail.sol:9-23](file://contracts/contracts/RecordAuditTrail.sol#L9-L23)
- [RecordAuditTrail.sol:99-109](file://contracts/contracts/RecordAuditTrail.sol#L99-L109)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)

## Dependency Analysis
The Proposal system has clear dependency boundaries:

- Frontend depends on backend REST endpoints and IPFS gateway URLs.
- Backend API depends on authentication, the audit trail service, and the local database.
- Audit trail service depends on deployed contract artifacts, RPC configuration, and role signer keys.
- IPFS service depends on local Kubo or Web3.Storage configuration.
- Contract depends on OpenZeppelin AccessControl for role management.

```mermaid
graph TB
FE["Frontend"] --> API["Backend API"]
API --> AUTH["Authentication"]
API --> DB["Local Database"]
API --> AUDIT["Audit Trail Service"]
AUDIT --> W3["Web3 / Blockchain Node"]
AUDIT --> CONTRACT["RecordAuditTrail.sol"]
API --> IPFS["IPFS API"]
IPFS --> IPFSDAEMON["Local IPFS Daemon"]
IPFSDAEMON --> WEB3STORAGE["Web3.Storage Fallback"]
```

**Diagram sources**
- [records.py:25-35](file://backend/app/api/records.py#L25-L35)
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [ipfs.py:19-41](file://backend/app/api/ipfs.py#L19-L41)
- [services_ipfs.py:1-37](file://backend/app/services/ipfs.py#L1-L37)
- [RecordAuditTrail.sol:4-23](file://contracts/contracts/RecordAuditTrail.sol#L4-L23)

**Section sources**
- [records.py:25-35](file://backend/app/api/records.py#L25-L35)
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [ipfs.py:19-41](file://backend/app/api/ipfs.py#L19-L41)
- [services_ipfs.py:1-37](file://backend/app/services/ipfs.py#L1-L37)
- [RecordAuditTrail.sol:4-23](file://contracts/contracts/RecordAuditTrail.sol#L4-L23)

## Performance Considerations
- The local `proposals` table avoids expensive chain scans for pending lists.
- Per-proposal reads go directly to the contract to ensure authoritative state.
- Evidence uploads are capped at 10 MB to keep network and storage costs manageable.
- Blockchain transactions include gas estimation with a safety margin.
- Event decoding handles multiple emitted events per transaction robustly.
- Mirror updates occur after successful chain writes to maintain consistency.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their handling:

| Issue | Symptom | Cause | Resolution |
|---|---|---|---|
| Missing evidence CID | Proposal creation fails validation | CID not uploaded or empty | Upload evidence via `/api/v1/ipfs/upload` first |
| Invalid role | `not_instructor` or `not_an_approver` | Wrong signer role configured | Verify instructor or approver private key configuration |
| Already signed | `already_signed` | Approver attempted duplicate approval | Use a different approver or wait for execution |
| Proposal not found | `proposal_not_found` | Invalid or unknown proposal ID | Confirm on-chain proposal ID |
| Proposal not pending | `proposal_not_pending` | Proposal already executed | No further approval possible |
| Chain unreachable | `blockchain_unavailable` | RPC node down or misconfigured | Start Hardhat node and verify RPC URL |
| IPFS daemon unreachable | Upload fails locally | Local IPFS daemon not running | Start local IPFS daemon or configure Web3.Storage fallback |
| Grade correction misuse | Generic records endpoint rejects request | Course-specific grade correction used wrong flow | Use dedicated grade correction endpoints |

**Section sources**
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [records.py:83-105](file://backend/app/api/records.py#L83-L105)
- [records.py:186-206](file://backend/app/api/records.py#L186-L206)
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)
- [ipfs.py:19-41](file://backend/app/api/ipfs.py#L19-L41)

## Conclusion
The Proposal model implements a secure, collaborative governance workflow for academic record changes. It combines:

- A local mirror for responsive dashboards.
- An on-chain audit trail for immutable authority.
- IPFS-backed evidence for tamper-resistant justification.
- Multi-signature approval requiring an instructor and an authorized approver.
- Clear error mapping and structured responses for operational reliability.

For production deployments, ensure that:

- Role signers are correctly configured and secured.
- IPFS evidence is reliably pinned and accessible.
- Downstream systems consume `RecordUpdated` as the canonical audit anchor.
- Local mirrors are kept consistent with on-chain state.
- Grade corrections follow the dedicated correction flow rather than the generic records endpoint.

[No sources needed since this section summarizes without analyzing specific files]