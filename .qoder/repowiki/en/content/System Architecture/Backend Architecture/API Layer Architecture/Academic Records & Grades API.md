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
- [governance_service.py](file://backend/app/services/governance.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [test_grade_correction.py](file://backend/test_grade_correction.py)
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
This document provides detailed API documentation for academic records and grade management endpoints, focusing on:
- Grade entry and correction workflows
- Record proposal submission and approval
- Multi-signature governance through the on-chain audit trail
- HOD-only approval policy
- Off-chain rejection handling for grade corrections
- Audit trail anchoring via IPFS and blockchain events
- Governance bootstrap and root-admin locking

The system separates three concerns:
- REST API endpoints for clients
- Local database models for fast queries and row locking
- On-chain contracts for immutable audit anchors and multi-party approvals

## Project Structure
The relevant implementation is split across backend API routes, local data models, blockchain service clients, and Solidity contracts.

```mermaid
graph TB
Client["Client App"] --> API_Grades["Grades API<br/>POST /grades/corrections<br/>GET /grades/<student_id>"]
Client --> API_Records["Records API<br/>POST /records/propose<br/>POST /records/<id>/approve<br/>GET /records/<id><br/>GET /records/pending"]
Client --> API_Governance["Governance API<br/>GET /governance/status<br/>POST /auth/bootstrap/admin"]
API_Grades --> Model_Grade["Grade Model"]
API_Grades --> Model_Proposal["Proposal Model"]
API_Records --> Model_Proposal
API_Grades --> Service_Audit["Audit Trail Service"]
API_Records --> Service_Audit
API_Grades --> Service_IPFS["IPFS Upload"]
API_Governance --> Service_Governance["Governance Service"]
API_Governance --> Service_Blockchain["Blockchain Service"]
Service_Audit --> Contract_Audit["RecordAuditTrail.sol"]
Service_Governance --> Contract_Governance["GovernanceRegistry.sol"]
Service_Blockchain --> Contract_Attendance["AttendanceLedger.sol"]
```

**Diagram sources**
- [grades.py:112-456](file://backend/app/api/grades.py#L112-L456)
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [grades.py:1-456](file://backend/app/api/grades.py#L1-L456)
- [records.py:1-279](file://backend/app/api/records.py#L1-L279)
- [governance.py:1-200](file://backend/app/api/governance.py#L1-L200)
- [grade.py:1-53](file://backend/app/models/grade.py#L1-L53)
- [proposal.py:1-82](file://backend/app/models/proposal.py#L1-L82)
- [audit_trail.py:1-331](file://backend/app/services/audit_trail.py#L1-L331)
- [blockchain.py:1-139](file://backend/app/services/blockchain.py#L1-L139)
- [governance_service.py:1-181](file://backend/app/services/governance.py#L1-L181)
- [RecordAuditTrail.sol:1-277](file://contracts/contracts/RecordAuditTrail.sol#L1-L277)
- [GovernanceRegistry.sol:1-112](file://contracts/contracts/GovernanceRegistry.sol#L1-L112)

## Core Components
This section summarizes the main API groups and their responsibilities.

### Grade Correction Endpoints
- `POST /api/v1/grades/corrections`
  - Role: FACULTY
  - Purpose: Propose a post-deadline grade change for a specific student and course.
  - Behavior:
    - Validates inputs including student ID, course code, new grade, and justification length.
    - Pins evidence to IPFS.
    - Creates an on-chain proposal using the audit-trail service.
    - Mirrors the proposal locally and locks the corresponding Grade row.
    - Returns on-chain proposal ID, transaction hash, block number, signer, and IPFS CID.
- `POST /api/v1/grades/corrections/<proposal_id>/approve`
  - Role: HOD
  - Purpose: Co-sign the on-chain proposal; when the signature threshold is reached, the contract auto-executes and the backend applies the new grade and clears the lock.
- `POST /api/v1/grades/corrections/<proposal_id>/reject`
  - Role: HOD
  - Purpose: Reject a grade correction off-chain only.
  - Behavior: Clears the Grade row lock and marks the local proposal as Rejected; the on-chain proposal remains Pending because there is no on-chain reject operation.
- `GET /api/v1/grades/corrections`
  - Roles: FACULTY, HOD, ADMIN
  - Purpose: List grade corrections; FACULTY sees only their own proposals, while HOD and ADMIN see all.
- `GET /api/v1/grades/<student_id>`
  - Roles: FACULTY, HOD, ADMIN, STUDENT
  - Purpose: Return current grades for a student; STUDENT may read only their own grades.

**Section sources**
- [grades.py:112-456](file://backend/app/api/grades.py#L112-L456)
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [test_grade_correction.py:135-145](file://backend/test_grade_correction.py#L135-L145)

### Record Proposal Endpoints
- `POST /api/v1/records/propose`
  - Role: FACULTY
  - Purpose: Propose a generic record change with field, old value, new value, and IPFS CID.
  - Behavior:
    - Requires IPFS CID; rejects missing or empty values.
    - Routes course-specific grade fields (`grade:<course_code>`) back to the dedicated grade-correction flow.
    - Calls the audit-trail service to anchor the proposal on-chain.
    - Upserts a local Proposal mirror keyed by on-chain proposal ID.
- `POST /api/v1/records/<proposal_id>/approve`
  - Role: HOD
  - Purpose: Co-sign a pending proposal.
  - Behavior:
    - Blocks grade-correction proposals from being approved here; they must use `/grades/corrections/<id>/approve`.
    - Calls the audit-trail service; if execution succeeds, updates the local mirror status.
- `GET /api/v1/records/<proposal_id>`
  - Purpose: Read proposal details directly from the contract; this is the source-of-truth view.
- `GET /api/v1/records/pending`
  - Roles: FACULTY, HOD, ADMIN
  - Purpose: List locally mirrored proposals still Pending, suitable for dashboards.

**Section sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [test_record_proposal.py:105-131](file://backend/test_record_proposal.py#L105-L131)

### Governance Bootstrap Endpoints
- `GET /api/v1/governance/status`
  - Purpose: Public endpoint returning on-chain root-lock state and whether an ADMIN user exists.
- `POST /api/v1/auth/bootstrap/admin`
  - Purpose: One-time System Admin creation protected by a bootstrap secret and permanent on-chain root lock.
  - Behavior:
    - Validates required fields and institutional email domain.
    - Checks that the chain root is not already locked.
    - Calls `lockRoot` on the GovernanceRegistry contract first.
    - Creates or reuses the ADMIN account after the chain write.

**Section sources**
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [governance_service.py:71-181](file://backend/app/services/governance.py#L71-L181)
- [GovernanceRegistry.sol:80-111](file://contracts/contracts/GovernanceRegistry.sol#L80-L111)

## Architecture Overview
The academic records and grades system uses a layered architecture where the API layer orchestrates validation, local persistence, IPFS pinning, and on-chain interactions.

```mermaid
sequenceDiagram
participant Client as "Client"
participant GradesAPI as "Grades API"
participant DB as "Local Database"
participant IPFS as "IPFS"
participant AuditService as "Audit Trail Service"
participant AuditContract as "RecordAuditTrail.sol"
Client->>GradesAPI : POST /grades/corrections
GradesAPI->>DB : Lock Grade row (SELECT FOR UPDATE)
GradesAPI->>IPFS : Pin justification JSON
IPFS-->>GradesAPI : CID
GradesAPI->>AuditService : propose_change(studentId, field, oldGrade, newGrade, cid)
AuditService->>AuditContract : proposeChange(...)
AuditContract-->>AuditService : ProposalCreated event
AuditService-->>GradesAPI : proposal_id, tx_hash, block_number, status
GradesAPI->>DB : Create Proposal mirror and set locked_by_proposal_id
DB-->>GradesAPI : success
GradesAPI-->>Client : 201 Pending correction + on-chain metadata
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

```mermaid
sequenceDiagram
participant Client as "Client"
participant RecordsAPI as "Records API"
participant AuditService as "Audit Trail Service"
participant AuditContract as "RecordAuditTrail.sol"
participant DB as "Local Database"
Client->>RecordsAPI : POST /records/propose
RecordsAPI->>AuditService : propose_change(...)
AuditService->>AuditContract : proposeChange(...)
AuditContract-->>AuditService : ProposalCreated
AuditService-->>RecordsAPI : proposal_id, tx_hash, status
RecordsAPI->>DB : Upsert Proposal mirror by on-chain id
DB-->>RecordsAPI : success
RecordsAPI-->>Client : 201 Pending proposal
Client->>RecordsAPI : POST /records/<id>/approve
RecordsAPI->>AuditService : approve_proposal(id, role)
AuditService->>AuditContract : approve(id)
AuditContract-->>AuditService : ProposalSigned + optional RecordUpdated
AuditService-->>RecordsAPI : Executed status, signature_count, event
RecordsAPI->>DB : Update mirror status
RecordsAPI-->>Client : 200 Executed result
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)

## Detailed Component Analysis

### Grade Correction Workflow
The grade correction workflow enforces strict validation, row locking, IPFS anchoring, and multi-signature execution.

#### Data Model Relationships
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
Grade --> Proposal : "locked_by_proposal_id references local Proposal.id"
```

**Diagram sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

#### Grade Correction Lifecycle Flowchart
```mermaid
flowchart TD
Start(["Propose Grade Correction"]) --> Validate["Validate student_id, course_code, new_grade, justification"]
Validate --> Valid{"Input Valid?"}
Valid --> |No| Error["Return Validation Error"]
Valid --> |Yes| LockGrade["Lock Grade Row"]
LockGrade --> Exists{"Grade Exists?"}
Exists --> |No| NotFound["Return Grade Not Found"]
Exists --> |Yes| AlreadyLocked{"Already Locked?"}
AlreadyLocked --> |Yes| Conflict["Return Grade Locked"]
AlreadyLocked --> |No| SameGrade{"Same Grade?"}
SameGrade --> |Yes| Unchanged["Return Grade Unchanged"]
SameGrade --> |No| PinEvidence["Pin Justification to IPFS"]
PinEvidence --> AnchorChain["Anchor Proposal on RecordAuditTrail"]
AnchorChain --> MirrorDB["Create Proposal Mirror and Set Lock"]
MirrorDB --> Success["Return Pending Correction + On-Chain Metadata"]
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

#### Approval and Rejection Logic
- Approval:
  - Only HOD can approve grade corrections.
  - The HOD signer co-signs on-chain; when the signature count reaches the required threshold, the contract emits `RecordUpdated`.
  - The backend then writes the new grade, clears the lock, and updates the proposal status.
- Rejection:
  - HOD rejection is off-chain only.
  - The Grade row lock is released.
  - The local proposal becomes Rejected; the on-chain proposal remains Pending.

```mermaid
sequenceDiagram
participant Client as "Client"
participant GradesAPI as "Grades API"
participant DB as "Local Database"
participant AuditService as "Audit Trail Service"
participant AuditContract as "RecordAuditTrail.sol"
Client->>GradesAPI : POST /grades/corrections/<id>/approve
GradesAPI->>DB : Load locked correction
GradesAPI->>AuditService : approve_proposal(id, hod)
AuditService->>AuditContract : approve(id)
AuditContract-->>AuditService : ProposalSigned + RecordUpdated
AuditService-->>GradesAPI : Executed status
GradesAPI->>DB : Apply new grade and clear lock
DB-->>GradesAPI : success
GradesAPI-->>Client : 200 Executed correction
Client->>GradesAPI : POST /grades/corrections/<id>/reject
GradesAPI->>DB : Load locked correction
GradesAPI->>DB : Clear lock and mark Rejected
DB-->>GradesAPI : success
GradesAPI-->>Client : 200 Rejected correction
```

**Diagram sources**
- [grades.py:257-419](file://backend/app/api/grades.py#L257-L419)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)

**Section sources**
- [grades.py:112-419](file://backend/app/api/grades.py#L112-L419)
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:21-27](file://backend/app/models/proposal.py#L21-L27)
- [test_grade_correction.py:283-462](file://backend/test_grade_correction.py#L283-L462)

### Record Proposal Lifecycle
The generic record proposal flow supports any record field except course-specific grades, which are routed to the grade-correction endpoints.

#### Proposal States
- Pending: awaiting approver signature.
- Executed: threshold reached and change applied on-chain.
- Rejected: local-only state used for grade corrections rejected off-chain.

```mermaid
stateDiagram-v2
[*] --> Pending
Pending --> Executed : "HOD approves and threshold reached"
Pending --> Rejected : "HOD rejects grade correction off-chain"
Rejected --> Pending : "New correction proposed"
Executed --> [*]
```

**Diagram sources**
- [proposal.py:21-27](file://backend/app/models/proposal.py#L21-L27)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

#### Generic Proposal Submission Flow
```mermaid
flowchart TD
Start(["POST /records/propose"]) --> Validate["Validate studentId, field, oldValue, newValue, ipfsCid"]
Validate --> CheckField{"field starts with 'grade:'?"}
CheckField --> |Yes| Redirect["Return use_grade_corrections error"]
CheckField --> |No| Anchor["Call audit_trail.propose_change"]
Anchor --> Mirror["Upsert local Proposal mirror"]
Mirror --> Success["Return 201 Pending proposal"]
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)

**Section sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [test_record_proposal.py:246-388](file://backend/test_record_proposal.py#L246-L388)

### Governance Workflow Integration
The governance bootstrap process establishes the system root address permanently on-chain before creating the local ADMIN user.

```mermaid
sequenceDiagram
participant Client as "System Admin Client"
participant GovernanceAPI as "Governance API"
participant GovernanceService as "Governance Service"
participant GovernanceContract as "GovernanceRegistry.sol"
participant DB as "Local Database"
Client->>GovernanceAPI : POST /auth/bootstrap/admin
GovernanceAPI->>GovernanceAPI : Validate bootstrap_secret and email
GovernanceAPI->>GovernanceService : lock_root(admin_address)
GovernanceService->>GovernanceContract : lockRoot(address)
GovernanceContract-->>GovernanceService : RootLocked event
GovernanceService-->>GovernanceAPI : transaction_hash, block_number, root_admin
GovernanceAPI->>DB : Create or reuse ADMIN user
DB-->>GovernanceAPI : success
GovernanceAPI-->>Client : 201 bootstrap result
```

**Diagram sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [governance_service.py:71-181](file://backend/app/services/governance.py#L71-L181)
- [GovernanceRegistry.sol:1-112](file://contracts/contracts/GovernanceRegistry.sol#L1-L112)

## Dependency Analysis
The API layer depends on services and contracts as follows:

```mermaid
graph LR
GradesAPI["grades.py"] --> AuditTrail["audit_trail.py"]
GradesAPI --> GradeModel["grade.py"]
GradesAPI --> ProposalModel["proposal.py"]
RecordsAPI["records.py"] --> AuditTrail
RecordsAPI --> ProposalModel
GovernanceAPI["governance.py"] --> GovernanceService["governance.py"]
GovernanceAPI --> BlockchainService["blockchain.py"]
AuditTrail --> RecordAuditTrail["RecordAuditTrail.sol"]
GovernanceService --> GovernanceRegistry["GovernanceRegistry.sol"]
BlockchainService --> AttendanceLedger["AttendanceLedger.sol"]
```

**Diagram sources**
- [grades.py:112-456](file://backend/app/api/grades.py#L112-L456)
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [grades.py:1-456](file://backend/app/api/grades.py#L1-L456)
- [records.py:1-279](file://backend/app/api/records.py#L1-L279)
- [governance.py:1-200](file://backend/app/api/governance.py#L1-L200)
- [audit_trail.py:1-331](file://backend/app/services/audit_trail.py#L1-L331)
- [blockchain.py:1-139](file://backend/app/services/blockchain.py#L1-L139)
- [governance_service.py:1-181](file://backend/app/services/governance.py#L1-L181)

## Performance Considerations
- Database row locking:
  - Grade corrections use `SELECT ... FOR UPDATE` to serialize concurrent proposals on the same grade row.
  - This prevents race conditions where two faculty members propose changes for the same student-course pair simultaneously.
- Chain-first semantics:
  - For grade corrections, the chain call happens before the local mirror is written, ensuring failed transactions do not leave inconsistent locks.
  - For generic record proposals, the mirror is upserted by on-chain proposal ID to handle redeployments without duplicate-key failures.
- Dashboard efficiency:
  - The `/records/pending` endpoint reads from the local Proposal mirror rather than scanning chain history, improving dashboard performance.
- IPFS pinning:
  - Evidence is pinned before the chain call so that the CID is available for both on-chain storage and local auditability.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common error categories and their meanings:

### Request Validation Errors
- Missing or invalid fields such as student ID, course code, new grade, justification, or IPFS CID.
- Course-specific grade fields submitted through the generic record proposal endpoint are redirected to the grade-correction flow.

**Section sources**
- [grades.py:121-151](file://backend/app/api/grades.py#L121-L151)
- [records.py:83-103](file://backend/app/api/records.py#L83-L103)

### Proposal State Errors
- `correction_not_found`: No grade correction matches the on-chain proposal ID.
- `correction_rejected`: A grade correction was rejected off-chain and cannot be approved again.
- `proposal_not_pending`: A proposal has already executed or is not in Pending state.
- `already_signed`: An approver attempted to sign the same proposal twice.

**Section sources**
- [grades.py:92-109](file://backend/app/api/grades.py#L92-L109)
- [records.py:186-206](file://backend/app/api/records.py#L186-L206)
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)

### Row Locking Errors
- `grade_locked`: Another pending correction already holds the Grade row.
- `lock_missing`: The expected Grade row lock is not present during approval or rejection.

**Section sources**
- [grades.py:167-176](file://backend/app/api/grades.py#L167-L176)
- [grades.py:289-295](file://backend/app/api/grades.py#L289-L295)
- [grades.py:383-397](file://backend/app/governance.py#L383-L397)

### Blockchain and Audit Trail Errors
- `blockchain_unavailable`: The RPC node is unreachable.
- `audit_trail_not_configured`: The RecordAuditTrail contract address or ABI is missing.
- `invalid_role`: The approver role is not supported.
- `not_an_approver`: The signer does not hold HOD_ROLE or EXAM_CONTROLLER_ROLE.
- `root_already_locked`: The GovernanceRegistry root is already locked.

**Section sources**
- [audit_trail.py:72-108](file://backend/app/services/audit_trail.py#L72-L108)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)
- [audit_trail.py:293-299](file://backend/app/services/audit_trail.py#L293-L299)
- [governance_service.py:115-164](file://backend/app/services/governance.py#L115-L164)

### Database Mirror Errors
- `proposal_mirror_failed`: The on-chain proposal exists but the local mirror could not be created or updated.
- `grade_update_failed`: The correction executed on-chain but the local Grade row could not be updated.

**Section sources**
- [grades.py:221-236](file://backend/app/api/grades.py#L221-L236)
- [grades.py:319-332](file://backend/app/api/grades.py#L319-L332)
- [records.py:138-150](file://backend/app/api/records.py#L138-L150)
- [records.py:213-229](file://backend/app/api/records.py#L213-L229)

## Conclusion
The Academic Records & Grades API implements a secure, auditable workflow for academic record changes:
- Grade corrections are isolated per student-course pair, validated, anchored on IPFS, and governed by multi-signature approval.
- Only HOD may approve proposals; ADMIN is explicitly excluded from approval.
- Grade correction rejection is off-chain only, preserving on-chain immutability while allowing administrative decisions.
- The GovernanceRegistry provides a one-time, permanent root-admin lock, ensuring bootstrap integrity.
- The design prioritizes chain-first semantics, consistent error shapes, and local mirrors for efficient querying while keeping the blockchain as the authoritative source of truth.

[No sources needed since this section summarizes without analyzing specific files]