# Academic Data Models

<cite>
**Referenced Files in This Document**
- [grade.py](file://backend/app/models/grade.py)
- [session.py](file://backend/app/models/session.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [student.py](file://backend/app/models/student.py)
- [timetable.py](file://backend/app/models/timetable.py)
- [grades.py](file://backend/app/api/grades.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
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
This document describes the academic data models for grades, attendance sessions, and governance proposals. It explains how student records are protected by multi-signature governance, how live attendance is anchored on-chain with rotating QR nonces, and how grade corrections flow through an audit trail. The goal is to make the data model, validation rules, business constraints, and workflows clear for both technical and non-technical readers.

## Project Structure
The relevant implementation lives in three layers:

- Data models define persistent entities such as grades, sessions, check-ins, proposals, students, and timetable entities.
- API endpoints implement user-facing workflows for starting sessions, scanning attendance, proposing grade corrections, and approving or rejecting them.
- Services coordinate off-chain state with on-chain contracts for attendance anchoring and multi-signature governance.

```mermaid
graph TB
subgraph "Backend Models"
Grade["Grade"]
AttendanceSession["AttendanceSession"]
AttendanceCheckIn["AttendanceCheckIn"]
Proposal["Proposal"]
Student["Student"]
Course["Course"]
end
subgraph "Backend APIs"
GradesAPI["Grades API"]
SessionsAPI["Sessions API"]
AttendanceAPI["Attendance API"]
end
subgraph "Services"
LiveAttendance["Live Attendance Service"]
AuditTrail["Audit Trail Service"]
end
subgraph "On-Chain Contracts"
AttendanceLedger["AttendanceLedger"]
RecordAuditTrail["RecordAuditTrail"]
end
Grade --> Course
AttendanceCheckIn --> AttendanceSession
Proposal --> Student
GradesAPI --> Grade
GradesAPI --> Proposal
GradesAPI --> AuditTrail
SessionsAPI --> AttendanceSession
AttendanceAPI --> AttendanceSession
AttendanceAPI --> AttendanceLedger
LiveAttendance --> AttendanceCheckIn
AuditTrail --> RecordAuditTrail
```

**Diagram sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [timetable.py:117-141](file://backend/app/models/timetable.py#L117-L141)
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)
- [AttendanceLedger.sol:76-101](file://contracts/contracts/AttendanceLedger.sol#L76-L101)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [timetable.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Core Components
This section summarizes the primary data entities and their responsibilities.

- Grade: Represents the current grade for a student in a course. It includes a lock field that ties the row to a pending proposal.
- AttendanceSession: Represents a live class session with a rotating nonce used to generate QR codes and numeric codes.
- AttendanceCheckIn: Mirrors one successful on-chain attendance lock per student per session.
- Proposal: A local mirror of a multi-signature governance proposal, including fields for old and new values, IPFS evidence, status, and optional grade-correction metadata.
- Student: Identity record bound to a device and optional biometric embeddings.
- Course: Timetable master entity referenced by grades and scheduling.

```mermaid
classDiagram
class Grade {
+integer id
+integer student_id
+string course_code
+string grade_value
+integer locked_by_proposal_id
+datetime updated_at
+to_dict() dict
}
class AttendanceSession {
+integer id
+string class_id
+datetime start_time
+string current_nonce
+datetime nonce_expires_at
+boolean is_active
+datetime ended_at
+end() void
+rotate_nonce(now, ttl_seconds) void
+nonce_is_expired(now) bool
+to_dict() dict
}
class AttendanceCheckIn {
+integer id
+integer session_id
+integer student_id
+datetime checked_in_at
+string onchain_tx_hash
+string method
+boolean device_verified
+to_dict() dict
}
class Proposal {
+integer id
+integer student_id
+string field
+string old_value
+string new_value
+string ipfs_cid
+integer onchain_proposal_id
+string status
+datetime created_at
+integer proposer_id
+text justification
+text rejection_reason
+to_dict() dict
}
class Student {
+integer id
+string name
+string device_id
+string device_secret
+json face_embedding
+json periocular_embedding
+to_dict() dict
}
class Course {
+integer id
+string code
+string title
+string department
+boolean is_lab
+to_dict() dict
}
Grade --> Student : "references student_id"
Grade --> Course : "references course_code"
AttendanceCheckIn --> AttendanceSession : "references session_id"
Proposal --> Student : "targets student_id"
```

**Diagram sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [timetable.py:117-141](file://backend/app/models/timetable.py#L117-L141)

**Section sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [timetable.py:117-141](file://backend/app/models/timetable.py#L117-L141)

## Architecture Overview
The system combines relational data with immutable on-chain anchors:

- Attendance uses a rotating nonce per session. Students authenticate via face or WebAuthn, then submit a verification token plus either a QR nonce or a numeric code. The backend checks identity, session validity, nonce/code match, device binding, and on-chain lock before calling the AttendanceLedger contract.
- Governance proposals use RecordAuditTrail. Faculty propose changes with IPFS evidence; HOD or Exam Controller approve. Once two signatures exist, the proposal executes and emits an immutable event.
- Grade corrections are a special case of proposals. They lock the grade row until approval or rejection.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant AttendanceAPI as "Attendance API"
participant Blockchain as "AttendanceLedger Contract"
participant Live as "Live Attendance Service"
participant DB as "Database"
Student->>AttendanceAPI : POST /attendance/scan
AttendanceAPI->>DB : Validate session and nonce/code
AttendanceAPI->>Blockchain : Check isLocked(studentId, sessionId)
Blockchain-->>AttendanceAPI : false
AttendanceAPI->>Blockchain : lockAttendance(studentId, sessionId)
Blockchain-->>AttendanceAPI : transaction hash
AttendanceAPI->>Live : record_check_in(sessionId, studentId)
Live->>DB : Insert AttendanceCheckIn
AttendanceAPI-->>Student : locked response
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [AttendanceLedger.sol:76-101](file://contracts/contracts/AttendanceLedger.sol#L76-L101)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

```mermaid
sequenceDiagram
participant Faculty as "Faculty UI"
participant GradesAPI as "Grades API"
participant IPFS as "IPFS"
participant Audit as "Audit Trail Service"
participant Contract as "RecordAuditTrail Contract"
participant DB as "Database"
Faculty->>GradesAPI : POST /grades/corrections
GradesAPI->>DB : Lock Grade row
GradesAPI->>IPFS : Upload justification JSON
IPFS-->>GradesAPI : CID
GradesAPI->>Audit : proposeChange(studentId, field, oldValue, newValue, cid)
Audit->>Contract : proposeChange(...)
Contract-->>Audit : proposalId, status
GradesAPI->>DB : Create Proposal mirror and set Grade.locked_by_proposal_id
GradesAPI-->>Faculty : correction created
Faculty->>GradesAPI : POST /grades/corrections/{id}/approve (HOD)
GradesAPI->>Audit : approve_proposal(id, role)
Audit->>Contract : approve(id)
Contract-->>Audit : executed if threshold reached
GradesAPI->>DB : Update Grade.new value and clear lock
GradesAPI-->>Faculty : executed correction
```

**Diagram sources**
- [grades.py:112-350](file://backend/app/api/grades.py#L112-L350)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

## Detailed Component Analysis

### Grade Model and Grade Modification Workflow
The Grade model stores one active grade per student-course pair. After the deadline, direct edits are blocked. Instead, faculty propose a correction, which locks the row and creates a governance proposal. Approval applies the change and clears the lock; rejection releases the lock without changing the grade.

Key properties and constraints:
- Unique constraint on student_id and course_code ensures one grade per student-course.
- locked_by_proposal_id links the grade to a local Proposal row while pending.
- updated_at tracks when the grade value changed explicitly.

Validation and workflow rules:
- Proposals require positive student_id, non-empty course_code and new_grade within column limits, and a minimum-length justification.
- Duplicate proposals for the same grade are prevented by the lock.
- Evidence is pinned to IPFS and its CID is stored on-chain and locally.
- Approve requires the grade row to still be locked by the proposal; reject clears the lock and marks the proposal Rejected locally.

```mermaid
flowchart TD
Start(["Propose Grade Correction"]) --> Validate["Validate inputs<br/>student_id, course_code, new_grade, justification"]
Validate --> Exists{"Grade exists?"}
Exists --> |No| NotFound["Return grade_not_found"]
Exists --> |Yes| Locked{"Row already locked?"}
Locked --> |Yes| Conflict["Return grade_locked"]
Locked --> |No| SameValue{"new_grade == old_grade?"}
SameValue --> |Yes| Unchanged["Return grade_unchanged"]
SameValue --> |No| PinEvidence["Pin justification to IPFS"]
PinEvidence --> OnChain["Create proposal on RecordAuditTrail"]
OnChain --> Mirror["Mirror Proposal and lock Grade"]
Mirror --> Created(["Correction created"])
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

Business constraints for academic integrity:
- No direct post-deadline edits; all changes go through proposals.
- One pending correction per grade at a time.
- Off-chain rejection does not alter the grade but prevents future approvals.
- On-chain execution is required to apply changes.

**Section sources**
- [grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)

### Session Model and Live Attendance Lifecycle
The AttendanceSession model represents a live class session. It holds a rotating current_nonce and expiration time. The QR payload contains the session id and nonce; a numeric code derived from the nonce supports typed entry. AttendanceCheckIn mirrors successful on-chain locks.

Lifecycle operations:
- Start: Validates ownership and schedule gate, closes any previous active session for the class, creates a new session, rotates the nonce, and returns QR polling URL.
- QR Poll: Returns the latest QR image, numeric code, nonce expiry, and rotation interval. Lazy refresh rotates expired nonces inline.
- End: Only the conductor can end the session. It sets is_active and ended_at, emits a socket event, and resolves the workload outcome.
- Attendees: Lists check-ins oldest first for authorized viewers.

```mermaid
stateDiagram-v2
[*] --> Inactive
Inactive --> Active : "start_session(class_id)"
Active --> Active : "rotate_nonce()"
Active --> Ended : "end_session()"
Ended --> [*]
```

**Diagram sources**
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)

Attendance scan flow:
- Verify identity: Face matching or WebAuthn produces a short-lived verification token.
- Scan: Validates token, session, nonce or numeric code, device binding, and on-chain lock. Then calls AttendanceLedger.lockAttendance and mirrors the result locally.

```mermaid
flowchart TD
ScanStart(["POST /attendance/scan"]) --> TokenCheck["Verify verification_token"]
TokenCheck --> SessionCode["Resolve session and validate nonce or numeric_code"]
SessionCode --> DeviceCheck["Validate device_id matches student"]
DeviceCheck --> ChainLock["Check AttendanceLedger.isLocked()"]
ChainLock --> |Already locked| AlreadyLocked["Return attendance_already_locked"]
ChainLock --> |Not locked| Anchor["Call lockAttendance(studentId, sessionId)"]
Anchor --> Mirror["Insert AttendanceCheckIn and emit live event"]
Mirror --> ScanDone(["Return locked response"])
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [AttendanceLedger.sol:76-101](file://contracts/contracts/AttendanceLedger.sol#L76-L101)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

Data validation rules:
- Verification token must be valid, unexpired, issued for attendance, and match the authenticated student.
- Session must exist, be active, and not ended.
- Nonce must match exactly; numeric code must match the current code and not exceed attempt limits.
- Device must be registered and match the submitted device_id.
- On-chain lock must be absent before locking.

**Section sources**
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [attendance.py:70-390](file://backend/app/api/attendance.py#L70-L390)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)

### Proposal Model and Multi-Signature Governance
The Proposal model mirrors RecordAuditTrail proposals. It stores the target student, field being changed, old and new values, IPFS CID, on-chain proposal id, status, creation time, and grade-correction-specific metadata.

Governance workflow:
- Faculty propose a change with IPFS evidence. The backend signs with the instructor role and creates the proposal on-chain.
- HOD or Exam Controller approves. If the signature threshold is reached, the proposal executes and emits RecordUpdated.
- Local Proposal rows track status and support dashboards. Grade corrections additionally store proposer, justification, and rejection reason.

```mermaid
classDiagram
class Proposal {
+integer id
+integer student_id
+string field
+string old_value
+string new_value
+string ipfs_cid
+integer onchain_proposal_id
+string status
+datetime created_at
+integer proposer_id
+text justification
+text rejection_reason
}
class RecordAuditTrail {
+proposeChange(studentId, field, oldValue, newValue, ipfsCid)
+approve(proposalId)
+getProposal(proposalId)
+proposalCount()
}
Proposal --> RecordAuditTrail : "mirrors on-chain state"
```

**Diagram sources**
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [RecordAuditTrail.sol:172-278](file://contracts/contracts/RecordAuditTrail.sol#L172-L278)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)

Approval chain details:
- Required signatures: Two, including the proposer’s automatic signature.
- Roles: Instructor proposes; HOD or Exam Controller approves.
- Statuses: Pending until executed; local-only Rejected for grade corrections.

**Section sources**
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

### Entity Relationships Between Grades, Students, Courses, and Proposals
Relationships:
- Grade references Student and Course.
- AttendanceCheckIn references AttendanceSession and Student.
- Proposal targets Student and may reference a Grade indirectly through the field and values.

```mermaid
erDiagram
STUDENT {
integer id PK
string name
string device_id
}
COURSE {
integer id PK
string code
string title
string department
}
GRADE {
integer id PK
integer student_id FK
string course_code
string grade_value
integer locked_by_proposal_id
datetime updated_at
}
ATTENDANCE_SESSION {
integer id PK
string class_id
datetime start_time
string current_nonce
datetime nonce_expires_at
boolean is_active
datetime ended_at
}
ATTENDANCE_CHECK_IN {
integer id PK
integer session_id FK
integer student_id FK
datetime checked_in_at
string onchain_tx_hash
}
PROPOSAL {
integer id PK
integer student_id FK
string field
string old_value
string new_value
string ipfs_cid
integer onchain_proposal_id
string status
datetime created_at
integer proposer_id
text justification
text rejection_reason
}
STUDENT ||--o{ GRADE : "has"
COURSE ||--o{ GRADE : "has"
ATTENDANCE_SESSION ||--o{ ATTENDANCE_CHECK_IN : "has"
STUDENT ||--o{ ATTENDANCE_CHECK_IN : "checked_in_by"
STUDENT ||--o{ PROPOSAL : "targeted_by"
```

**Diagram sources**
- [grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [timetable.py:117-141](file://backend/app/models/timetable.py#L117-L141)

## Dependency Analysis
Component dependencies:

- Grades API depends on Grade, Proposal, User, IPFS upload, and Audit Trail service.
- Sessions API depends on AttendanceSession, ScheduledClass, attendance code service, timetable gate, live attendance service, and workload resolution.
- Attendance API depends on Student, AttendanceSession, verification tokens, face embedding, WebAuthn stub, blockchain client, and live attendance service.
- Audit Trail service depends on web3, contract artifacts, and role-based signer configuration.
- AttendanceLedger enforces one-time locking per student-session pair.
- RecordAuditTrail enforces roles, proposal lifecycle, and multi-signature execution.

```mermaid
graph LR
GradesAPI["Grades API"] --> GradeModel["Grade Model"]
GradesAPI --> ProposalModel["Proposal Model"]
GradesAPI --> AuditService["Audit Trail Service"]
AuditService --> RecordAuditTrail["RecordAuditTrail Contract"]
SessionsAPI["Sessions API"] --> SessionModel["AttendanceSession Model"]
SessionsAPI --> LiveService["Live Attendance Service"]
AttendanceAPI["Attendance API"] --> StudentModel["Student Model"]
AttendanceAPI --> SessionModel
AttendanceAPI --> BlockchainClient["Blockchain Client"]
BlockchainClient --> AttendanceLedger["AttendanceLedger Contract"]
```

**Diagram sources**
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)
- [sessions.py:60-236](file://backend/app/api/sessions.py#L60-L236)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)
- [AttendanceLedger.sol:76-101](file://contracts/contracts/AttendanceLedger.sol#L76-L101)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Performance Considerations
- Rotating nonces reduce replay risk. Background rotation plus lazy refresh avoids blocking QR polling.
- Idempotent check-in mirroring prevents duplicate entries under concurrency.
- Database row-level locks serialize concurrent grade proposals and approve/reject operations.
- On-chain calls are performed before local writes to ensure consistency; failures do not leave inconsistent state.
- Live panel updates use lightweight events rather than full chain scans.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:

- Grade correction locked: Another pending correction exists for the same student-course. Wait for approval or rejection.
- Grade unchanged: Proposed new grade equals the current grade.
- Correction rejected: Off-chain rejection clears the lock; on-chain proposal remains Pending because there is no reject action on-chain.
- Session inactive or ended: The session was closed or replaced. Start a new session.
- Code mismatch or ambiguous code: The numeric code rotated or multiple sessions show the same code. Rescan the QR or retry later.
- Device mismatch: The submitted device_id does not match the student’s registered device.
- Attendance already locked: The student already has an on-chain lock for the session.
- Proposal not found or not pending: The proposal does not exist or is already executed.
- Not an approver: The signer lacks HOD or Exam Controller role.

**Section sources**
- [grades.py:79-109](file://backend/app/api/grades.py#L79-L109)
- [grades.py:156-182](file://backend/app/api/grades.py#L156-L182)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance.py:250-350](file://backend/app/api/attendance.py#L250-L350)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)

## Conclusion
The academic data models integrate relational persistence with immutable on-chain anchors to protect academic integrity. Grades are modified only through multi-signature proposals, attendance is anchored once per student-session pair using rotating nonces, and governance proposals provide auditable, tamper-resistant records. Together, these models and workflows enforce strict validation, clear lifecycle management, and robust audit trails suitable for academic environments.

[No sources needed since this section summarizes without analyzing specific files]