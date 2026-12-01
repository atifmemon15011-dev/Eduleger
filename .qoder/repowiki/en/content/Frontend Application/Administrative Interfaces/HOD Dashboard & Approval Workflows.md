# HOD Dashboard & Approval Workflows

<cite>
**Referenced Files in This Document**
- [HodPage.jsx](file://frontend/src/pages/HodPage.jsx)
- [PendingApprovalsCard.jsx](file://frontend/src/components/hod/PendingApprovalsCard.jsx)
- [RecordHistoryCard.jsx](file://frontend/src/components/hod/RecordHistoryCard.jsx)
- [GradeCorrectionsCard.jsx](file://frontend/src/components/GradeCorrectionsCard.jsx)
- [records.py](file://backend/app/api/records.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [governance.py](file://backend/app/api/governance.py)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [socket.js](file://frontend/src/lib/socket.js)
- [sockets.py](file://backend/app/sockets.py)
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
This document explains the Head of Department dashboard and its approval workflow management system. It covers:
- The pending approvals interface where HODs review and approve record-change proposals, including grade corrections and governance-related changes.
- The record history card that shows executed audit-trail entries with on-chain transaction hashes and IPFS evidence links.
- The multi-signature approval process, including how HODs co-sign proposals and how those signatures execute changes through the `RecordAuditTrail` contract.
- Examples of approval workflows, status tracking, and notification behavior.
- Integration points with backend governance APIs and real-time WebSocket connections used by the broader attendance system.

The documentation is organized for both technical readers who need implementation details and non-technical readers who need to understand the HOD user experience.

## Project Structure
The HOD dashboard spans three layers:
- Frontend React components render the HOD page, pending approvals list, record history, and grade correction controls.
- Backend Flask API endpoints expose proposal listing, approval, and single-proposal queries, while delegating blockchain interactions to service modules.
- Solidity contracts enforce roles, multi-signature thresholds, and immutable execution events.

```mermaid
graph TB
subgraph "Frontend"
HOD["HodPage.jsx"]
Pending["PendingApprovalsCard.jsx"]
History["RecordHistoryCard.jsx"]
Grades["GradeCorrectionsCard.jsx"]
end
subgraph "Backend"
RecordsAPI["records.py"]
AuditService["audit_trail.py"]
GovernanceAPI["governance.py"]
end
subgraph "Blockchain"
RecordContract["RecordAuditTrail.sol"]
GovernanceContract["GovernanceRegistry.sol"]
end
HOD --> Pending
HOD --> History
HOD --> Grades
Pending --> RecordsAPI
Grades --> RecordsAPI
RecordsAPI --> AuditService
AuditService --> RecordContract
GovernanceAPI --> GovernanceContract
```

**Diagram sources**
- [HodPage.jsx:134-148](file://frontend/src/pages/HodPage.jsx#L134-L148)
- [PendingApprovalsCard.jsx:23-34](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L23-L34)
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [GradeCorrectionsCard.jsx:28-34](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L34)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [audit_trail.py:1-10](file://backend/app/services/audit_trail.py#L1-L10)
- [governance.py:1-11](file://backend/app/api/governance.py#L1-L11)
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)
- [GovernanceRegistry.sol:4-23](file://contracts/contracts/GovernanceRegistry.sol#L4-L23)

**Section sources**
- [HodPage.jsx:134-148](file://frontend/src/pages/HodPage.jsx#L134-L148)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)

## Core Components
The HOD dashboard is composed of four primary frontend components and two backend subsystems:

- **HodPage**: The top-level HOD dashboard that composes timetable upload, institutional export, grade corrections, and workload audit log cards.
- **PendingApprovalsCard**: Lists locally mirrored pending proposals, displays student identifiers, field changes, IPFS evidence, and allows HOD co-signing via the backend approval endpoint.
- **RecordHistoryCard**: Shows executed changes co-signed during the current session, including transaction hashes, block numbers, signature counts, and IPFS evidence links.
- **GradeCorrectionsCard**: Provides a role-scoped view of grade correction requests, with HOD-specific approve/reject controls when enabled.
- **Records API**: Exposes `/records/pending`, `/records/<id>/approve`, and `/records/<id>` endpoints, enforcing HOD-only approval and routing grade-correction flows to dedicated routes.
- **Audit Trail Service**: Interacts with the `RecordAuditTrail` contract, signing proposals from an instructor signer and approvals from HOD or Exam Controller signers, then normalizing on-chain state into JSON responses.

**Section sources**
- [HodPage.jsx:134-148](file://frontend/src/pages/HodPage.jsx#L134-L148)
- [PendingApprovalsCard.jsx:23-34](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L23-L34)
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [GradeCorrectionsCard.jsx:28-34](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L34)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [audit_trail.py:1-10](file://backend/app/services/audit_trail.py#L1-L10)

## Architecture Overview
The HOD approval workflow follows a multi-signature model:
1. An instructor proposes a record change, which creates a proposal on the `RecordAuditTrail` contract and mirrors it locally as Pending.
2. The HOD reviews the proposal in the Pending Approvals interface, inspects the IPFS evidence, and clicks Approve & Sign.
3. The frontend calls the backend approval endpoint with the HOD role; the backend signs the approval using the configured HOD signer.
4. If the proposal reaches the required signature threshold, the contract auto-executes the change and emits `RecordUpdated`.
5. The frontend updates the UI to show Executed status, transaction hash, block number, and evidence link, then removes the item from the pending list after a short linger period.

```mermaid
sequenceDiagram
participant HODUI as "HOD Dashboard"
participant FE as "PendingApprovalsCard"
participant API as "records.py"
participant AS as "audit_trail.py"
participant CHAIN as "RecordAuditTrail.sol"
HODUI->>FE : Load pending proposals
FE->>API : GET /records/pending
API-->>FE : Pending proposals (local mirror)
HODUI->>FE : Click "Approve & Sign"
FE->>API : POST /records/<id>/approve {role : "hod"}
API->>AS : approve_proposal(id, "hod")
AS->>CHAIN : approve(proposalId) signed by HOD signer
CHAIN-->>AS : Receipt + RecordUpdated event (if threshold reached)
AS-->>API : Status, signature_count, executed_at, event
API-->>FE : Approval result
FE->>FE : Show Executed banner and remove from pending
```

**Diagram sources**
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)
- [RecordAuditTrail.sol:207-242](file://contracts/contracts/RecordAuditTrail.sol#L207-L242)

## Detailed Component Analysis

### HOD Dashboard Page
The HOD dashboard composes several cards:
- Timetable upload card for importing class occurrences.
- Institutional export card for reporting.
- Grade corrections card with HOD review controls.
- Workload audit log card.

The page sets the role context to HOD and provides descriptions guiding users to review justifications and IPFS evidence before approving.

```mermaid
flowchart TD
Start(["Open HOD Dashboard"]) --> Compose["Compose dashboard cards"]
Compose --> Timetable["Timetable upload card"]
Compose --> Export["Institutional export card"]
Compose --> Corrections["Grade corrections card (canReview)"]
Compose --> AuditLog["Workload audit log card"]
Corrections --> Review["HOD reviews pending corrections"]
AuditLog --> Monitor["Monitor workload changes"]
```

**Diagram sources**
- [HodPage.jsx:134-148](file://frontend/src/pages/HodPage.jsx#L134-L148)

**Section sources**
- [HodPage.jsx:134-148](file://frontend/src/pages/HodPage.jsx#L134-L148)

### Pending Approvals Interface
The Pending Approvals card is the central HOD tool for reviewing and co-signing proposals:
- Loads pending proposals from the local mirror via `/records/pending`.
- Displays each proposal’s on-chain ID, student ID, field, old/new values, creation time, and IPFS CID.
- Allows one-at-a-time approval to avoid nonce collisions on the backend signer.
- On success, shows an Executed banner with transaction hash, block number, and signature count, then removes the card after a short delay.
- On failure, shows an error banner and keeps the proposal available for retry or refresh.

```mermaid
flowchart TD
Load["Load pending proposals"] --> List["Render proposal cards"]
List --> Inspect["Inspect field change and IPFS evidence"]
Inspect --> Approve{"Click Approve & Sign?"}
Approve --> |No| Wait["Wait for another proposal"]
Approve --> |Yes| CallAPI["POST /records/<id>/approve {role: hod}"]
CallAPI --> Success{"Approval succeeded?"}
Success --> |Yes| ShowExecuted["Show Executed banner<br/>Remove from pending after delay"]
Success --> |No| ShowError["Show error banner<br/>Allow retry or refresh"]
```

**Diagram sources**
- [PendingApprovalsCard.jsx:43-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L43-L95)
- [PendingApprovalsCard.jsx:100-216](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L100-L216)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)

**Section sources**
- [PendingApprovalsCard.jsx:23-34](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L23-L34)
- [PendingApprovalsCard.jsx:43-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L43-L95)
- [PendingApprovalsCard.jsx:100-216](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L100-L216)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)

### Record History Card
The Record History card shows executed changes co-signed during the current browser session:
- Displays proposal IDs, student IDs, field changes, execution timestamps, transaction hashes, block numbers, signature counts, and IPFS evidence links.
- Warns that there is no backend history endpoint yet; only executions performed from this dashboard are shown.
- Encourages users to approve pending proposals so their on-chain execution appears here.

```mermaid
flowchart TD
SessionStart["Dashboard session starts"] --> NoEntries["No executed entries yet"]
NoEntries --> ApproveAction["Approve a pending proposal"]
ApproveAction --> TrackLocal["Track executed result locally"]
TrackLocal --> RenderHistory["Render history entry with tx hash and evidence"]
```

**Diagram sources**
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [RecordHistoryCard.jsx:25-91](file://frontend/src/components/hod/RecordHistoryCard.jsx#L25-L91)

**Section sources**
- [RecordHistoryCard.jsx:15-24](file://frontend/src/components/hod/RecordHistoryCard.jsx#L15-L24)
- [RecordHistoryCard.jsx:25-91](file://frontend/src/components/hod/RecordHistoryCard.jsx#L25-L91)

### Grade Corrections Workflow
Grade corrections use a separate flow from generic record-change proposals:
- The GradeCorrectionsCard loads corrections via `/grades/corrections`.
- HODs can approve or reject pending corrections; rejection requires a reason.
- Approving applies the new grade on-chain and clears the lock; rejecting releases the lock without changing the grade.
- The card serializes decisions to avoid concurrent signer conflicts and reconciles state after each action.

```mermaid
flowchart TD
LoadCorrections["Load grade corrections"] --> Review["HOD reviews justification and IPFS evidence"]
Review --> Decide{"Approve or Reject?"}
Decide --> |Approve| ApproveCall["POST /grades/corrections/<id>/approve"]
Decide --> |Reject| RejectCall["POST /grades/corrections/<id>/reject {reason}"]
ApproveCall --> UpdateGrade["Apply new grade on-chain and clear lock"]
RejectCall --> ReleaseLock["Release lock without changing grade"]
UpdateGrade --> Refresh["Refresh list and show success notice"]
ReleaseLock --> Refresh
```

**Diagram sources**
- [GradeCorrectionsCard.jsx:69-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L69-L104)
- [GradeCorrectionsCard.jsx:188-224](file://frontend/src/components/GradeCorrectionsCard.jsx#L188-L224)

**Section sources**
- [GradeCorrectionsCard.jsx:28-34](file://frontend/src/components/GradeCorrectionsCard.jsx#L28-L34)
- [GradeCorrectionsCard.jsx:69-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L69-L104)
- [GradeCorrectionsCard.jsx:188-224](file://frontend/src/components/GradeCorrectionsCard.jsx#L188-L224)

### Multi-Signature Approval Process and Contract Interaction
The multi-signature model is enforced by the `RecordAuditTrail` contract:
- Instructors propose changes and automatically receive one signature.
- HODs or Exam Controllers co-sign via the backend approval endpoint.
- When two valid signatures are collected, the proposal transitions to Executed and emits `RecordUpdated`.

```mermaid
classDiagram
class RecordAuditTrail {
+uint256 REQUIRED_SIGNATURES
+enum ProposalStatus
+struct Proposal
+proposeChange(studentId, field, oldValue, newValue, ipfsCid) uint256
+approve(proposalId) void
+getProposal(proposalId) Proposal
+hasSigned(proposalId, account) bool
+proposalCount() uint256
<<contract>>
}
class Proposal {
+uint256 id
+uint256 studentId
+string field
+string oldValue
+string newValue
+string ipfsCid
+address proposer
+ProposalStatus status
+uint8 signatureCount
+uint256 createdAt
+uint256 executedAt
}
RecordAuditTrail --> Proposal : "stores"
```

**Diagram sources**
- [RecordAuditTrail.sol:24-66](file://contracts/contracts/RecordAuditTrail.sol#L24-L66)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)
- [RecordAuditTrail.sol:254-276](file://contracts/contracts/RecordAuditTrail.sol#L254-L276)

**Section sources**
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)
- [RecordAuditTrail.sol:217-242](file://contracts/contracts/RecordAuditTrail.sol#L217-L242)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)

### Governance Registry Integration
The Governance Registry is a master contract that locks the system root administrative address exactly once:
- The backend bootstrap endpoint checks configuration, validates institutional email, reads chain state, and calls `lockRoot`.
- The contract enforces deployer-only access, prevents re-locking, and rejects zero addresses.
- The backend maps blockchain errors to HTTP statuses and returns structured governance status.

```mermaid
sequenceDiagram
participant AdminUI as "Bootstrap UI"
participant GovAPI as "governance.py"
participant GovSvc as "services/governance.py"
participant Chain as "GovernanceRegistry.sol"
AdminUI->>GovAPI : POST /auth/bootstrap/admin
GovAPI->>GovAPI : Validate secret, email, existing ADMIN
GovAPI->>GovSvc : lock_root(admin_address)
GovSvc->>Chain : lockRoot(address)
Chain-->>GovSvc : RootLocked event + receipt
GovSvc-->>GovAPI : Transaction hash, block number, locked_at
GovAPI-->>AdminUI : 201 with user and chain metadata
```

**Diagram sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [governance.py:1-11](file://backend/app/api/governance.py#L1-L11)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [GovernanceRegistry.sol:4-23](file://contracts/contracts/GovernanceRegistry.sol#L4-L23)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

## Dependency Analysis
The HOD approval workflow depends on coordinated frontend, backend, and contract layers:

```mermaid
graph LR
FE_Pending["PendingApprovalsCard.jsx"] --> API_Records["records.py"]
FE_Grades["GradeCorrectionsCard.jsx"] --> API_Records
API_Records --> Service_Audit["audit_trail.py"]
Service_Audit --> Contract_Record["RecordAuditTrail.sol"]
API_Gov["governance.py"] --> Service_Gov["services/governance.py"]
Service_Gov --> Contract_Gov["GovernanceRegistry.sol"]
```

**Diagram sources**
- [PendingApprovalsCard.jsx:60-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L60-L95)
- [GradeCorrectionsCard.jsx:69-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L69-L104)
- [records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [audit_trail.py:285-321](file://backend/app/services/audit_trail.py#L285-L321)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance.py:108-181](file://backend/app/services/governance.py#L108-L181)

Key relationships:
- Frontend components call REST endpoints for proposal listing and approval.
- Backend endpoints enforce roles and route grade-correction flows appropriately.
- Audit trail service interacts with the `RecordAuditTrail` contract using role-specific signers.
- Governance API interacts with `GovernanceRegistry` for system root initialization.

**Section sources**
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [audit_trail.py:1-10](file://backend/app/services/audit_trail.py#L1-L10)
- [governance.py:1-11](file://backend/app/api/governance.py#L1-L11)

## Performance Considerations
- **Sequential approvals**: The Pending Approvals card processes approvals one at a time because the backend signer uses a fixed nonce; parallel approvals would collide.
- **Local mirror for pending list**: The `/records/pending` endpoint reads from a local Proposal table to avoid scanning chain history, improving dashboard responsiveness.
- **Short-lived executed state**: Approved cards linger briefly before removal to allow users to read transaction hashes during demos.
- **WebSocket scalability**: The live attendance WebSocket uses per-session rooms and connection maps; while not directly part of HOD approvals, it demonstrates the system’s approach to real-time updates.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- **Cannot load pending proposals**: Check network connectivity and backend availability; the frontend shows a descriptive error banner.
- **Approval fails due to conflict**: Another approver may have executed the proposal; refresh the list to reconcile state.
- **Grade correction must use dedicated route**: Generic record-change endpoints reject course-specific grade fields and direct users to `/grades/corrections`.
- **Backend gap in history**: There is no executed-history endpoint yet; only executions co-signed in the current dashboard session are visible.
- **WebSocket authentication failures**: The live attendance socket requires a valid JWT in the handshake; expired or missing tokens cause refusal and automatic retry logic.

**Section sources**
- [PendingApprovalsCard.jsx:88-95](file://frontend/src/components/hod/PendingApprovalsCard.jsx#L88-L95)
- [records.py:197-206](file://backend/app/api/records.py#L197-L206)
- [RecordHistoryCard.jsx:31-36](file://frontend/src/components/hod/RecordHistoryCard.jsx#L31-L36)
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)

## Conclusion
The HOD dashboard provides a secure, auditable workflow for reviewing and approving academic record changes. Its design emphasizes:
- Clear separation between frontend presentation and backend enforcement.
- Multi-signature security enforced by the `RecordAuditTrail` contract.
- Transparent evidence handling via IPFS.
- Careful error handling and user feedback for failed or conflicting operations.
- Real-time capabilities through WebSockets for related features like live attendance.

For future improvements, adding a backend executed-history endpoint would make the Record History card more robust beyond the current session scope. Additionally, extending WebSocket notifications to cover proposal state changes could enhance real-time awareness for HODs.

[No sources needed since this section summarizes without analyzing specific files]