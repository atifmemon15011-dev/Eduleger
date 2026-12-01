# Database Models & ORM

<cite>
**Referenced Files in This Document**
- [extensions.py](file://backend/app/extensions.py)
- [config.py](file://backend/app/config.py)
- [models/__init__.py](file://backend/app/models/__init__.py)
- [models/auth.py](file://backend/app/models/auth.py)
- [models/session.py](file://backend/app/models/session.py)
- [models/grade.py](file://backend/app/models/grade.py)
- [models/student.py](file://backend/app/models/student.py)
- [models/timetable.py](file://backend/app/models/timetable.py)
- [models/workload.py](file://backend/app/models/workload.py)
- [models/proposal.py](file://backend/app/models/proposal.py)
- [models/legacy_mapping.py](file://backend/app/models/legacy_mapping.py)
- [migrate_2_2.sql](file://backend/migrate_2_2.sql)
- [migrate_2_3.sql](file://backend/migrate_2_3.sql)
- [migrate_2_4.sql](file://backend/migrate_2_4.sql)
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
10. [Appendices](#appendices)

## Introduction
This document explains the SQLAlchemy ORM model architecture for the EduLedger backend. It covers entity relationships, inheritance and role-based extensions, data validation rules, migration strategy, schema evolution, integrity constraints, and relationship mappings between users, sessions, grades, and timetable entities. It also provides practical guidance for complex queries, loading strategies, performance tuning, seeding, backup procedures, connection pooling, and transaction management.

## Project Structure
The database layer is organized by feature:
- Authentication and identity live under `models/auth.py`.
- Attendance session and check-in logic live under `models/session.py`.
- Grade records live under `models/grade.py`.
- Timetable master data and scheduling live under `models/timetable.py`.
- Faculty workload ledger lives under `models/workload.py`.
- Proposal audit mirror lives under `models/proposal.py`.
- Legacy mapping guards live under `models/legacy_mapping.py`.
- Student device/biometric metadata lives under `models/student.py`.
- The models package registers all tables with SQLAlchemy via `models/__init__.py`.
- Shared Flask extensions expose the SQLAlchemy instance through `extensions.py`.
- Configuration for database URL and environment-driven settings lives in `config.py`.
- Migration scripts are stored as SQL files under `backend/migrate_*.sql`.

```mermaid
graph TB
subgraph "Configuration"
CFG["config.py"]
EXT["extensions.py"]
end
subgraph "Models Package"
M_INIT["models/__init__.py"]
AUTH["models/auth.py"]
SESSION["models/session.py"]
GRADE["models/grade.py"]
STUDENT["models/student.py"]
TIMETABLE["models/timetable.py"]
WORKLOAD["models/workload.py"]
PROPOSAL["models/proposal.py"]
LEGACY["models/legacy_mapping.py"]
end
subgraph "Migrations"
MIG22["migrate_2_2.sql"]
MIG23["migrate_2_3.sql"]
MIG24["migrate_2_4.sql"]
end
CFG --> EXT
EXT --> M_INIT
M_INIT --> AUTH
M_INIT --> SESSION
M_INIT --> GRADE
M_INIT --> STUDENT
M_INIT --> TIMETABLE
M_INIT --> WORKLOAD
M_INIT --> PROPOSAL
M_INIT --> LEGACY
MIG22 --> TIMETABLE
MIG23 --> TIMETABLE
MIG24 --> TIMETABLE
```

**Diagram sources**
- [extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [config.py:31-33](file://backend/app/config.py#L31-L33)
- [models/__init__.py:7-23](file://backend/app/models/__init__.py#L7-L23)
- [migrate_2_2.sql:1-85](file://backend/migrate_2_2.sql#L1-L85)
- [migrate_2_3.sql:1-33](file://backend/migrate_2_3.sql#L1-L33)
- [migrate_2_4.sql:1-49](file://backend/migrate_2_4.sql#L1-L49)

**Section sources**
- [extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [config.py:1-195](file://backend/app/config.py#L1-L195)
- [models/__init__.py:1-54](file://backend/app/models/__init__.py#L1-L54)

## Core Components
- User and profiles:
  - `User` stores credentials, role, email, department, active status, and optional IPFS profile CID.
  - `FacultyProfile` and `StudentProfile` extend `User` with role-specific attributes via one-to-one relationships.
  - `InstitutionWhitelist` supports pre-verification of institutional staff.
- Attendance:
  - `AttendanceSession` represents a live class with rotating nonce and expiration.
  - `AttendanceCheckIn` mirrors on-chain attendance locks locally with uniqueness per student per session.
- Grades:
  - `Grade` holds the current grade per student/course with a proposal lock mechanism.
- Timetable:
  - `Term`, `Section`, `TermOffering`, `Course`, `Room`, `Period`, `TimetableSlot`, `CalendarClosure`, `OccurrenceAudit`, `DirectoryEntry`, `StudentSection`.
- Workload:
  - `ScheduledClass`, `WorkloadSession`, `SessionLog`, `SubstituteToken`.
- Audit proposals:
  - `Proposal` mirrors on-chain record-change proposals and supports local rejection for grade corrections.
- Legacy mapping:
  - `LegacyOccurrenceMapping` maps slotless occurrences to term offerings with append-only history and PostgreSQL triggers.

**Section sources**
- [models/auth.py:43-193](file://backend/app/models/auth.py#L43-L193)
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [models/legacy_mapping.py:48-106](file://backend/app/models/legacy_mapping.py#L48-L106)

## Architecture Overview
The ORM layer integrates with Flask via a shared SQLAlchemy instance. Models define tables, constraints, and relationships. Some integrity rules are enforced at the database level using PostgreSQL triggers and DDL events registered from Python.

```mermaid
graph TB
APP["Flask App"]
DBI["SQLAlchemy Instance<br/>extensions.py"]
MODELS["Models Package<br/>models/__init__.py"]
PG["PostgreSQL / SQLite"]
APP --> DBI
DBI --> MODELS
MODELS --> PG
```

**Diagram sources**
- [extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [models/__init__.py:1-54](file://backend/app/models/__init__.py#L1-L54)

## Detailed Component Analysis

### Users, Roles, and Profiles
- `User` has a role enum and one-to-one relationships to `FacultyProfile` and `StudentProfile`.
- Role-specific profiles store institutional identifiers and optional IPFS profile CIDs.
- `InstitutionWhitelist` provides authoritative staff entries used during registration verification.

```mermaid
classDiagram
class User {
+int id
+UserRole role
+string email
+string password_hash
+string full_name
+string department
+datetime created_at
+bool is_active
+string profile_cid
}
class FacultyProfile {
+int id
+int user_id
+string employee_id
+string profile_cid
}
class StudentProfile {
+int id
+int user_id
+string roll_number
+string batch
+string programme
+string profile_cid
}
class InstitutionWhitelist {
+int id
+string employee_id
+string department
+string name
+string email
}
User "1" -- "1" FacultyProfile : one-to-one
User "1" -- "1" StudentProfile : one-to-one
```

**Diagram sources**
- [models/auth.py:43-193](file://backend/app/models/auth.py#L43-L193)

**Section sources**
- [models/auth.py:43-193](file://backend/app/models/auth.py#L43-L193)

### Attendance Sessions and Check-ins
- `AttendanceSession` manages a rotating nonce and session lifecycle (start, rotate, end).
- `AttendanceCheckIn` records successful student check-ins with uniqueness per session and student, plus method validation.

```mermaid
classDiagram
class AttendanceSession {
+int id
+string class_id
+datetime start_time
+string current_nonce
+datetime nonce_expires_at
+bool is_active
+datetime ended_at
+end()
+rotate_nonce(ttl_seconds)
+nonce_is_expired()
}
class AttendanceCheckIn {
+int id
+int session_id
+int student_id
+datetime checked_in_at
+string onchain_tx_hash
+string method
+bool device_verified
}
AttendanceSession "1" -- "0..*" AttendanceCheckIn : has many
```

**Diagram sources**
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)

**Section sources**
- [models/session.py:22-134](file://backend/app/models/session.py#L22-L134)

### Grades and Proposals
- `Grade` enforces uniqueness per student/course and supports a proposal lock column.
- `Proposal` mirrors on-chain proposals and supports local rejection for grade corrections.

```mermaid
classDiagram
class Grade {
+int id
+int student_id
+string course_code
+string grade_value
+int locked_by_proposal_id
+datetime updated_at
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
}
Grade --> Proposal : "locked_by_proposal_id"
```

**Diagram sources**
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

**Section sources**
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

### Timetable Entities and Relationships
- `Term` ensures exactly one active term via a partial unique index.
- `Section` defines permanent cohorts; `TermOffering` binds sections to terms.
- `Course` and `Room` are master catalogs with case-insensitive uniqueness.
- `Period` defines fixed teaching periods and break rows.
- `TimetableSlot` assigns courses, faculty, rooms, days, and periods to offerings.
- `StudentSection` links students to sections permanently.
- `CalendarClosure` and `OccurrenceAudit` manage holidays and changes.
- `DirectoryEntry` imports identity data.

```mermaid
erDiagram
TERMS {
int id PK
string name
date start_date
date end_date
boolean is_active
}
SECTIONS {
int id PK
string programme
int batch_year
string letter
string department
}
TERM_OFFERINGS {
int id PK
int term_id FK
int section_id FK
}
COURSES {
int id PK
string code
string title
string department
boolean is_lab
}
ROOMS {
int id PK
string name
string type
string block
int capacity
string department
}
PERIODS {
int id PK
int ordinal
time start_time
time end_time
boolean is_break
}
TIMETABLE_SLOTS {
int id PK
int offering_id FK
int course_id FK
int faculty_id FK
int room_id FK
int day_of_week
int period_id FK
string session_group_id
}
STUDENT_SECTIONS {
int user_id PK
int section_id FK
datetime since
}
USERS ||--o{ STUDENT_SECTIONS : "enrolled in"
TERMS ||--o{ TERM_OFFERINGS : "has"
SECTIONS ||--o{ TERM_OFFERINGS : "has"
TERM_OFFERINGS ||--o{ TIMETABLE_SLOTS : "contains"
COURSES ||--o{ TIMETABLE_SLOTS : "taught"
ROOMS ||--o{ TIMETABLE_SLOTS : "used in"
PERIODS ||--o{ TIMETABLE_SLOTS : "scheduled at"
```

**Diagram sources**
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)

**Section sources**
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)

### Workload Ledger and Session Lifecycle
- `ScheduledClass` represents a scheduled teaching occurrence linked to a timetable slot or legacy data.
- `WorkloadSession` ties a scheduled class to an `AttendanceSession` and tracks the conductor.
- `SessionLog` records the final outcome anchored on-chain.
- `SubstituteToken` authorizes substitutes for a specific class.

```mermaid
sequenceDiagram
participant Prof as "Professor"
participant API as "Faculty API"
participant WS as "WorkloadSession"
participant AS as "AttendanceSession"
participant SL as "SessionLog"
Prof->>API : Start class
API->>WS : Create WorkloadSession
API->>AS : Create AttendanceSession (rotating QR)
Note over AS : Nonce rotation handled by scheduler
Prof->>API : End class
API->>SL : Create SessionLog (anchored on-chain)
```

**Diagram sources**
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/session.py:33-82](file://backend/app/models/session.py#L33-L82)

**Section sources**
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/session.py:33-82](file://backend/app/models/session.py#L33-L82)

### Legacy Occurrence Mapping Guards
- `LegacyOccurrenceMapping` provides append-only history linking slotless occurrences to term offerings.
- PostgreSQL triggers enforce immutability, snapshot consistency, and prevent deletion or scope changes that would orphan active mappings.

```mermaid
flowchart TD
A["Insert/Update Mapping"] --> B{"Is superseded?"}
B --> |Yes| E["Reject update"]
B --> |No| C["Validate occurrence exists and is slotless"]
C --> D["Validate offering exists and term matches"]
D --> F["Allow insert/update"]
F --> G{"Delete/Schedule change"}
G --> H{"Active mapping references target?"}
H --> |Yes| I["Block operation until superseded"]
H --> |No| J["Allow operation"]
```

**Diagram sources**
- [models/legacy_mapping.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

**Section sources**
- [models/legacy_mapping.py:48-106](file://backend/app/models/legacy_mapping.py#L48-L106)
- [models/legacy_mapping.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

## Dependency Analysis
- Model registration:
  - `models/__init__.py` imports all model modules so SQLAlchemy discovers them.
- External dependencies:
  - `extensions.py` exposes `db = SQLAlchemy()` and `socketio`.
  - `config.py` provides `DB_URL` and other environment-driven settings.
- Cross-model relationships:
  - `User` connects to profiles and indirectly to timetables/workload through foreign keys.
  - `TimetableSlot` references `users.id` for faculty.
  - `WorkloadSession` references both `scheduled_classes` and `attendance_sessions`.
  - `Grade.locked_by_proposal_id` references `Proposal.id` without a hard FK to support reset workflows.

```mermaid
graph LR
AUTH["auth.py"] --> USER["User"]
USER --> FAC["FacultyProfile"]
USER --> STU_PROF["StudentProfile"]
TIMETABLE["timetable.py"] --> SLOT["TimetableSlot"]
SLOT --> USER
WORKLOAD["workload.py"] --> SC["ScheduledClass"]
SC --> SLOT
WORKLOAD --> WSS["WorkloadSession"]
SESSION["session.py"] --> AS["AttendanceSession"]
WSS --> AS
GRADE["grade.py"] --> GR["Grade"]
PROPOSAL["proposal.py"] --> PR["Proposal"]
GR --> PR
```

**Diagram sources**
- [models/__init__.py:7-23](file://backend/app/models/__init__.py#L7-L23)
- [models/auth.py:71-193](file://backend/app/models/auth.py#L71-L193)
- [models/timetable.py:215-240](file://backend/app/models/timetable.py#L215-L240)
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

**Section sources**
- [models/__init__.py:1-54](file://backend/app/models/__init__.py#L1-L54)
- [models/auth.py:71-193](file://backend/app/models/auth.py#L71-L193)
- [models/timetable.py:215-240](file://backend/app/models/timetable.py#L215-L240)
- [models/workload.py:40-219](file://backend/app/models/workload.py#L40-L219)
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

## Performance Considerations
- Indexing strategy:
  - Frequent filters use indexes on `email`, `department`, `student_id`, `course_code`, `offering_id`, `faculty_id`, `room_id`, `day_of_week`, `period_id`, `session_id`, `student_id` in check-ins, and composite indexes for teacher/room cells.
- Constraint enforcement:
  - Use database-level CHECK constraints and unique indexes to avoid application-layer validation overhead.
- Relationship loading:
  - Prefer eager loading for hot paths:
    - Load `TimetableSlot.offering`, `course`, `faculty`, `room`, `period` together when rendering schedules.
    - Load `WorkloadSession.attendance_session` and `ScheduledClass.slot` when displaying live classes.
    - Load `Grade.proposal` only when needed to avoid unnecessary joins.
- Query patterns:
  - For attendance rosters, filter by `AttendanceSession.is_active` and join `AttendanceCheckIn` once per session.
  - For timetable grids, query slots grouped by `day_of_week` and `period_id` with indexed columns.
- Avoid N+1:
  - Use joinedload or selectinload for collections like `TermOffering.slots`, `ScheduledClass.session_logs`, and `StudentSection.section`.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Integrity errors:
  - Duplicate check-ins: ensure uniqueness constraint on `(session_id, student_id)` is respected.
  - Invalid methods: only `qr` or `numeric_code` allowed for check-in method.
  - Term conflicts: only one active term allowed; activation must deactivate previous.
  - Slot period validation: slots must reference teaching periods (ordinal 1–6), not breaks.
  - Legacy mapping immutability: updates must set `superseded_at`; deletes are blocked.
- Common fixes:
  - Correct malformed timetable slots to reference valid periods.
  - Supersede active legacy mappings before deleting or changing offering scope.
  - Ensure `Grade.locked_by_proposal_id` is cleared after approved execution.

**Section sources**
- [models/session.py:117-123](file://backend/app/models/session.py#L117-L123)
- [models/timetable.py:31-42](file://backend/app/models/timetable.py#L31-L42)
- [models/timetable.py:250-270](file://backend/app/models/timetable.py#L250-L270)
- [models/legacy_mapping.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

## Conclusion
The ORM design separates concerns across authentication, attendance, grades, timetable, workload, and audit layers while enforcing strong integrity through constraints and triggers. Relationships are explicit and optimized for common queries. Migration scripts evolve the schema incrementally, and PostgreSQL triggers protect critical business rules. Proper indexing, eager loading, and constraint usage ensure reliable performance and data correctness.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Data Validation Rules Summary
- Users and roles:
  - Unique email, role enum, active flag default true.
- Attendance:
  - Nonce rotation and expiry; uniqueness per student per session; method validation.
- Grades:
  - Unique per student/course; proposal lock prevents concurrent edits.
- Timetable:
  - One active term; unique section cohort; case-insensitive course/room codes; period constraints; slot period guard.
- Legacy mapping:
  - Append-only history; snapshot validation; no delete; scope protection for active mappings.

**Section sources**
- [models/auth.py:71-193](file://backend/app/models/auth.py#L71-L193)
- [models/session.py:33-134](file://backend/app/models/session.py#L33-L134)
- [models/grade.py:16-54](file://backend/app/models/grade.py#L16-L54)
- [models/timetable.py:31-382](file://backend/app/models/timetable.py#L31-L382)
- [models/legacy_mapping.py:48-106](file://backend/app/models/legacy_mapping.py#L48-L106)
- [models/legacy_mapping.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

### Migration Strategy and Schema Evolution
- Versioned SQL migrations:
  - `migrate_2_2.sql`: creates timetable foundation tables (`terms`, `sections`, `term_offerings`, `courses`, `rooms`, `periods`) with constraints and indexes.
  - `migrate_2_3.sql`: adds directory entries, student sections, and extends student profiles.
  - `migrate_2_4.sql`: creates timetable slots and installs the teaching-period trigger.
- Trigger installation:
  - Some triggers are installed via DDL event listeners in models (e.g., timetable slot period guard, legacy mapping guards).
- Best practices:
  - Keep migrations idempotent with `IF NOT EXISTS`.
  - Pair model changes with corresponding migration scripts.
  - Validate that application-created databases match migration state.

**Section sources**
- [migrate_2_2.sql:1-85](file://backend/migrate_2_2.sql#L1-L85)
- [migrate_2_3.sql:1-33](file://backend/migrate_2_3.sql#L1-L33)
- [migrate_2_4.sql:1-49](file://backend/migrate_2_4.sql#L1-L49)
- [models/timetable.py:250-270](file://backend/app/models/timetable.py#L250-L270)
- [models/legacy_mapping.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

### Practical Query Examples and Loading Strategies
- Complex queries:
  - Roster for an active session: join `AttendanceSession` with `AttendanceCheckIn`, filter by `is_active`, and order by check-in time.
  - Weekly schedule for a faculty member: join `TimetableSlot` with `Course`, `Room`, `Period`, filter by `faculty_id` and `day_of_week`.
  - Grade correction status: join `Grade` with `Proposal`, filter by `locked_by_proposal_id` and `status`.
- Loading strategies:
  - Use joinedload for single-object relationships (e.g., `TimetableSlot.course`, `TimetableSlot.room`).
  - Use selectinload for collections (e.g., `TermOffering.slots`, `ScheduledClass.session_logs`).
  - Defer heavy JSON fields (e.g., embeddings) unless explicitly required.

[No sources needed since this section provides general guidance]

### Seeding Strategies
- Seed scripts:
  - Use dedicated seed scripts to populate demo data for attendance, grades, timetable, whitelist, and workload.
- Idempotency:
  - Ensure seeds do not duplicate existing records; use upserts or existence checks.
- Data isolation:
  - Separate seed data for development, testing, and production environments.

[No sources needed since this section provides general guidance]

### Backup Procedures
- Logical backups:
  - Use database-native tools (e.g., `pg_dump` for PostgreSQL, file copy for SQLite) to export schemas and data.
- Consistency:
  - Pause background jobs during consistent snapshots if necessary.
- Retention:
  - Maintain versioned backups aligned with migration versions.

[No sources needed since this section provides general guidance]

### Connection Pooling and Transaction Management
- Connection pooling:
  - Configure SQLAlchemy pool size, recycle, and timeout based on workload and database capacity.
  - For SQLite, adjust pool settings to avoid contention in multi-process deployments.
- Transactions:
  - Wrap multi-step operations (e.g., creating a session, starting workload, logging outcomes) in explicit transactions.
  - Use rollback on failures to maintain consistency between off-chain and on-chain anchors.

**Section sources**
- [config.py:31-33](file://backend/app/config.py#L31-L33)
- [extensions.py:14-18](file://backend/app/extensions.py#L14-L18)