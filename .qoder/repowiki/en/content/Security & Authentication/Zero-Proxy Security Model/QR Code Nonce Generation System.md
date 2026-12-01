# QR Code Nonce Generation System

<cite>
**Referenced Files in This Document**   
- [session.py](file://backend/app/models/session.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [scheduler.py](file://backend/app/scheduler.py)
- [config.py](file://backend/app/config.py)
- [test_qr_nonce.py](file://backend/test_qr_nonce.py)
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
This document explains the QR code nonce generation system that implements the zero-proxy security model for live attendance. The system prevents replay attacks by continuously rotating a secret nonce tied to each active class session. The projector displays a QR code encoding the session identifier and current nonce, while students can alternatively type a short numeric attendance code derived from the same nonce. A background job rotates expired nonces on schedule, and the QR endpoint refreshes lazily as a fallback. Timestamp-based validity windows ensure that only fresh nonces are accepted, providing strong temporal constraints against screenshot-and-replay attacks.

## Project Structure
The QR nonce system spans several backend modules:

- **Model layer**: defines the attendance session entity, nonce generation helper, and expiry logic.
- **Service layer**: derives the 6-digit numeric code from the nonce and protects against brute-force attempts.
- **API layer**: exposes session lifecycle endpoints and the projector-facing QR endpoint.
- **Scheduler layer**: runs periodic rotation and related background tasks.
- **Configuration layer**: provides rotation intervals, scheduler behavior, and other runtime parameters.
- **Test layer**: validates rotation behavior through an integration-style test.

```mermaid
graph TB
API["Flask API<br/>Session Endpoints"] --> Model["AttendanceSession Model"]
API --> Service["Attendance Code Service"]
Scheduler["Background Scheduler"] --> Model
Config["Application Configuration"] --> API
Config --> Scheduler
Test["QR Rotation Test"] --> API
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [config.py:41-55](file://backend/app/config.py#L41-L55)
- [test_qr_nonce.py:49-129](file://backend/test_qr_nonce.py#L49-L129)

**Section sources**
- [session.py:1-81](file://backend/app/models/session.py#L1-L81)
- [attendance_code.py:1-155](file://backend/app/services/attendance_code.py#L1-L155)
- [sessions.py:1-152](file://backend/app/api/sessions.py#L1-L152)
- [scheduler.py:1-85](file://backend/app/scheduler.py#L1-L85)
- [config.py:41-55](file://backend/app/config.py#L41-L55)
- [test_qr_nonce.py:49-129](file://backend/test_qr_nonce.py#L49-L129)

## Core Components
The core components are:

- **Nonce generator**: produces unpredictable nonces composed of a hex timestamp prefix and a URL-safe random suffix.
- **Attendance session model**: stores the current nonce, its expiration time, and session state.
- **Numeric attendance code service**: deterministically derives a 6-digit code from the nonce using HMAC-SHA256 and provides validation helpers with brute-force protection.
- **Session API**: starts sessions, serves the rotating QR payload, and ends sessions.
- **Background scheduler**: rotates expired nonces at configured intervals and supports related workload automation.
- **Configuration**: controls rotation interval, scheduler enablement, and other timing-related settings.

Key responsibilities:

- Generate cryptographically secure nonces.
- Bind nonces to sessions with explicit validity windows.
- Derive short numeric codes for accessibility when scanning is not possible.
- Rotate nonces automatically and lazily.
- Protect against brute-force guessing of numeric codes.
- Provide predictable rotation behavior validated by tests.

**Section sources**
- [session.py:22-81](file://backend/app/models/session.py#L22-L81)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [config.py:41-55](file://backend/app/config.py#L41-L55)

## Architecture Overview
The zero-proxy QR nonce architecture separates concerns between session state, cryptographic derivation, scheduling, and API exposure.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant API as "Session API"
participant Model as "AttendanceSession"
participant Scheduler as "Background Scheduler"
participant Client as "Projector / Scanner"
Instructor->>API : POST /api/v1/session/start
API->>Model : Create session + rotate_nonce()
Model-->>API : Session with current_nonce and expiry
API-->>Instructor : Session ID and rotation_seconds
loop Every 1-2 seconds
Client->>API : GET /api/v1/session/{id}/qr
API->>Model : Check nonce_is_expired()
alt Nonce expired
API->>Model : rotate_nonce(ttl_seconds)
end
API-->>Client : QR image, current_nonce, numeric_code, expires_at
end
Scheduler->>Model : rotate_expired_nonces() every ATTENDANCE_ROTATION_SECONDS
Model-->>Scheduler : Updated nonces for expired sessions
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [test_qr_nonce.py:93-129](file://backend/test_qr_nonce.py#L93-L129)

## Detailed Component Analysis

### Cryptographic Nonce Generation Algorithm
The nonce generation algorithm combines two parts:

- **Timestamp prefix**: a hexadecimal representation of the current Unix timestamp, making rotation windows traceable for debugging.
- **Random suffix**: a URL-safe token generated from a cryptographically secure random source, providing entropy and unpredictability.

Properties:

- **Entropy source**: uses a secure random generator suitable for cryptographic purposes.
- **Unpredictability**: the random suffix ensures that nonces cannot be guessed even if timestamps are known.
- **Traceability**: the timestamp prefix allows operators to correlate nonces with rotation windows.
- **Collision resistance**: the combination of precise timestamps and high-entropy randomness makes collisions extremely unlikely within operational timeframes.

Complexity considerations:

- Time complexity is constant per nonce generation.
- Space complexity is constant per nonce string.
- The operation is lightweight enough for frequent use during rotation and session start.

**Section sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)

### Attendance Code Lifecycle
The attendance code lifecycle covers generation, display, typing, validation, and expiration:

1. **Session creation**: a new session receives a fresh nonce and validity window.
2. **QR display**: the projector polls the QR endpoint and renders the encoded payload containing the session identifier and current nonce.
3. **Numeric code derivation**: a deterministic 6-digit code is derived from the current nonce for manual entry.
4. **Student submission**: students either scan the QR or type the numeric code.
5. **Validation**: the server verifies the nonce’s freshness and matches the submitted code against the current session code.
6. **Expiration**: once the nonce validity window passes, it must be rotated before further use.
7. **Rotation**: the background scheduler rotates expired nonces; the QR endpoint also performs lazy rotation as a fallback.
8. **Session termination**: ending a session marks it inactive so no more scans or rotations occur.

```mermaid
flowchart TD
Start(["Session Started"]) --> GenerateNonce["Generate Nonce<br/>Hex Timestamp + Random Suffix"]
GenerateNonce --> StoreSession["Store Current Nonce<br/>and Expiration Window"]
StoreSession --> DisplayQR["Display QR Payload<br/>Session ID + Nonce"]
DisplayQR --> PollQR["Projector Polls QR Endpoint"]
PollQR --> CheckExpiry{"Nonce Expired?"}
CheckExpiry --> |Yes| LazyRotate["Lazy Rotate Nonce"]
CheckExpiry --> |No| ReturnQR["Return QR Image<br/>Numeric Code<br/>Expires At"]
LazyRotate --> ReturnQR
ReturnQR --> StudentScan["Student Scans QR or Types Code"]
StudentScan --> ValidateCode["Validate Numeric Code<br/>Against Current Nonce"]
ValidateCode --> AcceptCheckIn["Accept Check-In"]
ValidateCode --> RejectInvalid["Reject Invalid or Expired"]
AcceptCheckIn --> MonitorExpiry["Monitor Expiry"]
RejectInvalid --> MonitorExpiry
MonitorExpiry --> BackgroundRotate["Background Job Rotates Expired Nonces"]
BackgroundRotate --> ContinueSession["Continue Active Session"]
ContinueSession --> EndSession["End Session"]
EndSession --> StopRotation["Stop Rotation<br/>Mark Inactive"]
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

**Section sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [session.py:49-69](file://backend/app/models/session.py#L49-L69)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)

### Rotation Scheduling Mechanisms
Rotation is handled by two complementary mechanisms:

- **Background scheduler**: runs periodically based on `ATTENDANCE_ROTATION_SECONDS`, finds all active sessions whose nonce has expired, and rotates them in a single transactional sweep.
- **Lazy QR refresh**: when the QR endpoint detects an expired nonce, it rotates it inline and commits the change. This is a fallback path that never conflicts with the scheduler because rotation only targets expired nonces.

Scheduling characteristics:

- Uses a background scheduler integrated into the Flask application process.
- Runs one instance per job with coalescing and misfire handling.
- Can be disabled for tests or scripts via configuration.
- Provides idempotent rotation: repeated calls do not cause inconsistent state.

```mermaid
flowchart TD
Tick["Scheduler Tick"] --> QueryExpired["Query Active Sessions<br/>With Expired Nonces"]
QueryExpired --> HasExpired{"Any Expired?"}
HasExpired --> |No| Idle["No Work"]
HasExpired --> |Yes| RotateEach["Rotate Each Session<br/>New Nonce + TTL"]
RotateEach --> Commit["Commit Transaction"]
Commit --> Log["Log Rotation Count"]
Log --> NextTick["Wait for Next Tick"]
Idle --> NextTick
```

**Diagram sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [config.py:41-55](file://backend/app/config.py#L41-L55)

**Section sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [sessions.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [config.py:41-55](file://backend/app/config.py#L41-L55)

### Timestamp-Based Validity Windows
Each nonce carries an explicit expiration time computed as the current time plus the configured rotation interval. Validation relies on this timestamp rather than opaque counters:

- **Generation**: sets `nonce_expires_at` to `now + ttl_seconds`.
- **Expiration check**: compares current time with stored expiration.
- **Rotation**: replaces the nonce and extends the expiration window.
- **API response**: includes `nonce_expires_at` and `rotation_seconds` so clients can render ahead of rotation.

Temporal constraints:

- Prevents reuse of old nonces after their window.
- Aligns client rendering with server-side rotation.
- Supports graceful degradation when the scheduler is delayed.

**Section sources**
- [session.py:58-69](file://backend/app/models/session.py#L58-L69)
- [sessions.py:137-152](file://backend/app/api/sessions.py#L137-L152)

### Security Properties
The nonce system provides several security properties:

- **Unpredictability**: cryptographically secure random suffix resists prediction.
- **Replay resistance**: short validity windows and rotation prevent screenshots from being reused.
- **Brute-force mitigation**: numeric codes are limited to six digits and protected by attempt counters.
- **Temporal integrity**: expiration checks ensure only fresh nonces are accepted.
- **Deterministic verification**: numeric code derivation uses HMAC-SHA256 for consistent validation without storing secrets per code.

Entropy sources:

- Secure random token generation for the nonce suffix.
- Timestamp prefix for traceability, not entropy.

Collision resistance:

- High-entropy random component reduces collision probability.
- Timestamp uniqueness within rotation windows further reduces overlap risk.

Validation logic:

- Numeric code normalization accepts both integer and string forms.
- Constant-time comparison avoids timing side channels.
- Brute-force counters track wrong attempts per student and session, with Redis-backed distributed counting and in-memory fallback.

**Section sources**
- [session.py:22-30](file://backend/app/models/session.py#L22-L30)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

### Examples of Nonce Patterns, Rotation Intervals, and Validation Logic
Examples drawn from the repository’s test and implementation behavior:

- **Rotation interval**: configured via `ATTENDANCE_ROTATION_SECONDS`; default is ten seconds.
- **Same-window stability**: polling the QR endpoint multiple times within the rotation window returns the same nonce.
- **Cross-window rotation**: polling after the rotation interval yields a different nonce.
- **Numeric code pattern**: derived from the current nonce using HMAC-SHA256 modulo one million, zero-padded to six digits.
- **Validation behavior**: invalid or expired codes increment attempt counters and may block further attempts after thresholds.

These behaviors are exercised by the QR rotation test, which:

- Starts a session.
- Polls the QR endpoint.
- Asserts nonce stability within a window.
- Asserts nonce rotation after the configured interval.

**Section sources**
- [config.py:41-44](file://backend/app/config.py#L41-L44)
- [test_qr_nonce.py:89-129](file://backend/test_qr_nonce.py#L89-L129)
- [attendance_code.py:103-107](file://backend/app/services/attendance_code.py#L103-L107)

## Dependency Analysis
The QR nonce system exhibits clear separation of concerns with controlled coupling:

- The API depends on the model for session state and on the attendance code service for numeric code derivation.
- The scheduler depends on the model to rotate expired nonces.
- Configuration drives rotation intervals and scheduler behavior.
- Tests depend on the API to validate rotation semantics.

```mermaid
graph LR
Config["Config"] --> API["Sessions API"]
Config --> Scheduler["Scheduler"]
API --> Model["AttendanceSession"]
API --> Service["Attendance Code Service"]
Scheduler --> Model
Test["QR Rotation Test"] --> API
```

**Diagram sources**
- [config.py:41-55](file://backend/app/config.py#L41-L55)
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [test_qr_nonce.py:49-129](file://backend/test_qr_nonce.py#L49-L129)

**Section sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [config.py:41-55](file://backend/app/config.py#L41-L55)
- [test_qr_nonce.py:49-129](file://backend/test_qr_nonce.py#L49-L129)

## Performance Considerations
High-frequency nonce generation and validation require careful performance planning:

- **Nonce generation cost**: constant-time operations with minimal CPU overhead; suitable for frequent rotation.
- **QR polling frequency**: clients are expected to poll every one to two seconds; responses include cache-control headers to avoid caching stale QR images.
- **Database writes**: rotation batches expired sessions and commits once per scheduler tick; lazy rotation commits only when needed.
- **Redis fallback**: wrong-code attempt counters prefer Redis for distributed safety but fall back to process memory when Redis is unavailable.
- **Storage optimization**: nonces are stored as short strings with explicit expiration timestamps; no per-code storage is required since numeric codes are derived deterministically.

Recommendations:

- Keep `ATTENDANCE_ROTATION_SECONDS` small enough to limit replay windows but large enough to reduce rotation churn.
- Ensure Redis is available in production for accurate brute-force protection across processes.
- Monitor scheduler lag and adjust misfire grace times if necessary.
- Avoid excessive QR polling beyond recommended intervals to reduce server load.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and diagnostics:

- **Nonce does not rotate**: verify that the scheduler is enabled and running at the configured interval; check logs for rotation job execution.
- **QR shows stale nonce**: confirm that the client respects `Cache-Control: no-store` and polls frequently; inspect lazy rotation logic if the scheduler is disabled.
- **Numeric code rejected repeatedly**: check brute-force counters; wrong attempts reset after configured TTLs, but repeated failures may temporarily block submissions.
- **Redis unreachable**: the system warns and falls back to in-memory counters; this weakens cross-process brute-force protection but still defends single-process attacks.
- **Session ends unexpectedly**: ending a session marks it inactive and stops rotation; verify conductor authorization and session ownership.

Operational checks:

- Inspect `ATTENDANCE_ROTATION_SECONDS` and `SCHEDULER_ENABLED`.
- Review rotation logs and error traces.
- Validate that QR responses include `nonce_expires_at` and `rotation_seconds`.
- Confirm that numeric code validation uses constant-time comparison.

**Section sources**
- [scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [sessions.py:149-152](file://backend/app/api/sessions.py#L149-L152)
- [attendance_code.py:63-101](file://backend/app/services/attendance_code.py#L63-L101)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

## Conclusion
The QR code nonce generation system implements a robust zero-proxy security model for live attendance. It combines cryptographically secure nonce generation, timestamp-based validity windows, deterministic numeric code derivation, and scheduled rotation to prevent replay attacks while remaining accessible through both QR scanning and manual code entry. The design balances security, usability, and performance, with clear extension points for configuration and monitoring. Properly tuned rotation intervals, reliable scheduler operation, and Redis-backed brute-force protection together provide strong guarantees against common threats while keeping the system practical for classroom environments.

[No sources needed since this section summarizes without analyzing specific files]