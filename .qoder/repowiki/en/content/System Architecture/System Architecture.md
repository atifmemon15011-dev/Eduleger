# System Architecture

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [backend/app/__init__.py](file://backend/app/__init__.py)
- [backend/run.py](file://backend/run.py)
- [backend/app/config.py](file://backend/app/config.py)
- [backend/app/extensions.py](file://backend/app/extensions.py)
- [backend/app/api/__init__.py](file://backend/app/api/__init__.py)
- [backend/app/api/attendance.py](file://backend/app/api/attendance.py)
- [backend/app/scheduler.py](file://backend/app/scheduler.py)
- [backend/app/sockets.py](file://backend/app/sockets.py)
- [backend/app/services/blockchain.py](file://backend/app/services/blockchain.py)
- [backend/app/services/governance.py](file://backend/app/services/governance.py)
- [backend/app/services/attendance_code.py](file://backend/app/services/attendance_code.py)
- [backend/app/services/device_credential.py](file://backend/app/services/device_credential.py)
- [frontend/src/App.jsx](file://frontend/src/App.jsx)
- [mobile/src/app/_layout.tsx](file://mobile/src/app/_layout.tsx)
- [contracts/hardhat.config.js](file://contracts/hardhat.config.js)
- [contracts/contracts/AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [contracts/contracts/RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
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
EduLedger is a blockchain-backed university trust and verification platform. It combines a Flask backend, React web frontend, Expo mobile app, and Solidity smart contracts to enforce honesty through cryptographic verification, time-based automation, and multi-party on-chain approval. The MVP includes:
- Zero-proxy attendance with device-bound identity and rotating QR nonces.
- Multi-signature anti-tamper audit trail with IPFS evidence anchoring.
- Faculty workload ledger with session verification and on-chain workload logging.

The system boundary centers on the Flask API, which authenticates clients, validates short-lived tokens, rotates QR nonces, anchors immutable records on-chain, and exposes live updates over WebSockets. Frontend and mobile clients consume REST APIs and WebSocket events; smart contracts provide immutable anchors and governance primitives.

**Section sources**
- [README.md:1-18](file://README.md#L1-L18)

## Project Structure
The repository is organized by subsystem:
- `contracts/`: Hardhat-based Solidity contracts for attendance anchoring, audit trail, roles, and governance.
- `backend/`: Flask application factory, versioned REST API blueprints, services, models, background scheduler, and WebSocket handlers.
- `frontend/`: React + Vite UI with role-based routes and API integration.
- `mobile/`: Expo-based student app with authentication, attendance, and timetable screens.
- `scripts/`: Deployment and seeding scripts for local chain setup.

```mermaid
graph TB
subgraph "Clients"
FE["React Frontend<br/>Vite dev server"]
MOBILE["Expo Mobile App"]
end
subgraph "Backend"
APP["Flask App Factory<br/>create_app()"]
API["Versioned REST API<br/>/api/v1/*"]
WS["WebSocket Handlers<br/>Live Attendance"]
SCHED["Background Scheduler<br/>Nonce Rotation & Auto-flag"]
SVC["Services Layer<br/>blockchain, governance,<br/>attendance_code, device_credential"]
end
subgraph "External Systems"
CHAIN["Hardhat Local Chain<br/>JSON-RPC :8545"]
DB["SQLAlchemy Database"]
REDIS["Redis (optional)<br/>Message Queue & Counters"]
IPFS["IPFS (optional)<br/>API :5001 / Gateway :8080"]
end
FE --> API
MOBILE --> API
API --> SVC
API --> DB
API --> WS
WS --> REDIS
SVC --> CHAIN
SVC --> IPFS
APP --> SCHED
APP --> DB
APP --> WS
```

**Diagram sources**
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [backend/app/sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [backend/app/services/blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)
- [backend/app/config.py:148-153](file://backend/app/config.py#L148-L153)
- [contracts/hardhat.config.js:18-28](file://contracts/hardhat.config.js#L18-L28)

**Section sources**
- [README.md:20-28](file://README.md#L20-L28)
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [contracts/hardhat.config.js:1-29](file://contracts/hardhat.config.js#L1-L29)

## Core Components
- Application factory and configuration:
  - `create_app()` initializes Flask, CORS, SQLAlchemy, SocketIO, registers the `/api/v1` blueprint, starts background jobs, and wires up sockets.
  - Configuration is environment-driven via `config.py`, covering database, Redis, JWT, blockchain RPC, contract addresses, IPFS, and feature toggles.
- Versioned REST API:
  - Blueprints under `app/api/` expose endpoints such as attendance verification and scanning, sessions, governance, grades, and health checks.
- Services layer:
  - `blockchain.py` interacts with `AttendanceLedger`.
  - `governance.py` interacts with `GovernanceRegistry`.
  - `attendance_code.py` derives rolling numeric codes from nonces and protects against brute force using Redis or process memory.
  - `device_credential.py` implements device-bound biometric challenge-response flows.
- Background scheduler:
  - Rotates expired QR nonces, auto-flags unconducted classes, and generates timetable occurrences.
- Live attendance WebSocket:
  - Authenticates connections via JWT, enforces role-based room access, and emits check-in events to session rooms.

**Section sources**
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/app/config.py:23-173](file://backend/app/config.py#L23-L173)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [backend/app/services/governance.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [backend/app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [backend/app/services/device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [backend/app/scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [backend/app/sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

## Architecture Overview
EduLedger’s runtime architecture connects client applications to a stateful backend that orchestrates business logic, persistence, real-time communication, and blockchain anchoring.

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant FE as "Frontend/Mobile"
participant API as "Flask API"
participant SVC as "Services Layer"
participant CHAIN as "Smart Contracts"
participant WS as "WebSocket Server"
Student->>FE : Start class session / scan QR
FE->>API : POST /session/start
API-->>FE : Session id, current nonce, qr_poll_url
Student->>FE : Verify identity (face/WebAuthn)
FE->>API : POST /attendance/verify-identity
API->>SVC : Validate face or WebAuthn stub
API-->>FE : Short-lived verification token
Student->>FE : Submit check-in (token + device + nonce/code)
FE->>API : POST /attendance/scan
API->>SVC : Validate token, session, nonce/code, device binding
SVC->>CHAIN : lockAttendance(studentId, sessionId)
CHAIN-->>SVC : Transaction receipt
SVC-->>API : tx hash, block number, locked_at
API->>WS : Emit student_checked_in to session room
WS-->>FE : Live roster update
API-->>FE : Check-in response
```

**Diagram sources**
- [backend/app/api/attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [backend/app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [backend/app/services/blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [backend/app/sockets.py:146-167](file://backend/app/sockets.py#L146-L167)
- [contracts/contracts/AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

## Detailed Component Analysis

### Flask Application Factory and Service Layer
The application factory centralizes initialization:
- Loads configuration profiles (`development`, `testing`, `production`) from environment variables.
- Initializes SQLAlchemy and creates tables when needed.
- Registers the versioned REST API blueprint at `/api/v1`.
- Initializes SocketIO with optional Redis message queue for cross-process event distribution.
- Starts APScheduler for nonce rotation and workload automation.

```mermaid
flowchart TD
Start(["python run.py"]) --> Factory["create_app()"]
Factory --> Config["Load config profile<br/>from env vars"]
Config --> DBInit["Initialize SQLAlchemy<br/>create_all() if needed"]
Config --> Blueprint["Register /api/v1 blueprints"]
Config --> WSInit["Initialize SocketIO<br/>with Redis queue (optional)"]
Config --> Scheduler["Start APScheduler jobs"]
WSInit --> Sockets["Import socket handlers"]
Scheduler --> Jobs["rotate_expired_nonces<br/>flag_unconducted_classes<br/>generate_occurrences"]
```

**Diagram sources**
- [backend/run.py:1-31](file://backend/run.py#L1-L31)
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/run.py:1-31](file://backend/run.py#L1-L31)
- [backend/app/config.py:176-195](file://backend/app/config.py#L176-L195)

### Attendance Flow and Rotating Nonce Security
The attendance flow enforces strict validation order:
1. Verification token validity and purpose.
2. Session existence, activity, and nonce/code match.
3. Device binding match.
4. On-chain lock pre-check and transaction submission.

```mermaid
flowchart TD
A["Receive /attendance/scan"] --> B["Validate verification_token"]
B --> C{"Token valid?"}
C --> |No| ErrA["Return verification_token error"]
C --> |Yes| D["Resolve session_id<br/>or derive from numeric_code"]
D --> E{"Session exists, active,<br/>not ended?"}
E --> |No| ErrB["Return session_nonce/session error"]
E --> |Yes| F{"nonce or numeric_code matches<br/>and not expired?"}
F --> |No| ErrC["Return nonce_mismatch/code_mismatch/expired"]
F --> |Yes| G["Check device_id bound to student"]
G --> H{"Device matches?"}
H --> |No| ErrD["Return device_not_bound/mismatch"]
H --> |Yes| I["Call blockchain.is_locked()"]
I --> J{"Already locked?"}
J --> |Yes| ErrE["Return attendance_already_locked"]
J --> |No| K["Send lockAttendance(tx)"]
K --> L["Mirror locally and emit WebSocket event"]
L --> M["Return tx hash, block_number, locked_at"]
```

**Diagram sources**
- [backend/app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [backend/app/services/attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [backend/app/services/blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)

**Section sources**
- [backend/app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [backend/app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

### Device Binding and Identity Verification
Two identity paths are supported:
- Face embedding comparison against stored embeddings with configurable threshold.
- WebAuthn stub where the OS prompt acts as the gate; alternatively, device-bound HMAC challenge-response can be used.

```mermaid
classDiagram
class DeviceCredential {
+generate_secret() string
+issue_challenge(student_id) tuple
+consume_challenge(student_id, challenge) string
+expected_response(secret, challenge, device_id) string
+response_matches(secret, challenge, device_id, submitted) bool
}
class AttendanceCode {
+derive_code(nonce, secret_key) string
+current_code(session) string
+code_matches(session, submitted) bool
+sessions_showing(submitted) list
+too_many_attempts(student_id, session_id) bool
+record_wrong_attempt(student_id, session_id) int
}
DeviceCredential --> AttendanceCode : "used alongside for security"
```

**Diagram sources**
- [backend/app/services/device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [backend/app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

**Section sources**
- [backend/app/api/attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [backend/app/services/device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)

### Blockchain Anchoring and Governance
- Attendance anchoring:
  - Backend signs `lockAttendance(studentId, sessionId)` using `BACKEND_SIGNER_PRIVATE_KEY`, which must hold `BACKEND_ROLE`.
  - Contract enforces one PRESENT record per student+session pair; resubmission reverts with `AttendanceAlreadyLocked`.
- Governance registry:
  - Backend deploys root admin via `lockRoot(address)` once; subsequent attempts revert with `RootAlreadyLocked`.
  - Root address is permanent for the chain lifetime.

```mermaid
sequenceDiagram
participant API as "Flask API"
participant BC as "Blockchain Service"
participant AL as "AttendanceLedger"
participant GR as "GovernanceRegistry"
API->>BC : is_locked(studentId, sessionId)
BC->>AL : isLocked(studentId, sessionId)
AL-->>BC : bool
API->>BC : lock_attendance(studentId, sessionId)
BC->>AL : lockAttendance(studentId, sessionId)
AL-->>BC : Event AttendanceLocked
BC-->>API : tx_hash, block_number, locked_at
API->>GR : lock_root(root_address)
GR-->>API : tx_hash, block_number, locked_at, root_admin
```

**Diagram sources**
- [backend/app/services/blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [backend/app/services/governance.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [contracts/contracts/AttendanceLedger.sol:76-84](file://contracts/contracts/AttendanceLedger.sol#L76-L84)

**Section sources**
- [backend/app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [backend/app/services/governance.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [contracts/contracts/AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)

### Multi-Signature Audit Trail
The audit trail requires two signatures:
- Instructor proposes change with IPFS CID.
- HOD or Exam Controller approves; upon reaching threshold, proposal executes and emits an immutable `RecordUpdated` event.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant API as "Flask API"
participant RAT as "RecordAuditTrail"
Instructor->>API : proposeChange(studentId, field, oldValue, newValue, ipfsCid)
API->>RAT : proposeChange(...)
RAT-->>API : ProposalCreated, ProposalSigned(count=1)
Instructor->>API : approve(proposalId)
API->>RAT : approve(proposalId)
RAT-->>API : ProposalSigned(count=2), RecordUpdated(timestamp, ipfsCid)
```

**Diagram sources**
- [contracts/contracts/RecordAuditTrail.sol:172-241](file://contracts/contracts/RecordAuditTrail.sol#L172-L241)

**Section sources**
- [contracts/contracts/RecordAuditTrail.sol:1-278](file://contracts/contracts/RecordAuditTrail.sol#L1-L278)

### Frontend and Mobile Authentication Routing
- React frontend:
  - Protected routes validate JWT and user profile before rendering role-specific pages.
  - Role-based guards redirect users according to their assigned role.
- Mobile app:
  - Restores session on startup and restricts student-only screens behind a guard.

```mermaid
flowchart TD
FE_Start["App start"] --> FE_Check["Load token and user"]
FE_Check --> FE_Guard{"User authenticated?"}
FE_Guard --> |No| FE_Login["Navigate to /login"]
FE_Guard --> |Yes| FE_Role{"Role allowed for route?"}
FE_Role --> |No| FE_Redirect["Redirect to role path"]
FE_Role --> |Yes| FE_Render["Render page"]
MOBILE_Start["Mobile start"] --> MOBILE_Restore["restoreSession()"]
MOBILE_Restore --> MOBILE_Guard{"Is student?"}
MOBILE_Guard --> |Yes| MOBILE_Student["Show student screens"]
MOBILE_Guard --> |No| MOBILE_Other["Show login/register"]
```

**Diagram sources**
- [frontend/src/App.jsx:18-101](file://frontend/src/App.jsx#L18-L101)
- [mobile/src/app/_layout.tsx:11-46](file://mobile/src/app/_layout.tsx#L11-L46)

**Section sources**
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)

## Dependency Analysis
Key dependencies and interactions:
- Flask app depends on configuration, extensions (DB, SocketIO), blueprints, sockets, and scheduler.
- REST endpoints depend on services for identity verification, code derivation, device credentials, and blockchain interaction.
- Smart contracts define roles and immutability guarantees enforced by the backend.

```mermaid
graph LR
APP["Flask App"] --> CFG["Config"]
APP --> EXT["Extensions (db, socketio)"]
APP --> API["API Blueprints"]
API --> SVC["Services"]
SVC --> CHAIN["Web3 / Contracts"]
SVC --> REDIS["Redis"]
SVC --> DB["SQLAlchemy"]
```

**Diagram sources**
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [backend/app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

**Section sources**
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)

## Performance Considerations
- Background scheduling:
  - Nonce rotation runs every `ATTENDANCE_ROTATION_SECONDS`; lazy rotation fallback ensures QR endpoint resilience.
  - Auto-flag job runs every `SCHEDULER_INTERVAL_SECONDS` to mark unconducted classes and resolve outcomes.
- Redis usage:
  - Optional message queue for SocketIO and shared counters for wrong-code attempts; graceful degradation to process memory when Redis is down.
- Blockchain calls:
  - Read-only checks (`isLocked`) before sending transactions reduce unnecessary writes.
  - Gas estimation with buffer and explicit chain ID ensure reliable transaction construction.
- Timeouts:
  - Web3 HTTP provider uses request timeouts to avoid hanging on unreachable nodes.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and mitigations:
- Blockchain connectivity:
  - If RPC is unreachable, service raises `blockchain_unavailable`; ensure local chain is running and configured.
- Contract configuration:
  - Missing ABI or address results in `blockchain_not_configured`; deploy contracts and set addresses in `.env`.
- Duplicate attendance:
  - Resubmitting for the same student+session triggers `attendance_already_locked`; rely on on-chain immutability.
- Redis failures:
  - Wrong-code counters and challenges fall back to process memory; warnings are logged once per process.
- WebSocket events:
  - Emit failures are swallowed and logged; they do not affect the core check-in flow.

**Section sources**
- [backend/app/services/blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [backend/app/services/blockchain.py:112-139](file://backend/app/services/blockchain.py#L112-L139)
- [backend/app/services/attendance_code.py:63-100](file://backend/app/services/attendance_code.py#L63-L100)
- [backend/app/services/device_credential.py:73-110](file://backend/app/services/device_credential.py#L73-L110)
- [backend/app/sockets.py:156-167](file://backend/app/sockets.py#L156-L167)

## Conclusion
EduLedger’s architecture separates concerns across clients, a modular Flask backend, and immutable smart contracts. The application factory pattern standardizes initialization, while the services layer encapsulates blockchain and governance interactions. Security is enforced through device binding, rotating QR nonces, short-lived verification tokens, and multi-signature proposals anchored on-chain. Real-time updates are delivered via WebSockets, and background jobs automate attendance lifecycle management. The design supports scalability through optional Redis distribution, resilient fallbacks, and clear boundaries between off-chain orchestration and on-chain truth.

[No sources needed since this section summarizes without analyzing specific files]