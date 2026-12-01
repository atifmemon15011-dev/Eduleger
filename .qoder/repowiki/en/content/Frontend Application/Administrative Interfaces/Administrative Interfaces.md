# Administrative Interfaces

<cite>
**Referenced Files in This Document**
- [HodPage.jsx](file://frontend/src/pages/HodPage.jsx)
- [AdminPage.jsx](file://frontend/src/pages/AdminPage.jsx)
- [PendingApprovalsCard.jsx](file://frontend/src/components/hod/PendingApprovalsCard.jsx)
- [RecordHistoryCard.jsx](file://frontend/src/components/hod/RecordHistoryCard.jsx)
- [WorkloadAuditLogCard.jsx](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx)
- [GradeCorrectionsCard.jsx](file://frontend/src/components/GradeCorrectionsCard.jsx)
- [admin.py](file://backend/app/api/admin.py)
- [governance.py](file://backend/app/api/governance.py)
- [records.py](file://backend/app/api/records.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [workload.js](file://frontend/src/lib/workload.js)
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
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
This document explains the administrative and governance interfaces for EduLedger, focusing on:
- The HOD dashboard for pending approvals, record history viewing, and audit trail management.
- The admin panel for system configuration, user management, institutional settings, workload auditing, approval workflow management, and governance decision tracking.
- The multi-signature approval process visualization and audit compliance reporting features.

The interfaces combine React frontend components with Flask backend endpoints and two core Solidity contracts: a one-time system root lock registry and a multi-signature audit trail for academic records.

## Project Structure
The administrative UI is split across role-based pages and reusable cards:
- HOD page: timetable upload, institution export, grade correction review, and workload audit log.
- Admin page: governance status, institution export, read-only grade corrections, and workload audit log.
- Shared cards: pending approvals, executed record history, workload audit log, and grade corrections.

```mermaid
graph TB
subgraph "Frontend"
Hod["HodPage.jsx"]
Admin["AdminPage.jsx"]
Pending["PendingApprovalsCard.jsx"]
History["RecordHistoryCard.jsx"]
AuditLog["WorkloadAuditLogCard.jsx"]
Grades["GradeCorrectionsCard.jsx"]
end
subgraph "Backend API"
GovAPI["governance.py"]
RecAPI["records.py"]
AdminAPI["admin.py"]
AuditSvc["audit_trail.py"]
end
subgraph "Blockchain"
GovReg["GovernanceRegistry.sol"]
RecTrail["RecordAuditTrail.sol"]
end
Hod --> Pending
Hod --> History
Hod --> AuditLog
Hod --> Grades
Admin --> AuditLog
Admin --> Grades
Pending --> RecAPI
History --> RecAPI
AuditLog --> RecAPI
Grades --> RecAPI
Admin --> GovAPI
RecAPI --> AuditSvc
AuditSvc --> RecTrail
GovAPI --> GovReg
```

**Diagram sources**
- [HodPage.jsx:134-146](file://frontend/src/pages/HodPage.jsx#L134-L146)
- [AdminPage.jsx:71-83](file://frontend/src/pages/AdminPage.jsx#L71-L83)
- [PendingApprovalsCard.jsx:23-34](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L23-L34)
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [WorkloadAuditLogCard.jsx:21-29](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L21-L29)
- [GradeCorrectionsCard.jsx:28-34](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L34)
- [governance.py:1-10](file://backend/app/api/governance.py#L1-L10)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [audit_trail.py:1-11](file://backend/app/services/audit_trail.py#L1-L11)
- [GovernanceRegistry.sol:4-23](file://contracts/contracts/GovernanceRegistry.sol#L4-L23)
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)

**Section sources**
- [HodPage.jsx:134-146](file://frontend/src/pages/HodPage.jsx#L134-L146)
- [AdminPage.jsx:65-83](file://frontend/src/pages/AdminPage.jsx#L65-L83)

## Core Components
- HOD Dashboard: Provides timetable import, institution-wide export, grade correction review with approval/rejection, and an institution-wide workload audit log.
- Admin Dashboard: Shows governance status (on-chain root lock and admin account presence), institution-wide export, read-only grade correction oversight, and the faculty workload audit log.
- Pending Approvals Card: Lists locally mirrored pending proposals and allows the HOD to co-sign; once the second signature is collected, the change executes on-chain.
- Record History Card: Displays executed changes co-signed from the current session, including transaction hashes, block numbers, signature counts, and IPFS evidence links.
- Workload Audit Log Card: Renders every class outcome anchored on the faculty workload ledger, including student scans, zero-attendance declarations, substitute coverage, and auto-flagged unconducted classes.
- Grade Corrections Card: Presents course-specific grade correction requests with justification, IPFS evidence, and HOD decision controls when enabled.

**Section sources**
- [HodPage.jsx:134-146](file://frontend/src/pages/HodPage.jsx#L134-L146)
- [AdminPage.jsx:65-83](file://frontend/src/pages/AdminPage.jsx#L65-L83)
- [PendingApprovalsCard.jsx:23-34](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L23-L34)
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [WorkloadAuditLogCard.jsx:21-29](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L21-L29)
- [GradeCorrectionsCard.jsx:28-34](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L34)

## Architecture Overview
Administrative workflows are governed by role-based access and on-chain anchors:
- Governance bootstrap locks the system root address permanently via GovernanceRegistry before creating the System Admin account.
- Academic record changes use RecordAuditTrail: instructors propose changes with IPFS evidence; HOD or Exam Controller approvals provide the second signature required for execution.
- The HOD dashboard uses a local mirror of pending proposals for fast listing while reading authoritative state from the contract.
- The admin dashboard reads governance status and displays institution-wide audit logs tied to on-chain transactions.

```mermaid
sequenceDiagram
participant HOD as "HOD Dashboard"
participant API as "records.py"
participant Svc as "audit_trail.py"
participant Chain as "RecordAuditTrail.sol"
HOD->>API : GET /records/pending
API-->>HOD : Pending proposals (local mirror)
HOD->>API : POST /records/{id}/approve {role : "hod"}
API->>Svc : approve_proposal(id,"hod")
Svc->>Chain : approve(proposalId)
Chain-->>Svc : Receipt + events
Svc-->>API : Execution result
API-->>HOD : Executed response with tx hash and block number
```

**Diagram sources**
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)

## Detailed Component Analysis

### HOD Dashboard
The HOD dashboard composes:
- Timetable upload card for importing dated class occurrences.
- Institution export card for exporting institutional data.
- Grade corrections card with review controls enabled.
- Workload audit log card showing institution-wide outcomes.

```mermaid
flowchart TD
Start(["HOD Page"]) --> Upload["Timetable Upload"]
Start --> Export["Institution Export"]
Start --> Corrections["Grade Corrections (canReview)"]
Start --> Audit["Workload Audit Log"]
Corrections --> Decision{"Approve or Reject?"}
Decision --> |Approve| Onchain["On-chain approval flow"]
Decision --> |Reject| LocalLock["Release local lock without changing grade"]
```

**Diagram sources**
- [HodPage.jsx:134-146](file://frontend/src/pages/HodPage.jsx#L134-L146)
- [GradeCorrectionsCard.jsx:69-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L69-L104)

**Section sources**
- [HodPage.jsx:12-146](file://frontend/src/pages/HodPage.jsx#L12-L146)
- [GradeCorrectionsCard.jsx:28-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L104)

### Admin Dashboard
The admin dashboard provides:
- Governance status card that reads the on-chain root lock and checks whether an ADMIN user exists.
- Institution export card.
- Read-only grade corrections list (no review controls).
- Workload audit log card.

```mermaid
flowchart TD
AdminStart(["Admin Page"]) --> GovStatus["Governance Status"]
AdminStart --> Export["Institution Export"]
AdminStart --> ReadOnlyGrades["Grade Corrections (read-only)"]
AdminStart --> AuditLog["Workload Audit Log"]
GovStatus --> CheckChain["Read GovernanceRegistry.locked + rootAdmin"]
GovStatus --> CheckDB["Check if ADMIN user exists"]
```

**Diagram sources**
- [AdminPage.jsx:12-63](file://frontend/src/pages/AdminPage.jsx#L12-L63)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)

**Section sources**
- [AdminPage.jsx:12-83](file://frontend/src/pages/AdminPage.jsx#L12-L83)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)

### Multi-Signature Approval Workflow
The approval workflow enforces a two-of-two signature model:
- Instructor proposes a change with IPFS evidence.
- HOD or Exam Controller approves; upon reaching the threshold, the proposal executes and emits an immutable event.

```mermaid
classDiagram
class RecordAuditTrail {
+proposeChange(studentId, field, oldValue, newValue, ipfsCid)
+approve(proposalId)
+getProposal(proposalId)
+proposalCount()
<<Solidity Contract>>
}
class AuditTrailService {
+propose_change(...)
+approve_proposal(proposal_id, role)
+get_proposal(proposal_id)
}
class RecordsAPI {
+propose()
+approve(proposal_id)
+get_record(proposal_id)
+pending_records()
}
RecordAuditTrail <.. AuditTrailService : "called by"
AuditTrailService <.. RecordsAPI : "used by"
```

**Diagram sources**
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [records.py:56-245](file://backend/app/api/records.py#L56-L245)

**Section sources**
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [records.py:56-245](file://backend/app/api/records.py#L56-L245)

### Governance Bootstrap and Root Lock
System initialization requires locking the root administrative address on-chain before creating the System Admin account. The bootstrap endpoint validates a shared secret, institutional email domain, and chain state.

```mermaid
sequenceDiagram
participant Client as "Bootstrap Client"
participant API as "governance.py"
participant Chain as "GovernanceRegistry.sol"
participant DB as "User Store"
Client->>API : POST /auth/bootstrap/admin
API->>API : Validate BOOTSTRAP_ADMIN_SECRET + email domain
API->>Chain : lockRoot(ADMIN_ROOT_ADDRESS)
Chain-->>API : Locked receipt
API->>DB : Create or reuse ADMIN user
API-->>Client : 201 with locked=true, rootAdmin, transactionHash
```

**Diagram sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [governance.py:1-10](file://backend/app/api/governance.py#L1-L10)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [GovernanceRegistry.sol:4-23](file://contracts/contracts/GovernanceRegistry.sol#L4-L23)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

### Workload Audit Log Interface
The workload audit log presents every class outcome anchored on the faculty workload ledger. It shows:
- Class identifiers and room details.
- Credited professor and conductor (including substitutes).
- Status chips (Conducted, Conducted — Zero Attendance, Unconducted).
- Timestamps and short on-chain transaction hashes with copy-to-clipboard support.

```mermaid
flowchart TD
Load["GET /faculty/logs + loadTimetableClasses"] --> Render["Render table rows"]
Render --> Status["Map status to chip labels"]
Render --> Names["Resolve professor names where available"]
Render --> Tx["Shorten and copy on-chain tx hash"]
```

**Diagram sources**
- [WorkloadAuditLogCard.jsx:38-63](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L38-L63)
- [WorkloadAuditLogCard.jsx:133-194](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L133-L194)
- [workload.js:31-47](file://frontend/src/lib/workload.js#L31-L47)

**Section sources**
- [WorkloadAuditLogCard.jsx:21-29](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L21-L29)
- [WorkloadAuditLogCard.jsx:38-63](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L38-L63)
- [WorkloadAuditLogCard.jsx:133-194](file://frontend/src/components/admin/WorkloadAuditLogCard.jsx#L133-L194)
- [workload.js:31-47](file://frontend/src/lib/workload.js#L31-L47)

### Record History Viewing
The record history view shows executed changes co-signed from the current browser session, including:
- Proposal ID, student ID, field, old/new values.
- Transaction hash, block number, signature count.
- IPFS evidence link.

A warning banner notes that there is no backend endpoint yet to list executed proposals; this panel reflects only co-signed executions during the session.

**Section sources**
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [RecordHistoryCard.jsx:47-86](file://frontend/src/components/hod/RecordHistoryCard.jsx#L47-L86)

### Approval Workflow Management
Approval management is handled through:
- Pending approvals listing from the local mirror.
- One-at-a-time approval calls to avoid nonce collisions.
- Immediate feedback with executed state and brief display before removal from the pending list.

```mermaid
flowchart TD
List["Load pending proposals"] --> Select["Select proposal"]
Select --> Approve["POST /records/{id}/approve {role:'hod'}"]
Approve --> Success{"Execution success?"}
Success --> |Yes| ShowExecuted["Show executed banner + tx hash"]
ShowExecuted --> Remove["Remove from pending after linger"]
Success --> |No| ShowError["Show error banner"]
```

**Diagram sources**
- [PendingApprovalsCard.jsx:43-58](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L43-L58)
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [PendingApprovalsCard.jsx:131-210](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L131-L210)

**Section sources**
- [PendingApprovalsCard.jsx:23-34](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L23-L34)
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [PendingApprovalsCard.jsx:131-210](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L131-L210)

### Governance Decision Tracking
Governance decisions are tracked through:
- Governance status card displaying locked state, admin user existence, and root admin address.
- Bootstrap endpoint ensuring the system root is locked before any admin account can be created.
- Role-based enforcement: only HOD may approve generic record changes; grade corrections follow a separate flow.

**Section sources**
- [AdminPage.jsx:12-63](file://frontend/src/pages/AdminPage.jsx#L12-L63)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [records.py:170-206](file://backend/app/api/records.py#L170-L206)

### Institutional Settings and User Management
Current administrative surfaces include:
- Device rebind endpoint allowing HOD or ADMIN to force-bind a new device to a student, clearing the previous device secret.
- Governance bootstrap for creating the System Admin account with institutional email validation and on-chain root lock.
- Read-only oversight of grade corrections and workload audit logs.

Additional admin surfaces such as timetables, accounts, and system health are noted as landing with their respective modules per project documentation.

**Section sources**
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [AdminPage.jsx:65-83](file://frontend/src/pages/AdminPage.jsx#L65-L83)

## Dependency Analysis
Administrative interfaces depend on:
- Frontend components calling backend APIs for pending proposals, grade corrections, workload logs, and governance status.
- Backend services interacting with blockchain contracts for proposal lifecycle and governance root lock.
- Contracts enforcing roles, signatures, and immutable audit events.

```mermaid
graph LR
Front["React Components"] --> API["Flask Endpoints"]
API --> Service["Blockchain Services"]
Service --> Contracts["Solidity Contracts"]
Contracts --> Events["Immutable Events"]
```

**Diagram sources**
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [records.py:56-245](file://backend/app/api/records.py#L56-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [records.py:56-245](file://backend/app/api/records.py#L56-L245)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

## Performance Considerations
- Pending proposals are listed from a local mirror to avoid scanning chain history, improving responsiveness for approver dashboards.
- Approvals run sequentially to prevent nonce collisions caused by fixed signer nonces.
- Workload audit log loads logs and professor names concurrently using parallel resolution, degrading gracefully if name resolution fails.
- Governance status refresh is lightweight and read-only, suitable for frequent polling.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Blockchain unavailable: Ensure the Hardhat node is running and RPC URLs are configured correctly.
- Contract not configured: Deploy the relevant contract and set the corresponding contract address configuration.
- Invalid bootstrap secret: Verify BOOTSTRAP_ADMIN_SECRET matches the expected value.
- Email domain mismatch: Use an institutional email domain as enforced by the bootstrap endpoint.
- Proposal already signed or not pending: Refresh the pending list and reconcile state; the per-proposal endpoint reads authoritative state from the chain.
- Clipboard unavailable: The full transaction hash remains visible via title attributes even if copying fails.

**Section sources**
- [workload.js:131-142](file://frontend/src/lib/workload.js#L131-L142)
- [governance.py:109-134](file://backend/app/api/governance.py#L109-L134)
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [audit_trail.py:118-147](file://backend/app/services/audit_trail.py#L118-L147)

## Conclusion
EduLedger’s administrative and governance interfaces provide robust oversight for academic records and institutional operations:
- HODs manage pending approvals, review grade corrections, and monitor workload outcomes.
- Administrators oversee governance status, perform device rebinding, and audit workload ledgers.
- Multi-signature approvals ensure tamper-resistant changes anchored on-chain with verifiable evidence.
- Governance bootstrap secures the system root permanently before enabling administrative accounts.

These interfaces collectively support audit compliance, transparent decision tracking, and secure institutional governance.

[No sources needed since this section summarizes without analyzing specific files]