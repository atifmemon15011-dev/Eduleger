# Academic Records & Grades

<cite>
**Referenced Files in This Document**   
- [grade.py](file://backend/app/models/grade.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [grades.py](file://backend/app/api/grades.py)
- [records.py](file://backend/app/api/records.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [governance.py](file://backend/app/services/governance.py)
- [student.py](file://backend/app/models/student.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [test_grade_correction.py](file://backend/test_grade_correction.py)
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
This document explains the academic records and grade management design implemented in the project. It focuses on:

- The `Grade` entity and its relationship with students and courses.
- The multi-signature governance workflow through `Proposal` models and the on-chain `RecordAuditTrail` contract.
- The post-deadline grade correction process, including row locking, approval chains, rejection handling, and audit trail anchoring.
- Data integrity constraints, historical preservation, and compliance-oriented behavior for academic data.

The system separates mutable operational state (database rows) from immutable audit evidence (IPFS CIDs and blockchain events). Grade values are never edited directly after the deadline; instead, corrections are proposed, anchored on-chain, and applied only after the required approvals.

## Project Structure
The relevant implementation is split across backend models, API endpoints, services, Solidity contracts, and an end-to-end test:

- **Models**: `Grade`, `Proposal`, and `Student`.
- **APIs**: `/api/v1/grades/*` for grade corrections and student grades; `/api/v1/records/*` for generic record proposals.
- **Services**: `audit_trail` for the RecordAuditTrail contract, `blockchain` for attendance anchoring, and `governance` for the GovernanceRegistry bootstrap.
- **Contract**: `RecordAuditTrail.sol` implements the 2-of-2 proposal lifecycle.
- **Test**: `test_grade_correction.py` exercises the full correction flow, including concurrency, role checks, reject semantics, and list visibility.

```mermaid
graph TB
Client["Frontend / Mobile / Test Client"] --> API_Grades["Flask API<br/>/api/v1/grades/*"]
Client --> API_Records["Flask API<br/>/api/v1/records/*"]
API_Grades --> Model_Grade["Grade Model"]
API_Grades --> Model_Proposal["Proposal Model"]
API_Records --> Model_Proposal
API_Grades --> Service_Audit["Audit Trail Service"]
API_Records --> Service_Audit
Service_Audit --> Contract_Audit["RecordAuditTrail.sol"]
API_Grades --> DB["Relational Database"]
Contract_Audit --> Chain["Blockchain"]
```

**Diagram sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

**Section sources**
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Core Components

### Grade Entity
The `Grade` model represents the current grade for one student in one course. Key properties:

- One unique row per `(student_id, course_code)`.
- `grade_value` stores opaque grade text such as `"A"`, `"B+"`, or `"C"`.
- `locked_by_proposal_id` points to a local `Proposal.id` while a correction is pending.
- `updated_at` tracks when the grade value last changed; locking does not update it.

The model exposes a JSON-friendly view that includes whether the row is locked and which proposal holds the lock.

```mermaid
classDiagram
class Grade {
+int id
+int student_id
+string course_code
+string grade_value
+int locked_by_proposal_id
+datetime updated_at
+to_dict() dict
}
```

**Diagram sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)

**Section sources**
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)

### Proposal Model
The `Proposal` model mirrors on-chain record-change proposals. For grade corrections, it additionally records:

- The proposing faculty user (`proposer_id`).
- The justification text.
- The HOD’s rejection reason when a correction is rejected off-chain.
- A field value prefixed with `grade:` followed by the course code.

The model defines three statuses:

| Status | Meaning |
|---|---|
| `Pending` | Collecting signatures on-chain. |
| `Executed` | Threshold reached and change applied on-chain. |
| `Rejected` | Local-only state for grade corrections rejected off-chain. |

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
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

**Section sources**
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

### Student Relationship
Grades reference students through `student_id`. The `Student` model manages identity, device binding, and optional biometric embeddings, but the grade correction flow primarily uses the numeric student identifier rather than a foreign key constraint. This allows proposals to target students who may not be enrolled in the biometric attendance system.

```mermaid
classDiagram
class Student {
+int id
+string name
+string device_id
+string device_secret
+JSON face_embedding
+JSON periocular_embedding
+to_dict() dict
}
class Grade {
+int student_id
}
Grade --> Student : "references by student_id"
```

**Diagram sources**
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)

**Section sources**
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)

## Architecture Overview
The grade correction architecture combines database locking, IPFS evidence anchoring, and a two-party signature requirement on-chain.

