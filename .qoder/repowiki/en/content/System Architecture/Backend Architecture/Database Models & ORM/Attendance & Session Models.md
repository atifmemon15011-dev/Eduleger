# Attendance & Session Models

<cite>
**Referenced Files in This Document**
- [session.py](file://backend/app/models/session.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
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
This document explains the attendance tracking and session management models used by the zero-proxy attendance engine. It focuses on two core database entities:

- `AttendanceSession`: represents a live class session driven by a rotating nonce.
- `AttendanceCheckIn`: records one student’s successful, on-chain-anchored check-in to a session.

The system is designed so that students cannot bypass identity checks or replay old QR codes. A projector displays a short-lived QR code containing the current session nonce; students authenticate their identity once per scan window and then submit a verification token together with the scanned nonce. The backend validates identity, device binding, nonce freshness, and on-chain lock status before recording attendance.

## Project Structure
The attendance feature spans models, API endpoints, services, and real-time transport:

```mermaid
graph TB
subgraph "Backend"
SessionsAPI["Sessions API<br/>session/start, /qr, /end"]
AttendanceAPI["Attendance API<br/>verify-identity, scan"]
AttendanceCode["Attendance Code Service<br/>HMAC 6-digit code"]
LiveAttendance["Live Attendance Service<br/>check-in mirror, roster"]
BlockchainClient["Blockchain Client<br/>isLocked, lockAttendance"]
Sockets["Socket Transport<br/>session rooms, events"]
Models["Models<br/>AttendanceSession,<br/>AttendanceCheckIn"]
end
SessionsAPI --> Models
SessionsAPI --> AttendanceCode
AttendanceAPI --> Models
AttendanceAPI --> AttendanceCode
AttendanceAPI --> BlockchainClient
AttendanceAPI --> LiveAttendance
LiveAttendance --> Models
Sockets --> LiveAttendance
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [sockets.py:98-167](file://backend/app/sockets.py#L98-L167)
- [session.py:33-133](file://backend/app/models/session.py#L33-L133)

**Section sources**
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)

## Core Components
### AttendanceSession
`AttendanceSession` represents one active class session. Its security model relies on a rotating nonce:

| Field | Purpose |
|---|---|
| `id` | Primary key for the session row. |
| `class_id` | Identifier linking the session to a scheduled class or workload namespace. |
| `start_time` | When the session was created. |
| `current_nonce` | The secret value encoded into the projected QR code. |
| `nonce_expires_at` | Expiry time after which the nonce must be rotated. |
| `is_active` | Controls whether rotation and scans are allowed. |
| `ended_at` | Explicitly set when the conductor ends the session. |

Key behaviors:

- `rotate_nonce(now, ttl_seconds)` generates a new nonce and extends its expiry.
- `nonce_is_expired(now)` compares the current time with `nonce_expires_at`.
- `end(now)` marks the session inactive and sets `ended_at`, preventing further scans and rotations.
- `to_dict()` returns a JSON-friendly view for API responses.

The nonce generation algorithm combines a hex-encoded timestamp with a URL-safe random suffix. This makes each nonce traceable to its rotation window while remaining unpredictable.

**Section sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)

### AttendanceCheckIn
`AttendanceCheckIn` is a local mirror of an on-chain attendance lock. Each row represents one student successfully checked into a session.

| Field | Purpose |
|---|---|
| `id` | Primary key. |
| `session_id` | Foreign key to `AttendanceSession`; cascade delete keeps cleanup simple. |
| `student_id` | Student identifier; matches the user identity convention. |
| `checked_in_at` | Local timestamp for the mirrored check-in. |
| `onchain_tx_hash` | Hash of the blockchain transaction anchoring this attendance. |
| `method` | Capture method: QR or numeric code. |
| `device_verified` | Whether device verification was performed at capture time. |

Constraints:

- A unique constraint prevents duplicate check-ins for the same session and student.
- A check constraint limits `method` to known values.
- The table uses cascade deletion so removing a session removes its check-ins.

**Section sources**
- [session.py:84-133](file://backend/app/models/session.py#L84-L133)

## Architecture Overview
The zero-proxy security model separates three responsibilities:

1. **Identity verification**: Students prove who they are using face matching or WebAuthn, receiving a short-lived verification token.
2. **Nonce-bound session access**: The projector shows a QR code whose nonce rotates frequently; students submit the scanned nonce along with their verification token.
3. **On-chain anchoring**: The backend signs a transaction locking attendance on the blockchain, then mirrors it locally for fast live updates.

```mermaid
sequenceDiagram
participant Instructor as "Instructor UI"
participant Projector as "Projector Page"
participant SessionsAPI as "Sessions API"
participant Model as "AttendanceSession"
participant StudentUI as "Student App"
participant AttendanceAPI as "Attendance API"
participant Blockchain as "Blockchain Client"
participant Live as "Live Attendance Service"
participant Socket as "WebSocket Transport"
Instructor->>SessionsAPI : POST session/start
SessionsAPI->>Model : Create session + rotate nonce
SessionsAPI-->>Instructor : session + qr_poll_url
loop Every 1-2 seconds
Projector->>SessionsAPI : GET session/{id}/qr
SessionsAPI->>Model : Read current nonce
SessionsAPI-->>Projector : QR image + numeric_code + expiry
end
StudentUI->>AttendanceAPI : POST verify-identity
AttendanceAPI-->>StudentUI : Short-lived verification_token
StudentUI->>AttendanceAPI : POST scan (token, device_id, session_id, nonce)
AttendanceAPI->>AttendanceAPI : Validate token, session, nonce, device
AttendanceAPI->>Blockchain : isLocked(student_id, session_id)
Blockchain-->>AttendanceAPI : false
AttendanceAPI->>Blockchain : lockAttendance(student_id, session_id)
Blockchain-->>AttendanceAPI : transaction_hash
AttendanceAPI->>Live : record_check_in(...)
Live-->>AttendanceAPI : AttendanceCheckIn
AttendanceAPI->>Socket : emit_checked_in(session_id, payload)
AttendanceAPI-->>StudentUI : locked + checked_in_at
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Zero-Proxy Security Model
The zero-proxy design avoids giving students direct write access to the attendance ledger. Instead:

- Students authenticate through `/api/v1/attendance/verify-identity`.
- They receive a short-lived verification token bound to their authenticated student identity.
- They call `/api/v1/attendance/scan` with the token, device ID, session ID, and either a QR nonce or a typed numeric code.
- The backend performs all validation and submits the on-chain transaction from a trusted signer.

This prevents replay attacks because:

- The verification token expires quickly.
- The QR nonce rotates regularly.
- The numeric code is derived deterministically from the current nonce.
- On-chain lock state prevents duplicate attendance.

```mermaid
flowchart TD
Start(["Scan Request"]) --> VerifyToken["Validate verification_token"]
VerifyToken --> TokenValid{"Token valid?"}
TokenValid --> |No| RejectToken["Return verification_token error"]
TokenValid --> |Yes| ResolveSession["Resolve session_id and session"]
ResolveSession --> SessionActive{"Session active and not ended?"}
SessionActive --> |No| RejectSession["Return session error"]
SessionActive --> |Yes| CheckNonceOrCode["Check nonce or numeric_code"]
CheckNonceOrCode --> NonceValid{"Nonce/code valid and unexpired?"}
NonceValid --> |No| RejectNonce["Return session_nonce error"]
NonceValid --> |Yes| BindDevice["Bind device_id to student"]
BindDevice --> DeviceOk{"Device matches?"}
DeviceOk --> |No| RejectDevice["Return device_match error"]
DeviceOk --> |Yes| CheckChain["Check on-chain lock"]
CheckChain --> AlreadyLocked{"Already locked?"}
AlreadyLocked --> |Yes| RejectDuplicate["Return onchain_lock error"]
AlreadyLocked --> |No| SignTx["Sign lockAttendance transaction"]
SignTx --> MirrorLocal["Mirror AttendanceCheckIn locally"]
MirrorLocal --> EmitEvent["Emit student_checked_in over WebSocket"]
EmitEvent --> Success(["Return locked response"])
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Session Creation and QR Lifecycle
A session is created by an instructor for a scheduled class. The endpoint:

1. Validates the authenticated faculty member owns the class.
2. Enforces schedule gating.
3. Closes any previous active session for the same class.
4. Creates a new `AttendanceSession`.
5. Rotates the nonce immediately.
6. Returns the session object, QR poll URL, and rotation interval.

The QR lifecycle has two refresh paths:

- **Background rotation**: A scheduler job rotates nonces periodically.
- **Lazy refresh**: If the QR endpoint reads an expired nonce, it rotates it inline.

The QR payload contains the session ID and current nonce. The same nonce also produces a six-digit numeric code via HMAC-SHA256 under the application secret.

```mermaid
flowchart TD
Start(["POST /session/start"]) --> ValidateClass["Validate class_id and professor ownership"]
ValidateClass --> GateCheck["Run start_gate()"]
GateCheck --> ClosePrevious["Deactivate previous active session"]
ClosePrevious --> CreateSession["Create AttendanceSession"]
CreateSession --> RotateNonce["rotate_nonce(ttl_seconds)"]
RotateNonce --> Commit["Commit session"]
Commit --> Respond(["Return session + qr_poll_url"])
Respond --> PollQR["GET /session/{id}/qr every 1-2s"]
PollQR --> LoadSession["Load AttendanceSession"]
LoadSession --> ActiveCheck{"is_active?"}
ActiveCheck --> |No| Return409["Return 409"]
ActiveCheck --> |Yes| LazyRefresh["If expired, rotate_nonce()"]
LazyRefresh --> BuildPayload["Build {session_id, nonce}"]
BuildPayload --> RenderQR["Render PNG data URI"]
RenderQR --> NoStore["Set Cache-Control: no-store"]
NoStore --> ReturnQR(["Return qr_image + numeric_code + expiry"])
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)

