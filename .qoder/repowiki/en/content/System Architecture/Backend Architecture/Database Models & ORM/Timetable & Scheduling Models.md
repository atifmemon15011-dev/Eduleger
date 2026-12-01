# Timetable & Scheduling Models

<cite>
**Referenced Files in This Document**   
- [timetable.py](file://backend/app/models/timetable.py)
- [timetable_service.py](file://backend/app/services/timetable.py)
- [occurrences.py](file://backend/app/services/occurrences.py)
- [pattern.py](file://backend/app/services/pattern.py)
- [api_timetable.py](file://backend/app/api/timetable.py)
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
This document explains the timetable and scheduling domain implemented by the backend. It covers the master data, weekly pattern model, dated occurrence lifecycle, calendar closures, audit records, directory membership, and student section assignment. It also documents how courses, sections, rooms, periods, and time slots relate to each other; how scheduling conflicts are detected and resolved; how room allocation is constrained; how terms are activated; and how occurrences are generated, cancelled, moved, and audited.

The system separates:
- Master data: Term, Section, Course, Room, Period.
- Weekly planning: TermOffering and TimetableSlot.
- Dated execution: ScheduledClass (materialised occurrences), CalendarClosure, OccurrenceAudit.
- Identity and membership: DirectoryEntry and StudentSection.

## Project Structure
The timetable domain spans models, services, and API endpoints:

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
M_Closure["CalendarClosure"]
M_Audit["OccurrenceAudit"]
M_Dir["DirectoryEntry"]
M_Student["StudentSection"]
end
subgraph "Services"
S_TT["Timetable Service<br/>periods, timezone, start gate"]
S_Pattern["Pattern Service<br/>weekly CSV import, copy, views"]
S_Occ["Occurrences Service<br/>generate, closure, cancel, move, audit"]
end
subgraph "API"
A_TT["Timetable API<br/>master CRUD, upload, patterns, views"]
end
A_TT --> S_Pattern
A_TT --> S_Occ
A_TT --> S_TT
M_Offering --> M_Term
M_Offering --> M_Section
M_Slot --> M_Offering
M_Slot --> M_Course
M_Slot --> M_Room
M_Slot --> M_Period
S_Occ --> M_Closure
S_Occ --> M_Audit
A_TT --> M_Dir
A_TT --> M_Student
```

**Diagram sources**
- [timetable.py:31-381](file://backend/app/models/timetable.py#L31-L381)
- [timetable_service.py:46-289](file://backend/app/services/timetable.py#L46-L289)
- [pattern.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [occurrences.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [api_timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)

**Section sources**
- [timetable.py:1-381](file://backend/app/models/timetable.py#L1-L381)
- [api_timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)

## Core Components
This section summarizes the nine requested models and their responsibilities.

| Model | Purpose | Key Relationships | Important Constraints / Notes |
|---|---|---|---|
| `Term` | Semester with a single active row | One-to-many `TermOffering` | Enforces `end_date >= start_date`; at most one active term via unique index on `is_active`. |
| `Section` | Permanent cohort such as programme/batch/letter | Many-to-one department; linked through `StudentSection` and `TermOffering` | Unique on `(programme, batch_year, letter)`. |
| `TermOffering` | Section’s timetable page for one term | Links `Term` and `Section`; parent of `TimetableSlot` | Unique per `(term_id, section_id)`. Created blank when a term is activated. |
| `Course` | Departmental course definition | Referenced by `TimetableSlot` | Code is unique case-insensitively; `is_lab` drives lab-room validation. |
| `Room` | Teaching location | Referenced by `TimetableSlot` | Type is `LECTURE` or `LAB`; name is unique case-insensitively; optional capacity and block. |
| `Period` | Fixed grid cell | Referenced by `TimetableSlot` | Six teaching periods plus one break; break has no ordinal; only teaching periods may be referenced by slots. |
| `TimetableSlot` | Weekly cell assigning course/faculty/room/time | References `TermOffering`, `Course`, `User` (faculty), `Room`, `Period` | Unique per `(offering_id, day_of_week, period_id)`; supports paired adjacent lab sessions via `session_group_id`. |
| `CalendarClosure` | Active holiday declaration | None to other entities; snapshots recorded in audits | Scope is `UNIVERSITY` or `DEPARTMENT`; deletion does not erase audit history. |
| `OccurrenceAudit` | Immutable record of closure/create/delete/cancel/move | Snapshot references to occurrence/closure/slot; never cascades | Action values include `CLOSURE_CREATE`, `CLOSURE_DELETE`, `CANCEL`, `MOVE`. |
| `DirectoryEntry` | Imported identity used for registration and section mapping | Optional link to a user via `claimed_by` | Unique on `roll_number` and lowercased email; validates batch year and section letter. |
| `StudentSection` | Permanent student-to-section membership | Links `User.id` to `Section.id` | Primary key is `user_id`; used to resolve a student’s own timetable. |

**Section sources**
- [timetable.py:31-381](file://backend/app/models/timetable.py#L31-L381)

## Architecture Overview
The timetable architecture follows a layered flow:

1. **Master data layer**: Terms, sections, courses, rooms, and periods define institutional constraints.
2. **Weekly pattern layer**: HODs import or copy weekly slots into a `TermOffering`. The pattern service validates clashes and pairs adjacent lab cells.
3. **Dated occurrence layer**: The occurrences service materialises future `ScheduledClass` rows from slots, respecting term dates, weekdays, and calendar closures.
4. **Exception layer**: Closures, cancellations, and moves are audited and can remove or alter future occurrences without touching immutable history.
5. **Read layer**: Class, teacher, room, and student views render the week grid, warnings, holidays, and cancellations.

```mermaid
sequenceDiagram
participant Admin as "Admin/HOD"
participant API as "Timetable API"
participant Pattern as "Pattern Service"
participant Occ as "Occurrences Service"
participant DB as "Database"
Admin->>API : Activate Term
API->>DB : Deactivate previous active term
API->>DB : Create blank TermOffering per Section
Admin->>API : Import Weekly Pattern CSV
API->>Pattern : plan_import(data, term, department)
Pattern->>DB : Snapshot existing slots
Pattern-->>API : Report violations/warnings
API->>DB : Apply plan (create/update slots)
Occ->>DB : generate_for_term(term_id)
Occ->>DB : Skip weekends, closed days, existing keys
Occ->>DB : Insert future ScheduledClass rows
Admin->>API : Mark Closure / Cancel / Move
API->>Occ : Validate scope, time, clashes
Occ->>DB : Audit + mutate future occurrences
```

**Diagram sources**
- [api_timetable.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [api_timetable.py:536-589](file://backend/app/api/timetable.py#L536-L589)
- [pattern.py:165-272](file://backend/app/services/pattern.py#L165-L272)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:167-238](file://backend/app/services/occurrences.py#L167-L238)

## Detailed Component Analysis

### Master Data: Term, Section, Course, Room, Period
- `Term` enforces date ordering and exactly one active term. Activation deactivates any other active term and creates blank offerings for every section.
- `Section` represents a permanent cohort and carries department information for HOD scoping.
- `Course` stores code/title/department/lab flag; code uniqueness is case-insensitive.
- `Room` stores type (`LECTURE`/`LAB`), optional block and capacity, and department ownership.
- `Period` defines the fixed daily grid: six teaching periods and one break. Slots must reference teaching periods only; PostgreSQL triggers reject break periods.

```mermaid
classDiagram
class Term {
+id
+name
+startDate
+endDate
+isActive
}
class Section {
+id
+programme
+batchYear
+letter
+department
}
class Course {
+id
+code
+title
+department
+isLab
}
class Room {
+id
+name
+type
+block
+capacity
+department
}
class Period {
+id
+ordinal
+startTime
+endTime
+isBreak
}
class TermOffering {
+id
+termId
+sectionId
}
class TimetableSlot {
+id
+offeringId
+courseId
+facultyId
+roomId
+dayOfWeek
+periodId
+sessionGroupId
}
TermOffering --> Term : "belongs to"
TermOffering --> Section : "belongs to"
TimetableSlot --> TermOffering : "assigned to"
TimetableSlot --> Course : "teaches"
TimetableSlot --> Room : "uses"
TimetableSlot --> Period : "occurs in"
```

**Diagram sources**
- [timetable.py:31-247](file://backend/app/models/timetable.py#L31-L247)

**Section sources**
- [timetable.py:31-247](file://backend/app/models/timetable.py#L31-L247)
- [timetable_service.py:232-289](file://backend/app/services/timetable.py#L232-L289)
- [api_timetable.py:326-415](file://backend/app/api/timetable.py#L326-L415)

### Weekly Pattern: TermOffering and TimetableSlot
A `TermOffering` is a section’s timetable page for one term. `TimetableSlot` assigns a course, faculty member, room, weekday, and period to that offering.

Key rules:
- Each slot is unique per `(offering_id, day_of_week, period_id)`.
- Teacher clashes and room clashes are hard violations during import.
- Lab courses should use LAB rooms; mismatches produce warnings rather than immediate rejection.
- Adjacent lab periods can share a deterministic `session_group_id` so the UI renders them as one spanned block.

```mermaid
flowchart TD
Start(["Import Weekly Pattern"]) --> Parse["Parse CSV columns:<br/>section, course_code, faculty_employee_id,<br/>room, day, period"]
Parse --> Resolve["Resolve Section/Offering,<br/>Course, Room, Faculty, Period"]
Resolve --> BuildState["Build final state map:<br/>(offering, day, period) -> slot"]
BuildState --> PairLabs["Pair adjacent lab periods<br/>with same course/faculty/room"]
PairLabs --> Validate["Validate:<br/>teacher clash, room clash,<br/>lab-room mismatch"]
Validate --> Report{"Violations?"}
Report --> |Yes| Reject["Return violation report<br/>and proposed changes"]
Report --> |No| Apply["Create/Update TimetableSlot rows"]
Apply --> Done(["Pattern applied"])
```

**Diagram sources**
- [pattern.py:165-272](file://backend/app/services/pattern.py#L165-L272)
- [pattern.py:78-140](file://backend/app/services/pattern.py#L78-L140)

**Section sources**
- [pattern.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [api_timetable.py:536-589](file://backend/app/api/timetable.py#L536-L589)

### Time Slot Validation and Grid Rendering
The pattern service builds a five-day-by-six-period grid view. It merges paired lab sessions and reports stored-pattern warnings, including teacher clashes, room clashes, section clashes, and lab-room mismatches.

```mermaid
flowchart TD
LoadSlots["Load TimetableSlot rows for term"] --> Bucket["Bucket by teacher, room, section"]
Bucket --> DetectClashes["Detect clashes across offerings"]
DetectClashes --> CheckLab["Check course.is_lab vs room.type"]
CheckLab --> RenderGrid["Render 5x6 grid with legend"]
RenderGrid --> MergePairs["Merge adjacent lab pairs into span-2 blocks"]
MergePairs --> Warnings["Return warnings with slot IDs"]
```

**Diagram sources**
- [pattern.py:304-399](file://backend/app/services/pattern.py#L304-L399)

**Section sources**
- [pattern.py:304-399](file://backend/app/services/pattern.py#L304-L399)
- [api_timetable.py:724-759](file://backend/app/api/timetable.py#L724-L759)

### Occurrence Generation, Closures, and Audit
Future occurrences are materialised from weekly slots. Calendar closures can delete future unstarted occurrences and mark virtual holidays. Cancellations and moves are audited.

```mermaid
sequenceDiagram
participant Scheduler as "Caller"
participant Occ as "Occurrences Service"
participant DB as "Database"
Scheduler->>Occ : generate_for_term(term_id, window_days)
Occ->>DB : Lock writes and load term
Occ->>DB : Load slots for term
loop For each future day
Occ->>DB : Check weekday, term range, closures
Occ->>DB : Skip if already exists or closed
Occ->>DB : Insert ScheduledClass with period times
end
Occ-->>Scheduler : Counts created/skipped
Admin->>Occ : mark_closure(date_from, date_to, scope, department, reason)
Occ->>DB : Create CalendarClosure
Occ->>DB : Delete future unstarted occurrences within closure
Occ->>DB : Record CLOSURE_CREATE audit
Faculty->>Occ : cancel(occurrence_id, reason)
Occ->>DB : Record CANCEL audit
```

**Diagram sources**
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:167-238](file://backend/app/services/occurrences.py#L167-L238)

**Section sources**
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:167-238](file://backend/app/services/occurrences.py#L167-L238)
- [api_timetable.py:614-633](file://backend/app/api/timetable.py#L614-L633)

### Conflict Detection and Resolution
Conflict handling differs between weekly pattern import and dated occurrence moves:

- **Weekly pattern import**:
  - Hard violations: unknown period, invalid day, unknown course/room/faculty, teacher clash, room clash, break period.
  - Warnings: duplicate CSV cell (last row wins), existing section cell replaced, lab-room mismatch.
  - Violations cause rejection; warnings can still allow application unless dry-run semantics differ.

- **Dated occurrence move**:
  - Hard errors: past destination, calendar closure, teacher clash, room clash, another date of the same slot occupying the destination, session already started, logged occurrence.
  - Warnings: section clash across offerings, lab-room mismatch, splitting an adjacent lab pair.

```mermaid
flowchart TD
Input["Move Request:<br/>day_of_week, period_id, room_id, reason"] --> ValidateInputs["Validate types and ranges"]
ValidateInputs --> Lookup["Lookup Period, Room, Faculty, Course"]
Lookup --> TimeBounds["Compute destination start/end"]
TimeBounds --> ScanConflicts["Scan other occurrences and virtual slots"]
ScanConflicts --> ClashType{"Conflict Type?"}
ClashType --> |Teacher/Room| HardError["Raise hard error"]
ClashType --> |Same Offering| SectionWarning["Add section warning"]
ClashType --> |Lab Mismatch| LabWarning["Add lab-room warning"]
ClashType --> |Split Lab Pair| SplitWarning["Warn about split group"]
HardError --> Fail["Reject move"]
LabWarning --> Apply["Apply move + audit"]
SectionWarning --> Apply
SplitWarning --> Apply
```

**Diagram sources**
- [occurrences.py:277-361](file://backend/app/services/occurrences.py#L277-L361)
- [pattern.py:103-140](file://backend/app/services/pattern.py#L103-L140)

**Section sources**
- [occurrences.py:277-361](file://backend/app/services/occurrences.py#L277-L361)
- [pattern.py:103-140](file://backend/app/services/pattern.py#L103-L140)

### Room Allocation Strategy
Room allocation is constrained by:
- Room uniqueness and type (`LECTURE`/`LAB`).
- Lab-course pairing: `Course.is_lab` should match `Room.type == "LAB"`.
- Per-slot uniqueness: a room cannot be assigned twice in the same day/period for the same offering.
- Cross-offering clash detection: teacher and room clashes are rejected during import; cross-offering section clashes are warnings.
- Move-time clash checks: destination teacher and room must be free; moving across offerings allows section clash warnings but still rejects teacher/room clashes.

```mermaid
flowchart TD
Assign["Assign Room to Slot"] --> TypeCheck{"Room type matches course lab flag?"}
TypeCheck --> |No| WarnLab["Warn lab-room mismatch"]
TypeCheck --> |Yes| Uniqueness["Check uniqueness:<br/>same day+period+offering"]
Uniqueness --> |Conflict| Reject["Reject or warn based on context"]
Uniqueness --> |OK| Accept["Accept assignment"]
```

**Diagram sources**
- [pattern.py:122-140](file://backend/app/services/pattern.py#L122-L140)
- [occurrences.py:333-357](file://backend/app/services/occurrences.py#L333-L357)

**Section sources**
- [pattern.py:122-140](file://backend/app/services/pattern.py#L122-L140)
- [occurrences.py:333-357](file://backend/app/services/occurrences.py#L333-L357)

### Term Management Workflow
Term activation ensures:
- Only one term is active at a time.
- Every section receives a blank `TermOffering` for the active term.
- Activation is idempotent: repeated calls do not create duplicates or deactivate again.

```mermaid
flowchart TD
Start(["POST /admin/terms or activate endpoint"]) --> CreateTerm["Create Term with is_active=false"]
CreateTerm --> Activate{"is_active=true?"}
Activate --> |No| ReturnCreated["Return created term"]
Activate --> |Yes| DeactivateOthers["Deactivate any other active term"]
DeactivateOthers --> EnsureOfferings["Create blank TermOffering for missing sections"]
EnsureOfferings --> Commit["Commit transaction"]
Commit --> ReturnResult["Return offerings_created and deactivated_term_ids"]
```

**Diagram sources**
- [api_timetable.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)

**Section sources**
- [api_timetable.py:333-379](file://backend/app/api/timetable.py#L333-L379)
- [timetable_service.py:265-289](file://backend/app/services/timetable.py#L265-L289)

### Occurrence Tracking and Audit Capabilities
The occurrence tracking system provides:
- Future-only generation from weekly slots.
- Holiday declarations via `CalendarClosure`.
- Cancellation and move operations with detailed `OccurrenceAudit` entries.
- Derived display fields indicating scheduled/conducted/unconducted/cancelled/holiday states.
- Separate lists of virtual holiday entries and deleted cancellations for read APIs.

```mermaid
classDiagram
class OccurrenceAudit {
+id
+actorId
+action
+occurrenceId
+closureId
+slotId
+dateFrom
+dateTo
+removedCount
+reason
+details
+createdAt
}
class CalendarClosure {
+id
+dateFrom
+dateTo
+scope
+department
+reason
+createdBy
+createdAt
}
class ScheduledClass {
+id
+slotId
+termId
+professorId
+courseCode
+room
+dayOfWeek
+startTime
+endTime
}
OccurrenceAudit --> CalendarClosure : "references snapshot"
OccurrenceAudit --> ScheduledClass : "references snapshot"
```

**Diagram sources**
- [timetable.py:273-336](file://backend/app/models/timetable.py#L273-L336)
- [occurrences.py:160-238](file://backend/app/services/occurrences.py#L160-L238)

**Section sources**
- [timetable.py:273-336](file://backend/app/models/timetable.py#L273-L336)
- [occurrences.py:160-238](file://backend/app/services/occurrences.py#L160-L238)
- [occurrences.py:364-468](file://backend/app/services/occurrences.py#L364-L468)

### Directory Entry and Student Section Membership
- `DirectoryEntry` stores imported student identities and supports bulk import with validation and dry-run reporting.
- `StudentSection` permanently links a student user to a section. It is used to resolve a student’s own timetable and to restrict student access to their section’s offering.

```mermaid
flowchart TD
Import["ADMIN imports Directory CSV"] --> Plan["Plan rows: validate roll number, email, department, section letter"]
Plan --> DryRun{"dry_run?"}
DryRun --> |Yes| Report["Return report without writing"]
DryRun --> |No| Apply["Upsert DirectoryEntry and create missing Sections"]
Apply --> Register["Registration claims DirectoryEntry and creates StudentSection"]
Register --> StudentView["Student timetable resolves own section's active-term offering"]
```

**Diagram sources**
- [api_timetable.py:434-496](file://backend/app/api/timetable.py#L434-L496)
- [api_timetable.py:762-791](file://backend/app/api/timetable.py#L762-L791)

**Section sources**
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)
- [api_timetable.py:434-496](file://backend/app/api/timetable.py#L434-L496)
- [api_timetable.py:762-791](file://backend/app/api/timetable.py#L762-L791)

## Dependency Analysis
The following diagram shows runtime dependencies among modules:

```mermaid
graph LR
API["api/timetable.py"] --> Pattern["services/pattern.py"]
API --> Occurrences["services/occurrences.py"]
API --> TTService["services/timetable.py"]
Pattern --> Models["models/timetable.py"]
Occurrences --> Models
TTService --> Models
API --> Models
```

**Diagram sources**
- [api_timetable.py:26-35](file://backend/app/api/timetable.py#L26-L35)
- [pattern.py:18-19](file://backend/app/services/pattern.py#L18-L19)
- [occurrences.py:14-21](file://backend/app/services/occurrences.py#L14-L21)
- [timetable_service.py:20-25](file://backend/app/services/timetable.py#L20-L25)
- [timetable.py:21-24](file://backend/app/models/timetable.py#L21-L24)

**Section sources**
- [api_timetable.py:26-35](file://backend/app/api/timetable.py#L26-L35)
- [pattern.py:18-19](file://backend/app/services/pattern.py#L18-L19)
- [occurrences.py:14-21](file://backend/app/services/occurrences.py#L14-L21)
- [timetable_service.py:20-25](file://backend/app/services/timetable.py#L20-L25)

## Performance Considerations
- **Idempotent seeding**: Period seeding avoids duplicate inserts and handles concurrent seeding safely.
- **Atomic pattern import**: The pattern service snapshots existing slots, applies all incoming rows, then validates the whole-term state before committing.
- **Advisory locks**: Occurrence writers use an advisory lock to serialize write paths and avoid race conditions.
- **Row-level locking**: Critical reads use row locks to prevent concurrent mutation during cancellation, move, and closure operations.
- **Windowed generation**: Occurrence generation respects `TIMETABLE_WINDOW_DAYS` and skips weekends and out-of-range dates.
- **Indexing**: Teacher and room indexes on slots improve clash queries; unique constraints enforce cell-level integrity.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

| Symptom | Likely Cause | Resolution |
|---|---|---|
| Pattern import rejects with `break_period` | Slot references the break row or invalid period | Use a teaching period ordinal 1–6. |
| Pattern import rejects with `teacher_clash` or `room_clash` | Same teacher or room assigned twice in the same day/period | Reassign conflicting resources. |
| Pattern import warns `lab_room_mismatch` | Lab course assigned to a non-lab room or vice versa | Adjust room type or course lab flag. |
| Move fails with `teacher_clash` or `room_clash` | Destination teacher or room is occupied | Choose a free teacher and room. |
| Move fails with `calendar_closed` | Destination falls inside a closure | Pick a date outside the closure. |
| Move fails with `section_clash` | Another date of the same slot occupies the destination | Avoid reusing the same slot on the new date. |
| Occurrence cannot be cancelled or moved after start | Session already started or occurrence is in the past | Wait until before start or treat as immutable. |
| Student timetable returns empty week | No section assignment, no active term, or no offering for the student’s section | Verify `StudentSection`, active `Term`, and `TermOffering`. |
| Directory import rejects entire file | One malformed row violates atomic import policy | Fix the reported line and retry. |

**Section sources**
- [pattern.py:165-236](file://backend/app/services/pattern.py#L165-L236)
- [occurrences.py:242-361](file://backend/app/services/occurrences.py#L242-L361)
- [api_timetable.py:434-496](file://backend/app/api/timetable.py#L434-L496)
- [api_timetable.py:762-791](file://backend/app/api/timetable.py#L762-L791)

## Conclusion
The timetable system cleanly separates master data, weekly planning, dated execution, and exception handling. Courses, sections, rooms, and periods form the foundation; `TermOffering` and `TimetableSlot` express the weekly schedule; `CalendarClosure` and `OccurrenceAudit` provide robust exception management; and `DirectoryEntry` plus `StudentSection` connect students to their permanent sections. Conflict detection is strict where it matters—teacher and room clashes—and informative where flexibility is allowed—section clashes and lab-room mismatches. Term activation, pattern import, occurrence generation, and audit trails together support reliable, auditable scheduling across academic terms.

[No sources needed since this section summarizes without analyzing specific files]