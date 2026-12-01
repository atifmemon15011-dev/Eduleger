# Legacy System Mappings

<cite>
**Referenced Files in This Document**   
- [legacy_mapping.py](file://backend/app/models/legacy_mapping.py)
- [legacy_mapping_service.py](file://backend/app/services/legacy_mapping.py)
- [import_legacy_mappings.py](file://backend/import_legacy_mappings.py)
- [workload.py](file://backend/app/models/workload.py)
- [timetable.py](file://backend/app/models/timetable.py)
- [timetable_api.py](file://backend/app/api/timetable.py)
- [archive_fixture_mappings.csv](file://backend/archive_fixture_mappings.csv)
- [legacy_inventory.csv](file://backend/legacy_inventory.csv)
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
This document explains the legacy system integration and data migration model used by EduLedger to transition slotless occurrences from older academic systems into the new platform. The core concept is an explicit, operator-controlled mapping between a legacy scheduled class occurrence and a modern term offering, which determines the reporting section for attendance, workload, and governance features.

Key goals:
- Provide a stable, auditable bridge from legacy occurrences without inferring sections from professor, room, time, or captured students.
- Preserve immutable history of mapping decisions, including supersession and release before deletion.
- Enforce data consistency through application-level validation and PostgreSQL triggers.
- Support batch migration via a CSV-driven tool with dry-run validation and atomic commit.

## Project Structure
The legacy mapping capability spans three layers:
- Data model and database guards: `backend/app/models/legacy_mapping.py`
- Business logic and validation: `backend/app/services/legacy_mapping.py`
- Batch migration tooling: `backend/import_legacy_mappings.py`

It integrates with:
- Workload model (`ScheduledClass`) representing legacy occurrences.
- Timetable model (`TermOffering`, `Section`, `Term`) representing the target academic structure.
- Timetable API endpoints that expose related master data and occurrence operations.

```mermaid
graph TB
subgraph "Legacy Source"
SC["ScheduledClass<br/>occurrence_id"]
end
subgraph "EduLedger Target"
TO["TermOffering<br/>offering_id"]
SEC["Section"]
TERM["Term"]
end
subgraph "Migration Layer"
MODEL["LegacyOccurrenceMapping"]
SERVICE["legacy_mapping service"]
IMPORTER["import_legacy_mappings.py"]
end
SC --> MODEL
MODEL --> TO
TO --> SEC
TO --> TERM
IMPORTER --> SERVICE
SERVICE --> MODEL
```

**Diagram sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [timetable.py:87-114](file://backend/app/models/timetable.py#L87-L114)
- [legacy_mapping_service.py:16-26](file://backend/app/services/legacy_mapping.py#L16-L26)
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)

**Section sources**
- [legacy_mapping.py:1-40](file://backend/app/models/legacy_mapping.py#L1-L40)
- [legacy_mapping_service.py:1-6](file://backend/app/services/legacy_mapping.py#L1-L6)
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)

## Core Components
### LegacyOccurrenceMapping Model
The `LegacyOccurrenceMapping` model represents one authoritative decision linking a slotless legacy occurrence to a term offering. It captures:
- Source identifier: `occurrence_id` (no foreign key).
- Target identifier: `offering_id` (no foreign key).
- Immutable snapshots: `occurrence_start_time`, `occurrence_course_code`.
- Operator audit fields: `mapped_by`, `mapped_at`, `reason`.
- Lifecycle state: `superseded_at`; rows are append-only.

Constraints and indexes:
- Text constraints require non-empty `mapped_by` and `reason`.
- Exactly one active mapping per occurrence enforced by a partial unique index on `occurrence_id` where `superseded_at IS NULL`.

Serialization:
- `to_dict()` exposes camelCase identifiers and ISO timestamps, plus an `active` flag derived from `superseded_at`.

**Section sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)

### ScheduledClass (Legacy Occurrence)
`ScheduledClass` represents a legacy timetable slot or dated occurrence. For legacy integration:
- `slot_id` may be null, indicating a slotless occurrence requiring mapping.
- `term_id` may be null; when present, it must match the mapped offering’s term.
- `course_code` is snapshot into the mapping for historical readability.

**Section sources**
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)

### TermOffering and Section (Target Mapping)
`TermOffering` binds a `Term` and a `Section`. The mapping uses this as the authoritative scope:
- `term_id` determines the reporting term.
- `section_id` determines the departmental cohort and HOD scope.
- Active mappings prevent unsafe changes to `term_id` or `section_id`.

**Section sources**
- [timetable.py:87-114](file://backend/app/models/timetable.py#L87-L114)

### Service Layer
The service layer implements:
- Active mapping lookup.
- Unmapped occurrence queries for backlog and UI.
- Validation and locking for safe mapping and supersession.
- History retrieval and pre-deletion release.

Error handling:
- A custom `MappingError` carries error codes, messages, and HTTP status codes.

**Section sources**
- [legacy_mapping_service.py:16-26](file://backend/app/services/legacy_mapping.py#L16-L26)
- [legacy_mapping_service.py:22-88](file://backend/app/services/legacy_mapping.py#L22-L88)
- [legacy_mapping_service.py:114-136](file://backend/app/services/legacy_mapping.py#L114-L136)
- [legacy_mapping_service.py:152-193](file://backend/app/services/legacy_mapping.py#L152-L193)
- [legacy_mapping_service.py:196-214](file://backend/app/services/legacy_mapping.py#L196-L214)

### Migration Tool
`import_legacy_mappings.py` applies an operator-provided CSV file:
- Required columns: `occurrence_id`, `offering_id`, `mapped_by`, `reason`.
- Dry-run mode validates all rows atomically without writing.
- Apply mode commits all rows atomically; any failure rolls back everything.
- Uses the service layer so every row passes business rules and database triggers.

**Section sources**
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)

## Architecture Overview
The migration architecture separates concerns across model, service, and CLI tooling while relying on PostgreSQL triggers for strong consistency.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Importer as "import_legacy_mappings.py"
participant Service as "legacy_mapping service"
participant DB as "PostgreSQL"
participant Model as "LegacyOccurrenceMapping"
Operator->>Importer : Provide CSV with occurrence_id, offering_id, mapped_by, reason
Importer->>Service : map_occurrence() or supersede()
Service->>DB : Validate occurrence/offering and lock writes
DB-->>Service : Validation result
Service->>Model : Create mapping entry
Model->>DB : Trigger checks (append-only, snapshots, term/scope)
DB-->>Model : Guard passes
Service-->>Importer : Entry created
Importer-->>Operator : Report applied rows or rollback on failure
```

**Diagram sources**
- [import_legacy_mappings.py:92-112](file://backend/import_legacy_mappings.py#L92-L112)
- [legacy_mapping_service.py:152-170](file://backend/app/services/legacy_mapping.py#L152-L170)
- [legacy_mapping_service.py:173-193](file://backend/app/services/legacy_mapping.py#L173-L193)
- [legacy_mapping.py:118-191](file://backend/app/models/legacy_mapping.py#L118-L191)

## Detailed Component Analysis

### LegacyOccurrenceMapping Data Model
The model enforces:
- Append-only history: updates only allowed to set `superseded_at`.
- Snapshot integrity: stored start time and course code must match the source occurrence at insert time.
- Term alignment: if the occurrence has a term, the offering must belong to the same term.
- Active uniqueness: exactly one active mapping per occurrence.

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
+bool active
+to_dict() dict
}
class ScheduledClass {
+int id
+int? slot_id
+int? term_id
+string course_code
+datetime start_time
}
class TermOffering {
+int id
+int term_id
+int section_id
}
class Section {
+int id
+string department
}
LegacyOccurrenceMapping --> ScheduledClass : "references occurrence_id"
LegacyOccurrenceMapping --> TermOffering : "references offering_id"
TermOffering --> Section : "belongs to"
```

**Diagram sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [timetable.py:87-114](file://backend/app/models/timetable.py#L87-L114)

**Section sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)

### Database Triggers and Guards
Triggers ensure:
- Insert/update guard validates existence of occurrence and offering, slotless requirement, snapshot equality, and term alignment.
- Delete guard prevents deletion of mapping history.
- Release trigger marks mapping superseded before deleting the source occurrence.
- Offering guards prevent deletion or scope change while an active mapping references it.
- Deferred constraint trigger re-checks at commit to avoid race conditions.

```mermaid
flowchart TD
Start(["Insert/Update/Delete"]) --> CheckType{"Operation Type?"}
CheckType --> |Insert/Update| Validate["Validate occurrence/offering,<br/>slotless, snapshots, term"]
CheckType --> |Delete| BlockDelete["Block delete of mapping history"]
Validate --> OfferGuard{"Offering has active mapping?"}
OfferGuard --> |Yes| PreventChange["Prevent delete/scope change"]
OfferGuard --> |No| Allow["Allow operation"]
BlockDelete --> End(["Reject"])
PreventChange --> End
Allow --> Commit["Commit-time deferred check"]
Commit --> End
```

**Diagram sources**
- [legacy_mapping.py:118-191](file://backend/app/models/legacy_mapping.py#L118-L191)
- [legacy_mapping.py:200-213](file://backend/app/models/legacy_mapping.py#L200-L213)
- [legacy_mapping.py:222-236](file://backend/app/models/legacy_mapping.py#L222-L236)
- [legacy_mapping.py:246-291](file://backend/app/models/legacy_mapping.py#L246-L291)
- [legacy_mapping.py:299-331](file://backend/app/models/legacy_mapping.py#L299-L331)

**Section sources**
- [legacy_mapping.py:118-191](file://backend/app/models/legacy_mapping.py#L118-L191)
- [legacy_mapping.py:200-213](file://backend/app/models/legacy_mapping.py#L200-L213)
- [legacy_mapping.py:222-236](file://backend/app/models/legacy_mapping.py#L222-L236)
- [legacy_mapping.py:246-291](file://backend/app/models/legacy_mapping.py#L246-L291)
- [legacy_mapping.py:299-331](file://backend/app/models/legacy_mapping.py#L299-L331)

### Service Operations and Validation
Operations include:
- `map_occurrence`: create first mapping for an unmapped occurrence.
- `supersede`: replace active mapping with a new one, marking old as superseded.
- `history`: retrieve full mapping history for an occurrence.
- `release_for_deleted_occurrence`: mark mapping superseded before deletion.

Validation includes:
- Existence checks for occurrence and offering.
- Slotless requirement enforcement.
- Term alignment checks.
- Input validation for `mapped_by` and `reason`.

```mermaid
flowchart TD
Start(["map_occurrence / supersede"]) --> ValidateInput["Validate mapped_by and reason"]
ValidateInput --> LockWrites["Lock writes and load occurrence/offering"]
LockWrites --> ExistsCheck{"Occurrence and offering exist?"}
ExistsCheck --> |No| Error404["Return MappingError 404"]
ExistsCheck --> |Yes| SlotlessCheck{"Occurrence is slotless?"}
SlotlessCheck --> |No| Error409["Return MappingError 409"]
SlotlessCheck --> |Yes| TermCheck{"Term alignment OK?"}
TermCheck --> |No| Error409Term["Return MappingError 409"]
TermCheck --> |Yes| ActiveCheck{"Active mapping exists?"}
ActiveCheck --> |Yes and not supersede| Error409Active["Return MappingError 409"]
ActiveCheck --> |No or supersede| CreateEntry["Create mapping entry"]
CreateEntry --> Flush["Flush session"]
Flush --> Return(["Return entry"])
```

**Diagram sources**
- [legacy_mapping_service.py:114-136](file://backend/app/services/legacy_mapping.py#L114-L136)
- [legacy_mapping_service.py:152-170](file://backend/app/services/legacy_mapping.py#L152-L170)
- [legacy_mapping_service.py:173-193](file://backend/app/services/legacy_mapping.py#L173-L193)

**Section sources**
- [legacy_mapping_service.py:114-136](file://backend/app/services/legacy_mapping.py#L114-L136)
- [legacy_mapping_service.py:152-170](file://backend/app/services/legacy_mapping.py#L152-L170)
- [legacy_mapping_service.py:173-193](file://backend/app/services/legacy_mapping.py#L173-L193)

### Migration Workflow Automation
The migration tool automates:
- CSV parsing and header validation.
- Row-level type and positivity checks.
- Duplicate occurrence detection.
- Dry-run validation using real transactions and triggers.
- Atomic apply with rollback on any error.

```mermaid
sequenceDiagram
participant User as "User"
participant CLI as "import_legacy_mappings.py"
participant Service as "legacy_mapping service"
participant DB as "Database"
User->>CLI : python import_legacy_mappings.py --file mappings.csv [--apply]
CLI->>CLI : Parse CSV and validate headers
CLI->>CLI : Validate rows (types, positivity, duplicates)
CLI->>DB : Check table exists
CLI->>Service : map_occurrence() or supersede()
Service->>DB : Validate and insert mapping
DB-->>Service : Success or error
Service-->>CLI : Entry or exception
alt Dry run
CLI->>DB : Rollback
CLI-->>User : Validated N rows; nothing written
else Apply
CLI->>DB : Commit
CLI-->>User : Applied N mapping(s)
end
```

**Diagram sources**
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)
- [legacy_mapping_service.py:152-170](file://backend/app/services/legacy_mapping.py#L152-L170)
- [legacy_mapping_service.py:173-193](file://backend/app/services/legacy_mapping.py#L173-L193)

**Section sources**
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)

## Dependency Analysis
The legacy mapping subsystem depends on:
- Workload model for occurrence data.
- Timetable model for offering and section context.
- PostgreSQL triggers for consistency.
- Service layer for business rules.
- CLI tool for batch operations.

```mermaid
graph LR
Workload["workload.py<br/>ScheduledClass"] --> LegacyModel["legacy_mapping.py<br/>LegacyOccurrenceMapping"]
Timetable["timetable.py<br/>TermOffering, Section"] --> LegacyModel
LegacyModel --> Service["services/legacy_mapping.py"]
Importer["import_legacy_mappings.py"] --> Service
TimetableAPI["api/timetable.py"] --> Workload
TimetableAPI --> Timetable
```

**Diagram sources**
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [timetable.py:87-114](file://backend/app/models/timetable.py#L87-L114)
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [legacy_mapping_service.py:11-12](file://backend/app/services/legacy_mapping.py#L11-L12)
- [import_legacy_mappings.py:34-36](file://backend/import_legacy_mappings.py#L34-L36)
- [timetable_api.py:27-36](file://backend/app/api/timetable.py#L27-L36)

**Section sources**
- [workload.py:40-92](file://backend/app/models/workload.py#L40-L92)
- [timetable.py:87-114](file://backend/app/models/timetable.py#L87-L114)
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [legacy_mapping_service.py:11-12](file://backend/app/services/legacy_mapping.py#L11-L12)
- [import_legacy_mappings.py:34-36](file://backend/import_legacy_mappings.py#L34-L36)
- [timetable_api.py:27-36](file://backend/app/api/timetable.py#L27-L36)

## Performance Considerations
- Indexes on `occurrence_id` and `offering_id` support efficient lookups for active mapping queries and joins.
- Partial unique index on active mappings ensures fast uniqueness checks per occurrence.
- Locking strategy avoids deadlocks by acquiring locks in consistent order: `scheduled_classes` then `term_offerings`.
- Batch imports benefit from atomic transactions; large files should be validated in dry-run mode first.
- Avoid unnecessary reads of occurrence history unless auditing is required.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing table: Ensure schema migration is applied before running the importer.
- Invalid CSV: Verify exact column names and positive integer IDs.
- Already mapped: Use supersede instead of creating a new mapping.
- Not mapped: No active mapping exists to replace.
- Term conflict: Align occurrence term with offering term.
- Offering not found: Confirm offering exists in the database.
- Occurrence not found: Confirm occurrence ID exists and is slotless.
- Mapping unchanged: Supersede requires a different offering.

Error codes and statuses:
- `invalid_mapped_by`: 400
- `invalid_reason`: 400
- `already_mapped`: 409
- `not_mapped`: 404
- `mapping_unchanged`: 409
- `term_conflict`: 409
- `offering_not_found`: 404
- `occurrence_not_found`: 404
- `occurrence_not_legacy`: 409

**Section sources**
- [import_legacy_mappings.py:88-91](file://backend/import_legacy_mappings.py#L88-L91)
- [import_legacy_mappings.py:101-104](file://backend/import_legacy_mappings.py#L101-L104)
- [legacy_mapping_service.py:16-19](file://backend/app/services/legacy_mapping.py#L16-L19)
- [legacy_mapping_service.py:114-136](file://backend/app/services/legacy_mapping.py#L114-L136)
- [legacy_mapping_service.py:152-170](file://backend/app/services/legacy_mapping.py#L152-L170)
- [legacy_mapping_service.py:173-193](file://backend/app/services/legacy_mapping.py#L173-L193)

## Conclusion
The legacy mapping subsystem provides a robust, auditable bridge from legacy academic systems to EduLedger. By enforcing explicit operator decisions, preserving immutable history, and leveraging both application and database-level validations, it ensures data consistency and supports reliable migration workflows. The design accommodates common scenarios such as initial mapping, corrective supersession, and safe deletion of occurrences, while providing clear error handling and automation tools for bulk operations.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Example Mapping Scenarios
- Initial mapping: Map a slotless occurrence to a term offering with operator identity and reason.
- Corrective mapping: Supersede an existing mapping to correct the section or term assignment.
- Bulk migration: Use the CSV importer to validate and apply multiple mappings atomically.
- Pre-deletion release: Automatically supersede mappings before deleting occurrences to maintain history.

**Section sources**
- [archive_fixture_mappings.csv:1-16](file://backend/archive_fixture_mappings.csv#L1-L16)
- [legacy_inventory.csv:1-16](file://backend/legacy_inventory.csv#L1-L16)
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)