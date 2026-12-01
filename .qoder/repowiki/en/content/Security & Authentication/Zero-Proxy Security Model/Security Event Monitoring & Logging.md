# Security Event Monitoring & Logging

<cite>
**Referenced Files in This Document**   
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [auth.py](file://backend/app/api/auth.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [records.py](file://backend/app/api/records.py)
- [grades.py](file://backend/app/api/grades.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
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
This document explains the security event monitoring and logging system used by the platform to detect suspicious activities, enforce tamper-resistant audit trails, and support incident response. The system covers:

- **Security event categorization**: failed authentication attempts, attendance anomalies (expired or mismatched nonces, wrong numeric codes, device mismatches), and record-change proposals that require multi-signature approval.
- **Audit trail implementation**: an on-chain `RecordAuditTrail` contract with a Python client that proposes changes, collects approvals, and mirrors state for dashboards while keeping the blockchain as the source of truth.
- **Alerting mechanisms**: structured API error responses, application logs, WebSocket live updates, and rate-limited brute-force protection for attendance code guessing.
- **Forensic analysis inputs**: transaction hashes, block numbers, signer addresses, proposal IDs, IPFS evidence CIDs, session identifiers, student identifiers, and method/device metadata.

The documentation is organized so that both technical readers and operational staff can understand how events are generated, categorized, persisted, and surfaced for investigation.

## Project Structure
The security-relevant parts of the backend are primarily under `backend/app`:

- **API layer**: endpoints for authentication, attendance scanning, record proposals, and grade corrections.
- **Service layer**: audit trail client, attendance code derivation and brute-force counters, live attendance mirroring, and identity verification helpers.
- **Blockchain layer**: Solidity contract defining roles, proposals, signatures, and immutable audit events.

```mermaid
graph TB
Client["Client App<br/>Student / Faculty / HOD"] --> AuthAPI["Auth API<br/>login/register"]
Client --> AttendanceAPI["Attendance API<br/>verify-identity + scan"]
Client --> RecordsAPI["Records API<br/>propose + approve"]
Client --> GradesAPI["Grades API<br/>corrections"]
AuthAPI --> AuthService["Auth Service"]
AttendanceAPI --> AttendanceCode["Attendance Code Service"]
AttendanceAPI --> LiveAttendance["Live Attendance Service"]
AttendanceAPI --> Blockchain["Blockchain Client"]
RecordsAPI --> AuditTrail["Audit Trail Service"]
GradesAPI --> AuditTrail
AuditTrail --> Contract["RecordAuditTrail.sol"]
Blockchain --> Chain["On-chain Ledger"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [grades.py:1-28](file://backend/app/api/grades.py#L1-L28)
- [audit_trail.py:1-11](file://backend/app/services/audit_trail.py#L1-L11)

## Core Components
The security monitoring and logging system is built around five core components:

| Component | Responsibility | Security Relevance |
|---|---|---|
| Authentication API | Issues JWTs, validates institutional email domains, manages registration flows | Tracks login failures, disabled accounts, and development endpoint usage |
| Attendance API | Verifies identity, validates session nonce/code, binds devices, locks attendance on-chain | Detects nonce manipulation, code brute force, device spoofing, double-lock attempts |
| Attendance Code Service | Derives rotating 6-digit codes, enforces per-session and code-only brute-force limits | Provides forensic counters and rate-limit signals |
| Audit Trail Service | Proposes and approves record changes via a multi-signature contract | Produces tamper-evident audit events with IPFS evidence |
| Live Attendance Service | Mirrors successful on-chain check-ins and builds real-time payloads | Supports dashboards and post-event analysis |

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

## Architecture Overview
The security architecture separates three layers:

1. **Request validation and policy enforcement**: APIs validate input, roles, tokens, sessions, nonces, codes, and device bindings before any state change.
2. **Security-sensitive operations**: Identity verification, attendance locking, and record-change proposals invoke external systems such as face embedding, WebAuthn stubs, Redis counters, and the blockchain.
3. **Audit and observability**: Structured errors, application logs, WebSocket events, and on-chain events form the forensic record.

```mermaid
sequenceDiagram
participant Student as "Student Client"
participant AttendanceAPI as "Attendance API"
participant VerificationToken as "Verification Token Service"
participant AttendanceCode as "Attendance Code Service"
participant Blockchain as "Blockchain Client"
participant LiveAttendance as "Live Attendance Service"
Student->>AttendanceAPI : POST /attendance/scan
AttendanceAPI->>VerificationToken : verify(verification_token)
VerificationToken-->>AttendanceAPI : claims
AttendanceAPI->>AttendanceCode : validate session + nonce/code
AttendanceCode-->>AttendanceAPI : match or rate limit
AttendanceAPI->>Blockchain : lock_attendance(student_id, session_id)
Blockchain-->>AttendanceAPI : transaction_hash, block_number
AttendanceAPI->>LiveAttendance : record_check_in(...)
LiveAttendance-->>AttendanceAPI : mirrored check-in
AttendanceAPI-->>Student : locked status + forensic fields
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:128-155](file://backend/app/services/attendance_code.py#L128-L155)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

## Detailed Component Analysis

### Authentication Security Events
The authentication API handles login, registration, and profile retrieval. Security events include:

- **Failed login**: invalid credentials or deactivated account.
- **Legacy open registration warning**: when grandfather open registration is enabled.
- **Development code endpoint usage**: logged when explicitly enabled.
- **Profile CID pin failure**: logged as a warning but does not fail registration.

```mermaid
flowchart TD
Start(["Login Request"]) --> ValidateFields["Validate email and password"]
ValidateFields --> FindUser["Find user by email"]
FindUser --> ValidCredentials{"Valid credentials?"}
ValidCredentials --> |No| ReturnInvalid["Return invalid_credentials"]
ValidCredentials --> |Yes| CheckActive{"Account active?"}
CheckActive --> |No| ReturnDisabled["Return account_disabled"]
CheckActive --> |Yes| IssueJWT["Issue JWT payload"]
IssueJWT --> End(["Success Response"])
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)

Key logging and alerting behaviors:

- Login failures return structured errors with `check`, `error`, and `message`.
- Legacy open registration emits a warning log.
- Development code endpoint usage emits a warning log with roll number and configuration state.
- Profile CID persistence failures emit a warning log with CID and user ID.

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth.py:274-276](file://backend/app/api/auth.py#L274-L276)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)

### Attendance Anomaly Detection
The attendance flow is intentionally strict and observable. It performs checks in order:

1. **Verification token validation**: ensures the token is valid, unexpired, issued for attendance, and bound to the authenticated student.
2. **Session and nonce/code validation**: rejects expired nonces, mismatched QR nonces, wrong numeric codes, ambiguous codes, and ends sessions.
3. **Device binding validation**: ensures the submitted device matches the registered device.
4. **On-chain lock validation**: prevents duplicate attendance and records the transaction hash.

```mermaid
flowchart TD
ScanStart(["POST /attendance/scan"]) --> ValidateToken["Validate verification token"]
ValidateToken --> ResolveSession["Resolve session from nonce or numeric_code"]
ResolveSession --> SessionValid{"Session exists and active?"}
SessionValid --> |No| ReturnSessionError["Return session/session_nonce error"]
SessionValid --> |Yes| ValidateNonceOrCode["Validate nonce or numeric_code"]
ValidateNonceOrCode --> RateLimitCheck{"Too many wrong attempts?"}
RateLimitCheck --> |Yes| ReturnRateLimit["Return too_many_attempts"]
RateLimitCheck --> |No| DeviceCheck["Validate device binding"]
DeviceCheck --> DeviceValid{"Device matches?"}
DeviceValid --> |No| ReturnDeviceError["Return device_mismatch"]
DeviceValid --> |Yes| OnChainLock["Check and lock on-chain"]
OnChainLock --> MirrorLocal["Mirror check-in locally"]
MirrorLocal --> EmitLive["Emit live panel update"]
EmitLive --> ReturnLocked["Return locked status"]
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)

Security event categories:

| Category | Trigger | Security Meaning |
|---|---|---|
| `verification_token` | Invalid, expired, or mismatched token | Possible token replay or cross-user misuse |
| `session_nonce` | Expired nonce, mismatched QR code, ambiguous code, wrong numeric code | Nonce rotation lag, QR manipulation, or brute-force guessing |
| `rate_limit` | Exceeded wrong-code thresholds | Brute-force protection engaged |
| `device_match` | Missing or mismatched device ID | Device spoofing or unauthorized device use |
| `onchain_lock` | Already locked attendance or blockchain failure | Duplicate check-in attempt or chain availability issue |

Brute-force protection uses:

- Per-session wrong-code counter.
- Code-only wrong-code counter across all live sessions.
- Redis-backed counters with in-memory fallback.
- Time-based TTLs to prevent indefinite accumulation.

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)

