# Timetable & Scheduling API

<cite>
**Referenced Files in This Document**
- [timetable.py](file://backend/app/api/timetable.py)
- [timetable_models.py](file://backend/app/models/timetable.py)
- [workload_models.py](file://backend/app/models/workload.py)
- [timetable_service.py](file://backend/app/services/timetable.py)
- [occurrences_service.py](file://backend/app/services/occurrences.py)
- [pattern_service.py](file://backend/app/services/pattern.py)
- [scheduler.py](file://backend/app/scheduler.py)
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
This document describes the timetable and scheduling management APIs for the system. It covers:
- Course, section, room, period, and term master data management.
- Weekly pattern import, copy-from, and read views.
- Dated occurrence creation from spreadsheets.
- Calendar closure handling, occurrence cancellation, and occurrence move operations.
- Conflict detection, room allocation constraints, and integration with the academic calendar and background scheduling jobs.

The API is organized around Flask blueprints under `app/api`, with domain logic split into services (`services/timetable.py`, `services/occurrences.py`, `services/pattern.py`) and persistent models under `app/models`.

## Project Structure
The timetable subsystem spans three layers:
- API layer: HTTP endpoints, request validation, role checks, and response serialization.
- Service layer: business rules for validation, conflict detection, occurrence generation, and pattern planning.
- Model layer: database schema for terms, sections, offerings, courses, rooms, periods, slots, occurrences, closures, and audit records.

```mermaid
graph TB
Client["Client"] --> API["Timetable API<br/>Flask routes"]
API --> PatternSvc["Pattern Service<br/>weekly CSV/copy/views"]
API --> OccurrenceSvc["Occurrences Service<br/>closures/move/cancel/holidays"]
API --> TimetableSvc["Timetable Service<br/>row validation/start gate"]
API --> Scheduler["Background Scheduler<br/>nonce rotation/auto-flag/occurrence generation"]
PatternSvc --> Models["Timetable Models"]
OccurrenceSvc --> Models
TimetableSvc --> Models
Scheduler --> OccurrenceSvc
Scheduler --> Models
```

**Diagram sources**
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)
- [pattern_service.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [occurrences_service.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [timetable_service.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)

**Section sources**
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)

## Core Components
- Master data: Term, Section, TermOffering, Course, Room, Period.
- Weekly grid: TimetableSlot represents a weekly cell per offering.
- Occurrences: ScheduledClass represents dated teaching instances; derived state includes cancellation, conduct status, and lateness.
- Calendar control: CalendarClosure marks holidays or closures; OccurrenceAudit provides an immutable history of changes.
- Services:
  - Pattern service: validates and applies weekly patterns, detects clashes, groups lab pairs, and builds week views.
  - Occurrences service: generates future occurrences, handles closures, cancellations, moves, and holiday/cancellation queries.
  - Timetable service: validates dated uploads, computes local times, gates session starts, and computes first-session-start and lateness.
- Scheduler: rotates attendance nonces, auto-flags unconducted classes, and regenerates occurrences daily.

**Section sources**
- [timetable_models.py:31-382](file://backend/app/models/timetable.py#L31-L382)
- [workload_models.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [pattern_service.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [occurrences_service.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [timetable_service.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)

## Architecture Overview
The timetable system separates concerns between HTTP endpoints, business logic, and persistence. The key flows are:
- Master data CRUD for sections, courses, rooms, and periods.
- Term activation creates blank offerings per section.
- Weekly pattern import/copy validates and upserts TimetableSlot rows.
- Read views render a complete week for class, teacher, or room.
- Dated occurrence upload creates one ScheduledClass per row.
- Background scheduler materializes future occurrences and resolves outcomes.
- Closures, cancellations, and moves operate on occurrences with conflict checks and audit trails.

```mermaid
sequenceDiagram
participant Admin as "Admin/HOD"
participant API as "Timetable API"
participant Pattern as "Pattern Service"
participant Occur as "Occurrences Service"
participant DB as "Database"
Admin->>API : POST /admin/terms (activate)
API->>DB : Activate term and create offerings
Admin->>API : POST /hod/timetable/import (weekly CSV)
API->>Pattern : plan_import(data, term, department)
Pattern->>DB : Validate and snapshot slots
Pattern-->>API : report(violations/warnings)
Admin->>API : GET /timetable?view=class|teacher|room&id=...&term=...
API->>Pattern : week_view(slots)
Pattern-->>API : grid + legend + warnings
Admin->>API : POST /closures (holiday/closure)
API->>Occur : mark_closure(body, actor)
Occur->>DB : Create closure and remove affected occurrences
Occur-->>API : result + closure
```

**Diagram sources**
- [timetable.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable.py:536-562](file://backend/app/api/timetable.py#L536-L562)
- [timetable.py:724-759](file://backend/app/api/timetable.py#L724-L759)
- [timetable.py:614-633](file://backend/app/api/timetable.py#L614-L633)
- [pattern_service.py:165-236](file://backend/app/services/pattern.py#L165-L236)
- [pattern_service.py:340-399](file://backend/app/services/pattern.py#L340-L399)
- [occurrences_service.py:167-223](file://backend/app/services/occurrences.py#L167-L223)

## Detailed Component Analysis

### Master Data Management
Endpoints:
- GET /periods
- GET /sections, POST /sections
- GET /sections/<id>, PATCH/PUT/DELETE /sections/<id>
- GET /courses, POST /courses
- GET /courses/<id>, PATCH/PUT/DELETE /courses/<id>
- GET /rooms, POST /rooms
- GET /rooms/<id>, PATCH/PUT/DELETE /rooms/<id>
- GET /admin/terms, POST /admin/terms
- POST /admin/terms/<id>/activate
- GET /hod/offerings

Key behaviors:
- HOD-scoped writes are restricted to the authenticated user’s department unless the caller is ADMIN.
- Sections are permanent cohorts; deletion is blocked if any TermOffering references it.
- Courses have unique code (case-insensitive); Rooms have unique name (case-insensitive).
- Terms enforce at most one active term via a partial unique index.
- Offerings list can be filtered by term_id.

Constraints and validations:
- Text fields validated for length and emptiness.
- Batch year for sections must be integer within range.
- is_lab for courses must be boolean.
- Room type must be LECTURE or LAB; capacity must be positive when provided.
- Term dates must be ISO format and ordered; end_date >= start_date.

Example workflows:
- Create a section: POST /sections with programme, batch_year, letter, department.
- Create a course: POST /courses with code, title, department, is_lab.
- Create a room: POST /rooms with name, type, block, capacity, department.
- Activate a term: POST /admin/terms with name, start_date, end_date, is_active=true; this deactivates previous active term and creates blank offerings for all sections.

**Section sources**
- [timetable.py:184-323](file://backend/app/api/timetable.py#L184-L323)
- [timetable.py:326-415](file://backend/app/api/timetable.py#L326-L415)
- [timetable.py:418-431](file://backend/app/api/timetable.py#L418-L431)
- [timetable_models.py:31-173](file://backend/app/models/timetable.py#L31-L173)

### Weekly Pattern Import, Copy, and Views
Endpoints:
- POST /hod/timetable/import (weekly CSV)
- POST /hod/offerings/<offering_id>/copy-from/<source_term_id>
- GET /timetable/slots?offering_id=...
- GET /timetable?view=class|teacher|room&id=...&term=...
- GET /student/timetable
- GET /timetable/offerings

Key behaviors:
- Weekly pattern CSV columns: section, course_code, faculty_employee_id, room, day (MON-FRI), period (1-6).
- Duplicate cells warn and last row wins; whole-term clash detection prevents teacher/room conflicts across offerings.
- Lab pairs are grouped deterministically when two adjacent periods form a contiguous lab block.
- Read views return a full week grid with legend and warnings; student view is scoped to their own section’s active term.
- Offering picker filters by role: admin/hod see all, faculty see offerings they teach, students see their assigned section.

Conflict detection:
- Teacher clash: same faculty assigned to overlapping day+period across different offerings.
- Room clash: same room assigned to overlapping day+period across different offerings.
- Section clash: duplicate assignment within the same offering; also flagged during move operations.
- Lab-room mismatch warning when course.is_lab differs from room.type.

Example workflows:
- Import weekly pattern: Upload CSV to /hod/timetable/import with optional dry_run and term_id; review violations and warnings before applying.
- Copy pattern: POST /hod/offerings/<target>/copy-from/<source>; target offering must be blank.
- View class schedule: GET /timetable?view=class&id=<offering_id>&term=<id>.
- View teacher schedule: GET /timetable?view=teacher&id=<faculty_id>&term=<id>.
- View room schedule: GET /timetable?view=room&id=<room_id>&term=<id>.
- Student timetable: GET /student/timetable returns the active term’s class view for the logged-in student.

**Section sources**
- [timetable.py:499-589](file://backend/app/api/timetable.py#L499-L589)
- [timetable.py:661-815](file://backend/app/api/timetable.py#L661-L815)
- [pattern_service.py:165-272](file://backend/app/services/pattern.py#L165-L272)
- [pattern_service.py:275-399](file://backend/app/services/pattern.py#L275-L399)

### Dated Occurrence Creation
Endpoint:
- POST /hod/timetable/upload

Key behaviors:
- Accepts .csv or .xlsx files with required columns: course_code, faculty_employee_id, room, day_of_week (Monday-Sunday or 0-6), start_time, end_time.
- Each row becomes one dated ScheduledClass occurrence starting on the next matching weekday (including today).
- Faculty lookup uses FacultyProfile.employee_id; only active FACULTY users are accepted.
- Timezone-aware validation ensures wall-clock times exist and are unambiguous in TIMETABLE_TIMEZONE.
- File size limit: 10 MB; expanded XLSX size limit: 50 MB; max rows: 5000.

Validation flow:
- Parse headers and rows atomically before creating any rows.
- Validate field presence, lengths, time formats, and ordering.
- Resolve date and compute UTC start/end times.
- Commit all valid rows; rejected rows are reported with reasons.

Example workflow:
- Prepare a spreadsheet with required columns.
- POST multipart file to /hod/timetable/upload.
- Inspect rows_created and rows_rejected; use returned timezone and created classes for further operations.

**Section sources**
- [timetable.py:47-130](file://backend/app/api/timetable.py#L47-L130)
- [timetable_service.py:27-142](file://backend/app/services/timetable.py#L27-L142)

### Calendar Closure Handling
Endpoints:
- POST /closures
- DELETE /closures/<closure_id>

Key behaviors:
- Only active HOD or ADMIN can create/remove closures.
- HOD can only close their own department; ADMIN can close UNIVERSITY scope.
- Closures cover a date range; future occurrences without sessions or immutable history are removed; snapshots are preserved in audit details.
- Deleting a closure removes the closure record but does not recreate occurrences; regeneration restores future dates on next startup/daily job.

Holiday and cancellation visibility:
- GET /timetable/classes returns holidays and cancelled occurrences for a professor filter.
- Derived fields include holiday declarations after fact and closure IDs affecting each occurrence.

Example workflow:
- Declare a closure: POST /closures with date_from, date_to, scope, department (if DEPARTMENT), reason.
- Remove a closure: DELETE /closures/<id>.
- Query holidays: GET /timetable/classes?professor_id=<id>&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD.

**Section sources**
- [timetable.py:614-633](file://backend/app/api/timetable.py#L614-L633)
- [occurrences_service.py:167-239](file://backend/app/services/occurrences.py#L167-L239)
- [occurrences_service.py:391-448](file://backend/app/services/occurrences.py#L391-L448)

### Occurrence Cancellation and Move
Endpoints:
- POST /faculty/occurrences/<occurrence_id>/cancel
- POST /faculty/occurrences/<occurrence_id>/move

Key behaviors:
- Cancel: requires active FACULTY or HOD; reason must contain at least 3 non-whitespace characters; cancels only if no SessionLog exists.
- Move: requires active FACULTY or HOD; destination must be future, within the same term (if linked), not inside a closure, and free of teacher/room clashes; lab group splitting emits a warning.
- Both operations are audited with before/after snapshots.

Move conflict resolution:
- Checks for teacher clash and room clash against other occurrences and virtual pattern-derived cells.
- Same-offering section clash is a hard error; cross-offering section clash is a warning.
- If moving a lab pair, the session_group_id is cleared and a lab_group_split warning is emitted.

Example workflow:
- Cancel an occurrence: POST /faculty/occurrences/<id>/cancel with reason.
- Move an occurrence: POST /faculty/occurrences/<id>/move with day_of_week, period_id, room_id, reason; inspect warnings.

**Section sources**
- [timetable.py:636-658](file://backend/app/api/timetable.py#L636-L658)
- [occurrences_service.py:242-361](file://backend/app/services/occurrences.py#L242-L361)

### Schedule Creation and Occurrence Tracking
Schedule creation paths:
- Weekly pattern import/copy defines TimetableSlot cells.
- Dated upload creates ScheduledClass occurrences directly.
- Background scheduler generates future ScheduledClass rows from TimetableSlot cells for the active term.

Occurrence tracking:
- Derived state includes scheduled, cancelled, conducted, conducted_zero, conducted_late, unconducted.
- Lateness is computed relative to TIMETABLE_TIMEZONE using configured thresholds.
- First session start time is tracked across attendance and workload sessions.

Integration with academic calendar:
- Closures affect occurrence generation and move destinations.
- Holidays and cancellations are surfaced alongside real occurrences for UI rendering.

Example workflow:
- Activate a term and import weekly patterns.
- Let the scheduler generate occurrences or upload dated classes.
- Monitor derived state via GET /timetable/classes or student timetable endpoint.

**Section sources**
- [scheduler.py:254-313](file://backend/app/scheduler.py#L254-L313)
- [occurrences_service.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences_service.py:364-388](file://backend/app/services/occurrences.py#L364-L388)
- [timetable_service.py:145-229](file://backend/app/services/timetable.py#L145-L229)

## Dependency Analysis
The following diagram shows how components depend on each other:

```mermaid
graph LR
API["api/timetable.py"] --> Pattern["services/pattern.py"]
API --> Occur["services/occurrences.py"]
API --> TService["services/timetable.py"]
API --> Sched["scheduler.py"]
Pattern --> ModelsT["models/timetable.py"]
Occur --> ModelsT
Occur --> ModelsW["models/workload.py"]
TService --> ModelsW
Sched --> Occur
Sched --> ModelsW
```

**Diagram sources**
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)
- [pattern_service.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [occurrences_service.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [timetable_service.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [workload_models.py:40-92](file://backend/app/models/workload.py#L40-L92)

**Section sources**
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)
- [pattern_service.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [occurrences_service.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [timetable_service.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [workload_models.py:40-92](file://backend/app/models/workload.py#L40-L92)

## Performance Considerations
- File ingestion limits protect memory and CPU: 10 MB input, 50 MB expanded XLSX, 5000 rows.
- Atomic parsing before committing reduces partial writes.
- Advisory locks serialize occurrence writers to avoid race conditions.
- Unique constraints and indexes prevent duplicates and speed up lookups for teacher/room/day/period combinations.
- Background jobs run in-process with APScheduler; nonce rotation and auto-flag intervals are configurable.
- Week views and grouping avoid paging and return a complete week for efficient client rendering.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common errors and resolutions:
- Invalid file or missing columns: Ensure CSV/XLSX headers match required columns and values are well-formed.
- Unknown faculty or inactive user: Verify FacultyProfile.employee_id maps to an active FACULTY user.
- Break period usage: Slots must reference teaching periods 1-6; break rows are not allowed.
- Out-of-scope HOD actions: HOD writes are limited to their department; verify department scoping.
- Term not found or not active: Activate a term before importing patterns or reading views.
- Conflicts during pattern import: Review violations for teacher/room clashes and fix assignments.
- Closures blocking moves: Destination must not fall within a closure; adjust dates or remove closure.
- Occurrence already started or logged: Moves and cancellations require no active session and no immutable history.

Operational checks:
- Confirm TIMETABLE_TIMEZONE is installed and valid.
- Verify SESSION_START_GRACE_MINUTES and LATE_AFTER_MINUTES configuration values.
- Check scheduler enabled flag and intervals for nonce rotation and auto-flagging.

**Section sources**
- [timetable.py:47-130](file://backend/app/api/timetable.py#L47-L130)
- [timetable.py:499-589](file://backend/app/api/timetable.py#L499-L589)
- [timetable.py:614-658](file://backend/app/api/timetable.py#L614-L658)
- [pattern_service.py:103-140](file://backend/app/services/pattern.py#L103-L140)
- [occurrences_service.py:167-361](file://backend/app/services/occurrences.py#L167-L361)
- [timetable_service.py:46-86](file://backend/app/services/timetable.py#L46-L86)
- [scheduler.py:271-325](file://backend/app/scheduler.py#L271-L325)

## Conclusion
The timetable and scheduling API provides a robust framework for managing academic schedules. It supports master data administration, weekly pattern planning, dated occurrence creation, calendar closures, and comprehensive conflict detection. Integration with background jobs ensures reliable occurrence generation and outcome resolution. Role-based scoping and strict validation maintain data integrity while enabling flexible scheduling workflows for administrators, faculty, and students.

[No sources needed since this section summarizes without analyzing specific files]