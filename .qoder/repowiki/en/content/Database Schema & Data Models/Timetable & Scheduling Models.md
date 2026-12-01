# Timetable & Scheduling Models

<cite>
**Referenced Files in This Document**
- [timetable.py](file://backend/app/models/timetable.py)
- [workload.py](file://backend/app/models/workload.py)
- [timetable_service.py](file://backend/app/services/timetable.py)
- [occurrences_service.py](file://backend/app/services/occurrences.py)
- [timetable_api.py](file://backend/app/api/timetable.py)
- [models_init.py](file://backend/app/models/__init__.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Data Models](#core-data-models)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
This document explains the timetable and scheduling data model used by the system. It covers the master data for terms, sections, courses, rooms, periods, and weekly slots; the materialised occurrences that represent actual class dates; calendar closures; occurrence exceptions; and the lifecycle from a weekly pattern to a scheduled class with room and faculty allocation. It also documents validation rules, conflict resolution, and the handling of holidays and cancellations.

The model supports two complementary views:
- Weekly pattern: reusable cells defined per section, course, faculty member, room, day, and period.
- Dated occurrence: a concrete class instance on a specific date and time, optionally derived from the weekly pattern.

## Project Structure
The timetable domain is implemented across three layers:
- Models define tables, constraints, relationships, and JSON serialization helpers.
- Services implement validation, generation, closure handling, move/cancel logic, and shared scheduling gates.
- API endpoints expose upload, import, term activation, master data management, occurrence operations, and read-only week views.

```mermaid
graph TB
subgraph "Models"
M_Term["Term"]
M_Section["Section"]
M_Course["Course"]
M_Room["Room"]
M_Period["Period"]
M_Offering["TermOffering"]
M_Slot["TimetableSlot"]
M_Class["ScheduledClass"]
M_Closure["CalendarClosure"]
M_Audit["OccurrenceAudit"]
end
subgraph "Services"
S_Timetable["Timetable Service"]
S_Occurrences["Occurrences Service"]
end
subgraph "API"
A_Upload["Timetable Upload"]
A_Pattern["Pattern Import / Copy"]
A_Closures["Closures"]
A_Occurrences["Occurrence Move / Cancel"]
A_Views["Week Views"]
end
A_Upload --> S_Timetable
A_Pattern --> S_Timetable
A_Closures --> S_Occurrences
A_Occurrences --> S_Occurrences
A_Views --> S_Occurrences
M_Offering --> M_Term
M_Offering --> M_Section
M_Slot --> M_Offering
M_Slot --> M_Course
M_Slot --> M_Room
M_Slot --> M_Period
M_Class --> M_Slot
M_Class --> M_Term
M_Closure --> M_Audit
```

**Diagram sources**
- [timetable.py:31-239](file://backend/app/models/timetable.py#L31-L239)
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [timetable_service.py:232-289](file://backend/app/services/timetable.py#L232-L289)
- [occurrences_service.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [timetable_api.py:79-130](file://backend/app/api/timetable.py#L79-L130)

**Section sources**
- [timetable.py:1-239](file://backend/app/models/timetable.py#L1-L239)
- [workload.py:1-92](file://backend/app/models/workload.py#L1-L92)
- [timetable_service.py:1-289](file://backend/app/services/timetable.py#L1-L289)
- [occurrences_service.py:1-142](file://backend/app/services/occurrences.py#L1-L142)
- [timetable_api.py:1-130](file://backend/app/api/timetable.py#L1-L130)

## Core Data Models
The timetable system separates master data, weekly patterns, dated occurrences, and audit history.

### Master Data
- Term: represents a semester with start and end dates and exactly one active term at a time.
- Section: a permanent student cohort identified by programme, batch year, and letter.
- Course: departmental course metadata including code, title, department, and lab flag.
- Room: teaching space with type (LECTURE or LAB), optional block and capacity, and owning department.
- Period: fixed daily grid of six teaching periods plus one break row, using wall-clock times in the configured timezone.
- TermOffering: links a section to a term, representing the blank timetable page created when a term is activated.

Key constraints:
- Only one active term via a partial unique index on `is_active`.
- Section uniqueness on programme, batch year, and letter.
- Case-insensitive uniqueness for course code and room name.
- Room type restricted to LECTURE or LAB; capacity must be positive if present.
- Period ordinal uniqueness and single-break constraint; break rows have no ordinal.

**Section sources**
- [timetable.py:31-212](file://backend/app/models/timetable.py#L31-L212)

### Weekly Pattern
- TimetableSlot: a weekly cell linking an offering, course, faculty member, room, weekday, and period. Adjacent lab sessions may share a session group identifier.

Constraints and indexes:
- One slot per offering/day/period.
- Weekday values 0–4 (Monday–Friday).
- Indexes on faculty+day+period and room+day+period for efficient clash detection.
- PostgreSQL trigger enforces that slots reference teaching periods only, not the break row.

**Section sources**
- [timetable.py:215-270](file://backend/app/models/timetable.py#L215-L270)

### Occurrences and Lifecycle
- ScheduledClass: a dated occurrence with professor, room, course code, start/end time, optional link to a weekly slot, optional term, and optional session group.
- SessionLog: final outcome anchored to blockchain, recording status, conductor, timestamp, and transaction hash.
- WorkloadSession: live meeting state tied to an attendance session and conductor.

Relationships:
- ScheduledClass may reference a TimetableSlot and a Term.
- SessionLog references ScheduledClass.
- WorkloadSession references ScheduledClass and AttendanceSession.

**Section sources**
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [workload.py:95-183](file://backend/app/models/workload.py#L95-L183)

### Calendar Closures and Exceptions
- CalendarClosure: holiday declaration with date range, scope (UNIVERSITY or DEPARTMENT), optional department, reason, creator, and timestamp.
- OccurrenceAudit: immutable record of CLOSURE_CREATE, CLOSURE_DELETE, CANCEL, and MOVE actions, including snapshots and counts.

Constraints:
- Closure date range validity and scope/department consistency.
- Audit action restricted to allowed values.

**Section sources**
- [timetable.py:273-336](file://backend/app/models/timetable.py#L273-L336)

### Entity Relationship Diagram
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
TERM_OFFERING {
int id PK
int term_id FK
int section_id FK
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
int professor_id FK
string room
datetime start_time
datetime end_time
int slot_id FK
int term_id FK
string course_code
int day_of_week
string session_group_id
}
SESSION_LOG {
int id PK
int class_id FK
string status
int professor_id
int conducted_by
datetime timestamp
string onchain_tx_hash
}
WORKLOAD_SESSION {
int id PK
int class_id FK
int attendance_session_id FK
int conductor_id
datetime started_at
boolean is_active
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
TERM_OFFERING ||--o{ TIMETABLE_SLOT : "contains"
COURSE ||--o{ TIMETABLE_SLOT : "used by"
ROOM ||--o{ TIMETABLE_SLOT : "assigned to"
PERIOD ||--o{ TIMETABLE_SLOT : "defines"
TIMETABLE_SLOT ||--o{ SCHEDULED_CLASS : "materialises into"
TERM ||--o{ SCHEDULED_CLASS : "bounds"
SCHEDULED_CLASS ||--o{ SESSION_LOG : "final outcome"
SCHEDULED_CLASS ||--o{ WORKLOAD_SESSION : "live meeting"
CALENDAR_CLOSURE ||--o{ OCCURRENCE_AUDIT : "audited"
```

**Diagram sources**
- [timetable.py:31-336](file://backend/app/models/timetable.py#L31-L336)
- [workload.py:40-183](file://backend/app/models/workload.py#L40-L183)

## Architecture Overview
The scheduling architecture connects weekly patterns to dated occurrences and then to live sessions and outcomes.

```mermaid
sequenceDiagram
participant Admin as "Admin/HOD"
participant API as "Timetable API"
participant Service as "Timetable/Occurrences Service"
participant DB as "Database"
Admin->>API : Activate Term
API->>Service : activate_term(term)
Service->>DB : Deactivate other terms<br/>Create TermOffering per Section
DB-->>Service : Offerings created
Service-->>API : Created count + deactivated IDs
Admin->>API : Import Weekly Pattern
API->>Service : plan_import(data, term, department)
Service->>DB : Validate slots, conflicts, lab-room rules
DB-->>Service : Existing slots and violations
Service-->>API : Report (dry_run or apply_plan)
Service->>DB : generate_for_term(term_id, window_days)
DB-->>Service : Create ScheduledClass rows for future dates
Service-->>API : Counts created/skipped
Faculty->>API : Move/Cancel Occurrence
API->>Service : editable/move/cancel
Service->>DB : Check closures, clashes, sessions, history
DB-->>Service : Conflict or success
Service-->>API : Updated occurrence + warnings
```

**Diagram sources**
- [timetable_api.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)
- [occurrences_service.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences_service.py:266-361](file://backend/app/services/occurrences.py#L266-L361)

## Detailed Component Analysis

### Hierarchical Structure: Courses to Occurrences
The hierarchy flows from abstract master data to concrete class instances:
- Term bounds the academic period.
- Section identifies the student cohort.
- TermOffering binds a section to a term.
- TimetableSlot defines the weekly pattern for that offering.
- ScheduledClass materialises a specific date/time occurrence, optionally linked to a slot.
- SessionLog records the final outcome anchored on-chain.

```mermaid
flowchart TD
A["Term"] --> B["Section"]
B --> C["TermOffering"]
C --> D["TimetableSlot"]
D --> E["ScheduledClass"]
E --> F["WorkloadSession"]
E --> G["SessionLog"]
```

**Diagram sources**
- [timetable.py:31-239](file://backend/app/models/timetable.py#L31-L239)
- [workload.py:40-183](file://backend/app/models/workload.py#L40-L183)

**Section sources**
- [timetable.py:31-239](file://backend/app/models/timetable.py#L31-L239)
- [workload.py:40-183](file://backend/app/models/workload.py#L40-L183)

### Validation Rules and Constraints
- Term: end date must be on or after start date; only one active term.
- Section: unique combination of programme, batch year, and letter.
- Course: case-insensitive unique code; lab flag controls lab-room mismatch warnings.
- Room: type must be LECTURE or LAB; capacity must be positive if set; case-insensitive unique name.
- Period: single break row; break has no ordinal; teaching periods are ordinals 1–6; end time must be after start time.
- TimetableSlot: weekday 0–4; one slot per offering/day/period; must reference a teaching period (not break).
- ScheduledClass: weekday 0–6; unique slot/date pair; UTC-naive datetimes stored; optional slot and term references.
- CalendarClosure: date range valid; scope/department consistent; HOD limited to own department.
- OccurrenceAudit: action restricted to allowed values; preserves snapshots even when occurrences are deleted.

**Section sources**
- [timetable.py:31-270](file://backend/app/models/timetable.py#L31-L270)
- [workload.py:65-72](file://backend/app/models/workload.py#L65-L72)
- [timetable.py:273-336](file://backend/app/models/timetable.py#L273-L336)

### Calendar Closure Handling
Calendar closures affect future occurrences:
- Creation validates actor role, date range, scope, and department.
- Future unstarted occurrences within the closure window are removed unless they already have sessions or immutable history.
- Removal is audited with snapshots preserving provenance.
- Deleting a closure is audited but does not restore removed occurrences automatically; regeneration restores future dates only.

```mermaid
flowchart TD
Start(["Mark Closure"]) --> Validate["Validate actor, dates, scope, department"]
Validate --> Lock["Advisory lock + row locks"]
Lock --> QueryFuture["Query future ScheduledClass rows"]
QueryFuture --> FilterScope{"Matches scope/department?"}
FilterScope --> |No| Skip["Skip"]
FilterScope --> |Yes| HasSession{"Has session or immutable history?"}
HasSession --> |Yes| Keep["Keep occurrence"]
HasSession --> |No| Remove["Remove occurrence + clean tokens/mappings"]
Remove --> Audit["Audit removal with snapshot"]
Keep --> Audit
Audit --> End(["Closure created"])
```

**Diagram sources**
- [occurrences_service.py:167-223](file://backend/app/services/occurrences.py#L167-L223)

**Section sources**
- [occurrences_service.py:167-240](file://backend/app/services/occurrences.py#L167-L240)
- [timetable.py:273-300](file://backend/app/models/timetable.py#L273-L300)

### Conflict Resolution Mechanisms
Conflict checks occur during move operations and pattern application:
- Teacher clash: same faculty member assigned at destination time.
- Room clash: same room assigned at destination time.
- Section clash: another date of the same slot occupies the destination; within same offering this is a warning, across offerings it can be a hard error depending on context.
- Lab-room mismatch: course lab flag vs room type generates a warning.
- Calendar closure: destination inside a closure is rejected.
- Past destination: moving to a past date is rejected.
- Term boundary: destination outside the occurrence’s term is rejected.

```mermaid
flowchart TD
Start(["Move Occurrence"]) --> Editable["Validate editability and ownership"]
Editable --> Parse["Parse day_of_week, period_id, room_id, reason"]
Parse --> Compute["Compute destination date and times"]
Compute --> PastCheck{"Destination in past?"}
PastCheck --> |Yes| RejectPast["Reject: past destination"]
PastCheck --> |No| TermCheck{"Within term boundaries?"}
TermCheck --> |No| RejectTerm["Reject: outside term"]
TermCheck --> |Yes| ClosureCheck{"Inside closure?"}
ClosureCheck --> |Yes| RejectClosure["Reject: calendar closed"]
ClosureCheck --> |No| ClashScan["Scan conflicts: teacher, room, section"]
ClashScan --> Warnings{"Warnings or errors?"}
Warnings --> |Errors| RejectClash["Reject clash"]
Warnings --> |Warnings| Apply["Apply move + audit"]
Apply --> End(["Updated occurrence"])
```

**Diagram sources**
- [occurrences_service.py:277-361](file://backend/app/services/occurrences.py#L277-L361)

**Section sources**
- [occurrences_service.py:277-361](file://backend/app/services/occurrences.py#L277-L361)

### Scheduling Validation Rules
- Uploaded occurrences validate fields, resolve faculty user, compute local weekday/datetime, and reject ambiguous/nonexistent DST times.
- Start gate enforces:
  - Occurrence exists and is not cancelled.
  - Weekday matches dated local start.
  - Start within grace period before scheduled start.
  - Cannot start after end time.
- Lateness calculation compares actual start to scheduled start in the configured timezone.

```mermaid
flowchart TD
Start(["Start Gate"]) --> Lock["Lock occurrence row"]
Lock --> Cancelled{"Cancelled?"}
Cancelled --> |Yes| ErrorCancel["Return cancelled error"]
Cancelled --> |No| Timezone["Resolve timezone"]
Timezone --> WeekdayCheck{"Weekday matches?"}
WeekdayCheck --> |No| ErrorWeekday["Return invalid schedule error"]
WeekdayCheck --> |Yes| GraceCheck{"Within grace before start?"}
GraceCheck --> |No| ErrorEarly["Return too early error"]
GraceCheck --> |Yes| EndCheck{"After end time?"}
EndCheck --> |Yes| ErrorLate["Return too late error"]
EndCheck --> |No| Allow["Allow start"]
```

**Diagram sources**
- [timetable_service.py:145-178](file://backend/app/services/timetable.py#L145-L178)

**Section sources**
- [timetable_service.py:89-178](file://backend/app/services/timetable.py#L89-L178)

### Timetable Creation Workflow
HOD workflow for creating a timetable:
1. Activate a term: deactivates previous active term and creates blank TermOffering rows for all sections.
2. Import weekly pattern CSV: validates slots, detects conflicts, applies plan or returns dry-run report.
3. Optionally copy pattern from another term: serializes locks to avoid deadlocks.
4. Generate occurrences: materialises future ScheduledClass rows based on slots, skipping closed days and existing entries.

```mermaid
sequenceDiagram
participant HOD as "HOD"
participant API as "Timetable API"
participant Service as "Timetable Service"
participant DB as "Database"
HOD->>API : POST /admin/terms (active=true)
API->>Service : activate_term(term)
Service->>DB : Deactivate others + create offerings
DB-->>Service : Offerings created
Service-->>API : Created count + deactivated IDs
HOD->>API : POST /hod/timetable/import (CSV)
API->>Service : plan_import(data, term, department)
Service->>DB : Validate slots + conflicts
DB-->>Service : Existing slots + violations
Service-->>API : Report (apply or dry_run)
HOD->>API : Trigger generation
API->>Service : generate_for_term(term_id)
Service->>DB : Insert ScheduledClass rows
DB-->>Service : Counts created/skipped
Service-->>API : Generation result
```

**Diagram sources**
- [timetable_api.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable_api.py:536-560](file://backend/app/api/timetable.py#L536-L560)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)
- [occurrences_service.py:99-142](file://backend/app/services/occurrences.py#L99-L142)

**Section sources**
- [timetable_api.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable_api.py:536-560](file://backend/app/api/timetable.py#L536-L560)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)
- [occurrences_service.py:99-142](file://backend/app/services/occurrences.py#L99-L142)

### Room Allocation Process
Room allocation is enforced through:
- Master data: rooms have types (LECTURE/LAB) and capacities.
- Weekly pattern: slots assign rooms per offering/day/period.
- Occurrence move: checks room clashes and lab-room mismatches.
- Read views: room view lists slots assigned to a room within the active term.

Validation highlights:
- Room uniqueness is case-insensitive.
- Lab courses should use LAB rooms; mismatches produce warnings rather than hard failures in some contexts.
- Slots cannot reference the break period.

**Section sources**
- [timetable.py:143-172](file://backend/app/models/timetable.py#L143-L172)
- [timetable.py:215-270](file://backend/app/models/timetable.py#L215-L270)
- [occurrences_service.py:333-357](file://backend/app/services/occurrences.py#L333-L357)
- [timetable_api.py:724-759](file://backend/app/api/timetable.py#L724-L759)

### Occurrence Management
Operations include:
- Cancel: marks an occurrence as cancelled with an audit entry.
- Move: changes day, period, and room with comprehensive conflict checks.
- Derived fields: compute display state (SCHEDULED, CANCELLED, CONDUCTED, UNCONDUCTED), lateness, and holiday flags.
- Holiday entries: virtual cells for deleted/skipped rows and pattern-derived cells covered by closures.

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
+string course_code
+int day_of_week
+string session_group_id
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
class WorkloadSession {
+int id
+int class_id
+int attendance_session_id
+int conductor_id
+datetime started_at
+boolean is_active
+to_dict() dict
}
ScheduledClass "1" --> "0..*" SessionLog : "final outcome"
ScheduledClass "1" --> "0..*" WorkloadSession : "live meeting"
```

**Diagram sources**
- [workload.py:40-183](file://backend/app/models/workload.py#L40-L183)

**Section sources**
- [occurrences_service.py:266-388](file://backend/app/services/occurrences.py#L266-L388)
- [workload.py:40-183](file://backend/app/models/workload.py#L40-L183)

## Dependency Analysis
The models are registered centrally and imported by services and APIs.

```mermaid
graph LR
Init["models/__init__.py"] --> Timetable["models/timetable.py"]
Init --> Workload["models/workload.py"]
Timetable --> API["api/timetable.py"]
Workload --> API
Timetable --> ServiceTimetable["services/timetable.py"]
Timetable --> ServiceOccurrences["services/occurrences.py"]
Workload --> ServiceOccurrences
```

**Diagram sources**
- [models_init.py:1-24](file://backend/app/models/__init__.py#L1-L24)
- [timetable_api.py:27-35](file://backend/app/api/timetable.py#L27-L35)
- [occurrences_service.py:14-21](file://backend/app/services/occurrences.py#L14-L21)

**Section sources**
- [models_init.py:1-24](file://backend/app/models/__init__.py#L1-L24)
- [timetable_api.py:27-35](file://backend/app/api/timetable.py#L27-L35)
- [occurrences_service.py:14-21](file://backend/app/services/occurrences.py#L14-L21)

## Performance Considerations
- Idempotent seeding: period grid insertion is idempotent and handles concurrent seeds safely.
- Advisory locking: occurrence writers use an advisory transaction lock to serialize critical paths.
- Row-level locking: start gate and editable operations lock affected rows to prevent race conditions.
- Indexing: indexes on faculty+day+period and room+day+period support fast clash detection; indexes on slot/date ensure unique materialisation.
- Pagination and caps: class listing limits results; file uploads cap size and row count; XLSX expansion capped to prevent memory issues.
- Windowed generation: occurrence generation respects a configurable window (1–366 days) to bound workload.

Recommendations:
- Use bulk imports with dry runs to detect conflicts before applying.
- Monitor TIMETABLE_WINDOW_DAYS to balance freshness and database growth.
- Leverage read-only week views to reduce repeated heavy queries.
- Ensure timezone configuration is correct to avoid ambiguous/nonexistent time rejections.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid timezone: ensure TIMETABLE_TIMEZONE names an installed IANA timezone.
- Break period usage: slots must reference teaching periods; break rows are not allowed.
- File parsing errors: CSV/XLSX headers must match required columns; row counts must not exceed limits.
- Master data conflicts: duplicate codes/names or resources still in use return conflict errors.
- Occurrence conflicts: teacher/room clashes, section clashes, lab-room mismatches, and calendar closures produce explicit errors or warnings.
- Past operations: past occurrences cannot be edited; cancellation and move require future dates.
- Session interference: destructive operations fail if sessions exist or immutable history is present.

**Section sources**
- [timetable_service.py:46-51](file://backend/app/services/timetable.py#L46-L51)
- [timetable_api.py:47-77](file://backend/app/api/timetable.py#L47-L77)
- [timetable_api.py:257-262](file://backend/app/api/timetable.py#L257-L262)
- [occurrences_service.py:277-361](file://backend/app/services/occurrences.py#L277-L361)

## Conclusion
The timetable and scheduling system models a clear hierarchy from terms and sections to weekly slots and dated occurrences, with robust validation, conflict resolution, and auditability. Calendar closures protect against scheduling into holidays, while move and cancel operations preserve evidence through audits. The design balances flexibility (weekly patterns, dated uploads) with integrity (constraints, locks, indexes), supporting large-scale scheduling operations while maintaining data consistency and traceability.

[No sources needed since this section summarizes without analyzing specific files]