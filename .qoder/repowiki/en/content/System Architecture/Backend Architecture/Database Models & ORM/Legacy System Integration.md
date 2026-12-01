# Legacy System Integration

<cite>
**Referenced Files in This Document**
- [legacy_mapping.py](file://backend/app/models/legacy_mapping.py)
- [legacy_mapping_service.py](file://backend/app/services/legacy_mapping.py)
- [import_legacy_mappings.py](file://backend/import_legacy_mappings.py)
- [legacy_mapping_inventory.py](file://backend/legacy_mapping_inventory.py)
- [migrate_2_9.sql](file://backend/migrate_2_9.sql)
- [attendance_portal_api.py](file://backend/app/api/attendance_portal.py)
- [attendance_portal_service.py](file://backend/app/services/attendance_portal.py)
- [occurrences_service.py](file://backend/app/services/occurrences.py)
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
This document explains the legacy system integration strategy used by EduLedger to bridge old, slotless attendance occurrences with the new section-based reporting model. The central concept is an explicit, operator-controlled mapping between a historical `ScheduledClass` occurrence and a current `TermOffering`. Because nothing may infer a section from professor, course, room, time, or captured students, every association is recorded as an auditable decision with a reason.

The migration approach has three parts:
- **Data model**: `LegacyOccurrenceMapping` stores immutable history and exactly one active mapping per legacy occurrence.
- **Migration tooling**: A read-only inventory script helps operators prepare a mapping file; an importer validates and applies it atomically.
- **Runtime enforcement**: API gates disable attendance reports while unmapped legacy rows exist, and database triggers protect data consistency during concurrent operations.

## Project Structure
The legacy integration spans models, services, APIs, migrations, and standalone scripts:

```mermaid
graph TB
subgraph "Backend Application"
Models["Models<br/>LegacyOccurrenceMapping"]
Services["Services<br/>legacy_mapping, attendance_portal, occurrences"]
API["APIs<br/>attendance_portal"]
Migrations["Migrations<br/>migrate_2_9.sql"]
end
subgraph "Operator Tooling"
Inventory["Inventory Script<br/>legacy_mapping_inventory.py"]
Importer["Importer Script<br/>import_legacy_mappings.py"]
end
Inventory --> Models
Inventory --> Services
Importer --> Services
Importer --> Models
API --> Services
Services --> Models
Models --> Migrations
```

**Diagram sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [legacy_mapping_service.py:16-214](file://backend/app/services/legacy_mapping.py#L16-L214)
- [import_legacy_mappings.py:1-127](file://backend/import_legacy_mappings.py#L1-L127)
- [legacy_mapping_inventory.py:1-174](file://backend/legacy_mapping_inventory.py#L1-L174)
- [migrate_2_9.sql:1-272](file://backend/migrate_2_9.sql#L1-L272)
- [attendance_portal_api.py:32-53](file://backend/app/api/attendance_portal.py#L32-L53)
- [attendance_portal_service.py:115-147](file://backend/app/services/attendance_portal.py#L115-L147)

**Section sources**
- [legacy_mapping.py:1-40](file://backend/app/models/legacy_mapping.py#L1-L40)
- [migrate_2_9.sql:1-30](file://backend/migrate_2_9.sql#L1-L30)

## Core Components
The legacy integration is built around these core components:

| Component | Responsibility | Key Behavior |
|---|---|---|
| `LegacyOccurrenceMapping` | Stores operator decisions linking a slotless occurrence to a term offering | Append-only history, exactly one active row per occurrence, snapshots of occurrence start time and course code |
| `legacy_mapping` service | Validates, creates, supersedes, and queries mappings | Enforces business rules, locks writes, returns structured errors |
| `legacy_mapping_inventory.py` | Read-only inventory for preparing mapping files | Lists slotless occurrences, optional offerings, unmapped count, global backlog |
| `import_legacy_mappings.py` | Applies an authoritative CSV mapping file | Dry-run validation first, atomic commit only with `--apply`, supersede existing active mappings |
| `migrate_2_9.sql` | Database schema and PostgreSQL guards | Creates table, indexes, append-only constraints, release and scope guards |
| Attendance portal integration | Uses mappings for HOD/Faculty scope and report gating | Disables reports when unmapped legacy rows exist |

**Section sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [legacy_mapping_service.py:16-214](file://backend/app/services/legacy_mapping.py#L16-L214)
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)
- [legacy_mapping_inventory.py:1-29](file://backend/legacy_mapping_inventory.py#L1-L29)
- [migrate_2_9.sql:32-63](file://backend/migrate_2_9.sql#L32-L63)

## Architecture Overview
At runtime, legacy occurrences are reported through the same attendance pipeline as normal occurrences, but their section comes from an active mapping rather than a slot.

```mermaid
sequenceDiagram
participant Operator as "Operator"
participant Inventory as "legacy_mapping_inventory.py"
participant DB as "Database"
participant Importer as "import_legacy_mappings.py"
participant Service as "legacy_mapping service"
participant API as "attendance_portal API"
participant HOD as "HOD Report"
Operator->>Inventory : Generate inventory CSV
Inventory->>DB : Read slotless occurrences and mappings
DB-->>Inventory : Occurrences, offerings, unmapped status
Operator->>Importer : Validate mapping CSV (dry run)
Importer->>Service : map_occurrence / supersede
Service->>DB : Insert mapping with guard checks
DB-->>Importer : Success or error
Operator->>Importer : Apply mapping CSV (--apply)
Importer->>Service : Commit mappings
Service->>DB : Persist mappings
API->>Service : Check unmapped backlog
Service-->>API : any_unmapped()
API->>HOD : Allow or refuse attendance reports
HOD-->>Operator : Report available after backlog is zero
```

**Diagram sources**
- [legacy_mapping_inventory.py:63-80](file://backend/legacy_mapping_inventory.py#L63-L80)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)
- [legacy_mapping_service.py:152-193](file://backend/app/services/legacy_mapping.py#L152-L193)
- [attendance_portal_service.py:132-147](file://backend/app/services/attendance_portal.py#L132-L147)

## Detailed Component Analysis

### LegacyOccurrenceMapping Entity
`LegacyOccurrenceMapping` is the bridge between old system identifiers and new EduLedger entities. It does not use foreign keys on `occurrence_id` or `offering_id` because historical audit rows must never block deletion of live parents. Instead, validation happens at insert/update time, and database triggers enforce consistency.

Key design points:
- One active mapping per occurrence via a partial unique index on `occurrence_id` where `superseded_at IS NULL`.
- Snapshots of `occurrence_start_time` and `occurrence_course_code` preserve readable context even after the original occurrence is deleted.
- Rows are append-only: updates can only set `superseded_at`; deletes are rejected.
- An `offering` relationship exists for read access but is marked view-only so SQLAlchemy cannot write to the offering through this relationship.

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
+int slot_id
+datetime start_time
+string course_code
+int professor_id
+int term_id
}
class TermOffering {
+int id
+int term_id
+int section_id
}
class Section {
+int id
+string department
+string label
}
LegacyOccurrenceMapping --> ScheduledClass : "references by occurrence_id"
LegacyOccurrenceMapping --> TermOffering : "read-only reference by offering_id"
TermOffering --> Section : "has section"
```

**Diagram sources**
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)
- [legacy_mapping.py:87-91](file://backend/app/models/legacy_mapping.py#L87-L91)

**Section sources**
- [legacy_mapping.py:1-40](file://backend/app/models/legacy_mapping.py#L1-L40)
- [legacy_mapping.py:48-105](file://backend/app/models/legacy_mapping.py#L48-L105)

### Mapping Validation and Business Rules
The `legacy_mapping` service enforces the mapping lifecycle:

| Operation | Purpose | Validation |
|---|---|---|
| `active_mapping(occurrence_id)` | Find the single active mapping | Returns None if no active mapping exists |
| `map_occurrence(...)` | Create the first authoritative mapping | Occurrence must be slotless, offering must exist, terms must match, no active mapping already |
| `supersede(...)` | Replace an active mapping while keeping history | Existing active mapping required, new offering must differ, append-only history preserved |
| `unmapped_total()` | Count slotless occurrences without active mappings | Used for global backlog reporting |
| `any_unmapped()` | Boolean gate for HOD reports | Global check independent of range or filters |
| `release_for_deleted_occurrence(...)` | Supersede mapping before deleting an occurrence | Ensures D15 closure can delete occurrences without blocking on mapping history |

```mermaid
flowchart TD
Start([Mapping Request]) --> ValidateInputs["Validate mapped_by and reason"]
ValidateInputs --> ValidateOccurrence["Lock and validate occurrence"]
ValidateOccurrence --> IsSlotless{"Occurrence slotless?"}
IsSlotless --> |No| ErrorNotLegacy["Return occurrence_not_legacy"]
IsSlotless --> |Yes| ValidateOffering["Load and validate offering"]
ValidateOffering --> TermMatch{"Terms match?"}
TermMatch --> |No| ErrorTermConflict["Return term_conflict"]
TermMatch --> |Yes| ActiveCheck{"Active mapping exists?"}
ActiveCheck --> |Yes and creating| ErrorAlreadyMapped["Return already_mapped"]
ActiveCheck --> |No and creating| CreateEntry["Create mapping entry"]
ActiveCheck --> |Yes and superseding| LoadCurrent["Load current active mapping"]
LoadCurrent --> SameOffering{"Same offering?"}
SameOffering --> |Yes| ErrorUnchanged["Return mapping_unchanged"]
SameOffering --> |No| MarkSuperseded["Set superseded_at on old row"]
CreateEntry --> Flush["Flush and return entry"]
MarkSuperseded --> CreateNewEntry["Create new mapping entry"]
CreateNewEntry --> Flush
Flush --> End([Success])
ErrorNotLegacy --> End
ErrorTermConflict --> End
ErrorAlreadyMapped --> End
ErrorUnchanged --> End
```

**Diagram sources**
- [legacy_mapping_service.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)

**Section sources**
- [legacy_mapping_service.py:16-214](file://backend/app/services/legacy_mapping.py#L16-L214)

### Database Guards and Consistency
The PostgreSQL layer provides strong guarantees that Python-level validation alone cannot provide under concurrency.

| Guard | Trigger Point | Protection |
|---|---|---|
| `legacy_occurrence_mapping_guard` | INSERT/UPDATE on `legacy_occurrence_mappings` | Validates occurrence existence, slotless requirement, snapshot consistency, offering existence, and term alignment |
| `legacy_occurrence_mapping_delete_guard` | DELETE on `legacy_occurrence_mappings` | Prevents deletion of mapping history |
| `scheduled_classes_release_legacy_mapping` | DELETE on `scheduled_classes` | Sets `superseded_at` on the active mapping before the occurrence is removed |
| `term_offering_active_mapping_guard` | DELETE on `term_offerings` | Blocks deletion of an offering referenced by an active mapping |
| `term_offering_scope_guard` | UPDATE of `term_id`/`section_id` on `term_offerings` | Blocks scope changes while an active mapping references the offering |
| `term_offering_active_mapping_commit_check` | Deferred constraint trigger on DELETE/UPDATE | Re-checks at COMMIT with a fresh snapshot to close race windows |

```mermaid
flowchart TD
InsertUpdate["Insert or Update Mapping"] --> CheckImmutable{"Is update on superseded row?"}
CheckImmutable --> |Yes| RejectImmutable["Reject: append-only"]
CheckImmutable --> |No| CheckFields{"Only superseded_at changed?"}
CheckFields --> |No| RejectImmutable
CheckFields --> |Yes| ValidateOccurrence["Validate scheduled_class"]
ValidateOccurrence --> Slotless{"slot_id is NULL?"}
Slotless --> |No| RejectSlotful["Reject: not legacy"]
Slotless --> |Yes| ValidateOffering["Validate term_offering"]
ValidateOffering --> TermCheck{"Term matches?"}
TermCheck --> |No| RejectTerm["Reject: term conflict"]
TermCheck --> |Yes| Accept["Accept mapping"]
DeleteOccurrence["Delete ScheduledClass"] --> ReleaseMapping["Supersede active mapping"]
DeleteOffering["Delete TermOffering"] --> HasActive{"Active mapping exists?"}
HasActive --> |Yes| BlockDelete["Block delete"]
HasActive --> |No| AllowDelete["Allow delete"]
```

**Diagram sources**
- [legacy_mapping.py:118-191](file://backend/app/models/legacy_mapping.py#L118-L191)
- [legacy_mapping.py:200-213](file://backend/app/models/legacy_mapping.py#L200-L213)
- [legacy_mapping.py:222-236](file://backend/app/models/legacy_mapping.py#L222-L236)
- [legacy_mapping.py:246-264](file://backend/app/models/legacy_mapping.py#L246-L264)
- [legacy_mapping.py:270-291](file://backend/app/models/legacy_mapping.py#L270-L291)
- [legacy_mapping.py:299-332](file://backend/app/models/legacy_mapping.py#L299-L332)
- [migrate_2_9.sql:68-161](file://backend/migrate_2_9.sql#L68-L161)
- [migrate_2_9.sql:163-179](file://backend/migrate_2_9.sql#L163-L179)
- [migrate_2_9.sql:181-204](file://backend/migrate_2_9.sql#L181-L204)
- [migrate_2_9.sql:206-230](file://backend/migrate_2_9.sql#L206-L230)
- [migrate_2_9.sql:232-269](file://backend/migrate_2_9.sql#L232-L269)

**Section sources**
- [legacy_mapping.py:108-333](file://backend/app/models/legacy_mapping.py#L108-L333)
- [migrate_2_9.sql:32-272](file://backend/migrate_2_9.sql#L32-L272)

### Historical Data Migration Strategy
The migration strategy is intentionally conservative:
- No automatic inference of sections from legacy data.
- Operators explicitly state associations with reasons.
- History is preserved through supersede, not overwrite.
- Backlog controls feature availability until all legacy rows are mapped.

#### Identifier Reconciliation
- `occurrence_id` refers to the legacy `ScheduledClass.id`.
- `offering_id` refers to the new `TermOffering.id`.
- The mapping captures the effective reporting scope through the linked `Section`.
- Snapshots ensure readability after the original occurrence is gone.

#### Data Transformation Process
1. Generate inventory using `legacy_mapping_inventory.py`.
2. Review unmapped slotless occurrences and available offerings.
3. Prepare a CSV with exactly four columns: `occurrence_id`, `offering_id`, `mapped_by`, `reason`.
4. Run importer without `--apply` to validate.
5. If validation passes, rerun with `--apply` to commit atomically.
6. Verify that HOD attendance reports become available once the backlog reaches zero.

```mermaid
flowchart TD
Start([Start Migration]) --> Prerequisites["Ensure base schema and migrate_2_9.sql applied"]
Prerequisites --> Inventory["Run legacy_mapping_inventory.py"]
Inventory --> Review["Review unmapped occurrences and offerings"]
Review --> PrepareCSV["Prepare mapping CSV"]
PrepareCSV --> DryRun["Run importer without --apply"]
DryRun --> Valid{"Validation passed?"}
Valid --> |No| FixErrors["Fix CSV errors and retry dry run"]
Valid --> |Yes| Apply["Run importer with --apply"]
Apply --> AtomicCommit["Atomic commit or full rollback"]
AtomicCommit --> BacklogCheck["Check unmapped_total()"]
BacklogCheck --> Complete{"Backlog zero?"}
Complete --> |No| ContinueMapping["Map remaining occurrences"]
Complete --> |Yes| EnableReports["HOD reports enabled"]
```

**Diagram sources**
- [legacy_mapping_inventory.py:103-169](file://backend/legacy_mapping_inventory.py#L103-L169)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)
- [legacy_mapping_service.py:70-88](file://backend/app/services/legacy_mapping.py#L70-L88)

**Section sources**
- [legacy_mapping_inventory.py:1-29](file://backend/legacy_mapping_inventory.py#L1-L29)
- [legacy_mapping_inventory.py:63-100](file://backend/legacy_mapping_inventory.py#L63-L100)
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)

### Legacy Data Import Procedures
The importer supports two modes:

| Mode | Behavior | Use Case |
|---|---|---|
| Dry run | Validates every row in a real transaction but rolls back | Safe testing of mapping files |
| Apply | Commits mappings atomically | Production migration |

Important behaviors:
- Header must be exactly `occurrence_id,offering_id,mapped_by,reason`.
- Duplicate occurrence IDs in the file are rejected.
- Positive integer IDs are required.
- Existing active mappings are replaced through the audited `supersede` path.
- Errors cause a full rollback; nothing is partially written.

**Section sources**
- [import_legacy_mappings.py:1-25](file://backend/import_legacy_mappings.py#L1-L25)
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [import_legacy_mappings.py:69-122](file://backend/import_legacy_mappings.py#L69-L122)

### Mapping Validation
Validation occurs at multiple layers:

| Layer | Checks |
|---|---|
| CSV parser | Column names, integer IDs, positive values, uniqueness per occurrence |
| Service layer | `mapped_by` non-empty and ≤ 128 characters, reason ≥ 3 characters, occurrence slotless, offering exists, term alignment, active mapping policy |
| Database layer | Occurrence existence, slotless requirement, snapshot consistency, offering existence, term alignment, append-only history, delete protection |

**Section sources**
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [legacy_mapping_service.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)
- [legacy_mapping.py:118-191](file://backend/app/models/legacy_mapping.py#L118-L191)

### Rollback Strategies
Rollback behavior differs by operation:

| Operation | Rollback Behavior |
|---|---|
| Inventory script | Explicitly rolls back session in `finally` block; strictly read-only |
| Importer dry run | Rolls back after validation; no data written |
| Importer apply | Rolls back on exception; commits atomically on success |
| Service mapping/supersede | Caller commits; failures raise `MappingError` |
| Database triggers | Raise exceptions that abort the transaction |

**Section sources**
- [legacy_mapping_inventory.py:167-169](file://backend/legacy_mapping_inventory.py#L167-L169)
- [import_legacy_mappings.py:106-117](file://backend/import_legacy_mappings.py#L106-L117)
- [legacy_mapping_service.py:152-193](file://backend/app/services/legacy_mapping.py#L152-L193)

### Audit Trail for Legacy Data Transformations
Every mapping decision is auditable:
- `mapped_by` records the operator identity.
- `mapped_at` records creation time.
- `reason` records the justification.
- `superseded_at` records replacement time.
- History rows are immutable and undeletable.
- Snapshots retain occurrence context after deletion.

```mermaid
flowchart TD
Decision["Operator Decision"] --> Record["Record mapped_by, mapped_at, reason"]
Record --> Snapshot["Snapshot occurrence_start_time and course_code"]
Snapshot --> Store["Store in legacy_occurrence_mappings"]
Store --> Immutable{"Append-only?"}
Immutable --> |Yes| History["History preserved"]
History --> Supersede{"Replacement needed?"}
Supersede --> |Yes| SetSuperseded["Set superseded_at on old row"]
SetSuperseded --> NewDecision["Create new active mapping"]
Supersede --> |No| Active["Row remains active"]
```

**Diagram sources**
- [legacy_mapping_service.py:139-149](file://backend/app/services/legacy_mapping.py#L139-L149)
- [legacy_mapping_service.py:173-193](file://backend/app/services/legacy_mapping.py#L173-L193)
- [legacy_mapping.py:75-82](file://backend/app/models/legacy_mapping.py#L75-L82)

**Section sources**
- [legacy_mapping_service.py:139-193](file://backend/app/services/legacy_mapping.py#L139-L193)
- [legacy_mapping.py:75-82](file://backend/app/models/legacy_mapping.py#L75-L82)

### Runtime Integration with Attendance Reports
Legacy mappings affect attendance reporting in two ways:

1. **Faculty warnings**: When a faculty member requests attendance for a range containing unmapped slotless occurrences, they receive a warning listing affected occurrence IDs.
2. **HOD report gating**: HOD attendance reports are disabled globally while any slotless occurrence lacks an active mapping. The refusal message is identical for every request to avoid leaking information about which ranges contain legacy data.

When a mapping exists, the attendance portal uses the mapping’s offering section to determine department scope and reporting term.

```mermaid
sequenceDiagram
participant Faculty as "Faculty User"
participant HOD as "HOD User"
participant API as "attendance_portal API"
participant Service as "attendance_portal service"
participant Legacy as "legacy_mapping service"
Faculty->>API : Request attendance for range
API->>Service : Build faculty attendance
Service->>Legacy : unmapped_occurrences(start, end)
Legacy-->>Service : Unmapped rows
Service-->>Faculty : Warning if unmapped rows exist
HOD->>API : Request HOD attendance report
API->>Service : Build HOD report
Service->>Legacy : any_unmapped()
Legacy-->>Service : True/False
Service-->>HOD : Refuse if unmapped; otherwise return report
```

**Diagram sources**
- [attendance_portal_service.py:115-129](file://backend/app/services/attendance_portal.py#L115-L129)
- [attendance_portal_service.py:132-147](file://backend/app/services/attendance_portal.py#L132-L147)
- [attendance_portal_api.py:32-53](file://backend/app/api/attendance_portal.py#L32-L53)

**Section sources**
- [attendance_portal_service.py:115-147](file://backend/app/services/attendance_portal.py#L115-L147)
- [attendance_portal_api.py:32-53](file://backend/app/api/attendance_portal.py#L32-L53)

## Dependency Analysis
The legacy integration has clear boundaries and controlled coupling:

```mermaid
graph LR
Inventory["legacy_mapping_inventory.py"] --> Models["LegacyOccurrenceMapping"]
Inventory --> Services["legacy_mapping service"]
Importer["import_legacy_mappings.py"] --> Services
Importer --> Models
API["attendance_portal API"] --> PortalService["attendance_portal service"]
PortalService --> LegacyService["legacy_mapping service"]
LegacyService --> Models
Models --> Migrations["migrate_2_9.sql"]
Occurrences["occurrences service"] --> LegacyService
```

**Diagram sources**
- [legacy_mapping_inventory.py:44-49](file://backend/legacy_mapping_inventory.py#L44-L49)
- [import_legacy_mappings.py:34-36](file://backend/import_legacy_mappings.py#L34-L36)
- [attendance_portal_api.py:9-9](file://backend/app/api/attendance_portal.py#L9-L9)
- [attendance_portal_service.py:25-25](file://backend/app/services/attendance_portal.py#L25-L25)
- [occurrences_service.py:197-215](file://backend/app/services/occurrences.py#L197-L215)

**Section sources**
- [legacy_mapping_inventory.py:44-49](file://backend/legacy_mapping_inventory.py#L44-L49)
- [import_legacy_mappings.py:34-36](file://backend/import_legacy_mappings.py#L34-L36)
- [attendance_portal_api.py:9-9](file://backend/app/api/attendance_portal.py#L9-L9)
- [attendance_portal_service.py:25-25](file://backend/app/services/attendance_portal.py#L25-L25)
- [occurrences_service.py:197-215](file://backend/app/services/occurrences.py#L197-L215)

## Performance Considerations
- The inventory query joins multiple tables but is intended for operator preparation, not high-frequency runtime use.
- `any_unmapped()` performs a simple existence check and is designed to be fast enough for API boundary gating.
- `unmapped_total()` counts all unmapped slotless occurrences; this is useful for backlog reporting but should not be called excessively.
- Database triggers add safety at the cost of additional checks on inserts, updates, deletes, and scoped updates.
- Lock ordering (`scheduled_classes` then `term_offerings`) avoids deadlocks between mapping insertion and offering mutation.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Migration Errors

| Symptom | Likely Cause | Resolution |
|---|---|---|
| CSV header mismatch | File has wrong column names | Ensure exactly `occurrence_id,offering_id,mapped_by,reason` |
| Non-positive ID | Invalid occurrence or offering ID | Use valid primary keys from the target database |
| Duplicate occurrence in file | Multiple rows for the same legacy occurrence | Keep exactly one mapping per occurrence |
| `occurrence_not_found` | Legacy occurrence ID does not exist | Verify occurrence exists in `scheduled_classes` |
| `occurrence_not_legacy` | Occurrence already has a slot | Only slotless occurrences require mapping |
| `offering_not_found` | Offering ID does not exist | Use a valid `TermOffering.id` |
| `term_conflict` | Occurrence term differs from offering term | Resolve term alignment before mapping |
| `already_mapped` | Active mapping already exists | Use `supersede` instead of `map_occurrence` |
| `not_mapped` | Supersede requested but no active mapping exists | Map first, then supersede |
| `mapping_unchanged` | Supersede targets the same offering | Change to a different offering |
| `legacy_scope_unavailable` | Unmapped legacy rows exist | Map all slotless occurrences or wait for backlog to reach zero |
| Schema missing error | `migrate_2_9.sql` not applied | Apply the migration before running inventory or importer |

**Section sources**
- [import_legacy_mappings.py:41-66](file://backend/import_legacy_mappings.py#L41-L66)
- [legacy_mapping_service.py:114-193](file://backend/app/services/legacy_mapping.py#L114-L193)
- [attendance_portal_service.py:115-147](file://backend/app/services/attendance_portal.py#L115-L147)
- [legacy_mapping_inventory.py:120-127](file://backend/legacy_mapping_inventory.py#L120-L127)

### Data Consistency Challenges During Migration
- **Concurrent deletion of occurrences**: The release trigger ensures the active mapping is superseded before the occurrence is deleted, preserving history.
- **Concurrent deletion of offerings**: Active mappings block deletion of their referenced offering; supersede first.
- **Scope drift**: Changing an offering’s term or section while an active mapping references it is blocked.
- **Race conditions**: A deferred constraint trigger re-checks at COMMIT with a fresh snapshot, closing the window where a delete waits on an insert lock.
- **Partial application risk**: The importer commits atomically; any failure rolls back the entire file.

**Section sources**
- [legacy_mapping.py:216-236](file://backend/app/models/legacy_mapping.py#L216-L236)
- [legacy_mapping.py:239-264](file://backend/app/models/legacy_mapping.py#L239-L264)
- [legacy_mapping.py:267-291](file://backend/app/models/legacy_mapping.py#L267-L291)
- [legacy_mapping.py:294-332](file://backend/app/models/legacy_mapping.py#L294-L332)
- [import_legacy_mappings.py:106-117](file://backend/import_legacy_mappings.py#L106-L117)

## Conclusion
The legacy system integration in EduLedger prioritizes correctness, auditability, and operator control over automation. `LegacyOccurrenceMapping` bridges old slotless occurrences with new section-based reporting without inferring relationships from ambiguous historical data. The migration process requires explicit operator decisions, validated through both application logic and PostgreSQL constraints. Feature availability is gated until the mapping backlog is cleared, ensuring that legacy data does not produce incomplete or misleading attendance reports.

For successful migration:
- Always generate the inventory first.
- Validate mapping files with a dry run.
- Apply mappings atomically.
- Monitor the global unmapped backlog.
- Treat mapping history as immutable audit evidence.
- Use supersede for corrections rather than editing existing rows.

[No sources needed since this section summarizes without analyzing specific files]