### Nonce Manipulation and Code Guessing Controls
The attendance code service implements deterministic 6-digit codes derived from HMAC-SHA256 of the session nonce. This design supports:

- Constant-time comparison to reduce timing side-channel risk.
- Rotation of codes alongside session nonces.
- Code-only scans where the server resolves the matching live session.
- Brute-force guards with separate counters for session-scoped and global code-only attempts.

```mermaid
flowchart TD
Input["Submitted code or nonce"] --> Normalize["Normalize input"]
Normalize --> IsCode{"Is 6-digit ASCII code?"}
IsCode --> |No| Reject["Reject as invalid"]
IsCode --> |Yes| MatchSessions["Find live sessions showing this code"]
MatchSessions --> ZeroMatches{"Zero matches?"}
ZeroMatches --> |Yes| RecordOnlyAttempt["Record code-only wrong attempt"]
RecordOnlyAttempt --> TooManyOnly{"Too many code-only attempts?"}
TooManyOnly --> |Yes| RateLimitOnly["Return too_many_attempts"]
TooManyOnly --> |No| Ambiguous{"Ambiguous code?"}
Ambiguous --> |Yes| ReturnAmbiguous["Return ambiguous_code"]
Ambiguous --> |No| SessionScoped["Use session-scoped wrong-code counter"]
SessionScoped --> ReturnMismatch["Return code_mismatch"]
```