### Nonce Generation Algorithm
The nonce generator creates a string combining:

- A hexadecimal timestamp derived from the current time.
- A URL-safe random component generated with a secure random source.

The timestamp prefix helps debugging by associating a nonce with its rotation window. The random part provides cryptographic unpredictability.

The six-digit numeric code is derived from the nonce using HMAC-SHA256 with the application secret, reduced modulo one million, and zero-padded to six digits.

```mermaid
flowchart TD
Input(["Current time + Secret Key"]) --> Timestamp["Hex timestamp"]
Input --> Random["Secure random bytes"]
Timestamp --> Combine["Combine timestamp + random -> nonce"]
Random --> Combine
Combine --> QR["Encode {session_id, nonce} into QR"]
Combine --> HMAC["HMAC-SHA256(secret, nonce)"]
HMAC --> Modulo["Modulo 10^6"]
Modulo --> Pad["Zero-pad to 6 digits"]
Pad --> NumericCode["Numeric code for typing fallback"]
```

**Diagram sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)

**Section sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)

### Replay Attack Prevention
Replay protection is layered:

| Layer | Mechanism |
|---|---|
| Identity token | Short-lived verification token tied to the authenticated student. |
| Nonce rotation | QR nonce changes regularly; expired nonces are rejected. |
| Numeric code derivation | Deterministic but time-bound code derived from the current nonce. |
| Brute-force guard | Per-session and per-student wrong-code counters limit guessing. |
| Device binding | The submitted device ID must match the student’s registered device. |
| On-chain lock | Duplicate attendance is rejected by the blockchain contract. |
| Idempotent mirror | Local check-in rows use a unique constraint to prevent duplicates. |

