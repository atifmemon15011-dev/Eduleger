# Contract Architecture & Design Patterns

<cite>
**Referenced Files in This Document**
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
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
8. [Security Patterns](#security-patterns)
9. [Upgradeability Considerations](#upgradeability-considerations)
10. [Event-Driven Integration Model](#event-driven-integration-model)
11. [Storage Layout and Gas Optimization](#storage-layout-and-gas-optimization)
12. [Troubleshooting Guide](#troubleshooting-guide)
13. [Conclusion](#conclusion)

## Introduction
This document describes the smart contract architecture for the EduLedger system. The design centers on immutable, tamper-resistant anchors for academic records, a shared role registry, a one-time governance root lock, and an event-driven integration model between contracts and off-chain systems.

Key architectural goals include:
- Immutable anchoring of attendance and workload outcomes.
- Role-based access control through OpenZeppelin `AccessControl`.
- A governance registry that permanently locks the system root administrative address.
- A multi-signature proposal and approval workflow for sensitive record changes.
- Event-driven communication patterns where off-chain services consume on-chain events to update application state.

## Project Structure
The Solidity layer is organized by feature modules under `contracts/contracts`:
- `EduLedgerRoles.sol`: Shared role registry for platform actors.
- `GovernanceRegistry.sol`: One-shot governance root lock.
- `AttendanceLedger.sol`: Attendance anchor with no-resubmission guarantees.
- `WorkloadLedger.sol`: Faculty workload anchor with immutable class outcomes.
- `RecordAuditTrail.sol`: Multi-sig audit trail for academic record changes.

```mermaid
graph TB
subgraph "EduLedger Smart Contracts"
Roles["EduLedgerRoles<br/>Shared role registry"]
Governance["GovernanceRegistry<br/>Root admin lock"]
Attendance["AttendanceLedger<br/>Immutable attendance anchor"]
Workload["WorkloadLedger<br/>Immutable workload anchor"]
Audit["RecordAuditTrail<br/>Multi-sig record changes"]
end
Roles --> Attendance
Roles --> Workload
Roles --> Audit
Governance --> Roles
```

**Diagram sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)
- [GovernanceRegistry.sol:24-111](file://contracts/contracts/GovernanceRegistry.sol#L24-L111)
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)
- [WorkloadLedger.sol:26-142](file://contracts/contracts/WorkloadLedger.sol#L26-L142)
- [RecordAuditTrail.sol:24-276](file://contracts/contracts/RecordAuditTrail.sol#L24-L276)

**Section sources**
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Core Components
- **EduLedgerRoles**: Centralized role registry using OpenZeppelin `AccessControl`. It defines platform roles such as student, instructor, head of department, and exam controller, and exposes helper functions for registration, revocation, and actor validation.
- **GovernanceRegistry**: A minimal governance contract that allows the deployer to lock the system root administrative address exactly once. It provides strong preconditions and explicit errors for misuse.
- **AttendanceLedger**: Anchors attendance records per student and session. Only a trusted backend can call the anchoring function, and each pair is locked exactly once.
- **WorkloadLedger**: Anchors final workload outcomes per scheduled class. It supports multiple statuses and enforces one immutable entry per class.
- **RecordAuditTrail**: Implements a multi-signature proposal workflow for academic record changes. Instructors propose changes with IPFS evidence; approvers co-sign until the required threshold is reached, at which point an immutable audit event is emitted.

**Section sources**
- [EduLedgerRoles.sol:6-53](file://contracts/contracts/EduLedgerRoles.sol#L6-L53)
- [GovernanceRegistry.sol:4-111](file://contracts/contracts/GovernanceRegistry.sol#L4-L111)
- [AttendanceLedger.sol:6-101](file://contracts/contracts/AttendanceLedger.sol#L6-L101)
- [WorkloadLedger.sol:6-142](file://contracts/contracts/WorkloadLedger.sol#L6-L142)
- [RecordAuditTrail.sol:6-276](file://contracts/contracts/RecordAuditTrail.sol#L6-L276)

## Architecture Overview
The system separates concerns into focused contracts:
- Governance establishes the root admin once.
- Roles provide a shared identity layer consumed by feature contracts.
- Feature contracts enforce immutability and access control.
- Off-chain services interact through role-gated write functions and observe events for state synchronization.

```mermaid
sequenceDiagram
participant Admin as "System Admin"
participant Governance as "GovernanceRegistry"
participant Roles as "EduLedgerRoles"
participant Backend as "Trusted Backend"
participant Attendance as "AttendanceLedger"
participant Workload as "WorkloadLedger"
participant Audit as "RecordAuditTrail"
Admin->>Governance : "lockRoot(rootAdmin)"
Governance-->>Admin : "RootLocked event"
Admin->>Roles : "registerRole(actor, role)"
Roles-->>Admin : "RoleRegistered event"
Backend->>Attendance : "lockAttendance(studentId, sessionId)"
Attendance-->>Backend : "AttendanceLocked event"
Backend->>Workload : "logWorkload(classId, professorId, status)"
Workload-->>Backend : "WorkloadLogged event"
Backend->>Audit : "approve(proposalId)"
Audit-->>Backend : "RecordUpdated event"
```

**Diagram sources**
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)
- [EduLedgerRoles.sol:36-39](file://contracts/contracts/EduLedgerRoles.sol#L36-L39)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)

## Detailed Component Analysis

### EduLedgerRoles
EduLedgerRoles centralizes role definitions and management:
- Uses OpenZeppelin `AccessControl` for secure role administration.
- Exposes constants for standard roles: admin, student, instructor, HOD, and exam controller.
- Provides `registerRole`, `revokeRoleFrom`, and `isKnownActor` to manage and validate platform actors.

```mermaid
classDiagram
class EduLedgerRoles {
+bytes32 ADMIN_ROLE
+bytes32 STUDENT_ROLE
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+constructor(admin)
+registerRole(account, role)
+revokeRoleFrom(account, role)
+isKnownActor(account) bool
<<AccessControl>>
}
```

**Diagram sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

**Section sources**
- [EduLedgerRoles.sol:6-53](file://contracts/contracts/EduLedgerRoles.sol#L6-L53)

### GovernanceRegistry
GovernanceRegistry implements a one-shot governance root lock:
- Stores the deployer address immutably.
- Allows only the deployer to call `lockRoot`.
- Emits `RootLocked` exactly once and prevents re-locking or zero-address roots.

```mermaid
flowchart TD
Start(["Call lockRoot(newRootAdmin)"]) --> CheckDeployer{"Caller == deployer?"}
CheckDeployer --> |No| RevertNotDeployer["Revert NotDeployer"]
CheckDeployer --> |Yes| CheckLocked{"Already locked?"}
CheckLocked --> |Yes| RevertAlreadyLocked["Revert RootAlreadyLocked"]
CheckLocked --> |Yes| End([Exit])
CheckLocked --> |No| CheckZero{"newRootAdmin == 0?"}
CheckZero --> |Yes| RevertZero["Revert ZeroRootAddress"]
CheckZero --> |No| SetLock["_locked = true<br/>_rootAdmin = newRootAdmin"]
SetLock --> EmitEvent["Emit RootLocked(newRootAdmin)"]
EmitEvent --> End
```

**Diagram sources**
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

**Section sources**
- [GovernanceRegistry.sol:4-111](file://contracts/contracts/GovernanceRegistry.sol#L4-L111)

### AttendanceLedger
AttendanceLedger anchors attendance records with strict immutability:
- Only addresses with `BACKEND_ROLE` may call `lockAttendance`.
- Each `(studentId, sessionId)` pair can be locked exactly once.
- Emits `AttendanceLocked` upon successful anchoring.

```mermaid
sequenceDiagram
participant Backend as "Trusted Backend"
participant Ledger as "AttendanceLedger"
Backend->>Ledger : "lockAttendance(studentId, sessionId)"
Ledger->>Ledger : "Check _locked[studentId][sessionId]"
alt Already locked
Ledger-->>Backend : "Revert AttendanceAlreadyLocked"
else Not locked
Ledger->>Ledger : "_locked[studentId][sessionId] = true"
Ledger-->>Backend : "Emit AttendanceLocked"
end
```

**Diagram sources**
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

**Section sources**
- [AttendanceLedger.sol:6-101](file://contracts/contracts/AttendanceLedger.sol#L6-L101)

### WorkloadLedger
WorkloadLedger anchors final workload outcomes per class:
- Supports three statuses: conducted, conducted with zero students, unconducted.
- Enforces one immutable entry per `classId`.
- Emits `WorkloadLogged` upon successful anchoring.

```mermaid
flowchart TD
Start(["Call logWorkload(classId, professorId, status)"]) --> CheckLogged{"_logged[classId] ?"}
CheckLogged --> |Yes| Revert["Revert WorkloadAlreadyLogged"]
CheckLogged --> |No| SetState["_logged[classId] = true<br/>_logs[classId] = WorkloadLog(...)"]
SetState --> Emit["Emit WorkloadLogged(classId, professorId, status, timestamp)"]
Emit --> End([Exit])
```

**Diagram sources**
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

**Section sources**
- [WorkloadLedger.sol:6-142](file://contracts/contracts/WorkloadLedger.sol#L6-L142)

### RecordAuditTrail
RecordAuditTrail implements a multi-signature proposal workflow:
- Instructors create proposals with IPFS evidence.
- HOD or Exam Controller addresses approve proposals.
- Once two valid signatures are collected, the proposal executes and emits `RecordUpdated`.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant Approver as "HOD / Exam Controller"
participant Trail as "RecordAuditTrail"
Instructor->>Trail : "proposeChange(studentId, field, oldValue, newValue, ipfsCid)"
Trail-->>Instructor : "ProposalCreated + ProposalSigned(count=1)"
Approver->>Trail : "approve(proposalId)"
Trail->>Trail : "Increment signatureCount"
alt Threshold reached
Trail-->>Approver : "RecordUpdated(event)"
else Threshold not reached
Trail-->>Approver : "ProposalSigned(count < REQUIRED_SIGNATURES)"
end
```

**Diagram sources**
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)

**Section sources**
- [RecordAuditTrail.sol:6-276](file://contracts/contracts/RecordAuditTrail.sol#L6-L276)

## Dependency Analysis
The contracts have clear dependency relationships:
- `AttendanceLedger`, `WorkloadLedger`, and `RecordAuditTrail` depend on OpenZeppelin `AccessControl`.
- `EduLedgerRoles` also depends on `AccessControl` and serves as a shared role registry.
- `GovernanceRegistry` has no external dependencies beyond core Solidity types.

```mermaid
graph LR
AccessControl["@openzeppelin/AccessControl"] --> Roles["EduLedgerRoles"]
AccessControl --> Attendance["AttendanceLedger"]
AccessControl --> Workload["WorkloadLedger"]
AccessControl --> Audit["RecordAuditTrail"]
Roles --> Attendance
Roles --> Workload
Roles --> Audit
```

**Diagram sources**
- [EduLedgerRoles.sol:4](file://contracts/contracts/EduLedgerRoles.sol#L4)
- [AttendanceLedger.sol:4](file://contracts/contracts/AttendanceLedger.sol#L4)
- [WorkloadLedger.sol:4](file://contracts/contracts/WorkloadLedger.sol#L4)
- [RecordAuditTrail.sol:4](file://contracts/contracts/RecordAuditTrail.sol#L4)

**Section sources**
- [EduLedgerRoles.sol:4](file://contracts/contracts/EduLedgerRoles.sol#L4)
- [AttendanceLedger.sol:4](file://contracts/contracts/AttendanceLedger.sol#L4)
- [WorkloadLedger.sol:4](file://contracts/contracts/WorkloadLedger.sol#L4)
- [RecordAuditTrail.sol:4](file://contracts/contracts/RecordAuditTrail.sol#L4)

## Performance Considerations
- Use `immutable` for values set once during deployment (e.g., deployer address).
- Prefer `mapping(uint256 => bool)` flags alongside data mappings to avoid redundant reads and enable cheap existence checks.
- Minimize storage writes by batching operations off-chain and submitting only necessary transactions.
- Avoid unnecessary string storage; prefer short identifiers or references to off-chain data when possible.
- Leverage view functions for read-heavy queries to reduce gas costs.

[No sources needed since this section provides general guidance]

## Security Patterns
- Role-based access control via OpenZeppelin `AccessControl` ensures least privilege.
- Immutability enforcement through boolean flags prevents overwriting or resubmission.
- Explicit custom errors improve readability and debugging while reducing calldata overhead compared to generic revert messages.
- Governance root lock prevents unauthorized changes to the system root after initialization.
- Multi-signature approvals require independent actors to authorize sensitive changes.

**Section sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

## Upgradeability Considerations
- Current contracts are not upgradeable by design; they emphasize immutability and auditability.
- If future upgrades are required, consider proxy patterns (e.g., Transparent Proxy or UUPS) with careful migration strategies.
- Maintain backward compatibility for events and interfaces to preserve off-chain indexing integrity.
- Keep role management centralized and ensure upgrade authority is governed by the locked root admin.

[No sources needed since this section provides general guidance]

## Event-Driven Integration Model
Off-chain services should subscribe to contract events to maintain consistent state:
- `RootLocked`: Indicates governance initialization completed.
- `RoleRegistered`: Tracks role assignments for actors.
- `AttendanceLocked`: Confirms attendance anchoring for a student-session pair.
- `WorkloadLogged`: Confirms workload outcome anchoring for a class.
- `ProposalCreated`, `ProposalSigned`, `RecordUpdated`: Track proposal lifecycle and executed changes.

```mermaid
flowchart TD
OnChain["On-chain Events"] --> Indexer["Indexer / Event Listener"]
Indexer --> DB["Application Database"]
DB --> UI["Frontend Dashboard"]
DB --> Reports["Audit Reports"]
subgraph "Events"
RootLocked["RootLocked"]
RoleRegistered["RoleRegistered"]
AttendanceLocked["AttendanceLocked"]
WorkloadLogged["WorkloadLogged"]
ProposalCreated["ProposalCreated"]
ProposalSigned["ProposalSigned"]
RecordUpdated["RecordUpdated"]
end
OnChain --> RootLocked
OnChain --> RoleRegistered
OnChain --> AttendanceLocked
OnChain --> WorkloadLogged
OnChain --> ProposalCreated
OnChain --> ProposalSigned
OnChain --> RecordUpdated
```

**Diagram sources**
- [GovernanceRegistry.sol:44](file://contracts/contracts/GovernanceRegistry.sol#L44)
- [EduLedgerRoles.sol:28](file://contracts/contracts/EduLedgerRoles.sol#L28)
- [AttendanceLedger.sol:43](file://contracts/contracts/AttendanceLedger.sol#L43)
- [WorkloadLedger.sol:68](file://contracts/contracts/WorkloadLedger.sol#L68)
- [RecordAuditTrail.sol:86-109](file://contracts/contracts/RecordAuditTrail.sol#L86-L109)

## Storage Layout and Gas Optimization
- `GovernanceRegistry` uses `immutable` for `deployer` to save storage space and reduce gas costs.
- `AttendanceLedger` uses nested mappings with boolean flags to efficiently check and prevent duplicate entries.
- `WorkloadLedger` pairs a boolean flag mapping with a struct mapping to minimize redundant reads and optimize gas usage.
- `RecordAuditTrail` stores proposal metadata and signer tracking in separate mappings to keep lookups efficient.

Best practices applied:
- Separate existence flags from data mappings to avoid expensive SLOADs.
- Use enums for compact status representation.
- Emit comprehensive events to allow off-chain systems to reconstruct state without heavy on-chain queries.

**Section sources**
- [GovernanceRegistry.sol:31-37](file://contracts/contracts/GovernanceRegistry.sol#L31-L37)
- [AttendanceLedger.sol:35-36](file://contracts/contracts/AttendanceLedger.sol#L35-L36)
- [WorkloadLedger.sol:57-60](file://contracts/contracts/WorkloadLedger.sol#L57-L60)
- [RecordAuditTrail.sol:73-79](file://contracts/contracts/RecordAuditTrail.sol#L73-L79)

## Troubleshooting Guide
Common issues and resolutions:
- **Unauthorized calls**: Ensure the caller holds the required role (e.g., `BACKEND_ROLE`, `INSTRUCTOR_ROLE`, `HOD_ROLE`, `EXAM_CONTROLLER_ROLE`).
- **Duplicate submissions**: Check existence flags before submitting transactions to avoid revert errors like `AttendanceAlreadyLocked` or `WorkloadAlreadyLogged`.
- **Governance misconfiguration**: Verify that `lockRoot` was called by the deployer and that the root admin is correctly set.
- **Proposal failures**: Confirm that the proposal exists, is pending, and that the approver has not already signed.

Recommended debugging steps:
- Inspect emitted events to trace execution flow.
- Use view functions (`isLocked`, `getWorkloadLog`, `hasSigned`) to verify state before transactions.
- Validate role assignments through `isKnownActor` and role-specific checks.

**Section sources**
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)
- [RecordAuditTrail.sol:217-241](file://contracts/contracts/RecordAuditTrail.sol#L217-L241)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

## Conclusion
The EduLedger smart contract system emphasizes immutability, role-based access control, and event-driven integration. Governance is secured through a one-time root lock, while feature contracts enforce strict anchoring rules for attendance and workload records. The multi-signature audit trail ensures sensitive changes are transparently approved and recorded. By following these patterns, the system achieves robust security, clear separation of concerns, and scalable off-chain integration.

[No sources needed since this section summarizes without analyzing specific files]