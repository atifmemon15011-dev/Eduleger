# Utility & Core Services

<cite>
**Referenced Files in This Document**
- [directory.py](file://backend/app/services/directory.py)
- [pattern.py](file://backend/app/services/pattern.py)
- [timetable.py](file://backend/app/services/timetable.py)
- [occurrences.py](file://backend/app/services/occurrences.py)
- [legacy_mapping.py](file://backend/app/services/legacy_mapping.py)
- [util.py](file://backend/app/util.py)
- [timetable_models.py](file://backend/app/models/timetable.py)
- [legacy_mapping_models.py](file://backend/app/models/legacy_mapping.py)
- [import_legacy_mappings.py](file://backend/import_legacy_mappings.py)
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
This document explains the utility and core services that provide foundational functionality across the application. It focuses on:

- Directory management for institutional student data organization.
- Weekly pattern matching utilities for timetable planning and schedule analysis.
- Timetable processing logic, including period validation, term activation, and session-start gating.
- The occurrence tracking system that materializes future class instances from weekly patterns.
- Legacy data migration utilities that map slotless historical occurrences to modern offerings.
- Cross-cutting concerns such as time handling, timezone conversion, and deterministic identifiers.

The goal is to help developers understand how these services interact, how to extend them safely, and how to handle large datasets, errors, and consistency constraints.

## Project Structure
The relevant backend code lives under `backend/app/services` and `backend/app/models`. The most important files are:

| Area | Primary Service File | Supporting Model File | Purpose |
|---|---|---|---|
| Directory management | `backend/app/services/directory.py` | `backend/app/models/timetable.py` (`DirectoryEntry`, `Section`) | Import, validate, and apply institutional student directory data. |
| Pattern planning | `backend/app/services/pattern.py` | `backend/app/models/timetable.py` (`TimetableSlot`, `TermOffering`, `Period`, `Room`, `Course`) | Plan weekly timetable slots, detect clashes, pair lab periods, and render views. |
| Timetable processing | `backend/app/services/timetable.py` | `backend/app/models/timetable.py` (`Period`, `Term`, `TermOffering`) | Validate weekday/time rows, gate session starts, seed periods, activate terms. |
| Occurrence tracking | `backend/app/services/occurrences.py` | `backend/app/models/timetable.py` (`ScheduledClass`, `OccurrenceAudit`, `CalendarClosure`) | Generate dated occurrences, manage closures, cancel/move classes, derive state. |
| Legacy mapping | `backend/app/services/legacy_mapping.py` | `backend/app/models/legacy_mapping.py` (`LegacyOccurrenceMapping`) | Map old slotless occurrences to modern offerings with audit history. |
| Shared utilities | `backend/app/util.py` | None | UTC time helpers, nonce generation, ISO formatting. |

```mermaid
graph TB
subgraph "Services"
DIR["directory.py"]
PAT["pattern.py"]
TT["timetable.py"]
OCC["occurrences.py"]
LEG["legacy_mapping.py"]
UTIL["util.py"]
end
subgraph "Models"
TIM["timetable.py models"]
LMM["legacy_mapping.py models"]
end
DIR --> TIM
PAT --> TIM
TT --> TIM
OCC --> TIM
OCC --> TT
LEG --> TIM
LEG --> LMM
TT --> UTIL
OCC --> UTIL
LEG --> UTIL
```

**Diagram sources**
- [directory.py:1-157](file://backend/app/services/directory.py#L1-L157)
- [pattern.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [timetable.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [occurrences.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [legacy_mapping.py:1-215](file://backend/app/services/legacy_mapping.py#L1-L215)
- [util.py:1-27](file://backend/app/util.py#L1-L27)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [legacy_mapping_models.py:1-333](file://backend/app/models/legacy_mapping.py#L1-L333)

**Section sources**
- [directory.py:1-157](file://backend/app/services/directory.py#L1-L157)
- [pattern.py:1-400](file://backend/app/services/pattern.py#L1-L400)
- [timetable.py:1-290](file://backend/app/services/timetable.py#L1-L290)
- [occurrences.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [legacy_mapping.py:1-215](file://backend/app/services/legacy_mapping.py#L1-L215)
- [util.py:1-27](file://backend/app/util.py#L1-L27)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [legacy_mapping_models.py:1-333](file://backend/app/models/legacy_mapping.py#L1-L333)

## Core Components

### Directory Management Service
The directory service provides atomic planning and application of institutional student records. It validates CSV input, checks department membership through existing master data, enforces email domain rules, detects duplicates, and separates dry-run reporting from actual database writes.

Key responsibilities:
- Parse and validate required columns, field lengths, email format, department existence, batch year range, and section letter.
- Detect duplicate roll numbers and university emails within the file and against existing records.
- Resolve known departments from staff whitelist, sections, courses, and rooms.
- Report created, updated, unchanged, and newly inferred section counts without writing during a dry run.
- Apply new `Section` rows and upsert `DirectoryEntry` rows in one caller-controlled transaction.

Practical usage example:
- Upload a CSV with columns such as roll number, full name, university email, programme, batch year, section letter, and department.
- Run a dry run first to see rejected rows and proposed counts.
- If no rows are rejected, apply the import so existing entries are updated and missing sections are created.

Error handling highlights:
- Empty or malformed CSV raises a validation error.
- Missing headers or inconsistent row lengths produce per-line rejection reasons.
- Invalid email domains, unknown departments, invalid years, or invalid section letters reject rows.
- Duplicate roll numbers or conflicting email ownership reject both offending lines.

**Section sources**
- [directory.py:12-18](file://backend/app/services/directory.py#L12-L18)
- [directory.py:21-26](file://backend/app/services/directory.py#L21-L26)
- [directory.py:29-142](file://backend/app/services/directory.py#L29-L142)
- [directory.py:145-157](file://backend/app/services/directory.py#L145-L157)
- [timetable_models.py:339-367](file://backend/app/models/timetable.py#L339-L367)

### Pattern Matching Utilities for Schedule Analysis
The pattern service plans weekly timetable slots. It accepts a CSV describing section, course, faculty, room, day, and period assignments, then validates the complete term snapshot. It also pairs adjacent lab periods into deterministic groups and renders read views for the frontend.

Key responsibilities:
- Validate CSV structure and reject legacy time columns.
- Resolve sections by display label or ID, courses by code, rooms by name, faculty by employee ID, and periods by ordinal.
- Lock the active term to serialize clash checks.
- Detect teacher clashes, room clashes, unknown references, break-period misuse, and lab-room mismatches.
- Pair physically adjacent lab periods into stable `session_group_id` values.
- Return a report with violations, warnings, and proposed changes before applying anything.
- Render week grids, grouped slots, and colour tokens for UI rendering.

Custom pattern implementation example:
- Extend the column set or add a new validation rule by modifying the plan function and adding a check in the final term validation step.
- Use the view functions to build custom reports over stored slots, grouping by day, period, or session group.

Best practices:
- Always use the plan-and-apply separation: plan first, inspect violations/warnings, then apply only when safe.
- Treat warnings such as lab-room mismatch differently from hard violations like teacher or room clashes.
- Use the deterministic colour token function for stable legend colours across processes.

**Section sources**
- [pattern.py:1-27](file://backend/app/services/pattern.py#L1-L27)
- [pattern.py:30-51](file://backend/app/services/pattern.py#L30-L51)
- [pattern.py:78-101](file://backend/app/services/pattern.py#L78-L101)
- [pattern.py:103-162](file://backend/app/services/pattern.py#L103-L162)
- [pattern.py:165-236](file://backend/app/services/pattern.py#L165-L236)
- [pattern.py:248-294](file://backend/app/services/pattern.py#L248-L294)
- [pattern.py:297-399](file://backend/app/services/pattern.py#L297-L399)
- [timetable_models.py:117-172](file://backend/app/models/timetable.py#L117-L172)
- [timetable_models.py:215-247](file://backend/app/models/timetable.py#L215-L247)

### Timetable Processing Logic
The timetable service owns shared scheduling semantics: the canonical period grid, local timezone handling, weekday-to-date resolution, session-start gating, lateness calculation, period seeding, and term activation.

Key responsibilities:
- Define the fixed teaching period grid and break row.
- Convert local wall-clock times to naive UTC datetimes while validating DST ambiguity and nonexistent times.
- Validate uploaded weekday/time rows and resolve the nearest future local date.
- Gate session start paths with grace windows, too-early/too-late checks, and cancellation checks.
- Compute earliest session start times across attendance and workload sessions.
- Seed the period table idempotently and activate a single active term with blank offerings per section.

Practical usage example:
- When an instructor uploads a weekday and wall-time class, validate it using the row validator.
- Before starting any session, call the start gate to ensure the occurrence exists, is not cancelled, and is within the allowed window.
- Use the lateness helper to determine whether a session started late relative to the scheduled start.

**Section sources**
- [timetable.py:27-43](file://backend/app/services/timetable.py#L27-L43)
- [timetable.py:46-86](file://backend/app/services/timetable.py#L46-L86)
- [timetable.py:89-142](file://backend/app/services/timetable.py#L89-L142)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [timetable.py:181-229](file://backend/app/services/timetable.py#L181-L229)
- [timetable.py:232-289](file://backend/app/services/timetable.py#L232-L289)
- [timetable_models.py:31-58](file://backend/app/models/timetable.py#L31-L58)
- [timetable_models.py:175-212](file://backend/app/models/timetable.py#L175-L212)

### Occurrence Tracking System
The occurrence service materializes future class instances from weekly patterns, manages calendar closures, cancels or moves occurrences, and derives display state. It uses advisory locks and row-level locking to keep concurrent writes consistent.

Key responsibilities:
- Generate occurrences for a rolling future window, skipping weekends, term boundaries, closed dates, and already-materialized rows.
- Track cancellations and moved occurrences in an audit table.
- Mark university-wide or department-wide closures, removing unstarted future occurrences while preserving evidence.
- Allow faculty or HODs to cancel or move occurrences after strict permission and conflict checks.
- Derive display state such as scheduled, conducted, conducted-late, conducted-zero, unconducted, cancelled, or holiday.

Practical usage example:
- Run the generator at startup or on a schedule to populate future occurrences from the weekly pattern.
- Declare a closure when a department or university is closed; the service removes future unstarted occurrences and keeps started or logged ones.
- Let instructors cancel or move their own occurrences, with warnings for lab-group splits and section clashes.

**Section sources**
- [occurrences.py:1-21](file://backend/app/services/occurrences.py#L1-L21)
- [occurrences.py:30-57](file://backend/app/services/occurrences.py#L30-L57)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:160-223](file://backend/app/services/occurrences.py#L160-L223)
- [occurrences.py:242-361](file://backend/app/services/occurrences.py#L242-L361)
- [occurrences.py:364-448](file://backend/app/services/occurrences.py#L364-L448)
- [occurrences.py:451-467](file://backend/app/services/occurrences.py#L451-L467)
- [timetable_models.py:273-336](file://backend/app/models/timetable.py#L273-L336)

### Legacy Data Migration Utilities
The legacy mapping service bridges old slotless occurrences to modern term offerings. It does not guess section membership from professor, course, room, time, or captured students; instead, an operator explicitly maps each occurrence and supplies a reason.

Key responsibilities:
- Expose unmapped backlog counts and queries.
- Validate that an occurrence is slotless, belongs to the correct term, and references a valid offering.
- Record the first mapping or supersede an existing mapping while keeping history append-only.
- Release active mappings before deleting occurrences during a closure.
- Enforce immutability and scope safety through PostgreSQL triggers.

Practical usage example:
- Export slotless occurrences from the old system.
- Prepare a CSV with occurrence IDs, offering IDs, mapped-by names, and reasons.
- Run the importer in dry-run mode to validate, then apply to create or supersede mappings.

**Section sources**
- [legacy_mapping.py:1-6](file://backend/app/services/legacy_mapping.py#L1-L6)
- [legacy_mapping.py:22-59](file://backend/app/services/legacy_mapping.py#L22-L59)
- [legacy_mapping.py:70-111](file://backend/app/services/legacy_mapping.py#L70-L111)
- [legacy_mapping.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)
- [legacy_mapping.py:201-214](file://backend/app/services/legacy_mapping.py#L201-L214)
- [legacy_mapping_models.py:1-40](file://backend/app/models/legacy_mapping.py#L1-L40)
- [legacy_mapping_models.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [legacy_mapping_models.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)
- [import_legacy_mappings.py:35-110](file://backend/import_legacy_mappings.py#L35-L110)

### Cross-Cutting Utilities
Shared utilities provide safe time handling and random nonce generation.

Key responsibilities:
- Generate unpredictable nonces combining random bytes and a UTC timestamp.
- Provide current UTC time as a naive datetime compatible with the database schema.
- Format naive UTC datetimes as ISO-8601 strings with an explicit UTC offset for clients.

**Section sources**
- [util.py:1-27](file://backend/app/util.py#L1-L27)

## Architecture Overview
The services form a layered pipeline:

1. Master data and identity live in models: terms, sections, offerings, courses, rooms, periods, directory entries, and legacy mappings.
2. Directory imports normalize student identity and section metadata.
3. Pattern planning defines weekly slots and pairs labs.
4. Occurrence generation materializes future dated classes from patterns.
5. Timetable processing validates weekday/time inputs, gates session starts, and computes lateness.
6. Legacy mapping connects historical slotless occurrences to modern offerings.

```mermaid
sequenceDiagram
participant Admin as "Admin/HOD"
participant Dir as "Directory Service"
participant Pat as "Pattern Service"
participant Occ as "Occurrence Service"
participant Tt as "Timetable Service"
participant Leg as "Legacy Mapping Service"
participant DB as "Database Models"
Admin->>Dir : "Import directory CSV"
Dir->>DB : "Validate and upsert DirectoryEntry/Section"
Admin->>Pat : "Plan weekly timetable pattern"
Pat->>DB : "Create/update TimetableSlot"
Occ->>Pat : "Read weekly slots"
Occ->>DB : "Generate ScheduledClass occurrences"
Admin->>Tt : "Validate weekday/time row"
Tt->>DB : "Gate session start and compute lateness"
Admin->>Leg : "Map slotless occurrence to offering"
Leg->>DB : "Record LegacyOccurrenceMapping"
```

**Diagram sources**
- [directory.py:29-157](file://backend/app/services/directory.py#L29-L157)
- [pattern.py:165-294](file://backend/app/services/pattern.py#L165-L294)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [timetable.py:89-229](file://backend/app/services/timetable.py#L89-L229)
- [legacy_mapping.py:152-193](file://backend/app/services/legacy_mapping.py#L152-L193)
- [timetable_models.py:31-247](file://backend/app/models/timetable.py#L31-L247)
- [legacy_mapping_models.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)

## Detailed Component Analysis

### Directory Planning and Application Flow
The directory service separates planning from application. Planning validates every row and returns a report plus proposed records. Application commits the changes once.

```mermaid
flowchart TD
Start(["Start directory import"]) --> ReadCSV["Read CSV header and rows"]
ReadCSV --> ValidateHeader["Validate required and unique headers"]
ValidateHeader --> LoadMasters["Load existing directory, sections, departments"]
LoadMasters --> ValidateRows["Validate each row: fields, email, department, year, section"]
ValidateRows --> Duplicates{"Duplicate roll/email?"}
Duplicates --> |Yes| RejectRow["Reject row with reasons"]
Duplicates --> |No| BuildRecords["Build proposed records"]
RejectRow --> BuildRecords
BuildRecords --> CountChanges["Count created/updated/unchanged and new sections"]
CountChanges --> DryRun{"Dry run?"}
DryRun --> |Yes| ReturnReport["Return report without writing"]
DryRun --> |No| ApplyChanges["Apply new sections and upsert directory entries"]
ApplyChanges --> Commit["Caller commits transaction"]
```

**Diagram sources**
- [directory.py:29-142](file://backend/app/services/directory.py#L29-L142)
- [directory.py:145-157](file://backend/app/services/directory.py#L145-L157)

**Section sources**
- [directory.py:29-157](file://backend/app/services/directory.py#L29-L157)

### Pattern Validation and Lab Pairing
Pattern planning validates incoming cells, snapshots the term, applies all changes to an in-memory state, pairs adjacent lab periods, and validates the final snapshot.

```mermaid
flowchart TD
Start(["Start pattern import"]) --> ParseCSV["Parse weekly pattern CSV"]
ParseCSV --> ResolveRefs["Resolve section, course, room, faculty, period"]
ResolveRefs --> Snapshot["Snapshot existing timetable slots"]
Snapshot --> ApplyCells["Apply all incoming cells to state"]
ApplyCells --> PairLabs["Pair adjacent lab periods into session groups"]
PairLabs --> ValidateTerm["Validate term: periods, faculty, course, room, clashes"]
ValidateTerm --> Report["Return violations, warnings, proposed changes"]
```

**Diagram sources**
- [pattern.py:165-236](file://backend/app/services/pattern.py#L165-L236)
- [pattern.py:78-101](file://backend/app/services/pattern.py#L78-L101)
- [pattern.py:103-162](file://backend/app/services/pattern.py#L103-L162)

**Section sources**
- [pattern.py:78-162](file://backend/app/services/pattern.py#L78-L162)
- [pattern.py:165-236](file://backend/app/services/pattern.py#L165-L236)

### Session Start Gate
The session start gate protects attendance, workload, and substitute redemption flows. It serializes access to the occurrence, checks cancellation, validates timezone-aware timing, and enforces grace windows.

```mermaid
flowchart TD
Start(["Start session for occurrence"]) --> LockRow["Lock occurrence row"]
LockRow --> Exists{"Occurrence exists?"}
Exists --> |No| NotFound["Return occurrence_not_found"]
Exists --> |Yes| Cancelled{"Is cancelled?"}
Cancelled --> |Yes| CancelledErr["Return occurrence_cancelled"]
Cancelled --> |No| CheckGrace["Check SESSION_START_GRACE_MINUTES"]
CheckGrace --> TooEarly{"Too early?"}
TooEarly --> |Yes| EarlyErr["Return too_early"]
TooEarly --> |No| CheckEnd{"Has end_time and already ended?"}
CheckEnd --> |Yes| LateErr["Return too_late"]
CheckEnd --> |No| Allow["Allow session start"]
```

**Diagram sources**
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [occurrences.py:65-66](file://backend/app/services/occurrences.py#L65-L66)

**Section sources**
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [occurrences.py:65-66](file://backend/app/services/occurrences.py#L65-L66)

### Occurrence Generation and Closure Handling
Occurrence generation materializes future classes from weekly patterns. Closures remove future unstarted occurrences while preserving started or logged history.

```mermaid
flowchart TD
Start(["Generate occurrences"]) --> LockWrites["Acquire advisory lock"]
LockWrites --> LoadTerm["Load active term"]
LoadTerm --> LoadSlots["Load timetable slots for term"]
LoadSlots --> IterateDays["Iterate future days within window and term"]
IterateDays --> SkipWeekend{"Weekday and within term?"}
SkipWeekend --> |No| NextDay["Skip day"]
SkipWeekend --> |Yes| CheckClosure{"Department closed?"}
CheckClosure --> |Yes| SkipClosed["Skip closed"]
CheckClosure --> |No| CheckExisting{"Already materialized or exception key?"}
CheckExisting --> |Yes| SkipExisting["Skip existing"]
CheckExisting --> |No| CreateOccurrence["Create ScheduledClass"]
CreateOccurrence --> NextDay
NextDay --> Done(["Flush and return counts"])
```

**Diagram sources**
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)

**Section sources**
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:160-223](file://backend/app/services/occurrences.py#L160-L223)

### Legacy Mapping Lifecycle
Legacy mapping ensures that historical slotless occurrences can be associated with modern offerings through an auditable, immutable decision record.

```mermaid
flowchart TD
Start(["Operator maps occurrence"]) --> ValidateInput["Validate mapped_by and reason"]
ValidateInput --> ValidateOccurrence["Lock occurrence and verify slotless"]
ValidateOccurrence --> ValidateOffering["Lock offering and verify term match"]
ValidateOffering --> Active{"Active mapping exists?"}
Active --> |Yes| SupersedePath["Supersede existing mapping"]
Active --> |No| FirstMap["Create first mapping"]
SupersedePath --> Flush["Flush mapping history"]
FirstMap --> Flush
Flush --> DeleteFlow{"Occurrence deleted later?"}
DeleteFlow --> |Yes| ReleaseMapping["Release active mapping before deletion"]
ReleaseMapping --> KeepHistory["Keep mapping history"]
DeleteFlow --> |No| End(["Done"])
```

**Diagram sources**
- [legacy_mapping.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)
- [legacy_mapping.py:201-214](file://backend/app/services/legacy_mapping.py#L201-L214)
- [legacy_mapping_models.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

**Section sources**
- [legacy_mapping.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)
- [legacy_mapping.py:201-214](file://backend/app/services/legacy_mapping.py#L201-L214)
- [legacy_mapping_models.py:118-332](file://backend/app/models/legacy_mapping.py#L118-L332)

## Dependency Analysis
The services have clear dependency relationships:

- `directory.py` depends on `db`, `Course`, `DirectoryEntry`, `InstitutionWhitelist`, `Room`, and `Section`.
- `pattern.py` depends on `db`, `Course`, `FacultyProfile`, `Period`, `Room`, `Section`, `Term`, `TermOffering`, `TimetableSlot`, `User`, and `UserRole`.
- `timetable.py` depends on `db`, `AttendanceSession`, `FacultyProfile`, `Period`, `ScheduledClass`, `Section`, `Term`, `TermOffering`, `User`, `UserRole`, `WorkloadSession`, and `utcnow`.
- `occurrences.py` depends on `db`, `text`, `AttendanceSession`, `CalendarClosure`, `Course`, `OccurrenceAudit`, `Period`, `Room`, `ScheduledClass`, `SessionLog`, `SubstituteToken`, `Term`, `TermOffering`, `TimetableSlot`, `User`, `UserRole`, `WorkloadSession`, `utcnow`, and `timetable` helpers.
- `legacy_mapping.py` depends on `func`, `or_`, `db`, `LegacyOccurrenceMapping`, `ScheduledClass`, `Section`, `TermOffering`, `utcnow`, and `occurrences.lock_writes`.
- `util.py` is independent and used by multiple services.

```mermaid
graph LR
UTIL["util.py"] --> TT["timetable.py"]
UTIL --> OCC["occurrences.py"]
UTIL --> LEG["legacy_mapping.py"]
TT --> OCC
OCC --> LEG
DIR["directory.py"] --> TIM["timetable models"]
PAT["pattern.py"] --> TIM
TT --> TIM
OCC --> TIM
LEG --> LMM["legacy mapping models"]
```

**Diagram sources**
- [directory.py:1-10](file://backend/app/services/directory.py#L1-L10)
- [pattern.py:11-19](file://backend/app/services/pattern.py#L11-L19)
- [timetable.py:13-25](file://backend/app/services/timetable.py#L13-L25)
- [occurrences.py:8-21](file://backend/app/services/occurrences.py#L8-L21)
- [legacy_mapping.py:8-13](file://backend/app/services/legacy_mapping.py#L8-L13)
- [util.py:1-27](file://backend/app/util.py#L1-L27)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [legacy_mapping_models.py:1-333](file://backend/app/models/legacy_mapping.py#L1-L333)

**Section sources**
- [directory.py:1-10](file://backend/app/services/directory.py#L1-L10)
- [pattern.py:11-19](file://backend/app/services/pattern.py#L11-L19)
- [timetable.py:13-25](file://backend/app/services/timetable.py#L13-L25)
- [occurrences.py:8-21](file://backend/app/services/occurrences.py#L8-L21)
- [legacy_mapping.py:8-13](file://backend/app/services/legacy_mapping.py#L8-L13)
- [util.py:1-27](file://backend/app/util.py#L1-L27)
- [timetable_models.py:1-382](file://backend/app/models/timetable.py#L1-L382)
- [legacy_mapping_models.py:1-333](file://backend/app/models/legacy_mapping.py#L1-L333)

## Performance Considerations
- Directory imports limit rows to 5,000 and validate strictly. For very large datasets, split files and run dry runs first to avoid expensive rollback scenarios.
- Pattern imports also enforce a 5,000-row CSV limit and lock the active term to serialize clash checks. Batch updates should be planned around this constraint.
- Occurrence generation reads all slots for a term and iterates a configurable window. Tune `TIMETABLE_WINDOW_DAYS` to balance freshness and load.
- Timezone conversions and DST checks add overhead; prefer batching operations where possible and avoid repeated calls inside tight loops.
- Database locks (`with_for_update`, advisory locks) protect correctness but reduce concurrency. Minimize transaction duration and commit only after all validations pass.
- Legacy mapping queries use efficient filters and existence checks. Avoid scanning entire tables by filtering on time ranges, professors, departments, or courses.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Directory Import Errors
Common issues:
- Missing or duplicate headers.
- Missing required columns.
- Email not belonging to the configured institution domain.
- Unknown department.
- Invalid batch year or section letter.
- Duplicate roll number or university email.

Resolution steps:
- Inspect `rows_rejected` to find line numbers and reasons.
- Fix CSV formatting and re-run in dry-run mode.
- Ensure departments exist in master data or whitelist.
- Confirm email addresses belong to the expected domain.

**Section sources**
- [directory.py:38-123](file://backend/app/services/directory.py#L38-L123)

### Pattern Validation Warnings and Violations
Common issues:
- Unknown course, room, faculty, or period.
- Break period used in a slot.
- Teacher or room clash.
- Lab assigned to a lecture room or vice versa.
- Section outside the authenticated HOD’s department.

Resolution steps:
- Review violations for hard failures and warnings for soft issues.
- Correct CSV assignments and re-plan.
- Use the view functions to inspect stored slots and lab groups.

**Section sources**
- [pattern.py:103-162](file://backend/app/services/pattern.py#L103-L162)
- [pattern.py:165-236](file://backend/app/services/pattern.py#L165-L236)

### Session Start Failures
Common issues:
- Occurrence not found.
- Occurrence cancelled.
- Too early before the grace window.
- Too late after the scheduled end.
- Invalid timezone configuration.

Resolution steps:
- Verify the occurrence exists and is not cancelled.
- Check the configured grace window and current time.
- Validate `TIMETABLE_TIMEZONE` and ensure the scheduled weekday matches the local date.

**Section sources**
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)

### Occurrence Move and Cancel Errors
Common issues:
- Faculty may edit only their own occurrence.
- HOD may edit only their department’s occurrence.
- Past occurrences cannot be changed.
- Destination conflicts with teacher, room, or another date of the same slot.
- Destination falls outside the term or inside a closure.

Resolution steps:
- Confirm actor permissions and department scope.
- Choose a destination within the term and outside closures.
- Resolve clashes by selecting a different time, room, or day.

**Section sources**
- [occurrences.py:242-361](file://backend/app/services/occurrences.py#L242-L361)

### Legacy Mapping Issues
Common issues:
- Occurrence already has a slot.
- Offering not found or belongs to a different term.
- Already mapped; must supersede instead.
- Invalid mapped-by or reason text.

Resolution steps:
- Use the unmapped queries to identify backlog items.
- Validate occurrence and offering IDs.
- Use supersede when replacing an existing mapping.
- Run the legacy importer in dry-run mode first.

**Section sources**
- [legacy_mapping.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)
- [import_legacy_mappings.py:35-110](file://backend/import_legacy_mappings.py#L35-L110)

## Conclusion
The utility and core services in this repository provide a robust foundation for institutional data organization, timetable planning, occurrence tracking, and legacy data migration. They emphasize:

- Atomic planning before application.
- Strict validation with actionable error messages.
- Deterministic identifiers and stable views.
- Timezone-safe scheduling with DST awareness.
- Auditable changes for cancellations, moves, closures, and legacy mappings.
- Careful locking and transaction boundaries to preserve consistency under concurrency.

When extending these services, follow the established patterns: separate planning from application, validate thoroughly, log or audit decisions, and respect existing locking and timezone semantics. This approach keeps the system reliable even as dataset size and operational complexity grow.

[No sources needed since this section summarizes without analyzing specific files]