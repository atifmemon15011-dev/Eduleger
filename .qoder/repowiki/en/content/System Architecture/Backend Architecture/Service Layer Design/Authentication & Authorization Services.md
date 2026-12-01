# Authentication & Authorization Services

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [students_api.py](file://backend/app/api/students.py)
- [attendance_api.py](file://backend/app/api/attendance.py)
- [webauthn_service.py](file://backend/app/services/webauthn.py)
- [device_credential_service.py](file://backend/app/services/device_credential.py)
- [verification_token_service.py](file://backend/app/services/verification_token.py)
- [student_model.py](file://backend/app/models/student.py)
- [sessions_api.py](file://backend/app/api/sessions.py)
- [session_model.py](file://backend/app/models/session.py)
- [admin_api.py](file://backend/app/api/admin.py)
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
This document explains the authentication and authorization implementation for the system, focusing on:
- Multi-factor authentication combining JWT-based login, device binding, and biometric verification.
- WebAuthn integration for fingerprint authentication through a simplified server-side stub.
- Device credential management using HMAC secrets stored securely on the device and verified via challenge-response.
- Verification token lifecycle for short-lived attendance operations.
- Role-based access control enforced by a JWT decorator.
- Security measures against replay attacks, including rotating session nonces, single-use challenges, purpose-scoped tokens, and on-chain locking.
- Practical examples for custom authentication providers, device registration flows, and session state handling.
- Common issues, debugging strategies, and performance optimization techniques.

## Project Structure
The authentication and authorization logic is implemented across API endpoints, services, and models:
- API layer exposes routes for registration, login, identity verification, device enrollment, and attendance scanning.
- Service layer provides reusable security primitives: password hashing, JWT protection, WebAuthn stubs, device credential management, and verification token minting/validation.
- Model layer defines core entities such as users, roles, students, sessions, and their relationships.

```mermaid
graph TB
Client["Client App<br/>Web / Mobile"] --> AuthAPI["Authentication API<br/>POST /auth/login<br/>GET /auth/me"]
Client --> StudentsAPI["Student Identity API<br/>Device enrollment<br/>Challenge + HMAC verify"]
Client --> AttendanceAPI["Attendance API<br/>verify-identity<br/>scan"]
AttendanceAPI --> SessionsAPI["Session API<br/>start / qr / end"]
AuthAPI --> AuthService["Auth Service<br/>JWT decode / role check"]
StudentsAPI --> DeviceCred["Device Credential Service<br/>HMAC secret + challenge"]
AttendanceAPI --> VerifToken["Verification Token Service<br/>short-lived JWT"]
AttendanceAPI --> WebAuthn["WebAuthn Service<br/>fingerprint assertion stub"]
AuthService --> UserModels["User / Role Models"]
StudentsAPI --> StudentModel["Student Model"]
SessionsAPI --> SessionModel["Session Model"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [students_api.py:182-366](file://backend/app/api/students.py#L182-L366)
- [attendance_api.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [webauthn_service.py:26-57](file://backend/app/services/webauthn.py#L26-L57)
- [device_credential_service.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token_service.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [students_api.py:1-20](file://backend/app/api/students.py#L1-L20)
- [attendance_api.py:1-8](file://backend/app/api/attendance.py#L1-L8)

## Core Components
- Authentication endpoints handle user registration, login, and profile retrieval with JWT issuance and validation.
- Role-based access control uses a decorator to validate Bearer tokens and enforce allowed roles.
- Student identity endpoints manage device binding, one-time secret enrollment, challenge issuance, and HMAC-based verification.
- Attendance endpoints support face matching and WebAuthn stub verification, issuing short-lived verification tokens used for scanning.
- Session endpoints manage live class sessions with rotating nonces to prevent QR replay.
- Models define users, roles, student profiles, and session data structures.

Key responsibilities:
- Password hashing and verification use Argon2id.
- JWT tokens are HS256-signed with an application secret.
- Device credentials rely on HMAC-SHA256 challenge-response with Redis-backed single-use challenges.
- Verification tokens are purpose-scoped to attendance verification and expire quickly.
- Session nonces rotate periodically and are validated at scan time.

**Section sources**
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [device_credential_service.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token_service.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [session_model.py:33-69](file://backend/app/models/session.py#L33-L69)

## Architecture Overview
The multi-factor authentication flow combines:
- Login with email/password producing an 8-hour JWT.
- Device binding to associate a client-generated device ID with the authenticated student.
- Biometric verification via either face embedding or WebAuthn assertion.
- Short-lived verification tokens scoped to attendance verification.
- Session-based nonce validation during attendance scanning.
- On-chain locking to prevent duplicate check-ins.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant AuthAPI as "Auth API"
participant StudentsAPI as "Students API"
participant AttendanceAPI as "Attendance API"
participant SessionsAPI as "Sessions API"
participant AuthService as "Auth Service"
participant DeviceCred as "Device Credential Service"
participant VerifToken as "Verification Token Service"
participant WebAuthn as "WebAuthn Service"
Client->>AuthAPI : POST /auth/login (email, password)
AuthAPI->>AuthService : verify_password()
AuthService-->>AuthAPI : valid
AuthAPI-->>Client : {token, user}
Client->>StudentsAPI : POST /student/register-device (device_id)
StudentsAPI-->>Client : {student, already_bound}
Client->>StudentsAPI : POST /students/device/enroll (device_id)
StudentsAPI->>DeviceCred : generate_secret()
DeviceCred-->>StudentsAPI : secret
StudentsAPI-->>Client : {device_secret, algorithm}
Client->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>DeviceCred : issue_challenge()
DeviceCred-->>StudentsAPI : {challenge, ttl}
StudentsAPI-->>Client : {challenge, expires_in}
Client->>StudentsAPI : POST /students/verify-identity-device (device_id, challenge, response)
StudentsAPI->>DeviceCred : consume_challenge(), response_matches()
DeviceCred-->>StudentsAPI : ok
StudentsAPI->>VerifToken : mint(student_id, method="device-biometric")
VerifToken-->>StudentsAPI : {token, expires_at}
StudentsAPI-->>Client : {verification_token, method, expires_at}
Client->>AttendanceAPI : POST /attendance/verify-identity (face_image OR webauthn_assertion)
AttendanceAPI->>WebAuthn : verify_assertion() (stub)
AttendanceAPI->>VerifToken : mint(student_id, method="face"/"webauthn")
VerifToken-->>AttendanceAPI : {token, expires_at}
AttendanceAPI-->>Client : {verification_token, method, expires_at}
Client->>SessionsAPI : POST /session/start (class_id)
SessionsAPI-->>Client : {session, qr_poll_url, rotation_seconds}
Client->>AttendanceAPI : POST /attendance/scan (verification_token, device_id, session_id, nonce/code)
AttendanceAPI->>VerifToken : verify(token)
AttendanceAPI-->>Client : {status : locked, transaction_hash}
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [students_api.py:129-366](file://backend/app/api/students.py#L129-L366)
- [attendance_api.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [sessions_api.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [webauthn_service.py:26-57](file://backend/app/services/webauthn.py#L26-L57)
- [device_credential_service.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token_service.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

## Detailed Component Analysis

### Authentication Endpoints and JWT Flow
- Registration endpoints create users with hashed passwords and optional IPFS profile metadata.
- Login endpoint validates credentials and returns an 8-hour JWT containing user identity and role.
- Profile endpoint requires a valid Bearer token and returns user profile data.

```mermaid
flowchart TD
Start([Login Request]) --> ValidateInput["Validate email and password"]
ValidateInput --> LookupUser["Lookup user by email"]
LookupUser --> ValidCredentials{"Valid credentials?"}
ValidCredentials --> |No| ReturnError["Return invalid_credentials"]
ValidCredentials --> |Yes| CheckActive{"Account active?"}
CheckActive --> |No| ReturnDisabled["Return account_disabled"]
CheckActive --> |Yes| BuildClaims["Build JWT claims"]
BuildClaims --> EncodeJWT["Encode HS256 JWT"]
EncodeJWT --> ReturnToken["Return token + user"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Role-Based Access Control
- The `require_auth` decorator enforces Bearer token presence, validity, expiration, and role checks.
- Successful validation attaches user context (`g.user_id`, `g.role`, `g.auth_claims`) for downstream handlers.
- Role mismatches return structured errors with appropriate HTTP status codes.

```mermaid
classDiagram
class RequireAuthDecorator {
+roles : Iterable[str] | str | None
+decorator(fn) : Callable
+wrapper(*args, **kwargs)
}
class JWTValidator {
+decode(token, secret, algorithms)
+ExpiredSignatureError
+InvalidTokenError
}
class RequestContext {
+user_id : int
+role : string
+auth_claims : dict
}
RequireAuthDecorator --> JWTValidator : "validates token"
RequireAuthDecorator --> RequestContext : "sets g.user_id, g.role"
```

**Diagram sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Device Binding and Enrollment
- Device binding associates a client-generated device ID with the authenticated student.
- Enrollment issues a one-time HMAC secret returned only once; subsequent attempts are rejected.
- Admin rebind clears the old secret and allows a new device to be bound.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant StudentsAPI as "Students API"
participant AdminAPI as "Admin API"
Client->>StudentsAPI : POST /student/register-device (device_id)
StudentsAPI-->>Client : {student, already_bound}
Client->>StudentsAPI : POST /students/device/enroll (device_id)
StudentsAPI-->>Client : {device_secret, algorithm}
Note over StudentsAPI : Second enroll -> 409 secret_already_enrolled
Client->>AdminAPI : POST /admin/rebind-device (student_id, device_id)
AdminAPI-->>Client : {student, device_secret_cleared}
```

**Diagram sources**
- [students_api.py:129-260](file://backend/app/api/students.py#L129-L260)
- [admin_api.py:34-69](file://backend/app/api/admin.py#L34-L69)

**Section sources**
- [students_api.py:129-260](file://backend/app/api/students.py#L129-L260)
- [admin_api.py:34-69](file://backend/app/api/admin.py#L34-L69)

### Challenge-Response with HMAC Secrets
- Challenges are single-use and TTL-bound, stored in Redis when available, otherwise in-memory.
- Clients compute HMAC-SHA256(secret, challenge + ":" + device_id) and submit the hex response.
- Server consumes the challenge before comparing to prevent retry attacks.

```mermaid
flowchart TD
Start([Issue Challenge]) --> Generate["Generate random challenge"]
Generate --> StoreChallenge["Store challenge with TTL"]
StoreChallenge --> ReturnChallenge["Return challenge + ttl"]
ReturnChallenge --> ComputeHMAC["Client computes HMAC(secret, challenge:device_id)"]
ComputeHMAC --> SubmitResponse["Submit device_id, challenge, response"]
SubmitResponse --> ConsumeChallenge["Consume challenge (single-use)"]
ConsumeChallenge --> VerifyHMAC{"HMAC matches?"}
VerifyHMAC --> |No| RejectBadResponse["Reject bad_response"]
VerifyHMAC --> |Yes| MintToken["Mint verification token"]
```

**Diagram sources**
- [device_credential_service.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [students_api.py:279-366](file://backend/app/api/students.py#L279-L366)

**Section sources**
- [device_credential_service.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [students_api.py:279-366](file://backend/app/api/students.py#L279-L366)

### WebAuthn Integration for Fingerprint Authentication
- The WebAuthn service currently acts as a stub that validates device binding and assertion structure.
- Full ceremony (public key registration, challenge freshness, origin/rpId checks) is future work.
- The trust anchor is the device binding performed at enrollment time.

```mermaid
classDiagram
class WebAuthnService {
+verify_assertion(student, device_id, assertion)
+WebAuthnError(code, message, status)
}
class AssertionValidator {
+validate_structure(assertion)
+check_device_binding(student.device_id, device_id)
}
WebAuthnService --> AssertionValidator : "uses"
```

**Diagram sources**
- [webauthn_service.py:16-57](file://backend/app/services/webauthn.py#L16-L57)

**Section sources**
- [webauthn_service.py:16-57](file://backend/app/services/webauthn.py#L16-L57)

### Verification Token Lifecycle
- Verification tokens are short-lived JWTs issued after successful face or WebAuthn verification.
- Tokens include a purpose claim to prevent reuse as login tokens.
- Scanning endpoint verifies token validity, student match, and expiration.

```mermaid
sequenceDiagram
participant AttendanceAPI as "Attendance API"
participant VerifToken as "Verification Token Service"
participant ScanEndpoint as "Scan Endpoint"
AttendanceAPI->>VerifToken : mint(student_id, method)
VerifToken-->>AttendanceAPI : {token, expires_at}
ScanEndpoint->>VerifToken : verify(token)
VerifToken-->>ScanEndpoint : claims
ScanEndpoint->>ScanEndpoint : validate student match + purpose
ScanEndpoint-->>Client : success or error
```

**Diagram sources**
- [verification_token_service.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [attendance_api.py:229-248](file://backend/app/api/attendance.py#L229-L248)

**Section sources**
- [verification_token_service.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [attendance_api.py:229-248](file://backend/app/api/attendance.py#L229-L248)

### Session Management and Replay Protection
- Sessions start with a rotating nonce that changes periodically.
- QR code encodes session ID and current nonce; numeric code derived from nonce.
- Scanning validates nonce match or numeric code match, preventing replay attacks.

```mermaid
flowchart TD
Start([Start Session]) --> CreateNonce["Create rotating nonce"]
CreateNonce --> SetExpiry["Set nonce expiry"]
SetExpiry --> ReturnSession["Return session + QR URL"]
ReturnSession --> PollQR["Poll QR endpoint"]
PollQR --> RotateIfStale{"Nonce expired?"}
RotateIfStale --> |Yes| RotateNonce["Rotate nonce"]
RotateIfStale --> |No| ReturnQR["Return QR image"]
ReturnQR --> Scan["Scan QR or enter code"]
Scan --> ValidateNonce{"Nonce/code matches?"}
ValidateNonce --> |No| ErrorMismatch["Return code_mismatch/nonce_mismatch"]
ValidateNonce --> |Yes| ProceedCheckin["Proceed to check-in"]
```

**Diagram sources**
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [session_model.py:33-69](file://backend/app/models/session.py#L33-L69)
- [attendance_api.py:250-311](file://backend/app/api/attendance.py#L250-L311)

**Section sources**
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [session_model.py:33-69](file://backend/app/models/session.py#L33-L69)
- [attendance_api.py:250-311](file://backend/app/api/attendance.py#L250-L311)

## Dependency Analysis
The authentication and authorization components have clear dependencies:
- API endpoints depend on services for security primitives.
- Services depend on configuration and external stores (Redis).
- Models define data structures used across APIs and services.

```mermaid
graph TB
AuthAPI["Auth API"] --> AuthService["Auth Service"]
StudentsAPI["Students API"] --> DeviceCred["Device Credential Service"]
AttendanceAPI["Attendance API"] --> VerifToken["Verification Token Service"]
AttendanceAPI --> WebAuthn["WebAuthn Service"]
SessionsAPI["Sessions API"] --> SessionModel["Session Model"]
StudentsAPI --> StudentModel["Student Model"]
AuthAPI --> UserModels["User Models"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [students_api.py:182-366](file://backend/app/api/students.py#L182-L366)
- [attendance_api.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [students_api.py:182-366](file://backend/app/api/students.py#L182-L366)
- [attendance_api.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)

## Performance Considerations
- Use Redis for challenge storage to enable horizontal scaling; fall back to in-memory for single-process demos.
- Minimize database queries by leveraging SQLAlchemy relationships and selective field loading.
- Avoid unnecessary IPFS pinning failures by treating CID persistence as best-effort.
- Rotate session nonces in background jobs to reduce per-request overhead.
- Cache frequently accessed user profiles where appropriate, respecting token expiration.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common authentication issues and debugging strategies:
- Missing or malformed JWT: Ensure Authorization header format is correct and token is signed with the expected secret.
- Expired tokens: Refresh tokens before expiration or implement token refresh mechanisms.
- Device mismatch: Verify device_id matches the bound device for the student.
- Challenge expired or used: Request a new challenge and ensure single-use semantics are respected.
- Face embedding provider mismatch: Ensure consistent embedding provider and dimensions.
- Session ended or inactive: Confirm session is active and not ended by instructor.
- On-chain lock conflicts: Check blockchain status and handle duplicate check-in attempts.

**Section sources**
- [auth_service.py:83-102](file://backend/app/services/auth.py#L83-L102)
- [students_api.py:324-356](file://backend/app/api/students.py#L324-L356)
- [attendance_api.py:229-350](file://backend/app/api/attendance.py#L229-L350)

## Conclusion
The authentication and authorization system implements a robust multi-factor approach combining JWT-based login, device binding, and biometric verification. It leverages HMAC challenge-response for secure device authentication, short-lived verification tokens for attendance operations, and rotating session nonces to prevent replay attacks. Role-based access control ensures proper authorization, while comprehensive error handling and debugging aids facilitate troubleshooting. Future enhancements include full WebAuthn ceremony implementation and advanced anti-spoofing measures.

[No sources needed since this section summarizes without analyzing specific files]