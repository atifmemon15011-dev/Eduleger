# System Administration Panel

<cite>
**Referenced Files in This Document**   
- [AdminPage.jsx](file://frontend/src/pages/AdminPage.jsx)
- [WorkloadAuditLogCard.jsx](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx)
- [ExportReportCard.jsx](file://frontend/src/components/ExportReportCard.jsx)
- [GradeCorrectionsCard.jsx](file://frontend/src/components/GradeCorrectionsCard.jsx)
- [admin.py](file://backend/app/api/admin.py)
- [governance.py](file://backend/app/api/governance.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [workload.py](file://backend/app/services/workload.py)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Security and Compliance](#security-and-compliance)
9. [Troubleshooting Guide](#troubleshooting-guide)
10. [Conclusion](#conclusion)

## Introduction
This document explains the system administration panel and the workload audit log interface for EduLedger. It covers:

- The admin dashboard layout, governance status display, institutional export tooling, grade correction oversight, and the faculty workload audit log.
- How on-chain anchors are created for class outcomes, how substitute credit is handled, and how administrators can monitor verification activity.
- Administrative operations such as device rebinding, system bootstrap, health monitoring through governance status, and audit trail analysis.
- Security considerations including role-based access, one-time root locking, multi-signature record changes, and compliance reporting.

The documentation is organized so that both technical readers and administrators can understand what each component does, where it lives in the codebase, and how it interacts with the backend and blockchain contracts.

## Project Structure
The administration features span three layers:

- Frontend pages and components render the admin dashboard and audit log UI.
- Backend API routes expose administrative endpoints and orchestrate database and blockchain operations.
- Solidity contracts enforce immutable governance and audit rules on-chain.

```mermaid
graph TB
subgraph "Frontend"
AdminPage["AdminPage.jsx"]
WorkloadAuditLogCard["WorkloadAuditLogCard.jsx"]
ExportReportCard["ExportReportCard.jsx"]
GradeCorrectionsCard["GradeCorrectionsCard.jsx"]
end
subgraph "Backend"
GovernanceAPI["governance.py"]
AdminAPI["admin.py"]
AuditTrailService["audit_trail.py"]
WorkloadService["workload.py"]
end
subgraph "Blockchain"
GovernanceRegistry["GovernanceRegistry.sol"]
RecordAuditTrail["RecordAuditTrail.sol"]
end
AdminPage --> WorkloadAuditLogCard
AdminPage --> ExportReportCard
AdminPage --> GradeCorrectionsCard
AdminPage --> GovernanceAPI
WorkloadAuditLogCard --> WorkloadService
GradeCorrectionsCard --> AuditTrailService
GovernanceAPI --> GovernanceRegistry
AuditTrailService --> RecordAuditTrail
```

**Diagram sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)
- [WorkloadAuditLogCard.jsx:1-224](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L1-L224)
- [ExportReportCard.jsx:1-250](file://frontend/src/components/ExportReportCard.jsx#L1-L250)
- [GradeCorrectionsCard.jsx:1-233](file://frontend/src/components/GradeCorrectionsCard.jsx#L1-L233)
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [workload.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

**Section sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [workload.py:1-356](file://backend/app/services/workload.py#L1-L356)

## Core Components
The admin dashboard is composed of four main areas:

| Area | Responsibility | Primary File | Key Behavior |
|---|---|---|---|
| Governance status card | Shows whether the system root is locked on-chain and whether an ADMIN user exists | [AdminPage.jsx:12-63](file://frontend/src/pages/AdminPage.jsx#L12-L63) | Calls `/governance/status` and displays lock state, root admin address, and admin account presence |
| Institutional export card | Exports monthly attendance and workload data for all institution classes | [ExportReportCard.jsx:222-249](file://frontend/src/components/ExportReportCard.jsx#L222-L249) | Loads timetable classes and exposes month, faculty, class, and format filters |
| Grade corrections card | Displays pending grade correction proposals and allows HOD review | [GradeCorrectionsCard.jsx:1-233](file://frontend/src/components/GradeCorrectionsCard.jsx#L1-L233) | Lists proposals, supports approve/reject actions, and shows IPFS evidence links |
| Workload audit log card | Monitors every anchored faculty session outcome | [WorkloadAuditLogCard.jsx:1-224](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L1-L224) | Fetches `/faculty/logs`, shows conductor, credited professor, status chips, timestamps, and transaction hashes |

Administrative backend capabilities include:

| Capability | Endpoint or Service | Purpose |
|---|---|---|
| Device rebinding | `POST /api/v1/admin/rebind-device` | Force-bind a new device to a student; clears old device secret |
| Governance bootstrap | `POST /api/v1/auth/bootstrap/admin` | Locks the system root on-chain and creates the System Admin account |
| Governance status | `GET /api/v1/governance/status` | Public read-only view of root lock and admin existence |
| Multi-signature audit trail | `audit_trail.py` | Propose, approve, and read record-change proposals on `RecordAuditTrail` |
| Workload anchoring | `workload.py` | Anchor class outcomes on `WorkloadLedger` and derive CONDUCTED or zero-student states |

**Section sources**
- [AdminPage.jsx:65-85](file://frontend/src/pages/AdminPage.jsx#L65-L85)
- [ExportReportCard.jsx:45-113](file://frontend/src/components/ExportReportCard.jsx#L45-L113)
- [GradeCorrectionsCard.jsx:28-116](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L116)
- [WorkloadAuditLogCard.jsx:21-89](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L21-L89)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [workload.py:107-222](file://backend/app/services/workload.py#L107-L222)

## Architecture Overview
The administration panel integrates frontend cards, backend services, and immutable on-chain records.

```mermaid
sequenceDiagram
participant AdminUI as "AdminPage.jsx"
participant GovernanceAPI as "governance.py"
participant GovernanceContract as "GovernanceRegistry.sol"
participant WorkloadUI as "WorkloadAuditLogCard.jsx"
participant WorkloadService as "workload.py"
participant WorkloadContract as "WorkloadLedger.sol"
AdminUI->>GovernanceAPI : GET /governance/status
GovernanceAPI->>GovernanceContract : root_status()
GovernanceContract-->>GovernanceAPI : locked, rootAdmin
GovernanceAPI-->>AdminUI : {locked, rootAdmin, adminUserExists}
WorkloadUI->>WorkloadService : GET /faculty/logs
WorkloadService->>WorkloadContract : getWorkloadLog(classId)
WorkloadContract-->>WorkloadService : logged, status, timestamp
WorkloadService-->>WorkloadUI : audit rows with tx hash
```

**Diagram sources**
- [AdminPage.jsx:18-28](file://frontend/src/pages/AdminPage.jsx#L18-L28)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [GovernanceRegistry.sol:101-111](file://contracts/contracts/GovernanceRegistry.sol#L101-L111)
- [WorkloadAuditLogCard.jsx:38-63](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L38-L63)
- [workload.py:174-196](file://backend/app/services/workload.py#L174-L196)

## Detailed Component Analysis

### Admin Dashboard Page
The admin dashboard composes several read-only and operational cards. Its primary responsibilities are:

- Displaying governance status from the backend.
- Rendering the institutional export card for system-wide reporting.
- Showing grade correction oversight reserved for HOD decisions.
- Embedding the workload audit log card for faculty session verification.

```mermaid
flowchart TD
Start(["AdminPage renders"]) --> GovernanceStatus["Render GovernanceStatusCard"]
GovernanceStatus --> LoadStatus["Call /governance/status"]
LoadStatus --> ExportCard["Render InstitutionExportCard"]
ExportCard --> GradeCorrections["Render GradeCorrectionsCard"]
GradeCorrections --> WorkloadLog["Render WorkloadAuditLogCard"]
WorkloadLog --> End(["Dashboard ready"])
```

**Diagram sources**
- [AdminPage.jsx:65-85](file://frontend/src/pages/AdminPage.jsx#L65-L85)
- [AdminPage.jsx:12-63](file://frontend/src/pages/AdminPage.jsx#L12-L63)

**Section sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)

### Workload Audit Log Card
The workload audit log card is the central monitoring surface for faculty session verification. It:

- Loads the latest workload entries from `/faculty/logs`.
- Resolves professor names from the timetable classes endpoint without blocking the log load.
- Displays class identifiers, credited professors, conductors, status chips, timestamps, and on-chain transaction hashes.
- Supports copying transaction hashes and handling partial failures gracefully.

Key behaviors:

| Feature | Implementation Detail |
|---|---|
| Parallel loading | Uses parallel settlement of logs and timetable classes |
| Substitute tracking | Marks entries where the credited professor differs from the conductor |
| Zero-student sessions | Shows a “Conducted” status with a “0 present” chip |
| Late sessions | Adds a “Late Nm” chip when a conducted session started late |
| Transaction hash UX | Shortens the hash, copies it to clipboard, and shows full hash on hover |

```mermaid
flowchart TD
Init(["WorkloadAuditLogCard mounts"]) --> LoadLogs["Load /faculty/logs and timetable classes"]
LoadLogs --> LogsOK{"Logs loaded?"}
LogsOK --> |No| ShowError["Show load error banner"]
LogsOK --> |Yes| RenderTable["Render table rows"]
RenderTable --> StatusChips["Apply status, late, zero-student chips"]
StatusChips --> CopyHash["Copy on-chain tx hash on click"]
CopyHash --> Refresh["Refresh button reloads data"]
```

**Diagram sources**
- [WorkloadAuditLogCard.jsx:38-77](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L38-L77)
- [WorkloadAuditLogCard.jsx:121-197](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L121-L197)

**Section sources**
- [WorkloadAuditLogCard.jsx:1-224](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L1-L224)

### Institutional Export Card
The institutional export card enables administrators to download monthly reports covering attendance and workload check-ins. It:

- Computes the current month using the same timezone used by the backend.
- Optionally filters by faculty and class when rendered inside the HOD/Admin dashboards.
- Downloads Excel or CSV files via authenticated blob downloads.
- Provides success and error banners based on export results.

```mermaid
flowchart TD
Mount["InstitutionExportCard mounts"] --> LoadClasses["Load timetable classes"]
LoadClasses --> Form["Render month, faculty, class, format form"]
Form --> Submit["Submit export request"]
Submit --> Download["Download blob file"]
Download --> Success["Show saved filename"]
Submit --> Error["Show export error"]
```

**Diagram sources**
- [ExportReportCard.jsx:21-28](file://frontend/src/components/ExportReportCard.jsx#L21-L28)
- [ExportReportCard.jsx:84-107](file://frontend/src/components/ExportReportCard.jsx#L84-L107)
- [ExportReportCard.jsx:222-249](file://frontend/src/components/ExportReportCard.jsx#L222-L249)

**Section sources**
- [ExportReportCard.jsx:1-250](file://frontend/src/components/ExportReportCard.jsx#L1-L250)

### Grade Corrections Card
The grade corrections card provides oversight of record-change proposals. It:

- Loads corrections from `/grades/corrections`.
- Sorts pending items first.
- Allows HOD users to approve or reject pending proposals.
- Links to IPFS evidence when available.
- Shows transaction hashes for on-chain approvals.

```mermaid
flowchart TD
Load["Load corrections"] --> List["Render proposal list"]
List --> Decision{"HOD review enabled?"}
Decision --> |No| ReadOnly["Read-only view"]
Decision --> |Yes| Action["Approve or Reject action"]
Action --> Approve["Approve -> on-chain approval"]
Action --> Reject["Reject -> local rejection reason"]
Approve --> Update["Update row and show transaction hash"]
Reject --> ClearLock["Clear local lock without changing grade"]
```

**Diagram sources**
- [GradeCorrectionsCard.jsx:52-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L52-L104)
- [GradeCorrectionsCard.jsx:151-229](file://frontend/src/components/GradeCorrectionsCard.jsx#L151-L229)

**Section sources**
- [GradeCorrectionsCard.jsx:1-233](file://frontend/src/components/GradeCorrectionsCard.jsx#L1-L233)

### Backend Administrative Operations

#### Device Rebinding
The device rebinding endpoint allows administrators to replace a student’s bound device. It validates inputs, ensures the new device is not already bound to another student, clears the previous device secret, and returns metadata about the change.

```mermaid
flowchart TD
Request["POST /admin/rebind-device"] --> Validate["Validate student_id and device_id"]
Validate --> FindStudent["Find student by id"]
FindStudent --> Conflict{"Device already taken?"}
Conflict --> |Yes| ReturnConflict["Return conflict error"]
Conflict --> |No| ClearSecret["Clear previous device secret"]
ClearSecret --> Bind["Bind new device_id"]
Bind --> Response["Return student, previous_device_id, device_secret_cleared"]
```

**Diagram sources**
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)

**Section sources**
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)

#### Governance Bootstrap and Status
The governance bootstrap flow locks the system root on-chain before creating the local ADMIN account. The governance status endpoint exposes the lock state and admin presence for the frontend.

```mermaid
sequenceDiagram
participant Client as "Bootstrap Client"
participant GovernanceAPI as "governance.py"
participant Blockchain as "Blockchain"
participant Database as "Database"
Client->>GovernanceAPI : POST /auth/bootstrap/admin
GovernanceAPI->>Blockchain : lockRoot(ADMIN_ROOT_ADDRESS)
Blockchain-->>GovernanceAPI : receipt
GovernanceAPI->>Database : Create or reuse ADMIN user
Database-->>GovernanceAPI : user
GovernanceAPI-->>Client : {message, user, locked, transactionHash, blockNumber}
```

**Diagram sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

### On-Chain Audit Trail and Workload Anchoring

#### Multi-Signature Record Audit Trail
The audit trail service implements a two-signature workflow:

- An instructor proposes a record change with an IPFS CID.
- A HOD or Exam Controller approves it.
- Once two valid signatures exist, the proposal executes and emits an immutable `RecordUpdated` event.

```mermaid
classDiagram
class AuditTrailService {
+propose_change(student_id, field, old_value, new_value, ipfs_cid) dict
+approve_proposal(proposal_id, role) dict
+get_proposal(proposal_id) dict
}
class RecordAuditTrail {
+INSTRUCTOR_ROLE
+HOD_ROLE
+EXAM_CONTROLLER_ROLE
+REQUIRED_SIGNATURES : 2
+proposeChange(...)
+approve(proposalId)
+getProposal(proposalId)
+proposalCount()
}
AuditTrailService --> RecordAuditTrail : "signs transactions and reads proposals"
```

**Diagram sources**
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [RecordAuditTrail.sol:24-76](file://contracts/contracts/RecordAuditTrail.sol#L24-L76)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)

**Section sources**
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

#### Workload Ledger Anchoring
The workload service anchors class outcomes on-chain and derives their final status:

- If attendance check-ins exist, the class is marked `CONDUCTED`.
- If a session was started but no capture occurred, it may be marked `CONDUCTED_ZERO_STUDENTS`.
- If no session was started, it remains un-conducted until captured or flagged.
- Each anchor includes a transaction hash stored in the local `SessionLog`.

```mermaid
flowchart TD
Class["ScheduledClass"] --> CheckExisting{"SessionLog exists?"}
CheckExisting --> |Yes| Done["No new anchor"]
CheckExisting --> |No| HasCheckIns{"Any attendance check-ins?"}
HasCheckIns --> |Yes| Conducted["Anchor CONDUCTED"]
HasCheckIns --> |No| SessionStarted{"Session started?"}
SessionStarted --> |No| Unconducted["Leave UNCONDUCTED"]
SessionStarted --> |Yes| ZeroStudents["Anchor CONDUCTED_ZERO_STUDENTS"]
Conducted --> Store["Store SessionLog with tx hash"]
ZeroStudents --> Store
```

**Diagram sources**
- [workload.py:295-347](file://backend/app/services/workload.py#L295-L347)
- [workload.py:199-222](file://backend/app/services/workload.py#L199-L222)

**Section sources**
- [workload.py:1-356](file://backend/app/services/workload.py#L1-L356)

## Dependency Analysis
The administration panel depends on several layered relationships:

```mermaid
graph LR
AdminPage["AdminPage.jsx"] --> GovernanceAPI["governance.py"]
AdminPage --> WorkloadAuditLogCard["WorkloadAuditLogCard.jsx"]
AdminPage --> ExportReportCard["ExportReportCard.jsx"]
AdminPage --> GradeCorrectionsCard["GradeCorrectionsCard.jsx"]
WorkloadAuditLogCard --> WorkloadService["workload.py"]
GradeCorrectionsCard --> AuditTrailService["audit_trail.py"]
GovernanceAPI --> GovernanceRegistry["GovernanceRegistry.sol"]
AuditTrailService --> RecordAuditTrail["RecordAuditTrail.sol"]
WorkloadService --> WorkloadLedger["WorkloadLedger.sol"]
```

**Diagram sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)
- [WorkloadAuditLogCard.jsx:1-224](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L1-L224)
- [ExportReportCard.jsx:1-250](file://frontend/src/components/ExportReportCard.jsx#L1-L250)
- [GradeCorrectionsCard.jsx:1-233](file://frontend/src/components/GradeCorrectionsCard.jsx#L1-L233)
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [workload.py:1-356](file://backend/app/services/workload.py#L1-L356)

**Section sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)
- [workload.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

## Performance Considerations
- Parallel loading reduces perceived latency in the workload audit log by fetching logs and timetable classes concurrently.
- Read-only governance status avoids unnecessary writes and keeps the bootstrap path safe.
- Export reports use authenticated blob downloads, which are efficient for large datasets while preserving bearer token security.
- On-chain operations are guarded by pre-checks and idempotent helpers to avoid duplicate anchors and redundant chain calls.

[No sources needed since this section provides general guidance]

## Security and Compliance

### Administrative Access and Permissions
- Device rebinding requires HOD or ADMIN roles through the authentication decorator.
- Governance bootstrap uses a shared secret plus an immutable on-chain lock, ensuring only one system root can be established.
- Grade correction approvals require approver roles mapped to HOD or Exam Controller signers.

### Permission Levels
| Role | Allowed Actions |
|---|---|
| ADMIN | System bootstrap, device rebinding, institutional reporting |
| HOD | Approve grade corrections, institutional export filtering |
| INSTRUCTOR | Propose record changes with supporting IPFS evidence |
| EXAM_CONTROLLER | Approve grade corrections alongside HOD |

### Audit Compliance Reporting
- Every workload anchor includes an on-chain transaction hash visible in the audit log.
- Grade corrections maintain a multi-signature proposal lifecycle with IPFS evidence.
- Governance registry permanently locks the system root, preventing later reconfiguration.
- Export reports provide auditable monthly summaries of attendance and workload events.

**Section sources**
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

## Troubleshooting Guide

### Workload Audit Log Fails to Load
- Symptoms: Error banner showing workload load failure, last successful rows still displayed.
- Likely causes: Backend `/faculty/logs` unavailable, timetable class resolution failed, or blockchain node unreachable.
- Resolution steps:
  - Refresh the card to retry loading.
  - Check browser console for API errors.
  - Verify backend availability and blockchain RPC configuration.

**Section sources**
- [WorkloadAuditLogCard.jsx:38-77](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L38-L77)
- [WorkloadAuditLogCard.jsx:201-220](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L201-L220)

### Governance Status Cannot Be Loaded
- Symptoms: Governance status card shows an error instead of lock state.
- Likely causes: Blockchain node unreachable, GovernanceRegistry ABI/address unknown, or network timeout.
- Resolution steps:
  - Confirm the blockchain node is running.
  - Verify `GARDEN_RPC_URL` or configured RPC endpoint.
  - Ensure GovernanceRegistry deployment artifact exists.

**Section sources**
- [AdminPage.jsx:18-28](file://frontend/src/pages/AdminPage.jsx#L18-L28)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)

### Grade Correction Approval Fails
- Symptoms: Action error banner after attempting to approve or reject a correction.
- Likely causes: Invalid role, missing proposal, already executed proposal, or blockchain revert.
- Resolution steps:
  - Confirm the signer holds the required approver role.
  - Check the proposal ID and on-chain status.
  - Review IPFS evidence validity if required.

**Section sources**
- [GradeCorrectionsCard.jsx:69-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L69-L104)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

### Device Rebinding Conflicts
- Symptoms: Conflict error indicating the device is already bound to another student.
- Likely causes: Duplicate device ID submission or stale device binding.
- Resolution steps:
  - Verify the new device ID is unique.
  - Use the correct student ID.
  - Retry after resolving device conflicts.

**Section sources**
- [admin.py:33-53](file://backend/app/api/admin.py#L33-L53)

## Conclusion
The system administration panel provides a secure, auditable interface for managing institutional settings, user roles, and global policy enforcement. The workload audit log card offers transparent visibility into faculty session verification, substitute credit tracking, and on-chain anchoring activities. Combined with governance bootstrap, multi-signature audit trails, and institutional export tools, the system supports strong administrative control, compliance reporting, and operational reliability.

[No sources needed since this section summarizes without analyzing specific files]