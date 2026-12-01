# Attendance Management API

<cite>
**Referenced Files in This Document**
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [errors.py](file://backend/app/api/errors.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [sockets.py](file://backend/app/sockets.py)
- [session.py](file://backend/app/models/session.py)
- [student.py](file://backend/app/models/student.py)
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
This document specifies the attendance management API implemented by the backend. It covers:
- Live session lifecycle management for instructors.
- Rotating QR code and numeric code generation.
- Student check-in with identity verification, device binding, nonce validation, and on-chain locking.
- Real-time attendance tracking via WebSocket events.
- Security measures including short-lived verification tokens, rotating nonces, replay prevention, device binding, and face recognition integration.

The API is organized under a versioned Flask blueprint and uses a combination of REST endpoints, background rotation, Redis-backed rate limiting, and Socket.IO for live updates.

## Project Structure
The attendance system spans API routes, services, models, and real-time transport:
- API routes define HTTP endpoints for session management and student check-ins.
- Services implement business logic such as code derivation, token minting, blockchain anchoring, and live roster management.
- Models represent sessions, check-ins, and student records.
- Sockets provide authenticated WebSocket rooms per session.

```mermaid
graph TB
subgraph "API Layer"
A["POST /api/v1/session/start"]
B["GET /api/v1/session/{id}/qr"]
C["POST /api/v1/session/{id}/end"]
D["GET /api/v1/session/{id}/attendees"]
E["POST /api/v1/attendance/verify-identity"]
F["POST /api/v1/attendance/scan"]
end
subgraph "Services"
S1["Attendance Code Service"]
S2["Verification Token Service"]
S3["Blockchain Client"]
S4["Live Attendance Service"]
end
subgraph "Data & Transport"
M1["AttendanceSession Model"]
M2["AttendanceCheckIn Model"]
W["WebSocket Rooms"]
end
A --> M1
B --> M1
C --> M1
D --> S4
E --> S2
F --> S1
F --> S2
F --> S3
F --> S4
S4 --> W
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [sockets.py:44-167](file://backend/app/sockets.py#L44-L167)

**Section sources**
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)

## Core Components
- Session management endpoints allow an instructor to start, poll QR codes, end, and list attendees.
- Identity verification endpoint issues a short-lived JWT used only for attendance check-in.
- Check-in endpoint validates identity, session nonce/code, device binding, and anchors attendance on-chain.
- Live attendance service mirrors on-chain locks locally and emits real-time events.
- WebSocket layer authenticates connections and manages per-session rooms.

Key responsibilities:
- Rotating nonce generation and expiration handling.
- Deterministic 6-digit code derivation from the current nonce.
- Brute-force protection using Redis or in-memory counters.
- Device-bound identity enforcement.
- Idempotent on-chain lock checks and local mirror writes.

**Section sources**
- [sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [attendance_code.py:103-231](file://backend/app/services/attendance_code.py#L103-L231)
- [live_attendance.py:36-123](file://backend/app/services/live_attendance.py#L36-L123)
- [sockets.py:44-167](file://backend/app/sockets.py#L44-L167)

## Architecture Overview
The attendance flow combines secure client-side scanning with server-side verification and immutable anchoring:

```mermaid
sequenceDiagram
participant Instructor as "Instructor UI"
participant API as "Flask API"
participant Session as "AttendanceSession"
participant Code as "AttendanceCode Service"
participant Verify as "VerificationToken Service"
participant Chain as "Blockchain Client"
participant Live as "Live Attendance Service"
participant WS as "WebSocket Room"
Instructor->>API : POST /session/start
API->>Session : Create + rotate_nonce()
API-->>Instructor : {session, qr_poll_url, rotation_seconds}
loop Every 1-2s
Instructor->>API : GET /session/{id}/qr
API->>Session : refresh_if_stale()
API->>Code : current_code(session)
API-->>Instructor : {qr_image, numeric_code, nonce_expires_at}
end
participant Student as "Student App"
Student->>API : POST /attendance/verify-identity
API->>Verify : mint(token, purpose="attendance_verification")
API-->>Student : {verification_token, expires_in}
Student->>API : POST /attendance/scan
API->>Verify : verify(token)
API->>Code : validate nonce/code + brute-force guard
API->>Chain : is_locked() then lockAttendance()
Chain-->>API : {transaction_hash, block_number, locked_at}
API->>Live : record_check_in()
Live-->>WS : emit "student_checked_in"
WS-->>Instructor : live update
API-->>Student : {status : "locked", checked_in_at, ...}
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Session Lifecycle Endpoints

#### Start Session
- Method: `POST`
- URL: `/api/v1/session/start`
- Authorization: Faculty role required.
- Request body:
  - `class_id`: positive integer representing a `ScheduledClass.id`.
- Behavior:
  - Validates ownership and schedule gate.
  - Deactivates any existing active session for the same class.
  - Creates a new `AttendanceSession`, rotates nonce with configured TTL.
- Success response (201):
  - `session`: object with session metadata.
  - `qr_poll_url`: `/api/v1/session/{id}/qr`.
  - `rotation_seconds`: configured rotation interval.
- Errors:
  - Missing or invalid `class_id`.
  - Class not found.
  - Not the professor of the class.
  - Schedule gate denial.

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)

#### Get Session QR
- Method: `GET`
- URL: `/api/v1/session/{session_id}/qr`
- Authorization: Faculty role required.
- Response fields:
  - `session_id`, `class_id`, `current_nonce`, `numeric_code`.
  - `nonce_expires_at`, `server_time`, `rotation_seconds`.
  - `qr_image`: base64 PNG data URI encoding compact JSON payload `{session_id, nonce}`.
- Headers:
  - `Cache-Control: no-store, max-age=0` to prevent caching of rotating QR.
- Behavior:
  - Returns 404 if session does not exist.
  - Returns 409 if session is inactive (replaced or ended).
  - Lazily rotates nonce if expired.
- Polling guidance:
  - Clients should poll every 1–2 seconds and swap the displayed image when the nonce changes.

**Section sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance_code.py:110-113](file://backend/app/services/attendance_code.py#L110-L113)

#### End Session
- Method: `POST`
- URL: `/api/v1/session/{session_id}/end`
- Authorization: Faculty role required; must be the session conductor.
- Behavior:
  - Marks session ended; prevents further scans and nonce rotation.
  - Emits `session_ended` event to watchers.
  - Resolves workload outcome (e.g., conducted or zero-students) and persists.
- Success response:
  - `session`, `count`, `ended_at`.
- Errors:
  - Session not found.
  - Not the session conductor.
  - Workload resolution error.

**Section sources**
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [live_attendance.py:36-56](file://backend/app/services/live_attendance.py#L36-L56)

#### List Attendees
- Method: `GET`
- URL: `/api/v1/session/{session_id}/attendees`
- Authorization: Faculty conducting the session, HOD, or ADMIN.
- Response:
  - `session_id`, `is_active`, `count`, `attendees` array.
  - Each attendee entry includes student identifiers, names, roll numbers, timestamps, and running count.
- Use cases:
  - Initial page load and reconnection after socket disconnect.

**Section sources**
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)
- [live_attendance.py:111-123](file://backend/app/services/live_attendance.py#L111-L123)

### Identity Verification Endpoint

#### Verify Identity
- Method: `POST`
- URL: `/api/v1/attendance/verify-identity`
- Authorization: Student role required.
- Request body (choose one modality):
  - Face: `face_image` as base64-encoded image.
  - WebAuthn stub: `device_id` and `webauthn_assertion`.
- Behavior:
  - For face modality:
    - Embeds the submitted face image.
    - Compares against stored embedding using cosine similarity.
    - If similarity meets threshold, mints a short-lived JWT with purpose `attendance_verification`.
  - For WebAuthn modality:
    - Verifies assertion and mints a device-bound token including `device_id`.
- Success response:
  - `verification_token`, `method`, `expires_at`, `expires_in`.
  - For face: also returns `similarity` and `threshold`.
- Errors:
  - Missing fields.
  - Student not found.
  - Face not enrolled.
  - Provider mismatch.
  - Identity verification failed below threshold.
  - WebAuthn errors.

Security notes:
- The returned token is short-lived and purpose-restricted to attendance verification.
- It cannot be reused as a login token due to purpose claim validation.

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

### Check-In Endpoint

#### Scan Attendance
- Method: `POST`
- URL: `/api/v1/attendance/scan`
- Authorization: Student role required.
- Request body options:
  - QR path: `verification_token`, `device_id`, `session_id`, `nonce`.
  - Numeric code path: `verification_token`, `device_id`, optional `session_id`, `numeric_code`.
- Validation order:
  1. Verification token validity and subject match.
  2. Session existence/activity and nonce/code matching with expiry checks.
     - Code-only mode resolves session by current code; ambiguous or wrong codes are handled with specific errors and rate limits.
  3. Device binding: student’s registered device must match request `device_id`.
  4. On-chain lock: pre-check `isLocked`, then call `lockAttendance`.
- Success response:
  - `status`, `student_id`, `session_id`, `transaction_hash`, `block_number`, `locked_at`, `checked_in_at`, `signer`.
- Local mirroring and live update:
  - After successful on-chain lock, the backend mirrors the check-in locally and emits a `student_checked_in` event to the session room.
  - If mirroring fails, the transaction remains anchored; the response reports server time as `checked_in_at`.

Error categories:
- Missing or conflicting fields.
- Invalid or mismatched verification token.
- Session not found, ended, or inactive.
- Nonce mismatch or expiration.
- Code mismatch, ambiguous code, or too many attempts.
- Device not bound or mismatch.
- Already locked on-chain or blockchain error.

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-231](file://backend/app/services/attendance_code.py#L103-L231)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [live_attendance.py:58-108](file://backend/app/services/live_attendance.py#L58-L108)

### Real-Time Attendance Tracking

#### WebSocket Events
- Connection handshake:
  - Requires valid API JWT in connect auth payload.
  - Unauthenticated sockets are refused.
- Join session:
  - Allowed for the session conductor (faculty) and observers (HOD, ADMIN).
  - Returns `joined` event with session metadata and initial count.
  - Refused joins return `join_error` with structured error details.
- Live events:
  - `student_checked_in`: emitted when a student successfully checks in.
  - `session_ended`: emitted when the conductor ends the session.
- Room model:
  - One room per session named `session:{id}`.

Access control:
- Role-based authorization enforced at connection and join time.
- Conductor identity resolved through live attendance service.

**Section sources**
- [sockets.py:44-167](file://backend/app/sockets.py#L44-L167)
- [live_attendance.py:36-56](file://backend/app/services/live_attendance.py#L36-L56)

### Data Models

#### AttendanceSession
- Fields:
  - `id`, `class_id`, `start_time`, `current_nonce`, `nonce_expires_at`, `is_active`, `ended_at`.
- Methods:
  - `end()`: marks session ended and stops rotation.
  - `rotate_nonce(now, ttl_seconds)`: generates a fresh nonce and sets expiry.
  - `nonce_is_expired(now)`: checks nonce lifetime.
  - `to_dict()`: serializes session state.

Nonce security:
- Nonce includes timestamp prefix and random suffix for traceability and unpredictability.
- Rotation is driven by background scheduler and lazily refreshed by QR polling.

**Section sources**
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)

#### AttendanceCheckIn
- Fields:
  - `id`, `session_id`, `student_id`, `checked_in_at`, `onchain_tx_hash`, `method`, `device_verified`.
- Constraints:
  - Unique constraint per `(session_id, student_id)` ensures idempotency.
  - Method restricted to `qr` or `numeric_code`.

Local mirror:
- Written after successful on-chain lock to support fast live panel rendering.

**Section sources**
- [session.py:84-134](file://backend/app/models/session.py#L84-L134)

#### Student
- Fields:
  - `id`, `name`, `device_id`, `device_secret`, `face_embedding`, `periocular_embedding`.
- Security:
  - Device binding enforces that check-ins originate from the registered device.
  - Face embedding supports biometric verification without exposing raw vectors.

**Section sources**
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

## Dependency Analysis

```mermaid
graph LR
API_Attendance["attendance.py"] --> SVC_Verify["verification_token.py"]
API_Attendance --> SVC_Code["attendance_code.py"]
API_Attendance --> SVC_Blockchain["blockchain.py"]
API_Attendance --> SVC_Live["live_attendance.py"]
API_Sessions["sessions.py"] --> SVC_Live
API_Sessions --> SVC_Code
API_Sessions --> Models_Session["session.py"]
API_Attendance --> Models_Session
API_Attendance --> Models_Student["student.py"]
Sockets["sockets.py"] --> SVC_Live
```

**Diagram sources**
- [attendance.py:1-389](file://backend/app/api/attendance.py#L1-L389)
- [sessions.py:1-235](file://backend/app/api/sessions.py#L1-L235)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_code.py:1-231](file://backend/app/services/attendance_code.py#L1-L231)
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

**Section sources**
- [attendance.py:1-389](file://backend/app/api/attendance.py#L1-L389)
- [sessions.py:1-235](file://backend/app/api/sessions.py#L1-L235)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

## Performance Considerations
- QR polling:
  - Responses include `Cache-Control: no-store`; clients should poll every 1–2 seconds and avoid heavy caching.
  - Lazy nonce refresh avoids unnecessary writes while ensuring freshness.
- Rate limiting:
  - Wrong code attempts are limited per student and per session using Redis with fallback to in-memory counters.
  - Code-only attempts have a shorter TTL window to mitigate guessing across multiple sessions.
- Blockchain calls:
  - Pre-check `isLocked()` reduces redundant transactions.
  - Transaction signing and waiting for receipts can be slow; responses remain robust even if local mirroring fails.
- WebSocket emissions:
  - Emit helpers swallow exceptions to ensure check-in success is unaffected by transport failures.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

Common error patterns and resolutions:
- Missing or conflicting fields in check-in:
  - Ensure either `nonce` or `numeric_code` is provided, not both.
  - Include `verification_token`, `device_id`, and `session_id` where required.
- Verification token issues:
  - Re-run identity verification if the token expired or was issued for another purpose.
  - Confirm the token subject matches the authenticated student.
- Session and nonce problems:
  - If the session is inactive or ended, start a new session.
  - If nonce expired or code mismatch occurs, rescan the latest QR or wait for rotation.
- Device binding errors:
  - Register and bind the correct device before attempting check-in.
  - Ensure the device ID sent matches the student’s registered device.
- Blockchain errors:
  - If already locked, the check-in is effectively complete; retry may succeed with mirrored local data.
  - If node unavailable or contract not configured, verify RPC and deployment artifacts.

Error response shape:
- All API errors use a consistent structure:
  - `error`: machine-readable code.
  - `check`: validation stage or endpoint phase.
  - `message`: human-readable explanation.
  - Optional details like `similarity`, `threshold`, etc.

**Section sources**
- [errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [blockchain.py:21-139](file://backend/app/services/blockchain.py#L21-L139)

## Conclusion
The attendance management API provides a secure, auditable, and real-time workflow:
- Instructors manage sessions and receive rotating QR codes and numeric codes.
- Students authenticate via face recognition or device-bound mechanisms and submit short-lived verification tokens.
- Check-ins enforce strict validation, device binding, and on-chain anchoring to prevent replay and duplication.
- Live panels consume WebSocket events to display up-to-the-second attendance rosters.

For production hardening:
- Enforce strong secrets for HMAC and JWT.
- Monitor Redis availability and handle fallback gracefully.
- Tune rotation intervals and thresholds based on classroom dynamics.
- Audit blockchain connectivity and contract configuration continuously.

[No sources needed since this section summarizes without analyzing specific files]