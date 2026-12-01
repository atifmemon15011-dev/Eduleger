# Testing Strategy

<cite>
**Referenced Files in This Document**   
- [test_auth.py](file://backend/test_auth.py)
- [test_device_auth.py](file://backend/test_device_auth.py)
- [test_export.py](file://backend/test_export.py)
- [test_governance.py](file://backend/test_governance.py)
- [test_grade_correction.py](file://backend/test_grade_correction.py)
- [test_identity_scan.py](file://backend/test_identity_scan.py)
- [test_ipfs_upload.py](file://backend/test_ipfs_upload.py)
- [test_negative_cases.py](file://backend/test_negative_cases.py)
- [test_numeric_code.py](file://backend/test_numeric_code.py)
- [test_qr_nonce.py](file://backend/test_qr_nonce.py)
- [test_record_proposal.py](file://backend/test_record_proposal.py)
- [test_socket.py](file://backend/test_socket.py)
- [test_timetable.py](file://backend/test_timetable.py)
- [test_timetable_v2.py](file://backend/test_timetable_v2.py)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)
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
This document explains the multi-layered testing strategy for EduLedger across backend services, API endpoints, database transactions, external service mocks, frontend component testing approaches, and blockchain smart contract tests using Hardhat. It also covers continuous integration practices, test coverage expectations, and debugging techniques. The goal is to make the testing approach understandable for both technical and non-technical readers while preserving precise references to the actual test files.

## Project Structure
The repository organizes tests by feature area:
- Backend end-to-end scripts validate authentication, governance, attendance flows, IPFS uploads, numeric codes, device-bound biometric verification, WebSocket live events, export generation, timetable upload/start logic, and negative security cases.
- Contract tests under `contracts/test` validate Solidity contracts through Hardhat.
- Frontend code exists but no dedicated frontend test suite was found in the provided structure; this section documents recommended approaches based on the existing codebase.

```mermaid
graph TB
subgraph "Backend Tests"
A["Authentication & Roles"]
B["Device Biometric Auth"]
C["Identity Scan Flow"]
D["Numeric Code Attendance"]
E["Export & Timetable"]
F["Governance Bootstrap"]
G["Record Proposals"]
H["IPFS Uploads"]
I["WebSocket Live Events"]
J["Negative Security Cases"]
end
subgraph "Contract Tests"
K["AttendanceLedger"]
L["GovernanceRegistry"]
M["RecordAuditTrail"]
N["WorkloadLedger"]
end
A --> C
C --> D
D --> I
F --> G
G --> K
F --> L
G --> M
D --> N
```

**Diagram sources**
- [test_auth.py:1-21](file://backend/test_auth.py#L1-L21)
- [test_device_auth.py:1-38](file://backend/test_device_auth.py#L1-L38)
- [test_identity_scan.py:1-26](file://backend/test_identity_scan.py#L1-L26)
- [test_numeric_code.py:1-40](file://backend/test_numeric_code.py#L1-L40)
- [test_export.py:1-62](file://backend/test_export.py#L1-L62)
- [test_timetable.py:1-8](file://backend/test_timetable.py#L1-L8)
- [test_governance.py:1-27](file://backend/test_governance.py#L1-L27)
- [test_record_proposal.py:1-50](file://backend/test_record_proposal.py#L1-L50)
- [test_ipfs_upload.py:1-26](file://backend/test_ipfs_upload.py#L1-L26)
- [test_socket.py:1-34](file://backend/test_socket.py#L1-L34)
- [test_negative_cases.py:1-13](file://backend/test_negative_cases.py#L1-L13)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)

**Section sources**
- [test_auth.py:1-21](file://backend/test_auth.py#L1-L21)
- [test_timetable.py:1-8](file://backend/test_timetable.py#L1-L8)
- [test_timetable_v2.py:1-34](file://backend/test_timetable_v2.py#L1-L34)

## Core Components
The backend test suite is composed of focused end-to-end scripts that exercise real HTTP/WebSocket endpoints against a running Flask server or an in-process Flask test client. Each script defines:
- A preflight step checking `/health` and required dependencies.
- Authentication setup with unique emails and roles (HOD, Faculty, Student, Admin).
- Feature-specific steps with explicit status-code and error-code assertions.
- Cleanup routines that remove only rows created during the run.

Key components include:
- Authentication and role governance tests.
- Device-bound biometric credential enrollment and challenge-response flow.
- Identity verification with face embeddings and QR/session nonce validation.
- Numeric attendance code stability, rotation, brute-force protection, and code-only scans.
- Monthly attendance export to XLSX/CSV with summary sheets and professor scoping.
- Governance registry bootstrap and admin account creation.
- Record proposal and approval workflow with IPFS evidence and on-chain audit trail.
- IPFS evidence upload endpoint validation.
- WebSocket live session broadcasting and attendee roster access.
- Timetable upload, start-gate enforcement, faculty class listing, and Phase 2 workload/occurrence features.
- Negative security cases covering duplicate scans, nonce/device checks, and rate limiting.

**Section sources**
- [test_auth.py:1-21](file://backend/test_auth.py#L1-L21)
- [test_device_auth.py:1-38](file://backend/test_device_auth.py#L1-L38)
- [test_identity_scan.py:1-26](file://backend/test_identity_scan.py#L1-L26)
- [test_numeric_code.py:1-40](file://backend/test_numeric_code.py#L1-L40)
- [test_export.py:1-62](file://backend/test_export.py#L1-L62)
- [test_governance.py:1-27](file://backend/test_governance.py#L1-L27)
- [test_record_proposal.py:1-50](file://backend/test_record_proposal.py#L1-L50)
- [test_ipfs_upload.py:1-26](file://backend/test_ipfs_upload.py#L1-L26)
- [test_socket.py:1-34](file://backend/test_socket.py#L1-L34)
- [test_timetable.py:1-8](file://backend/test_timetable.py#L1-L8)
- [test_timetable_v2.py:1-34](file://backend/test_timetable_v2.py#L1-L34)
- [test_negative_cases.py:1-13](file://backend/test_negative_cases.py#L1-L13)

## Architecture Overview
The testing architecture spans three layers:
- Backend HTTP/WebSocket layer: End-to-end scripts call `/api/v1` endpoints and verify JSON responses, file exports, and Socket.IO events.
- Database layer: Tests use SQLAlchemy sessions directly to seed fixtures, assert row counts, and clean up scoped data. Some suites enforce disposable databases and migration guards.
- Blockchain layer: Integration tests interact with deployed contracts via RPC; contract tests run locally with Hardhat.

```mermaid
sequenceDiagram
participant Test as "Test Script"
participant Flask as "Flask App"
participant DB as "Database"
participant Chain as "Blockchain Node"
participant IPFS as "IPFS Service"
Test->>Flask : GET /health
Flask-->>Test : {status : ok, dependencies}
Test->>Flask : POST /auth/register/{role}
Flask->>DB : Create User + Profile
DB-->>Flask : Persisted user
Flask-->>Test : {user, token}
Test->>Flask : POST /attendance/scan
Flask->>Chain : lockAttendance()
Chain-->>Flask : tx_hash
Flask->>DB : Mirror check-in
DB-->>Flask : Acknowledged
Flask-->>Test : {status : locked, transaction_hash}
Test->>IPFS : Verify CID gateway (optional)
IPFS-->>Test : Reachable or note
```

**Diagram sources**
- [test_identity_scan.py:177-189](file://backend/test_identity_scan.py#L177-L189)
- [test_identity_scan.py:345-355](file://backend/test_identity_scan.py#L345-L355)
- [test_export.py:264-273](file://backend/test_export.py#L264-L273)
- [test_record_proposal.py:214-230](file://backend/test_record_proposal.py#L214-L230)
- [test_ipfs_upload.py:84-112](file://backend/test_ipfs_upload.py#L84-L112)

## Detailed Component Analysis

### Backend Authentication and Role Governance
- Purpose: Validate registration, login, JWT handling, profile metadata CID behavior, and role-based access control.
- Approach:
  - Preflight checks `/health`.
  - Registration paths for HOD/Faculty/Student with whitelist and domain validation.
  - Login returns tokens per role; wrong password and unknown email return generic 401 errors.
  - `/auth/me` validates missing/malformed/expired tokens and returns correct profiles.
  - IPFS profile metadata includes name and identifier but never leaks email/password.
  - `require_auth(roles=[...])` blocks insufficient roles with 403.
- Data isolation: Unique run IDs and cleanup functions delete only rows created during the run.

```mermaid
flowchart TD
Start(["Start Auth Tests"]) --> Health["GET /health"]
Health --> RegisterHOD["POST /auth/register/hod"]
RegisterHOD --> RegisterFaculty["POST /auth/register/faculty"]
RegisterFaculty --> RegisterStudent["POST /auth/register/student"]
RegisterStudent --> LoginAll["Login HOD/Faculty/Student"]
LoginAll --> MeEndpoints["GET /auth/me with tokens"]
MeEndpoints --> ProfileCID["Assert profile_cid matches registration"]
ProfileCID --> RoleGate["require_auth(roles) blocked/allowed"]
RoleGate --> Cleanup["Cleanup test rows"]
```

**Diagram sources**
- [test_auth.py:153-157](file://backend/test_auth.py#L153-L157)
- [test_auth.py:159-219](file://backend/test_auth.py#L159-L219)
- [test_auth.py:221-356](file://backend/test_auth.py#L221-L356)
- [test_auth.py:359-487](file://backend/test_auth.py#L359-L487)
- [test_auth.py:490-556](file://backend/test_auth.py#L490-L556)

**Section sources**
- [test_auth.py:1-21](file://backend/test_auth.py#L1-L21)
- [test_auth.py:153-157](file://backend/test_auth.py#L153-L157)
- [test_auth.py:159-219](file://backend/test_auth.py#L159-L219)
- [test_auth.py:221-356](file://backend/test_auth.py#L221-L356)
- [test_auth.py:359-487](file://backend/test_auth.py#L359-L487)
- [test_auth.py:490-556](file://backend/test_auth.py#L490-L556)

### Device-Bound Biometric Credential Flow
- Purpose: Validate enrollment secret issuance, HMAC challenge-response, single-use challenges, TTL expiration, device mismatch, and admin rebind clearing secrets.
- Approach:
  - Preflight checks `/health` and dependency configuration.
  - Registration-only student path ensures device routes create missing Student rows on demand.
  - Enrollment returns a one-time secret; second enrollment rejected.
  - Challenge -> HMAC response yields a short-lived verification token.
  - Token completes a scan that locks attendance on-chain.
  - Wrong HMAC, replayed challenge, expired challenge, and wrong device are rejected with specific error codes.
  - Admin rebind clears the old secret; subsequent verification fails.

```mermaid
sequenceDiagram
participant Test as "Device Auth Test"
participant Flask as "Flask App"
participant DB as "Database"
participant Chain as "Blockchain Node"
Test->>Flask : POST /students/device/enroll
Flask->>DB : Store device_secret once
Flask-->>Test : {device_secret}
Test->>Flask : GET /students/identity/challenge
Flask-->>Test : {challenge, expires_in}
Test->>Flask : POST /students/verify-identity-device
Flask-->>Test : {verification_token, method}
Test->>Flask : POST /attendance/scan
Flask->>Chain : lockAttendance()
Chain-->>Flask : tx_hash
Flask-->>Test : {status : locked, transaction_hash}
```

**Diagram sources**
- [test_device_auth.py:174-184](file://backend/test_device_auth.py#L174-L184)
- [test_device_auth.py:355-371](file://backend/test_device_auth.py#L355-L371)
- [test_device_auth.py:389-402](file://backend/test_device_auth.py#L389-L402)
- [test_device_auth.py:405-424](file://backend/test_device_auth.py#L405-L424)

**Section sources**
- [test_device_auth.py:1-38](file://backend/test_device_auth.py#L1-L38)
- [test_device_auth.py:174-184](file://backend/test_device_auth.py#L174-L184)
- [test_device_auth.py:355-371](file://backend/test_device_auth.py#L355-L371)
- [test_device_auth.py:389-402](file://backend/test_device_auth.py#L389-L402)
- [test_device_auth.py:405-424](file://backend/test_device_auth.py#L405-L424)

### Identity Verification and Scan Validation
- Purpose: Validate face enrollment, device binding, identity verification, session QR rotation, and scan checks including nonce validity, device matching, and on-chain locking.
- Approach:
  - Preflight checks backend reachability and dependencies.
  - Enroll face embedding and register device.
  - Verify identity produces a 30-second verification token.
  - Start session and fetch rotating QR nonce.
  - Valid scan locks attendance on-chain; re-scan is blocked.
  - Fake/aged nonce and wrong device are rejected with specific checks.
  - Stranger’s face is rejected below threshold.

```mermaid
flowchart TD
Start(["Identity Scan Tests"]) --> EnrollFace["Enroll Face"]
EnrollFace --> RegisterDevice["Register Device"]
RegisterDevice --> VerifyIdentity["Verify Identity -> Token"]
VerifyIdentity --> StartSession["Start Session -> QR Nonce"]
StartSession --> ValidScan["Valid Scan -> Locked On-Chain"]
ValidScan --> RescanBlocked["Re-scan Blocked"]
ValidScan --> BadNonce["Fake/Aged Nonce Rejected"]
ValidScan --> BadDevice["Wrong Device Rejected"]
VerifyIdentity --> StrangerFace["Stranger Face Rejected"]
```

**Diagram sources**
- [test_identity_scan.py:177-189](file://backend/test_identity_scan.py#L177-L189)
- [test_identity_scan.py:266-305](file://backend/test_identity_scan.py#L266-L305)
- [test_identity_scan.py:308-342](file://backend/test_identity_scan.py#L308-L342)
- [test_identity_scan.py:345-414](file://backend/test_identity_scan.py#L345-L414)

**Section sources**
- [test_identity_scan.py:1-26](file://backend/test_identity_scan.py#L1-L26)
- [test_identity_scan.py:177-189](file://backend/test_identity_scan.py#L177-L189)
- [test_identity_scan.py:266-305](file://backend/test_identity_scan.py#L266-L305)
- [test_identity_scan.py:308-342](file://backend/test_identity_scan.py#L308-L342)
- [test_identity_scan.py:345-414](file://backend/test_identity_scan.py#L345-L414)

### Numeric Attendance Code and Brute-Force Protection
- Purpose: Validate rolling numeric code stability within rotation windows, rotation behavior, valid scans, re-scan blocking, wrong code rejection, brute-force rate limiting, and code-only scans without session_id.
- Approach:
  - Preflight checks backend health and blockchain RPC configuration.
  - Auth setup creates faculty/student and owned class.
  - Enroll face and register device.
  - Start session and assert numeric_code shape and HMAC derivation.
  - Valid code scan locks attendance on-chain; re-scan blocked.
  - Wrong code returns code_mismatch; after MAX_WRONG_CODE_ATTEMPTS, 429 too_many_attempts.
  - Student cannot fetch QR; code-only scans resolve session and mirror check-ins.

```mermaid
flowchart TD
Start(["Numeric Code Tests"]) --> Setup["Auth Setup + Class"]
Setup --> Enroll["Enroll Face + Register Device"]
Enroll --> Session["Start Session + Rotation Seconds"]
Session --> StableCode["Code Stable Within Window"]
StableCode --> RotateCode["Code Rotates After Window"]
RotateCode --> ValidScan["Valid Code Scan -> Locked"]
ValidScan --> RescanBlocked["Re-scan Blocked"]
ValidScan --> WrongCode["Wrong Code -> code_mismatch"]
WrongCode --> BruteForce["Brute Force -> 429 too_many_attempts"]
RotateCode --> CodeOnly["Code-Only Scan -> Locked + checked_in_at"]
```

**Diagram sources**
- [test_numeric_code.py:240-247](file://backend/test_numeric_code.py#L240-L247)
- [test_numeric_code.py:303-333](file://backend/test_numeric_code.py#L303-L333)
- [test_numeric_code.py:336-359](file://backend/test_numeric_code.py#L336-L359)
- [test_numeric_code.py:362-416](file://backend/test_numeric_code.py#L362-L416)
- [test_numeric_code.py:445-515](file://backend/test_numeric_code.py#L445-L515)

**Section sources**
- [test_numeric_code.py:1-40](file://backend/test_numeric_code.py#L1-L40)
- [test_numeric_code.py:240-247](file://backend/test_numeric_code.py#L240-L247)
- [test_numeric_code.py:303-333](file://backend/test_numeric_code.py#L303-L333)
- [test_numeric_code.py:336-359](file://backend/test_numeric_code.py#L336-L359)
- [test_numeric_code.py:362-416](file://backend/test_numeric_code.py#L362-L416)
- [test_numeric_code.py:445-515](file://backend/test_numeric_code.py#L445-L515)

### Monthly Attendance Export and Timetable Listing
- Purpose: Validate monthly attendance export to XLSX/CSV, summary sheet calculations, professor scoping, timetable class listing, and permission guards.
- Approach:
  - In-process Flask test client; no external server or chain node.
  - Seed classes, sessions, and check-ins; mock IPFS pinning and chain writes via ChainDouble.
  - Assert headers, rows, summary counts, local month boundary, empty month behavior.
  - HOD lists every scheduled class newest first; professor filter returns scoped rows.
  - Faculty/student forbidden; bad month/format rejected; professor scope conflicts validated.

```mermaid
flowchart TD
Start(["Export & Timetable Tests"]) --> Preflight["Preflight + Mocks"]
Preflight --> SeedData["Seed Classes/Sessions/Check-ins"]
SeedData --> ExportXLSX["Export XLSX All Classes"]
ExportXLSX --> SummarySheet["Summary Sheet Counts"]
SummarySheet --> ExportCSV["Export CSV Same Rows"]
ExportCSV --> SingleClass["Filter by class_id"]
SingleClass --> MonthBoundary["Local Month Boundary"]
MonthBoundary --> Permissions["Forbidden Roles + Bad Inputs"]
Permissions --> TimetableList["HOD List Classes + Filter"]
TimetableList --> ScopeConflicts["Scope Conflicts + Guards"]
```

**Diagram sources**
- [test_export.py:264-273](file://backend/test_export.py#L264-L273)
- [test_export.py:321-403](file://backend/test_export.py#L321-L403)
- [test_export.py:405-506](file://backend/test_export.py#L405-L506)
- [test_export.py:509-655](file://backend/test_export.py#L509-L655)

**Section sources**
- [test_export.py:1-62](file://backend/test_export.py#L1-L62)
- [test_export.py:264-273](file://backend/test_export.py#L264-L273)
- [test_export.py:321-403](file://backend/test_export.py#L321-L403)
- [test_export.py:405-506](file://backend/test_export.py#L405-L506)
- [test_export.py:509-655](file://backend/test_export.py#L509-L655)

### Governance Registry Bootstrap
- Purpose: Validate system admin bootstrap, root lock permanence, ADMIN user creation, and governance status endpoints.
- Approach:
  - Preflight checks backend health and bootstrap secret configuration.
  - Public governance status read before bootstrap.
  - Wrong secret rejected; successful bootstrap locks root on-chain and creates ADMIN.
  - Second bootstrap rejected; status reflects locked state and admin existence.
  - Admin login and `/auth/me` confirm role ADMIN.

```mermaid
sequenceDiagram
participant Test as "Governance Test"
participant Flask as "Flask App"
participant Chain as "Blockchain Node"
Test->>Flask : GET /governance/status
Flask-->>Test : {locked, rootAdmin, adminUserExists}
Test->>Flask : POST /auth/bootstrap/admin
Flask->>Chain : lockRoot()
Chain-->>Flask : tx_hash
Flask-->>Test : {locked : true, rootAdmin, user : ADMIN}
Test->>Flask : POST /auth/login (ADMIN)
Flask-->>Test : {token}
Test->>Flask : GET /auth/me
Flask-->>Test : {user.role : ADMIN}
```

**Diagram sources**
- [test_governance.py:106-132](file://backend/test_governance.py#L106-L132)
- [test_governance.py:160-186](file://backend/test_governance.py#L160-L186)
- [test_governance.py:199-234](file://backend/test_governance.py#L199-L234)

**Section sources**
- [test_governance.py:1-27](file://backend/test_governance.py#L1-L27)
- [test_governance.py:106-132](file://backend/test_governance.py#L106-L132)
- [test_governance.py:160-186](file://backend/test_governance.py#L160-L186)
- [test_governance.py:199-234](file://backend/test_governance.py#L199-L234)

### Record Proposal and Approval Workflow
- Purpose: Validate record-change proposals with IPFS evidence, on-chain Pending/Executed states, signature counting, and role-based approvals.
- Approach:
  - Preflight registers users and checks backend dependencies including audit-trail contract.
  - Missing CID proposal rejected; valid proposal creates Pending on-chain and local mirror.
  - Read from chain shows Pending with one signature.
  - HOD approve executes on-chain, emits RecordUpdated event, updates local grade.
  - Re-approval blocked; ADMIN cannot approve; FACULTY spoofing HOD rejected.
  - Unknown proposal ID rejected; pending list excludes executed proposals.

```mermaid
sequenceDiagram
participant Test as "Record Proposal Test"
participant Flask as "Flask App"
participant Chain as "Blockchain Node"
participant IPFS as "IPFS Service"
Test->>Flask : POST /records/propose
Flask->>IPFS : Pin evidence (CID)
Flask->>Chain : propose(field, oldValue, newValue, ipfsCid)
Chain-->>Flask : onchain_proposal_id
Flask-->>Test : {status : Pending, transaction_hash}
Test->>Flask : GET /records/{id}
Flask-->>Test : {status : Pending, signatureCount : 1}
Test->>Flask : POST /records/{id}/approve (HOD)
Flask->>Chain : approve()
Chain-->>Flask : RecordUpdated event
Flask-->>Test : {status : Executed, signature_count : 2}
```

**Diagram sources**
- [test_record_proposal.py:214-230](file://backend/test_record_proposal.py#L214-L230)
- [test_record_proposal.py:246-274](file://backend/test_record_proposal.py#L246-L274)
- [test_record_proposal.py:294-318](file://backend/test_record_proposal.py#L294-L318)
- [test_record_proposal.py:332-359](file://backend/test_record_proposal.py#L332-L359)

**Section sources**
- [test_record_proposal.py:1-50](file://backend/test_record_proposal.py#L1-L50)
- [test_record_proposal.py:214-230](file://backend/test_record_proposal.py#L214-L230)
- [test_record_proposal.py:246-274](file://backend/test_record_proposal.py#L246-L274)
- [test_record_proposal.py:294-318](file://backend/test_record_proposal.py#L294-L318)
- [test_record_proposal.py:332-359](file://backend/test_record_proposal.py#L332-L359)

### IPFS Evidence Upload Endpoint
- Purpose: Validate evidence upload, CID format, gateway reachability, and input validation (missing file, wrong type, oversized file).
- Approach:
  - Preflight registers/logs in a faculty user and checks IPFS configuration.
  - Upload small PNG returns valid CID and gateway URL.
  - Gateway URL reachable over HTTPS (non-200 is noted for local daemon propagation lag).
  - Missing file field, wrong file type (.txt), and oversized file (>10 MB) rejected with specific errors.

```mermaid
flowchart TD
Start(["IPFS Upload Tests"]) --> Preflight["Register Faculty + Check IPFS Config"]
Preflight --> UploadPNG["Upload Small PNG -> CID + Gateway URL"]
UploadPNG --> GatewayReachable["Gateway URL Reachable"]
GatewayReachable --> MissingFile["Missing File -> 400"]
MissingFile --> WrongType["Wrong Type (.txt) -> 400"]
WrongType --> Oversized["Oversized (>10MB) -> 400"]
```

**Diagram sources**
- [test_ipfs_upload.py:84-112](file://backend/test_ipfs_upload.py#L84-L112)
- [test_ipfs_upload.py:115-131](file://backend/test_ipfs_upload.py#L115-L131)
- [test_ipfs_upload.py:134-152](file://backend/test_ipfs_upload.py#L134-L152)
- [test_ipfs_upload.py:155-188](file://backend/test_ipfs_upload.py#L155-L188)

**Section sources**
- [test_ipfs_upload.py:1-26](file://backend/test_ipfs_upload.py#L1-L26)
- [test_ipfs_upload.py:84-112](file://backend/test_ipfs_upload.py#L84-L112)
- [test_ipfs_upload.py:115-131](file://backend/test_ipfs_upload.py#L115-L131)
- [test_ipfs_upload.py:134-152](file://backend/test_ipfs_upload.py#L134-L152)
- [test_ipfs_upload.py:155-188](file://backend/test_ipfs_upload.py#L155-L188)

### WebSocket Live Attendance Events
- Purpose: Validate Socket.IO connection authentication, room joining permissions, live broadcast of student check-ins, attendee roster access, session end, and post-end scan rejection.
- Approach:
  - Preflight checks backend health and dependencies.
  - Auth setup registers conductor, other faculty, and two students; enroll faces and bind devices.
  - Conductor joins session room; student and other faculty join refused.
  - First scan broadcasts student_checked_in count 1; second scan increments count 2.
  - Attendees endpoint returns oldest-first list; student cannot end session.
  - Post-end scan rejected with session_ended.

```mermaid
sequenceDiagram
participant Test as "Socket Test"
participant Flask as "Flask App"
participant Sock as "Socket.IO Server"
participant Client as "LiveClient"
Test->>Flask : POST /session/start
Flask-->>Test : {session.id}
Test->>Sock : Connect with token
Sock-->>Client : joined (conductor)
Test->>Flask : POST /attendance/scan (QR nonce)
Flask-->>Test : {status : locked}
Sock-->>Client : student_checked_in {count : 1}
Test->>Flask : POST /attendance/scan (numeric code)
Flask-->>Test : {status : locked}
Sock-->>Client : student_checked_in {count : 2}
Test->>Flask : GET /session/{id}/attendees
Flask-->>Test : {attendees, count : 2}
Test->>Flask : POST /session/{id}/end
Flask-->>Test : {session.ended_at}
Sock-->>Client : session_ended {count : 2}
```

**Diagram sources**
- [test_socket.py:292-300](file://backend/test_socket.py#L292-L300)
- [test_socket.py:359-384](file://backend/test_socket.py#L359-L384)
- [test_socket.py:397-442](file://backend/test_socket.py#L397-L442)
- [test_socket.py:445-491](file://backend/test_socket.py#L445-L491)

**Section sources**
- [test_socket.py:1-34](file://backend/test_socket.py#L1-L34)
- [test_socket.py:292-300](file://backend/test_socket.py#L292-L300)
- [test_socket.py:359-384](file://backend/test_socket.py#L359-L384)
- [test_socket.py:397-442](file://backend/test_socket.py#L397-L442)
- [test_socket.py:445-491](file://backend/test_socket.py#L445-L491)

### Timetable Upload, Start-Gate Enforcement, and Faculty Listings
- Purpose: Validate timetable CSV/XLSX upload, weekday/time parsing, partial success, malformed inputs, start-gate boundaries, substitute redemption, faculty class listing, and ownership scoping.
- Approach:
  - Uses Flask test client with in-memory SQLite; patches clock for boundary checks.
  - Successful CSV/XLSX uploads create ScheduledClass rows with UTC timestamps.
  - Partial success returns rejected rows with reasons; malformed files/headers rejected.
  - Start gates enforce too_early/too_late and professor ownership; grace period configurable.
  - Faculty classes listing returns owned classes ordered by UTC startTime with outcomes.

```mermaid
flowchart TD
Start(["Timetable Tests"]) --> Auth["Inline Registration/Login"]
Auth --> UploadCSV["Upload CSV + Validate Rows"]
UploadCSV --> UploadXLSX["Upload XLSX + Validate Rows"]
UploadXLSX --> PartialSuccess["Partial Success + Rejections"]
PartialSuccess --> Malformed["Malformed Files/Headers"]
Malformed --> Gates["Start-Gate Boundaries + Substitute"]
Gates --> FacultyListing["Faculty Classes Listing + Ownership"]
```

**Diagram sources**
- [test_timetable.py:97-147](file://backend/test_timetable.py#L97-L147)
- [test_timetable.py:187-217](file://backend/test_timetable.py#L187-L217)
- [test_timetable.py:257-311](file://backend/test_timetable.py#L257-L311)
- [test_timetable.py:313-373](file://backend/test_timetable.py#L313-L373)
- [test_timetable.py:414-551](file://backend/test_timetable.py#L414-L551)
- [test_timetable.py:553-641](file://backend/test_timetable.py#L553-L641)

**Section sources**
- [test_timetable.py:1-8](file://backend/test_timetable.py#L1-L8)
- [test_timetable.py:97-147](file://backend/test_timetable.py#L97-L147)
- [test_timetable.py:187-217](file://backend/test_timetable.py#L187-L217)
- [test_timetable.py:257-311](file://backend/test_timetable.py#L257-L311)
- [test_timetable.py:313-373](file://backend/test_timetable.py#L313-L373)
- [test_timetable.py:414-551](file://backend/test_timetable.py#L414-L551)
- [test_timetable.py:553-641](file://backend/test_timetable.py#L553-L641)

### Phase 2 Workload, Directory, Pattern, Occurrence, and Attendance Views
- Purpose: Validate Phase 2.1–2.9 features including workload sessions, directory imports, weekly patterns, occurrence generation, term activation, legacy mapping, and attendance views.
- Approach:
  - Runs in-process with mocked IPFS and ChainDouble; requires disposable PostgreSQL database with migrations.
  - Seeds absolute-time classes and asserts start-gate rejections (too_late/class_already_logged).
  - Auto-flag job flags UNCONDUCTED or resolves CONDUCTED_ZERO_STUDENTS; bounded sweep restricted to run-owned classes.
  - Directory/pattern imports atomic/idempotent; dry runs, scoped listings, logged code delivery, and rate limits.
  - Occurrences generated with future clock; closures preserve started sessions; clashes validated.
  - Read views cover weeks, lab blocks, warnings, scope, and student week selection.
  - Legacy mapping append-only; guard triggers prevent unsafe deletes; race conditions tested with FOR SHARE locks.

```mermaid
flowchart TD
Start(["Phase 2 Tests"]) --> Preflight["Disposable DB + Migrations"]
Preflight --> SeedClasses["Seed Absolute-Time Classes"]
SeedClasses --> StartGates["Too Late / Too Early Gates"]
StartGates --> AutoFlag["Auto-Flag UNCONDUCTED / Resolve CONDUCTED"]
AutoFlag --> DirectoryPattern["Directory + Pattern Imports"]
DirectoryPattern --> Occurrences["Occurrences Generation + Closures"]
Occurrences --> Views["Read Views + Student Week"]
Views --> LegacyMapping["Legacy Mapping + Guard Triggers"]
```

**Diagram sources**
- [test_timetable_v2.py:604-693](file://backend/test_timetable_v2.py#L604-L693)
- [test_timetable_v2.py:696-736](file://backend/test_timetable_v2.py#L696-L736)
- [test_timetable_v2.py:739-760](file://backend/test_timetable_v2.py#L739-L760)
- [test_timetable_v2.py:304-318](file://backend/test_timetable_v2.py#L304-L318)

**Section sources**
- [test_timetable_v2.py:1-34](file://backend/test_timetable_v2.py#L1-L34)
- [test_timetable_v2.py:604-693](file://backend/test_timetable_v2.py#L604-L693)
- [test_timetable_v2.py:696-736](file://backend/test_timetable_v2.py#L696-L736)
- [test_timetable_v2.py:739-760](file://backend/test_timetable_v2.py#L739-L760)
- [test_timetable_v2.py:304-318](file://backend/test_timetable_v2.py#L304-L318)

### Negative Security Cases
- Purpose: Validate duplicate scan rejection, invalid/expired nonce rejection, and mismatched device ID at both verify-identity and scan endpoints.
- Approach:
  - Registers and logs in HOD/Faculty/Student; enrolls face and binds device.
  - Starts session and obtains verification token.
  - Duplicate scan rejected; invalid nonce rejected; wrong device rejected at verify-identity and scan layers.

```mermaid
flowchart TD
Start(["Negative Security Tests"]) --> Setup["Setup Auth + Enroll Face + Bind Device"]
Setup --> Session["Start Session + Get Nonce"]
Session --> DuplicateScan["Duplicate Scan Rejected"]
Session --> InvalidNonce["Invalid Nonce Rejected"]
Session --> WrongDevice["Wrong Device Rejected (Verify + Scan)"]
```

**Diagram sources**
- [test_negative_cases.py:49-136](file://backend/test_negative_cases.py#L49-L136)
- [test_negative_cases.py:138-186](file://backend/test_negative_cases.py#L138-L186)
- [test_negative_cases.py:198-345](file://backend/test_negative_cases.py#L198-L345)

**Section sources**
- [test_negative_cases.py:1-13](file://backend/test_negative_cases.py#L1-L13)
- [test_negative_cases.py:49-136](file://backend/test_negative_cases.py#L49-L136)
- [test_negative_cases.py:138-186](file://backend/test_negative_cases.py#L138-L186)
- [test_negative_cases.py:198-345](file://backend/test_negative_cases.py#L198-L345)

### Frontend Component Testing Approaches
No dedicated frontend test suite was found in the provided structure. Recommended approaches based on the existing frontend code:
- Unit tests for React components using React Testing Library and Jest/Vitest.
- API mocking strategies using MSW or Sinon to stub `lib/api.js`, `lib/auth.js`, and socket interactions.
- User interaction testing for pages like LoginPage, StudentPage, InstructorPage, and Attendance.
- Snapshot testing for UI components such as Button, Card, Spinner, StatusBanner.
- Network request interception to simulate success/failure scenarios for attendance scans, QR fetching, and session management.

[No sources needed since this section provides general guidance]

## Dependency Analysis
Backend tests depend on:
- Flask application factory and extensions (SQLAlchemy, Redis, SocketIO).
- External services: Hardhat node for blockchain RPC, IPFS daemon or Web3.Storage fallback, PostgreSQL database.
- Utilities: ChainDouble to intercept ledger writes in memory; openpyxl for XLSX parsing; PIL for synthetic images.

Contract tests depend on:
- Hardhat framework and configured networks/accounts.
- Deployed contracts: AttendanceLedger, GovernanceRegistry, RecordAuditTrail, WorkloadLedger.

```mermaid
graph TB
Tests["Backend Test Scripts"] --> Flask["Flask App"]
Flask --> DB["PostgreSQL"]
Flask --> Redis["Redis"]
Flask --> Chain["Hardhat Node"]
Flask --> IPFS["IPFS / Web3.Storage"]
Contracts["Hardhat Contract Tests"] --> Chain
Contracts --> ContractsJSON["Deployed Artifacts"]
```

**Diagram sources**
- [test_export.py:77-91](file://backend/test_export.py#L77-L91)
- [test_timetable_v2.py:191-210](file://backend/test_timetable_v2.py#L191-L210)
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)

**Section sources**
- [test_export.py:77-91](file://backend/test_export.py#L77-L91)
- [test_timetable_v2.py:191-210](file://backend/test_timetable_v2.py#L191-L210)
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)

## Performance Considerations
- Use in-process Flask test clients where possible to avoid network overhead (e.g., export and timetable tests).
- Mock external services (IPFS pinning, chain writes) to isolate backend logic and speed up runs.
- Limit database scope with unique run IDs and targeted cleanup to reduce I/O.
- For blockchain integration tests, prefer local Hardhat nodes and deploy only necessary contracts.
- Avoid heavy image processing in CI; use small synthetic images for face enrollment tests.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Backend unreachable: Ensure Flask server is running and environment variables match test expectations.
- IPFS daemon not running: Start `ipfs daemon` or configure WEB3_STORAGE_TOKEN for fallback.
- Hardhat node not available: Run `npm run node` and deploy required contracts before integration tests.
- Database schema mismatch: Apply migrations (e.g., migrate_2_9.sql) and ensure disposable test database naming conventions.
- Socket.IO connection failures: Verify server uses `socketio.run` and Redis is configured for message queue.
- Permission errors: Confirm role-based access controls and whitelist entries for HOD/Admin accounts.

**Section sources**
- [test_auth.py:590-641](file://backend/test_auth.py#L590-L641)
- [test_device_auth.py:580-621](file://backend/test_device_auth.py#L580-L621)
- [test_export.py:727-765](file://backend/test_export.py#L727-L765)
- [test_governance.py:251-295](file://backend/test_governance.py#L251-L295)
- [test_record_proposal.py:427-473](file://backend/test_record_proposal.py#L427-L473)
- [test_ipfs_upload.py:204-237](file://backend/test_ipfs_upload.py#L204-L237)
- [test_socket.py:563-607](file://backend/test_socket.py#L563-L607)
- [test_timetable.py:700-772](file://backend/test_timetable.py#L700-L772)
- [test_timetable_v2.py:529-564](file://backend/test_timetable_v2.py#L529-L564)

## Conclusion
EduLedger’s testing strategy combines focused backend end-to-end scripts, robust contract tests via Hardhat, and comprehensive coverage of authentication, attendance flows, governance, IPFS uploads, WebSocket events, and timetable operations. The tests emphasize clear preflight checks, explicit status/error assertions, scoped data isolation, and careful mocking of external services. Continuous integration should leverage these scripts with proper environment setup, disposable databases, and mocked external dependencies to ensure fast, reliable feedback.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Blockchain Testing with Hardhat
- Contract test suites validate AttendanceLedger, GovernanceRegistry, RecordAuditTrail, and WorkloadLedger.
- Hardhat configuration and package scripts manage local networks, accounts, and deployments.
- Integration tests interact with deployed contracts via RPC; contract tests run locally without external dependencies.

```mermaid
graph TB
HH["Hardhat CLI"] --> Config["hardhat.config.js"]
HH --> Tests["Contract Test Suites"]
Tests --> Contracts["Solidity Contracts"]
HH --> Scripts["Deployment Scripts"]
```

**Diagram sources**
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)

**Section sources**
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)