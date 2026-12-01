# Grade Proposal Workflow

<cite>
**Referenced Files in This Document**   
- [README.md](file://README.md)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [grades.py](file://backend/app/api/grades.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [proposal.py](file://backend/app/models/proposal.py)
- [records.py](file://backend/app/api/records.py)
- [GradeCorrectionRequestCard.jsx](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx)
- [GradeCorrectionsCard.jsx](file://frontend/src/components/GradeCorrectionsCard.jsx)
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
This document explains the Grade Proposal Workflow used by instructors to propose academic record changes, submit grade correction requests, and track proposal status through EduLedger’s governance system. The workflow combines:

- A React instructor interface for creating grade correction requests.
- A Flask backend that validates inputs, pins evidence to IPFS, locks existing grades, and records proposals on-chain.
- A Solidity smart contract enforcing a multi-signature approval process.
- A local database mirror for listing pending corrections and tracking HOD decisions.
- An immutable blockchain audit trail anchored by emitted events.

The design ensures that no single party can unilaterally change an academic record. Proposals are created with supporting evidence, locked until reviewed, and only applied after the required approvals.

## Project Structure
The Grade Proposal Workflow spans three layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Frontend | Instructor UI for proposing corrections and viewing request status | `GradeCorrectionRequestCard.jsx`, `GradeCorrectionsCard.jsx` |
| Backend API | Input validation, IPFS evidence pinning, row locking, chain calls, and decision handling | `grades.py`, `audit_trail.py`, `proposal.py`, `records.py` |
| Blockchain | Multi-sig proposal lifecycle, signature enforcement, and immutable audit events | `RecordAuditTrail.sol`, `RecordAuditTrail.test.js` |

```mermaid
graph TB
subgraph "Frontend"
F_Instructor["Instructor UI<br/>GradeCorrectionRequestCard"]
F_List["Grade Corrections List<br/>GradeCorrectionsCard"]
end
subgraph "Backend"
B_API["Grades API<br/>grades.py"]
B_Audit["Audit Trail Client<br/>audit_trail.py"]
B_Model["Proposal Model<br/>proposal.py"]
B_Records["Generic Records Gate<br/>records.py"]
end
subgraph "Blockchain"
C_Contract["RecordAuditTrail.sol"]
C_Test["RecordAuditTrail.test.js"]
end
F_Instructor --> B_API
F_List --> B_API
B_API --> B_Audit
B_API --> B_Model
B_API --> B_Records
B_Audit --> C_Contract
C_Contract --> C_Test
```

**Diagram sources**
- [GradeCorrectionRequestCard.jsx:102-125](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx#L102-L125)
- [GradeCorrectionsCard.jsx:52-61](file://frontend/src/components/GradeCorrectionsCard.jsx#L52-L61)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)
- [RecordAuditTrail.test.js:84-129](file://contracts/test/RecordAuditTrail.test.js#L84-L129)

**Section sources**
- [README.md:1-28](file://README.md#L1-L28)
- [README.md:246-265](file://README.md#L246-L265)

## Core Components
The grade proposal workflow is built around five core components:

1. **Instructor Request Form**
   - Collects student ID, course code, new grade, and justification.
   - Loads the current grade before submission.
   - Prevents submission when a correction is already pending or the justification is too short.

2. **Grade Correction API**
   - Validates inputs and enforces field length limits.
   - Pins a structured JSON evidence payload to IPFS.
   - Creates an on-chain proposal and mirrors it locally.
   - Locks the affected grade row until the HOD approves or rejects.

3. **Audit Trail Client**
   - Signs transactions using role-specific private keys.
   - Calls `proposeChange` for instructors and `approve` for approvers.
   - Decodes contract events and normalizes proposal state.

4. **Local Proposal Mirror**
   - Stores proposal metadata, status, proposer identity, justification, and rejection reason.
   - Supports both generic record proposals and grade-specific corrections.

5. **Smart Contract Governance**
   - Requires exactly two signatures: the instructor’s automatic signature plus one approver.
   - Auto-executes when the threshold is reached.
   - Emits immutable `RecordUpdated` events as the audit anchor.

**Section sources**
- [GradeCorrectionRequestCard.jsx:14-130](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx#L14-L130)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)
- [RecordAuditTrail.sol:42-66](file://contracts/contracts/RecordAuditTrail.sol#L42-L66)

## Architecture Overview
The end-to-end flow starts with an instructor submitting a grade correction request and ends with either an approved on-chain execution or an off-chain rejection.

```mermaid
sequenceDiagram
participant Instructor as "Instructor UI"
participant GradesAPI as "Grades API"
participant IPFS as "IPFS Evidence"
participant AuditClient as "Audit Trail Client"
participant Contract as "RecordAuditTrail"
participant DB as "Local Database"
Instructor->>GradesAPI : "POST /grades/corrections"
GradesAPI->>GradesAPI : "Validate student_id, course_code, new_grade, justification"
GradesAPI->>IPFS : "Pin justification JSON"
IPFS-->>GradesAPI : "Return CID"
GradesAPI->>AuditClient : "propose_change(student_id, field, old_value, new_value, ipfs_cid)"
AuditClient->>Contract : "proposeChange()"
Contract-->>AuditClient : "ProposalCreated + ProposalSigned"
AuditClient-->>GradesAPI : "proposal_id, transaction_hash, status"
GradesAPI->>DB : "Create Proposal mirror + lock Grade row"
DB-->>GradesAPI : "Success"
GradesAPI-->>Instructor : "Pending correction, transaction hash, IPFS link"
```

**Diagram sources**
- [GradeCorrectionRequestCard.jsx:102-125](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx#L102-L125)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

## Detailed Component Analysis

### Smart Contract: RecordAuditTrail
The contract defines the authoritative proposal lifecycle. It uses OpenZeppelin AccessControl roles:

- `INSTRUCTOR_ROLE`: may propose changes.
- `HOD_ROLE`: may approve pending proposals.
- `EXAM_CONTROLLER_ROLE`: may approve pending proposals.
- `DEFAULT_ADMIN_ROLE`: manages roles.

Key behaviors:

- `proposeChange` creates a `Pending` proposal and immediately counts the instructor’s signature as one of the required signatures.
- `approve` adds an approver’s signature; when the count reaches `REQUIRED_SIGNATURES`, the proposal becomes `Executed` and emits `RecordUpdated`.
- Duplicate signatures and late approvals are rejected.
- Views expose proposal details, signing state, and total proposal count.

```mermaid
classDiagram
class RecordAuditTrail {
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+uint256 REQUIRED_SIGNATURES
+proposeChange(studentId, field, oldValue, newValue, ipfsCid) uint256
+approve(proposalId) void
+getProposal(proposalId) Proposal
+hasSigned(proposalId, account) bool
+proposalCount() uint256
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
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)
- [RecordAuditTrail.test.js:1-273](file://contracts/test/RecordAuditTrail.test.js#L1-L273)

### Backend: Grade Correction API
The grade correction API implements Phase 1.4a behavior:

- Only `FACULTY` users can propose corrections.
- Only `HOD` users can approve or reject.
- Approvals call the contract; rejections are off-chain only.
- Approved corrections update the grade and clear the lock.
- Rejected corrections release the lock but leave the grade unchanged.

Important validation rules:

- Student ID must be a positive integer within the supported range.
- Course code and grade strings have maximum lengths.
- Justification must meet a minimum character count.
- The new grade must differ from the current grade.
- A grade cannot have more than one pending correction.

```mermaid
flowchart TD
Start(["POST /grades/corrections"]) --> Validate["Validate body fields"]
Validate --> Valid{"All fields valid?"}
Valid --> |No| ReturnError["Return validation error"]
Valid --> |Yes| LoadGrade["Load Grade row with FOR UPDATE"]
LoadGrade --> Found{"Grade exists?"}
Found --> |No| NotFound["Return grade_not_found"]
Found --> |Yes| Locked{"Already locked by another proposal?"}
Locked --> |Yes| Conflict["Return grade_locked"]
Locked --> |No| SameGrade{"New grade equals current grade?"}
SameGrade --> |Yes| Unchanged["Return grade_unchanged"]
SameGrade --> |No| PinEvidence["Pin justification JSON to IPFS"]
PinEvidence --> ChainPropose["Call audit_trail.propose_change"]
ChainPropose --> Mirror["Create Proposal mirror + lock Grade row"]
Mirror --> Success["Return 201 with correction, transaction hash, IPFS CID"]
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)

### Backend: Audit Trail Client
The audit trail client is the bridge between the backend and the `RecordAuditTrail` contract. It:

- Loads the deployed contract artifact and address.
- Uses role-specific signer keys:
  - `INSTRUCTOR_SIGNER_PRIVATE_KEY` for proposals.
  - `HOD_SIGNER_PRIVATE_KEY` or `EXAM_CONTROLLER_SIGNER_PRIVATE_KEY` for approvals.
- Encodes Solidity custom errors into machine-readable `AuditTrailError` codes.
- Normalizes `getProposal` results regardless of tuple or mapping ABI output.
- Returns decoded events such as `ProposalCreated` and `RecordUpdated`.

```mermaid
flowchart TD
Entry(["propose_change / approve_proposal"]) --> LoadContract["_load_audit_trail()"]
LoadContract --> Signer["Select signer key by role"]
Signer --> BuildTx["Build signed transaction"]
BuildTx --> SendTx["Send raw transaction and wait for receipt"]
SendTx --> DecodeEvents["Decode relevant event"]
DecodeEvents --> Normalize["Normalize proposal state"]
Normalize --> Result["Return proposal_id, transaction_hash, status, event"]
```

**Diagram sources**
- [audit_trail.py:67-108](file://backend/app/services/audit_trail.py#L67-L108)
- [audit_trail.py:169-201](file://backend/app/services/audit_trail.py#L169-L201)
- [audit_trail.py:252-321](file://backend/app/services/audit_trail.py#L252-L321)

**Section sources**
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

### Local Proposal Model
The `Proposal` model stores a local mirror of on-chain proposals. For grade corrections, it also tracks:

- The proposing faculty user.
- The justification text.
- The HOD’s rejection reason.
- Whether the proposal is pending, executed, or locally rejected.

The model intentionally does not enforce a foreign key to students because proposals may target students who were never enrolled for biometric attendance.

```mermaid
classDiagram
class Proposal {
+int id
+int student_id
+string field
+string old_value
+string new_value
+string ipfs_cid
+int onchain_proposal_id
+string status
+datetime created_at
+int proposer_id
+text justification
+text rejection_reason
+to_dict() dict
}
```

**Diagram sources**
- [proposal.py:30-83](file://backend/app/models/proposal.py#L30-L83)

**Section sources**
- [proposal.py:1-83](file://backend/app/models/proposal.py#L1-L83)

### Generic Records Gate
The generic records approval endpoint protects grade corrections from being approved through the wrong route. If a proposal field starts with `grade:`, the generic endpoint redirects to the dedicated grade correction approval path. This prevents bypassing grade-specific business logic.

**Section sources**
- [records.py:176-205](file://backend/app/api/records.py#L176-L205)

### Frontend: Instructor Grade Correction Request
The instructor card provides:

- Student ID and course code inputs.
- Read-only display of the current grade.
- New grade input with length validation.
- Justification textarea with a minimum character counter.
- Submission guardrails:
  - Current grade must load successfully.
  - The grade must not already be locked.
  - The new grade must differ from the current grade.
  - Justification must meet the minimum length.

On success, the UI shows:

- The on-chain proposal ID.
- Transaction hash.
- A link to view the pinned IPFS evidence.
- A notice that the correction is pending HOD review.

```mermaid
flowchart TD
UserInput["Enter student ID, course code, new grade, justification"] --> LoadCurrent["Load current grade"]
LoadCurrent --> ValidateUI["Client-side validation"]
ValidateUI --> Submit["Submit POST /grades/corrections"]
Submit --> Response{"Response success?"}
Response --> |Yes| ShowResult["Show proposal ID, transaction hash, IPFS link"]
Response --> |No| ShowError["Show error banner"]
```

**Diagram sources**
- [GradeCorrectionRequestCard.jsx:14-130](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx#L14-L130)
- [GradeCorrectionRequestCard.jsx:189-205](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx#L189-L205)

**Section sources**
- [GradeCorrectionRequestCard.jsx:1-209](file://frontend/src/components/instructor/GradeCorrectionRequestCard.jsx#L1-L209)

### Frontend: Grade Corrections List
The shared corrections list component supports:

- Role-scoped visibility:
  - Faculty see their own requests.
  - HOD and Admin see all corrections.
- Pending-first sorting.
- Approval and rejection controls for HOD reviewers.
- Status chips:
  - Pending
  - Executed (displayed as Approved in the UI)
  - Rejected
- Links to IPFS evidence.
- Refresh and action serialization to avoid concurrent HOD decisions.

```mermaid
flowchart TD
LoadList["GET /grades/corrections"] --> Render["Render correction rows"]
Render --> Review{"Can review?"}
Review --> |No| ViewOnly["View-only mode"]
Review --> |Yes| Actions["Approve or Reject actions"]
Actions --> Approve["POST /grades/corrections/<id>/approve"]
Actions --> Reject["POST /grades/corrections/<id>/reject"]
Approve --> UpdateRow["Update row to Executed/Approved"]
Reject --> UpdateRow["Update row to Rejected"]
```

**Diagram sources**
- [GradeCorrectionsCard.jsx:52-61](file://frontend/src/components/GradeCorrectionsCard.jsx#L52-L61)
- [GradeCorrectionsCard.jsx:69-104](file://frontend/src/components/GradeCorrectionsCard.jsx#L69-L104)
- [GradeCorrectionsCard.jsx:188-219](file://frontend/src/components/GradeCorrectionsCard.jsx#L188-L219)

**Section sources**
- [GradeCorrectionsCard.jsx:1-233](file://frontend/src/components/GradeCorrectionsCard.jsx#L1-L233)

## Dependency Analysis
The grade proposal workflow has clear layering and controlled coupling:

- The frontend depends on the backend REST API.
- The backend API depends on:
  - Authentication and role checks.
  - IPFS for evidence pinning.
  - The audit trail service for blockchain interaction.
  - SQLAlchemy for local proposal and grade state.
- The audit trail service depends on Web3 and the deployed contract artifact.
- The smart contract is independent and serves as the final authority for proposal state and execution.

```mermaid
graph LR
FE["Frontend Components"] --> API["Grades API"]
API --> Auth["Auth & Roles"]
API --> IPFS["IPFS Upload"]
API --> DB["Database Models"]
API --> AT["Audit Trail Client"]
AT --> W3["Web3 / Hardhat RPC"]
W3 --> Contract["RecordAuditTrail.sol"]
```

**Diagram sources**
- [grades.py:30-45](file://backend/app/api/grades.py#L30-L45)
- [audit_trail.py:13-21](file://backend/app/services/audit_trail.py#L13-L21)
- [RecordAuditTrail.sol:1-23](file://contracts/contracts/RecordAuditTrail.sol#L1-L23)

**Section sources**
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

## Performance Considerations
- **Concurrent proposals:** The backend uses `SELECT ... FOR UPDATE` on the affected grade row to serialize concurrent proposals for the same student-course pair.
- **Chain write first:** On-chain writes happen before local database updates, preventing inconsistent state if a transaction fails.
- **Event decoding warnings:** The audit trail client suppresses expected web3 warnings when processing receipts that emit multiple events.
- **Frontend refresh strategy:** The UI debounces grade lookups and uses version keys to avoid stale data while allowing draft preservation on failure.
- **Approval race protection:** The contract prevents duplicate signatures and late approvals, ensuring only one effective approval per proposal.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Error Scenarios

| Scenario | Expected Behavior | Likely Cause | Resolution |
|---|---|---|---|
| Justification too short | Validation error during proposal creation | Justification below minimum character count | Expand the justification text |
| Grade not found | 404 during proposal creation | No grade row for the given student and course | Verify student ID and course code |
| Grade locked | 409 conflict | Another correction is already pending | Wait for HOD approval or rejection |
| New grade equals current grade | Validation error | No actual change requested | Enter a different grade |
| Wrong approver role | 403 or contract revert | Non-HOD attempted approval | Use HOD credentials |
| Already signed proposal | Contract revert | Duplicate approval attempt | Do not re-approve |
| Proposal already executed | Contract revert | Approving an executed proposal | Treat the proposal as completed |
| IPFS upload failure | 502 backend error | IPFS node unavailable or upload failed | Check IPFS configuration and retry |
| Blockchain unavailable | 503 or audit trail error | Hardhat node not running or RPC unreachable | Start the local chain and verify RPC URL |

**Section sources**
- [grades.py:121-209](file://backend/app/api/grades.py#L121-L209)
- [grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)
- [RecordAuditTrail.test.js:102-129](file://contracts/test/RecordAuditTrail.test.js#L102-L129)
- [RecordAuditTrail.test.js:154-213](file://contracts/test/RecordAuditTrail.test.js#L154-L213)

## Conclusion
The Grade Proposal Workflow provides a secure, auditable process for changing academic records. Instructors initiate corrections with verifiable evidence, the backend enforces business rules and locks records, and the smart contract enforces multi-signature governance. Approved corrections become immutable audit anchors, while rejected corrections remain transparently recorded locally. This design balances operational usability with structural honesty, making unauthorized or unilateral grade changes difficult to perform and easy to investigate.

[No sources needed since this section summarizes without analyzing specific files]