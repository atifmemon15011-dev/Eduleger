# Database Schema & Data Models

<cite>
**Referenced Files in This Document**
- [models/__init__.py](file://backend/app/models/__init__.py)
- [models/auth.py](file://backend/app/models/auth.py)
- [models/student.py](file://backend/app/models/student.py)
- [models/grade.py](file://backend/app/models/grade.py)
- [models/session.py](file://backend/app/models/session.py)
- [models/proposal.py](file://backend/app/models/proposal.py)
- [models/timetable.py](file://backend/app/models/timetable.py)
- [models/workload.py](file://backend/app/models/workload.py)
- [models/legacy_mapping.py](file://backend/app/models/legacy_mapping.py)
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
This document describes the SQLAlchemy ORM data models that back the application’s authentication, student identity, attendance, grades, proposals, timetable, workload, and legacy mapping subsystems. It explains entity relationships, field definitions, primary and foreign keys, indexes, constraints, validation rules, business constraints, and data lifecycle management. It also provides database schema diagrams and sample data structures to help both technical and non-technical readers understand how the system stores institutional records.

## Project Structure
The SQLAlchemy models live under `backend/app/models`. The package initializer registers all model classes with SQLAlchemy so that database creation and migrations can discover them.

```mermaid
graph TB
ModelsInit["Models Package<br/>`__init__.py`"] --> Auth["Authentication & Profiles<br/>`auth.py`"]
ModelsInit --> StudentModel["Student Identity<br/>`student.py`"]
ModelsInit --> GradeModel["Grades<br/>`grade.py`"]
ModelsInit --> SessionModel["Attendance Sessions<br/>`session.py`"]
ModelsInit --> ProposalModel["Proposals<br/>`proposal.py`"]
ModelsInit --> TimetableModel["Timetable Master Data<br/>`timetable.py`"]
ModelsInit --> WorkloadModel["Workload Ledger<br/>`workload.py`"]
ModelsInit --> LegacyMappingModel["Legacy Occurrence Mapping<br/>`legacy_mapping.py`"]
```

**Diagram sources**
- [models/__init__.py:7-23](file://backend/app/models/__init__.py#L7-L23)

**Section sources**
- [models/__init__.py:1-54](file://backend/app/models/__init__.py#L1-L54)

## Core Components
The core data domain is split into focused modules:

- Authentication and profiles: users, roles, institution whitelist, faculty profile, student profile.
- Student identity: device binding, secrets, and optional biometric embeddings.
- Attendance: live sessions with rotating nonces and per-student check-ins.
- Grades: current grade per student-course pair with correction locking.
- Proposals: local mirror of on-chain record-change proposals.
- Timetable: terms, sections, offerings, courses, rooms, periods, slots, closures, directory entries, and student-section membership.
- Workload: scheduled classes, live workload sessions, session logs, and substitute tokens.
- Legacy mapping: append-only operator decisions linking old slotless occurrences to term offerings.

**Section sources**
- [models/auth.py:1-193](file://backend/app/models/auth.py#L1-L193)
- [models/student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [models/session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [models/grade.py:1-54](file://backend/app/models/grade.py#L1-L54)
- [models/proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)
- [models/timetable.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [models/workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [models/legacy_mapping.py:1-333](file://backend/app/models/legacy_mapping.py#L1-L333)

## Architecture Overview
At a high level, the data architecture separates identity, academic records, scheduling, and auditability:

- Identity and governance are anchored by `User`, `UserRole`, and role-specific profiles.
- Academic administration uses timetable master data (`Term`, `Section`, `Course`, `Room`, `Period`) and weekly slots (`TimetableSlot`).
- Operational execution uses attendance sessions and workload sessions, which connect students, faculty, and schedule cells.
- Integrity is enforced through proposals, grade locks, and on-chain anchors mirrored locally.
- Legacy data is preserved through explicit mappings rather than guessed associations.

```mermaid
graph TB
subgraph "Identity"
User["User"]
UserRole["UserRole"]
FacultyProfile["FacultyProfile"]
StudentProfile["StudentProfile"]
InstitutionWhitelist["InstitutionWhitelist"]
end
subgraph "Academic Administration"
Term["Term"]
Section["Section"]
Course["Course"]
Room["Room"]
Period["Period"]
TermOffering["TermOffering"]
TimetableSlot["TimetableSlot"]
CalendarClosure["CalendarClosure"]
DirectoryEntry["DirectoryEntry"]
StudentSection["StudentSection"]
end
subgraph "Execution"
ScheduledClass["ScheduledClass"]
WorkloadSession["WorkloadSession"]
AttendanceSession["AttendanceSession"]
AttendanceCheckIn["AttendanceCheckIn"]
SessionLog["SessionLog"]
SubstituteToken["SubstituteToken"]
end
subgraph "Integrity & Audit"
Grade["Grade"]
Proposal["Proposal"]
LegacyOccurrenceMapping["LegacyOccurrenceMapping"]
end
User --> FacultyProfile
User --> StudentProfile
User --> TimetableSlot
User --> ScheduledClass
User --> SessionLog
User --> CalendarClosure
User --> DirectoryEntry
Section --> TermOffering
Term --> TermOffering
Course --> TimetableSlot
Room --> TimetableSlot
Period --> TimetableSlot
TimetableSlot --> ScheduledClass
StudentSection --> Section
ScheduledClass --> WorkloadSession
WorkloadSession --> AttendanceSession
AttendanceSession --> AttendanceCheckIn
Grade --> Proposal
ScheduledClass --> SessionLog
ScheduledClass --> SubstituteToken
ScheduledClass --> LegacyOccurrenceMapping
TermOffering --> LegacyOccurrenceMapping
```

**Diagram sources**
- [models/auth.py:43-193](file://backend/app/models/auth.py#L43-L193)
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [models/legacy_mapping.py:48-106](file://backend/app/models/legacy_mapping.py#L48-L106)

## Detailed Component Analysis

### Authentication and Profile Models
The authentication layer defines four main tables:

| Entity | Primary Key | Important Fields | Relationships | Constraints |
|---|---:|---|---|---|
| `InstitutionWhitelist` | `id` | `employee_id`, `department`, `name`, `email` | None | Unique `employee_id`; unique `email`; indexed lookups |
| `User` | `id` | `role`, `email`, `password_hash`, `full_name`, `department`, `created_at`, `is_active`, `profile_cid` | One-to-one `faculty_profile`; one-to-one `student_profile` | Unique `email`; enum `role`; indexed role and email |
| `FacultyProfile` | `id` | `user_id`, `employee_id`, `profile_cid` | FK to `users.id` | Unique `user_id`; unique `employee_id`; indexed |
| `StudentProfile` | `id` | `user_id`, `roll_number`, `batch`, `programme`, `profile_cid` | FK to `users.id` | Unique `user_id`; unique `roll_number`; indexed |

Key design notes:
- Roles follow an institutional hierarchy: ADMIN, HOD, FACULTY, STUDENT.
- Role-specific profiles extend the lean `User` account.
- IPFS metadata CIDs may be stored on profiles or on `User.profile_cid` for roles without a dedicated profile row.
- JSON serialization methods avoid exposing sensitive fields such as password hashes.

```mermaid
classDiagram
class InstitutionWhitelist {
+int id
+string employee_id
+string department
+string name
+string email
+to_dict() dict
}
class User {
+int id
+UserRole role
+string email
+string password_hash
+string full_name
+string department
+datetime created_at
+boolean is_active
+string profile_cid
+to_dict() dict
}
class FacultyProfile {
+int id
+int user_id
+string employee_id
+string profile_cid
+to_dict() dict
}
class StudentProfile {
+int id
+int user_id
+string roll_number
+string batch
+string programme
+string profile_cid
+to_dict() dict
}
User "1" --> "1" FacultyProfile : "one-to-one"
User "1" --> "1" StudentProfile : "one-to-one"
```

**Diagram sources**
- [models/auth.py:43-193](file://backend/app/models/auth.py#L43-L193)

**Section sources**
- [models/auth.py:1-193](file://backend/app/models/auth.py#L1-L193)

### Student Identity Model
The student identity model captures zero-proxy attendance readiness:

| Field | Type | Nullable | Notes |
|---|---|---:|---|
| `id` | Integer PK | No | Auto-increment |
| `name` | String(120) | No | Display name |
| `device_id` | String(255) | Yes | Bound device identifier; unique across students |
| `device_secret` | String(64) | Yes | HMAC secret issued once; used for challenge-response verification |
| `face_embedding` | JSON | Yes | Face embedding vector metadata |
| `periocular_embedding` | JSON | Yes | Reserved for anti-spoofing future scope |

Validation and lifecycle:
- Device binding occurs via registration endpoints.
- Biometric embeddings are optional and must not be exposed directly through APIs.
- The JSON serializer returns capability flags instead of raw vectors.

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
```

**Diagram sources**
- [models/student.py:19-54](file://backend/app/models/student.py#L19-L54)

**Section sources**
- [models/student.py:1-54](file://backend/app/models/student.py#L1-L54)

### Attendance Session and Check-In Models
Attendance is modeled as a two-layer structure:

- `AttendanceSession`: represents a live class session with a rotating nonce.
- `AttendanceCheckIn`: records one successful, on-chain-locked check-in by a student.

| Entity | Primary Key | Important Fields | Relationships | Constraints |
|---|---:|---|---|---|
| `AttendanceSession` | `id` | `class_id`, `start_time`, `current_nonce`, `nonce_expires_at`, `is_active`, `ended_at` | None | Nonce rotation and expiry control replay protection |
| `AttendanceCheckIn` | `id` | `session_id`, `student_id`, `checked_in_at`, `onchain_tx_hash`, `method`, `device_verified` | FK to `attendance_sessions.id` | Unique `(session_id, student_id)`; allowed `method` values |

Lifecycle highlights:
- Sessions start active and rotate their nonce periodically.
- A session can be explicitly ended; deactivation stops nonce rotation.
- Check-ins are unique per session and student, preventing duplicate scans.
- The method field is constrained to QR or numeric code flows.

```mermaid
classDiagram
class AttendanceSession {
+int id
+string class_id
+datetime start_time
+string current_nonce
+datetime nonce_expires_at
+boolean is_active
+datetime ended_at
+end() void
+rotate_nonce(ttl_seconds) void
+nonce_is_expired() bool
+to_dict() dict
}
class AttendanceCheckIn {
+int id
+int session_id
+int student_id
+datetime checked_in_at
+string onchain_tx_hash
+string method
+boolean device_verified
+to_dict() dict
}
AttendanceCheckIn --> AttendanceSession : "FK session_id"
```

**Diagram sources**
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)

**Section sources**
- [models/session.py:1-134](file://backend/app/models/session.py#L1-L134)

### Grade Records and Correction Locking
Grades represent the current value for a student-course pair:

| Field | Type | Nullable | Notes |
|---|---|---:|---|
| `id` | Integer PK | No | Auto-increment |
| `student_id` | Integer | No | References student identity by convention |
| `course_code` | String(64) | No | Course identifier |
| `grade_value` | String(16) | No | Opaque grade text |
| `locked_by_proposal_id` | Integer | Yes | Local proposal ID holding the row during correction |
| `updated_at` | DateTime | No | Last time grade value changed |

Constraints:
- Unique `(student_id, course_code)` ensures one current grade per student-course.
- `locked_by_proposal_id` prevents concurrent corrections while a proposal is pending.
- Updates to the lock do not count as grade changes; only actual value updates update `updated_at`.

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
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)

**Section sources**
- [models/grade.py:1-54](file://backend/app/models/grade.py#L1-L54)

### Proposal and Governance Workflow
Proposals mirror on-chain record-change requests:

| Field | Type | Nullable | Notes |
|---|---|---:|---|
| `id` | Integer PK | No | Auto-increment |
| `student_id` | Integer | No | Target student record |
| `field` | String(128) | No | Record field being changed |
| `old_value` | String(255) | No | Current value |
| `new_value` | String(255) | No | Proposed value |
| `ipfs_cid` | String(255) | No | CID of pinned justification evidence |
| `onchain_proposal_id` | Integer | No | Chain proposal ID |
| `status` | String(16) | No | Pending, Executed, or Rejected |
| `created_at` | DateTime | No | Creation timestamp |
| `proposer_id` | Integer | Yes | Faculty proposer for grade corrections |
| `justification` | Text | Yes | Human-readable justification |
| `rejection_reason` | Text | Yes | HOD rejection reason for off-chain rejections |

Business rules:
- Status names mirror the on-chain contract enum for direct comparison.
- Grade corrections use the same table but add proposer and justification fields.
- Local rejection state allows dashboards to reflect off-chain decisions even when the chain remains Pending.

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
+text justification
+text rejection_reason
+to_dict() dict
}
```

**Diagram sources**
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

**Section sources**
- [models/proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

### Timetable and Scheduling Models
Timetable master data defines the academic grid:

| Entity | Primary Key | Important Fields | Relationships | Constraints |
|---|---:|---|---|---|
| `Term` | `id` | `name`, `start_date`, `end_date`, `is_active` | Many `TermOffering` | At most one active term via partial unique index |
| `Section` | `id` | `programme`, `batch_year`, `letter`, `department` | Many `TermOffering`; many `StudentSection` | Unique `(programme, batch_year, letter)` |
| `TermOffering` | `id` | `term_id`, `section_id` | FK to `terms.id`; FK to `sections.id` | Unique `(term_id, section_id)` |
| `Course` | `id` | `code`, `title`, `department`, `is_lab` | Many `TimetableSlot` | Case-insensitive unique code |
| `Room` | `id` | `name`, `type`, `block`, `capacity`, `department` | Many `TimetableSlot` | Allowed types; positive capacity if set; case-insensitive unique name |
| `Period` | `id` | `ordinal`, `start_time`, `end_time`, `is_break` | Many `TimetableSlot` | Break has no ordinal; exactly one break; valid times |
| `TimetableSlot` | `id` | `offering_id`, `course_id`, `faculty_id`, `room_id`, `day_of_week`, `period_id`, `session_group_id` | FK to `term_offerings`, `courses`, `users`, `rooms`, `periods` | Weekly cell uniqueness; teacher and room indexes; teaching period guard |
| `CalendarClosure` | `id` | `date_from`, `date_to`, `scope`, `department`, `reason`, `created_by`, `created_at` | FK to `users.id` | Date ordering; scope-consistent department |
| `DirectoryEntry` | `id` | `roll_number`, `full_name`, `university_email`, `programme`, `batch_year`, `section_letter`, `department`, `claimed_by` | FK to `users.id` | Unique roll number; case-insensitive unique email; valid year and letter ranges |
| `StudentSection` | `user_id` | `section_id`, `since` | FK to `users.id`; FK to `sections.id` | Composite primary key; section membership history |

Important validations:
- PostgreSQL triggers enforce that timetable slots reference teaching periods only, not breaks.
- Department scoping supports HOD write boundaries.
- Directory entries preserve canonical identity snapshots independent of registered student accounts.

```mermaid
classDiagram
class Term {
+int id
+string name
+date start_date
+date end_date
+boolean is_active
+to_dict() dict
}
class Section {
+int id
+string programme
+int batch_year
+string letter
+string department
+to_dict() dict
}
class TermOffering {
+int id
+int term_id
+int section_id
+to_dict() dict
}
class Course {
+int id
+string code
+string title
+string department
+boolean is_lab
+to_dict() dict
}
class Room {
+int id
+string name
+string type
+string block
+int capacity
+string department
+to_dict() dict
}
class Period {
+int id
+int ordinal
+time start_time
+time end_time
+boolean is_break
+to_dict() dict
}
class TimetableSlot {
+int id
+int offering_id
+int course_id
+int faculty_id
+int room_id
+int day_of_week
+int period_id
+string session_group_id
+to_dict() dict
}
class CalendarClosure {
+int id
+date date_from
+date date_to
+string scope
+string department
+string reason
+int created_by
+datetime created_at
+to_dict() dict
}
class DirectoryEntry {
+int id
+string roll_number
+string full_name
+string university_email
+string programme
+int batch_year
+string section_letter
+string department
+int claimed_by
+to_dict() dict
}
class StudentSection {
+int user_id
+int section_id
+datetime since
+to_dict() dict
}
Term "1" --> "many" TermOffering
Section "1" --> "many" TermOffering
TermOffering "1" --> "many" TimetableSlot
Course "1" --> "many" TimetableSlot
Room "1" --> "many" TimetableSlot
Period "1" --> "many" TimetableSlot
Section "1" --> "many" StudentSection
User "1" --> "many" CalendarClosure
User "1" --> "many" DirectoryEntry
```

**Diagram sources**
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)

**Section sources**
- [models/timetable.py:1-382](file://backend/app/models/timetable.py#L1-L382)

### Workload Management Entities
Workload models connect scheduled teaching to live execution and final outcomes:

| Entity | Primary Key | Important Fields | Relationships | Constraints |
|---|---:|---|---|---|
| `ScheduledClass` | `id` | `professor_id`, `room`, `start_time`, `end_time`, `slot_id`, `term_id`, `session_group_id`, `day_of_week`, `course_code` | FK to `users.id`; FK to `timetable_slots.id`; FK to `terms.id` | Day-of-week range; unique slot-date combination |
| `WorkloadSession` | `id` | `class_id`, `attendance_session_id`, `conductor_id`, `started_at`, `is_active` | FK to `scheduled_classes.id`; FK to `attendance_sessions.id` | Only one active session per class at a time |
| `SessionLog` | `id` | `class_id`, `status`, `professor_id`, `conducted_by`, `timestamp`, `onchain_tx_hash` | FK to `scheduled_classes.id` | Status mirrors on-chain enum |
| `SubstituteToken` | `id` | `issued_by`, `redeemed_by`, `class_id`, `token`, `expires_at`, `redeemed_at` | FK to `scheduled_classes.id` | Unique JWT token; expiration enforcement |

Lifecycle:
- A professor starts a live session linked to an existing attendance session.
- Substitutes redeem short-lived tokens to conduct a specific class.
- Final outcomes are recorded as session logs tied to on-chain transactions.
- Workload credit goes to the scheduled professor, while conductor identity is tracked separately.

```mermaid
classDiagram
class ScheduledClass {
+int id
+int professor_id
+string room
+datetime start_time
+datetime end_time
+int slot_id
+int term_id
+string session_group_id
+int day_of_week
+string course_code
+to_dict() dict
}
class WorkloadSession {
+int id
+int class_id
+int attendance_session_id
+int conductor_id
+datetime started_at
+boolean is_active
+to_dict() dict
}
class SessionLog {
+int id
+int class_id
+string status
+int professor_id
+int conducted_by
+datetime timestamp
+string onchain_tx_hash
+to_dict() dict
}
class SubstituteToken {
+int id
+int issued_by
+int redeemed_by
+int class_id
+string token
+datetime expires_at
+datetime redeemed_at
+to_dict() dict
}
WorkloadSession --> ScheduledClass : "FK class_id"
SessionLog --> ScheduledClass : "FK class_id"
SubstituteToken --> ScheduledClass : "FK class_id"
```

**Diagram sources**
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)

**Section sources**
- [models/workload.py:1-219](file://backend/app/models/workload.py#L1-L219)

### Legacy System Mappings
Legacy mappings provide auditable, append-only links between old slotless occurrences and modern term offerings:

| Field | Type | Nullable | Notes |
|---|---|---:|---|
| `id` | Integer PK | No | Auto-increment |
| `occurrence_id` | Integer | No | Snapshot link to old occurrence |
| `offering_id` | Integer | No | Snapshot link to term offering |
| `occurrence_start_time` | DateTime | No | Snapshot of occurrence start |
| `occurrence_course_code` | String(64) | No | Snapshot of course code |
| `mapped_by` | String(128) | No | Operator who mapped it |
| `mapped_at` | DateTime | No | Mapping timestamp |
| `reason` | Text | No | Business justification |
| `superseded_at` | DateTime | Yes | Null means active; supersession preserves history |

Constraints and guards:
- Exactly one active mapping per occurrence.
- History rows are immutable and undeletable.
- PostgreSQL triggers validate occurrence existence, slotlessness, snapshot consistency, offering existence, and term alignment.
- Active mappings protect term offerings from deletion or scope changes until superseded.
- Deleting a scheduled occurrence automatically supersedes its active mapping before removal.

```mermaid
classDiagram
class LegacyOccurrenceMapping {
+int id
+int occurrence_id
+int offering_id
+datetime occurrence_start_time
+string occurrence_course_code
+string mapped_by
+datetime mapped_at
+string reason
+datetime superseded_at
+to_dict() dict
}
```

**Diagram sources**
- [models/legacy_mapping.py:48-106](file://backend/app/models/legacy_mapping.py#L48-L106)

**Section sources**
- [models/legacy_mapping.py:1-333](file://backend/app/models/legacy_mapping.py#L1-L333)

## Dependency Analysis
The models form layered dependencies:

- Identity models are foundational and referenced by academic and operational entities.
- Timetable master data drives scheduling, which in turn drives workload execution.
- Attendance and workload share the attendance session mechanism.
- Proposals and grades interact through correction locking.
- Legacy mappings depend on historical scheduled classes and modern term offerings but intentionally avoid hard foreign keys to preserve immutability.

```mermaid
graph LR
Auth["Auth & Profiles"] --> Timetable["Timetable"]
Auth --> Workload["Workload"]
Timetable --> Workload
Workload --> Attendance["Attendance"]
Attendance --> Students["Students"]
Grades["Grades"] --> Proposals["Proposals"]
Legacy["Legacy Mapping"] --> Timetable
Legacy --> Workload
```

**Diagram sources**
- [models/auth.py:43-193](file://backend/app/models/auth.py#L43-L193)
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [models/legacy_mapping.py:48-106](file://backend/app/models/legacy_mapping.py#L48-L106)

**Section sources**
- [models/__init__.py:7-23](file://backend/app/models/__init__.py#L7-L23)

## Performance Considerations
- Indexes are used heavily for lookup performance:
  - User role and email.
  - Attendance session class identifiers.
  - Attendance check-in session and student joins.
  - Timetable teacher-cell and room-cell queries.
  - Legacy mapping occurrence and offering lookups.
- Partial unique indexes enforce single-active-term and single-break-period semantics efficiently.
- PostgreSQL triggers add integrity checks at insert/update/delete time; they should be considered when designing bulk operations.
- JSON columns store embeddings and details; avoid exposing large vectors through API responses.
- On-chain transaction hash columns are string pointers; they enable fast local reads without repeated chain scans.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common data integrity issues and where to investigate:

- Duplicate attendance scan:
  - Check the unique constraint on `(session_id, student_id)` in attendance check-ins.
  - Verify session activity and nonce expiry logic.

- Grade correction conflicts:
  - Inspect `locked_by_proposal_id` to determine whether a correction is pending.
  - Confirm proposal status and whether the row was rejected off-chain.

- Timetable slot invalidity:
  - Ensure the period references a teaching period (ordinal 1–6), not the break.
  - Validate day-of-week ranges and weekly cell uniqueness.

- Legacy mapping failures:
  - Confirm the occurrence is slotless and exists.
  - Verify the offering exists and belongs to the correct term.
  - Check whether an active mapping blocks offering deletion or scope changes.

- Workload session anomalies:
  - Ensure only one active workload session exists per scheduled class.
  - Verify substitute token expiration and redemption state.

**Section sources**
- [models/session.py:84-134](file://backend/app/models/session.py#L84-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/timetable.py:215-270](file://backend/app/models/timetable.py#L215-L270)
- [models/legacy_mapping.py:118-333](file://backend/app/models/legacy_mapping.py#L118-L333)
- [models/workload.py:95-184](file://backend/app/models/workload.py#L95-L184)

## Conclusion
The data model is organized around clear responsibilities: identity, academic administration, scheduling, execution, auditability, and legacy compatibility. Strong constraints, indexes, and PostgreSQL triggers enforce business rules such as single active terms, teaching-period-only slots, immutable history, and prevention of duplicate attendance scans. On-chain anchors are mirrored locally for performance while preserving chain state as the source of truth. For future development, maintain the separation between immutable history and active state, continue using enums that mirror contract state, and keep sensitive data out of API responses.