# Service Layer Design

<cite>
**Referenced Files in This Document**
- [app/__init__.py](file://backend/app/__init__.py)
- [app/config.py](file://backend/app/config.py)
- [app/extensions.py](file://backend/app/extensions.py)
- [app/api/__init__.py](file://backend/app/api/__init__.py)
- [app/services/__init__.py](file://backend/app/services/__init__.py)
- [app/services/auth.py](file://backend/app/services/auth.py)
- [app/services/blockchain.py](file://backend/app/services/blockchain.py)
- [app/services/face_embedding.py](file://backend/app/services/face_embedding.py)
- [app/services/ipfs.py](file://backend/app/services/ipfs.py)
- [app/services/attendance_code.py](file://backend/app/services/attendance_code.py)
- [app/services/live_attendance.py](file://backend/app/services/live_attendance.py)
- [app/api/attendance.py](file://backend/app/api/attendance.py)
- [app/api/auth.py](file://backend/app/api/auth.py)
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
This document explains the backend service layer design and business logic organization for EduLedger. It focuses on how API endpoints are separated from domain services, how dependencies are managed, and how external integrations such as face recognition providers, blockchain contracts, and IPFS storage are abstracted behind stable service interfaces. It also covers error handling strategies, logging patterns, transaction management, asynchronous operations, testing approaches, and practical guidance for extending the system with new services.

The goal is to make the architecture understandable for both developers and stakeholders while providing actionable details for implementing and testing services.

## Project Structure
The backend follows a layered Flask application:
- Application factory initializes configuration, database, CORS, SocketIO, blueprints, background scheduler, and WebSocket handlers.
- API blueprints under `app/api` define HTTP routes and orchestrate calls into domain services.
- Domain services under `app/services` encapsulate business logic, external integrations, and cross-cutting concerns like authentication, token minting, attendance code generation, live attendance tracking, IPFS pinning, and blockchain interaction.
- Configuration is centralized and environment-driven through `app/config.py`.
- Shared extensions (`db`, `socketio`) avoid circular imports by living in `app/extensions.py`.

```mermaid
graph TB
Factory["Flask App Factory<br/>create_app()"] --> Config["Configuration<br/>BaseConfig / profiles"]
Factory --> Extensions["Shared Extensions<br/>SQLAlchemy + SocketIO"]
Factory --> Blueprints["API Blueprints<br/>/api/v1/*"]
Blueprints --> Services["Domain Services<br/>auth, blockchain, ipfs,<br/>face_embedding, attendance_*"]
Services --> DB["Database (SQLAlchemy)"]
Services --> Blockchain["Blockchain Node<br/>Hardhat RPC"]
Services --> IPFS["IPFS Storage<br/>Local daemon or Web3.Storage"]
Services --> Redis["Redis<br/>Session rooms + counters"]
```

**Diagram sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/config.py:23-195](file://backend/app/config.py#L23-L195)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [app/services/__init__.py:1-18](file://backend/app/services/__init__.py#L1-L18)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/config.py:23-195](file://backend/app/config.py#L23-L195)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [app/services/__init__.py:1-18](file://backend/app/services/__init__.py#L1-L18)

## Core Components
The service layer provides reusable business capabilities that API endpoints compose:
- Authentication service: Argon2id password hashing and JWT route protection via `require_auth`.
- Face embedding service: Pluggable provider selection between real face recognition and a deterministic demo embedder; cosine similarity comparison.
- Attendance code service: Deterministic 6-digit code derived from session nonce; brute-force guard using Redis with in-memory fallback.
- Live attendance service: Mirrors on-chain locks locally, computes conductor identity, and builds payloads for live panels.
- Blockchain service: Reads contract artifacts, connects to Hardhat RPC, checks lock state, and submits signed transactions.
- IPFS service: Pins evidence files to local Kubo daemon or falls back to Web3.Storage; raises typed errors.

These services are imported by API modules rather than being tightly coupled to them, enabling clear separation of concerns.

**Section sources**
- [app/services/auth.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [app/services/face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [app/services/live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [app/services/ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)

## Architecture Overview
The system separates request handling from business logic:
- API endpoints validate inputs, enforce roles, and delegate to services.
- Services encapsulate domain rules and external interactions.
- External systems (blockchain, IPFS, Redis) are accessed through service functions that raise typed exceptions for consistent error handling.
- The app factory wires configuration, database, WebSocket transport, and background scheduling.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Attendance API"
participant AuthSvc as "Auth Service"
participant FaceSvc as "Face Embedding Service"
participant TokenSvc as "Verification Token Service"
participant CodeSvc as "Attendance Code Service"
participant BlockSvc as "Blockchain Service"
participant LiveSvc as "Live Attendance Service"
participant WS as "SocketIO"
Client->>API : POST /attendance/verify-identity
API->>AuthSvc : require_auth(STUDENT)
API->>FaceSvc : embed_face_image(base64)
API->>TokenSvc : mint(student_id, method)
API-->>Client : verification_token
Client->>API : POST /attendance/scan
API->>TokenSvc : verify(token)
API->>CodeSvc : sessions_showing(code) or nonce check
API->>BlockSvc : is_locked(student_id, session_id)
API->>BlockSvc : lock_attendance(student_id, session_id)
API->>LiveSvc : record_check_in(...)
LiveSvc->>WS : emit_checked_in(session_id, payload)
API-->>Client : locked + tx_hash
```

**Diagram sources**
- [app/api/attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [app/services/auth.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [app/services/face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)
- [app/services/attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [app/services/blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [app/services/live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)

## Detailed Component Analysis

### Authentication Service
Responsibilities:
- Hash passwords securely using Argon2id.
- Verify passwords against stored hashes.
- Provide a decorator to protect routes with JWT validation and optional role checks.

Design highlights:
- Uses Flask’s `current_app.config` for JWT secret.
- Returns structured API errors for missing tokens, expired tokens, invalid tokens, and insufficient roles.
- Attaches user context to Flask’s `g` object for downstream use.

```mermaid
flowchart TD
Start(["require_auth() wrapper"]) --> CheckHeader["Check Authorization header"]
CheckHeader --> HasBearer{"Has Bearer token?"}
HasBearer --> |No| ErrorMissing["Return 401 missing_token"]
HasBearer --> |Yes| DecodeJWT["Decode JWT with HS256"]
DecodeJWT --> Valid{"Valid and not expired?"}
Valid --> |No| ErrorInvalid["Return 401 invalid_token/token_expired"]
Valid --> Roles{"Role allowed?"}
Roles --> |No| ErrorRole["Return 403 insufficient_role"]
Roles --> |Yes| AttachContext["Attach g.user_id, g.role, g.auth_claims"]
AttachContext --> CallHandler["Call protected handler"]
```

**Diagram sources**
- [app/services/auth.py:37-126](file://backend/app/services/auth.py#L37-L126)

**Section sources**
- [app/services/auth.py:1-126](file://backend/app/services/auth.py#L1-L126)

### Face Embedding Service (Pluggable Provider Architecture)
Responsibilities:
- Resolve active provider based on configuration and availability.
- Compute embeddings from base64 images.
- Compare stored and candidate embeddings using cosine similarity.
- Enforce provider consistency to prevent mismatched enrollments.

Provider chain:
- Real provider: `face_recognition` when installed.
- Demo provider: deterministic Pillow-based vectorizer otherwise.

Error handling:
- `FaceImageError` for invalid or undecodable images.
- `NoFaceDetected` when no face is found.
- `EmbeddingMismatchError` when stored and candidate embeddings come from different providers.

```mermaid
classDiagram
class FaceEmbeddingService {
+active_provider() str
+embed_face_image(image_b64) dict
+cosine_similarity(a, b) float
+compare_embeddings(stored, candidate) float
}
class Providers {
<<interface>>
+compute_vector(image) list[float]
}
class FaceRecognitionProvider {
+compute_vector(image) list[float]
}
class DemoPILProvider {
+compute_vector(image) list[float]
}
FaceEmbeddingService --> Providers : "selects"
Providers <|.. FaceRecognitionProvider
Providers <|.. DemoPILProvider
```

**Diagram sources**
- [app/services/face_embedding.py:50-61](file://backend/app/services/face_embedding.py#L50-L61)
- [app/services/face_embedding.py:88-111](file://backend/app/services/face_embedding.py#L88-L111)
- [app/services/face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)

**Section sources**
- [app/services/face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)

### Attendance Code Service
Responsibilities:
- Derive deterministic 6-digit codes from session nonces.
- Validate submitted codes against current session codes.
- Protect against brute-force attempts using per-session and per-student counters.
- Support code-only scans where the session is inferred from the code.

Key behaviors:
- Uses HMAC-SHA256 with the app secret key.
- Stores attempt counters in Redis with TTL; falls back to process memory if Redis is unreachable.
- Provides constant-time comparisons to mitigate timing attacks.

```mermaid
flowchart TD
Start(["code_matches(session, submitted)"]) --> Normalize["Normalize submitted value"]
Normalize --> Valid{"Valid 6-digit code?"}
Valid --> |No| ReturnFalse["Return False"]
Valid --> |Yes| Current["Compute current_code(session)"]
Current --> Compare["hmac.compare_digest(submitted, current)"]
Compare --> Result["Return True/False"]
```

**Diagram sources**
- [app/services/attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)

**Section sources**
- [app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)

### Live Attendance Service
Responsibilities:
- Determine the conductor for an attendance session (professor or substitute).
- Mirror on-chain attendance locks locally in an idempotent manner.
- Build payloads for live panel consumption.
- Provide attendee lists and counts.

Transaction handling:
- Uses SQLAlchemy session commit with integrity error rollback to handle concurrent check-ins.

**Section sources**
- [app/services/live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)

### Blockchain Service
Responsibilities:
- Load contract ABI and address from deployment artifacts or configuration.
- Connect to Hardhat RPC and validate connectivity.
- Read on-chain state (`isLocked`).
- Submit signed transactions (`lockAttendance`) with gas estimation and receipt handling.

Error model:
- `BlockchainError` with machine-readable codes such as `blockchain_unavailable`, `blockchain_not_configured`, `attendance_already_locked`, and `blockchain_error`.

```mermaid
flowchart TD
Start(["lock_attendance(student_id, session_id)"]) --> LoadContract["_load_ledger()"]
LoadContract --> Signer["Create signer from private key"]
Signer --> EstimateGas["Estimate gas for lockAttendance"]
EstimateGas --> BuildTx["Build transaction with nonce, chainId, gasPrice"]
BuildTx --> SendTx["Send signed transaction"]
SendTx --> Receipt["Wait for receipt"]
Receipt --> Status{"receipt.status == 1?"}
Status --> |No| RaiseError["Raise BlockchainError(blockchain_error)"]
Status --> |Yes| FetchBlock["Fetch block timestamp"]
FetchBlock --> ReturnResult["Return tx_hash, block_number, locked_at, signer"]
```

**Diagram sources**
- [app/services/blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [app/services/blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

**Section sources**
- [app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)

### IPFS Service
Responsibilities:
- Pin evidence files to IPFS using local Kubo daemon first.
- Fall back to Web3.Storage when the local daemon is unreachable.
- Raise typed errors for network failures, unauthorized access, and malformed responses.

Fallback strategy:
- Local daemon connection failure triggers fallback.
- Daemon reachable but returning errors is surfaced directly.

**Section sources**
- [app/services/ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)

### API Endpoints and Business Logic Separation

#### Attendance Endpoints
- Identity verification endpoint orchestrates face embedding, threshold comparison, and short-lived token minting.
- Scan endpoint validates verification tokens, resolves session and nonce/code, enforces device binding, performs on-chain lock, mirrors locally, and emits live events.

Validation order:
- Verification token validity and subject match.
- Session existence, activity, and nonce/code correctness.
- Device binding match.
- On-chain lock pre-check and submission.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "POST /attendance/scan"
participant TokenSvc as "Verification Token Service"
participant CodeSvc as "Attendance Code Service"
participant BlockSvc as "Blockchain Service"
participant LiveSvc as "Live Attendance Service"
Client->>API : Body with verification_token, device_id, session_id, nonce/code
API->>TokenSvc : verify(token)
API->>CodeSvc : sessions_showing(code) or nonce check
API->>BlockSvc : is_locked(student_id, session_id)
API->>BlockSvc : lock_attendance(student_id, session_id)
API->>LiveSvc : record_check_in(...)
API-->>Client : locked + tx_hash + checked_in_at
```

**Diagram sources**
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [app/services/attendance_code.py:136-155](file://backend/app/services/attendance_code.py#L136-L155)
- [app/services/blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [app/services/live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)

**Section sources**
- [app/api/attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)

#### Authentication Endpoints
- Registration endpoints create users and profiles, pin profile metadata to IPFS, and return CIDs.
- Login endpoint verifies credentials and issues JWTs.
- Profile retrieval endpoint returns user data and associated profile information.

Asynchronous considerations:
- IPFS pinning failures do not fail registration; they leave CID null for later backfill.

**Section sources**
- [app/api/auth.py:1-595](file://backend/app/api/auth.py#L1-L595)

## Dependency Analysis
The service layer exhibits clear dependency direction:
- API modules depend on services.
- Services depend on configuration, models, and external clients (web3, requests, redis).
- No circular imports exist because shared extensions and app factory manage initialization order.

```mermaid
graph LR
API_Attendance["API: attendance.py"] --> S_Auth["Services: auth.py"]
API_Attendance --> S_Face["Services: face_embedding.py"]
API_Attendance --> S_Code["Services: attendance_code.py"]
API_Attendance --> S_Block["Services: blockchain.py"]
API_Attendance --> S_Live["Services: live_attendance.py"]
API_Auth["API: auth.py"] --> S_ProfileMeta["Services: profile_metadata (via api/auth)"]
S_Block --> Ext_Config["Config: config.py"]
S_Face --> Ext_Config
S_Code --> Ext_Config
S_Live --> Ext_DB["Extensions: db"]
```

**Diagram sources**
- [app/api/attendance.py:1-30](file://backend/app/api/attendance.py#L1-L30)
- [app/api/auth.py:1-38](file://backend/app/api/auth.py#L1-L38)
- [app/services/blockchain.py:1-18](file://backend/app/services/blockchain.py#L1-L18)
- [app/services/face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [app/services/attendance_code.py:1-32](file://backend/app/services/attendance_code.py#L1-L32)
- [app/services/live_attendance.py:1-33](file://backend/app/services/live_attendance.py#L1-L33)
- [app/config.py:23-195](file://backend/app/config.py#L23-L195)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)

**Section sources**
- [app/api/attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [app/api/auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [app/services/face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [app/services/attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [app/services/live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [app/config.py:23-195](file://backend/app/config.py#L23-L195)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)

## Performance Considerations
- Blockchain RPC timeouts: web3 HTTPProvider uses a short connect timeout; transaction receipts wait up to 30 seconds.
- Gas estimation overhead: lockAttendance estimates gas and adds a safety margin before sending.
- Redis fallback: wrong-code attempt counters degrade gracefully to in-memory storage when Redis is down, avoiding blocking the request path.
- Image processing: demo embedder uses small grayscale images to keep CPU usage low; real face recognition requires additional libraries and may be slower.
- IPFS upload timeouts: local daemon and Web3.Storage uploads have explicit connect/read timeouts to prevent long hangs.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their indicators:
- Blockchain unavailable: raised when RPC node cannot be reached or contract artifact/address is missing.
- Attendance already locked: returned when attempting to lock attendance twice for the same student/session.
- IPFS upload failed: raised when both local daemon and Web3.Storage fail; includes messages from both attempts.
- Face image errors: invalid base64, undecodable image, or no face detected.
- Provider mismatch: enrollment and verification used different embedding providers.
- Wrong code brute force: rate limiting triggered after exceeding configured attempts.

Operational tips:
- Ensure Hardhat node is running and contract addresses are configured.
- Verify IPFS daemon is running or configure WEB3_STORAGE_TOKEN for fallback.
- Confirm Redis is available for distributed counters; otherwise expect process-local limits.
- Use structured error codes from services to map to user-friendly messages at the API layer.

**Section sources**
- [app/services/blockchain.py:21-28](file://backend/app/services/blockchain.py#L21-L28)
- [app/services/blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [app/services/blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [app/services/ipfs.py:28-34](file://backend/app/services/ipfs.py#L28-L34)
- [app/services/ipfs.py:122-147](file://backend/app/services/ipfs.py#L122-L147)
- [app/services/face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)
- [app/services/face_embedding.py:140-153](file://backend/app/services/face_embedding.py#L140-L153)
- [app/services/attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

## Conclusion
EduLedger’s service layer cleanly separates API concerns from business logic, providing pluggable providers for face recognition, robust blockchain interaction, resilient IPFS storage, and secure attendance code handling. Errors are typed and machine-readable, enabling consistent API responses. Transaction management and asynchronous operations are handled explicitly, with graceful degradation for external dependencies. This structure supports extensibility, testability, and maintainability across evolving requirements.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Implementing a New Service
Steps:
- Create a module under `app/services` describing its responsibilities and public functions.
- Use `current_app.config` for configuration values.
- Define typed exceptions for domain-specific errors.
- Avoid direct Flask request/response objects inside services; accept parameters and return results.
- Import the service in relevant API modules and call it from endpoints.

Example pattern:
- Add a function that reads configuration, interacts with external systems, and raises typed errors.
- Wrap external calls in try/except blocks to normalize errors.
- Log warnings or exceptions where appropriate.

**Section sources**
- [app/services/blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [app/services/ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [app/services/face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)

### Integrating Third-Party APIs
Guidelines:
- Use explicit timeouts for HTTP requests.
- Handle connection errors and parse response bodies safely.
- Map third-party status codes and error messages to internal typed exceptions.
- Prefer fallback strategies when possible (e.g., IPFS local daemon to Web3.Storage).

**Section sources**
- [app/services/ipfs.py:37-119](file://backend/app/services/ipfs.py#L37-L119)

### Handling Asynchronous Operations
Patterns:
- Emit WebSocket events after successful operations without blocking responses.
- Catch and log emission failures so core responses remain reliable.
- Use background schedulers for periodic tasks (e.g., QR nonce rotation).

**Section sources**
- [app/api/attendance.py:352-377](file://backend/app/api/attendance.py#L352-L377)
- [app/__init__.py:68-84](file://backend/app/__init__.py#L68-L84)

### Testing Strategies for Services and Mocking External Dependencies
Recommendations:
- Test service functions in isolation with unit tests, mocking external clients (web3, requests, redis).
- For blockchain services, mock `_load_ledger` or replace RPC connections with test fixtures.
- For IPFS services, mock HTTP responses for local daemon and Web3.Storage.
- For attendance code service, patch Redis client or set REDIS_URL to None to exercise in-memory fallback.
- For authentication service, test JWT decoding and role checks with controlled secrets.

Practical references:
- Use pytest fixtures to provide fake configurations and dependencies.
- Assert typed exception codes and messages for error paths.
- Validate idempotency and concurrency behavior (e.g., duplicate check-ins).

**Section sources**
- [app/services/blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [app/services/ipfs.py:122-147](file://backend/app/services/ipfs.py#L122-L147)
- [app/services/attendance_code.py:63-101](file://backend/app/services/attendance_code.py#L63-L101)
- [app/services/auth.py:37-126](file://backend/app/services/auth.py#L37-L126)