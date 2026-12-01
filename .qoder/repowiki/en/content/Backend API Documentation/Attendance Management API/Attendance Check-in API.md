# Attendance Check-in API

<cite>
**Referenced Files in This Document**
- [attendance.py](file://backend/app/api/attendance.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [session.py](file://backend/app/models/session.py)
- [student.py](file://backend/app/models/student.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [sockets.py](file://backend/app/sockets.py)
- [scheduler.py](file://backend/app/scheduler.py)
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
This document provides comprehensive API documentation for the attendance check-in endpoint `POST /api/v1/attendance/scan`. It explains the complete validation pipeline, including verification token validation, session and nonce verification, device binding checks, and on-chain locking through the AttendanceLedger contract. It also documents both QR code scanning (nonce-based) and numeric code entry workflows, automatic session resolution when `session_id` is omitted, the rotating QR nonce system, code rotation timing, replay attack prevention mechanisms, multi-step validation order, error responses per stage, rate limiting for wrong code attempts, and real-time WebSocket event broadcasting to instructor dashboards.

## Project Structure
The attendance check-in feature spans several backend modules:

- API layer: defines the `/api/v1/attendance/scan` endpoint and its validation flow.
- Services: implement verification tokens, rolling codes, blockchain interaction, live attendance mirroring, and WebSocket broadcasting.
- Models: define attendance sessions, check-ins, and student bindings.
- Scheduler: rotates nonces periodically to prevent QR replay.

```mermaid
graph TB
Client["Client App<br/>Student Mobile/Web"] --> API["Flask API<br/>/api/v1/attendance/scan"]
API --> TokenSvc["Verification Token Service"]
API --> CodeSvc["Rolling Code Service"]
API --> DB["Database<br/>Sessions, Students, Check-ins"]
API --> Chain["Blockchain Client<br/>AttendanceLedger"]
API --> LiveSvc["Live Attendance Service"]
LiveSvc --> WS["WebSocket Server<br/>Session Rooms"]
WS --> Instructor["Instructor Dashboard"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-166](file://backend/app/sockets.py#L146-L166)

**Section sources**
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

## Core Components
- Verification token service: mints short-lived JWTs after identity verification and validates them during scan.
- Rolling code service: derives a 6-digit code from the current session nonce using HMAC-SHA256; supports code-only scans with per-student and per-session rate limits.
- Blockchain client: reads on-chain lock state and submits signed transactions to anchor attendance.
- Session model: maintains active sessions, rotating nonces, expiration windows, and ended-state semantics.
- Student model: binds one device per student and stores optional biometric embeddings.
- Live attendance service: mirrors successful on-chain locks locally and builds payloads for WebSocket events.
- WebSocket server: authorizes connections, manages per-session rooms, and broadcasts check-in events.

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

## Architecture Overview
The check-in workflow enforces a strict validation order:

1. Verification token validation
2. Session and nonce/code validation
3. Device match validation
4. On-chain lock validation

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "API /attendance/scan"
participant Token as "Verification Token Service"
participant Session as "Session Model"
participant Code as "Rolling Code Service"
participant Student as "Student Model"
participant Chain as "Blockchain Client"
participant Live as "Live Attendance Service"
participant WS as "WebSocket Server"
Client->>API : POST {verification_token, device_id, session_id?, nonce|numeric_code}
API->>Token : verify(token)
Token-->>API : claims or error
API->>Session : load session by id or resolve via code
Session-->>API : session or error
API->>Code : validate code or nonce
Code-->>API : match or error
API->>Student : load student and compare device_id
Student-->>API : match or error
API->>Chain : is_locked(student_id, session_id)
Chain-->>API : false
API->>Chain : lock_attendance(student_id, session_id)
Chain-->>API : tx hash, block number, locked_at
API->>Live : record_check_in(...)
Live-->>API : local check-in row
API->>WS : emit_checked_in(session_id, payload)
WS-->>Instructor : student_checked_in event
API-->>Client : {status : locked, transaction_hash, ...}
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [verification_token.py:57-78](file://backend/app/services/verification_token.py#L57-L78)
- [session.py:33-69](file://backend/app/models/session.py#L33-L69)
- [attendance_code.py:128-155](file://backend/app/services/attendance_code.py#L128-L155)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-166](file://backend/app/sockets.py#L146-L166)

## Detailed Component Analysis

### Endpoint Specification: POST /api/v1/attendance/scan
- Purpose: Complete attendance check-in with multi-stage validation and on-chain anchoring.
- Authentication: Requires an authenticated student role.
- Request body fields:
  - `verification_token`: Required. Short-lived JWT issued by identity verification.
  - `device_id`: Required. Must match the student’s registered device.
  - `session_id`: Required unless `numeric_code` is provided without it; auto-resolved then.
  - Either `nonce` (QR-scanned) or `numeric_code` (typed 6-digit code), not both.
- Validation order:
  - (a) Verification token validity, purpose, expiry, and subject match.
  - (b) Session existence/activity, nonce/code match, and expiration.
  - (c) Device binding match.
  - (d) On-chain lock pre-check and submission.
- Response: Returns status, identifiers, blockchain metadata, and timestamps.

```mermaid
flowchart TD
Start(["Request Received"]) --> ValidateFields["Validate required fields<br/>and mutual exclusivity"]
ValidateFields --> TokenCheck{"Verification token valid?"}
TokenCheck --> |No| ErrToken["Return verification_token error"]
TokenCheck --> SessionResolve["Resolve session<br/>by id or code"]
SessionResolve --> SessionValid{"Session exists,<br/>active, not ended?"}
SessionValid --> |No| ErrSession["Return session/session_nonce error"]
SessionValid --> CodeNonceCheck{"Code or nonce matches<br/>and not expired?"}
CodeNonceCheck --> |No| ErrCode["Return code_mismatch/nonce_expired<br/>with rate limit if needed"]
CodeNonceCheck --> DeviceCheck{"Device bound and matches?"}
DeviceCheck --> |No| ErrDevice["Return device_match error"]
DeviceCheck --> OnChainPre{"On-chain already locked?"}
OnChainPre --> |Yes| ErrLocked["Return onchain_lock error"]
OnChainPre --> SubmitLock["Submit lockAttendance()"]
SubmitLock --> MirrorLocal["Mirror locally and emit event"]
MirrorLocal --> Success["Return success response"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Verification Token Validation
- Minting: After face or WebAuthn identity verification, a short-lived JWT is minted with purpose `attendance_verification`, subject `sub` set to student id, and expiry based on configuration.
- Verification: The scan endpoint decodes and validates the token, ensuring:
  - Signature and expiry are valid.
  - Purpose equals `attendance_verification`.
  - Subject matches the authenticated student.
- Errors:
  - Expired token: returns `verification_token_expired`.
  - Invalid/malformed token: returns `verification_token_invalid`.
  - Wrong purpose: returns `verification_token_wrong_purpose`.
  - Subject mismatch: returns `student_mismatch`.

```mermaid
classDiagram
class VerificationTokenService {
+mint(student_id, method, device_id, ttl_seconds) tuple
+verify(token) dict
}
class VerificationTokenError {
+code string
+message string
}
class VerificationTokenExpired {
+code string
}
VerificationTokenService --> VerificationTokenError : raises
VerificationTokenService --> VerificationTokenExpired : raises
```

**Diagram sources**
- [verification_token.py:17-78](file://backend/app/services/verification_token.py#L17-L78)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance.py:229-248](file://backend/app/api/attendance.py#L229-L248)

### Session and Nonce/Code Validation
- Session resolution:
  - If `session_id` is provided, load the session directly.
  - If only `numeric_code` is provided, find the unique live session whose current code matches; ambiguous matches return a conflict error.
- Session checks:
  - Existence: returns `session_not_found`.
  - Ended: returns `session_ended`.
  - Active: returns `session_inactive`.
- Nonce/code checks:
  - For QR path: compare submitted `nonce` with `session.current_nonce`; if expired, return `nonce_expired`.
  - For numeric code path: derive expected code from current nonce using HMAC-SHA256; if mismatch or expired, increment wrong attempt counters and return `code_mismatch`.
- Rate limiting:
  - Per-session wrong code attempts: blocked after threshold with `too_many_attempts` (429).
  - Code-only wrong attempts across sessions: blocked after threshold with `too_many_attempts` (429).

```mermaid
flowchart TD
A["Load or resolve session"] --> B{"Session exists?"}
B --> |No| E1["session_not_found"]
B --> |Yes| C{"Ended?"}
C --> |Yes| E2["session_ended"]
C --> |No| D{"Active?"}
D --> |No| E3["session_inactive"]
D --> |Yes| F{"Has numeric_code?"}
F --> |Yes| G{"Too many wrong attempts?"}
G --> |Yes| E4["rate_limit/too_many_attempts"]
G --> |No| H{"Code matches and not expired?"}
H --> |No| I["record_wrong_attempt + code_mismatch"]
F --> |No| J{"Nonce matches?"}
J --> |No| K["nonce_mismatch"]
J --> |Yes| L{"Nonce expired?"}
L --> |Yes| M["nonce_expired"]
```

**Diagram sources**
- [attendance.py:250-311](file://backend/app/api/attendance.py#L250-L311)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

**Section sources**
- [attendance.py:250-311](file://backend/app/api/attendance.py#L250-L311)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)

### Device Binding Checks
- Student lookup: Retrieve the student by id from the verified token.
- Binding requirements:
  - Student must have a registered `device_id`.
  - Submitted `device_id` must match the stored value.
- Errors:
  - Missing device: returns `device_not_bound`.
  - Mismatch: returns `device_mismatch`.

```mermaid
flowchart TD
S["Load student by token sub"] --> V{"Student exists?"}
V --> |No| E1["device_match/student_not_found"]
V --> |Yes| W{"Has device_id?"}
W --> |No| E2["device_not_bound"]
W --> |Yes| X{"device_id matches?"}
X --> |No| E3["device_mismatch"]
X --> |Yes| Next["Proceed to on-chain lock"]
```

**Diagram sources**
- [attendance.py:313-335](file://backend/app/api/attendance.py#L313-L335)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)

**Section sources**
- [attendance.py:313-335](file://backend/app/api/attendance.py#L313-L335)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

### Blockchain Locking
- Pre-check: Call `is_locked(student_id, session_id)` to prevent duplicate submissions.
- Submission: Sign and send `lockAttendance(student_id, session_id)` using the backend signer.
- Receipt handling:
  - Successful receipt yields transaction hash, block number, and timestamp.
  - Revert due to duplicate lock maps to `attendance_already_locked`.
  - Other failures map to `blockchain_error` or `blockchain_unavailable`.
- Local mirror: After successful chain write, record the check-in locally and emit a WebSocket event.

```mermaid
sequenceDiagram
participant API as "API"
participant Chain as "Blockchain Client"
participant Contract as "AttendanceLedger"
API->>Chain : is_locked(student_id, session_id)
Chain->>Contract : call isLocked()
Contract-->>Chain : bool
Chain-->>API : false
API->>Chain : lock_attendance(student_id, session_id)
Chain->>Contract : sendSignedTransaction(lockAttendance)
Contract-->>Chain : receipt
Chain-->>API : {transaction_hash, block_number, locked_at, signer}
```

**Diagram sources**
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [attendance.py:337-350](file://backend/app/api/attendance.py#L337-L350)

**Section sources**
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [attendance.py:337-350](file://backend/app/api/attendance.py#L337-L350)

### Rotating QR Nonce System and Code Rotation Timing
- Nonce generation: Each nonce includes a hex timestamp prefix and a random suffix for traceability and unpredictability.
- Rotation job: Runs every `ATTENDANCE_ROTATION_SECONDS`, refreshing nonces for active sessions whose window has expired.
- Expiration: Sessions track `nonce_expires_at`; scans reject expired nonces.
- QR vs code alignment: The 6-digit code is derived deterministically from the current nonce; both rotate together.

```mermaid
flowchart TD
T["Time advances"] --> Check["Scheduler checks nonce_expires_at"]
Check --> Rotate{"Nonce expired?"}
Rotate --> |Yes| NewNonce["Generate new nonce<br/>extend TTL"]
Rotate --> |No| Wait["Wait next interval"]
NewNonce --> UpdateDB["Persist updated session"]
UpdateDB --> QR["QR reflects new nonce"]
QR --> Code["Numeric code derived from new nonce"]
```

**Diagram sources**
- [session.py:22-69](file://backend/app/models/session.py#L22-L69)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)

**Section sources**
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)

### Replay Attack Prevention
- QR replay prevention: Nonces rotate periodically; expired nonces are rejected.
- Code replay prevention: Codes are tied to current nonces; mismatches are rate-limited.
- Duplicate attendance prevention: On-chain lock prevents resubmission; local mirror ensures idempotency.
- Verification token replay prevention: Tokens are short-lived and purpose-bound.

```mermaid
stateDiagram-v2
[*] --> ValidNonce
ValidNonce --> Expired : "rotation window passes"
Expired --> ValidNonce : "scheduler rotates nonce"
[*] --> LockedOnChain
LockedOnChain --> [*]
ValidNonce --> LockedOnChain : "successful lockAttendance()"
```

**Diagram sources**
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

**Section sources**
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

### Real-Time WebSocket Event Broadcasting
- Room model: One room per session named `session:<id>`.
- Authorization: Socket connections require a valid API JWT; joining requires conductor or observer roles.
- Events:
  - `student_checked_in`: Broadcast after successful on-chain lock and local mirror.
  - `session_ended`: Broadcast when the conductor ends the session.
- Payload: Includes student name, roll number, checked-in time, and running count.

```mermaid
sequenceDiagram
participant API as "API"
participant Live as "Live Attendance Service"
participant WS as "WebSocket Server"
participant Instructor as "Instructor Dashboard"
API->>Live : record_check_in(session_id, student_id, tx_hash, ...)
Live-->>API : check_in row
API->>WS : emit_checked_in(session_id, payload)
WS->>Instructor : student_checked_in(payload)
```

**Diagram sources**
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-166](file://backend/app/sockets.py#L146-L166)
- [attendance.py:352-369](file://backend/app/api/attendance.py#L352-L369)

**Section sources**
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [attendance.py:352-369](file://backend/app/api/attendance.py#L352-L369)

## Dependency Analysis
The check-in endpoint depends on multiple services and models:

```mermaid
graph LR
Scan["/attendance/scan"] --> VT["verification_token.verify"]
Scan --> AC["attendance_code.sessions_showing / code_matches"]
Scan --> SM["models.AttendanceSession"]
Scan --> ST["models.Student"]
Scan --> BC["blockchain.is_locked / lock_attendance"]
Scan --> LA["live_attendance.record_check_in"]
LA --> WS["sockets.emit_checked_in"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [verification_token.py:57-78](file://backend/app/services/verification_token.py#L57-L78)
- [attendance_code.py:136-155](file://backend/app/services/attendance_code.py#L136-L155)
- [session.py:33-69](file://backend/app/models/session.py#L33-L69)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-166](file://backend/app/sockets.py#L146-L166)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

## Performance Considerations
- Redis fallback: Wrong-code counters and identity challenges fall back to process memory if Redis is unreachable; this preserves single-process brute-force protection while avoiding blocking on external dependencies.
- WebSocket emits: Emit helpers swallow exceptions and log failures so that check-in latency is not impacted by transport issues.
- Blockchain calls: Network timeouts and gas estimation overhead are present; ensure RPC availability and appropriate gas buffers.
- Database writes: Local mirror uses idempotent upsert logic to handle concurrent scans safely.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common errors by validation stage:

- Request validation:
  - Missing fields: returns `missing_fields`.
  - Conflicting fields: returns `conflicting_fields` when both `nonce` and `numeric_code` are sent.
- Verification token:
  - Expired or invalid token: returns `verification_token_expired` or `verification_token_invalid`.
  - Wrong purpose: returns `verification_token_wrong_purpose`.
  - Subject mismatch: returns `student_mismatch`.
- Session/nonce/code:
  - Session not found: returns `session_not_found`.
  - Session ended: returns `session_ended`.
  - Session inactive: returns `session_inactive`.
  - Code mismatch: returns `code_mismatch` (may be preceded by rate limit).
  - Nonce mismatch/expired: returns `nonce_mismatch` or `nonce_expired`.
  - Ambiguous code: returns `ambiguous_code` when multiple sessions show the same code.
  - Rate limit: returns `rate_limit/too_many_attempts` (429).
- Device match:
  - No device bound: returns `device_not_bound`.
  - Device mismatch: returns `device_mismatch`.
- On-chain lock:
  - Already locked: returns `attendance_already_locked`.
  - Blockchain unavailable: returns `blockchain_unavailable`.
  - General blockchain error: returns `blockchain_error`.

Rate limiting details:
- Per-session wrong code attempts: tracked per `(student_id, session_id)`; threshold blocks further attempts.
- Code-only wrong attempts: tracked per `student_id` across all sessions within a time window.

**Section sources**
- [attendance.py:210-350](file://backend/app/api/attendance.py#L210-L350)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [blockchain.py:21-139](file://backend/app/services/blockchain.py#L21-L139)

## Conclusion
The `/api/v1/attendance/scan` endpoint implements a robust, multi-stage validation pipeline designed to prevent replay attacks, enforce device binding, and anchor attendance on-chain. It supports both QR scanning and numeric code entry, with automatic session resolution and strong rate limiting. Successful check-ins are mirrored locally and broadcast in real time to instructor dashboards via WebSocket, providing immediate visibility into attendance progress.

[No sources needed since this section summarizes without analyzing specific files]