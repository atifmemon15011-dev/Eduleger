# Academic Records & Grades API

<cite>
**Referenced Files in This Document**   
- [grades.py](file://backend/app/api/grades.py)
- [records.py](file://backend/app/api/records.py)
- [governance.py](file://backend/app/api/governance.py)
- [grade.py](file://backend/app/models/grade.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [ipfs.py](file://backend/app/services/ipfs.py)
- [governance_service.py](file://backend/app/services/governance.py)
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
This document specifies the academic records and grade management API surface implemented by the backend. It focuses on:
- Grade correction workflows for post-deadline changes.
- Multi-signature governance anchored on a blockchain audit trail.
- HOD approval and off-chain rejection flows.
- IPFS-based evidence pinning.
- Audit trail retrieval and proposal state synchronization.

The API is versioned under `/api/v1` and uses JSON payloads with consistent error responses that include an `error`, `check`, and `message` field.

## Project Structure
The relevant implementation lives in the Flask backend:
- API routes are defined under `backend/app/api`.
- Domain models live under `backend/app/models`.
- Blockchain, IPFS, and governance integration logic is under `backend/app/services`.

```mermaid
graph TB
Client["Client Application"] --> API["Flask API Routes"]
API --> Models["Domain Models<br/>Grade, Proposal"]
API --> Services["Integration Services"]
Services --> AuditTrail["RecordAuditTrail Contract"]
Services --> Governance["GovernanceRegistry Contract"]
Services --> IPFS["IPFS / Web3.Storage"]
Services --> DB["Relational Database"]
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)

**Section sources**
- [grades.py:1-28](file://backend/app/api/grades.py#L1-L28)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)

## Core Components
- **Grade model**: Represents the current grade for a student-course pair, including a lock reference to a pending correction.
- **Proposal model**: Mirrors on-chain proposals, including fields for grade corrections such as proposer identity, justification, and rejection reason.
- **Audit trail service**: Interacts with the RecordAuditTrail contract to propose changes and approve them using role-specific signers.
- **IPFS service**: Pins evidence files locally or via Web3.Storage and returns content identifiers.
- **Blockchain services**: Provide low-level Ethereum interaction for attendance locking and governance root locking.

**Section sources**
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [audit_trail.py:1-11](file://backend/app/services/audit_trail.py#L1-L11)
- [ipfs.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)

## Architecture Overview
The grade correction flow combines application-layer validation, database row locking, IPFS evidence pinning, and on-chain anchoring through a multi-signature audit trail.

```mermaid
sequenceDiagram
participant Faculty as "Faculty Client"
participant GradesAPI as "Grades API"
participant DB as "Database"
participant IPFS as "IPFS Service"
participant Audit as "Audit Trail Service"
participant Chain as "RecordAuditTrail Contract"
Faculty->>GradesAPI : POST /api/v1/grades/corrections
GradesAPI->>DB : Lock Grade row (SELECT FOR UPDATE)
GradesAPI->>IPFS : Pin evidence JSON
IPFS-->>GradesAPI : CID
GradesAPI->>Audit : proposeChange(studentId, field, old, new, cid)
Audit->>Chain : proposeChange(...)
Chain-->>Audit : ProposalCreated event
Audit-->>GradesAPI : proposal_id, tx hash, status
GradesAPI->>DB : Create Proposal mirror + set locked_by_proposal_id
GradesAPI-->>Faculty : 201 {correction, grade, ipfs_cid, transaction_hash}
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

## Detailed Component Analysis

### HTTP Endpoints

#### Propose a Grade Correction
- **Method**: `POST`
- **URL**: `/api/v1/grades/corrections`
- **Roles**: `FACULTY`
- **Request body**:
  - `student_id`: positive integer
  - `course_code`: non-empty string, up to 64 characters
  - `new_grade`: non-empty string, up to 16 characters
  - `justification`: non-empty string, minimum 10 characters
- **Behavior**:
  - Validates input and length constraints.
  - Locks the target `Grade` row while proposing.
  - Pins evidence to IPFS and receives a CID.
  - Anchors a proposal on RecordAuditTrail with field `grade:<course_code>`.
  - Creates a local `Proposal` mirror and sets `locked_by_proposal_id` on the `Grade`.
- **Success response** (`201`):
  - `status`: proposal status
  - `correction`: normalized correction object
  - `grade`: current grade view
  - `onchain_proposal_id`: chain proposal id
  - `mirror_action`: `"created"`
  - `ipfs_cid`: pinned evidence identifier
  - `transaction_hash`: chain transaction hash
  - `block_number`: block number
  - `signer`: signer address used for the proposal
- **Errors**:
  - `400` for missing or invalid fields.
  - `404` if the grade does not exist.
  - `409` if the grade is already locked by another pending correction.
  - `502` for IPFS upload failures or database mirror sync failures.

**Section sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

#### Approve a Grade Correction
- **Method**: `POST`
- **URL**: `/api/v1/grades/corrections/<proposal_id>/approve`
- **Roles**: `HOD`
- **Request body**: ignored
- **Behavior**:
  - Loads the correction by on-chain proposal id and validates it is still pending.
  - Confirms the corresponding `Grade` row is locked by this correction.
  - Calls the audit trail service to co-sign using the HOD signer; execution occurs when the signature threshold is reached.
  - On successful execution, updates the `Grade.grade_value`, clears the lock, and marks the proposal executed.
- **Success response** (`200`):
  - `status`: proposal status
  - `correction`: normalized correction object
  - `grade`: updated grade view
  - `proposal_id`: on-chain proposal id
  - `transaction_hash`, `block_number`, `signer`
  - `role`: `"hod"`
  - `signature_count`: number of signatures recorded
  - `executed_at`: ISO timestamp when executed
  - `record_updated`: whether the RecordUpdated event was emitted
  - `event`: decoded event payload
- **Errors**:
  - `404` if no correction exists for the given on-chain id.
  - `409` if the correction is rejected or already closed.
  - `409` if the expected lock is missing.
  - `502` if the on-chain approval did not execute or the local grade update fails.

**Section sources**
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

#### Reject a Grade Correction
- **Method**: `POST`
- **URL**: `/api/v1/grades/corrections/<proposal_id>/reject`
- **Roles**: `HOD`
- **Request body**:
  - `reason`: non-empty string
- **Behavior**:
  - Off-chain only: releases the grade lock and marks the local proposal as rejected.
  - The on-chain proposal remains Pending because there is no reject operation on RecordAuditTrail.
- **Success response** (`200`):
  - `status`: `"Rejected"`
  - `correction`: normalized correction object
  - `grade`: unchanged grade view
  - `proposal_id`: on-chain proposal id
  - `onchain_status`: remains `"Pending"`
- **Errors**:
  - `404` if no correction exists for the given on-chain id.
  - `409` if the correction is already rejected or closed.
  - `409` if the expected lock is missing.
  - `502` if the local rejection cannot be committed.

**Section sources**
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

#### List Grade Corrections
- **Method**: `GET`
- **URL**: `/api/v1/grades/corrections`
- **Roles**: `FACULTY`, `HOD`, `ADMIN`
- **Behavior**:
  - Returns all grade corrections newest first.
  - `FACULTY` sees only their own proposals; `HOD` and `ADMIN` see all.
- **Response** (`200`):
  - `corrections`: array of normalized correction objects
  - `count`: number of returned items

**Section sources**
- [grades.py:422-438](file://backend/app/api/grades.py#L422-L438)

#### Retrieve Student Grades
- **Method**: `GET`
- **URL**: `/api/v1/grades/<student_id>`
- **Roles**: `FACULTY`, `HOD`, `ADMIN`, `STUDENT`
- **Behavior**:
  - `STUDENT` may only read their own grades.
  - Returns the current grades for the student ordered by course code.
- **Response** (`200`):
  - `studentId`: requested student id
  - `grades`: array of grade objects
  - `count`: number of grades
- **Errors**:
  - `403` if a student requests another student’s grades.

**Section sources**
- [grades.py:441-456](file://backend/app/api/grades.py#L441-L456)

### Data Models

#### Grade Model
- Purpose: Holds the current grade for a student-course pair.
- Key fields:
  - `id`: primary key
  - `student_id`: student identifier
  - `course_code`: course identifier
  - `grade_value`: opaque grade text
  - `locked_by_proposal_id`: local proposal id holding the row during a pending correction
  - `updated_at`: last explicit grade change timestamp
- Serialization includes `locked` and `lockedByProposalId` for client visibility.

**Section sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)

#### Proposal Model
- Purpose: Local mirror of on-chain record-change proposals, extended for grade corrections.
- Key fields:
  - `id`: local primary key
  - `student_id`: target student
  - `field`: record field, e.g., `grade:<course_code>`
  - `old_value`, `new_value`: strings representing before/after values
  - `ipfs_cid`: pinned evidence identifier
  - `onchain_proposal_id`: unique chain proposal id
  - `status`: `Pending`, `Executed`, or local-only `Rejected`
  - `proposer_id`, `justification`, `rejection_reason`: grade-correction metadata
- Serialization emits camelCase names matching the on-chain struct.

**Section sources**
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

### Multi-Signature Governance Model
- Proposals are created on RecordAuditTrail using the instructor signer.
- Approvals use role-specific signers:
  - `hod` signer for HOD approvals.
  - `exam_controller` signer for exam controller approvals.
- The grade correction flow treats the faculty proposal as signature 1 and the HOD approval as signature 2, executing the unchanged contract at the second signature.
- Rejection is off-chain only for grade corrections; the on-chain proposal remains Pending.

```mermaid
flowchart TD
Start(["Propose Change"]) --> Validate["Validate Input and Lock Grade Row"]
Validate --> PinEvidence["Pin Evidence to IPFS"]
PinEvidence --> AnchorOnChain["Anchor Proposal on RecordAuditTrail"]
AnchorOnChain --> MirrorLocal["Create Proposal Mirror + Set Grade Lock"]
MirrorLocal --> AwaitingApproval{"Awaiting Approval?"}
AwaitingApproval --> |Yes| HODApprove["HOD Approves via /grades/corrections/<id>/approve"]
HODApprove --> ExecuteCheck{"Execution Threshold Reached?"}
ExecuteCheck --> |Yes| ApplyGrade["Update Grade Value + Clear Lock"]
ExecuteCheck --> |No| KeepPending["Keep Proposal Pending"]
AwaitingApproval --> |No| End(["Complete"])
ApplyGrade --> End
KeepPending --> End
```

**Diagram sources**
- [grades.py:112-350](file://backend/app/api/grades.py#L112-L350)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

**Section sources**
- [audit_trail.py:28-55](file://backend/app/services/audit_trail.py#L28-L55)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)

### Integration with IPFS
- Evidence files are JSON documents containing student/course context, old/new values, justification, proposer, and timestamp.
- Upload attempts the local Kubo daemon first; if unreachable, falls back to Web3.Storage.
- The returned CID is stored in the proposal mirror and anchored on-chain as evidence.

```mermaid
flowchart TD
Begin["Prepare Evidence JSON"] --> TryLocal["Try Local IPFS Daemon"]
TryLocal --> LocalOK{"Local Success?"}
LocalOK --> |Yes| ReturnCID["Return CID"]
LocalOK --> |No| TryFallback["Try Web3.Storage Fallback"]
TryFallback --> FallbackOK{"Fallback Success?"}
FallbackOK --> |Yes| ReturnCID
FallbackOK --> |No| Fail["Raise IPFSUploadError"]
```

**Diagram sources**
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)

**Section sources**
- [ipfs.py:1-146](file://backend/app/services/ipfs.py#L1-L146)

### Audit Trail Management
- `propose_change` creates a proposal and returns the on-chain proposal id, transaction hash, block number, signer, status, and event data.
- `approve_proposal` co-signs using the configured approver role and returns signature count, execution status, and event data.
- `get_proposal` reads directly from the contract, providing the authoritative view regardless of local mirror state.

**Section sources**
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)

### Time-Based Expiration Handling
- The analyzed grade correction endpoints do not implement time-based expiration or automatic expiry of pending proposals.
- Pending proposals remain open until approved or rejected; rejections are off-chain only and leave the on-chain proposal in Pending state.
- Clients should handle stale proposals by polling proposal status and applying business rules for timeouts at the application layer.

[No sources needed since this section summarizes behavior without analyzing specific files]

### Generic Record Change Endpoints
While the focus is grade corrections, the generic record change endpoints provide additional context:
- `POST /api/v1/records/propose`: proposes a change with an IPFS CID; redirects course-specific grade fields to the grade correction flow.
- `POST /api/v1/records/<id>/approve`: approves generic proposals; rejects grade corrections and directs them to the grade correction endpoint.
- `GET /api/v1/records/<id>`: reads proposal details from the contract.
- `GET /api/v1/records/pending`: lists locally mirrored pending proposals.

**Section sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [records.py:248-280](file://backend/app/api/records.py#L248-L280)

### System Governance Bootstrap
- `GET /api/v1/governance/status`: public endpoint reporting on-chain root lock state and whether an ADMIN account exists.
- `POST /api/v1/auth/bootstrap/admin`: one-time bootstrap protected by a shared secret and on-chain root lock; creates or reuses the System Admin account after locking the system root on-chain.

**Section sources**
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)

## Dependency Analysis

```mermaid
graph LR
GradesAPI["grades.py"] --> ProposalModel["models/proposal.py"]
GradesAPI --> GradeModel["models/grade.py"]
GradesAPI --> AuditService["services/audit_trail.py"]
GradesAPI --> IPFSService["services/ipfs.py"]
RecordsAPI["records.py"] --> AuditService
GovernanceAPI["governance.py"] --> GovernanceService["services/governance.py"]
GovernanceService --> BlockchainService["services/blockchain.py"]
```

**Diagram sources**
- [grades.py:36-45](file://backend/app/api/grades.py#L36-L45)
- [records.py:25-35](file://backend/app/api/records.py#L25-L35)
- [governance.py:17-25](file://backend/app/api/governance.py#L17-L25)
- [governance_service.py:14-21](file://backend/app/services/governance.py#L14-L21)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)

**Section sources**
- [grades.py:36-45](file://backend/app/api/grades.py#L36-L45)
- [records.py:25-35](file://backend/app/api/records.py#L25-L35)
- [governance.py:17-25](file://backend/app/api/governance.py#L17-L25)

## Performance Considerations
- Database row locks (`SELECT ... FOR UPDATE`) serialize concurrent proposals and approvals for the same grade, preventing race conditions but potentially increasing latency under heavy contention.
- IPFS uploads have separate timeouts for local and fallback storage; slow networks can increase request duration.
- Blockchain transactions introduce asynchronous confirmation; endpoints wait for receipts, so network latency and gas pricing affect response times.
- Listing endpoints read from local mirrors where possible to avoid scanning chain history.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common error categories and likely causes:
- **Missing or invalid fields**: Ensure required fields are present and meet length/type constraints.
- **Grade not found**: Verify the student and course combination exists.
- **Grade locked**: Another pending correction is active; wait for approval or rejection.
- **Correction rejected**: The HOD rejected the correction; further approvals are blocked.
- **Lock missing**: The expected grade lock is absent; the correction cannot be applied or rejected.
- **IPFS upload failed**: Check local IPFS daemon availability or configure Web3.Storage token.
- **Audit trail errors**: Inspect the `check` and `error` fields; common codes include `proposal_not_found`, `proposal_not_pending`, `already_signed`, `not_an_approver`, `empty_field`, `empty_ipfs_cid`.
- **Database mirror failure**: On-chain success but local mirror sync failed; reconcile using the provided on-chain identifiers.

**Section sources**
- [grades.py:92-109](file://backend/app/api/grades.py#L92-L109)
- [grades.py:156-236](file://backend/app/api/grades.py#L156-L236)
- [grades.py:297-332](file://backend/app/api/grades.py#L297-L332)
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)

## Conclusion
The Academic Records & Grades API implements a secure, auditable workflow for post-deadline grade changes. It enforces strict input validation, database row locking, IPFS evidence pinning, and multi-signature governance anchored on a blockchain audit trail. HOD approvals execute changes on-chain and update local state, while off-chain rejections release locks without altering grades. Clients should treat on-chain proposal ids as authoritative, handle pending states appropriately, and integrate timeout policies at the application layer.

[No sources needed since this section summarizes without analyzing specific files]