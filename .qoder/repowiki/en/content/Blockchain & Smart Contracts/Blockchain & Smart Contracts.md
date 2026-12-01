# Blockchain & Smart Contracts

<cite>
**Referenced Files in This Document**
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [GovernanceRegistry.sol](file://contracts/contracts/GovernanceRegistry.sol)
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)
- [deploy.js](file://contracts/scripts/deploy.js)
- [deploy-attendance.js](file://contracts/scripts/deploy-attendance.js)
- [deploy-workload.js](file://contracts/scripts/deploy-workload.js)
- [deploy-governance.js](file://contracts/scripts/deploy-governance.js)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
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
This document explains the Solidity smart contracts and blockchain integration for EduLedger. It focuses on:
- Contract architecture and module responsibilities
- Role-based access control patterns using OpenZeppelin AccessControl
- Event-driven design principles for immutable anchoring and governance
- Zero-proxy attendance anchoring, multi-signature audit trail, faculty workload tracking, and permission management
- Contract interaction patterns, transaction flows, gas optimization strategies, and security considerations
- Hardhat development environment, testing framework, and deployment procedures

The system is designed so that critical academic records are anchored immutably on-chain while off-chain systems enforce business policies. The backend acts as a trusted anchor signer for attendance and workload ledgers, and governance roles approve record changes through a multi-signature proposal workflow.

## Project Structure
The blockchain layer lives under `contracts/`. It contains:
- Solidity contracts implementing core modules
- Hardhat configuration and package scripts
- Deployment scripts that initialize roles and export addresses and ABIs
- Mocha/Chai tests validating access control, event emission, and error behavior

```mermaid
graph TB
subgraph "Contracts"
AL["AttendanceLedger.sol"]
RAT["RecordAuditTrail.sol"]
WL["WorkloadLedger.sol"]
ELR["EduLedgerRoles.sol"]
GR["GovernanceRegistry.sol"]
end
subgraph "Hardhat Scripts"
DA["deploy-attendance.js"]
DW["deploy-workload.js"]
DJ["deploy.js"]
DG["deploy-governance.js"]
end
subgraph "Tests"
TAL["AttendanceLedger.test.js"]
TRT["RecordAuditTrail.test.js"]
TWL["WorkloadLedger.test.js"]
TGR["GovernanceRegistry.test.js"]
end
AL --> |"uses"| ELR
RAT --> |"uses"| ELR
WL --> |"uses"| ELR
DA --> AL
DW --> WL
DJ --> RAT
DG --> GR
TAL --> AL
TRT --> RAT
TWL --> WL
TGR --> GR
```

**Diagram sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)
- [deploy-workload.js:1-81](file://contracts/scripts/deploy-workload.js#L1-L81)
- [deploy.js:1-100](file://contracts/scripts/deploy.js#L1-L100)
- [deploy-governance.js:1-86](file://contracts/scripts/deploy-governance.js#L1-L86)
- [AttendanceLedger.test.js:1-57](file://contracts/test/AttendanceLedger.test.js#L1-L57)
- [RecordAuditTrail.test.js:1-273](file://contracts/test/RecordAuditTrail.test.js#L1-L273)
- [WorkloadLedger.test.js:1-66](file://contracts/test/WorkloadLedger.test.js#L1-L66)
- [GovernanceRegistry.test.js:1-64](file://contracts/test/GovernanceRegistry.test.js#L1-L64)

**Section sources**
- [hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [package.json:1-32](file://contracts/package.json#L1-L32)

## Core Components
- AttendanceLedger: Anchors one immutable PRESENT record per student+session pair. Only the backend may call the anchor function; resubmission is rejected with a custom error. Events provide an immutable audit trail.
- RecordAuditTrail: Implements a multi-signature proposal workflow for academic record changes. Instructors propose changes with IPFS evidence; HOD or Exam Controller approvals execute the change when the required signature threshold is reached.
- WorkloadLedger: Anchors one immutable workload outcome per scheduled class. The backend writes CONDUCTED, CONDUCTED_ZERO_STUDENTS, or UNCONDUCTED once per class.
- EduLedgerRoles: Shared role registry exposing platform roles (student, instructor, HOD, exam controller) and admin utilities to register and revoke roles.
- GovernanceRegistry: One-time bootstrap contract that locks the system root administrative address. Only the deployer can lock it, and the lock is permanent.

These components share consistent patterns:
- Role-based access control via OpenZeppelin AccessControl
- Custom errors for precise failure signaling
- Emitted events as the canonical on-chain record
- View functions for client-side checks before transactions

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

## Architecture Overview
The system separates concerns across modules:
- Anchor modules (AttendanceLedger, WorkloadLedger) accept only backend-signed anchors and emit immutable events.
- Governance module (RecordAuditTrail) enforces multi-signature approval for sensitive record updates.
- Role registry (EduLedgerRoles) centralizes actor identity and permissions.
- Bootstrap governance (GovernanceRegistry) ensures the system root cannot be changed after initialization.

```mermaid
graph TB
Admin["Admin / Deployer"]
Backend["Backend Signer"]
Instructor["Instructor"]
Hod["HOD"]
ExamController["Exam Controller"]
Student["Student"]
subgraph "Anchor Ledgers"
AL["AttendanceLedger<br/>lockAttendance()"]
WL["WorkloadLedger<br/>logWorkload()"]
end
subgraph "Governance"
RAT["RecordAuditTrail<br/>proposeChange(), approve()"]
ELR["EduLedgerRoles<br/>registerRole(), isKnownActor()"]
GR["GovernanceRegistry<br/>lockRoot()"]
end
Admin --> ELR
Admin --> GR
Backend --> AL
Backend --> WL
Instructor --> RAT
Hod --> RAT
ExamController --> RAT
Student --> RAT
```

**Diagram sources**
- [AttendanceLedger.sol:22-84](file://contracts/contracts/AttendanceLedger.sol#L22-L84)
- [WorkloadLedger.sol:26-113](file://contracts/contracts/WorkloadLedger.sol#L26-L113)
- [RecordAuditTrail.sol:24-242](file://contracts/contracts/RecordAuditTrail.sol#L24-L242)
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)
- [GovernanceRegistry.sol:24-95](file://contracts/contracts/GovernanceRegistry.sol#L24-L95)

## Detailed Component Analysis

### AttendanceLedger
Purpose:
- Provide zero-proxy attendance anchoring by recording one immutable PRESENT entry per student+session pair.
- Enforce no-resubmission semantics on-chain.

Key elements:
- Roles: BACKEND_ROLE grants permission to anchor attendance. DEFAULT_ADMIN_ROLE manages BACKEND_ROLE.
- Storage: Nested mapping from studentId to sessionId to boolean locked state.
- Events: AttendanceLocked emitted exactly once per pair.
- Errors: AttendanceAlreadyLocked prevents duplicate anchors.
- Views: isLocked allows clients to check anchoring status.

```mermaid
flowchart TD
Start(["Call lockAttendance(studentId, sessionId)"]) --> CheckRole["Check caller has BACKEND_ROLE"]
CheckRole --> |Unauthorized| RevertAC["Revert AccessControlUnauthorizedAccount"]
CheckRole --> |Authorized| CheckLocked["Check _locked[studentId][sessionId]"]
CheckLocked --> |Already true| RevertLocked["Revert AttendanceAlreadyLocked"]
CheckLocked --> |False| SetLocked["Set _locked[studentId][sessionId] = true"]
SetLocked --> EmitEvent["Emit AttendanceLocked(studentId, sessionId, timestamp)"]
EmitEvent --> End(["Return"])
```

**Diagram sources**
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

Interaction pattern:
- Backend calls lockAttendance with student and session identifiers.
- Clients can call isLocked to avoid unnecessary transactions.
- Off-chain systems enforce policy; the contract guarantees immutability.

Security considerations:
- Strict role gating ensures only the trusted backend can anchor attendance.
- Custom error provides clear failure semantics for duplicate attempts.

Gas optimization notes:
- Simple boolean mapping avoids expensive storage writes beyond the first anchor.
- Minimal data per anchor reduces gas cost.

Testing highlights:
- Verifies successful locking and event emission.
- Confirms reversion on duplicate anchors.
- Confirms unauthorized callers are rejected.

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [AttendanceLedger.test.js:1-57](file://contracts/test/AttendanceLedger.test.js#L1-L57)

### RecordAuditTrail
Purpose:
- Implement a multi-signature anti-tamper audit trail for academic record changes.
- Require at least two valid signatures: the proposer’s automatic signature plus one approver (HOD or Exam Controller).

Key elements:
- Roles: INSTRUCTOR_ROLE proposes changes; HOD_ROLE and EXAM_CONTROLLER_ROLE approve changes; DEFAULT_ADMIN_ROLE manages roles.
- Proposal lifecycle: Pending until REQUIRED_SIGNATURES are collected, then Executed.
- Evidence: Each proposal includes an IPFS CID referencing supporting documentation.
- Events: ProposalCreated, ProposalSigned, and RecordUpdated provide an immutable audit trail.
- Errors: NotAnApprover, ProposalNotFound, ProposalNotPending, AlreadySigned, EmptyField, EmptyIpfsCid.

```mermaid
sequenceDiagram
participant Inst as "Instructor"
participant RAT as "RecordAuditTrail"
participant Hod as "HOD"
participant Chain as "Blockchain"
Inst->>RAT : proposeChange(studentId, field, oldValue, newValue, ipfsCid)
RAT-->>Chain : Emit ProposalCreated
RAT-->>Chain : Emit ProposalSigned(signer=proposer, count=1)
Hod->>RAT : approve(proposalId)
RAT-->>Chain : Emit ProposalSigned(signer=hod, count=2)
RAT-->>Chain : Emit RecordUpdated(field, old/new values, timestamp, ipfsCid)
```

**Diagram sources**
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

Interaction pattern:
- Instructor creates a proposal with evidence and receives an auto-signature.
- HOD or Exam Controller approves; if the threshold is met, the proposal executes and emits RecordUpdated.
- Clients can query getProposal and hasSigned to track state.

Security considerations:
- Approver modifier restricts approvals to authorized roles.
- Duplicate signing is prevented.
- Execution is irreversible and recorded on-chain.

Gas optimization notes:
- Uses a single counter for proposal IDs and a nested mapping for signed flags.
- Avoids redundant storage writes by checking pending status before execution.

Testing highlights:
- Validates role assignment and thresholds.
- Checks proposal creation, approval, and execution paths.
- Ensures invalid inputs and unauthorized actions revert correctly.

**Section sources**
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [RecordAuditTrail.test.js:1-273](file://contracts/test/RecordAuditTrail.test.js#L1-L273)

### WorkloadLedger
Purpose:
- Anchor one immutable workload outcome per scheduled class.
- Support outcomes: CONDUCTED, CONDUCTED_ZERO_STUDENTS, UNCONDUCTED.

Key elements:
- Roles: BACKEND_ROLE grants permission to log workload; DEFAULT_ADMIN_ROLE manages BACKEND_ROLE.
- Storage: Mapping from classId to WorkloadLog and a boolean logged flag.
- Events: WorkloadLogged emitted exactly once per class.
- Errors: WorkloadAlreadyLogged prevents duplicate logs.
- Views: getWorkloadLog returns logged status and details.

```mermaid
flowchart TD
Start(["Call logWorkload(classId, professorId, status)"]) --> CheckRole["Check caller has BACKEND_ROLE"]
CheckRole --> |Unauthorized| RevertAC["Revert AccessControlUnauthorizedAccount"]
CheckRole --> |Authorized| CheckLogged["Check _logged[classId]"]
CheckLogged --> |Already true| RevertLogged["Revert WorkloadAlreadyLogged"]
CheckLogged --> |False| WriteEntry["Write WorkloadLog and set _logged[classId] = true"]
WriteEntry --> EmitEvent["Emit WorkloadLogged(classId, professorId, status, timestamp)"]
EmitEvent --> End(["Return"])
```

**Diagram sources**
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

Interaction pattern:
- Backend determines final workload status and anchors it on-chain.
- Clients use getWorkloadLog to verify anchoring and retrieve details.

Security considerations:
- Strict role gating ensures only the trusted backend can write workload entries.
- Custom error prevents tampering via resubmission.

Gas optimization notes:
- Single struct per class minimizes storage overhead.
- Boolean flag avoids unnecessary reads/writes.

Testing highlights:
- Verifies successful logging and event emission.
- Confirms reversion on duplicate logs.
- Confirms unauthorized callers are rejected.

**Section sources**
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [WorkloadLedger.test.js:1-66](file://contracts/test/WorkloadLedger.test.js#L1-L66)

### EduLedgerRoles
Purpose:
- Centralize platform roles and provide admin utilities to register and revoke roles.

Key elements:
- Roles: STUDENT_ROLE, INSTRUCTOR_ROLE, HOD_ROLE, EXAM_CONTROLLER_ROLE, ADMIN_ROLE alias.
- Functions: registerRole, revokeRoleFrom, isKnownActor.
- Events: RoleRegistered indicates new role assignments.

```mermaid
classDiagram
class EduLedgerRoles {
+ADMIN_ROLE : bytes32
+STUDENT_ROLE : bytes32
+INSTRUCTOR_ROLE : bytes32
+HOD_ROLE : bytes32
+EXAM_CONTROLLER_ROLE : bytes32
+registerRole(account, role) void
+revokeRoleFrom(account, role) void
+isKnownActor(account) bool
}
```

**Diagram sources**
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

Integration points:
- Other contracts reuse role identifiers or read this registry to determine actor permissions.
- Admin deploys and seeds roles during setup.

Security considerations:
- Only admin can register or revoke roles.
- isKnownActor provides a quick check for known platform actors.

**Section sources**
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)

### GovernanceRegistry
Purpose:
- Lock the system root administrative address permanently after a single initialization.

Key elements:
- Immutable deployer address stored at deployment.
- Functions: lockRoot, rootAdmin, isLocked.
- Events: RootLocked emitted exactly once.
- Errors: NotDeployer, RootAlreadyLocked, ZeroRootAddress.

```mermaid
stateDiagram-v2
[*] --> Unlocked
Unlocked --> Locked : "lockRoot(newRootAdmin)"
Locked --> Locked : "lockRoot(...) always reverts"
```

**Diagram sources**
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

Deployment note:
- The script deploys the registry unlocked; the backend bootstrap endpoint signs lockRoot with the deployer key.

Security considerations:
- Only the deployer can lock the root.
- Once locked, no further changes are possible.

**Section sources**
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)
- [deploy-governance.js:1-86](file://contracts/scripts/deploy-governance.js#L1-L86)

## Dependency Analysis
Contract-level dependencies:
- AttendanceLedger depends on OpenZeppelin AccessControl and uses BACKEND_ROLE.
- WorkloadLedger depends on OpenZeppelin AccessControl and uses BACKEND_ROLE.
- RecordAuditTrail depends on OpenZeppelin AccessControl and defines INSTRUCTOR_ROLE, HOD_ROLE, EXAM_CONTROLLER_ROLE.
- EduLedgerRoles exposes shared roles and admin utilities.
- GovernanceRegistry is independent and enforces one-time root lock.

```mermaid
graph LR
OZ["OpenZeppelin AccessControl"]
AL["AttendanceLedger"]
WL["WorkloadLedger"]
RAT["RecordAuditTrail"]
ELR["EduLedgerRoles"]
GR["GovernanceRegistry"]
OZ --> AL
OZ --> WL
OZ --> RAT
ELR --> AL
ELR --> RAT
ELR --> WL
```

**Diagram sources**
- [AttendanceLedger.sol:4-28](file://contracts/contracts/AttendanceLedger.sol#L4-L28)
- [WorkloadLedger.sol:4-32](file://contracts/contracts/WorkloadLedger.sol#L4-L32)
- [RecordAuditTrail.sol:4-36](file://contracts/contracts/RecordAuditTrail.sol#L4-L36)
- [EduLedgerRoles.sol:4-26](file://contracts/contracts/EduLedgerRoles.sol#L4-L26)

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [GovernanceRegistry.sol:1-113](file://contracts/contracts/GovernanceRegistry.sol#L1-L113)

## Performance Considerations
- Optimizer settings: The Hardhat configuration enables the Solidity optimizer with runs set to 200, balancing deployment and execution costs.
- Storage layout:
  - AttendanceLedger uses a compact nested boolean mapping to minimize storage writes.
  - WorkloadLedger stores a single struct per class and a boolean flag to prevent duplicates.
  - RecordAuditTrail uses a sequential ID counter and a nested mapping for signed flags to avoid scanning arrays.
- Gas-efficient checks:
  - View functions like isLocked and getWorkloadLog allow clients to avoid unnecessary transactions.
  - Early reverts with custom errors reduce wasted gas on failed calls.
- Event-driven verification:
  - Relying on events for off-chain indexing avoids expensive on-chain queries.

Recommendations:
- Batch operations where possible (e.g., multiple proposals or anchors in separate transactions but coordinated off-chain).
- Use view functions to pre-validate conditions before sending transactions.
- Monitor gas usage during local testing and adjust optimizer runs if needed.

**Section sources**
- [hardhat.config.js:9-16](file://contracts/hardhat.config.js#L9-L16)
- [AttendanceLedger.sol:34-101](file://contracts/contracts/AttendanceLedger.sol#L34-L101)
- [WorkloadLedger.sol:56-142](file://contracts/contracts/WorkloadLedger.sol#L56-L142)
- [RecordAuditTrail.sol:72-79](file://contracts/contracts/RecordAuditTrail.sol#L72-L79)

## Troubleshooting Guide
Common issues and resolutions:
- Unauthorized account calling protected functions:
  - Cause: Caller lacks required role (e.g., BACKEND_ROLE, INSTRUCTOR_ROLE, HOD_ROLE, EXAM_CONTROLLER_ROLE).
  - Resolution: Ensure the correct role is granted by admin or deployer scripts.
- Duplicate attendance or workload anchors:
  - Cause: Attempting to anchor the same student+session or classId again.
  - Resolution: Check isLocked or getWorkloadLog before submitting; handle custom errors gracefully.
- Invalid proposal inputs:
  - Cause: Empty field or empty IPFS CID in proposeChange.
  - Resolution: Validate inputs off-chain and ensure evidence is pinned to IPFS.
- Approval failures:
  - Cause: Approver not authorized, already signed, or proposal already executed.
  - Resolution: Verify role membership and proposal status; avoid duplicate approvals.
- Governance root lock issues:
  - Cause: Non-deployer attempting lockRoot or trying to lock after initialization.
  - Resolution: Use the deployer key for lockRoot; do not attempt repeated locks.

Debugging tips:
- Use Hardhat console logs in deployment scripts to verify role grants and contract addresses.
- Inspect emitted events to confirm on-chain state transitions.
- Run tests locally to reproduce errors and validate fixes.

**Section sources**
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [GovernanceRegistry.sol:80-95](file://contracts/contracts/GovernanceRegistry.sol#L80-L95)

## Conclusion
EduLedger’s blockchain layer implements a robust, modular architecture:
- Anchor ledgers guarantee immutability and prevent tampering through strict role controls and custom errors.
- Multi-signature governance ensures academic record changes require appropriate approvals and evidence.
- A centralized role registry simplifies permission management across modules.
- A one-time governance root lock secures system administration.

Together, these contracts provide a secure, auditable foundation for attendance, workload, and academic record management, supported by a comprehensive Hardhat development and testing workflow.

## Appendices

### Hardhat Development Environment
- Compiler: Solidity 0.8.24 with optimizer enabled.
- Networks: Local in-process network and persistent localhost node.
- Scripts: Compile, run node, test, and deploy commands for each module.

Usage:
- Install dependencies and compile contracts.
- Start local chain and seed accounts if needed.
- Run tests to validate behavior.
- Deploy contracts and grant roles via scripts.

**Section sources**
- [hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [package.json:10-20](file://contracts/package.json#L10-L20)

### Testing Framework
- Mocha/Chai suite with Hardhat matchers for event assertions and custom error checks.
- Test coverage includes:
  - Successful operations and event emissions
  - Role enforcement and unauthorized access rejections
  - Duplicate operation prevention
  - Proposal lifecycle validation

Run tests:
- Execute full suite or specific test files.

**Section sources**
- [AttendanceLedger.test.js:1-57](file://contracts/test/AttendanceLedger.test.js#L1-L57)
- [RecordAuditTrail.test.js:1-273](file://contracts/test/RecordAuditTrail.test.js#L1-L273)
- [WorkloadLedger.test.js:1-66](file://contracts/test/WorkloadLedger.test.js#L1-L66)
- [GovernanceRegistry.test.js:1-64](file://contracts/test/GovernanceRegistry.test.js#L1-L64)

### Deployment Procedures
- Deploy AttendanceLedger:
  - Deploys contract and grants BACKEND_ROLE to deployer for local development.
  - Exports address and ABI to deployed/AttendanceLedger.json.
- Deploy WorkloadLedger:
  - Same pattern as AttendanceLedger for backend role assignment.
  - Exports address and ABI to deployed/WorkloadLedger.json.
- Deploy RecordAuditTrail:
  - Deploys contract and grants INSTRUCTOR_ROLE, HOD_ROLE, EXAM_CONTROLLER_ROLE based on accounts.json.
  - Exports address and ABI to deployed/RecordAuditTrail.json.
- Deploy GovernanceRegistry:
  - Deploys contract unlocked; backend bootstrap endpoint signs lockRoot with deployer key.
  - Exports address and ABI to deployed/GovernanceRegistry.json.

Ordering guidance:
- For local development, run deployments in the documented order to keep addresses stable.
- Always seed accounts before deploying contracts that depend on them.

**Section sources**
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)
- [deploy-workload.js:1-81](file://contracts/scripts/deploy-workload.js#L1-L81)
- [deploy.js:1-100](file://contracts/scripts/deploy.js#L1-L100)
- [deploy-governance.js:1-86](file://contracts/scripts/deploy-governance.js#L1-L86)