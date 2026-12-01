# Attendance Ledger Contract

<cite>
**Referenced Files in This Document**
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
- [deploy-attendance.js](file://contracts/scripts/deploy-attendance.js)
- [AttendanceLedger.json](file://contracts/deployed/AttendanceLedger.json)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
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
This document explains the AttendanceLedger smart contract and its integration with the backend to implement a zero-proxy attendance anchoring mechanism. The system records one immutable “PRESENT” anchor per student and session pair on-chain, enforced by role-based access control and a no-resubmission model. The backend is the only trusted signer allowed to write anchors; clients never call the contract directly.

Key goals:
- Provide an immutable, tamper-resistant attendance record anchored on-chain.
- Prevent replay attacks and duplicate submissions through on-chain locking.
- Keep the client experience simple while relying on the backend for security-critical operations.
- Offer clear event emission and verification interfaces for auditors and off-chain systems.

## Project Structure
The relevant parts of the repository are organized into:
- Solidity contracts under `contracts/contracts`.
- Hardhat deployment scripts and artifacts under `contracts/scripts` and `contracts/deployed`.
- Backend Flask API and blockchain client under `backend/app`.
- Unit tests under `contracts/test`.

```mermaid
graph TB
subgraph "Contracts"
AL["AttendanceLedger.sol"]
ER["EduLedgerRoles.sol"]
end
subgraph "Deployment"
DA["deploy-attendance.js"]
ADJ["AttendanceLedger.json"]
end
subgraph "Backend"
API["attendance.py"]
BC["blockchain.py"]
end
subgraph "Tests"
T["AttendanceLedger.test.js"]
end
API --> BC
BC --> AL
DA --> AL
DA --> ADJ
T --> AL
```

**Diagram sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [EduLedgerRoles.sol:1-55](file://contracts/contracts/EduLedgerRoles.sol#L1-L55)
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)
- [AttendanceLedger.json:1-59](file://contracts/deployed/AttendanceLedger.json#L1-L59)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [AttendanceLedger.test.js:1-57](file://contracts/test/AttendanceLedger.test.js#L1-L57)

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)

## Core Components
- AttendanceLedger contract: Implements the zero-proxy anchor, role checks, locking storage, events, and view functions.
- EduLedgerRoles contract: Provides shared role definitions and registration utilities used across the platform.
- Backend blockchain client: Loads the deployed artifact, connects to the node, signs transactions, estimates gas, and handles errors.
- Backend attendance API: Orchestrates identity verification, session nonce validation, device binding, and on-chain locking.

**Section sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)
- [blockchain.py:35-140](file://backend/app/services/blockchain.py#L35-L140)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

## Architecture Overview
The zero-proxy attendance flow ensures that only the backend can anchor attendance, and each student-session pair can be locked exactly once.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant API as "Flask Attendance API"
participant BC as "Blockchain Client"
participant Chain as "AttendanceLedger Contract"
Client->>API : POST /attendance/scan<br/>{"verification_token","device_id","session_id","nonce"}
API->>API : Validate token, session, nonce, device
API->>BC : isLocked(studentId, sessionId)
BC-->>API : false
API->>BC : lock_attendance(studentId, sessionId)
BC->>Chain : lockAttendance(studentId, sessionId)<br/>signed by BACKEND_ROLE
Chain-->>BC : emit AttendanceLocked
BC-->>API : {transaction_hash, block_number, locked_at}
API-->>Client : 200 OK with anchor metadata
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:85-140](file://backend/app/services/blockchain.py#L85-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

## Detailed Component Analysis

### AttendanceLedger Contract
The contract implements:
- Role management via OpenZeppelin AccessControl.
- A two-dimensional mapping storing whether a student’s attendance is locked for a session.
- A single write function restricted to the backend role.
- An event emitted exactly once per student-session pair.
- A view function to check lock status.

```mermaid
classDiagram
class AttendanceLedger {
+bytes32 BACKEND_ROLE
-mapping studentId => mapping(sessionId => bool) _locked
+constructor(admin)
+lockAttendance(studentId, sessionId) void
+isLocked(studentId, sessionId) bool
<<AccessControl>>
}
class EduLedgerRoles {
+bytes32 ADMIN_ROLE
+bytes32 STUDENT_ROLE
+bytes32 INSTRUCTOR_ROLE
+bytes32 HOD_ROLE
+bytes32 EXAM_CONTROLLER_ROLE
+registerRole(account, role) void
+revokeRoleFrom(account, role) void
+isKnownActor(account) bool
<<AccessControl>>
}
AttendanceLedger <.. EduLedgerRoles : "uses similar role pattern"
```

**Diagram sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

#### Zero-Proxy Anchoring Mechanism
- Only the backend signer (address holding BACKEND_ROLE) can call `lockAttendance`.
- Each `(studentId, sessionId)` pair is stored as a boolean flag; once true, it cannot be changed.
- Repeated calls revert with a custom error, enforcing immutability and no-resubmission.

Security implications:
- Clients do not interact with the contract directly, reducing attack surface.
- Replay attempts fail because the state is persistent and checked before writing.

**Section sources**
- [AttendanceLedger.sol:27-35](file://contracts/contracts/AttendanceLedger.sol#L27-L35)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

#### No-Resubmission Security Model
- On-chain guard: `_locked[studentId][sessionId]` prevents duplicate locks.
- Off-chain pre-check: Backend calls `isLocked` before submitting a transaction.
- Error handling: Backend maps reverts to a machine-readable error code.

```mermaid
flowchart TD
Start(["Check-in Request"]) --> PreCheck["Call isLocked(studentId, sessionId)"]
PreCheck --> Locked{"Already locked?"}
Locked --> |Yes| Reject["Return 'attendance_already_locked'"]
Locked --> |No| Submit["Submit lockAttendance(tx)"]
Submit --> OnChainLock{"On-chain success?"}
OnChainLock --> |No| HandleError["Map revert to error code"]
OnChainLock --> |Yes| EmitEvent["Emit AttendanceLocked"]
EmitEvent --> Success["Return tx hash and block info"]
```

**Diagram sources**
- [blockchain.py:74-140](file://backend/app/services/blockchain.py#L74-L140)
- [AttendanceLedger.sol:99-101](file://contracts/contracts/AttendanceLedger.sol#L99-L101)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

#### Role Management Functions
- Constructor grants DEFAULT_ADMIN_ROLE to the admin address.
- BACKEND_ROLE is a constant role identifier for the trusted backend signer.
- Admin can grant or revoke BACKEND_ROLE using AccessControl methods.

Operational notes:
- Local development uses the deployer as both admin and backend signer.
- Production should assign BACKEND_ROLE to a dedicated backend signing account.

**Section sources**
- [AttendanceLedger.sol:57-61](file://contracts/contracts/AttendanceLedger.sol#L57-L61)
- [AttendanceLedger.sol:27-28](file://contracts/contracts/AttendanceLedger.sol#L27-L28)
- [deploy-attendance.js:36-48](file://contracts/scripts/deploy-attendance.js#L36-L48)

#### Core Functions and Events
- `lockAttendance(studentId, sessionId)`: Anchors PRESENT for a student in a session. Emits `AttendanceLocked`.
- `isLocked(studentId, sessionId)`: View function returning the lock status.
- Event `AttendanceLocked(studentId, sessionId, timestamp)`: Emitted exactly once per pair.

Usage patterns:
- Off-chain systems can index `AttendanceLocked` events to build audit trails.
- Clients can verify presence by calling `isLocked` or scanning events.

**Section sources**
- [AttendanceLedger.sol:76-101](file://contracts/contracts/AttendanceLedger.sol#L76-L101)

### Backend Integration

#### Blockchain Client
Responsibilities:
- Load ABI and address from the deployed artifact.
- Connect to the Ethereum node and validate connectivity.
- Build, sign, estimate gas, and send transactions using the backend signer.
- Map on-chain reverts to structured errors.

Key behaviors:
- Uses `estimate_gas` plus a safety margin for robustness.
- Waits for transaction receipt and extracts block timestamp.
- Converts `AttendanceAlreadyLocked` to a specific error code.

```mermaid
flowchart TD
LoadArtifact["Load ABI and Address"] --> Connect["Connect to Node"]
Connect --> Valid{"Connected?"}
Valid --> |No| ErrUnavailable["Raise 'blockchain_unavailable'"]
Valid --> |Yes| BuildTx["Build Transaction"]
BuildTx --> SignTx["Sign with Backend Private Key"]
SignTx --> SendTx["Send Raw Transaction"]
SendTx --> WaitReceipt["Wait for Receipt"]
WaitReceipt --> Status{"Status == 1?"}
Status --> |No| ErrRevert["Raise 'blockchain_error'"]
Status --> |Yes| ReturnMeta["Return tx hash, block number, locked_at"]
```

**Diagram sources**
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [blockchain.py:85-140](file://backend/app/services/blockchain.py#L85-L140)

**Section sources**
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)

#### Attendance API Workflow
Responsibilities:
- Verify student identity via face matching or WebAuthn stub.
- Validate session existence, activity, and rotating nonce/code.
- Bind device ID to the authenticated student.
- Perform on-chain lock after all checks pass.

Validation order:
- Verification token validity and subject match.
- Session and nonce/code correctness.
- Device binding confirmation.
- On-chain lock pre-check and submission.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "attendance.py"
participant Token as "VerificationToken Service"
participant Code as "AttendanceCode Service"
participant DB as "Database"
participant BC as "blockchain.py"
participant Chain as "AttendanceLedger"
Client->>API : POST /attendance/verify-identity
API->>Token : mint(token)
Token-->>API : {token, expires_at}
API-->>Client : verification_token
Client->>API : POST /attendance/scan
API->>Token : verify(token)
API->>DB : load session and student
API->>Code : validate nonce/code
API->>DB : confirm device binding
API->>BC : isLocked(studentId, sessionId)
BC-->>API : false
API->>BC : lock_attendance(studentId, sessionId)
BC->>Chain : lockAttendance(...)
Chain-->>BC : AttendanceLocked
BC-->>API : {transaction_hash, block_number, locked_at}
API-->>Client : 200 OK with anchor metadata
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:85-140](file://backend/app/services/blockchain.py#L85-L140)
- [AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

**Section sources**
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)

### Deployment and Artifacts
- Deployment script deploys AttendanceLedger, grants BACKEND_ROLE to the deployer (local dev), and writes the artifact JSON.
- Artifact includes contract name, network, chainId, address, roles, and ABI.
- Backend loads the artifact path and address automatically if configured.

Operational guidance:
- Run local node and deploy script before starting backend.
- Ensure backend config points to the correct RPC URL and contract address.

**Section sources**
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)
- [AttendanceLedger.json:1-59](file://contracts/deployed/AttendanceLedger.json#L1-L59)
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)

### Testing Coverage
Unit tests verify:
- Successful lock and event emission.
- Revert behavior for duplicate locks.
- Unauthorized access rejection.

These tests provide confidence in the contract’s security properties and event semantics.

**Section sources**
- [AttendanceLedger.test.js:1-57](file://contracts/test/AttendanceLedger.test.js#L1-L57)

## Dependency Analysis
The system exhibits clear layering:
- Frontend/mobile clients interact with the backend API.
- Backend orchestrates identity, session, and device checks, then interacts with the blockchain client.
- Blockchain client depends on the deployed artifact and Ethereum node.
- Smart contract depends on OpenZeppelin AccessControl.

```mermaid
graph TB
FE["Frontend/Mobile"] --> API["attendance.py"]
API --> BC["blockchain.py"]
BC --> ART["AttendanceLedger.json"]
BC --> ETH["Ethereum Node"]
ETH --> CHAIN["AttendanceLedger.sol"]
```

**Diagram sources**
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [AttendanceLedger.json:1-59](file://contracts/deployed/AttendanceLedger.json#L1-L59)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)

**Section sources**
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)

## Performance Considerations
Gas optimization techniques observed:
- Minimal storage footprint: a single boolean flag per student-session pair avoids expensive data structures.
- Single-write function reduces complexity and potential gas spikes.
- Backend estimates gas and adds a safety margin to reduce revert risk due to fluctuating gas prices.

Recommendations:
- Monitor gas usage during peak times and adjust the safety margin if necessary.
- Batch operations at the backend level where possible to reduce overall transaction volume.
- Use event indexing efficiently to avoid heavy on-chain reads.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Blockchain unavailable:
  - Cause: Node unreachable or misconfigured RPC URL.
  - Resolution: Ensure local node is running and RPC URL is correct.
- Contract not configured:
  - Cause: Missing artifact or contract address.
  - Resolution: Run deployment script and ensure backend configuration references the artifact.
- Attendance already locked:
  - Cause: Duplicate submission for the same student-session pair.
  - Resolution: Check `isLocked` result and handle the error gracefully.
- Unauthorized account:
  - Cause: Backend signer lacks BACKEND_ROLE.
  - Resolution: Grant BACKEND_ROLE to the backend signing address via admin role.

Backend error codes:
- `blockchain_unavailable`: Network-level failure.
- `blockchain_not_configured`: Missing artifact or address.
- `attendance_already_locked`: Duplicate lock attempt.
- `blockchain_error`: General transaction failure.

**Section sources**
- [blockchain.py:21-28](file://backend/app/services/blockchain.py#L21-L28)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [blockchain.py:112-140](file://backend/app/services/blockchain.py#L112-L140)
- [AttendanceLedger.sol:49-51](file://contracts/contracts/AttendanceLedger.sol#L49-L51)

## Conclusion
The AttendanceLedger contract provides a secure, minimal, and immutable anchor for attendance records. Combined with the backend’s strict validation and role-based access control, it enforces a zero-proxy, no-resubmission model that protects against replay attacks and duplicate submissions. The design emphasizes clarity, security, and operational simplicity, making it suitable for educational environments requiring trustworthy attendance tracking.

[No sources needed since this section summarizes without analyzing specific files]