```mermaid
sequenceDiagram
participant Faculty as "Faculty User"
participant API as "Grades API"
participant DB as "Database"
participant IPFS as "IPFS"
participant Audit as "Audit Trail Service"
participant Contract as "RecordAuditTrail.sol"
participant HOD as "HOD User"
Faculty->>API : "POST /grades/corrections"
API->>DB : "SELECT ... FOR UPDATE on Grade"
API->>IPFS : "Pin justification evidence"
IPFS-->>API : "Return CID"
API->>Audit : "proposeChange(studentId, field, oldValue, newValue, cid)"
Audit->>Contract : "proposeChange()"
Contract-->>Audit : "ProposalCreated event"
Audit-->>API : "proposal_id, transaction_hash, status"
API->>DB : "Create Proposal mirror"
API->>DB : "Set Grade.locked_by_proposal_id"
DB-->>API : "Success"
API-->>Faculty : "201 Pending correction"
HOD->>API : "POST /grades/corrections/{id}/approve"
API->>DB : "Lock correction and grade row"
API->>Audit : "approve_proposal(id, hod)"
Audit->>Contract : "approve(id)"
Contract-->>Audit : "RecordUpdated event"
Audit-->>API : "status Executed"
API->>DB : "Write new grade, clear lock"
DB-->>API : "Success"
API-->>HOD : "200 Executed"
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)

## Detailed Component Analysis

### Grade Correction Workflow
The grade correction workflow enforces strict validation, row locking, IPFS evidence pinning, and on-chain anchoring before any database mutation.

#### Validation and Input Constraints
- `student_id` must be a positive integer.
- `course_code` must be a non-empty string within the column size limit.
- `new_grade` must be a non-empty string within the grade column size limit.
- `justification` must be at least a minimum number of characters.
- If the new grade equals the current grade, the request is rejected.
- If no grade row exists for the student and course, a 404 is returned.

These rules prevent accidental or trivial changes and ensure every correction has meaningful supporting evidence.

#### Row Locking and Concurrency Control
When a correction is proposed:

1. The corresponding `Grade` row is selected with a row-level lock.
2. If another correction already locks the row, a 409 conflict is returned.
3. The proposal is pinned to IPFS.
4. The proposal is anchored on-chain via `RecordAuditTrail.proposeChange`.
5. A local `Proposal` mirror is created.
6. The `Grade.locked_by_proposal_id` is set to the local proposal ID.

This serializes concurrent proposals for the same student-course pair and prevents multiple overlapping corrections.

#### On-Chain Anchoring
The backend calls `audit_trail.propose_change`, which signs the transaction using the configured instructor signer and writes a `ProposalCreated` event. The service returns the on-chain proposal ID, transaction hash, block number, signer address, and normalized proposal state.

#### Approval Cascade
Only the HOD can approve a grade correction. The approval endpoint:

1. Loads the correction mirror row with a row lock.
2. Validates that the correction is still `Pending`.
3. Verifies the corresponding `Grade` row is locked by the same correction.
4. Calls `audit_trail.approve_proposal` with the HOD signer.
5. Checks that the on-chain status is `Executed`.
6. Writes the new grade, clears the lock, updates the proposal status, and commits.

If the on-chain call succeeds but the database write fails, the response indicates that the correction executed on-chain but the local grade could not be updated, requiring reconciliation.

#### Rejection Handling
Rejection is off-chain only:

- The HOD supplies a non-empty reason.
- The correction mirror status becomes `Rejected`.
- The `rejection_reason` is stored.
- The `Grade.locked_by_proposal_id` is cleared.
- The on-chain proposal remains `Pending` because the contract has no reject operation.
- Subsequent approve or reject attempts return a 409 `correction_rejected`.

```mermaid
flowchart TD
Start(["Propose Grade Correction"]) --> Validate["Validate inputs<br/>student_id, course_code, new_grade, justification"]
Validate --> Valid{"Valid?"}
Valid --> |No| ReturnError["Return validation error"]
Valid --> |Yes| LoadGrade["Load Grade row with SELECT FOR UPDATE"]
LoadGrade --> Found{"Grade found?"}
Found --> |No| NotFound["Return 404 grade_not_found"]
Found --> |Yes| Locked{"Already locked?"}
Locked --> |Yes| Conflict["Return 409 grade_locked"]
Locked --> |No| SameGrade{"Same as current grade?"}
SameGrade --> |Yes| Unchanged["Return grade_unchanged"]
SameGrade --> |No| PinEvidence["Pin justification to IPFS"]
PinEvidence --> AnchorChain["Call RecordAuditTrail.proposeChange"]
AnchorChain --> MirrorLocal["Create Proposal mirror"]
MirrorLocal --> LockRow["Set Grade.locked_by_proposal_id"]
LockRow --> Success(["Return 201 Pending correction"])
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)

