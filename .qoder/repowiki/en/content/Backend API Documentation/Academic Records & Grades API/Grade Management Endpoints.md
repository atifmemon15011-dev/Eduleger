# Grade Management Endpoints

<cite>
**Referenced Files in This Document**
- [grades.py](file://backend/app/api/grades.py)
- [grade.py](file://backend/app/models/grade.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [errors.py](file://backend/app/api/errors.py)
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
This document provides API documentation for grade management endpoints in the EduLedger backend. The grade system focuses on post-deadline grade corrections rather than direct CRUD updates to grades. A grade represents the current value for a student and course, while changes are proposed through an audit-trail workflow that integrates with an on-chain RecordAuditTrail contract.

Key concepts:
- Grades are stored per student and course.
- Direct edits after the deadline are not allowed; instead, faculty propose corrections.
- Corrections are anchored on-chain and mirrored locally.
- HOD approval executes the change; HOD rejection releases the lock without changing the grade.
- Students can read their own grades; other roles can read any student’s grades.

## Project Structure
The grade management functionality is implemented in the Flask backend under `backend/app`. The most relevant files are:
- API routes: `backend/app/api/grades.py`
- Data models: `backend/app/models/grade.py`, `backend/app/models/proposal.py`
- On-chain integration: `backend/app/services/audit_trail.py`
- Shared error helper: `backend/app/api/errors.py`
- Tests demonstrating usage: `backend/test_grade_correction.py`

```mermaid
graph TB
Client["Client"] --> API["Flask API<br/>grades.py"]
API --> Models["Models<br/>grade.py, proposal.py"]
API --> Audit["Audit Trail Service<br/>audit_trail.py"]
Audit --> Contract["RecordAuditTrail Contract"]
API --> Errors["Error Helper<br/>errors.py"]
```

**Diagram sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [errors.py:1-15](file://backend/app/api/errors.py#L1-L15)

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [errors.py:1-15](file://backend/app/api/errors.py#L1-L15)

## Core Components
- Grade model: Represents the current grade for a student-course pair, including locking state and update timestamps.
- Proposal model: Mirrors on-chain proposals, including status, evidence CID, proposer, justification, and rejection reason for grade corrections.
- Grade correction endpoints: Provide proposing, approving, rejecting, listing, and reading grades.
- Audit trail service: Handles on-chain interactions for proposing and approving record changes.
- Error helper: Produces consistent JSON error responses.

**Section sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)
- [errors.py:12-15](file://backend/app/api/errors.py#L12-L15)

## Architecture Overview
Grade management follows a multi-sig audit-trail workflow:
1. Faculty proposes a grade correction with justification pinned to IPFS.
2. The backend locks the corresponding Grade row and creates a local Proposal mirror.
3. HOD approves on-chain; if executed, the backend writes the new grade and clears the lock.
4. HOD rejects off-chain; the backend clears the lock without changing the grade.
5. Students and authorized roles can read current grades.

```mermaid
sequenceDiagram
participant Faculty as "Faculty"
participant API as "Grades API"
participant DB as "Database"
participant IPFS as "IPFS"
participant Chain as "RecordAuditTrail"
Faculty->>API : POST /api/v1/grades/corrections
API->>DB : Lock Grade row
API->>IPFS : Upload justification JSON
IPFS-->>API : Return CID
API->>Chain : proposeChange(studentId, field, old, new, cid)
Chain-->>API : Proposal id, tx hash, block number
API->>DB : Create Proposal mirror, set locked_by_proposal_id
API-->>Faculty : 201 Created with correction and grade
Note over Faculty,Chain : Approval requires HOD role
Faculty->>API : POST /api/v1/grades/corrections/{id}/approve
API->>Chain : approve(proposalId)
Chain-->>API : Executed or pending
API->>DB : Update grade value, clear lock, mark proposal executed
API-->>Faculty : 200 OK with updated grade and execution details
Note over Faculty,API : Rejection is off-chain only
Faculty->>API : POST /api/v1/grades/corrections/{id}/reject
API->>DB : Clear lock, mark proposal rejected
API-->>Faculty : 200 OK with rejection details
```

**Diagram sources**
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)

## Detailed Component Analysis

### Endpoint: Propose Grade Correction
- Method: POST
- URL: `/api/v1/grades/corrections`
- Role: FACULTY
- Request body fields:
  - `student_id`: positive integer
  - `course_code`: non-empty string, max length 64
  - `new_grade`: non-empty string, max length 16
  - `justification`: string, minimum length 10
- Response:
  - Status: 201 Created
  - Body includes:
    - `status`: proposal status
    - `correction`: correction object with fields like `id`, `onchainProposalId`, `studentId`, `courseCode`, `oldGrade`, `newGrade`, `justification`, `ipfsCid`, `proposerId`, `proposerName`, `rejectionReason`, `createdAt`
    - `grade`: current grade object
    - `onchain_proposal_id`: chain proposal id
    - `mirror_action`: "created"
    - `ipfs_cid`: CID of pinned justification
    - `transaction_hash`, `block_number`, `signer`
- Validation rules:
  - Missing or invalid fields return 400 with error code such as `missing_fields`, `invalid_course_code`, `invalid_grade`, `justification_too_short`.
  - If no grade exists for the student-course pair, returns 404 with `grade_not_found`.
  - If the grade is already locked by another pending correction, returns 409 with `grade_locked`.
  - If the new grade equals the current grade, returns 400 with `grade_unchanged`.
- Error handling:
  - IPFS upload failures return 502 with `ipfs` error code.
  - On-chain proposal creation failures return structured errors via `_audit_error`.
  - Database mirror failures return 502 with `database.proposal_mirror_failed`.

Example request:
```http
POST /api/v1/grades/corrections
Content-Type: application/json
Authorization: Bearer <faculty_token>

{
  "student_id": 12,
  "course_code": "BSCS-401",
  "new_grade": "A-",
  "justification": "Re-marked question 4 after the script review."
}
```

Example response (201):
```json
{
  "status": "Pending",
  "correction": {
    "id": 1,
    "onchainProposalId": 1,
    "studentId": 12,
    "courseCode": "BSCS-401",
    "oldGrade": "B+",
    "newGrade": "A-",
    "justification": "Re-marked question 4 after the script review.",
    "ipfsCid": "Qm...",
    "status": "Pending",
    "proposerId": 5,
    "proposerName": "Dr. Smith",
    "rejectionReason": null,
    "createdAt": "2025-01-01T12:00:00Z"
  },
  "grade": {
    "id": 10,
    "studentId": 12,
    "courseCode": "BSCS-401",
    "gradeValue": "B+",
    "locked": true,
    "lockedByProposalId": 1,
    "updatedAt": "2025-01-01T12:00:00Z"
  },
  "onchain_proposal_id": 1,
  "mirror_action": "created",
  "ipfs_cid": "Qm...",
  "transaction_hash": "0x...",
  "block_number": 12345,
  "signer": "0x..."
}
```

**Section sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [errors.py:12-15](file://backend/app/api/errors.py#L12-L15)

### Endpoint: Approve Grade Correction
- Method: POST
- URL: `/api/v1/grades/corrections/{proposal_id}/approve`
- Role: HOD
- Path parameter:
  - `proposal_id`: on-chain proposal id
- Request body: ignored
- Response:
  - Status: 200 OK
  - Body includes:
    - `status`: proposal status
    - `correction`: correction object
    - `grade`: updated grade object
    - `proposal_id`: same as path parameter
    - `transaction_hash`, `block_number`, `signer`, `role`, `signature_count`, `executed_at`, `record_updated`, `event`
- Validation rules:
  - If correction not found, returns 404 with `correction_not_found`.
  - If correction is already closed (rejected or executed), returns 409 with `correction_rejected` or `proposal_not_pending`.
  - If the locked grade row is missing, returns 409 with `lock_missing`.
  - If on-chain approval does not execute, returns 502 with `audit_trail.not_executed`.
  - If database update fails, returns 502 with `database.grade_update_failed`.

Example request:
```http
POST /api/v1/grades/corrections/1/approve
Content-Type: application/json
Authorization: Bearer <hod_token>
```

Example response (200):
```json
{
  "status": "Executed",
  "correction": {
    "id": 1,
    "onchainProposalId": 1,
    "studentId": 12,
    "courseCode": "BSCS-401",
    "oldGrade": "B+",
    "newGrade": "A-",
    "justification": "Re-marked question 4 after the script review.",
    "ipfsCid": "Qm...",
    "status": "Executed",
    "proposerId": 5,
    "proposerName": "Dr. Smith",
    "rejectionReason": null,
    "createdAt": "2025-01-01T12:00:00Z"
  },
  "grade": {
    "id": 10,
    "studentId": 12,
    "courseCode": "BSCS-401",
    "gradeValue": "A-",
    "locked": false,
    "lockedByProposalId": null,
    "updatedAt": "2025-01-01T12:05:00Z"
  },
  "proposal_id": 1,
  "transaction_hash": "0x...",
  "block_number": 12346,
  "signer": "0x...",
  "role": "hod",
  "signature_count": 2,
  "executed_at": "2025-01-01T12:05:00Z",
  "record_updated": true,
  "event": {...},
  "status": "Executed"
}
```

**Section sources**
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

### Endpoint: Reject Grade Correction
- Method: POST
- URL: `/api/v1/grades/corrections/{proposal_id}/reject`
- Role: HOD
- Path parameter:
  - `proposal_id`: on-chain proposal id
- Request body fields:
  - `reason`: non-empty string
- Response:
  - Status: 200 OK
  - Body includes:
    - `status`: "Rejected"
    - `correction`: correction object
    - `grade`: unchanged grade object
    - `proposal_id`: same as path parameter
    - `onchain_status`: remains "Pending" because reject is off-chain only
- Validation rules:
  - Missing or empty reason returns 400 with `missing_fields`.
  - If correction not found, returns 404 with `correction_not_found`.
  - If correction is already closed, returns 409 with `correction_rejected` or `proposal_not_pending`.
  - If locked grade row is missing, returns 409 with `lock_missing`.
  - Database failure returns 502 with `database.reject_failed`.

Example request:
```http
POST /api/v1/grades/corrections/1/reject
Content-Type: application/json
Authorization: Bearer <hod_token>

{
  "reason": "Insufficient justification provided."
}
```

Example response (200):
```json
{
  "status": "Rejected",
  "correction": {
    "id": 1,
    "onchainProposalId": 1,
    "studentId": 12,
    "courseCode": "BSCS-401",
    "oldGrade": "B+",
    "newGrade": "A-",
    "justification": "Re-marked question 4 after the script review.",
    "ipfsCid": "Qm...",
    "status": "Rejected",
    "proposerId": 5,
    "proposerName": "Dr. Smith",
    "rejectionReason": "Insufficient justification provided.",
    "createdAt": "2025-01-01T12:00:00Z"
  },
  "grade": {
    "id": 10,
    "studentId": 12,
    "courseCode": "BSCS-401",
    "gradeValue": "B+",
    "locked": false,
    "lockedByProposalId": null,
    "updatedAt": "2025-01-01T12:00:00Z"
  },
  "proposal_id": 1,
  "onchain_status": "Pending"
}
```

**Section sources**
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

### Endpoint: List Grade Corrections
- Method: GET
- URL: `/api/v1/grades/corrections`
- Roles: FACULTY, HOD, ADMIN
- Query behavior:
  - FACULTY sees only their own corrections.
  - HOD and ADMIN see all corrections.
- Response:
  - Status: 200 OK
  - Body includes:
    - `corrections`: array of correction objects
    - `count`: number of corrections returned
- Ordering: newest first by creation time and id.

Example request:
```http
GET /api/v1/grades/corrections
Authorization: Bearer <faculty_token>
```

Example response (200):
```json
{
  "corrections": [
    {
      "id": 1,
      "onchainProposalId": 1,
      "studentId": 12,
      "courseCode": "BSCS-401",
      "oldGrade": "B+",
      "newGrade": "A-",
      "justification": "Re-marked question 4 after the script review.",
      "ipfsCid": "Qm...",
      "status": "Executed",
      "proposerId": 5,
      "proposerName": "Dr. Smith",
      "rejectionReason": null,
      "createdAt": "2025-01-01T12:00:00Z"
    }
  ],
  "count": 1
}
```

**Section sources**
- [grades.py:422-438](file://backend/app/api/grades.py#L422-L438)

### Endpoint: Get Student Grades
- Method: GET
- URL: `/api/v1/grades/{student_id}`
- Roles: FACULTY, HOD, ADMIN, STUDENT
- Path parameter:
  - `student_id`: integer
- Authorization rule:
  - STUDENT can only access their own grades; otherwise returns 403 with `student.not_own_grades`.
- Response:
  - Status: 200 OK
  - Body includes:
    - `studentId`: requested student id
    - `grades`: array of grade objects ordered by course code
    - `count`: number of grades returned

Example request:
```http
GET /api/v1/grades/12
Authorization: Bearer <student_token>
```

Example response (200):
```json
{
  "studentId": 12,
  "grades": [
    {
      "id": 10,
      "studentId": 12,
      "courseCode": "BSCS-401",
      "gradeValue": "A-",
      "locked": false,
      "lockedByProposalId": null,
      "updatedAt": "2025-01-01T12:05:00Z"
    }
  ],
  "count": 1
}
```

**Section sources**
- [grades.py:441-457](file://backend/app/api/grades.py#L441-L457)

## Dependency Analysis
Grade endpoints depend on:
- Grade model for current grade data and locking state.
- Proposal model for mirroring on-chain proposals and tracking correction lifecycle.
- Audit trail service for on-chain proposal creation and approval.
- Error helper for consistent error responses.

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
class GradesAPI {
+propose_grade_correction()
+approve_grade_correction(proposal_id)
+reject_grade_correction(proposal_id)
+list_grade_corrections()
+student_grades(student_id)
}
class AuditTrailService {
+propose_change(student_id, field, old_value, new_value, ipfs_cid)
+approve_proposal(proposal_id, role)
+get_proposal(proposal_id)
}
GradesAPI --> Grade : "reads/writes"
GradesAPI --> Proposal : "creates/mirrors"
GradesAPI --> AuditTrailService : "uses"
```

**Diagram sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)

**Section sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)

## Performance Considerations
- Row-level locking: Grade rows are locked during correction workflows to prevent concurrent modifications. This serializes proposals and approvals for the same grade, ensuring consistency at the cost of concurrency.
- On-chain latency: Proposal creation and approval involve blockchain transactions, which may introduce delays. Clients should handle timeouts and retries appropriately.
- IPFS pinning: Justification evidence is pinned to IPFS before on-chain anchoring; network issues can cause temporary failures.
- Database transactions: All critical operations wrap chain calls and DB updates in transactions to maintain atomicity.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common errors and resolutions:
- Missing or invalid request fields: Ensure all required fields are present and meet validation constraints.
- Grade not found: Verify the student-course pair exists before proposing a correction.
- Grade locked: Wait for the existing correction to be approved or rejected before proposing another.
- Correction not found: Confirm the on-chain proposal id is correct.
- Correction already closed: Cannot approve or reject a rejected or executed correction.
- Lock missing: Indicates inconsistent state between the grade row and proposal; manual reconciliation may be required.
- Audit trail not executed: Check on-chain signature count and role permissions; retry after additional approvals.
- Database update failed: Inspect transaction logs and retry after resolving database issues.

**Section sources**
- [grades.py:92-109](file://backend/app/api/grades.py#L92-L109)
- [grades.py:156-236](file://backend/app/api/grades.py#L156-L236)
- [grades.py:268-332](file://backend/app/api/grades.py#L268-L332)
- [grades.py:371-408](file://backend/app/api/grades.py#L371-L408)

## Conclusion
The grade management API enforces a secure, auditable workflow for post-deadline grade changes. Faculty propose corrections, HODs approve or reject them, and the system integrates with on-chain contracts and IPFS for immutable evidence. Students and authorized roles can read current grades, while direct edits are prevented to preserve academic integrity.

[No sources needed since this section summarizes without analyzing specific files]