Wrong-code counters support both Redis-backed distributed counting and an in-memory fallback. If Redis is unavailable, the service warns once and falls back to process-local memory, still blocking single-process brute force.

**Section sources**
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)
- [attendance.py:278-311](file://backend/app/api/attendance.py#L278-L311)
- [attendance.py:313-350](file://backend/app/api/attendance.py#L313-L350)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

### Relationship Between Sessions, Check-Ins, and Users
The relationships are:

- One `AttendanceSession` can have many `AttendanceCheckIn` rows.
- Each `AttendanceCheckIn` belongs to exactly one session and one student.
- A student can check in at most once per session due to the unique constraint.
- Deleting a session cascades to its check-ins.
- The `student_id` corresponds to the user identity convention used elsewhere in the system.

```mermaid
erDiagram
ATTENDANCE_SESSIONS {
int id PK
string class_id
datetime start_time
string current_nonce
datetime nonce_expires_at
boolean is_active
datetime ended_at
}
ATTENDANCE_CHECK_INS {
int id PK
int session_id FK
int student_id
datetime checked_in_at
string onchain_tx_hash
string method
boolean device_verified
}
ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_CHECK_INS : "has many"
```

**Diagram sources**
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [session.py:84-123](file://backend/app/models/session.py#L84-L123)

**Section sources**
- [session.py:33-133](file://backend/app/models/session.py#L33-L133)

### Check-In Processing Flow
The scan endpoint processes a check-in in a fixed order:

1. Validate required fields.
2. Validate the verification token and ensure it belongs to the authenticated student.
3. Resolve the session, ensuring it exists, is active, and is not explicitly ended.
4. Validate the nonce or numeric code, including expiration and brute-force guards.
5. Bind the device ID to the student.
6. Check on-chain lock status.
7. Submit the on-chain lock transaction.
8. Mirror the check-in locally.
9. Emit a real-time event to watchers.

```mermaid
sequenceDiagram
participant Client as "Student App"
participant Scan as "Attendance API scan()"
participant Token as "Verification Token Service"
participant DB as "Database"
participant Chain as "Blockchain Client"
participant Live as "Live Attendance Service"
participant WS as "WebSocket"
Client->>Scan : POST /attendance/scan
Scan->>Token : verify(verification_token)
Token-->>Scan : claims
Scan->>DB : Load AttendanceSession
Scan->>Scan : Validate nonce or numeric_code
Scan->>DB : Load Student + device_id
Scan->>Chain : isLocked(student_id, session_id)
Chain-->>Scan : false
Scan->>Chain : lockAttendance(student_id, session_id)
Chain-->>Scan : transaction_hash
Scan->>Live : record_check_in(...)
Live-->>Scan : AttendanceCheckIn
Scan->>WS : emit_checked_in(session_id, payload)
Scan-->>Client : locked + checked_in_at
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Attendance Reporting Queries
Attendance reporting uses the local mirror rather than replaying chain events:

- `live_attendance.attendees(session_id)` returns all check-ins for a session, ordered by time and primary key.
- `live_attendance.check_in_count(session_id)` returns the number of students who have checked in.
- The attendees endpoint exposes the same payload shape as the live WebSocket event, allowing page loads and real-time streams to render consistently.

For historical reporting, queries should filter by:

- `session_id` for a specific class session.
- `student_id` for a student’s attendance history.
- `checked_in_at` for time-range reports.
- `onchain_tx_hash` for audit linkage to the blockchain.

**Section sources**
- [live_attendance.py:86-123](file://backend/app/services/live_attendance.py#L86-L123)
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)

## Dependency Analysis
The attendance subsystem has clear layering:

- **API layer**: Handles HTTP requests, authentication, and request validation.
- **Service layer**: Encapsulates business logic such as code derivation, live roster management, and blockchain interaction.
- **Model layer**: Defines persistence structures and basic behavior.
- **Transport layer**: Provides WebSocket events for live updates.

```mermaid
graph LR
AttendanceAPI["attendance.py"] --> AttendanceCode["attendance_code.py"]
AttendanceAPI --> Blockchain["blockchain.py"]
AttendanceAPI --> LiveAttendance["live_attendance.py"]
AttendanceAPI --> Sockets["sockets.py"]
SessionsAPI["sessions.py"] --> AttendanceCode
SessionsAPI --> LiveAttendance
LiveAttendance --> Models["session.py"]
AttendanceAPI --> Models
Sockets --> LiveAttendance
```

**Diagram sources**
- [attendance.py:14-27](file://backend/app/api/attendance.py#L14-L27)
- [sessions.py:25-32](file://backend/app/api/sessions.py#L25-L32)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [sockets.py:24-33](file://backend/app/sockets.py#L24-L33)

**Section sources**
- [attendance.py:14-27](file://backend/app/api/attendance.py#L14-L27)
- [sessions.py:25-32](file://backend/app/api/sessions.py#L25-L32)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)
- [sockets.py:24-33](file://backend/app/sockets.py#L24-L33)

## Performance Considerations
High-volume attendance scanning requires attention to several areas:

### QR Rotation Frequency
- The rotation interval is configurable and should balance security against projector polling overhead.
- Too frequent rotation increases network traffic and rendering churn.
- Too infrequent rotation increases the replay window.

### Database Constraints
- The unique constraint on `(session_id, student_id)` prevents duplicate check-ins efficiently.
- Indexes on `session_id` and `student_id` improve lookup performance for attendance queries.
- Cascade deletion simplifies cleanup but means session removal removes all associated check-ins.

### Blockchain Latency
- On-chain locking is the authoritative step but introduces latency.
- The API returns success after the transaction is mined, so high gas prices or slow block times increase response time.
- The pre-check `isLocked` reduces redundant transactions but does not eliminate race conditions; the contract revert path handles duplicates.

### Live Updates
- The local mirror allows fast roster rendering without querying the blockchain.
- WebSocket emits are wrapped in safe emission helpers so transport failures do not break attendance recording.
- If the socket transport or message queue is unhealthy, the check-in remains recorded even if the live panel misses the event.

### Wrong-Code Counters
- Redis-backed counters provide distributed protection across multiple server processes.
- In-memory fallback ensures availability when Redis is unreachable, though protection is limited to a single process.
- TTL-based windows prevent indefinite accumulation of wrong attempts.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `verification_token_invalid` | Expired or malformed verification token. | Re-run identity verification before scanning. |
| `student_mismatch` | Verification token belongs to another student. | Ensure the correct student app is submitting the token. |
| `session_not_found` | Invalid or unknown session ID. | Use the QR poll URL returned by `session/start`. |
| `session_ended` | Conductor explicitly ended the session. | Start a new session. |
| `session_inactive` | Session was replaced by a newer session. | Stop polling the old session. |
| `nonce_mismatch` | Scanned nonce is stale. | Rescan the updated QR. |
| `nonce_expired` | QR rotation lagged. | Refresh the projector page. |
| `code_mismatch` | Typed numeric code is stale or wrong. | Rescan QR or wait for rotation. |
| `too_many_attempts` | Too many wrong numeric codes. | Wait for the counter window or switch to QR scanning. |
| `device_mismatch` | Submitted device ID does not match registration. | Register the correct device or use the enrolled device. |
| `attendance_already_locked` | Student already checked in. | No action needed; attendance is recorded. |
| `blockchain_unavailable` | Blockchain node unreachable. | Start the local node or fix RPC configuration. |
| `blockchain_not_configured` | Missing contract address or ABI. | Deploy the contract or configure the artifact path. |

**Section sources**
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [blockchain.py:112-139](file://backend/app/services/blockchain.py#L112-L139)

## Conclusion
The attendance and session models implement a robust zero-proxy attendance system. `AttendanceSession` manages live sessions with rotating nonces, while `AttendanceCheckIn` mirrors on-chain attendance for fast local access. The combination of short-lived identity tokens, rotating QR nonces, deterministic numeric codes, device binding, brute-force guards, and blockchain anchoring provides strong replay attack prevention.

For production deployments, tune the nonce rotation interval, monitor blockchain latency, ensure Redis availability for distributed wrong-code counters, and design reporting queries around the local mirror for responsiveness. The WebSocket transport enables real-time instructor dashboards, while the REST endpoints provide reliable page-load and reconnection behavior.

[No sources needed since this section summarizes without analyzing specific files]