### Multi-Signature Governance Through Proposal Models
The `RecordAuditTrail` contract implements a two-signature governance model:

- The instructor creates a proposal and automatically provides the first signature.
- An approver (HOD or Exam Controller) co-signs.
- Once two valid signatures are collected, the proposal status becomes `Executed` and a `RecordUpdated` event is emitted.

The backend maps this to:

- `STATUS_PENDING` for proposals collecting signatures.
- `STATUS_EXECUTED` for proposals that reached the threshold.
- `STATUS_REJECTED` for local-only grade correction rejections.

```mermaid
stateDiagram-v2
[*] --> Pending
Pending --> Executed : "Second valid signature"
Pending --> Rejected : "Off-chain HOD rejection"
Executed --> [*]
Rejected --> [*]
```

**Diagram sources**
- [proposal.py:21-28](file://backend/app/models/proposal.py#L21-L28)
- [RecordAuditTrail.sol:47-66](file://contracts/contracts/RecordAuditTrail.sol#L47-L66)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)

**Section sources**
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

### Grade Entry Workflows
There are two related workflows:

1. **Initial grade entry**: Grades are inserted directly into the `Grade` table during seeding or administrative setup. After the deadline, direct edits are blocked by policy.
2. **Post-deadline correction**: Corrections go through `/api/v1/grades/corrections`, not the generic `/api/v1/records/propose` endpoint.

The generic record proposal endpoint explicitly rejects fields starting with `grade:` and directs them to the grade correction flow. This separation ensures course-specific grade changes use the stricter locking and rejection semantics.

```mermaid
flowchart TD
InitialEntry["Insert Grade row<br/>student_id + course_code + grade_value"] --> DeadlinePolicy["After deadline:<br/>no direct edit"]
DeadlinePolicy --> CorrectionFlow["Use /grades/corrections"]
GenericPropose["Use /records/propose"] --> FieldCheck{"field starts with 'grade:'?"}
FieldCheck --> |Yes| Redirect["Reject with use_grade_corrections"]
FieldCheck --> |No| AllowGeneric["Allow generic record proposal"]
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

**Section sources**
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)

### Approval Chains and Role Boundaries
Role enforcement is layered:

- **FACULTY**: Can propose grade corrections and read their own corrections.
- **HOD**: Can approve or reject grade corrections and read all corrections.
- **ADMIN**: Can read all corrections but cannot approve grade corrections.
- **STUDENT**: Can read only their own grades and cannot access correction lists.

The approval chain requires:

1. Instructor signature on proposal creation.
2. HOD signature on approval.
3. Successful on-chain execution.
4. Local database update only after the chain call succeeds.

```mermaid
flowchart TD
Request["Approval Request"] --> RoleCheck{"Is caller HOD?"}
RoleCheck --> |No| Forbidden["Return 403 insufficient_role"]
RoleCheck --> |Yes| LoadCorrection["Load correction mirror with lock"]
LoadCorrection --> StateCheck{"Status is Pending?"}
StateCheck --> |No| Conflict["Return 409 correction_rejected or proposal_not_pending"]
StateCheck --> |Yes| CallChain["Call audit_trail.approve_proposal"]
CallChain --> Executed{"On-chain status Executed?"}
Executed --> |No| Partial["Return audit_trail error with chain details"]
Executed --> |Yes| ApplyLocal["Apply new grade and clear lock"]
ApplyLocal --> Done(["Return 200 Executed"])
```

**Diagram sources**
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

**Section sources**
- [grades.py:257-457](file://backend/app/api/grades.py#L257-L457)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

### Audit Trail Integration with Blockchain Anchoring
The audit trail integration follows these principles:

- The contract is the source of truth for proposal state.
- The local `Proposal` table is a mirror used for dashboard queries.
- Evidence is pinned to IPFS and referenced by CID.
- Every failure path returns structured errors with stage names such as `request`, `role`, `proposal`, `audit_trail`, or `database`.
- Transaction hashes, block numbers, signer addresses, and event payloads are included where available.

```mermaid
graph LR
Evidence["Justification JSON"] --> IPFS["IPFS CID"]
IPFS --> Contract["RecordAuditTrail.proposeChange"]
Contract --> Event["ProposalCreated / RecordUpdated"]
Event --> Backend["Backend reads receipt and events"]
Backend --> Mirror["Local Proposal mirror"]
Backend --> Grade["Grade row update"]
```

**Diagram sources**
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)
- [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)

**Section sources**
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Dependency Analysis
The grade correction subsystem depends on several layers:

- **API layer**: Routes, authentication, input validation, and response formatting.
- **Model layer**: `Grade` and `Proposal` ORM definitions.
- **Service layer**: `audit_trail` client for the RecordAuditTrail contract.
- **Contract layer**: `RecordAuditTrail.sol` enforcing roles, thresholds, and immutability.
- **Infrastructure layer**: Database transactions, IPFS pinning, and blockchain RPC.

```mermaid
graph TB
GradesAPI["grades.py"] --> GradeModel["grade.py"]
GradesAPI --> ProposalModel["proposal.py"]
GradesAPI --> AuditService["audit_trail.py"]
RecordsAPI["records.py"] --> ProposalModel
AuditService --> Contract["RecordAuditTrail.sol"]
GradesAPI --> DB["Database"]
RecordsAPI --> DB
```

**Diagram sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [records.py:1-280](file://backend/app/api/records.py#L1-L280)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

## Performance Considerations
- **Row-level locking**: `SELECT ... FOR UPDATE` serializes concurrent operations on the same grade row, preventing race conditions but introducing contention under high concurrency.
- **Chain-first strategy**: The blockchain transaction is submitted before the local mirror is written, reducing the risk of inconsistent state if the chain call fails.
- **Mirror upserts**: Generic record proposals refresh existing mirror rows by on-chain ID to survive contract redeployments without duplicate-key failures.
- **Event decoding**: The audit trail service decodes events from receipts and falls back to reading proposal state when event decoding is unreliable.
- **Read paths**: Student-grade listing and correction listing are indexed queries over relational tables, avoiding expensive chain scans for dashboards.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Error Scenarios

| Scenario | Expected Behavior | Likely Cause |
|---|---|---|
| Justification too short | 400 `justification_too_short` | Missing or insufficient justification text. |
| New grade equals current grade | 400 `grade_unchanged` | No actual correction intended. |
| Unknown student or course | 404 `grade_not_found` | Grade row does not exist. |
| Second proposal on locked row | 409 `grade_locked` | Another pending correction exists. |
| Non-HOD approves | 403 `insufficient_role` | Wrong role attempted approval. |
| Generic route used for grade field | 400 `use_grade_corrections` | Course-specific grade must use `/grades/corrections`. |
| Approve after reject | 409 `correction_rejected` | Off-chain rejection finalized the correction locally. |
| Chain call succeeds but DB write fails | 502 `grade_update_failed` | Database transaction failed after on-chain execution. |
| Blockchain unreachable | `audit_trail` error with `blockchain_unavailable` | RPC node down or misconfigured. |
| Invalid approver role | `audit_trail` error with `invalid_role` | Role not mapped to a signer configuration. |

### Recovery Recommendations
- **Partial execution**: If the on-chain status is `Executed` but the local grade is unchanged, reconcile the database row against the on-chain proposal and retry the local update.
- **Stale locks**: If a correction is rejected locally but the on-chain proposal remains `Pending`, treat the local `Rejected` status as authoritative for the grade row and avoid further approvals.
- **Contract redeploy**: Clear the local proposal mirror and allow propose to refresh mirror rows by on-chain ID.
- **IPFS pin failure**: Retry the evidence upload and ensure the CID is consistent with the on-chain proposal.

**Section sources**
- [grades.py:92-109](file://backend/app/api/grades.py#L92-L109)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:257-419](file://backend/app/api/grades.py#L257-L419)
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)

## Conclusion
The academic records and grade management system enforces strong integrity guarantees for academic data:

- Grade values are immutable after the deadline except through a governed correction process.
- Each correction is anchored to IPFS evidence and recorded on the blockchain.
- A two-signature governance model prevents unilateral changes.
- Database mutations occur only after successful on-chain execution.
- Rejection is tracked locally without altering on-chain state, preserving audit continuity.
- Role-based access control limits who can propose, approve, reject, or read sensitive academic records.

This design supports compliance requirements by providing an immutable audit trail, clear approval chains, and reproducible error states suitable for academic governance and auditing.

[No sources needed since this section summarizes without analyzing specific files]