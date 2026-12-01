# Attendance Management API

<cite>
**Referenced Files in This Document**
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [sockets.py](file://backend/app/sockets.py)
- [README.md](file://README.md)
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
This document provides detailed API documentation for the attendance management system, focusing on:
- Session lifecycle management endpoints for instructors.
- QR code generation and rotation for classroom projection.
- Student check-in processing with identity verification, device binding, rotating nonces, and on-chain locking.
- Real-time attendance tracking through WebSocket events.
- The zero-proxy security model, including rotating nonce generation, replay attack prevention, and endpoint-level validation.

The backend is a Flask application exposing versioned REST endpoints under `/api/v1`, backed by a relational database, optional Redis for rate limiting, and a blockchain contract for immutable attendance anchoring. A background scheduler rotates session nonces, while lazy refresh ensures stale nonces are updated when needed.

## Project Structure
The attendance-related functionality is split across API routes, services, and real-time event handling:
- `backend/app/api/attendance.py` implements student-facing identity verification and check-in scanning.
- `backend/app/api/sessions.py` implements instructor-facing session creation, QR polling, session ending, and attendee listing.
- `backend/app/services/attendance_code.py` derives and validates the 6-digit numeric code from the current nonce and protects against brute-force attempts.
- `backend/app/services/live_attendance.py` mirrors on-chain check-ins locally and builds payloads for live panel updates.
- `backend/app/sockets.py` manages WebSocket connections, room-based session rooms, and event emission.

```mermaid
graph TB
Client["Client App<br/>Student or Instructor UI"] --> API["Flask API<br/>/api/v1/*"]
API --> SessionsAPI["Session Endpoints<br/>start / qr / end / attendees"]
API --> AttendanceAPI["Attendance Endpoints<br/>verify-identity / scan"]
AttendanceAPI --> CodeService["Attendance Code Service<br/>derive_code / sessions_showing"]
AttendanceAPI --> LiveService["Live Attendance Service<br/>record_check_in / attendees"]
AttendanceAPI --> Blockchain["Blockchain Layer<br/>lockAttendance / isLocked"]
LiveService --> DB["Database<br/>AttendanceCheckIn / AttendanceSession"]
SessionsAPI --> DB
AttendanceAPI --> Sockets["WebSocket Manager<br/>emit_checked_in / emit_session_ended"]
Sockets --> Watchers["Instructor Panel<br/>Room: session:<id>"]
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

**Section sources**
- [README.md:143-244](file://README.md#L143-L244)

## Core Components
- **Session Lifecycle Management**: Instructors start a session for a class, receive a session identifier and QR poll URL, and can end the session to stop scans and rotations.
- **QR Code Generation and Rotation**: Each active session has a rotating nonce; the QR payload includes the session ID and current nonce, with a derived 6-digit numeric code for manual entry.
- **Student Check-In Processing**: Students verify their identity via face recognition or WebAuthn stub, bind a device, and submit a verification token along with a scanned nonce or typed numeric code. The system validates checks in order and locks attendance on-chain.
- **Real-Time Attendance Tracking**: WebSocket events notify connected instructor panels when students check in or when a session ends.

**Section sources**
- [sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

## Architecture Overview
The attendance system follows a zero-proxy security model where:
- Identity verification produces a short-lived JWT used only for check-in.
- Device binding ensures the check-in originates from an authorized device.
- Rotating nonces prevent replay attacks by invalidating old QR codes.
- On-chain locking provides immutable evidence of attendance.
- Real-time updates keep instructor dashboards synchronized.

```mermaid
sequenceDiagram
participant Instructor as "Instructor"
participant Projector as "Projector UI"
participant API as "Flask API"
participant Scheduler as "Nonce Scheduler"
participant Student as "Student App"
participant Blockchain as "Blockchain Contract"
participant WS as "WebSocket Server"
Instructor->>API : POST /api/v1/session/start
API-->>Instructor : {session_id, qr_poll_url}
Projector->>API : GET /api/v1/session/{id}/qr (poll)
API-->>Projector : {qr_image, numeric_code, nonce_expires_at}
Scheduler->>API : Rotate nonce (background)
Student->>API : POST /api/v1/attendance/verify-identity
API-->>Student : {verification_token}
Student->>API : POST /api/v1/attendance/scan
API->>Blockchain : lockAttendance()
Blockchain-->>API : {transaction_hash, block_number}
API->>WS : emit_checked_in(session_id, payload)
WS-->>Instructor : "student_checked_in" event
```

**Diagram sources**
- [sessions.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Session Lifecycle Management
Endpoints:
- `POST /api/v1/session/start`: Starts a new session for a class, closes any previous active session, and generates a rotating nonce.
- `GET /api/v1/session/{id}/qr`: Returns the current QR image and numeric code for the session, with cache-busting headers.
- `POST /api/v1/session/{id}/end`: Ends the session, stops rotations, emits a session-ended event, and resolves workload outcomes.
- `GET /api/v1/session/{id}/attendees`: Lists all check-ins for a session, ordered by time.

Key behaviors:
- Only authenticated faculty can start or end sessions.
- QR responses include expiration times and rotation intervals to guide client polling.
- Ending a session is idempotent and triggers workload resolution logic.

**Section sources**
- [sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)

### QR Code Generation and Rotation
The QR code encodes a compact JSON payload containing the session ID and current nonce. The same nonce is used to derive a 6-digit numeric code for manual entry. Rotation occurs:
- Periodically via a background scheduler.
- Lazily when the QR endpoint detects an expired nonce.

Security considerations:
- Nonces are time-bound and randomized to prevent replay.
- Clients must re-render the QR before expiration using the provided `nonce_expires_at`.

**Section sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance_code.py:103-113](file://backend/app/services/attendance_code.py#L103-L113)

### Student Check-In Processing
The check-in flow involves two main endpoints:
- `POST /api/v1/attendance/verify-identity`: Verifies student identity via face recognition or WebAuthn stub and returns a short-lived verification token.
- `POST /api/v1/attendance/scan`: Validates the verification token, session nonce or numeric code, device binding, and on-chain lock status before recording attendance.

Validation order:
1. Verification token validity and subject match.
2. Session existence, activity, and nonce/code match.
3. Device binding verification.
4. On-chain lock uniqueness.

Error responses include structured error codes indicating which validation step failed.

**Section sources**
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)

### Real-Time Attendance Tracking
WebSocket events provide live updates to instructor panels:
- `connect`: Requires a valid JWT in the handshake.
- `join_session`: Authorizes observers (faculty conducting the session, HOD, ADMIN) to join a session room.
- Events: `student_checked_in` and `session_ended` are emitted to the appropriate session room.

Access control:
- Unauthenticated sockets are rejected at connection time.
- Join permissions are enforced based on user role and session conductorship.

**Section sources**
- [sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

## Dependency Analysis
The attendance system components have clear dependencies:
- API routes depend on services for business logic.
- Services interact with the database and external systems (blockchain, Redis).
- WebSocket handlers coordinate with live attendance services for event emission.

```mermaid
graph LR
AttendanceAPI["attendance.py"] --> AttendanceCode["attendance_code.py"]
AttendanceAPI --> LiveAttendance["live_attendance.py"]
AttendanceAPI --> Sockets["sockets.py"]
SessionsAPI["sessions.py"] --> LiveAttendance
SessionsAPI --> Sockets
AttendanceCode --> Database["Database"]
LiveAttendance --> Database
Sockets --> Database
```

**Diagram sources**
- [attendance.py:16-27](file://backend/app/api/attendance.py#L16-L27)
- [sessions.py:25-34](file://backend/app/api/sessions.py#L25-L34)
- [attendance_code.py:29-30](file://backend/app/services/attendance_code.py#L29-L30)
- [live_attendance.py:21-30](file://backend/app/services/live_attendance.py#L21-L30)
- [sockets.py:31-33](file://backend/app/sockets.py#L31-L33)

**Section sources**
- [attendance.py:16-27](file://backend/app/api/attendance.py#L16-L27)
- [sessions.py:25-34](file://backend/app/api/sessions.py#L25-L34)

## Performance Considerations
- QR polling should occur every 1-2 seconds to stay synchronized with nonce rotations.
- Redis-backed rate limiting prevents brute-force attacks on numeric code entry.
- Background nonce rotation reduces server load during peak polling periods.
- WebSocket emissions are designed to be non-blocking to avoid impacting check-in performance.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- **QR not updating**: Ensure the projector is polling the QR endpoint frequently and that the session is still active.
- **Check-in fails with nonce mismatch**: Rescan the QR code as it may have rotated.
- **Device mismatch errors**: Verify that the device ID matches the one registered to the student account.
- **On-chain lock failures**: Check blockchain connectivity and signer configuration.
- **WebSocket connection refused**: Ensure the client sends a valid JWT in the connect handshake.

**Section sources**
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)

## Conclusion
The attendance management API provides a secure, real-time system for managing classroom attendance through rotating QR codes, device-bound identity verification, and on-chain anchoring. The zero-proxy security model ensures that each check-in is validated against multiple criteria, preventing replay attacks and unauthorized access. The WebSocket integration enables live updates for instructors, while the modular architecture supports scalability and maintainability.

[No sources needed since this section summarizes without analyzing specific files]