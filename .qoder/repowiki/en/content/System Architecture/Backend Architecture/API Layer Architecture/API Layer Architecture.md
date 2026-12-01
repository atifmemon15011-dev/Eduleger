# API Layer Architecture

<cite>
**Referenced Files in This Document**
- [app/__init__.py](file://backend/app/__init__.py)
- [app/api/__init__.py](file://backend/app/api/__init__.py)
- [app/config.py](file://backend/app/config.py)
- [app/extensions.py](file://backend/app/extensions.py)
- [app/api/errors.py](file://backend/app/api/errors.py)
- [app/api/auth.py](file://backend/app/api/auth.py)
- [app/services/auth.py](file://backend/app/services/auth.py)
- [app/api/health.py](file://backend/app/api/health.py)
- [app/api/students.py](file://backend/app/api/students.py)
- [app/api/sessions.py](file://backend/app/api/sessions.py)
- [app/api/attendance.py](file://backend/app/api/attendance.py)
- [app/api/faculty.py](file://backend/app/api/faculty.py)
- [app/api/admin.py](file://backend/app/api/admin.py)
- [app/api/governance.py](file://backend/app/api/governance.py)
- [app/api/grades.py](file://backend/app/api/grades.py)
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
This document explains the REST API layer architecture for the backend application. It focuses on modular endpoint organization by domain, request and response handling patterns, error management strategies, authentication middleware integration, role-based access control, input validation, API versioning, response formatting standards, HTTP status code conventions, security middleware usage, and performance optimization techniques at the API level. The goal is to make the system understandable for both developers and non-technical stakeholders while providing concrete references to source files.

## Project Structure
The API is implemented as a Flask application with a versioned blueprint mounted under `/api/v1`. Domain modules are organized as sibling blueprints under `app/api`, each responsible for a specific functional area such as authentication, attendance, faculty workload, governance, grades, students, sessions, admin operations, health checks, IPFS, records, and timetable.

```mermaid
graph TB
App["Flask Application<br/>create_app()"] --> Blueprint["Versioned Blueprint<br/>/api/v1"]
Blueprint --> Auth["auth.py"]
Blueprint --> Attendance["attendance.py"]
Blueprint --> Sessions["sessions.py"]
Blueprint --> Students["students.py"]
Blueprint --> Faculty["faculty.py"]
Blueprint --> Admin["admin.py"]
Blueprint --> Governance["governance.py"]
Blueprint --> Grades["grades.py"]
Blueprint --> Health["health.py"]
```

**Diagram sources**
- [app/__init__.py:63-66](file://backend/app/__init__.py#L63-L66)
- [app/api/__init__.py:9-13](file://backend/app/api/__init__.py#L9-L13)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/api/__init__.py:1-13](file://backend/app/api/__init__.py#L1-L13)

## Core Components
- Versioned API Blueprint: Centralizes all endpoints under `/api/v1` and registers domain modules.
- Authentication Middleware: A decorator validates JWT Bearer tokens, enforces roles, and attaches user context.
- Error Helper: A shared function returns consistent JSON errors with check, error code, message, and status.
- Configuration: Environment-driven settings for JWT, CORS, database, blockchain, IPFS, and feature toggles.
- Extensions: Shared SQLAlchemy and SocketIO instances initialized in the app factory.

Key responsibilities:
- Request parsing and validation within route handlers.
- Role-based authorization via decorator parameters.
- Consistent error responses across all endpoints.
- Secure token issuance and verification.
- External integrations (blockchain, IPFS, WebSocket).

**Section sources**
- [app/api/__init__.py:1-13](file://backend/app/api/__init__.py#L1-L13)
- [app/services/auth.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [app/config.py:23-174](file://backend/app/config.py#L23-L174)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)

## Architecture Overview
The API follows a layered pattern:
- Presentation Layer: Flask routes in domain modules handle HTTP requests and responses.
- Authorization Layer: Decorator-based middleware validates tokens and roles.
- Service Layer: Business logic is delegated to services (e.g., attendance_code, blockchain, audit_trail, workload).
- Data Layer: SQLAlchemy models and repositories interact with the database.
- External Integrations: Blockchain RPC calls, IPFS uploads, and WebSocket events are handled through services.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask Routes"
participant Auth as "require_auth()"
participant Service as "Domain Services"
participant DB as "SQLAlchemy"
participant Chain as "Blockchain"
participant IPFS as "IPFS"
Client->>API : POST /api/v1/attendance/scan
API->>Auth : Validate JWT + Role
Auth-->>API : g.user_id, g.role
API->>Service : Verify token, session nonce, device binding
Service->>DB : Read session, student, device
Service->>Chain : Check lock, lock attendance
Chain-->>Service : Transaction hash, block number
Service->>DB : Mirror check-in locally
Service->>API : Return success payload
API-->>Client : 200 {status, transaction_hash, ...}
```

**Diagram sources**
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [app/services/auth.py:37-125](file://backend/app/services/auth.py#L37-L125)

## Detailed Component Analysis

### Authentication and Authorization
- JWT Issuance: Login endpoint issues an HS256 JWT with claims including user ID and role. Token lifetime is configurable.
- Token Validation: require_auth decorator parses Authorization header, decodes JWT, checks expiration, and enforces optional role constraints.
- Context Injection: On success, sets g.user_id, g.role, and g.auth_claims for downstream handlers.
- Registration Flows: HOD, faculty, and student registration endpoints validate institutional email domains, uniqueness constraints, and persist profile metadata to IPFS.

```mermaid
flowchart TD
Start([Request]) --> ParseHeader["Parse Authorization Header"]
ParseHeader --> HasBearer{"Has 'Bearer'?"}
HasBearer --> |No| MissingToken["Return 401 missing_token"]
HasBearer --> |Yes| DecodeJWT["Decode JWT with HS256"]
DecodeJWT --> Valid{"Valid & Not Expired?"}
Valid --> |No| InvalidOrExpired["Return 401 invalid_token or token_expired"]
Valid --> RolesCheck{"Role Allowed?"}
RolesCheck --> |No| InsufficientRole["Return 403 insufficient_role"]
RolesCheck --> |Yes| InjectContext["Set g.user_id, g.role, g.auth_claims"]
InjectContext --> HandleRoute["Call Route Handler"]
HandleRoute --> End([Response])
```

**Diagram sources**
- [app/services/auth.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [app/api/auth.py:390-472](file://backend/app/api/auth.py#L390-L472)
- [app/services/auth.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Input Validation Patterns
- Body Parsing: Handlers use `request.get_json(silent=True)` and coerce types safely.
- Field Presence: Required fields are checked explicitly; missing fields return 400 with check "request".
- Domain Rules: Institutional email domain validation, uniqueness checks (email, employee_id, roll_number), and business gates (start_gate, workload rules).
- Code Path Validation: Numeric code vs nonce selection, conflict detection, and rate limiting for wrong codes.

Examples:
- Student identity challenge and device enrollment enforce field presence and type constraints.
- Grade correction proposals validate course code length, grade string length, and justification minimum length.

**Section sources**
- [app/api/students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [app/api/grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [app/api/auth.py:475-595](file://backend/app/api/auth.py#L475-L595)

### Error Management Strategy
- Unified Error Helper: All errors use `api_error(check, code, message, status)` returning a consistent JSON shape.
- Check Names: Each error identifies the failing stage (e.g., "auth", "request", "session_nonce", "onchain_lock").
- Status Codes:
  - 400: Bad request, missing fields, invalid inputs.
  - 401: Unauthorized, missing/expired/invalid token.
  - 403: Forbidden, insufficient role or mismatched device.
  - 404: Not found, unknown entities.
  - 409: Conflict, already registered, ended/inactive sessions, duplicate bindings.
  - 429: Rate limit exceeded for wrong code attempts.
  - 502/503: External service failures (blockchain, IPFS).

**Section sources**
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [app/api/attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [app/api/faculty.py:66-78](file://backend/app/api/faculty.py#L66-L78)
- [app/api/governance.py:27-39](file://backend/app/api/governance.py#L27-L39)

### API Versioning Strategy
- Blueprint Prefix: All endpoints are under `/api/v1`.
- Module Registration: Domain modules are imported after blueprint creation to register routes automatically.
- Extensibility: New versions can be added by creating new blueprints (e.g., api_v2) without affecting existing routes.

**Section sources**
- [app/api/__init__.py:1-13](file://backend/app/api/__init__.py#L1-L13)

### Response Formatting Standards
- Success Responses: Use `jsonify(...)` with explicit status codes (200, 201).
- Error Responses: Use `api_error(...)` returning `(response, status)`.
- Time Fields: ISO-8601 UTC strings using helper functions.
- QR Polling: Cache-Control headers set to prevent caching of rotating QR data.

**Section sources**
- [app/api/sessions.py:137-152](file://backend/app/api/sessions.py#L137-L152)
- [app/api/attendance.py:378-389](file://backend/app/api/attendance.py#L378-L389)

### Security Middleware Usage
- require_auth Decorator: Applied per endpoint with optional role lists.
- Role Enforcement: Enforced at route level; examples include FACULTY-only session start, STUDENT-only scan, ADMIN/HOD-only logs.
- Bootstrap Protection: One-time admin bootstrap uses a shared secret plus on-chain root lock instead of JWT.

**Section sources**
- [app/api/sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [app/api/attendance.py:167-199](file://backend/app/api/attendance.py#L167-L199)
- [app/api/governance.py:72-124](file://backend/app/api/governance.py#L72-L124)

### Concrete Endpoint Examples

#### Attendance Scan Flow
```mermaid
sequenceDiagram
participant Client as "Student App"
participant API as "/attendance/scan"
participant Auth as "require_auth(STUDENT)"
participant Service as "verification_token, attendance_code, blockchain"
participant DB as "Session, Student"
participant Chain as "AttendanceLedger"
Client->>API : POST {verification_token, device_id, session_id, nonce}
API->>Auth : Validate token + role
Auth-->>API : g.user_id = student_id
API->>Service : verify(verification_token)
Service-->>API : claims
API->>DB : Get session, check active + nonce match
API->>DB : Get student, check device binding
API->>Chain : is_locked(student_id, session_id)
Chain-->>API : false
API->>Chain : lock_attendance(student_id, session_id)
Chain-->>API : {transaction_hash, block_number, locked_at}
API->>DB : record_check_in(...)
API-->>Client : 200 {status, transaction_hash, checked_in_at}
```

**Diagram sources**
- [app/api/attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

#### Session Start and QR Rotation
```mermaid
flowchart TD
Start([Start Session]) --> ValidateClass["Validate class_id and ownership"]
ValidateClass --> GateCheck["start_gate(scheduled_class)"]
GateCheck --> Deny{"Denied?"}
Deny --> |Yes| ReturnError["Return gate error"]
Deny --> |No| CreateSession["Create AttendanceSession + rotate_nonce"]
CreateSession --> Commit["Commit session"]
Commit --> Respond["Return session + qr_poll_url + rotation_seconds"]
```

**Diagram sources**
- [app/api/sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)

#### Grade Correction Proposal
```mermaid
flowchart TD
Start([Propose Correction]) --> ValidateInput["Validate student_id, course_code, new_grade, justification"]
ValidateInput --> LockGrade["SELECT FOR UPDATE on Grade row"]
LockGrade --> Exists{"Grade exists?"}
Exists --> |No| NotFound["Return 404 grade_not_found"]
Exists --> |Yes| Locked{"Already locked?"}
Locked --> |Yes| Conflict["Return 409 grade_locked"]
Locked --> |No| UploadIPFS["Upload evidence to IPFS"]
UploadIPFS --> ProposeChain["audit_trail.propose_change(...)"]
ProposeChain --> MirrorDB["Create Proposal mirror + set grade.locked_by_proposal_id"]
MirrorDB --> Commit["Commit"]
Commit --> Respond["Return proposal + grade + chain receipt"]
```

**Diagram sources**
- [app/api/grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

## Dependency Analysis
The API depends on:
- Flask and Flask extensions (CORS, SQLAlchemy, SocketIO).
- Domain services for business logic (attendance_code, blockchain, audit_trail, workload, device_credential, verification_token).
- Models for data persistence.
- External systems: Blockchain RPC, IPFS, Redis (for live attendance and counters).

```mermaid
graph LR
API_Auth["api/auth.py"] --> Services_Auth["services/auth.py"]
API_Attendance["api/attendance.py"] --> Services_Blockchain["services/blockchain.py"]
API_Attendance --> Services_Verification["services/verification_token.py"]
API_Sessions["api/sessions.py"] --> Services_Timetable["services/timetable.py"]
API_Faculty["api/faculty.py"] --> Services_Workload["services/workload.py"]
API_Grades["api/grades.py"] --> Services_Audit["services/audit_trail.py"]
API_Health["api/health.py"] --> Config["config.py"]
```

**Diagram sources**
- [app/api/auth.py:1-39](file://backend/app/api/auth.py#L1-L39)
- [app/api/attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [app/api/sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [app/api/faculty.py:1-65](file://backend/app/api/faculty.py#L1-L65)
- [app/api/grades.py:1-45](file://backend/app/api/grades.py#L1-L45)
- [app/api/health.py:1-38](file://backend/app/api/health.py#L1-L38)

**Section sources**
- [app/api/__init__.py:9-13](file://backend/app/api/__init__.py#L9-L13)
- [app/config.py:23-174](file://backend/app/config.py#L23-L174)

## Performance Considerations
- Caching Strategies:
  - QR polling endpoint sets `Cache-Control: no-store` to ensure fresh nonce values on every poll.
  - Background scheduler rotates nonces periodically; lazy refresh fallback avoids stale QRs.
- Database Query Optimization:
  - Use of `with_for_update()` to serialize concurrent modifications on critical rows (grade corrections, directory entries).
  - Selective joins and ordering to minimize payload size and improve list queries.
- External Service Resilience:
  - Blockchain and IPFS errors are mapped to appropriate HTTP statuses (502/503) without blocking core flows.
  - WebSocket events are emitted asynchronously; failures are logged but do not break the primary response path.
- Rate Limiting:
  - Wrong code attempts are tracked per student and per session; excessive attempts return 429.

Recommendations:
- Introduce response caching for read-only endpoints where appropriate (e.g., faculty classes list) using ETag or conditional requests.
- Paginate large list endpoints (logs, colleagues) to reduce payload size.
- Monitor external service latency and implement circuit breakers for blockchain/IPFS calls.

**Section sources**
- [app/api/sessions.py:137-152](file://backend/app/api/sessions.py#L137-L152)
- [app/api/attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [app/api/grades.py:156-176](file://backend/app/api/grades.py#L156-L176)

## Troubleshooting Guide
Common issues and resolutions:
- Missing or invalid JWT: Ensure Authorization header includes valid Bearer token; check token expiration and issuer.
- Role mismatch: Verify user role matches endpoint requirements; inspect `g.role` in middleware.
- Session inactive or ended: Confirm session is active and not ended; rescan QR if nonce rotated.
- Device mismatch: Ensure device_id matches the student’s bound device; rebind via admin endpoint if needed.
- Blockchain unavailable: Check HARDHAT_RPC_URL and contract addresses; retry with backoff.
- IPFS upload failure: Verify IPFS_API_URL and credentials; fall back to pinning service if configured.

Diagnostic tips:
- Use health endpoint to verify dependency configuration.
- Review error responses for check and error codes to pinpoint failure stages.
- Enable logging in development to trace request flow and service interactions.

**Section sources**
- [app/api/health.py:11-38](file://backend/app/api/health.py#L11-L38)
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)

## Conclusion
The API layer is structured around clear domain modules, robust authentication and authorization, consistent error handling, and well-defined response formats. Versioning under `/api/v1` ensures stability while allowing future evolution. Security is enforced at multiple levels: JWT validation, role-based access control, device binding, and on-chain locks. Performance considerations include QR caching controls, efficient database queries, and resilient external integrations. This architecture supports scalable, secure, and maintainable growth as new features and versions are introduced.