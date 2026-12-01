# Backend API Documentation

<cite>
**Referenced Files in This Document**
- [app/__init__.py](file://backend/app/__init__.py)
- [app/api/auth.py](file://backend/app/api/auth.py)
- [app/api/attendance.py](file://backend/app/api/attendance.py)
- [app/api/sessions.py](file://backend/app/api/sessions.py)
- [app/api/faculty.py](file://backend/app/api/faculty.py)
- [app/api/timetable.py](file://backend/app/api/timetable.py)
- [app/api/admin.py](file://backend/app/api/admin.py)
- [app/api/records.py](file://backend/app/api/records.py)
- [app/api/grades.py](file://backend/app/api/grades.py)
- [app/api/ipfs.py](file://backend/app/api/ipfs.py)
- [app/api/students.py](file://backend/app/api/students.py)
- [app/api/attendance_export.py](file://backend/app/api/attendance_export.py)
- [app/api/attendance_portal.py](file://backend/app/api/attendance_portal.py)
- [app/api/governance.py](file://backend/app/api/governance.py)
- [app/api/errors.py](file://backend/app/api/errors.py)
- [app/sockets.py](file://backend/app/sockets.py)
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
This document specifies the Flask backend REST and WebSocket APIs for EduLedger. It covers authentication, attendance verification and scanning, live session management, faculty workload operations, timetable administration, academic record proposals and grade corrections, IPFS evidence uploads, student device enrollment, administrative overrides, governance bootstrap, and attendance reporting.

All endpoints are mounted under the versioned base path `/api/v1`. Responses use a consistent error envelope with `error`, `check`, and `message` fields. Authentication is JWT-based using HS256 tokens; some routes additionally enforce role checks. Real-time updates for live sessions are delivered over Socket.IO rooms named `session:<id>`.

## Project Structure
The backend is organized by feature blueprints under `backend/app/api`:
- Authentication and identity: `auth.py`, `students.py`
- Attendance engine: `attendance.py`, `sessions.py`
- Faculty workload ledger: `faculty.py`
- Timetable and master data: `timetable.py`
- Academic records and grades: `records.py`, `grades.py`
- Administrative and governance: `admin.py`, `governance.py`
- Evidence storage: `ipfs.py`
- Reporting and exports: `attendance_export.py`, `attendance_portal.py`
- Shared utilities: `errors.py`
- Application factory and WebSocket layer: `__init__.py`, `sockets.py`

```mermaid
graph TB
Client["Client App"] --> API["Flask API Blueprint /api/v1"]
API --> Auth["Authentication"]
API --> Attendance["Attendance Engine"]
API --> Sessions["Live Sessions"]
API --> Faculty["Faculty Workload"]
API --> Timetable["Timetable & Master Data"]
API --> Records["Record Proposals"]
API --> Grades["Grade Corrections"]
API --> Admin["Admin Overrides"]
API --> Governance["Governance Bootstrap"]
API --> IPFS["IPFS Uploads"]
API --> Export["Exports & Portal"]
Attendance --> Blockchain["On-chain Attendance Ledger"]
Faculty --> Blockchain
Records --> AuditTrail["On-chain Audit Trail"]
Grades --> AuditTrail
Sessions --> Sockets["WebSocket Live Events"]
```

**Diagram sources**
- [app/__init__.py:63-84](file://backend/app/__init__.py#L63-L84)
- [app/api/auth.py:78-592](file://backend/app/api/auth.py#L78-L592)
- [app/api/attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [app/api/sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [app/api/faculty.py:138-672](file://backend/app/api/faculty.py#L138-L672)
- [app/api/timetable.py:79-800](file://backend/app/api/timetable.py#L79-L800)
- [app/api/records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [app/api/grades.py:112-456](file://backend/app/api/grades.py#L112-L456)
- [app/api/admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [app/api/governance.py:42-200](file://backend/app/api/governance.py#L42-L200)
- [app/api/ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [app/api/attendance_export.py:27-136](file://backend/app/api/attendance_export.py#L27-L136)
- [app/api/attendance_portal.py:81-108](file://backend/app/api/attendance_portal.py#L81-L108)
- [app/sockets.py:74-166](file://backend/app/sockets.py#L74-L166)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

## Core Components
- Versioning strategy: All REST endpoints are under `/api/v1`. The application exposes a single blueprint registered at app startup.
- Authentication model:
  - Login returns an HS256 JWT valid for 8 hours.
  - Protected routes require a Bearer token and may restrict roles (STUDENT, FACULTY, HOD, ADMIN).
  - Some bootstrap endpoints are intentionally public before any admin exists.
- Error model: Every error response includes `error`, `check`, and `message`; additional details may be included per endpoint.
- Real-time layer: Socket.IO events are scoped to one room per active session.

**Section sources**
- [app/__init__.py:63-84](file://backend/app/__init__.py#L63-L84)
- [app/api/auth.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [app/sockets.py:74-166](file://backend/app/sockets.py#L74-L166)

## Architecture Overview
The system combines:
- REST endpoints for user lifecycle, attendance, scheduling, academic records, and administration.
- A blockchain-backed attendance and audit trail layer for tamper-evident anchoring.
- A real-time WebSocket layer for live session monitoring.
- IPFS for evidence pinning used by academic record changes.

```mermaid
sequenceDiagram
participant Student as "Student Client"
participant API as "Flask API /api/v1"
participant DB as "Database"
participant Chain as "Blockchain Service"
participant WS as "WebSocket Layer"
Student->>API : POST /auth/login
API-->>Student : {token, user}
Student->>API : POST /attendance/verify-identity
API->>DB : Load student embedding
API-->>Student : {verification_token, expires_in}
Student->>API : POST /attendance/scan
API->>Chain : lockAttendance(student_id, session_id)
Chain-->>API : {transaction_hash, block_number}
API->>WS : Emit "student_checked_in"
API-->>Student : {status : locked, checked_in_at}
```

**Diagram sources**
- [app/api/auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [app/api/attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [app/sockets.py:146-166](file://backend/app/sockets.py#L146-L166)

## Detailed Component Analysis

### Authentication and Identity
Endpoints:
- `POST /api/v1/auth/register/hod`
  - Role: None (whitelist-gated)
  - Request body: `employee_id`, `department`, `full_name`, `email`, `password`
  - Success: 201 with `message`, `user`, `verified`, `profile_cid`
  - Errors: 400 missing fields, 403 not whitelisted, 409 email already registered
- `POST /api/v1/auth/register/faculty`
  - Role: None
  - Request body: `employee_id`, `full_name`, `department`, `email`, `password`
  - Success: 201 with `message`, `user`, `profile`, `profile_cid`
  - Errors: 400 invalid domain or missing fields, 409 duplicate employee_id/email
- `POST /api/v1/auth/register/student`
  - Role: None (legacy open registration disabled by default)
  - Request body: `full_name`, `roll_number`, `batch`, `department`, `email`, `password`
  - Success: 201 with `message`, `user`, `profile`, `profile_cid`
  - Errors: 400 invalid domain or missing fields, 409 duplicate roll_number/email
- Directory-gated student registration:
  - `POST /api/v1/auth/register/student/start`
    - Body: `roll_number`
    - Returns code TTL and message
  - `POST /api/v1/auth/register/student/verify`
    - Body: `roll_number`, `code`, `password`
    - Success: 201 login payload including JWT
  - `GET /api/v1/auth/register/student/dev-code/<roll_number>`
    - Development-only when enabled
- `POST /api/v1/auth/login`
  - Body: `email`, `password`
  - Success: 200 with `message`, `token`, `user`, `expiresIn`
  - Errors: 400 missing fields, 401 invalid credentials, 403 account disabled
- `GET /api/v1/auth/me`
  - Requires: Bearer JWT
  - Success: 200 with `user`, optional `profile`, `profile_cid`, optional `section`

Example calls:
- Register faculty
  - Request: `POST /api/v1/auth/register/faculty` with JSON `{ "employee_id": "F123", "full_name": "Dr. Ali", "department": "CS", "email": "ali@gcu.edu.pk", "password": "securepass" }`
  - Response: 201 `{ "message": "...", "user": {...}, "profile": {...}, "profile_cid": "..." }`
- Login
  - Request: `POST /api/v1/auth/login` with JSON `{ "email": "ali@gcu.edu.pk", "password": "securepass" }`
  - Response: 200 `{ "message": "Login successful", "token": "<jwt>", "user": {...}, "expiresIn": 28800 }`

**Section sources**
- [app/api/auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [app/api/auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [app/api/auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [app/api/auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [app/api/auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [app/api/auth.py:497-592](file://backend/app/api/auth.py#L497-L592)

### Attendance Verification and Scanning
Endpoints:
- `POST /api/v1/attendance/verify-identity`
  - Role: STUDENT
  - Body: either `face_image` (base64) or WebAuthn-style `device_id` + `webauthn_assertion`
  - Success: 200 with `verification_token`, `method`, `expires_at`, `expires_in`, and face similarity metadata when applicable
- `POST /api/v1/attendance/scan`
  - Role: STUDENT
  - Body: `verification_token`, `device_id`, plus either `session_id`+`nonce` or `numeric_code` (optionally without `session_id`)
  - Validation order: verification token, session/nonce/code, device binding, on-chain lock
  - Success: 200 with `status: locked`, transaction details, and `checked_in_at`

Example call:
- Verify identity via face
  - Request: `POST /api/v1/attendance/verify-identity` with JSON `{ "face_image": "<base64>" }`
  - Response: 200 `{ "verification_token": "...", "method": "face", "similarity": 0.9821, "threshold": 0.85, "expires_at": "...", "expires_in": 30 }`
- Scan attendance
  - Request: `POST /api/v1/attendance/scan` with JSON `{ "verification_token": "...", "device_id": "...", "session_id": 12, "nonce": "abc123" }`
  - Response: 200 `{ "status": "locked", "student_id": 1001, "session_id": 12, "transaction_hash": "...", "block_number": 12345, "locked_at": "...", "checked_in_at": "...", "signer": "..." }`

```mermaid
flowchart TD
Start(["/attendance/scan"]) --> ValidateFields["Validate required fields"]
ValidateFields --> VerifyToken["Verify short-lived token"]
VerifyToken --> ResolveSession["Resolve session and nonce/code"]
ResolveSession --> DeviceCheck["Bind device match"]
DeviceCheck --> OnChainLock["Call blockchain.lockAttendance()"]
OnChainLock --> MirrorAndEmit["Mirror locally and emit 'student_checked_in'"]
MirrorAndEmit --> End(["Return locked status"])
```

**Diagram sources**
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

**Section sources**
- [app/api/attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Live Session Management
Endpoints:
- `POST /api/v1/session/start`
  - Role: FACULTY
  - Body: `class_id`
  - Success: 201 with `session`, `qr_poll_url`, `rotation_seconds`
- `GET /api/v1/session/<id>/qr`
  - Role: FACULTY
  - Success: 200 with QR image data URI, current nonce, numeric code, expiry, rotation seconds
- `POST /api/v1/session/<id>/end`
  - Role: FACULTY (conductor)
  - Success: 200 with ended session metadata and count
- `GET /api/v1/session/<id>/attendees`
  - Roles: FACULTY (conductor), HOD, ADMIN
  - Success: 200 with attendee list and counts

Example call:
- Start session
  - Request: `POST /api/v1/session/start` with JSON `{ "class_id": 7 }`
  - Response: 201 `{ "session": {...}, "qr_poll_url": "/api/v1/session/123/qr", "rotation_seconds": 30 }`

**Section sources**
- [app/api/sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [app/api/sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [app/api/sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [app/api/sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)

### Faculty Workload Operations
Endpoints:
- `POST /api/v1/faculty/session/start`
  - Role: FACULTY
  - Body: `class_id`
  - Success: 201 with attendance session, workload session, scheduled class, QR poll URL
- `POST /api/v1/faculty/session/scan`
  - Role: STUDENT
  - Body: `session_id`, `nonce`
  - Success: 201 or 200 idempotent logged outcome
- `POST /api/v1/faculty/session/zero-attendance`
  - Role: FACULTY (conductor)
  - Body: `class_id`
  - Success: 201 with CONDUCTED_ZERO_STUDENTS outcome
- `POST /api/v1/faculty/substitute/issue`
  - Role: FACULTY
  - Body: `class_id`, `substitute_id`
  - Success: 201 with substitute JWT and expiry
- `POST /api/v1/faculty/substitute/redeem`
  - Role: FACULTY
  - Body: `token`
  - Success: 201 with session started by substitute
- `GET /api/v1/faculty/colleagues`
  - Role: FACULTY
  - Success: 200 with colleague list
- `GET /api/v1/faculty/classes`
  - Role: FACULTY
  - Success: 200 with classes and outcomes
- `GET /api/v1/faculty/logs`
  - Roles: HOD, ADMIN
  - Success: 200 with logs and late metrics

Example call:
- Issue substitute token
  - Request: `POST /api/v1/faculty/substitute/issue` with JSON `{ "class_id": 7, "substitute_id": 1002 }`
  - Response: 201 `{ "substitute_token": "...", "substitute_id": 1002, "class_id": 7, "issued_by": 1001, "expires_at": "...", "expires_in_minutes": 30 }`

**Section sources**
- [app/api/faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [app/api/faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [app/api/faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)
- [app/api/faculty.py:400-476](file://backend/app/api/faculty.py#L400-L476)
- [app/api/faculty.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [app/api/faculty.py:574-672](file://backend/app/api/faculty.py#L574-L672)

### Timetable Administration
Key endpoints:
- `POST /api/v1/hod/timetable/upload`
  - Role: HOD
  - Multipart file `.csv` or `.xlsx`
  - Success: 201/200 with created rows and rejections
- `GET /api/v1/timetable/classes`
  - Roles: HOD, ADMIN
  - Query: optional `professor_id`
  - Success: 200 with occurrences, holidays, cancellations
- Master data CRUD:
  - `GET|POST /api/v1/sections`, `/api/v1/courses`, `/api/v1/rooms`
  - `GET|PATCH|PUT|DELETE /api/v1/sections/<id>`, `/api/v1/courses/<id>`, `/api/v1/rooms/<id>`
  - Roles: HOD, ADMIN (HOD scoped to department)
- Term management:
  - `GET|POST /api/v1/admin/terms`
  - `POST /api/v1/admin/terms/<term_id>/activate`
  - Role: ADMIN
- Weekly pattern import and copy:
  - `POST /api/v1/hod/timetable/import`
  - `POST /api/v1/hod/offerings/<offering_id>/copy-from/<source_term_id>`
  - Role: HOD
- Occurrence controls:
  - `POST /api/v1/closures`, `DELETE /api/v1/closures/<id>`
  - `POST /api/v1/faculty/occurrences/<id>/cancel`, `move`
  - Roles: HOD/ADMIN or FACULTY/HOD
- Views and slots:
  - `GET /api/v1/timetable/slots`
  - `GET /api/v1/timetable` (views: class, teacher, room)
  - `GET /api/v1/student/timetable`
  - `GET /api/v1/timetable/offerings`

Example call:
- Upload timetable CSV
  - Request: `POST /api/v1/hod/timetable/upload` with multipart `file`
  - Response: 201 `{ "rows_created": 10, "rows_rejected": [], "classes": [...], "timezone": "Asia/Karachi" }`

**Section sources**
- [app/api/timetable.py:79-130](file://backend/app/api/timetable.py#L79-L130)
- [app/api/timetable.py:133-181](file://backend/app/api/timetable.py#L133-L181)
- [app/api/timetable.py:326-415](file://backend/app/api/timetable.py#L326-L415)
- [app/api/timetable.py:418-496](file://backend/app/api/timetable.py#L418-L496)
- [app/api/timetable.py:536-589](file://backend/app/api/timetable.py#L536-L589)
- [app/api/timetable.py:614-658](file://backend/app/api/timetable.py#L614-L658)
- [app/api/timetable.py:661-800](file://backend/app/api/timetable.py#L661-L800)

### Academic Record Proposals and Grade Corrections
Endpoints:
- `POST /api/v1/records/propose`
  - Role: FACULTY
  - Body: `studentId`, `field`, `oldValue`, `newValue`, `ipfsCid`
  - Success: 201 with proposal mirror and chain receipt
- `POST /api/v1/records/<id>/approve`
  - Role: HOD
  - Success: 200 with execution result and event
- `GET /api/v1/records/<id>`
  - Role: Any authenticated
  - Success: 200 with on-chain proposal details
- `GET /api/v1/records/pending`
  - Roles: FACULTY, HOD, ADMIN
  - Success: 200 with pending proposals

Grade corrections:
- `POST /api/v1/grades/corrections`
  - Role: FACULTY
  - Body: `student_id`, `course_code`, `new_grade`, `justification`
  - Success: 201 with locked grade and proposal
- `POST /api/v1/grades/corrections/<id>/approve`
  - Role: HOD
  - Success: 200 with executed correction and updated grade
- `POST /api/v1/grades/corrections/<id>/reject`
  - Role: HOD
  - Body: `reason`
  - Success: 200 with rejected correction
- `GET /api/v1/grades/corrections`
  - Roles: FACULTY, HOD, ADMIN
- `GET /api/v1/grades/<student_id>`
  - Roles: FACULTY, HOD, ADMIN, STUDENT (own only)

Example call:
- Propose grade correction
  - Request: `POST /api/v1/grades/corrections` with JSON `{ "student_id": 1001, "course_code": "BSCS-401", "new_grade": "A-", "justification": "Re-marked question 4 after script review." }`
  - Response: 201 `{ "status": "pending", "correction": {...}, "grade": {...}, "onchain_proposal_id": 1, "mirror_action": "created", "transaction_hash": "..." }`

**Section sources**
- [app/api/records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [app/api/records.py:170-245](file://backend/app/api/records.py#L170-L245)
- [app/api/records.py:248-279](file://backend/app/api/records.py#L248-L279)
- [app/api/grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [app/api/grades.py:257-350](file://backend/app/api/grades.py#L257-L350)
- [app/api/grades.py:353-419](file://backend/app/api/grades.py#L353-L419)
- [app/api/grades.py:422-456](file://backend/app/api/grades.py#L422-L456)

### IPFS Evidence Uploads
Endpoint:
- `POST /api/v1/ipfs/upload`
  - Role: Any authenticated
  - Multipart field: `file`
  - Allowed types: PDF, PNG, JPG/JPEG; max 10 MB
  - Success: 201 with `cid` and `gateway_url`

Example call:
- Upload evidence
  - Request: `POST /api/v1/ipfs/upload` with multipart `file`
  - Response: 201 `{ "cid": "Qm...", "gateway_url": "https://ipfs.io/ipfs/Qm..." }`

**Section sources**
- [app/api/ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)

### Student Identity and Device Enrollment
Endpoints:
- `POST /api/v1/student/enroll-face`
  - Role: STUDENT
  - Body: `face_image` (base64), optional `name`
  - Success: 201 with student and embedding metadata
- `POST /api/v1/student/register-device`
  - Role: STUDENT
  - Body: `device_id`
  - Success: 200 with binding status
- `POST /api/v1/students/device/enroll`
  - Role: STUDENT
  - Body: `device_id`
  - Success: 201 with one-time `device_secret` and algorithm info
- `GET /api/v1/students/identity/challenge`
  - Role: STUDENT
  - Success: 200 with `challenge` and `expires_in`
- `POST /api/v1/students/verify-identity-device`
  - Role: STUDENT
  - Body: `device_id`, `challenge`, `response`
  - Success: 200 with verification token

Example call:
- Enroll device secret
  - Request: `POST /api/v1/students/device/enroll` with JSON `{ "device_id": "a1b2c3" }`
  - Response: 201 `{ "student": {...}, "device_id": "a1b2c3", "device_secret": "<once-only>", "algorithm": "HMAC-SHA256", "response_format": "hex(HMAC_SHA256(secret, challenge + \":\" + device_id))" }`

**Section sources**
- [app/api/students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [app/api/students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [app/api/students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [app/api/students.py:264-276](file://backend/app/api/students.py#L264-L276)
- [app/api/students.py:279-366](file://backend/app/api/students.py#L279-L366)

### Administrative Functions
Endpoints:
- `POST /api/v1/admin/rebind-device`
  - Roles: HOD, ADMIN
  - Body: `student_id`, `device_id`
  - Success: 200 with rebinding result and note
- `POST /api/v1/auth/bootstrap/admin`
  - Public (pre-admin bootstrap)
  - Body: `full_name`, `email`, `password`, `bootstrap_secret`
  - Success: 201 with root lock and admin user creation details

Example call:
- Rebind device
  - Request: `POST /api/v1/admin/rebind-device` with JSON `{ "student_id": 1001, "device_id": "new-device-id" }`
  - Response: 200 `{ "student": {...}, "previous_device_id": "old-device-id", "device_secret_cleared": true, "note": "admin rebind stub - authentication not enforced yet" }`

**Section sources**
- [app/api/admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [app/api/governance.py:72-200](file://backend/app/api/governance.py#L72-L200)

### Attendance Exports and Portal
Endpoints:
- `GET /api/v1/attendance/export`
  - Roles: FACULTY, HOD, ADMIN
  - Query: `month=YYYY-MM`, `format=xlsx|csv`, optional `class_id`, optional `professor_id`
  - Success: File download with headers
- Attendance portal read endpoints:
  - `GET /api/v1/faculty/attendance`
  - `GET /api/v1/faculty/attendance/matrix`
  - `GET /api/v1/faculty/sessions`
  - `GET /api/v1/faculty/sessions/<occurrence_id>/roster`
  - `GET /api/v1/timetable/verify`
  - Roles: FACULTY, HOD, ADMIN, STUDENT (scope-limited)

Example call:
- Export monthly attendance
  - Request: `GET /api/v1/attendance/export?month=2025-04&format=csv&professor_id=1001`
  - Response: CSV attachment with header and attendance rows

**Section sources**
- [app/api/attendance_export.py:27-136](file://backend/app/api/attendance_export.py#L27-L136)
- [app/api/attendance_portal.py:81-108](file://backend/app/api/attendance_portal.py#L81-L108)

### WebSocket Endpoints
Socket.IO events:
- Connect handshake:
  - Payload: `auth={ "token": "<jwt>" }`
  - Accepts if JWT is valid; otherwise connection refused
- Join session:
  - Event: `join_session`
  - Payload: `session_id`
  - Allowed roles: FACULTY conducting the session, HOD, ADMIN
  - Success: `joined` event with room name, role, count, and activity state
- Live events:
  - `student_checked_in`: emitted when a student successfully checks in
  - `session_ended`: emitted when conductor ends a session

Example flow:
- Connect with JWT
  - Client connects with `auth.token`
  - Server validates JWT and stores identity
- Join a session
  - Client emits `join_session` with `session_id`
  - Server responds with `joined` and subscribes client to `session:<id>`
- Receive updates
  - Server emits `student_checked_in` and `session_ended` to the room

```mermaid
sequenceDiagram
participant Client as "Instructor Panel"
participant WS as "Socket.IO Server"
participant DB as "Database"
Client->>WS : connect(auth={token})
WS-->>Client : connected
Client->>WS : join_session({session_id : 12})
WS->>DB : Load session
WS-->>Client : joined({room : "session : 12", role : "FACULTY", count : 0, is_active : true})
Note over WS : Later, a student checks in
WS-->>Client : student_checked_in({student_id, ...})
WS-->>Client : session_ended({session_id : 12, count : 1})
```

**Diagram sources**
- [app/sockets.py:74-166](file://backend/app/sockets.py#L74-L166)

**Section sources**
- [app/sockets.py:74-166](file://backend/app/sockets.py#L74-L166)

## Dependency Analysis
- Blueprint registration: The Flask app registers the `/api/v1` blueprint and initializes CORS, database, Socket.IO, and background scheduler.
- Authentication middleware: Most endpoints use `require_auth` with role constraints.
- External dependencies:
  - Blockchain service for attendance locking and workload anchoring.
  - Audit trail service for multi-signature record changes.
  - IPFS service for evidence pinning.
  - Redis (optional) for WebSocket message queue and challenge storage.

```mermaid
graph LR
API["/api/v1 Blueprints"] --> Auth["require_auth"]
API --> Attendance["attendance.py"]
API --> Sessions["sessions.py"]
API --> Faculty["faculty.py"]
API --> Timetable["timetable.py"]
API --> Records["records.py"]
API --> Grades["grades.py"]
API --> Admin["admin.py"]
API --> Governance["governance.py"]
API --> IPFS["ipfs.py"]
API --> Export["attendance_export.py"]
API --> Portal["attendance_portal.py"]
Attendance --> Chain["blockchain"]
Faculty --> Chain
Records --> Audit["audit_trail"]
Grades --> Audit
IPFS --> IPFSsvc["ipfs service"]
Sessions --> Sockets["sockets.py"]
```

**Diagram sources**
- [app/__init__.py:63-84](file://backend/app/__init__.py#L63-L84)
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [app/api/faculty.py:138-672](file://backend/app/api/faculty.py#L138-L672)
- [app/api/records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [app/api/grades.py:112-456](file://backend/app/api/grades.py#L112-L456)
- [app/api/ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [app/api/sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [app/sockets.py:74-166](file://backend/app/sockets.py#L74-L166)

**Section sources**
- [app/__init__.py:63-84](file://backend/app/__init__.py#L63-L84)

## Performance Considerations
- QR polling: The QR endpoint sets `Cache-Control: no-store` and rotates nonces frequently; clients should poll every 1–2 seconds.
- Rate limiting: Numeric code attempts are rate-limited per student and per session; wrong codes increment counters and return 429 after thresholds.
- File uploads: Timetable and directory imports cap file size and row counts to prevent abuse.
- Database locks: Grade corrections and directory operations use row-level locks (`SELECT ... FOR UPDATE`) to serialize concurrent writes.
- Background jobs: Nonce rotation is handled by a scheduler; lazy refresh is available as a fallback.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common error patterns:
- Missing or invalid fields: Check request bodies against documented schemas.
- Invalid institutional email domain: Ensure emails end with the configured domain.
- Duplicate registrations: Email, employee_id, or roll_number conflicts return 409.
- Session issues:
  - `session_not_found`, `session_inactive`, `session_ended`
  - `nonce_mismatch`, `nonce_expired`, `code_mismatch`, `ambiguous_code`
- Device binding:
  - `device_not_bound`, `device_mismatch`, `device_already_bound`, `device_taken`
- On-chain errors:
  - `attendance_already_locked`, `workload_ledger`, `audit_trail`
- Governance bootstrap:
  - `bootstrap_not_configured`, `invalid_bootstrap_secret`, `root_already_locked`

Error envelope example:
- Response: `{ "error": "code_mismatch", "check": "session_nonce", "message": "the code does not match the session's current code (it may have rotated - read the projector again)" }`

**Section sources**
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [app/api/attendance.py:229-311](file://backend/app/api/attendance.py#L229-L311)
- [app/api/faculty.py:66-77](file://backend/app/api/faculty.py#L66-L77)
- [app/api/records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [app/api/governance.py:37-39](file://backend/app/api/governance.py#L37-L39)

## Conclusion
The EduLedger backend provides a comprehensive, versioned REST API with strong authentication, role-based access control, and clear error semantics. Attendance and academic records are anchored on-chain for integrity, while real-time updates are delivered via WebSocket rooms. Timetable administration supports both dated imports and weekly pattern management, and reporting endpoints provide flexible export and portal views.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### API Best Practices
- Always send JSON payloads with correct content type.
- Include `Authorization: Bearer <token>` for protected endpoints.
- For QR flows, poll the QR endpoint frequently and handle nonce expiry gracefully.
- For file uploads, respect size limits and allowed types.
- Handle all error responses using the shared envelope structure.

[No sources needed since this section provides general guidance]