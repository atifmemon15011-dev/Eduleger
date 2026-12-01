# Security Architecture

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [webauthn.py](file://backend/app/services/webauthn.py)
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [sessions_api.py](file://backend/app/api/sessions.py)
- [attendance_api.py](file://backend/app/api/attendance.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [session_models.py](file://backend/app/models/session.py)
- [config.py](file://backend/app/config.py)
- [EduLedgerRoles.sol](file://contracts/contracts/EduLedgerRoles.sol)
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
This document describes the comprehensive security model implemented by the EduLedger system. It covers:

- A multi-layered authentication system using JWTs, institutional email validation, directory-gated student registration, and role-based route protection.
- Device binding and biometric verification flows for students, including face embedding comparison and a device-bound challenge-response mechanism.
- The zero-proxy attendance model with rotating QR nonces, HMAC-derived numeric codes, replay prevention, and on-chain locking.
- An authorization framework based on roles, session ownership, and resource protection patterns.
- Cryptographic implementations, secure communication configuration, and data protection measures.
- Security best practices, vulnerability mitigation strategies, and compliance considerations for educational data handling.

The backend is a Flask application that exposes REST endpoints, uses SQLAlchemy for persistence, Redis for distributed counters and challenges, and interacts with an Ethereum-compatible blockchain through deployed contracts.

## Project Structure
Security-related functionality is primarily located under `backend/app`:

- API layer: HTTP endpoints for authentication, sessions, and attendance.
- Services layer: Authentication helpers, device credentials, WebAuthn stub, face embeddings, attendance code derivation, verification tokens, live attendance, and blockchain interaction.
- Models layer: User accounts, profiles, attendance sessions, and check-ins.
- Configuration: Environment-driven settings for secrets, rotation windows, thresholds, and external services.
- Contracts: On-chain role registry and governance primitives.

```mermaid
graph TB
Client["Client Apps<br/>Web / Mobile"] --> API["Flask API Layer"]
API --> AuthSvc["Authentication Service"]
API --> SessionAPI["Session Endpoints"]
API --> AttendanceAPI["Attendance Endpoints"]
SessionAPI --> AttendanceCode["Rolling Code Service"]
AttendanceAPI --> FaceEmbedding["Face Embedding Service"]
AttendanceAPI --> DeviceCred["Device Credential Service"]
AttendanceAPI --> VerificationToken["Verification Token Service"]
AttendanceAPI --> LiveAttendance["Live Attendance Service"]
AttendanceAPI --> Blockchain["Blockchain Interaction"]
AuthSvc --> DB["Database"]
SessionAPI --> DB
AttendanceAPI --> DB
DeviceCred --> Redis["Redis"]
AttendanceCode --> Redis
LiveAttendance --> DB
```

**Diagram sources**
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance_api.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [live_attendance.py:58-123](file://backend/app/services/live_attendance.py#L58-L123)

**Section sources**
- [sessions_api.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance_api.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [config.py:23-82](file://backend/app/config.py#L23-L82)

## Core Components
The security model is built around these core components:

| Component | Responsibility | Key Security Properties |
|---|---|---|
| Authentication service | Password hashing, JWT decoding, route protection | Argon2id hashing, HS256 JWTs, role checks, token expiry |
| User and profile models | Account storage, role assignment, IPFS profile CID tracking | Unique emails, active flags, role enum, profile metadata linkage |
| Session management | Attendance session lifecycle, nonce rotation, QR generation | Short-lived nonces, explicit end state, instructor ownership |
| Attendance code service | Rolling 6-digit code derivation and brute-force protection | HMAC-SHA256 derivation, per-session and code-only rate limits |
| Identity verification | Face matching or device-bound WebAuthn stub | Cosine similarity threshold, provider mismatch detection, short-lived purpose-bound tokens |
| Device credential service | Challenge-response flow bound to a device secret | Single-use challenges, constant-time HMAC comparison, Redis fallback |
| Verification token service | Minting and validating short-lived attendance verification JWTs | Purpose claim, strict expiry, audience separation from login JWTs |
| Live attendance service | Local mirror of on-chain check-ins and session ownership | Idempotent recording, conductor resolution, event payload consistency |
| Blockchain role registry | On-chain role definitions and admin control | OpenZeppelin AccessControl, known-actor checks |

**Section sources**
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_models.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [session_models.py:33-81](file://backend/app/models/session.py#L33-L81)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [EduLedgerRoles.sol:19-53](file://contracts/contracts/EduLedgerRoles.sol#L19-L53)

## Architecture Overview
The security architecture separates concerns into authentication, identity verification, session control, attendance capture, and on-chain anchoring.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant AuthAPI as "Authentication API"
participant SessionAPI as "Session API"
participant AttendanceAPI as "Attendance API"
participant FaceService as "Face Embedding Service"
participant DeviceService as "Device Credential Service"
participant TokenService as "Verification Token Service"
participant DB as "Database"
participant Redis as "Redis"
participant Chain as "Blockchain"
Student->>AuthAPI : Login with email + password
AuthAPI->>DB : Verify user and password hash
AuthAPI-->>Student : Issue 8-hour JWT
Student->>SessionAPI : Start session (faculty)
SessionAPI->>DB : Create active session with rotating nonce
SessionAPI-->>Student : Return session ID and QR poll URL
Student->>AttendanceAPI : Verify identity (face or device)
AttendanceAPI->>FaceService : Compute and compare face embedding
AttendanceAPI->>DeviceService : Validate device challenge response
AttendanceAPI->>TokenService : Mint short-lived verification token
TokenService-->>Student : Return purpose-bound verification token
Student->>AttendanceAPI : Submit scan with verification token, session, nonce/code
AttendanceAPI->>AttendanceAPI : Validate token, session, nonce/code, device
AttendanceAPI->>Chain : Lock attendance on-chain
Chain-->>AttendanceAPI : Transaction hash
AttendanceAPI->>DB : Mirror check-in locally
AttendanceAPI-->>Student : Locked status and transaction details
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [sessions_api.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [attendance_api.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [attendance_api.py:167-389](file://backend/app/api/attendance.py#L167-L389)

## Detailed Component Analysis

### Multi-Layered Authentication System
The authentication system provides:

- Institutional email domain validation for faculty and student registration.
- Directory-gated student registration with one-time codes issued against a pre-populated directory.
- Password hashing with Argon2id and JWT issuance for long-lived sessions.
- Route-level authorization via a decorator that validates Bearer tokens and optional role constraints.

Key behaviors:

- HOD registration requires a match against the institutional whitelist.
- Faculty registration enforces unique employee IDs and institutional email domains.
- Legacy open student registration can be disabled; directory registration issues time-limited codes.
- Login returns an 8-hour JWT containing subject, user ID, role, issue time, and expiry.
- Protected routes decode the JWT, reject expired or malformed tokens, and enforce role requirements.

```mermaid
flowchart TD
Start(["Registration or Login"]) --> CheckEmail["Validate Institutional Email Domain"]
CheckEmail --> RoleCheck{"Role Type?"}
RoleCheck --> |HOD| WhitelistLookup["Lookup Employee ID and Email in Whitelist"]
RoleCheck --> |Faculty| UniquenessChecks["Check Employee ID and Email Uniqueness"]
RoleCheck --> |Student| DirectoryGate["Directory-Gated Registration Flow"]
WhitelistLookup --> HashPassword["Hash Password with Argon2id"]
UniquenessChecks --> HashPassword
DirectoryGate --> HashPassword
HashPassword --> CreateAccount["Create User and Profile Rows"]
CreateAccount --> PinProfileCID["Pin Non-Sensitive Profile Metadata to IPFS"]
PinProfileCID --> IssueJWT["Issue 8-Hour HS256 JWT"]
IssueJWT --> End(["Authenticated Session"])
```

**Diagram sources**
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [auth.py:375-387](file://backend/app/api/auth.py#L375-L387)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth_models.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [config.py:155-164](file://backend/app/config.py#L155-L164)

### Zero-Proxy Security Model with Rotating QR Nonces
The zero-proxy attendance model avoids proxying sensitive biometric data through the server for every scan. Instead:

- The projector displays a QR code encoding a session ID and a short-lived nonce.
- A deterministic 6-digit numeric code is derived from the same nonce using HMAC-SHA256.
- Students may scan the QR or type the numeric code.
- The server verifies the nonce or code against the active session’s current nonce and expiration window.
- Brute-force attempts are limited per session and globally for code-only scans.

```mermaid
flowchart TD
Start(["Session Started"]) --> RotateNonce["Rotate Nonce and Set Expiry"]
RotateNonce --> GenerateQR["Generate QR with Session ID and Nonce"]
GenerateQR --> DeriveCode["Derive 6-Digit Numeric Code from Nonce"]
DeriveCode --> PollQR["Projector Polls QR Endpoint"]
PollQR --> ScanOrType{"Student Scans QR or Types Code"}
ScanOrType --> |Scan| VerifyNonce["Verify Nonce Matches Current Nonce"]
ScanOrType --> |Type| ResolveSession["Resolve Live Session Showing Code"]
VerifyNonce --> CheckExpiry["Check Nonce Not Expired"]
ResolveSession --> CheckExpiry
CheckExpiry --> RateLimit{"Within Allowed Attempts?"}
RateLimit --> |Yes| ProceedScan["Proceed to Full Scan"]
RateLimit --> |No| BlockAttempt["Block Attempt and Record Wrong Count"]
```

**Diagram sources**
- [sessions_api.py:47-57](file://backend/app/api/sessions.py#L47-L57)
- [sessions_api.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [attendance_code.py:136-155](file://backend/app/services/attendance_code.py#L136-L155)
- [attendance_api.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [attendance_api.py:250-311](file://backend/app/api/attendance.py#L250-L311)

**Section sources**
- [sessions_api.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [sessions_api.py:60-152](file://backend/app/api/sessions.py#L60-L152)
- [attendance_code.py:1-18](file://backend/app/services/attendance_code.py#L1-L18)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [session_models.py:22-69](file://backend/app/models/session.py#L22-L69)
- [config.py:41-55](file://backend/app/config.py#L41-L55)

### Replay Attack Prevention and Identity Verification Flows
Replay prevention is enforced at multiple layers:

- QR nonces rotate periodically and expire after a configured window.
- Numeric codes are tied to the current nonce and checked against expiration.
- Verification tokens are short-lived, purpose-bound, and validated before scanning.
- Device-bound identity verification uses single-use challenges and constant-time HMAC comparison.

Identity verification supports two modalities:

- Face embedding comparison using cosine similarity against a stored vector.
- A simplified WebAuthn path that validates device binding and assertion structure.

```mermaid
sequenceDiagram
participant Student as "Student App"
participant AttendanceAPI as "Attendance API"
participant FaceService as "Face Embedding Service"
participant DeviceService as "Device Credential Service"
participant TokenService as "Verification Token Service"
Student->>AttendanceAPI : POST verify-identity
alt Face Modality
AttendanceAPI->>FaceService : embed_face_image()
FaceService-->>AttendanceAPI : Candidate embedding
AttendanceAPI->>FaceService : compare_embeddings()
FaceService-->>AttendanceAPI : Similarity score
AttendanceAPI->>TokenService : mint(student_id, method="face")
else Device Modality
AttendanceAPI->>DeviceService : verify_assertion()
DeviceService-->>AttendanceAPI : Assertion accepted
AttendanceAPI->>TokenService : mint(student_id, method="webauthn", device_id)
end
TokenService-->>Student : Short-lived verification token
```

**Diagram sources**
- [attendance_api.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

**Section sources**
- [attendance_api.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:1-7](file://backend/app/services/verification_token.py#L1-L7)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

### Device Binding Mechanisms
Device binding ensures that attendance scans originate from a registered device:

- During enrollment, the server generates a random secret and stores it associated with the student’s device binding.
- The client keeps the secret behind OS-controlled biometric access.
- For identity verification, the server issues a single-use challenge; the client responds with an HMAC over the challenge and device ID.
- The server recomputes the expected HMAC and compares it in constant time.
- Challenges are stored in Redis when available, with an in-memory fallback for single-process demos.

```mermaid
flowchart TD
Enroll["Enroll Device Secret"] --> StoreSecret["Store Random Secret for Student"]
StoreSecret --> IssueChallenge["Issue Single-Use Challenge"]
IssueChallenge --> ClientCompute["Client Computes HMAC(secret, challenge:device_id)"]
ClientCompute --> ServerVerify["Server Recomputes Expected HMAC"]
ServerVerify --> ConstantTimeCompare{"Constant-Time Comparison"}
ConstantTimeCompare --> |Match| Accept["Accept Device-Bound Identity"]
ConstantTimeCompare --> |Mismatch| Reject["Reject Challenge Response"]
```

**Diagram sources**
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

**Section sources**
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

### Authorization Framework
Authorization combines role-based access control with resource ownership:

- Route decorators validate JWT presence, validity, expiry, and optional role membership.
- Session endpoints require faculty ownership of the class being started or ended.
- Attendee listing allows faculty to see only their conducted sessions, while HOD and ADMIN can observe any session.
- Conductor identity is resolved centrally, supporting both regular classes and workload sessions where substitutes may conduct.

```mermaid
classDiagram
class AuthDecorator {
+validate_header()
+decode_jwt()
+check_role()
+attach_context()
}
class SessionController {
+start_session()
+end_session()
+get_qr()
+get_attendees()
}
class LiveAttendance {
+conductor_id(session)
+record_check_in()
+attendees()
}
class UserRole {
<<enum>>
ADMIN
HOD
FACULTY
STUDENT
}
AuthDecorator --> UserRole : "role check"
SessionController --> LiveAttendance : "resolve conductor"
SessionController --> UserRole : "require FACULTY/HOD/ADMIN"
```

**Diagram sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [sessions_api.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions_api.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sessions_api.py:207-235](file://backend/app/api/sessions.py#L207-L235)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [auth_models.py:34-41](file://backend/app/models/auth.py#L34-L41)

**Section sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [sessions_api.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions_api.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sessions_api.py:207-235](file://backend/app/api/sessions.py#L207-L235)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [auth_models.py:34-41](file://backend/app/models/auth.py#L34-L41)

### Cryptographic Implementations and Secure Communication
Cryptographic and secure communication aspects include:

- Password hashing with Argon2id.
- HS256 JWTs for both long-lived login sessions and short-lived attendance verification tokens.
- HMAC-SHA256 for deriving rolling attendance codes and computing device-bound challenge responses.
- Base64-encoded face images and deterministic demo embeddings for development environments.
- Environment-driven configuration for secrets, rotation intervals, thresholds, and external service URLs.

Important notes:

- The demo face embedder is not biometrically secure and should not be used in production.
- Device secrets are stored server-side in plain form in this FYP simplification.
- Blockchain signer keys are public test material in local configurations and must not be used in production.

**Section sources**
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:83-102](file://backend/app/services/auth.py#L83-L102)
- [attendance_code.py:103-133](file://backend/app/services/attendance_code.py#L103-L133)
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [face_embedding.py:71-85](file://backend/app/services/face_embedding.py#L71-L85)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [config.py:23-30](file://backend/app/config.py#L23-L30)
- [config.py:84-105](file://backend/app/config.py#L84-L105)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

### Data Protection Measures
Data protection is implemented through:

- Minimal exposure of sensitive fields in model serialization methods.
- Separation of long-lived authentication JWTs from short-lived attendance verification tokens.
- IPFS pinning of non-sensitive profile metadata with resilient handling when IPFS is unavailable.
- Database constraints and unique indexes to prevent duplicate identities.
- Graceful degradation for Redis-backed features with process-local fallbacks.

**Section sources**
- [auth_models.py:119-129](file://backend/app/models/auth.py#L119-L129)
- [auth_models.py:150-157](file://backend/app/models/auth.py#L150-L157)
- [auth_models.py:183-192](file://backend/app/models/auth.py#L183-L192)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [verification_token.py:1-7](file://backend/app/services/verification_token.py#L1-L7)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)

## Dependency Analysis
The security components have clear dependency relationships:

- API endpoints depend on service modules for business logic.
- Services depend on configuration, database models, and external systems like Redis and blockchain clients.
- Rotation and rate-limiting logic depends on Redis but degrades safely.
- On-chain operations are separate from local mirroring to ensure resilience.

```mermaid
graph LR
AuthAPI["Authentication API"] --> AuthService["Authentication Service"]
AuthAPI --> AuthModels["User and Profile Models"]
SessionsAPI["Session API"] --> AttendanceCode["Attendance Code Service"]
SessionsAPI --> SessionModels["Session Models"]
AttendanceAPI["Attendance API"] --> FaceEmbedding["Face Embedding Service"]
AttendanceAPI --> DeviceCredential["Device Credential Service"]
AttendanceAPI --> VerificationToken["Verification Token Service"]
AttendanceAPI --> LiveAttendance["Live Attendance Service"]
AttendanceAPI --> Blockchain["Blockchain Client"]
AttendanceCode --> Redis["Redis"]
DeviceCredential --> Redis
LiveAttendance --> DB["Database"]
```

**Diagram sources**
- [auth.py:36-38](file://backend/app/api/auth.py#L36-L38)
- [sessions_api.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [attendance_api.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [attendance_code.py:20-31](file://backend/app/services/attendance_code.py#L20-L31)
- [device_credential.py:28-39](file://backend/app/services/device_credential.py#L28-L39)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)

**Section sources**
- [auth.py:36-38](file://backend/app/api/auth.py#L36-L38)
- [sessions_api.py:25-35](file://backend/app/api/sessions.py#L25-L35)
- [attendance_api.py:14-29](file://backend/app/api/attendance.py#L14-L29)
- [attendance_code.py:20-31](file://backend/app/services/attendance_code.py#L20-L31)
- [device_credential.py:28-39](file://backend/app/services/device_credential.py#L28-L39)
- [live_attendance.py:19-30](file://backend/app/services/live_attendance.py#L19-L30)

## Performance Considerations
Security mechanisms introduce performance trade-offs:

- Argon2id password hashing is intentionally slow to resist brute force attacks.
- Face embedding computation depends on the selected provider; the real provider requires additional dependencies.
- QR polling is designed for frequent updates, so cache headers explicitly prevent caching.
- Redis-backed counters and challenges improve scalability across processes but fall back to memory when unavailable.
- On-chain locking is the authoritative record; local mirroring is optimized for live UI responsiveness.

Recommendations:

- Use the real face recognition provider in production and tune the similarity threshold appropriately.
- Ensure Redis is available for distributed rate limiting and challenge storage.
- Monitor blockchain RPC latency and handle transient failures gracefully.
- Avoid exposing debug similarity scores or thresholds in production unless required for auditing.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common security-related issues and their likely causes:

| Symptom | Likely Cause | Mitigation |
|---|---|---|
| Missing token errors | No Authorization header or malformed Bearer token | Ensure clients send valid JWTs |
| Token expired | Login JWT or verification token exceeded its lifetime | Refresh login or re-run identity verification |
| Insufficient role | JWT role does not satisfy endpoint requirement | Adjust user role or endpoint permissions |
| Invalid credentials | Wrong password or nonexistent account | Reset password or verify account existence |
| Face not enrolled | Student has no stored face embedding | Enroll face before verification |
| Embedding provider mismatch | Stored embedding was created with a different provider | Re-enroll the student’s face |
| Code mismatch or ambiguous code | QR rotated, wrong code entered, or multiple sessions show the same code | Rescan QR or retry after rotation |
| Too many attempts | Brute-force protection triggered | Wait for TTL or switch to QR scanning |
| Device not bound or mismatch | Student did not register a device or submitted wrong device ID | Complete device enrollment and use the correct device |
| Attendance already locked | On-chain lock already exists for the student and session | Do not resubmit; rely on existing lock |

**Section sources**
- [auth_service.py:60-119](file://backend/app/services/auth.py#L60-L119)
- [auth.py:404-433](file://backend/app/api/auth.py#L404-L433)
- [attendance_api.py:106-164](file://backend/app/api/attendance.py#L106-L164)
- [attendance_api.py:229-350](file://backend/app/api/attendance.py#L229-L350)
- [attendance_code.py:158-231](file://backend/app/services/attendance_code.py#L158-L231)
- [face_embedding.py:140-152](file://backend/app/services/face_embedding.py#L140-L152)

## Conclusion
The EduLedger security architecture implements a layered defense strategy:

- Authentication relies on strong password hashing, JWTs, and role-based route protection.
- Identity verification supports face embeddings and device-bound challenge-response flows.
- The zero-proxy attendance model prevents replay attacks through rotating nonces, HMAC-derived codes, and short-lived verification tokens.
- Authorization combines role checks with resource ownership and conductor resolution.
- Cryptographic operations are clearly separated between authentication, device binding, and attendance verification.
- External dependencies such as Redis and blockchain networks are integrated with graceful fallbacks.

For production hardening, prioritize:

- Using the real face recognition provider and appropriate thresholds.
- Securing all private keys and secrets through environment variables and secret managers.
- Enabling Redis for distributed counters and challenges.
- Reviewing device secret storage and replacing the FYP simplification with hardware-backed key storage.
- Aligning data handling with educational privacy regulations and minimizing sensitive data exposure.

[No sources needed since this section summarizes without analyzing specific files]