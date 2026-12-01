# Grade Model

<cite>
**Referenced Files in This Document**
- [grade.py](file://backend/app/models/grade.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [auth.py](file://backend/app/models/auth.py)
- [grades.py](file://backend/app/api/grades.py)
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
This document provides comprehensive data model documentation for the Grade entity used by the post-deadline grade correction workflow. It explains the Grade class structure, its relationships to User and Proposal entities, the locking mechanism that prevents concurrent modifications, the unique constraint ensuring one active grade per student-course combination, and the audit trail integration required for academic integrity. It also includes practical examples of grade creation, modification workflows, lock/unlock operations, and multi-signature governance flows.

## Project Structure
The Grade model lives in the backend application under the models package, while the correction API endpoints are implemented in the grades API module. The Proposal model mirrors on-chain proposals from the RecordAuditTrail contract, and the User model represents institutional roles such as FACULTY, HOD, ADMIN, and STUDENT. Tests demonstrate end-to-end behavior including seeding grades, proposing corrections, approving or rejecting them, and verifying locks and state transitions.

```mermaid
graph TB
subgraph "Backend Models"
G["Grade<br/>Current grade row"]
P["Proposal<br/>On-chain proposal mirror"]
U["User<br/>Institutional role account"]
end
subgraph "API Layer"
GA["Grades API<br/>Corrections + student grades"]
end
subgraph "External Systems"
AT["RecordAuditTrail Contract<br/>Multi-sig governance"]
IPFS["IPFS<br/>Justification evidence"]
end
G --> |"locked_by_proposal_id"| P
GA --> |"reads/writes"| G
GA --> |"mirrors"| P
GA --> |"anchors changes via"| AT
GA --> |"pins justification via"| IPFS
U --> |"proposer_id / user lookup"| GA
```

**Diagram sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [grades.py:112-456](file://backend/app/api/grades.py#L112-L456)

**Section sources**
- [grade.py:1-53](file://backend/app/models/grade.py#L1-L53)
- [proposal.py:1-82](file://backend/app/models/proposal.py#L1-L82)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [grades.py:1-456](file://backend/app/api/grades.py#L1-L456)

## Core Components
- Grade: Represents the current grade for a student in a course. It enforces uniqueness per (student_id, course_code), tracks the last update timestamp, and holds a lock reference to a pending Proposal.
- Proposal: Mirrors an on-chain RecordAuditTrail proposal. For grade corrections it stores the field name, old/new values, proposer, justification, rejection reason, and status.
- User: Institutional account with role-based access control. Grades do not use a foreign key to User; instead, student_id equals User.id by convention.
- Grades API: Implements propose, approve, reject, list corrections, and read student grades endpoints. It coordinates database locks, IPFS uploads, and on-chain governance.

Key responsibilities:
- Grade maintains the authoritative current value and lock state.
- Proposal records the governance history and links to the chain.
- User provides identity and role context for authorization.
- Grades API orchestrates validation, locking, evidence pinning, and multi-sig execution.

**Section sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [grades.py:112-456](file://backend/app/api/grades.py#L112-L456)

## Architecture Overview
The Grade correction workflow is governed by a multi-signature process anchored on the blockchain. A FACULTY member proposes a correction, which locks the Grade row and creates a Proposal mirror. The HOD co-signs on-chain; only after successful execution is the Grade updated and unlocked. Rejection is off-chain only and clears the lock without changing the grade.

```mermaid
sequenceDiagram
participant Faculty as "FACULTY"
participant API as "Grades API"
participant DB as "Database"
participant IPFS as "IPFS"
participant Chain as "RecordAuditTrail Contract"
Faculty->>API : POST /grades/corrections {student_id, course_code, new_grade, justification}
API->>DB : SELECT Grade FOR UPDATE
API->>API : Validate inputs and lock state
API->>IPFS : Upload justification JSON
IPFS-->>API : ipfs_cid
API->>Chain : propose_change(student_id, field, old, new, cid)
Chain-->>API : proposal_id, status, tx_hash
API->>DB : INSERT Proposal mirror
API->>DB : SET locked_by_proposal_id = proposal.id
DB-->>API : Success
API-->>Faculty : Correction created, Grade locked
Note over Faculty,Chain : Multi-sig approval required before write
Faculty->>API : POST /grades/corrections/{id}/approve (HOD)
API->>DB : SELECT Proposal FOR UPDATE
API->>DB : SELECT Grade FOR UPDATE
API->>Chain : approve_proposal(id, hod)
Chain-->>API : Executed, tx_hash
API->>DB : Update grade_value, clear lock, set updated_at
DB-->>API : Success
API-->>Faculty : Correction executed, Grade unlocked
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)

## Detailed Component Analysis

### Grade Entity
The Grade entity is the single source of truth for a student’s current grade in a course. Its design emphasizes immutability after deadline through governance rather than direct edits.

- Primary key: id
- student_id: Integer, indexed; refers to User.id by convention
- course_code: String up to 64 characters
- grade_value: Opaque string up to 16 characters (e.g., “A”, “B+”)
- locked_by_proposal_id: Nullable integer, indexed; points to local Proposal.id when a correction is pending
- updated_at: Timestamp updated only when grade_value changes explicitly

Constraints and semantics:
- UniqueConstraint on (student_id, course_code) ensures exactly one active grade row per student-course pair.
- Locking: When a correction is proposed, locked_by_proposal_id is set to the local Proposal.id. While non-null, no second correction can be proposed for the same row.
- Auditability: updated_at reflects the last time the actual grade changed; setting the lock does not count as a grade change.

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
+text justification
+text rejection_reason
+to_dict() dict
}
class User {
+int id
+UserRole role
+string email
+string full_name
+string department
+datetime created_at
+bool is_active
+string profile_cid
+to_dict() dict
}
Grade --> Proposal : "locked_by_proposal_id references local Proposal.id"
Grade --> User : "student_id == User.id by convention"
```

**Diagram sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

**Section sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)

### Proposal Integration
Grade corrections reuse the Proposal model with a special field prefix “grade:<course_code>”. This allows the same governance pipeline to handle both record and grade changes.

- Field naming: “grade:<course_code>” identifies the target course.
- Values: old_value and new_value store the opaque grade strings.
- Evidence: justification text is pinned to IPFS; ipfs_cid is stored on the Proposal.
- Status: Pending until executed; locally Rejected for grade corrections even though the contract remains Pending.
- Proposer: proposer_id ties the correction to the FACULTY user who initiated it.

```mermaid
flowchart TD
Start(["Propose Grade Correction"]) --> Validate["Validate student_id, course_code, new_grade, justification"]
Validate --> CheckGrade["Load Grade row FOR UPDATE"]
CheckGrade --> Exists{"Grade exists?"}
Exists --> |No| NotFound["Return error: grade_not_found"]
Exists --> |Yes| Locked{"Is locked_by_proposal_id non-null?"}
Locked --> |Yes| Conflict["Return error: grade_locked"]
Locked --> |No| SameValue{"new_grade == old_grade?"}
SameValue --> |Yes| Unchanged["Return error: grade_unchanged"]
SameValue --> |No| PinEvidence["Pin justification to IPFS"]
PinEvidence --> AnchorChain["Anchor proposal on RecordAuditTrail"]
AnchorChain --> MirrorLocal["Create Proposal mirror"]
MirrorLocal --> SetLock["Set Grade.locked_by_proposal_id = Proposal.id"]
SetLock --> Done(["Correction created and Grade locked"])
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

**Section sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)

### Approval and Rejection Workflows
Approval requires the HOD to co-sign on-chain. Only after the contract reports Executed does the API apply the new grade and clear the lock. Rejection is off-chain only: it sets the local Proposal status to Rejected and clears the lock without modifying the grade.

```mermaid
flowchart TD
ApproveStart(["HOD Approve"]) --> LoadProposal["Load Proposal FOR UPDATE"]
LoadProposal --> ValidState{"Status is Pending?"}
ValidState --> |No| ClosedError["Return 409: already closed"]
ValidState --> |Yes| LoadGrade["Load Grade FOR UPDATE by lock"]
LoadGrade --> Found{"Grade locked by this proposal?"}
Found --> |No| LockMissing["Return 409: lock_missing"]
Found --> |Yes| SignChain["Call approve_proposal on chain"]
SignChain --> Executed{"Contract status == Executed?"}
Executed --> |No| NotExecuted["Return error: not_executed"]
Executed --> ApplyWrite["Update grade_value, clear lock, set updated_at"]
ApplyWrite --> Commit(["Commit and return success"])
RejectStart(["HOD Reject"]) --> LoadProposalR["Load Proposal FOR UPDATE"]
LoadProposalR --> ValidStateR{"Status is Pending?"}
ValidStateR --> |No| ClosedErrorR["Return 409: already closed"]
ValidStateR --> |Yes| LoadGradeR["Load Grade FOR UPDATE by lock"]
LoadGradeR --> FoundR{"Grade locked by this proposal?"}
FoundR --> |No| LockMissingR["Return 409: lock_missing"]
FoundR --> |Yes| ClearLock["Clear lock, set Proposal.status = Rejected"]
ClearLock --> CommitR(["Commit and return success"])
```

**Diagram sources**
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

**Section sources**
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

### Data Model Relationships
- Grade.student_id maps to User.id by convention; there is no foreign key constraint. This simplifies reset/redeploy scenarios but relies on application-level consistency.
- Grade.locked_by_proposal_id maps to Proposal.id locally; it is intentionally not a foreign key because the Proposal mirror may be truncated after contract redeploy.
- Proposal.proposer_id maps to User.id to identify the FACULTY member who proposed the correction.

```mermaid
erDiagram
GRADES {
int id PK
int student_id
string course_code
string grade_value
int locked_by_proposal_id
datetime updated_at
}
PROPOSALS {
int id PK
int student_id
string field
string old_value
string new_value
string ipfs_cid
int onchain_proposal_id UK
string status
datetime created_at
int proposer_id
text justification
text rejection_reason
}
USERS {
int id PK
enum role
string email UK
string full_name
string department
datetime created_at
boolean is_active
string profile_cid
}
GRADES ||--o{ PROPOSALS : "locked_by_proposal_id -> Proposal.id"
GRADES }o--|| USERS : "student_id == User.id"
PROPOSALS }o--|| USERS : "proposer_id == User.id"
```

**Diagram sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

**Section sources**
- [grade.py:16-53](file://backend/app/models/grade.py#L16-L53)
- [proposal.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

### Examples and Workflows

#### Creating a Grade
Grades are typically seeded or created during enrollment processes. In tests, a Grade is inserted directly with student_id, course_code, and grade_value.

Example steps:
- Insert a Grade row with student_id, course_code, and grade_value.
- Ensure no existing row violates the unique constraint on (student_id, course_code).

Reference implementation:
- Seeding logic in tests demonstrates creating Grade rows and asserting their state.

**Section sources**
- [test_grade_correction.py:252-260](file://backend/test_grade_correction.py#L252-L260)

#### Proposing a Grade Correction
Steps:
- Authenticate as FACULTY.
- Submit POST /api/v1/grades/corrections with student_id, course_code, new_grade, and justification.
- The API validates inputs, loads the Grade row with a row lock, checks for existing locks, pins justification to IPFS, anchors the proposal on-chain, creates a Proposal mirror, and sets Grade.locked_by_proposal_id.

Expected outcomes:
- If the grade does not exist: 404 grade_not_found.
- If another correction is pending: 409 grade_locked with locked_by_proposal_id.
- If new_grade equals old_grade: 400 grade_unchanged.
- On success: 201 with correction details, grade view, on-chain metadata, and IPFS CID.

**Section sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

#### Approving a Grade Correction
Steps:
- Authenticate as HOD.
- Call POST /api/v1/grades/corrections/{onchain_proposal_id}/approve.
- The API loads the Proposal and corresponding Grade with row locks, calls approve_proposal on-chain, and upon Executed status updates grade_value, clears the lock, and sets updated_at.

Expected outcomes:
- If proposal not found: 404 correction_not_found.
- If proposal is already closed: 409.
- If lock missing: 409 lock_missing.
- If chain did not execute: 502 not_executed.
- On success: 200 with executed status, updated grade, and chain event details.

**Section sources**
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)

#### Rejecting a Grade Correction
Steps:
- Authenticate as HOD.
- Call POST /api/v1/grades/corrections/{onchain_proposal_id}/reject with a reason.
- The API loads the Proposal and corresponding Grade with row locks, clears the lock, and sets Proposal.status to Rejected.

Expected outcomes:
- If proposal not found: 404 correction_not_found.
- If proposal is already closed: 409.
- If lock missing: 409 lock_missing.
- On success: 200 with Rejected status and unchanged grade.

**Section sources**
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

#### Reading Student Grades
Steps:
- Authenticate as FACULTY, HOD, ADMIN, or STUDENT.
- GET /api/v1/grades/{student_id}.
- Students may only read their own grades; otherwise a 403 is returned.

Expected outcomes:
- Returns a list of Grade objects sorted by course_code, including lock status and timestamps.

**Section sources**
- [grades.py:441-456](file://backend/app/api/grades.py#L441-L456)

## Dependency Analysis
The Grade model depends on:
- Database layer: SQLAlchemy ORM via extensions.db.
- Proposal model: Local mirror of on-chain proposals; Grade.locked_by_proposal_id references Proposal.id.
- User model: Identity and role context; student_id and proposer_id map to User.id by convention.
- Services: audit_trail for on-chain anchoring and approval; ipfs for evidence pinning.
- API layer: Authorization via require_auth and role checks.

```mermaid
graph LR
GradeModel["Grade Model"] --> DB["SQLAlchemy DB"]
GradeModel --> ProposalModel["Proposal Model"]
GradeModel --> UserModel["User Model"]
GradesAPI["Grades API"] --> GradeModel
GradesAPI --> ProposalModel
GradesAPI --> UserModel
GradesAPI --> AuditTrail["audit_trail service"]
GradesAPI --> IPFSService["ipfs service"]
```

**Diagram sources**
- [grade.py:12-53](file://backend/app/models/grade.py#L12-L53)
- [proposal.py:18-82](file://backend/app/models/proposal.py#L18-L82)
- [auth.py:23-129](file://backend/app/models/auth.py#L23-L129)
- [grades.py:30-456](file://backend/app/api/grades.py#L30-L456)

**Section sources**
- [grade.py:12-53](file://backend/app/models/grade.py#L12-L53)
- [proposal.py:18-82](file://backend/app/models/proposal.py#L18-L82)
- [auth.py:23-129](file://backend/app/models/auth.py#L23-L129)
- [grades.py:30-456](file://backend/app/api/grades.py#L30-L456)

## Performance Considerations
- Row-level locking: All critical paths use SELECT ... FOR UPDATE on Grade and Proposal rows to serialize concurrent operations. This prevents race conditions between proposals, approvals, and rejections.
- Minimal writes: The Grade row is updated only on successful chain execution, reducing unnecessary writes and preserving audit fidelity.
- Index usage: student_id and locked_by_proposal_id are indexed to speed up lookups during proposals and approvals.
- IPFS and chain latency: Evidence pinning and on-chain calls are external; the API returns errors if these fail, ensuring the database remains consistent.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- grade_not_found: The requested student-course combination has no Grade row. Create or seed the grade before proposing a correction.
- grade_locked: Another correction is pending for the same row. Wait for the HOD to approve or reject the existing proposal.
- grade_unchanged: The proposed new_grade equals the current grade_value. Provide a different grade.
- correction_not_found: The on-chain proposal id does not correspond to a local Proposal mirror. Verify the id and ensure the proposal was successfully mirrored.
- lock_missing: The Grade row is not locked by the specified proposal. This indicates inconsistent state; reconcile the lock and proposal mapping.
- not_executed: The HOD signature was recorded but the contract did not execute. Retry after confirming on-chain state or investigate signer permissions.

Operational tips:
- Always check Grade.locked_by_proposal_id when diagnosing concurrency issues.
- Inspect Proposal.status to determine whether a correction is Pending, Executed, or Rejected.
- Use the student_grades endpoint to verify the effective grade and lock state after approvals.

**Section sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

## Conclusion
The Grade model implements a robust, auditable, and governance-driven approach to post-deadline grade changes. By enforcing a unique constraint per student-course, using explicit locking via Proposal references, and integrating with on-chain multi-signature governance and IPFS evidence, the system ensures academic integrity and operational safety. The API layer provides clear workflows for proposing, approving, rejecting, and reading grades, with comprehensive error handling and transaction ordering guarantees.

[No sources needed since this section summarizes without analyzing specific files]