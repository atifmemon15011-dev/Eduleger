# Replay Attack Prevention Mechanisms

<cite>
**Referenced Files in This Document**
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [session.py](file://backend/app/models/session.py)
- [scheduler.py](file://backend/app/scheduler.py)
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
This document explains how the attendance system prevents replay attacks and attendance fraud. It focuses on:
- Timestamp-based validation through rotating nonces and short-lived verification tokens.
- Nonce consumption tracking and duplicate submission detection.
- Live attendance session management, real-time check-in processing, and immediate rejection of expired or reused codes.
- Verification token purpose binding, one-time use enforcement, and cross-session state management.
- Examples of prevented attack vectors, validation failure scenarios, security event logging, and scalability considerations for concurrent high-volume check-ins.

The design combines several independent checks so that defeating one layer does not bypass the others: a short-lived identity token, a rotating QR-derived code, device binding, an active session gate, and an on-chain lock.

## Project Structure
The replay prevention logic spans API endpoints, services, models, background jobs, and WebSocket live updates:

```mermaid
graph TB
Client["Student Device"] --> VerifyAPI["POST /attendance/verify-identity<br/>Mints short-lived verification token"]
Client --> ScanAPI["POST /attendance/scan<br/>Validates token, session, nonce/code, device, chain lock"]
Instructor["Instructor Panel"] --> SessionAPI["Session endpoints<br/>start /qr /end /attendees"]
SessionAPI --> Scheduler["Background scheduler<br/>rotates nonces"]
ScanAPI --> Blockchain["On-chain AttendanceLedger<br/>isLocked + lockAttendance"]
ScanAPI --> LiveService["Live attendance service<br/>mirror check-in + payload"]
LiveService --> Sockets["WebSocket rooms<br/>student_checked_in events"]
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

**Section sources**
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)

## Core Components
The replay protection is implemented by these core components:

| Component | Responsibility | Replay Defense Role |
|---|---|---|
| Verification token service | Mint and verify short-lived JWTs with purpose binding | Prevents reuse of identity proof outside the allowed window and purpose |
| Attendance code service | Derive 6-digit codes from current nonce, rate-limit wrong attempts | Prevents brute-force and stale-code replay |
| Attendance session model | Store current nonce, expiry, activity, and end state | Enforces timestamp-based validity and session lifecycle |
| Attendance scan endpoint | Validate token, session, nonce/code, device, and on-chain lock | Central replay-prevention workflow |
| Blockchain client | Read `isLocked` and submit `lockAttendance` | Final duplicate-submission barrier |
| Live attendance service | Mirror successful locks locally and build live payloads | Ensures consistent local view without weakening replay checks |
| Session endpoints | Start sessions, serve rotating QR, end sessions | Controls nonce rotation surface and session state |
| Background scheduler | Rotate expired nonces and manage class outcomes | Keeps QR codes fresh and closes stale sessions |
| WebSocket layer | Authorize observers and broadcast check-ins | Real-time visibility without changing replay rules |

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)
- [attendance.py:167-199](file://backend/app/api/attendance.py#L167-L199)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [scheduler.py:9-28](file://backend/app/scheduler.py#L9-L28)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

## Architecture Overview
The attendance replay defense follows a layered sequence. A student first proves identity to receive a short-lived verification token, then submits that token along with a session identifier and either a scanned nonce or a typed numeric code. The server validates each layer in order and only anchors the result on-chain after all checks pass.

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant VerifyAPI as "verify-identity"
participant TokenSvc as "VerificationToken"
participant ScanAPI as "attendance.scan"
participant SessionModel as "AttendanceSession"
participant CodeSvc as "AttendanceCode"
participant Chain as "BlockchainClient"
participant Live as "LiveAttendance"
participant WS as "Sockets"
Student->>VerifyAPI : Submit face image or WebAuthn assertion
VerifyAPI->>TokenSvc : mint(student_id, method, device_id)
TokenSvc-->>VerifyAPI : {verification_token, expires_at}
VerifyAPI-->>Student : verification_token
Student->>ScanAPI : {verification_token, device_id,<br/>session_id, nonce or numeric_code}
ScanAPI->>TokenSvc : verify(token)
TokenSvc-->>ScanAPI : claims
ScanAPI->>SessionModel : load session by id or resolve by code
ScanAPI->>CodeSvc : validate code or nonce against session
CodeSvc-->>ScanAPI : match or mismatch
ScanAPI->>Chain : isLocked(student_id, session_id)
Chain-->>ScanAPI : false
ScanAPI->>Chain : lockAttendance(student_id, session_id)
Chain-->>ScanAPI : transaction_hash
ScanAPI->>Live : record_check_in(...)
Live-->>ScanAPI : mirrored check-in
ScanAPI->>WS : emit_checked_in(session_id, payload)
WS-->>Instructor : student_checked_in event
ScanAPI-->>Student : locked response
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Verification Token System
The verification token is a short-lived JWT issued after successful biometric or WebAuthn verification. It is bound to:
- The authenticated student subject.
- The verification method.
- The explicit attendance verification purpose.
- An expiration time derived from configuration.

The token is not a login token; its purpose claim ensures it cannot be replayed as an authentication credential. The scan endpoint verifies the token, decodes its subject, and rejects mismatches with the currently authenticated student.

Key behaviors:
- Minting includes subject, method, purpose, optional device ID, issued-at, and expiration.
- Verification enforces signature validity, expiration, and purpose equality.
- Expired or malformed tokens raise domain-specific errors with user-friendly messages.

```mermaid
flowchart TD
Start(["Identity verification request"]) --> CheckInput["Check face_image or webauthn_assertion"]
CheckInput --> FacePath{"Face image?"}
FacePath --> |Yes| Embed["Embed face image"]
Embed --> Compare["Compare with stored embedding"]
Compare --> Match{"Similarity >= threshold?"}
Match --> |No| RejectFace["Reject: identity_verification_failed"]
Match --> |Yes| MintToken["Mint verification token"]
FacePath --> |No| WebAuthn["Verify WebAuthn assertion"]
WebAuthn --> MintToken
MintToken --> ReturnToken["Return verification_token and expires_at"]
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

### Timestamp-Based Validation and Rotating Nonce
Each live attendance session has a current nonce and an expiration time. The QR code encodes the session identifier and nonce, while the same nonce deterministically produces a 6-digit numeric code. A background job rotates expired nonces at a configured interval, and the QR endpoint lazily refreshes when needed.

Security properties:
- Nonces are unpredictable because they combine a timestamp prefix with a cryptographically random suffix.
- Codes are derived using HMAC-SHA256 under a secret key, preventing offline guessing of valid codes.
- Sessions enforce activity, end state, and nonce expiration before accepting a scan.
- Stale QR screenshots become invalid once the nonce expires.

```mermaid
flowchart TD
Start(["Session started"]) --> GenerateNonce["Generate nonce<br/>timestamp + random"]
GenerateNonce --> SetExpiry["Set nonce_expires_at"]
SetExpiry --> ServeQR["Serve QR + numeric_code"]
ServeQR --> RotationJob["Scheduler rotates expired nonces"]
RotationJob --> NewNonce["Replace current_nonce<br/>extend ttl"]
NewNonce --> ServeQR
```

**Diagram sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

**Section sources**
- [session.py:1-81](file://backend/app/models/session.py#L1-L81)
- [sessions.py:47-152](file://backend/app/api/sessions.py#L47-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

### Nonce Consumption Tracking and Duplicate Submission Detection
Duplicate submissions are blocked at multiple layers:

1. **On-chain lock:** Before writing locally, the backend checks `isLocked(student_id, session_id)` and submits `lockAttendance`. If the transaction reverts due to a prior lock, the error is translated into a clear duplicate-lock response.
2. **Local mirror uniqueness:** The attendance check-in row has a unique constraint on `(session_id, student_id)`, making concurrent retries idempotent.
3. **Nonce and code validation:** Only the current nonce or matching numeric code is accepted, and expired nonces are rejected immediately.
4. **Wrong-code rate limiting:** Wrong numeric code attempts are counted per student per session and across code-only scans, with Redis-backed counters and memory fallback.

```mermaid
flowchart TD
Start(["Scan request"]) --> ValidateToken["Validate verification token"]
ValidateToken --> ResolveSession["Resolve session and validate activity/end/expiry"]
ResolveSession --> ValidateNonceOrCode["Validate nonce or numeric_code"]
ValidateNonceOrCode --> RateLimit{"Too many wrong codes?"}
RateLimit --> |Yes| BlockRate["Block: too_many_attempts"]
RateLimit --> |No| CheckDevice["Validate device binding"]
CheckDevice --> OnChainPrecheck["Check isLocked(student, session)"]
OnChainPrecheck --> Locked{"Already locked?"}
Locked --> |Yes| BlockDuplicate["Block: attendance_already_locked"]
Locked --> |No| SubmitLock["Submit lockAttendance()"]
SubmitLock --> LocalMirror["record_check_in(session, student)"]
LocalMirror --> EmitEvent["Emit student_checked_in"]
EmitEvent --> Success["Return locked response"]
```

**Diagram sources**
- [attendance.py:229-389](file://backend/app/api/attendance.py#L229-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [session.py:117-123](file://backend/app/models/session.py#L117-L123)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

**Section sources**
- [attendance.py:229-389](file://backend/app/api/attendance.py#L229-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [session.py:117-123](file://backend/app/models/session.py#L117-L123)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

### Live Attendance Session Management and Real-Time Processing
Live session management controls the lifecycle of attendance windows:
- Starting a session creates an active session with a rotated nonce.
- The QR endpoint serves the current nonce, numeric code, and expiration, forcing no-cache behavior.
- Ending a session marks it inactive and sets an end timestamp, preventing further scans.
- The live panel receives a running roster via REST and WebSocket events.

Real-time check-in processing:
- After a successful on-chain lock, the backend mirrors the check-in locally.
- The live attendance service builds a payload including student name, roll number, checked-in timestamp, and running count.
- WebSocket listeners receive `student_checked_in` events; connection and join authorization ensure only permitted observers watch sessions.

```mermaid
classDiagram
class AttendanceSession {
+id
+class_id
+start_time
+current_nonce
+nonce_expires_at
+is_active
+ended_at
+rotate_nonce(ttl_seconds)
+nonce_is_expired(now)
+to_dict()
}
class AttendanceCheckIn {
+id
+session_id
+student_id
+checked_in_at
+onchain_tx_hash
+method
+device_verified
}
class LiveAttendance {
+record_check_in(session_id, student_id, tx_hash, method, device_verified)
+check_in_count(session_id)
+check_in_payload(check_in, count)
+attendees(session_id)
+conductor_id(session)
}
AttendanceSession "1" --> "many" AttendanceCheckIn : "has"
LiveAttendance --> AttendanceSession : "reads"
LiveAttendance --> AttendanceCheckIn : "writes and queries"
```

**Diagram sources**
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [session.py:84-134](file://backend/app/models/session.py#L84-L134)
- [live_attendance.py:36-123](file://backend/app/services/live_attendance.py#L36-L123)

**Section sources**
- [sessions.py:60-204](file://backend/app/api/sessions.py#L60-L204)
- [live_attendance.py:36-123](file://backend/app/services/live_attendance.py#L36-L123)
- [sockets.py:98-167](file://backend/app/sockets.py#L98-L167)

### Cross-Session State Management
Cross-session state is managed through:
- Per-student wrong-code counters for code-only scans, preventing cross-session brute force.
- Per-student-per-session wrong-code counters for explicit session scans.
- Shared Redis counters with process-local memory fallback when Redis is unavailable.
- Short TTLs for code-only attempts and longer TTLs for session-scoped attempts.

This design ensures that even if a student tries to guess codes across multiple live sessions, the global counter limits abuse, while per-session counters protect against targeted brute force within a specific class.

**Section sources**
- [attendance_code.py:34-47](file://backend/app/services/attendance_code.py#L34-L47)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

### Security Event Logging
Security-relevant logging occurs at several points:
- WebSocket connection refusal when authentication fails.
- Live attendance emit failures, which do not block the check-in but log transport or queue issues.
- Redis unavailability warnings when wrong-code counters fall back to process memory.
- Blockchain connectivity and configuration errors.
- Nonce rotation job exceptions.

These logs help operators distinguish between replay prevention denials and operational failures.

**Section sources**
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)
- [attendance_code.py:63-100](file://backend/app/services/attendance_code.py#L63-L100)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [scheduler.py:82-85](file://backend/app/scheduler.py#L82-L85)

## Dependency Analysis
The replay prevention flow depends on tightly coordinated modules:

```mermaid
graph LR
VerifyAPI["verify-identity"] --> TokenSvc["verification_token.py"]
ScanAPI["attendance.scan"] --> TokenSvc
ScanAPI --> SessionModel["models/session.py"]
ScanAPI --> CodeSvc["attendance_code.py"]
ScanAPI --> Blockchain["blockchain.py"]
ScanAPI --> LiveSvc["live_attendance.py"]
LiveSvc --> DB["SQLAlchemy models"]
SessionAPI["sessions.py"] --> Scheduler["scheduler.py"]
Scheduler --> SessionModel
LiveSvc --> Sockets["sockets.py"]
```

**Diagram sources**
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

**Section sources**
- [attendance.py:1-389](file://backend/app/api/attendance.py#L1-L389)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

## Performance Considerations
High-volume attendance processing relies on several performance-oriented design choices:

- **Chain-first, mirror-second:** The on-chain lock is the authoritative replay barrier; local mirroring and WebSocket emission are best-effort and never block the success path.
- **Idempotent local writes:** `record_check_in` handles integrity errors caused by concurrent duplicates and returns the existing row.
- **Redis-backed counters:** Wrong-code attempt tracking uses Redis for distributed rate limiting, with fast socket timeouts and graceful fallback to process-local dictionaries.
- **Lazy QR refresh:** The QR endpoint rotates the nonce inline only when expired, avoiding unnecessary writes when the background scheduler is keeping up.
- **One scheduler instance:** Background jobs run in a single process-level scheduler, reducing coordination overhead.
- **No-cache QR responses:** The projector-facing QR endpoint forces no caching so clients always see the latest nonce, minimizing stale-code confusion.

Scalability recommendations:
- Keep Redis healthy to avoid falling back to per-process counters, which do not share state across workers.
- Tune `ATTENDANCE_ROTATION_SECONDS` based on classroom size and expected polling frequency.
- Monitor blockchain RPC availability; repeated unavailability will degrade the final replay barrier.
- Use WebSocket rooms efficiently; avoid broadcasting unrelated data and rely on the session-scoped room pattern.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common validation failure scenarios and their meanings:

| Scenario | Likely Cause | Expected Response Behavior |
|---|---|---|
| Verification token expired | Identity verification took too long or token was reused later | Reject at verification token check with expired-token error |
| Verification token wrong purpose | Token was issued for another purpose | Reject with wrong-purpose error |
| Verification token student mismatch | Token belongs to another student | Reject with student-mismatch error |
| Session not found | Invalid or unknown session ID | Reject with session-not-found error |
| Session ended | Conductor closed the session | Reject with session-ended error |
| Session inactive | Session replaced or expired without explicit end | Reject with session-inactive error |
| Nonce mismatch | Scanned nonce does not match current session nonce | Reject with nonce-mismatch error |
| Nonce expired | QR rotation lagged or screenshot is stale | Reject with nonce-expired error |
| Numeric code mismatch | Typed code does not match current code or nonce expired | Reject with code-mismatch error and increment wrong-code counter |
| Too many wrong codes | Brute-force or repeated incorrect typing | Reject with rate-limit/too-many-attempts error |
| Device mismatch | Submitted device ID differs from registered device | Reject with device-mismatch error |
| Attendance already locked | Duplicate submission or race condition | Reject with attendance-already-locked error |
| Blockchain unavailable | RPC unreachable or misconfigured contract | Reject with blockchain-related error |

Operational troubleshooting tips:
- If wrong-code counters stop working, check Redis connectivity; the module warns and falls back to process-local memory.
- If the live panel stops updating, inspect WebSocket emit logs; failed emits do not invalidate successful check-ins.
- If QR codes appear stale, verify the background scheduler is running and `ATTENDANCE_ROTATION_SECONDS` is reasonable.
- If duplicate submissions still succeed unexpectedly, confirm the on-chain `isLocked` pre-check and `lockAttendance` transaction are both functioning.

**Section sources**
- [attendance.py:229-389](file://backend/app/api/attendance.py#L229-L389)
- [attendance_code.py:63-100](file://backend/app/services/attendance_code.py#L63-L100)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [sockets.py:156-167](file://backend/app/sockets.py#L156-L167)

## Conclusion
The attendance replay prevention system combines short-lived, purpose-bound verification tokens, rotating nonces, deterministic numeric codes, device binding, session lifecycle controls, and an on-chain lock. Each layer independently blocks common replay and fraud patterns:
- Stale QR screenshots expire with the nonce.
- Typed codes are tied to the current nonce and rate-limited.
- Tokens cannot be reused as login credentials.
- Duplicate submissions are rejected by both on-chain and database constraints.
- Live panels reflect real-time check-ins without compromising security.

For production deployments, maintain Redis availability, keep the blockchain node reachable, tune rotation intervals, and monitor the security and operational logs described above. This layered approach ensures that even under high concurrency and adversarial conditions, attendance records remain tamper-resistant and replay-safe.

[No sources needed since this section summarizes without analyzing specific files]