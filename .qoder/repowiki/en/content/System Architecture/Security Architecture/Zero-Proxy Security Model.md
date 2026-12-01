# Zero-Proxy Security Model

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [scheduler.py](file://backend/app/scheduler.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [session.py](file://backend/app/models/session.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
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
9. [Threat Model and Security Guarantees](#threat-model-and-security-guarantees)
10. [Conclusion](#conclusion)

## Introduction
This document explains the zero-proxy security model used by the attendance module to prevent replay attacks, enforce device-bound identity, and ensure that attendance records are immutable once anchored on-chain. The system is called “zero-proxy” because students do not submit their own signed transactions: they present a short-lived verification token, a bound device identifier, and a rotating QR nonce (or its derived numeric code), while the backend performs all blockchain interactions under a trusted role.

The core idea is layered defense:
- A rotating QR nonce makes captured screenshots or recorded videos expire quickly.
- A session-based 6-digit numeric code rotates in lockstep with the QR for accessibility.
- A short-lived JWT proves that biometric or WebAuthn verification happened immediately before check-in.
- Device binding ties the student’s phone to their account.
- On-chain locking prevents duplicate attendance for the same student and session.
- Live attendance tracking mirrors successful on-chain locks locally so instructors can watch real-time check-ins without polling the chain.

The README identifies this as Module 1: the “Zero-Proxy Attendance Engine,” combining device-bound identity with rotating QR nonces and on-chain attendance anchoring.

**Section sources**
- [README.md:10-18](file://README.md#L10-L18)

## Project Structure
The zero-proxy model spans four layers:

| Layer | Responsibility | Key files |
|---|---|---|
| Smart contract | Immutable on-chain anchor for attendance | `AttendanceLedger.sol` |
| Backend API | Session lifecycle, QR generation, identity verification, scan validation | `sessions.py`, `attendance.py` |
| Services | Nonce rotation, code derivation, live roster, blockchain client, verification tokens | `scheduler.py`, `attendance_code.py`, `live_attendance.py`, `blockchain.py`, `verification_token.py` |
| Models | Session state, check-in mirror, user roles | `session.py`, `auth.py` |

```mermaid
graph TB
Student["Student App"] --> VerifyAPI["POST /attendance/verify-identity"]
Student --> ScanAPI["POST /attendance/scan"]
Instructor["Instructor UI"] --> StartSession["POST /session/start"]
Projector["Projector UI"] --> QRPoll["GET /session/<id>/qr"]
VerifyAPI --> VerificationToken["Verification Token Service"]
ScanAPI --> CodeService["Attendance Code Service"]
ScanAPI --> BlockchainClient["Blockchain Client"]
ScanAPI --> LiveRoster["Live Attendance Service"]
StartSession --> SessionModel["AttendanceSession Model"]
QRPoll --> SessionModel
SessionModel --> Scheduler["Nonce Rotation Scheduler"]
BlockchainClient --> Ledger["AttendanceLedger Contract"]
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [AttendanceLedger.sol:76-100](file://contracts/contracts/AttendanceLedger.sol#L76-L100)

**Section sources**
- [README.md:143-244](file://README.md#L143-L244)

## Core Components
The zero-proxy model has six primary components:

1. **Rotating QR nonce**: Each active session stores a `current_nonce` and an expiry time. The background scheduler replaces expired nonces; the QR endpoint also refreshes stale nonces lazily.
2. **Numeric attendance code**: A deterministic 6-digit code derived from the current nonce using HMAC-SHA256. It allows students who cannot scan the QR to type the code.
3. **Verification token**: A short-lived JWT minted after face matching or WebAuthn verification. It proves identity but cannot be reused as a login token.
4. **Device binding**: A one-time registration of a device identifier per student. Check-in requires the submitted device to match the registered device.
5. **Scan validation pipeline**: A fixed-order sequence of checks: verification token, session and nonce/code, device match, on-chain lock.
6. **On-chain anchor**: The backend signs `lockAttendance(student_id, session_id)` only when all local checks pass. The contract enforces exactly one lock per student+session pair.

These components work together so that even if an attacker captures a QR image, it becomes useless after rotation; even if they steal a verification token, it expires quickly and is bound to a specific purpose and student; even if they guess a numeric code, brute-force attempts are rate-limited; and even if they bypass local checks, the on-chain lock prevents duplicate attendance.

**Section sources**
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [verification_token.py:1-7](file://backend/app/services/verification_token.py#L1-L7)
- [attendance.py:167-199](file://backend/app/api/attendance.py#L167-L199)
- [AttendanceLedger.sol:6-21](file://contracts/contracts/AttendanceLedger.sol#L6-L21)

## Architecture Overview
The end-to-end flow consists of two main phases: session setup and student check-in.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant Projector as "Projector UI"
participant API as "Backend API"
participant Session as "AttendanceSession"
participant Scheduler as "Nonce Scheduler"
participant Student as "Student App"
participant Identity as "Identity Verification"
participant Code as "Attendance Code"
participant Chain as "AttendanceLedger"
participant Roster as "Live Attendance"
Instructor->>API : POST /session/start
API->>Session : Create active session + rotate nonce
Projector->>API : GET /session/<id>/qr
API-->>Projector : QR image + numeric code + expiry
Scheduler->>Session : Rotate expired nonces periodically
Student->>Identity : verify-identity (face or WebAuthn)
Identity-->>Student : Short-lived verification token
Student->>API : attendance/scan (token + device + session + nonce/code)
API->>Code : Validate session + nonce or numeric code
API->>Chain : lockAttendance(student_id, session_id)
Chain-->>API : Transaction hash + block info
API->>Roster : Mirror check-in + emit event
Roster-->>Projector : Real-time attendee update
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [AttendanceLedger.sol:76-100](file://contracts/contracts/AttendanceLedger.sol#L76-L100)

## Detailed Component Analysis

### Rotating QR Nonce System
The nonce is the projector-side secret. Each `AttendanceSession` stores:
- `current_nonce`: unpredictable hex timestamp plus random suffix.
- `nonce_expires_at`: rotation window boundary.
- `is_active`: whether the session still accepts scans.
- `ended_at`: explicit closure by the conductor.

The nonce generator uses a timestamp prefix for traceability and a cryptographically random URL-safe suffix for unpredictability. Rotation extends the expiry window rather than simply replacing the value, ensuring that each rotation creates a fresh valid interval.

```mermaid
flowchart TD
Start(["Session Created"]) --> GenerateNonce["Generate nonce<br/>timestamp + random suffix"]
GenerateNonce --> SetExpiry["Set nonce_expires_at = now + rotation_seconds"]
SetExpiry --> Active{"Session active?"}
Active --> |Yes| QRDisplay["QR encodes session_id + nonce"]
Active --> |No| End(["Inactive"])
QRDisplay --> Poll["Projector polls /session/<id>/qr"]
Poll --> Stale{"Nonce expired?"}
Stale --> |Yes| LazyRotate["Lazy rotate nonce on read"]
Stale --> |No| ReturnQR["Return current QR + numeric code"]
LazyRotate --> ReturnQR
```

**Diagram sources**
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)

**Section sources**
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)

### Background Job Scheduler for Nonce Rotation
The APScheduler runs three jobs:
1. Rotate expired attendance nonces every `ATTENDANCE_ROTATION_SECONDS`.
2. Auto-flag unconducted classes every `SCHEDULER_INTERVAL_SECONDS`.
3. Generate timetable occurrences daily at 00:05 local time.

The nonce rotation job queries active sessions whose `nonce_expires_at` is in the past, calls `rotate_nonce`, commits once per batch, and swallows exceptions so transient database failures do not kill the scheduler. The lazy refresh in the QR endpoint ensures correctness even if the scheduler lags.

```mermaid
flowchart TD
Tick["Scheduler tick"] --> QueryExpired["Query active sessions<br/>with expired nonce"]
QueryExpired --> HasExpired{"Any expired?"}
HasExpired --> |No| Idle["No work"]
HasExpired --> |Yes| RotateLoop["For each expired session:<br/>rotate_nonce(now, ttl)"]
RotateLoop --> Commit["Commit changes"]
Commit --> Log["Log rotated count"]
Idle --> NextTick["Next tick"]
Log --> NextTick
```

**Diagram sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

### Session-Based Numeric Code Generation
The numeric code is a rolling 6-digit value derived deterministically from the session’s current nonce and the application secret key using HMAC-SHA256 modulo 10^6. This means:
- No extra state is needed to derive the code.
- The code rotates automatically with the nonce.
- Brute-force protection limits wrong attempts per student and per session.
- Redis-backed counters provide distributed protection across processes, falling back to process-local memory when Redis is unavailable.

```mermaid
flowchart TD
Input["Session.current_nonce + SECRET_KEY"] --> HMAC["HMAC-SHA256(nonce, secret)"]
HMAC --> Modulo["Modulo 10^6"]
Modulo --> Pad["Zero-pad to 6 digits"]
Pad --> Code["Numeric attendance code"]
Code --> Compare["Constant-time comparison during validation"]
```

**Diagram sources**
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)

**Section sources**
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

### Cryptographic Validation Processes
Validation occurs in a strict order:

1. **Verification token**: Decoded JWT must be valid, unexpired, issued for attendance verification, and belong to the authenticated student.
2. **Session and nonce/code**: The session must exist, be active, not ended, and either the scanned nonce must match exactly or the numeric code must match the current code. Expired nonces are rejected.
3. **Device match**: The submitted device ID must match the student’s registered device.
4. **On-chain lock**: The backend checks `isLocked()` and then sends `lockAttendance()`. Duplicate locks revert on-chain.

```mermaid
flowchart TD
Start(["attendance/scan request"]) --> Parse["Parse token, device, session, nonce/code"]
Parse --> TokenCheck{"Verification token valid?"}
TokenCheck --> |No| RejectToken["Reject: invalid/expired/wrong purpose"]
TokenCheck --> |Yes| SessionCheck{"Session exists + active + not ended?"}
SessionCheck --> |No| RejectSession["Reject: not found/inactive/ended"]
SessionCheck --> |Yes| CodeCheck{"Nonce matches OR code matches?"}
CodeCheck --> |No| RejectCode["Reject: mismatch/expired/rate limited"]
CodeCheck --> |Yes| DeviceCheck{"Device bound and matches?"}
DeviceCheck --> |No| RejectDevice["Reject: not bound/mismatch"]
DeviceCheck --> |Yes| ChainCheck{"Already locked on-chain?"}
ChainCheck --> |Yes| RejectDuplicate["Reject: attendance_already_locked"]
ChainCheck --> |No| Lock["Send lockAttendance transaction"]
Lock --> Mirror["Mirror locally + emit live event"]
Mirror --> Success["Return locked status + tx hash"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [verification_token.py:57-78](file://backend/app/services/verification_token.py#L57-L78)
- [attendance_code.py:128-155](file://backend/app/services/attendance_code.py#L128-L155)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Live Attendance Tracking Mechanism
After a successful on-chain lock, the backend mirrors the check-in into `AttendanceCheckIn` and emits a WebSocket event to the instructor’s live panel. The live attendance service provides:
- Idempotent check-in recording.
- Running attendee counts.
- Attendee lists ordered by check-in time.
- Conductor identification for both regular attendance sessions and workload sessions.

This design avoids requiring the instructor UI to poll the blockchain. Instead, the chain is the authoritative source of truth, while the database provides fast live updates.

```mermaid
sequenceDiagram
participant Scanner as "attendance/scan"
participant Chain as "AttendanceLedger"
participant Roster as "Live Attendance"
participant Socket as "WebSocket Emitter"
participant Panel as "Instructor Live Panel"
Scanner->>Chain : lockAttendance(student_id, session_id)
Chain-->>Scanner : tx_hash, block_number, locked_at
Scanner->>Roster : record_check_in(...)
Roster-->>Scanner : check_in row
Scanner->>Socket : emit_checked_in(session_id, payload)
Socket-->>Panel : student_checked_in event
Panel->>Panel : Update live roster
```

**Diagram sources**
- [attendance.py:337-389](file://backend/app/api/attendance.py#L337-L389)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)

**Section sources**
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)

### Session Lifecycle Management
A session begins when an authenticated faculty member starts it for a class. The system closes any previous active session for the same class, creates a new `AttendanceSession`, and rotates its first nonce. The session remains active until:
- The conductor explicitly ends it via `/session/<id>/end`.
- A newer session replaces it.
- The background auto-resolution logic closes it when the class time passes without proper resolution.

Ending a session stops nonce rotation, records `ended_at`, emits the final attendee count, and resolves the class outcome on-chain through the workload service.

```mermaid
stateDiagram-v2
[*] --> Creating : "POST /session/start"
Creating --> Active : "nonce rotated"
Active --> Active : "QR polling + nonce rotation"
Active --> Ended : "POST /session/<id>/end"
Active --> Replaced : "New session started"
Replaced --> [*]
Ended --> [*]
```

**Diagram sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [session.py:49-69](file://backend/app/models/session.py#L49-L69)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [session.py:49-69](file://backend/app/models/session.py#L49-L69)

### Security Event Monitoring
Security-relevant events include:
- Wrong attendance code attempts, tracked per student and per session.
- Verification token expiration and misuse prevention through the `purpose` claim.
- Device binding mismatches.
- On-chain lock failures, including duplicate locks and blockchain connectivity issues.
- Live attendance mirror failures, which are logged but do not break the response because the chain write already succeeded.

The error responses use structured `check` and `error` codes so developers can identify exactly which gate rejected a scan.

**Section sources**
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [verification_token.py:17-78](file://backend/app/services/verification_token.py#L17-L78)
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [attendance.py:352-377](file://backend/app/api/attendance.py#L352-L377)

## Dependency Analysis
The zero-proxy model depends on several external systems:

| Dependency | Purpose | Failure Behavior |
|---|---|---|
| Database | Stores sessions, check-ins, users, profiles | Scheduler swallows exceptions; scan validation returns structured errors |
| Redis | Distributed wrong-code attempt counters | Falls back to process-local memory with a warning |
| Blockchain RPC | Reads `isLocked()` and writes `lockAttendance()` | Returns `blockchain_unavailable`, `blockchain_not_configured`, or `blockchain_error` |
| Smart contract | Enforces no-resubmission rule | Reverts with `AttendanceAlreadyLocked` for duplicates |
| WebSocket | Pushes live check-in events | Failed emits are handled gracefully |

```mermaid
graph LR
API["Backend API"] --> DB["Database"]
API --> Redis["Redis"]
API --> Chain["Blockchain RPC"]
Chain --> Contract["AttendanceLedger.sol"]
API --> WS["WebSocket"]
WS --> UI["Instructor UI"]
```

**Diagram sources**
- [attendance_code.py:63-100](file://backend/app/services/attendance_code.py#L63-L100)
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)
- [AttendanceLedger.sol:76-100](file://contracts/contracts/AttendanceLedger.sol#L76-L100)

**Section sources**
- [attendance_code.py:63-100](file://backend/app/services/attendance_code.py#L63-L100)
- [blockchain.py:30-71](file://backend/app/services/blockchain.py#L30-L71)
- [AttendanceLedger.sol:76-100](file://contracts/contracts/AttendanceLedger.sol#L76-L100)

## Performance Considerations
- **Short rotation window**: The default nonce rotation interval is five seconds. This reduces the replay window but requires clients to poll frequently and handle expired nonces gracefully.
- **Lazy nonce refresh**: The QR endpoint rotates an expired nonce on read, preventing the background scheduler from being a single point of failure for QR freshness.
- **Chain-first design**: Attendance is anchored on-chain before mirroring locally, so the response may report server time if the mirror write fails, preserving availability at the cost of temporary UI inconsistency.
- **Idempotent operations**: Both the session end endpoint and the check-in mirror are idempotent, reducing race-condition damage.
- **Rate limiting**: Wrong code attempts are limited per student and per session, reducing brute-force risk without blocking legitimate users entirely.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

| Symptom | Likely Cause | Resolution |
|---|---|---|
| QR never changes | Scheduler disabled or lagging | Ensure `SCHEDULER_ENABLED=true`; rely on lazy refresh; check `ATTENDANCE_ROTATION_SECONDS` |
| `code_mismatch` repeatedly | Scanned code is stale | Refresh projector QR; wait for next rotation window |
| `too_many_attempts` | Too many wrong numeric code entries | Switch to QR scanning or wait for the attempt window to expire |
| `device_not_bound` | Student never registered a device | Use device registration endpoint |
| `device_mismatch` | Submitted device differs from registered device | Use the correct device or rebind through admin override |
| `attendance_already_locked` | Student already checked in | No action needed; attendance is already anchored |
| `blockchain_unavailable` | Local Hardhat node not running | Start the chain and redeploy contracts if needed |
| `blockchain_not_configured` | Missing contract address or artifact | Run deployment scripts and configure `.env` |

**Section sources**
- [README.md:216-244](file://README.md#L216-L244)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [blockchain.py:21-71](file://backend/app/services/blockchain.py#L21-L71)
- [blockchain.py:112-139](file://backend/app/services/blockchain.py#L112-L139)

## Threat Model and Security Guarantees

### Threats Mitigated
| Threat | Mitigation |
|---|---|
| Replay of captured QR images | Rotating nonce with short TTL; expired nonces rejected |
| Replay of recorded video QR stream | Frequent rotation and nonce expiry validation |
| Guessing numeric code | HMAC-derived code + brute-force rate limits |
| Using a stolen verification token | Short lifetime, purpose claim, subject binding |
| Attacking from an unregistered device | One-time device binding enforced at scan |
| Duplicate attendance submission | On-chain `AttendanceAlreadyLocked` guard |
| Tampering with attendance records | Immutable on-chain lock; local mirror is secondary |
| Instructor UI missing live data | WebSocket events + fallback attendee list |
| Scheduler failure causing stale QR | Lazy nonce refresh on QR endpoint |
| Redis outage weakening brute-force protection | Fallback to process-local counters |

### Security Guarantees
- **Immutability**: Once `lockAttendance` succeeds, the student+session pair is permanently marked present on-chain.
- **Uniqueness**: The contract rejects duplicate locks for the same student and session.
- **Freshness**: QR nonces and verification tokens have bounded lifetimes.
- **Binding**: Students must prove identity and present a registered device.
- **Confidentiality of session secret**: The nonce is generated server-side and only exposed briefly through the projected QR.
- **Auditability**: Successful locks produce on-chain transactions; local mirrors record method and device verification status.

### Limitations and Assumptions
- The backend signer holds `BACKEND_ROLE`; compromising that key compromises the integrity of attendance anchoring.
- Face matching in the demo uses a simplified embedder; production should use a strong biometric provider and appropriate thresholds.
- WebAuthn verification is currently a stub in the codebase.
- Device rebinding is described as a placeholder in the documentation.
- The model assumes the blockchain RPC and smart contract deployment are correctly configured.

**Section sources**
- [AttendanceLedger.sol:6-21](file://contracts/contracts/AttendanceLedger.sol#L6-L21)
- [AttendanceLedger.sol:76-100](file://contracts/contracts/AttendanceLedger.sol#L76-L100)
- [README.md:241-244](file://README.md#L241-L244)
- [verification_token.py:1-7](file://backend/app/services/verification_token.py#L1-L7)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)

## Conclusion
The zero-proxy security model combines short-lived cryptographic secrets, device binding, identity verification, and on-chain immutability to create a robust attendance system. The rotating QR nonce prevents replay attacks, the numeric code provides accessible fallback authentication, the verification token binds identity to a narrow time window, and the blockchain enforces the strongest guarantee: one attendance record per student per session.

The architecture intentionally separates concerns:
- The smart contract owns the final truth.
- The backend enforces policy and handles complex validation.
- The scheduler maintains freshness.
- The live attendance service provides responsive UX.
- The models represent persistent state clearly.

For production hardening, focus on securing the backend signer, strengthening biometric verification, completing the WebAuthn implementation, adding authenticated admin controls for device rebinding, and monitoring scheduler health, Redis connectivity, and blockchain RPC availability.

[No sources needed since this section summarizes without analyzing specific files]