# Attendance Business Logic Services

<cite>
**Referenced Files in This Document**
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [attendance_export.py](file://backend/app/services/attendance_export.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [attendance_portal.py](file://backend/app/services/attendance_portal.py)
- [session.py](file://backend/app/models/session.py)
- [auth.py](file://backend/app/models/auth.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [attendance_export_api.py](file://backend/app/api/attendance_export.py)
- [attendance_portal_api.py](file://backend/app/api/attendance_portal.py)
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
This document explains the attendance-related business logic services that power rolling numeric codes, live session management, real-time check-in rosters, substitute teacher authorization, and monthly attendance reporting. It is aimed at developers, instructors, administrators, and operators who need to understand how secure attendance codes are generated, how sessions are conducted, how live updates are delivered, and how reports are exported.

The system combines:
- A deterministic 6-digit code derived from a rotating QR nonce.
- Brute-force protection using per-student and per-session counters with Redis-backed fallbacks.
- Real-time WebSocket-based roster updates for instructors and observers.
- Substitute teacher JWT tokens scoped to one class and one short time window.
- Monthly XLSX and CSV exports based on a local mirror of on-chain check-ins.
- A broader Phase 2.9 attendance portal for term-wide reporting, matrix views, downloads, and ledger reconciliation.

## Project Structure
The attendance domain spans API endpoints, service modules, models, and WebSocket handling:

```mermaid
graph TB
subgraph "API Layer"
ATT_API["attendance.py"]
SES_API["sessions.py"]
EXP_API["attendance_export.py"]
PORTAL_API["attendance_portal.py"]
end
subgraph "Services"
CODE_SVC["attendance_code.py"]
LIVE_SVC["live_attendance.py"]
EXPORT_SVC["attendance_export.py"]
SUB_SVC["substitute_token.py"]
PORTAL_SVC["attendance_portal.py"]
end
subgraph "Models"
SESSION_MODEL["session.py"]
AUTH_MODEL["auth.py"]
end
subgraph "Realtime"
SOCKETS["sockets.py"]
end
ATT_API --> CODE_SVC
ATT_API --> LIVE_SVC
SES_API --> CODE_SVC
SES_API --> LIVE_SVC
EXP_API --> EXPORT_SVC
PORTAL_API --> PORTAL_SVC
PORTAL_SVC --> EXPORT_SVC
SOCKETS --> LIVE_SVC
CODE_SVC --> SESSION_MODEL
LIVE_SVC --> SESSION_MODEL
EXPORT_SVC --> SESSION_MODEL
PORTAL_SVC --> SESSION_MODEL
```

**Diagram sources**
- [attendance.py:1-30](file://backend/app/api/attendance.py#L1-L30)
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance_export_api.py:1-25](file://backend/app/api/attendance_export.py#L1-L25)
- [attendance_portal_api.py:1-13](file://backend/app/api/attendance_portal.py#L1-L13)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [attendance_export.py:1-16](file://backend/app/services/attendance_export.py#L1-L16)
- [substitute_token.py:1-10](file://backend/app/services/substitute_token.py#L1-L10)
- [attendance_portal.py:1-6](file://backend/app/services/attendance_portal.py#L1-L6)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

**Section sources**
- [attendance.py:1-30](file://backend/app/api/attendance.py#L1-L30)
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance_export_api.py:1-25](file://backend/app/api/attendance_export.py#L1-L25)
- [attendance_portal_api.py:1-13](file://backend/app/api/attendance_portal.py#L1-L13)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [attendance_export.py:1-16](file://backend/app/services/attendance_export.py#L1-L16)
- [substitute_token.py:1-10](file://backend/app/services/substitute_token.py#L1-L10)
- [attendance_portal.py:1-6](file://backend/app/services/attendance_portal.py#L1-L6)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

## Core Components
- Rolling 6-digit attendance code: Deterministic HMAC-derived code tied to a rotating session nonce, with brute-force protection across multiple processes.
- Live session management: Session lifecycle, QR polling, conductor-only controls, and session termination.
- Real-time check-in roster: Local mirror of on-chain locks, idempotent recording, and WebSocket broadcast.
- Substitute teacher authorization: Short-lived JWT scoped by purpose, substitute identity, and class.
- Monthly attendance export: Local-mirror-based XLSX and CSV generation with summary sheets and formula-safe output.
- Attendance portal: Term-wide reporting, matrix view, legacy mapping safeguards, and blockchain verification.

**Section sources**
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [substitute_token.py:1-10](file://backend/app/services/substitute_token.py#L1-L10)
- [attendance_export.py:1-16](file://backend/app/services/attendance_export.py#L1-L16)
- [attendance_portal.py:1-6](file://backend/app/services/attendance_portal.py#L1-L6)

## Architecture Overview
The attendance flow connects student devices, instructor panels, backend APIs, blockchain anchoring, and real-time observers:

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant API as "attendance.py"
participant Code as "attendance_code.py"
participant Chain as "Blockchain"
participant Live as "live_attendance.py"
participant Sock as "sockets.py"
participant Panel as "Instructor Panel"
Student->>API : POST /attendance/scan<br/>verification_token + device_id + (nonce or numeric_code)
API->>Code : Validate code or match nonce
Code-->>API : Match result or wrong-attempt counter
API->>Chain : lockAttendance(student, session)
Chain-->>API : transaction_hash
API->>Live : record_check_in(session, student, tx_hash)
Live-->>API : mirrored check-in
API->>Sock : emit_checked_in(session, payload)
Sock-->>Panel : "student_checked_in" event
API-->>Student : locked response with checked_in_at
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

## Detailed Component Analysis

### Rolling 6-Digit Attendance Code System
The rolling code is derived from the session’s current nonce using HMAC-SHA256 and a secret key, then reduced modulo 10^6 and zero-padded to six digits. The same nonce powers both the QR payload and the typed numeric code.

Key behaviors:
- Deterministic derivation ensures students typing the code see the same value as the QR.
- Constant-time comparison prevents timing attacks.
- Code-only scans resolve the single live session showing that code; ambiguous matches return an error rather than penalizing the student.
- Brute-force protection uses:
  - Per-(student, session) wrong-code counters for explicit session scans.
  - Per-student wrong-code-only counters for code-only scans.
  - Redis-backed counters with process-local memory fallback when Redis is unreachable.

```mermaid
flowchart TD
Start(["Submit code"]) --> Normalize["Normalize input to 6-digit string"]
Normalize --> Valid{"Valid format?"}
Valid --> |No| Reject["Reject invalid format"]
Valid --> |Yes| Mode{"Has session_id?"}
Mode --> |No| Resolve["Find live sessions matching code"]
Resolve --> CountOnly["Check code-only wrong attempts"]
CountOnly --> OnlyMatch{"Exactly one match?"}
OnlyMatch --> |No| OnlyError["Return mismatch or ambiguous error"]
OnlyMatch --> |Yes| UseSession["Use matched session"]
Mode --> |Yes| CheckAttempts["Check per-session wrong attempts"]
CheckAttempts --> AttemptsOK{"Under limit?"}
AttemptsOK --> |No| RateLimit["Return rate_limit/too_many_attempts"]
AttemptsOK --> |Yes| Compare["Compare submitted code with current code"]
Compare --> Match{"Matches?"}
Match --> |No| RecordWrong["Record wrong attempt"]
RecordWrong --> Mismatch["Return code_mismatch"]
Match --> |Yes| Success["Accept code"]
```

**Diagram sources**
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)

Practical example: generating a secure attendance code
- Start a session for a ScheduledClass.
- Poll the session QR endpoint every 1–2 seconds to get the current nonce and its numeric code.
- Students may scan the QR or type the numeric code into their device.
- If two classes show the same code simultaneously, the system returns an ambiguous-code error and asks the student to retry after rotation.

Security considerations for code rotation
- Nonces rotate according to ATTENDANCE_ROTATION_SECONDS; the QR endpoint never caches responses.
- Expired nonces are rejected even if the numeric code was correct at an earlier rotation.
- Secret key changes invalidate all current codes immediately.

**Section sources**
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance.py:167-311](file://backend/app/api/attendance.py#L167-L311)

### Live Session Management and Conductor Lookup
Sessions represent live class periods with rotating nonces. Instructors start and end sessions; only the conductor may end a session. The conductor is resolved either from the ScheduledClass professor or from a WorkloadSession when a substitute has redeemed a token.

Key behaviors:
- Starting a session closes any previous active session for the same class and creates a new rotating nonce.
- The QR endpoint returns the compact JSON payload containing session_id and nonce, plus the derived numeric code and expiry.
- Ending a session stops rotation, emits a session-ended event, and resolves the workload outcome through the workload service.
- Conductor lookup supports both plain attendance sessions and faculty workload sessions.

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
+end(now)
+nonce_is_expired(now)
}
class LiveAttendance {
+conductor_id(session)
+record_check_in(session_id, student_id, ...)
+check_in_count(session_id)
+attendees(session_id)
}
class SessionsAPI {
+start_session()
+session_qr(session_id)
+end_session(session_id)
+session_attendees(session_id)
}
AttendanceSession <.. SessionsAPI : "created/read/closed"
LiveAttendance <.. SessionsAPI : "conductor & attendees"
```

**Diagram sources**
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [live_attendance.py:36-56](file://backend/app/services/live_attendance.py#L36-L56)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

Practical example: managing a live session
- Instructor starts a session for a specific class.
- Projector polls the QR endpoint and displays the rotating QR and numeric code.
- Students check in via QR or typed code.
- Instructor ends the session; the panel receives a session-ended event and sees the final count.

Conductor lookup mechanism
- For normal sessions, the conductor is the ScheduledClass professor.
- For workload sessions prefixed with a special namespace, the conductor comes from the latest WorkloadSession row, which reflects a substitute after redemption.

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [live_attendance.py:36-56](file://backend/app/services/live_attendance.py#L36-L56)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)

### Real-Time Check-In Roster Management
Successful on-chain locks are mirrored locally so the instructor’s live panel can display a running roster without replaying chain events. Each check-in is idempotent per (session, student).

Key behaviors:
- record_check_in inserts a mirrored row only once per student per session.
- check_in_payload builds the shape consumed by the live panel, including name, roll number, timestamp, and running count.
- attendees returns all check-ins ordered by time, enabling page loads and reconnects to render consistently with live events.
- WebSocket join rules allow the conductor and HOD/ADMIN observers to subscribe to a session room.

```mermaid
sequenceDiagram
participant API as "attendance.py"
participant Live as "live_attendance.py"
participant DB as "Database"
participant Sock as "sockets.py"
participant Panel as "Instructor Panel"
API->>DB : Insert AttendanceCheckIn (idempotent)
DB-->>API : Mirrored check-in
API->>Live : check_in_count(session_id)
Live-->>API : count
API->>Sock : emit_checked_in(payload)
Sock-->>Panel : "student_checked_in"
Panel->>Live : GET /session/<id>/attendees (reconnect)
Live-->>Panel : Attendees list with counts
```

**Diagram sources**
- [attendance.py:352-389](file://backend/app/api/attendance.py#L352-L389)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)

Practical example: viewing live attendance
- Instructor opens the live panel and joins the session room.
- As students check in, the panel receives real-time events.
- On reconnect, the panel fetches the full attendee list and resumes streaming.

**Section sources**
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [attendance.py:352-389](file://backend/app/api/attendance.py#L352-L389)

### Substitute Teacher Authorization Token System
Substitute tokens are short-lived JWTs minted by the scheduled professor for a specific class and redeemable within a configured TTL. They use a dedicated purpose claim to prevent replay across other token types.

Key behaviors:
- Mint returns a token and expiration timestamp.
- Verify decodes the JWT, checks signature, expiry, and purpose.
- Errors distinguish between expired and invalid tokens, with demo-friendly messages.

```mermaid
flowchart TD
Issue["Professor issues substitute token"] --> Mint["mint(substitute_id, class_id, ttl_minutes)"]
Mint --> Token["JWT with purpose=faculty_substitute"]
Redeem["Substitute redeems token"] --> Verify["verify(token)"]
Verify --> Valid{"Purpose valid and not expired?"}
Valid --> |Yes| Claims["Return claims"]
Valid --> |No| Error["Raise SubstituteTokenExpired or SubstituteTokenError"]
```

**Diagram sources**
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)

Practical example: substitute scenario
- Professor names a substitute for a particular class and receives a token.
- Substitute redeems the token before it expires to conduct the class.
- The conductor lookup treats the substitute as the session conductor through the WorkloadSession linkage.

Security considerations
- Tokens are scoped by purpose, substitute identity, class ID, issuer, and expiration.
- Wrong-purpose tokens are rejected even if otherwise valid.

**Section sources**
- [substitute_token.py:1-82](file://backend/app/services/substitute_token.py#L1-L82)
- [live_attendance.py:36-56](file://backend/app/services/live_attendance.py#L36-L56)

### Monthly Attendance Export Functionality
Monthly exports read from the local AttendanceCheckIn mirror, joining attendance sessions, scheduled classes, users, and student profiles. Both plain attendance sessions and workload sessions are included, with each row indicating its session type.

Key behaviors:
- month_range_utc converts a YYYY-MM string into UTC bounds in the timetable timezone.
- build_report produces detail rows and a summary sheet counting lectures attended and distinct courses per student.
- build_xlsx writes an “Attendance” sheet and a “Summary” sheet, freezing panes and pinning text cells to avoid spreadsheet formulas.
- build_csv writes UTF-8 with a BOM and neutralizes values starting with formula-like prefixes.

```mermaid
flowchart TD
Request["GET /attendance/export?month=YYYY-MM&format=xlsx|csv"] --> Validate["Validate role, month, filters"]
Validate --> Build["build_report(start_utc, end_utc, zone, filters)"]
Build --> Rows["Detail rows"]
Build --> Summary["Per-student summary"]
Rows --> Format{"xlsx or csv?"}
Summary --> Format
Format --> |xlsx| XLSX["build_xlsx(rows, summary)"]
Format --> |csv| CSV["build_csv(rows)"]
XLSX --> Download["send_file(xlsx)"]
CSV --> Download
```

**Diagram sources**
- [attendance_export_api.py:27-136](file://backend/app/api/attendance_export.py#L27-L136)
- [attendance_export.py:62-224](file://backend/app/services/attendance_export.py#L62-L224)

Practical example: exporting attendance
- Faculty member requests the March 2026 attendance report in XLSX format.
- The server validates that the requested class belongs to them.
- The response includes the Attendance sheet and a Summary sheet with lecture counts and course coverage.

Security and data integrity
- Exports are read-only and touch only the local mirror.
- Formula injection is prevented in user-supplied text fields.
- Timestamps are localized to TIMETABLE_TIMEZONE.

**Section sources**
- [attendance_export_api.py:27-136](file://backend/app/api/attendance_export.py#L27-L136)
- [attendance_export.py:1-16](file://backend/app/services/attendance_export.py#L1-L16)
- [attendance_export.py:62-224](file://backend/app/services/attendance_export.py#L62-L224)

### Attendance Validation Workflows
The attendance validation pipeline enforces a fixed order of checks to provide clear debugging feedback:

1. Verification token: valid, unexpired, issued for attendance, and bound to the authenticated student.
2. Session and nonce/code: session exists and is active, scanned nonce matches current nonce, or typed code matches current code; wrong/expired codes increment counters; code-only scans enforce per-student limits.
3. Device binding: device_id must match the student’s registered device.
4. On-chain lock: AttendanceLedger.isLocked must be false; lockAttendance is called and mirrored locally.

```mermaid
flowchart TD
Start(["Scan request"]) --> Token["Verify verification token"]
Token --> Session["Resolve session and validate state"]
Session --> CodeOrNonce{"QR nonce or numeric code?"}
CodeOrNonce --> |QR| Nonce["Check nonce match and expiry"]
CodeOrNonce --> |Code| Code["Check code match and wrong-attempt limits"]
Nonce --> Device["Validate device binding"]
Code --> Device
Device --> Chain["Check on-chain lock and call lockAttendance"]
Chain --> Mirror["Mirror check-in locally"]
Mirror --> Emit["Emit live event"]
Emit --> Done(["Response"])
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

### Attendance Portal and Reporting
The Phase 2.9 attendance portal provides term-wide reporting, matrix views, session listings, occurrence rosters, and ledger verification. It integrates attendance sessions, legacy mappings, closures, audits, and workload outcomes.

Key behaviors:
- actor_for enforces scope for FACULTY and HOD roles.
- refuse_hod_reports disables HOD reports while unmapped legacy occurrences exist.
- build_report constructs a unified dataset across terms, sections, students, sessions, captures, logs, and workload sessions.
- verify_report compares local captures against blockchain locks to detect mismatches.
- download serializes the report to CSV or XLSX with header metadata and formula-safe text.

```mermaid
graph TB
PortalAPI["attendance_portal.py"] --> PortalSvc["attendance_portal.py"]
PortalSvc --> DB["Attendance, Sessions, Profiles, Workload"]
PortalSvc --> Blockchain["blockchain.is_locked(...)"]
PortalSvc --> Legacy["legacy_mapping.active_occurrences(...)"]
PortalSvc --> Report["build_report(...)"]
Report --> Matrix["page_report / session_payload"]
Report --> Roster["roster_payload"]
Report --> Verify["verify_report(...)"]
Report --> Download["download(fmt)"]
```

**Diagram sources**
- [attendance_portal_api.py:19-79](file://backend/app/api/attendance_portal.py#L19-L79)
- [attendance_portal.py:43-85](file://backend/app/services/attendance_portal.py#L43-L85)
- [attendance_portal.py:200-426](file://backend/app/services/attendance_portal.py#L200-L426)
- [attendance_portal.py:516-567](file://backend/app/services/attendance_portal.py#L516-L567)

**Section sources**
- [attendance_portal_api.py:1-109](file://backend/app/api/attendance_portal.py#L1-L109)
- [attendance_portal.py:1-567](file://backend/app/services/attendance_portal.py#L1-L567)

## Dependency Analysis
The attendance subsystem exhibits clear layering:

- API endpoints depend on services for business logic.
- Services depend on models for persistence and on external integrations such as blockchain and JWT libraries.
- Real-time updates depend on the live attendance service and socket infrastructure.
- Reports depend on attendance mirrors and optional legacy mapping data.

```mermaid
graph LR
ATT_API["attendance.py"] --> CODE_SVC["attendance_code.py"]
ATT_API --> LIVE_SVC["live_attendance.py"]
SES_API["sessions.py"] --> CODE_SVC
SES_API --> LIVE_SVC
EXP_API["attendance_export.py"] --> EXPORT_SVC["attendance_export.py"]
PORTAL_API["attendance_portal.py"] --> PORTAL_SVC["attendance_portal.py"]
PORTAL_SVC --> EXPORT_SVC
CODE_SVC --> MODEL["session.py"]
LIVE_SVC --> MODEL
EXPORT_SVC --> MODEL
PORTAL_SVC --> MODEL
SOCKETS["sockets.py"] --> LIVE_SVC
```

**Diagram sources**
- [attendance.py:1-30](file://backend/app/api/attendance.py#L1-L30)
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance_export_api.py:1-25](file://backend/app/api/attendance_export.py#L1-L25)
- [attendance_portal_api.py:1-13](file://backend/app/api/attendance_portal.py#L1-L13)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [attendance_export.py:1-16](file://backend/app/services/attendance_export.py#L1-L16)
- [attendance_portal.py:1-6](file://backend/app/services/attendance_portal.py#L1-L6)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

**Section sources**
- [attendance.py:1-30](file://backend/app/api/attendance.py#L1-L30)
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance_export_api.py:1-25](file://backend/app/api/attendance_export.py#L1-L25)
- [attendance_portal_api.py:1-13](file://backend/app/api/attendance_portal.py#L1-L13)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [attendance_export.py:1-16](file://backend/app/services/attendance_export.py#L1-L16)
- [attendance_portal.py:1-6](file://backend/app/services/attendance_portal.py#L1-L6)
- [session.py:1-12](file://backend/app/models/session.py#L1-L12)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

## Performance Considerations
- Code derivation and comparison are constant-time and CPU-light; the main cost is database queries and blockchain calls.
- Brute-force counters prefer Redis for distributed safety; process-local memory fallback avoids blocking the application when Redis is down.
- QR polling should occur every 1–2 seconds; responses are marked no-store to prevent caching stale nonces.
- Live panel reconnection uses the same attendee serialization as live events, reducing duplication and ensuring consistency.
- Monthly exports perform a single joined query and then serialize in-memory, avoiding repeated DB reads during formatting.
- WebSocket emits are wrapped to never raise; failed broadcasts do not slow down or invalidate successful check-ins.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and diagnostics:

- Wrong or rotated code:
  - The system distinguishes code_mismatch, nonce_mismatch, and nonce_expired.
  - After repeated failures, rate_limit/too_many_attempts blocks further attempts for a window.
  - Code-only scans protect against cross-session guessing with a shorter TTL.

- Ambiguous code:
  - If two sessions currently show the same code, the client should rescan or wait for rotation.

- Device mismatch:
  - Ensure the device_id used in verify-identity and scan matches the student’s registered device.

- Session ended or inactive:
  - Ending a session sets ended_at; later scans receive session_ended instead of generic inactivity.

- Live panel not updating:
  - Confirm the instructor joined the correct session room and holds a valid JWT.
  - Check WebSocket connection and room subscription; observer roles include HOD and ADMIN.

- Export errors:
  - Invalid month format or invalid class/professor IDs produce explicit request errors.
  - Faculty cannot export another professor’s classes unless explicitly permitted by role.

- Substitute token problems:
  - Expired tokens require a fresh issuance.
  - Wrong-purpose tokens are rejected even if signed correctly.

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [attendance_export_api.py:27-136](file://backend/app/api/attendance_export.py#L27-L136)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)

## Conclusion
The attendance business logic services combine cryptographic code derivation, robust brute-force protection, deterministic session lifecycle management, real-time roster updates, scoped substitute authorization, and reliable reporting. By anchoring attendance on-chain and mirroring it locally, the system balances security, performance, and usability. Operators should monitor nonce rotation, Redis availability for brute-force counters, WebSocket connectivity for live panels, and legacy mapping status for departmental reports.

[No sources needed since this section summarizes without analyzing specific files]