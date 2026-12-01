# Project Overview

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [__init__.py](file://backend/app/__init__.py)
- [App.jsx](file://frontend/src/App.jsx)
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
EduLedger is a blockchain-backed university trust and verification platform designed to replace single-point administrative trust with structural honesty. Instead of relying on one clerk or admin to act honestly, the system enforces honesty through three mechanisms:

- Cryptographic verification: identity checks, device binding, QR nonces, and on-chain anchors.
- Time-based automation: rotating QR nonces, session expiration, background scheduling, and deadline-driven workload flags.
- Multi-party on-chain approval: proposals require multiple authorized signatures before academic record changes are applied.

The MVP focuses on three modules:

1. Zero-Proxy Attendance Engine
2. Multi-Sig Anti-Tamper Audit Trail
3. Faculty Workload Ledger

This overview explains what EduLedger does, how it is organized, and how its backend, frontend, mobile app, and smart contracts work together. It is written for beginners entering blockchain applications as well as experienced developers evaluating architectural decisions.

**Section sources**
- [README.md:1-18](file://README.md#L1-L18)

## Project Structure
EduLedger follows a clear multi-package layout:

| Path | Purpose |
|---|---|
| `contracts/` | Solidity smart contracts built with Hardhat and OpenZeppelin |
| `backend/` | Flask REST API with versioned blueprints, database models, services, and background jobs |
| `frontend/` | React + Vite UI with role-based dashboards |
| `mobile/` | Expo-based mobile client for student attendance flows |
| `scripts/` | Deployment and demo-seeding scripts |
| `docs/` | Product requirements documentation |

```mermaid
graph TB
subgraph "Client Layer"
FE["React Frontend<br/>Role Dashboards"]
MOBILE["Mobile App<br/>Student Attendance Flow"]
end
subgraph "Backend Layer"
FLASK["Flask Backend<br/>REST API + Sockets + Scheduler"]
DB["Database<br/>Models + Timetable + Workload"]
end
subgraph "Blockchain Layer"
ETH["Local Ethereum Chain<br/>Hardhat JSON-RPC"]
ATT["AttendanceLedger<br/>On-Chain Attendance Anchor"]
AUDIT["RecordAuditTrail<br/>Multi-Sig Proposal Workflow"]
WL["WorkloadLedger<br/>Immutable Faculty Workload"]
end
FE --> FLASK
MOBILE --> FLASK
FLASK --> DB
FLASK --> ETH
ETH --> ATT
ETH --> AUDIT
ETH --> WL
```

**Diagram sources**
- [README.md:20-28](file://README.md#L20-L28)
- [README.md:36-67](file://README.md#L36-L67)
- [README.md:93-141](file://README.md#L93-L141)
- [README.md:246-265](file://README.md#L246-L265)

### Repository Layout Explanation
- The contracts directory contains the on-chain logic for each MVP module.
- The backend provides APIs for authentication, attendance sessions, check-in scanning, governance, records, grades, faculty workload, IPFS integration, and health checks.
- The frontend routes users by role and renders dashboards for students, instructors, HODs, and admins.
- The mobile app supports student enrollment, device registration, face capture, QR scanning, and attendance submission.
- Scripts automate local chain deployment, role seeding, and demo data population.

**Section sources**
- [README.md:20-28](file://README.md#L20-L28)
- [README.md:93-141](file://README.md#L93-L141)
- [README.md:246-265](file://README.md#L246-L265)

## Core Components
EduLedger’s MVP consists of three core modules, each backed by a dedicated smart contract and supported by backend and frontend workflows.

### Zero-Proxy Attendance Engine
The Zero-Proxy Attendance Engine anchors student attendance on-chain without allowing unilateral edits or resubmissions. Its key properties are:

- Device-bound identity: students enroll once and bind one device.
- Rotating QR nonce: live sessions display a short-lived QR code that changes automatically.
- Identity verification: face matching or WebAuthn stub produces a short-lived verification token.
- On-chain lock: successful scans sign a transaction that locks attendance for a student+session pair.
- No-resubmission rule: duplicate attempts for the same student and session are rejected on-chain.

```mermaid
flowchart TD
Start(["Instructor Starts Session"]) --> GenerateQR["Generate Rotating QR Nonce"]
GenerateQR --> DisplayQR["Display QR on Projector"]
DisplayQR --> StudentVerify["Student Verifies Identity"]
StudentVerify --> ScanQR["Student Scans Current QR"]
ScanQR --> ValidateChecks["Backend Validates Token, Session, Device, Nonce"]
ValidateChecks --> OnChainLock{"On-Chain Lock Success?"}
OnChainLock --> |Yes| EmitEvent["Emit AttendanceLocked Event"]
OnChainLock --> |No| RejectScan["Return Validation Error"]
EmitEvent --> End(["Attendance Anchored"])
RejectScan --> End
```

**Diagram sources**
- [README.md:143-233](file://README.md#L143-L233)
- [AttendanceLedger.sol:6-21](file://contracts/contracts/AttendanceLedger.sol#L6-L21)
- [AttendanceLedger.sol:67-84](file://contracts/contracts/AttendanceLedger.sol#L67-L84)

### Multi-Sig Anti-Tamper Audit Trail
The Multi-Sig Anti-Tamper Audit Trail prevents unilateral changes to academic records. An instructor proposes a change, attaches evidence via an IPFS CID, and requires approvals from authorized roles. Once the required number of signatures is collected, the proposal auto-executes and emits an immutable audit event.

Key properties:

- Instructor proposes changes with field, old value, new value, and IPFS evidence CID.
- Approver roles include HOD and Exam Controller.
- Required signatures equal two: the proposer’s signature plus one approval.
- Execution emits a permanent `RecordUpdated` event used as the canonical audit anchor.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant Contract as "RecordAuditTrail"
participant Approver as "HOD or Exam Controller"
participant Observer as "Off-Chain System"
Instructor->>Contract : proposeChange(studentId, field, oldValue, newValue, ipfsCid)
Contract-->>Instructor : ProposalCreated + ProposalSigned
Approver->>Contract : approve(proposalId)
Contract-->>Approver : ProposalSigned
Contract->>Contract : Check Signature Threshold
Contract-->>Observer : RecordUpdated (immutable audit anchor)
```

**Diagram sources**
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)
- [RecordAuditTrail.sol:159-201](file://contracts/contracts/RecordAuditTrail.sol#L159-L201)
- [RecordAuditTrail.sol:207-241](file://contracts/contracts/RecordAuditTrail.sol#L207-L241)

### Faculty Workload Ledger
The Faculty Workload Ledger anchors one immutable workload entry per scheduled class. The backend determines whether a class was conducted, conducted with zero students, or unconducted, then writes the final status on-chain. Like attendance, workload entries cannot be overwritten or removed.

Key properties:

- One immutable entry per class.
- Statuses include conducted, conducted with zero students, and unconducted.
- Backend holds the trusted role to write workload logs.
- Duplicate writes are rejected on-chain.

```mermaid
flowchart TD
Schedule["Scheduled Class Exists"] --> ActivityCheck["Background Checks Session Activity"]
ActivityCheck --> DetermineStatus{"Determine Final Status"}
DetermineStatus --> |At least one scan| Conducted["CONDUCTED"]
DetermineStatus --> |Zero scans but professor declares| ConductedZero["CONDUCTED_ZERO_STUDENTS"]
DetermineStatus --> |No activity before deadline| Unconducted["UNCONDUCTED"]
Conducted --> WriteLog["Backend Writes Workload Log"]
ConductedZero --> WriteLog
Unconducted --> WriteLog
WriteLog --> OnChainReject{"Already Logged?"}
OnChainReject --> |No| EmitWorkload["Emit WorkloadLogged"]
OnChainReject --> |Yes| RevertDuplicate["Revert WorkloadAlreadyLogged"]
EmitWorkload --> End(["Workload Anchored"])
RevertDuplicate --> End
```

**Diagram sources**
- [WorkloadLedger.sol:6-25](file://contracts/contracts/WorkloadLedger.sol#L6-L25)
- [WorkloadLedger.sol:92-113](file://contracts/contracts/WorkloadLedger.sol#L92-L113)

**Section sources**
- [README.md:8-18](file://README.md#L8-L18)
- [AttendanceLedger.sol:6-21](file://contracts/contracts/AttendanceLedger.sol#L6-L21)
- [RecordAuditTrail.sol:6-23](file://contracts/contracts/RecordAuditTrail.sol#L6-L23)
- [WorkloadLedger.sol:6-25](file://contracts/contracts/WorkloadLedger.sol#L6-L25)

## Architecture Overview
EduLedger combines four major layers:

- Frontend: React application with role-based routing and dashboards.
- Mobile app: Student-facing attendance flow using device identity and QR scanning.
- Backend: Flask API handling business logic, database operations, WebSocket events, background scheduling, and blockchain interactions.
- Smart contracts: Immutable on-chain anchors for attendance, audit trails, and workload.

```mermaid
graph TB
FE["React Frontend<br/>Role Routes + Dashboards"]
MOBILE["Expo Mobile App<br/>Student Attendance"]
BACKEND["Flask Backend<br/>API + Services + Scheduler"]
DB["Database Models<br/>Students, Sessions, Workload"]
CHAIN["Hardhat Local Chain"]
ATT["AttendanceLedger"]
AUDIT["RecordAuditTrail"]
WL["WorkloadLedger"]
FE --> BACKEND
MOBILE --> BACKEND
BACKEND --> DB
BACKEND --> CHAIN
CHAIN --> ATT
CHAIN --> AUDIT
CHAIN --> WL
```

**Diagram sources**
- [README.md:20-28](file://README.md#L20-L28)
- [README.md:93-141](file://README.md#L93-L141)
- [README.md:246-265](file://README.md#L246-L265)
- [README.md:284-311](file://README.md#L284-L311)

### Technology Stack Summary
- Blockchain: Solidity smart contracts with OpenZeppelin AccessControl, deployed via Hardhat.
- Backend: Python Flask application with SQLAlchemy, CORS, Socket.IO, APScheduler, and environment-driven configuration.
- Frontend: React with Vite, React Router, role-based protected routes, and component libraries.
- Mobile: Expo-based TypeScript/JavaScript app supporting student attendance flows.
- Storage: Database for relational data; optional IPFS for evidence pinning.

**Section sources**
- [README.md:30-34](file://README.md#L30-L34)
- [README.md:36-67](file://README.md#L36-L67)
- [README.md:93-141](file://README.md#L93-L141)
- [README.md:246-265](file://README.md#L246-L265)
- [README.md:284-311](file://README.md#L284-L311)

## Detailed Component Analysis

### Backend Application Factory
The Flask application factory builds a configured app instance, registers blueprints, initializes the database, sets up WebSocket support, and starts background jobs such as QR nonce rotation.

Key responsibilities:

- Configuration loading based on environment profiles.
- Database initialization and idempotent timetable seeding.
- Blueprint registration for versioned API routes.
- Socket.IO setup for live attendance updates.
- Scheduler initialization for time-based automation.

```mermaid
classDiagram
class FlaskApp {
+create_app(config_name)
+register_blueprints()
+initialize_database()
+setup_sockets()
+init_scheduler()
}
class Config {
+FLASK_CONFIG
+DB_URL
+CORS_ORIGINS
+NONCE_ROTATION_SECONDS
+SCHEDULER_ENABLED
}
class Extensions {
+db
+socketio
}
FlaskApp --> Config : "loads"
FlaskApp --> Extensions : "initializes"
```

**Diagram sources**
- [__init__.py:1-11](file://backend/app/__init__.py#L1-L11)
- [__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

**Section sources**
- [__init__.py:1-11](file://backend/app/__init__.py#L1-L11)
- [__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

### Frontend Routing and Role Protection
The React application defines public routes, protected routes, and role-based access control. Users without tokens are redirected to login, while authenticated users are routed to role-specific dashboards.

Key responsibilities:

- Token validation and user loading.
- Protected route wrapper that displays loading or error states.
- Role route guard that redirects unauthorized users.
- Route mapping for student, instructor, HOD, admin, timetable, and attendance pages.

```mermaid
flowchart TD
Navigate["User Navigates to Route"] --> HasToken{"Has Auth Token?"}
HasToken --> |No| Login["Redirect to /login"]
HasToken --> |Yes| LoadUser["Load User Profile"]
LoadUser --> LoadSuccess{"User Loaded?"}
LoadSuccess --> |No| ErrorState["Show Error + Retry/Logout"]
LoadSuccess --> |Yes| RoleAllowed{"Role Allowed?"}
RoleAllowed --> |No| RedirectRole["Redirect to Role Dashboard"]
RoleAllowed --> |Yes| RenderPage["Render Protected Page"]
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [App.jsx:81-103](file://frontend/src/App.jsx#L81-L103)

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [App.jsx:81-103](file://frontend/src/App.jsx#L81-L103)

### Smart Contract Roles and Access Control
All MVP contracts use OpenZeppelin AccessControl to enforce who can perform sensitive actions.

Common patterns:

- Admin receives default admin role at deployment.
- Backend signer receives a dedicated backend role.
- Academic roles include instructor, HOD, and exam controller.
- Functions restrict access using role checks.

```mermaid
classDiagram
class AccessControl {
+grantRole(role, account)
+hasRole(role, account) bool
+DEFAULT_ADMIN_ROLE
}
class AttendanceLedger {
+BACKEND_ROLE
+lockAttendance(studentId, sessionId)
+isLocked(studentId, sessionId) bool
}
class RecordAuditTrail {
+INSTRUCTOR_ROLE
+HOD_ROLE
+EXAM_CONTROLLER_ROLE
+proposeChange(...)
+approve(proposalId)
+getProposal(id)
}
class WorkloadLedger {
+BACKEND_ROLE
+logWorkload(classId, professorId, status)
+getWorkloadLog(classId)
}
AttendanceLedger --> AccessControl : "extends"
RecordAuditTrail --> AccessControl : "extends"
WorkloadLedger --> AccessControl : "extends"
```

**Diagram sources**
- [AttendanceLedger.sol:4-28](file://contracts/contracts/AttendanceLedger.sol#L4-L28)
- [RecordAuditTrail.sol:4-36](file://contracts/contracts/RecordAuditTrail.sol#L4-L36)
- [WorkloadLedger.sol:4-32](file://contracts/contracts/WorkloadLedger.sol#L4-L32)

**Section sources**
- [AttendanceLedger.sol:4-28](file://contracts/contracts/AttendanceLedger.sol#L4-L28)
- [RecordAuditTrail.sol:4-36](file://contracts/contracts/RecordAuditTrail.sol#L4-L36)
- [WorkloadLedger.sol:4-32](file://contracts/contracts/WorkloadLedger.sol#L4-L32)

## Dependency Analysis
EduLedger’s dependencies follow a layered architecture where clients depend on the backend, and the backend depends on both the database and the blockchain.

```mermaid
graph LR
FE["Frontend"] --> BE["Backend"]
MOBILE["Mobile"] --> BE
BE --> DB["Database"]
BE --> RPC["Hardhat JSON-RPC"]
RPC --> ATT["AttendanceLedger"]
RPC --> AUDIT["RecordAuditTrail"]
RPC --> WL["WorkloadLedger"]
```

**Diagram sources**
- [README.md:93-141](file://README.md#L93-L141)
- [README.md:246-265](file://README.md#L246-L265)
- [README.md:284-311](file://README.md#L284-L311)

### Coupling and Cohesion
- Frontend and mobile apps are loosely coupled to the backend through REST APIs.
- Backend services encapsulate blockchain interaction, IPFS usage, and business rules.
- Contracts are cohesive around their MVP purpose: attendance anchoring, audit proposals, and workload logging.
- Role-based access control centralizes authorization logic inside contracts.

**Section sources**
- [README.md:93-141](file://README.md#L93-L141)
- [README.md:284-311](file://README.md#L284-L311)

## Performance Considerations
- QR nonce rotation reduces replay attacks by limiting the validity window of scanned codes.
- Background scheduling ensures consistent nonce updates without blocking request handling.
- On-chain immutability avoids expensive reconciliation between off-chain databases and centralized records.
- Optional IPFS storage keeps large evidence off-chain while preserving cryptographic references on-chain.
- Local development uses a fast in-process Hardhat network for rapid iteration.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common operational issues include:

- Local chain not running when deployment commands fail.
- Port conflicts between backend, frontend, and IPFS services.
- MetaMask connection problems due to incorrect network or chain ID.
- Missing environment variables for contract addresses or signer keys.
- Demo caveats such as placeholder biometric behavior and unauthenticated admin overrides.

Recommended steps:

- Start the Hardhat node before deploying contracts.
- Verify ports and update configuration if services conflict.
- Add the local chain to MetaMask with the correct endpoint and chain ID.
- Copy contract deployment outputs into the backend environment configuration.
- Treat demo defaults as development-only and replace them for production.

**Section sources**
- [README.md:313-322](file://README.md#L313-L322)
- [README.md:241-244](file://README.md#L241-L244)

## Conclusion
EduLedger replaces administrative trust with verifiable structure. Its MVP modules provide:

- A Zero-Proxy Attendance Engine that binds identity, devices, and time-limited QR nonces to on-chain attendance anchors.
- A Multi-Sig Anti-Tamper Audit Trail that requires multiple authorized approvals before academic record changes become immutable.
- A Faculty Workload Ledger that records one immutable outcome per scheduled class.

The system architecture combines a Flask backend, React frontend, mobile app, and Solidity smart contracts to deliver structural honesty through cryptography, automation, and multi-party approval. For beginners, this project demonstrates how blockchain can enforce policy rather than merely store data. For experienced developers, it shows a practical separation of concerns between client interfaces, backend orchestration, and immutable on-chain state.

[No sources needed since this section summarizes without analyzing specific files]