# Zero-Proxy Security Model

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [session.py](file://backend/app/models/session.py)
- [scheduler.py](file://backend/app/scheduler.py)
- [sockets.py](file://backend/app/sockets.py)
- [auth.py](file://backend/app/models/auth.py)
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
This document explains the zero-proxy security model used by the attendance system to prevent fraud and replay attacks. The design avoids trusting a single clerk or admin: instead, it combines rotating QR nonces, device-bound identity verification, cryptographic signature validation, on-chain locking, and live session management.

Key ideas:
- A projector displays a QR code whose nonce rotates automatically.
- Students prove their identity once per short-lived verification token using face matching or a device-bound biometric flow.
- Attendance submissions are validated against the current session, nonce, device binding, and an on-chain lock.
- Successful check-ins are mirrored locally for a real-time instructor panel while the authoritative record is anchored on the blockchain.

The README identifies this as Module 1, the Zero-Proxy Attendance Engine, and describes the end-to-end flow from rotating QR nonces through student identity verification and on-chain locking.

**Section sources**
- [README.md:1-18](file://README.md#L1-L18)

## Project Structure
The zero-proxy attendance system spans smart contracts, backend services, API endpoints, models, background jobs, and WebSocket event handling.

```mermaid
graph TB
subgraph "Frontend"
InstructorUI["Instructor UI"]
StudentUI["Student UI"]
end
subgraph "Backend"
SessionsAPI["Session API<br/>start / qr / end / attendees"]
AttendanceAPI["Attendance API<br/>verify-identity / scan"]
Scheduler["Background Scheduler<br/>nonce rotation"]
Sockets["WebSocket Layer<br/>live events"]
Services["Services<br/>attendance_code / live_attendance / device_credential / blockchain"]
Models["Models<br/>AttendanceSession / AttendanceCheckIn / User / StudentProfile"]
end
subgraph "External"
Blockchain["Blockchain<br/>AttendanceLedger.sol"]
Redis["Redis (optional)<br/>counters & challenges"]
end
InstructorUI --> SessionsAPI
StudentUI --> AttendanceAPI
SessionsAPI --> Services
AttendanceAPI --> Services
Services --> Models
Services --> Blockchain
Services --> Redis
Sockets --> LivePanel["Live Panel"]
AttendanceAPI --> Sockets
Scheduler --> Models
```

**Diagram sources**
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)
- [scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)

**Section sources**
- [README.md:20-28](file://README.md#L20-L28)
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)

## Core Components
The zero-proxy model relies on five core components:

| Component | Responsibility | Security Role |
|---|---|---|
| Rotating QR nonce | Generates and expires time-bound nonces for each live session | Prevents screenshot and replay attacks |
| Attendance code derivation | Derives a 6-digit numeric code from the current nonce | Allows typed fallback without exposing secrets |
| Device-bound identity | Binds a student to one device and validates short-lived challenges | Prevents account sharing and remote impersonation |
| On-chain lock | Anchors one PRESENT record per student+session pair | Enforces no-resubmission immutability |
| Live session management | Tracks active sessions, rotated nonces, check-ins, and real-time events | Provides instructor visibility and session lifecycle control |

These components work together so that even if an attacker captures a QR code, they cannot reuse it after rotation, cannot bypass device binding, and cannot resubmit an already locked attendance.

**Section sources**
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)

## Architecture Overview
The zero-proxy architecture separates trust across layers rather than placing it in a single proxy or clerk.

```mermaid
sequenceDiagram
participant Instructor as "Instructor UI"
participant SessionsAPI as "Session API"
participant Projector as "Projector QR Poll"
participant Student as "Student App"
participant AttendanceAPI as "Attendance API"
participant Blockchain as "AttendanceLedger Contract"
participant LocalDB as "Local Check-in Mirror"
participant Sockets as "WebSocket Events"
Instructor->>SessionsAPI : Start session
SessionsAPI-->>Instructor : Session with rotation interval
Projector->>SessionsAPI : Poll QR endpoint
SessionsAPI-->>Projector : Current nonce + numeric code + expiry
Student->>AttendanceAPI : Verify identity
AttendanceAPI-->>Student : Short-lived verification token
Student->>AttendanceAPI : Submit verification_token + device_id + session_id + nonce
AttendanceAPI->>Blockchain : Check isLocked(student, session)
Blockchain-->>AttendanceAPI : Not locked
AttendanceAPI->>Blockchain : lockAttendance(student, session)
Blockchain-->>AttendanceAPI : Transaction hash + block timestamp
AttendanceAPI->>LocalDB : Mirror check-in
AttendanceAPI->>Sockets : Emit student_checked_in
Sockets-->>Instructor : Live roster update
```

**Diagram sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Rotating QR Nonce Generation and Lifecycle
The session model stores the current nonce and its expiration time. Nonces are generated with a timestamp prefix and a random suffix, making them traceable yet unpredictable. Rotation happens both proactively by a background scheduler and lazily when the QR endpoint detects an expired nonce.

```mermaid
flowchart TD
Start(["Start Session"]) --> GenerateNonce["Generate nonce<br/>timestamp + random"]
GenerateNonce --> SetExpiry["Set nonce_expires_at<br/>now + rotation_seconds"]
SetExpiry --> ActiveSession["Session is_active = true"]
ActiveSession --> QRPoll["Projector polls /qr"]
QRPoll --> CheckExpired{"Nonce expired?"}
CheckExpired --> |Yes| Rotate["Rotate nonce<br/>extend expiry"]
CheckExpired --> |No| ReturnQR["Return current_nonce<br/>numeric_code<br/>expiry"]
Rotate --> ReturnQR
ReturnQR --> ScanAttempt["Student submits nonce"]
ScanAttempt --> ValidateNonce{"Nonce matches<br/>and not expired?"}
ValidateNonce --> |No| RejectNonce["Reject nonce_mismatch or nonce_expired"]
ValidateNonce --> |Yes| ContinueScan["Continue to device and chain checks"]
```

**Diagram sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance.py:278-311](file://backend/app/api/attendance.py#L278-L311)

#### Nonce Rotation Scheduling
The scheduler rotates every active session whose nonce has expired. It only touches expired nonces, so it does not race with the lazy QR refresh. If the scheduler lags, the QR endpoint performs a safe inline rotation.

```mermaid
flowchart TD
Tick["Scheduler tick"] --> QueryExpired["Find active sessions<br/>with expired nonce"]
QueryExpired --> HasExpired{"Any expired?"}
HasExpired --> |No| EndTick["No rotation needed"]
HasExpired --> |Yes| RotateAll["Rotate all expired nonces"]
RotateAll --> Commit["Commit DB changes"]
Commit --> Log["Log rotated count"]
Log --> EndTick
```

**Diagram sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

### Attendance Code Derivation and Brute-Force Protection
The 6-digit attendance code is derived deterministically from the current nonce and a secret key. This allows students who cannot scan the QR to type the same code shown on the projector.

Security properties:
- Constant-time comparison prevents timing-based guessing.
- Wrong-code counters limit brute-force attempts.
- Counters are shared across processes via Redis when available; otherwise, they fall back to process-local memory.

```mermaid
flowchart TD
Input["Submitted code"] --> Normalize["Normalize to 6 digits"]
Normalize --> ValidFormat{"Valid format?"}
ValidFormat --> |No| Invalid["Reject invalid input"]
ValidFormat --> |Yes| Compare["Constant-time compare<br/>with derived code"]
Compare --> Match{"Code matches?"}
Match --> |Yes| Accept["Accept code"]
Match --> |No| RecordWrong["Record wrong attempt"]
RecordWrong --> CheckLimit{"Too many attempts?"}
CheckLimit --> |Yes| RateLimit["Rate-limit response"]
CheckLimit --> |No| RejectCode["Reject code_mismatch"]
```

**Diagram sources**
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [attendance_code.py:158-186](file://backend/app/services/attendance_code.py#L158-L186)
- [attendance_code.py:198-230](file://backend/app/services/attendance_code.py#L198-L230)
- [attendance.py:278-298](file://backend/app/api/attendance.py#L278-L298)

**Section sources**
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [attendance.py:278-298](file://backend/app/api/attendance.py#L278-L298)

### Device-Bound Identity Verification
Device-bound identity verification uses a challenge-response mechanism tied to a device secret stored securely on the student’s device. The server issues a single-use challenge; the client returns an HMAC over the challenge and device ID. The server recomputes the expected HMAC and compares it in constant time.

```mermaid
sequenceDiagram
participant StudentApp as "Student App"
participant DeviceService as "Device Credential Service"
participant Server as "Backend"
participant Redis as "Redis (optional)"
StudentApp->>Server : Enroll device secret
Server-->>StudentApp : One-time secret
StudentApp->>Server : Request challenge
Server->>Redis : Store open challenge with TTL
Server-->>StudentApp : Challenge + TTL
StudentApp->>Server : Submit HMAC(challenge, device_id)
Server->>Redis : Consume challenge once
Redis-->>Server : OK / Used / Expired
Server-->>StudentApp : Verification token or error
```

**Diagram sources**
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

**Section sources**
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

### Cryptographic Signature Validation and On-Chain Locking
The backend signs a transaction to call `lockAttendance(studentId, sessionId)` on the `AttendanceLedger` contract. Only the trusted backend signer holding `BACKEND_ROLE` can anchor attendance. Once locked, the contract rejects duplicate locks with `AttendanceAlreadyLocked`.

```mermaid
classDiagram
class AttendanceLedger {
+bytes32 BACKEND_ROLE
-mapping~uint256,uint256,bool~ _locked
+event AttendanceLocked(studentId, sessionId, timestamp)
+error AttendanceAlreadyLocked(studentId, sessionId)
+constructor(admin)
+lockAttendance(studentId, sessionId) void
+isLocked(studentId, sessionId) bool
}
class BlockchainClient {
+is_locked(student_id, session_id) bool
+lock_attendance(student_id, session_id) dict
}
BlockchainClient --> AttendanceLedger : "reads and writes"
```

**Diagram sources**
- [AttendanceLedger.sol:22-102](file://contracts/contracts/AttendanceLedger.sol#L22-L102)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)

**Section sources**
- [AttendanceLedger.sol:1-102](file://contracts/contracts/AttendanceLedger.sol#L1-L102)
- [blockchain.py:1-139](file://backend/app/services/blockchain.py#L1-L139)

### Attendance Submission Validation Flow
The `/attendance/scan` endpoint enforces a fixed validation order:

1. **Verification token**: valid, unexpired, issued for attendance, and bound to the authenticated student.
2. **Session and nonce**: session exists, is active, has not been ended, and the submitted nonce or numeric code matches the current rotating nonce.
3. **Device match**: the submitted device ID matches the student’s registered device.
4. **On-chain lock**: the student has not already locked attendance for this session.

```mermaid
flowchart TD
Start(["POST /attendance/scan"]) --> Parse["Parse verification_token, device_id,<br/>session_id, nonce or numeric_code"]
Parse --> Required{"Required fields present?"}
Required --> |No| MissingFields["Return missing_fields"]
Required --> |Yes| TokenCheck["Verify token and student identity"]
TokenCheck --> TokenOK{"Token valid?"}
TokenOK --> |No| TokenError["Return verification_token error"]
TokenOK --> |Yes| SessionNonce["Resolve session and validate nonce/code"]
SessionNonce --> SessionOK{"Session active and nonce valid?"}
SessionOK --> |No| SessionError["Return session_nonce or session error"]
SessionOK --> |Yes| DeviceCheck["Validate device binding"]
DeviceCheck --> DeviceOK{"Device matches?"}
DeviceOK --> |No| DeviceError["Return device_match error"]
DeviceOK --> |Yes| ChainLock["Check and lock on-chain"]
ChainLock --> ChainOK{"Lock successful?"}
ChainOK --> |No| ChainError["Return onchain_lock error"]
ChainOK --> |Yes| Mirror["Mirror check-in locally"]
Mirror --> Emit["Emit live event"]
Emit --> Success["Return locked response"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Live Attendance Session Management
Live session management provides:
- Starting a session for a class.
- Serving a rotating QR with cache-busting headers.
- Ending a session and resolving workload outcomes.
- Returning the attendee list for page loads and socket reconnects.

```mermaid
sequenceDiagram
participant Faculty as "Faculty Member"
participant SessionsAPI as "Session API"
participant DB as "AttendanceSession"
participant Live as "Live Attendance Service"
participant Sockets as "WebSocket Layer"
Faculty->>SessionsAPI : POST /session/start
SessionsAPI->>DB : Create session + rotate nonce
DB-->>SessionsAPI : Session created
SessionsAPI-->>Faculty : Session + qr_poll_url + rotation_seconds
Faculty->>SessionsAPI : GET /session/<id>/qr
SessionsAPI-->>Faculty : QR image + numeric_code + expiry
Faculty->>SessionsAPI : POST /session/<id>/end
SessionsAPI->>DB : Mark session ended
SessionsAPI->>Live : Get check-in count
SessionsAPI->>Sockets : Emit session_ended
SessionsAPI-->>Faculty : Ended session + count
```

**Diagram sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [live_attendance.py:86-123](file://backend/app/services/live_attendance.py#L86-L123)
- [sockets.py:151-153](file://backend/app/sockets.py#L151-L153)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)

### Real-Time Check-In Processing and Anti-Replay Protections
When a scan succeeds, the backend mirrors the on-chain lock locally and emits a WebSocket event. The live panel receives `student_checked_in` events and updates the roster without replaying chain events.

Anti-replay protections include:
- Rotating nonces expire quickly.
- Numeric codes are derived from the current nonce.
- Device binding ties the submission to a specific device.
- On-chain lock prevents duplicate attendance.
- WebSocket emits are best-effort and do not affect the authoritative chain record.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant AttendanceAPI as "Attendance API"
participant Blockchain as "AttendanceLedger"
participant LocalDB as "Local Check-in"
participant Sockets as "WebSocket"
participant Instructor as "Instructor Panel"
Student->>AttendanceAPI : Submit verified scan
AttendanceAPI->>Blockchain : lockAttendance()
Blockchain-->>AttendanceAPI : Transaction hash
AttendanceAPI->>LocalDB : record_check_in()
AttendanceAPI->>Sockets : emit_checked_in()
Sockets-->>Instructor : student_checked_in payload
```

**Diagram sources**
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

**Section sources**
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Dependency Analysis
The zero-proxy model depends on several external systems and internal modules.

```mermaid
graph LR
AttendanceAPI["attendance.py"] --> AttendanceCode["attendance_code.py"]
AttendanceAPI --> BlockchainService["blockchain.py"]
AttendanceAPI --> LiveAttendance["live_attendance.py"]
AttendanceAPI --> SocketsModule["sockets.py"]
SessionsAPI["sessions.py"] --> AttendanceCode
SessionsAPI --> LiveAttendance
SessionsAPI --> SocketsModule
Scheduler["scheduler.py"] --> SessionModel["session.py"]
BlockchainService --> Contract["AttendanceLedger.sol"]
DeviceCredential["device_credential.py"] --> Redis["Redis"]
AttendanceCode --> Redis
```

**Diagram sources**
- [attendance.py:16-28](file://backend/app/api/attendance.py#L16-L28)
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [scheduler.py:41-48](file://backend/app/scheduler.py#L41-L48)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)
- [device_credential.py:36-37](file://backend/app/services/device_credential.py#L36-L37)
- [attendance_code.py:26-30](file://backend/app/services/attendance_code.py#L26-L30)

**Section sources**
- [attendance.py:16-28](file://backend/app/api/attendance.py#L16-L28)
- [sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [scheduler.py:41-48](file://backend/app/scheduler.py#L41-L48)
- [blockchain.py:1-8](file://backend/app/services/blockchain.py#L1-L8)

## Performance Considerations
The implementation includes several performance-oriented design choices:

- **Lazy nonce rotation**: The QR endpoint rotates an expired nonce only when needed, avoiding unnecessary writes.
- **Batch rotation**: The scheduler rotates all expired nonces in one pass and commits once.
- **Best-effort live events**: WebSocket emits never raise exceptions, so slow or failed transports do not delay the authoritative chain lock.
- **Fallback storage**: Both wrong-code counters and identity challenges use Redis when available and fall back to process-local memory when Redis is unreachable.
- **Cache-busting QR responses**: The QR endpoint sets `Cache-Control: no-store`, ensuring the projector always sees the latest nonce.

Recommendations for high-volume scenarios:
- Tune `ATTENDANCE_ROTATION_SECONDS` to balance replay resistance and polling overhead.
- Monitor Redis connectivity and ensure connection timeouts remain low to avoid blocking.
- Use horizontal scaling with a shared Redis instance so counters and challenges are consistent across processes.
- Separate read-heavy QR polling from write-heavy attendance scanning behind load balancers.
- Monitor blockchain RPC latency and configure appropriate timeouts for `isLocked` and `lockAttendance`.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common failure points and their meanings:

| Area | Symptom | Likely Cause | Resolution |
|---|---|---|---|
| QR polling | Repeatedly shows stale code | Scheduler lag or network delay | Check scheduler logs; verify `ATTENDANCE_ROTATION_SECONDS`; rely on lazy rotation |
| Attendance scan | `code_mismatch` | Typed code rotated before submission | Ask students to rescan the QR |
| Attendance scan | `nonce_expired` | QR rotation lagged beyond nonce TTL | Reduce rotation interval or improve scheduler reliability |
| Attendance scan | `device_not_bound` or `device_mismatch` | Student device not registered or different device used | Register device; verify device ID |
| Attendance scan | `attendance_already_locked` | Duplicate submission | Ignore duplicate; the on-chain lock is authoritative |
| Blockchain | `blockchain_unavailable` | RPC endpoint down or misconfigured | Start local chain; verify `HARDHAT_RPC_URL` and contract address |
| Live panel | No events received | WebSocket authentication or room join failure | Verify JWT handshake and role permissions |
| Redis-dependent features | Inconsistent counters or challenges | Redis unreachable | Check Redis URL; monitor fallback warnings |

**Section sources**
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [device_credential.py:73-98](file://backend/app/services/device_credential.py#L73-L98)
- [attendance_code.py:63-88](file://backend/app/services/attendance_code.py#L63-L88)

## Conclusion
The zero-proxy security model replaces trust in a single authority with layered cryptographic and structural guarantees:

- Rotating QR nonces make captured screenshots useless after a short window.
- Deterministic numeric codes provide a usable fallback without weakening security.
- Device-bound identity verification binds attendance to a physical device and short-lived challenges.
- On-chain locking ensures one immutable PRESENT record per student and session.
- Live session management provides real-time visibility while preserving the chain as the source of truth.

For production hardening, prioritize secure secret management, robust Redis availability, strict rate limiting, comprehensive monitoring of suspicious patterns, and careful tuning of rotation intervals and blockchain RPC timeouts.

[No sources needed since this section summarizes without analyzing specific files]