**Diagram sources**
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)

**Section sources**
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-230](file://backend/app/services/attendance_code.py#L158-L230)

### Multi-Signature Audit Trail
The audit trail provides tamper-resistant recording of academic record changes. The Solidity contract defines:

- Roles: instructor, HOD, exam controller.
- Proposal lifecycle: pending until two valid signatures are collected.
- Auto-execution: when the signature threshold is reached, a `RecordUpdated` event is emitted.
- Evidence anchoring: an IPFS CID must be provided with every proposal.

```mermaid
classDiagram
class RecordAuditTrail {
+INSTRUCTOR_ROLE
+HOD_ROLE
+EXAM_CONTROLLER_ROLE
+REQUIRED_SIGNATURES
+proposeChange(studentId, field, oldValue, newValue, ipfsCid)
+approve(proposalId)
+getProposal(proposalId)
+proposalCount()
}
class Proposal {
+id
+studentId
+field
+oldValue
+newValue
+ipfsCid
+proposer
+status
+signatureCount
+createdAt
+executedAt
}
class AuditTrailService {
+propose_change(student_id, field, old_value, new_value, ipfs_cid)
+approve_proposal(proposal_id, role)
+get_proposal(proposal_id)
}
RecordAuditTrail <.. AuditTrailService : "client"
Proposal <.. RecordAuditTrail : "stored on-chain"
```

**Diagram sources**
- [RecordAuditTrail.sol:24-66](file://contracts/contracts/RecordAuditTrail.sol#L24-L66)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)

Audit trail error mapping:

| On-chain or client error | Mapped check | Typical HTTP status |
|---|---|---|
| `invalid_role` | `role` | 400 |
| `not_instructor` | `role` | 403 |
| `not_an_approver` | `role` | 403 |
| `proposal_not_found` | `proposal` | 404 |
| `proposal_not_pending` | `proposal` | 409 |
| `already_signed` | `proposal` | 409 |
| `empty_field` | `request` | 400 |
| `empty_ipfs_cid` | `request` | 400 |
| Other blockchain errors | `audit_trail` | 502 |

**Section sources**
- [RecordAuditTrail.sol:24-66](file://contracts/contracts/RecordAuditTrail.sol#L24-L66)
- [RecordAuditTrail.sol:172-242](file://contracts/contracts/RecordAuditTrail.sol#L172-L242)
- [audit_trail.py:34-55](file://backend/app/services/audit_trail.py#L34-L55)
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)

### Grade Correction Security Flow
Grade corrections are a specialized form of audit trail proposal. They add:

- Row-level locking on the grade record.
- IPFS-pinned justification evidence.
- HOD approval or rejection workflows.
- Strict validation of course code, grade value, and justification length.

```mermaid
sequenceDiagram
participant Faculty as "Faculty User"
participant GradesAPI as "Grades API"
participant IPFS as "IPFS Upload"
participant AuditTrail as "Audit Trail Service"
participant DB as "Database"
Faculty->>GradesAPI : POST /grades/corrections
GradesAPI->>DB : SELECT ... FOR UPDATE on Grade
GradesAPI->>IPFS : upload justification JSON
IPFS-->>GradesAPI : ipfsCid
GradesAPI->>AuditTrail : propose_change(field="grade : <course>", old, new, ipfsCid)
AuditTrail-->>GradesAPI : on-chain proposal result
GradesAPI->>DB : create Proposal mirror + lock grade
DB-->>GradesAPI : success
GradesAPI-->>Faculty : correction created
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

Rejection behavior is off-chain only: the local proposal becomes rejected, the grade remains unchanged, and the on-chain proposal stays pending unless another workflow applies.

**Section sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:353-419](file://backend/app/api/grades.py#L353-L419)

### Real-Time Monitoring and Dashboard Integration
Successful attendance check-ins are mirrored locally and emitted to the instructor’s live panel through WebSocket channels. The live attendance service:

- Prevents duplicate check-ins per session and student.
- Stores the on-chain transaction hash.
- Builds a normalized payload for dashboard rendering.
- Reports attendee counts and historical check-in order.

```mermaid
sequenceDiagram
participant AttendanceAPI as "Attendance API"
participant LiveAttendance as "Live Attendance Service"
participant Sockets as "WebSocket Layer"
participant InstructorUI as "Instructor Dashboard"
AttendanceAPI->>LiveAttendance : record_check_in(session_id, student_id, tx_hash)
LiveAttendance-->>AttendanceAPI : mirrored check-in
AttendanceAPI->>Sockets : emit_checked_in(session_id, payload)
Sockets-->>InstructorUI : student_checked_in event
InstructorUI->>LiveAttendance : GET attendees(session_id)
LiveAttendance-->>InstructorUI : ordered check-ins with count
```

**Diagram sources**
- [attendance.py:352-376](file://backend/app/api/attendance.py#L352-L376)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)

**Section sources**
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)
- [attendance.py:352-376](file://backend/app/api/attendance.py#L352-L376)

## Dependency Analysis
The security subsystem has clear dependency boundaries:

- APIs depend on services for business logic and external integrations.
- Services depend on configuration, database models, Redis, IPFS, and blockchain clients.
- The audit trail service depends on deployed contract artifacts and signer keys.
- Attendance scanning depends on verification tokens, attendance codes, blockchain locking, and live attendance mirroring.

```mermaid
graph LR
AuthAPI["auth.py"] --> Extensions["extensions.py"]
AttendanceAPI["attendance.py"] --> AttendanceCode["attendance_code.py"]
AttendanceAPI --> LiveAttendance["live_attendance.py"]
AttendanceAPI --> Blockchain["blockchain.py"]
RecordsAPI["records.py"] --> AuditTrail["audit_trail.py"]
GradesAPI["grades.py"] --> AuditTrail
AuditTrail --> Contract["RecordAuditTrail.sol"]
```

**Diagram sources**
- [attendance.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [records.py:25-35](file://backend/app/api/records.py#L25-L35)
- [grades.py:30-45](file://backend/app/api/grades.py#L30-L45)
- [audit_trail.py:13-22](file://backend/app/services/audit_trail.py#L13-L22)

**Section sources**
- [attendance.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [records.py:25-35](file://backend/app/api/records.py#L25-L35)
- [grades.py:30-45](file://backend/app/api/grades.py#L30-L45)
- [audit_trail.py:13-22](file://backend/app/services/audit_trail.py#L13-L22)

## Performance Considerations
High-volume logging and security monitoring should consider:

- **Redis fallback for brute-force counters**: if Redis is unreachable, the attendance code service warns once and falls back to process-local memory. This preserves single-process brute-force protection at the cost of distributed accuracy.
- **Blockchain call latency**: attendance locking and audit trail proposals involve network calls; the attendance scan returns immediately after the on-chain lock succeeds, while local mirroring and WebSocket emission are best-effort.
- **Event decoding warnings**: the audit trail service suppresses web3 warnings when processing multiple events per transaction.
- **Contract artifact loading**: the audit trail client loads ABI and address from deployment artifacts; missing configuration raises a specific error rather than failing silently.
- **Database mirror consistency**: proposal mirrors are upserted by on-chain ID to survive contract redeployments, reducing duplicate-key failures during development.

Recommendations:

- Monitor Redis connectivity and treat fallback mode as degraded performance.
- Track blockchain RPC timeouts and transaction receipt waits.
- Separate high-cardinality security logs from operational logs to control storage costs.
- Avoid logging sensitive secrets such as private keys, full JWT payloads, or raw face images.
- Use structured JSON logs with consistent fields: `event_type`, `check`, `error`, `student_id`, `session_id`, `transaction_hash`, `block_number`, `signer`, `ipfs_cid`, `timestamp`.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common security-related issues and their likely causes:

| Symptom | Likely Cause | Investigation Steps |
|---|---|---|
| Login returns `invalid_credentials` | Wrong email/password or nonexistent user | Check auth request payload and user existence |
| Login returns `account_disabled` | User marked inactive | Review user activation state |
| Attendance scan returns `nonce_expired` | QR rotation lagged or nonce window passed | Compare scanned nonce with session current nonce and expiration time |
| Attendance scan returns `code_mismatch` | Numeric code does not match session code | Verify HMAC-derived code and secret key configuration |
| Attendance scan returns `too_many_attempts` | Brute-force threshold exceeded | Check Redis counters or in-memory fallback state |
| Attendance scan returns `device_mismatch` | Submitted device ID differs from registered device | Inspect device registration and submission |
| Attendance scan returns `attendance_already_locked` | Duplicate on-chain lock attempt | Search blockchain by transaction hash or student/session pair |
| Record proposal returns `not_instructor` | Signer lacks instructor role | Check instructor signer configuration |
| Record approval returns `not_an_approver` | Signer lacks HOD or exam controller role | Check approver signer configuration |
| Record proposal mirror fails | Database write failed after successful on-chain proposal | Use returned `onchain_proposal_id` and `transaction_hash` for reconciliation |

Logging patterns to inspect:

- Failed profile CID pinning: warning log with CID and user ID.
- Legacy open registration usage: warning log indicating deprecated path.
- Development code endpoint usage: warning log with roll number and enable flag.
- Redis unavailability: warning log indicating fallback to in-memory counters.
- Live attendance mirror failure: exception log with student ID and session ID.

**Section sources**
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [auth.py:274-276](file://backend/app/api/auth.py#L274-L276)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [attendance_code.py:63-100](file://backend/app/services/attendance_code.py#L63-L100)
- [attendance.py:352-376](file://backend/app/api/attendance.py#L352-L376)
- [records.py:138-150](file://backend/app/api/records.py#L138-L150)

## Conclusion
The security event monitoring and logging system combines strict API-level validation, robust brute-force protection, tamper-resistant on-chain audit trails, and real-time observability. Security events are categorized consistently, failures are structured for automated detection, and forensic data is preserved through transaction hashes, block numbers, signer addresses, proposal IDs, and IPFS evidence CIDs. For production operations, prioritize Redis reliability, blockchain connectivity, structured log aggregation, and privacy-preserving retention policies. Incident response workflows should begin with structured error categorization, escalate to on-chain and IPFS evidence review, and conclude with dashboard correlation and corrective action through approved governance channels.

[No sources needed since this section summarizes without analyzing specific files]