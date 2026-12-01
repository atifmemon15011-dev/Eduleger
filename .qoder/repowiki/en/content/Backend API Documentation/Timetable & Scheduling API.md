# Timetable & Scheduling API

<cite>
**Referenced Files in This Document**   
- [timetable.py](file://backend/app/api/timetable.py)
- [timetable_models.py](file://backend/app/models/timetable.py)
- [timetable_service.py](file://backend/app/services/timetable.py)
- [occurrences_service.py](file://backend/app/services/occurrences.py)
- [pattern_service.py](file://backend/app/services/pattern.py)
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
This document provides comprehensive API documentation for the timetable and scheduling subsystem. It covers HTTP endpoints, URL patterns, request/response schemas, validation rules, business constraints, conflict resolution behavior, and data model relationships for courses, sections, rooms, periods, terms, offerings, slots, occurrences, and calendar closures.

The system supports:
- Master data management for courses, sections, rooms, periods, and terms.
- Weekly pattern definition through CSV import and copy-from operations.
- Occurrence generation from weekly patterns into dated scheduled classes.
- Calendar closure handling that removes or preserves occurrences based on session state.
- Faculty-level cancellation and rescheduling with strict conflict checks.
- Role-scoped read views for class, teacher, room, and student timetables.

## Project Structure
The timetable subsystem is implemented across four main layers:

| Layer | Responsibility | Key files |
|---|---|---|
| API layer | HTTP routes, authentication, request parsing, response serialization | `backend/app/api/timetable.py` |
| Data models | SQLAlchemy tables, constraints, JSON serialization helpers | `backend/app/models/timetable.py` |
| Business services | Validation, occurrence generation, closure/move/cancel logic, period grid, term activation | `backend/app/services/timetable.py`, `backend/app/services/occurrences.py` |
| Pattern engine | Weekly slot planning, clash detection, CSV import/copy, grouped slot grouping | `backend/app/services/pattern.py` |

```mermaid
graph TB
Client["Client"] --> API["Timetable API<br/>Flask routes"]
API --> Auth["Authentication & role check"]
API --> Models["Timetable models"]
API --> Services["Timetable & occurrence services"]
Services --> DB["Database"]
Services --> Pattern["Pattern engine"]
Models --> DB
```

**Diagram sources**
- [timetable.py:1-40](file://backend/app/api/timetable.py#L1-L40)
- [timetable_models.py:1-19](file://backend/app/models/timetable.py#L1-L19)
- [timetable_service.py:1-11](file://backend/app/services/timetable.py#L1-L11)
- [occurrences_service.py:1-6](file://backend/app/services/occurrences.py#L1-L6)
- [pattern_service.py:131-149](file://backend/app/services/pattern.py#L131-L149)

**Section sources**
- [timetable.py:1-40](file://backend/app/api/timetable.py#L1-L40)
- [timetable_models.py:1-19](file://backend/app/models/timetable.py#L1-L19)

## Core Components
This section summarizes the primary API groups and their responsibilities.

| Group | Endpoints | Purpose |
|---|---|---|
| Dated occurrence upload | `POST /api/v1/hod/timetable/upload` | Ingest a one-time dated class schedule from CSV/XLSX |
| Occurrence listing | `GET /api/v1/timetable/classes` | List scheduled occurrences with derived state |
| Periods | `GET /api/v1/periods` | Read fixed teaching periods and break |
| Terms | `GET/POST /api/v1/admin/terms`, `POST /api/v1/admin/terms/<id>/activate` | Create and activate academic terms |
| Sections | `GET/POST /api/v1/sections`, `GET/PATCH/PUT/DELETE /api/v1/sections/<id>` | Manage permanent student cohorts |
| Courses | `GET/POST /api/v1/courses`, `GET/PATCH/PUT/DELETE /api/v1/courses/<id>` | Manage departmental course definitions |
| Rooms | `GET/POST /api/v1/rooms`, `GET/PATCH/PUT/DELETE /api/v1/rooms/<id>` | Manage lecture/lab rooms |
| Offerings | `GET /api/v1/hod/offerings` | List section-term pairings |
| Weekly pattern import | `POST /api/v1/hod/timetable/import` | Import weekly timetable slots as CSV |
| Copy pattern | `POST /api/v1/hod/offerings/<offering_id>/copy-from/<source_term_id>` | Copy weekly slots from another term |
| Slots view | `GET /api/v1/timetable/slots?offering_id=...` | Read grouped weekly slots |
| Week views | `GET /api/v1/timetable?view=class|teacher|room&id=...&term=...` | Read a complete week grid |
| Student timetable | `GET /api/v1/student/timetable` | Resolve active-term week for the logged-in student |
| Offering picker | `GET /api/v1/timetable/offerings?term=...` | Read available offerings per role |
| Calendar closures | `POST /api/v1/closures`, `DELETE /api/v1/closures/<id>` | Declare and remove holiday closures |
| Occurrence editing | `POST /api/v1/faculty/occurrences/<id>/cancel`, `POST /api/v1/faculty/occurrences/<id>/move` | Cancel or move a future occurrence |

**Section sources**
- [timetable.py:79-130](file://backend/app/api/timetable.py#L79-L130)
- [timetable.py:133-181](file://backend/app/api/timetable.py#L133-L181)
- [timetable.py:326-380](file://backend/app/api/timetable.py#L326-L380)
- [timetable.py:382-415](file://backend/app/api/timetable.py#L382-L415)
- [timetable.py:418-431](file://backend/app/api/timetable.py#L418-L431)
- [timetable.py:536-589](file://backend/app/api/timetable.py#L536-L589)
- [timetable.py:614-658](file://backend/app/api/timetable.py#L614-L658)
- [timetable.py:661-815](file://backend/app/api/timetable.py#L661-L815)

## Architecture Overview
The timetable API follows a layered architecture:

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Timetable API"
participant Service as "Occurrence/Timetable Service"
participant Pattern as "Pattern Engine"
participant DB as "Database"
Client->>API : "POST /api/v1/hod/timetable/upload"
API->>API : "Validate file size, headers, rows"
API->>Service : "validate_row(row, timezone, now)"
Service->>DB : "Resolve faculty profile"
Service-->>API : "ScheduledClass or reasons"
API->>DB : "Insert valid rows"
API-->>Client : "rows_created, rows_rejected, classes"
Client->>API : "POST /api/v1/hod/timetable/import"
API->>Pattern : "plan_import(csv, term, department)"
Pattern->>DB : "Read masters, existing slots"
Pattern-->>API : "Report with violations/warnings"
API->>DB : "Apply plan (if not dry run)"
API-->>Client : "rows_created/updated/unchanged, warnings"
```

**Diagram sources**
- [timetable.py:79-130](file://backend/app/api/timetable.py#L79-L130)
- [timetable_service.py:89-142](file://backend/app/services/timetable.py#L89-L142)
- [pattern_service.py:131-149](file://backend/app/services/pattern.py#L131-L149)

## Detailed Component Analysis

### Dated Class Upload
`POST /api/v1/hod/timetable/upload`

- Authentication: HOD only.
- Input: multipart form field `file`.
- Supported formats: `.csv`, `.xlsx`.
- Maximum file size: 10 MB; expanded XLSX limit enforced during parsing.
- Required columns: `course_code`, `faculty_employee_id`, `room`, `day_of_week`, `start_time`, `end_time`.
- Behavior: Creates dated occurrences; it is not a weekly recurrence.

Request schema
- Content-Type: `multipart/form-data`
- Field: `file`

Validation rules
- File must be present and have a supported suffix.
- Headers must be nonempty, unique, and include all required columns.
- Row count is limited to 5000 data rows.
- Each row must match header length.
- `faculty_employee_id` must resolve to an active FACULTY user.
- `day_of_week` accepts Monday-Sunday or 0-6.
- `start_time` and `end_time` accept `HH:MM` or `HH:MM:SS`.
- `end_time` must be later than `start_time`.
- Local times are validated against the configured IANA timezone.

Response fields
- `rows_created`: number of successfully inserted occurrences.
- `rows_rejected`: list of rejected rows with row numbers and reasons.
- `classes`: serialized created occurrences.
- `timezone`: configured timetable timezone.

Example call
- Request: multipart form with `file` containing a valid timetable CSV.
- Response: 201 when at least one row is created, otherwise 200.

Error responses
- Missing or unsupported file: 400.
- File too large: 413.
- Invalid configuration: 500.
- Invalid file format: 400.
- Database error: 500.

**Section sources**
- [timetable.py:47-130](file://backend/app/api/timetable.py#L47-L130)
- [timetable_service.py:89-142](file://backend/app/services/timetable.py#L89-L142)

### Occurrence Listing
`GET /api/v1/timetable/classes`

- Authentication: HOD or ADMIN.
- Query parameters:
  - `professor_id`: optional positive integer user ID.
- Output: newest occurrences first, capped at 500 entries.

Response fields
- `classes`: array of occurrence summaries including professor name and derived fields.
- `count`: number of returned entries.
- `limit`: maximum listed count.
- `holidays`: virtual holiday cells within the rolling window.
- `cancelled`: cancelled occurrences whose rows may have been removed by closures.

Derived fields include state, lateness, date, slot reference, term reference, session group, and holiday-after-fact indicators.

**Section sources**
- [timetable.py:133-181](file://backend/app/api/timetable.py#L133-L181)
- [occurrences_service.py:364-388](file://backend/app/services/occurrences.py#L364-L388)

### Periods
`GET /api/v1/periods`

- Authentication: ADMIN, HOD, FACULTY, or STUDENT.
- Returns the fixed teaching grid plus the break row.

Response fields
- `periods`: ordered list of periods.
- `count`: number of periods.

Each period includes ordinal, label, start/end time strings, and whether it is a break.

**Section sources**
- [timetable.py:326-330](file://backend/app/api/timetable.py#L326-L330)
- [timetable_models.py:175-213](file://backend/app/models/timetable.py#L175-L213)
- [timetable_service.py:232-262](file://backend/app/services/timetable.py#L232-L262)

### Terms
Endpoints
- `GET /api/v1/admin/terms`
- `POST /api/v1/admin/terms`
- `POST /api/v1/admin/terms/<term_id>/activate`

Authentication: ADMIN.

Create term request schema
- `name`: string up to 64 characters.
- `start_date`: ISO date `YYYY-MM-DD`.
- `end_date`: ISO date `YYYY-MM-DD`.
- `is_active`: boolean.

Business rules
- `end_date` must be on or after `start_date`.
- Activating a term deactivates any other active term.
- Activation creates one blank `TermOffering` per section if missing.

Response fields
- `term`: serialized term.
- `offerings_created`: number of newly created offerings.
- `deactivated_term_ids`: IDs of previously active terms.

**Section sources**
- [timetable.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)
- [timetable_models.py:31-58](file://backend/app/models/timetable.py#L31-L58)

### Sections
Endpoints
- `GET/POST /api/v1/sections`
- `GET/PATCH/PUT/DELETE /api/v1/sections/<resource_id>`

Authentication: HOD or ADMIN.

HOD scope
- HOD writes are scoped to the authenticated user's department unless the user is ADMIN.
- Unknown fields are rejected.

Create/update request schema
- `programme`: string up to 64 characters.
- `batch_year`: integer year between 1 and 9999.
- `letter`: string up to 4 characters.
- `department`: string up to 128 characters.

Delete behavior
- A section cannot be deleted if it has term offerings.

Response fields
- Collection: `sections`, `count`.
- Detail: `section`.

**Section sources**
- [timetable.py:184-254](file://backend/app/api/timetable.py#L184-L254)
- [timetable.py:290-323](file://backend/app/api/timetable.py#L290-L323)
- [timetable.py:382-391](file://backend/app/api/timetable.py#L382-L391)
- [timetable_models.py:61-84](file://backend/app/models/timetable.py#L61-L84)

### Courses
Endpoints
- `GET/POST /api/v1/courses`
- `GET/PATCH/PUT/DELETE /api/v1/courses/<resource_id>`

Authentication: HOD or ADMIN.

Create/update request schema
- `code`: string up to 32 characters; unique case-insensitively.
- `title`: string up to 128 characters.
- `department`: string up to 128 characters.
- `is_lab`: boolean; defaults to false.

Response fields
- Collection: `courses`, `count`.
- Detail: `course`.

**Section sources**
- [timetable.py:184-254](file://backend/app/api/timetable.py#L184-L254)
- [timetable.py:290-323](file://backend/app/api/timetable.py#L290-L323)
- [timetable.py:394-403](file://backend/app/api/timetable.py#L394-L403)
- [timetable_models.py:117-140](file://backend/app/models/timetable.py#L117-L140)

### Rooms
Endpoints
- `GET/POST /api/v1/rooms`
- `GET/PATCH/PUT/DELETE /api/v1/rooms/<resource_id>`

Authentication: HOD or ADMIN.

Create/update request schema
- `name`: string up to 64 characters; unique case-insensitively.
- `type`: `LECTURE` or `LAB`.
- `block`: optional string up to 64 characters.
- `capacity`: optional positive integer.
- `department`: string up to 128 characters.

Response fields
- Collection: `rooms`, `count`.
- Detail: `room`.

**Section sources**
- [timetable.py:184-254](file://backend/app/api/timetable.py#L184-L254)
- [timetable.py:290-323](file://backend/app/api/timetable.py#L290-L323)
- [timetable.py:406-415](file://backend/app/api/timetable.py#L406-L415)
- [timetable_models.py:143-172](file://backend/app/models/timetable.py#L143-L172)

### Offerings
Endpoints
- `GET /api/v1/hod/offerings`
- `GET /api/v1/timetable/offerings?term=<id>`

Authentication
- `/hod/offerings`: HOD only.
- `/timetable/offerings`: ADMIN, HOD, FACULTY, or STUDENT.

Query parameters
- `term_id`: positive integer term identifier.

Behavior
- HOD offerings endpoint filters by the authenticated HOD's department.
- Public offering picker filters by role:
  - FACULTY: offerings where the faculty teaches.
  - STUDENT: offerings for the student's assigned section.
  - ADMIN/HOD: all offerings in the selected term.

Response fields
- HOD: `offerings`, `count`.
- Picker: `term`, `offerings`, `count`.

**Section sources**
- [timetable.py:418-431](file://backend/app/api/timetable.py#L418-L431)
- [timetable.py:794-815](file://backend/app/api/timetable.py#L794-L815)
- [timetable_models.py:87-114](file://backend/app/models/timetable.py#L87-L114)

### Weekly Pattern Import
`POST /api/v1/hod/timetable/import`

- Authentication: HOD.
- Input: CSV file.
- Query/form parameter: `dry_run=true|false`.
- Optional query/form parameter: `term_id`.

Purpose
- Define or update weekly timetable slots for the authenticated HOD's department.
- Validates teacher clashes, room clashes, break usage, master references, and lab-room consistency.
- Supports dry-run reporting without writing changes.

Response fields
- `rows_created`, `rows_updated`, `rows_unchanged`.
- `violations`: hard conflicts that prevent write.
- `warnings`: soft issues such as section clashes or lab-room mismatches.
- `dry_run`: boolean indicating whether changes were applied.
- `applied`: boolean indicating whether the plan was committed.

Conflict resolution
- Teacher clash: hard violation.
- Room clash: hard violation.
- Section clash: warning; last row wins uniqueness.
- Break period: hard validation failure.
- Lab-course mismatch: warning but still written.

**Section sources**
- [timetable.py:499-562](file://backend/app/api/timetable.py#L499-L562)
- [pattern_service.py:131-149](file://backend/app/services/pattern.py#L131-L149)

### Copy Pattern From Another Term
`POST /api/v1/hod/offerings/<offering_id>/copy-from/<source_term_id>`

- Authentication: HOD.
- Body: optional empty JSON object.
- Purpose: copy weekly slots from `source_term_id` into the target offering.

Constraints
- Both source and target terms are locked in stable order to avoid deadlocks.
- Source term must exist.
- Target offering must belong to the authenticated HOD's department.

Response fields
- Same structure as pattern import, with `slots_copied` replacing `rows_created` when copying.

**Section sources**
- [timetable.py:565-589](file://backend/app/api/timetable.py#L565-L589)

### Slots View
`GET /api/v1/timetable/slots?offering_id=<id>`

- Authentication: ADMIN, HOD, FACULTY, or STUDENT.
- Query parameter: `offering_id`.

Authorization
- HOD: must own the offering's department.
- STUDENT: must be a member of the offering's section.

Response
- Grouped slots suitable for UI rendering, including paired lab sessions.

**Section sources**
- [timetable.py:661-682](file://backend/app/api/timetable.py#L661-L682)
- [timetable_models.py:215-247](file://backend/app/models/timetable.py#L215-L247)

### Week Views
`GET /api/v1/timetable?view=class|teacher|room&id=<id>&term=<id>`

- Authentication: ADMIN, HOD, FACULTY, or STUDENT.
- Query parameters:
  - `view`: `class`, `teacher`, or `room`.
  - `id`: resource identifier depending on view.
  - `term`: optional active term id; defaults to the currently active term.

Authorization
- ADMIN/HOD: unrestricted.
- STUDENT: can read class view only for their own section's offering.
- FACULTY:
  - teacher view restricted to self.
  - class view allowed only if the faculty teaches the requested offering.

Response fields
- `view`, `term`, `target`, `days`, `slots`, `warnings`.

Warnings include teacher clashes, room clashes, section clashes, and lab-room mismatches.

**Section sources**
- [timetable.py:685-759](file://backend/app/api/timetable.py#L685-L759)
- [pattern_service.py:313-334](file://backend/app/services/pattern.py#L313-L334)

### Student Timetable
`GET /api/v1/student/timetable`

- Authentication: STUDENT.
- Purpose: return the active-term pattern for the logged-in student.

Behavior
- If no section is assigned, returns a note directing the student to contact the department.
- If no active term exists, returns a note about term activation.
- If no offering exists for the student's section in the active term, returns a note.
- Returns timezone information alongside the week view.

**Section sources**
- [timetable.py:762-791](file://backend/app/api/timetable.py#L762-L791)

### Calendar Closures
Endpoints
- `POST /api/v1/closures`
- `DELETE /api/v1/closures/<closure_id>`

Authentication: HOD or ADMIN.

Create closure request schema
- `date_from`: ISO date.
- `date_to`: ISO date.
- `scope`: `UNIVERSITY` or `DEPARTMENT`.
- `department`: required when scope is `DEPARTMENT`; optional for `UNIVERSITY`.
- `reason`: optional; minimum three non-whitespace characters when provided.

Business rules
- HOD can close only their own department.
- University closures apply globally.
- Future unstarted occurrences are removed; started or already logged occurrences are preserved.
- Cancellation takes precedence over holiday display.

Response fields
- `closure`: serialized closure.
- `removed`: number of removed occurrences.
- `kept_started`: number of kept occurrences with sessions.
- `kept_logged`: number of kept occurrences with immutable history.

Remove closure
- Deletes the closure record.
- Audit remains intact.
- Future occurrences regenerate on next generation cycle.

**Section sources**
- [timetable.py:614-633](file://backend/app/api/timetable.py#L614-L633)
- [occurrences_service.py:167-239](file://backend/app/services/occurrences.py#L167-L239)
- [timetable_models.py:273-300](file://backend/app/models/timetable.py#L273-L300)

### Occurrence Cancellation
`POST /api/v1/faculty/occurrences/<occurrence_id>/cancel`

- Authentication: FACULTY or HOD.
- Body: optional `reason`.

Rules
- Only future occurrences without an existing session can be edited.
- Past occurrences cannot be changed.
- Occurrences with immutable session logs cannot be edited.
- FACULTY can cancel only their own occurrence.
- HOD can cancel occurrences within their department.

Response
- Updated occurrence with derived fields.

**Section sources**
- [timetable.py:636-644](file://backend/app/api/timetable.py#L636-L644)
- [occurrences_service.py:242-274](file://backend/app/services/occurrences.py#L242-L274)

### Occurrence Move
`POST /api/v1/faculty/occurrences/<occurrence_id>/move`

- Authentication: FACULTY or HOD.
- Body fields:
  - `day_of_week`: integer 0-4.
  - `period_id`: integer.
  - `room_id`: integer.
  - `reason`: string with at least three non-whitespace characters.

Conflict resolution
- Teacher clash: hard error.
- Room clash: hard error.
- Section clash: hard error when another date of the same slot occupies the destination.
- Calendar closure: hard error.
- Destination outside term: hard error.
- Lab-room mismatch: warning.
- Splitting a paired lab session: warning and removal of session group.

Response
- Updated occurrence with derived fields.
- `warnings`: list of soft issues.

**Section sources**
- [timetable.py:647-658](file://backend/app/api/timetable.py#L647-L658)
- [occurrences_service.py:277-361](file://backend/app/services/occurrences.py#L277-L361)

## Dependency Analysis
The following diagram maps core data entities and their relationships.

```mermaid
erDiagram
TERM {
int id PK
string name
date start_date
date end_date
boolean is_active
}
SECTION {
int id PK
string programme
int batch_year
string letter
string department
}
TERM_OFFERING {
int id PK
int term_id FK
int section_id FK
}
COURSE {
int id PK
string code
string title
string department
boolean is_lab
}
ROOM {
int id PK
string name
string type
string block
int capacity
string department
}
PERIOD {
int id PK
int ordinal
time start_time
time end_time
boolean is_break
}
TIMETABLE_SLOT {
int id PK
int offering_id FK
int course_id FK
int faculty_id FK
int room_id FK
int day_of_week
int period_id FK
string session_group_id
}
SCHEDULED_CLASS {
int id PK
int slot_id
int term_id
int professor_id
string course_code
string room
int day_of_week
datetime start_time
datetime end_time
}
CALENDAR_CLOSURE {
int id PK
date date_from
date date_to
string scope
string department
text reason
int created_by
datetime created_at
}
OCCURRENCE_AUDIT {
int id PK
int actor_id FK
string action
int occurrence_id
int closure_id
int slot_id
date date_from
date date_to
int removed_count
text reason
json details
datetime created_at
}
TERM ||--o{ TERM_OFFERING : "has"
SECTION ||--o{ TERM_OFFERING : "has"
TERM_OFFERING ||--o{ TIMETABLE_SLOT : "has"
COURSE ||--o{ TIMETABLE_SLOT : "references"
ROOM ||--o{ TIMETABLE_SLOT : "references"
PERIOD ||--o{ TIMETABLE_SLOT : "references"
TIMETABLE_SLOT ||--o{ SCHEDULED_CLASS : "materialises"
TERM ||--o{ SCHEDULED_CLASS : "references"
USER ||--o{ CALENDAR_CLOSURE : "created_by"
CALENDAR_CLOSURE ||--o{ OCCURRENCE_AUDIT : "audited"
USER ||--o{ OCCURRENCE_AUDIT : "actor"
```

**Diagram sources**
- [timetable_models.py:31-382](file://backend/app/models/timetable.py#L31-L382)

Key dependency chains
- Term activation creates blank offerings for every section.
- Weekly patterns define `TimetableSlot` rows.
- Occurrence generation materializes `ScheduledClass` rows from slots.
- Calendar closures affect future `ScheduledClass` rows and generate audit records.
- Move/cancel operations validate against slots, rooms, periods, terms, and closures.

**Section sources**
- [timetable_models.py:31-382](file://backend/app/models/timetable.py#L31-L382)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)
- [occurrences_service.py:99-142](file://backend/app/services/occurrences.py#L99-L142)

## Performance Considerations
- Dated upload limits file size to 10 MB and row count to 5000.
- Occurrence listing caps results at 500 entries.
- Pattern import validates before committing; dry runs avoid database writes.
- Occurrence generation uses advisory locks and row-level locking to serialize concurrent writes.
- Timezone-aware validation prevents ambiguous or nonexistent local times.
- Indexes on teacher-cell and room-cell queries improve collision detection.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

Common errors and resolutions

| Symptom | Likely cause | Resolution |
|---|---|---|
| Missing file or unsupported file type | Upload endpoint expects a multipart file with `.csv` or `.xlsx` | Attach a valid file and ensure the filename suffix matches |
| Missing columns in timetable upload | Required columns not present in header | Add `course_code`, `faculty_employee_id`, `room`, `day_of_week`, `start_time`, `end_time` |
| Unknown faculty employee ID | Employee ID does not map to an active FACULTY user | Verify the faculty profile and user status |
| Day or time invalid | `day_of_week` or time values do not match accepted formats | Use Monday-Sunday or 0-6; use `HH:MM` or `HH:MM:SS` |
| Too early or too late to start session | Session start gate rejects requests outside grace window | Start within the configured grace minutes before the scheduled start and before the end time |
| Pattern import reports teacher or room clash | Duplicate assignment of teacher or room in the same day-period cell | Adjust the conflicting slot to a different teacher, room, day, or period |
| Section clash warning | Multiple sections share the same day-period cell | Accept the warning; last row wins uniqueness, or adjust sections |
| Lab-room mismatch warning | Course marked as lab but room type is lecture, or vice versa | Update course or room attributes to match |
| Calendar closure fails | HOD attempted university closure or wrong department | Use ADMIN for university closures; ensure HOD scope matches department |
| Cannot move occurrence | Past occurrence, already started, already logged, or conflict detected | Move only future occurrences without sessions; resolve teacher/room/clash issues |

**Section sources**
- [timetable.py:79-130](file://backend/app/api/timetable.py#L79-L130)
- [timetable.py:536-589](file://backend/app/api/timetable.py#L536-L589)
- [timetable.py:614-658](file://backend/app/api/timetable.py#L614-L658)
- [occurrences_service.py:167-361](file://backend/app/services/occurrences.py#L167-L361)
- [pattern_service.py:131-149](file://backend/app/services/pattern.py#L131-L149)

## Conclusion
The timetable and scheduling API provides a robust, role-scoped system for managing institutional schedules. It separates master data, weekly patterns, dated occurrences, and calendar closures while enforcing strong validation and conflict resolution. Clients should:
- Use master endpoints to define courses, sections, rooms, periods, and terms.
- Import weekly patterns with dry-run validation before committing.
- Generate occurrences for future dates and rely on derived state for UI presentation.
- Handle closures carefully, understanding that started or logged occurrences are preserved.
- Respect role-based authorization when reading or editing occurrences and patterns.

[No sources needed since this section summarizes without analyzing specific files]