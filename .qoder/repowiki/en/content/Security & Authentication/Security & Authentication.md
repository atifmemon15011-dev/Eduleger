# Security & Authentication

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [webauthn.py](file://backend/app/services/webauthn.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [attendance_api.py](file://backend/app/api/attendance.py)
- [session_model.py](file://backend/app/models/session.py)
- [config.py](file://backend/app/config.py)
- [registration_code.py](file://backend/app/services/registration_code.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [test_qr_nonce.py](file://backend/test_qr_nonce.py)
- [test_device_auth.py](file://backend/test_device_auth.py)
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
9. [Security Best Practices and Compliance](#security-best-practices-and-compliance)
10. [Conclusion](#conclusion)

## Introduction
This document explains the multi-layered authentication and authorization system used by the application. It covers:
- JWT-based session authentication with role checks
- Role-based access control for API endpoints
- Face recognition integration with pluggable embedding providers
- WebAuthn-style device-bound biometric flow
- Verification token system for short-lived attendance operations
- Zero-proxy security model using rotating QR nonces and numeric codes
- Replay attack prevention through single-use challenges and nonce rotation
- Device credential management and rebind semantics
- Threat mitigation strategies and compliance considerations for sensitive biometric data

The backend is a Flask application that exposes REST endpoints, uses SQLAlchemy for persistence, optionally integrates Redis for distributed state, and anchors attendance on-chain via a blockchain client.

## Project Structure
The security-relevant code is primarily located under `backend/app`:
- API routes: authentication, attendance verification, and scanning
- Services: password hashing, JWT protection, face embeddings, verification tokens, WebAuthn stub, device credentials, registration codes, live attendance
- Models: user accounts, roles, profiles, attendance sessions, and check-ins
- Configuration: environment-driven security parameters
- Tests: QR nonce rotation and device-bound biometric flows

```mermaid
graph TB
subgraph "Backend"
A["API Routes<br/>auth.py, attendance.py"]
B["Auth Service<br/>auth_service.py"]
C["Face Embedding<br/>face_embedding.py"]
D["Verification Token<br/>verification_token.py"]
E["WebAuthn Stub<br/>webauthn.py"]
F["Device Credential<br/>device_credential.py"]
G["Registration Code<br/>registration_code.py"]
H["Live Attendance<br/>live_attendance.py"]
I["Models<br/>auth_models.py, session_model.py"]
J["Config<br/>config.py"]
end
A --> B
A --> C
A --> D
A --> E
A --> F
A --> G
A --> H
A --> I
A --> J
```

**Diagram sources**
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance_api.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [registration_code.py:1-187](file://backend/app/services/registration_code.py#L1-L187)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [auth_models.py:1-193](file://backend/app/models/auth.py#L1-L193)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [config.py:1-195](file://backend/app/config.py#L1-L195)

**Section sources**
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance_api.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [registration_code.py:1-187](file://backend/app/services/registration_code.py#L1-L187)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [auth_models.py:1-193](file://backend/app/models/auth.py#L1-L193)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [config.py:1-195](file://backend/app/config.py#L1-L195)

## Core Components
- Authentication and authorization:
  - Password hashing with Argon2id
  - JWT issuance and validation with HS256
  - Role-based route protection
- Identity verification:
  - Face embedding comparison with configurable provider
  - WebAuthn assertion verification (stub)
  - Device-bound biometric challenge-response flow
- Session security:
  - Short-lived verification tokens for attendance scans
  - Rotating QR nonces and numeric code derivation
  - Single-use identity challenges with replay protection
- Data integrity and auditability:
  - On-chain lock for attendance
  - Local mirror of check-ins for live UI
  - IPFS-pinned non-sensitive profile metadata

**Section sources**
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [auth.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [attendance_api.py:1-390](file://backend/app/api/attendance.py#L1-L390)

## Architecture Overview
The system enforces layered trust:
1. Client authenticates to obtain an 8-hour JWT.
2. Student verifies identity via face or device-biometric path to receive a short-lived verification token.
3. Student submits verification token plus rotating nonce/code to complete attendance.
4. Backend validates all layers and locks attendance on-chain.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant Auth as "Auth API"
participant Verify as "Identity Verify API"
participant Scan as "Attendance Scan API"
participant VT as "Verification Token Service"
participant FE as "Face Embedding Service"
participant WA as "WebAuthn Service"
participant DC as "Device Credential Service"
participant CH as "Session Nonce Model"
participant BC as "Blockchain Client"
Client->>Auth : Login(email, password)
Auth-->>Client : JWT (8h)
Client->>Verify : verify-identity(face_image OR webauthn_assertion)
alt Face path
Verify->>FE : embed_face_image()
FE-->>Verify : embedding
Verify->>Verify : compare_embeddings()
else Device path
Verify->>WA : verify_assertion()
WA-->>Verify : ok
end
Verify->>VT : mint(student_id, method, device_id?)
VT-->>Verify : verification_token (short TTL)
Verify-->>Client : verification_token
Client->>Scan : scan(verification_token, device_id, session_id, nonce|numeric_code)
Scan->>VT : verify(token)
Scan->>CH : validate session + nonce/code
Scan->>BC : lock_attendance(student_id, session_id)
BC-->>Scan : tx_hash
Scan-->>Client : locked + transaction details
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [attendance_api.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance_api.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:35-79](file://backend/app/services/verification_token.py#L35-L79)
- [session_model.py:22-69](file://backend/app/models/session.py#L22-L69)

## Detailed Component Analysis

### JWT Token Management and Role-Based Access Control
- Passwords are hashed with Argon2id; verification is constant-time safe.
- Login issues an HS256 JWT containing user identity, role, issued-at, and expiration.
- The `require_auth` decorator validates Bearer tokens, rejects missing/expired/invalid tokens, and enforces optional role restrictions.
- Successful auth populates request context with user ID, role, and claims.

```mermaid
flowchart TD
Start(["Request"]) --> CheckHeader["Check Authorization header"]
CheckHeader --> HasToken{"Bearer token present?"}
HasToken --> |No| ErrMissing["401 missing_token"]
HasToken --> |Yes| Decode["Decode JWT with HS256"]
Decode --> Valid{"Valid and not expired?"}
Valid --> |No| ErrInvalid["401 invalid_token / token_expired"]
Valid --> Roles{"Role allowed?"}
Roles --> |No| ErrRole["403 insufficient_role"]
Roles --> |Yes| Context["Set g.user_id, g.role, g.auth_claims"]
Context --> Next["Call handler"]
```

**Diagram sources**
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)

**Section sources**
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [auth.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [auth_models.py:34-40](file://backend/app/models/auth.py#L34-L40)

### Face Recognition Integration with Pluggable Embedding Providers
- Provider selection supports:
  - Real provider (`face_recognition`) when installed
  - Deterministic demo provider (`demo-pil-32x32`) otherwise
- Embeddings are normalized vectors; similarity is cosine similarity.
- Enrollment and verification must use the same provider; mismatch requires re-enrollment.
- Threshold is configurable via `FACE_MATCH_THRESHOLD`.

```mermaid
classDiagram
class FaceEmbedding {
+active_provider() string
+embed_face_image(image_b64) dict
+compare_embeddings(stored, candidate) float
+cosine_similarity(a, b) float
}
class Providers {
<<enum>>
PROVIDER_FACE_RECOGNITION
PROVIDER_DEMO
}
FaceEmbedding --> Providers : "selects active provider"
```

**Diagram sources**
- [face_embedding.py:28-60](file://backend/app/services/face_embedding.py#L28-L60)
- [face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)

**Section sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [attendance_api.py:106-148](file://backend/app/api/attendance.py#L106-L148)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

### WebAuthn Support and Device-Bound Biometric Flow
- WebAuthn assertion verification is currently a stub that enforces device binding as the trust anchor.
- Device-bound biometric flow:
  - Enroll: server mints a secret once and returns it to the app to store securely behind OS biometric prompt.
  - Challenge: server issues a single-use random challenge with TTL.
  - Verify: client computes HMAC over challenge and device_id using the stored secret; server compares in constant time.
  - Success yields a short-lived verification token.

```mermaid
sequenceDiagram
participant Client as "Mobile App"
participant Server as "Backend"
participant DC as "Device Credential Service"
Client->>Server : POST /students/device/enroll(device_id)
Server->>DC : generate_secret()
DC-->>Server : secret
Server-->>Client : device_secret (once)
Client->>Server : GET /students/identity/challenge
Server->>DC : issue_challenge(student_id)
DC-->>Server : challenge, ttl
Server-->>Client : challenge, expires_in
Client->>Server : POST /students/verify-identity-device(challenge, response, device_id)
Server->>DC : response_matches(secret, challenge, device_id, submitted)
DC-->>Server : bool
Server->>DC : consume_challenge(student_id, challenge)
DC-->>Server : ok | used | expired
Server-->>Client : verification_token (short TTL)
```

**Diagram sources**
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [attendance_api.py:150-164](file://backend/app/api/attendance.py#L150-L164)

**Section sources**
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [test_device_auth.py:355-403](file://backend/test_device_auth.py#L355-L403)

### Verification Token System
- Purpose-specific short-lived JWTs minted after successful identity verification.
- Tokens include purpose, student subject, method, optional device_id, and expiry.
- Attendance scan endpoint verifies token purpose and matches the authenticated student.

```mermaid
flowchart TD
Mint["mint(student_id, method, device_id?, ttl)"] --> Claims["Build claims:<br/>purpose=attendance_verification,<br/>sub=user,<br/>method, device_id, iat, exp"]
Claims --> Encode["Encode JWT HS256"]
Encode --> Return["Return (token, expires_at)"]
Verify["verify(token)"] --> Decode["Decode JWT"]
Decode --> CheckPurpose{"purpose == attendance_verification?"}
CheckPurpose --> |No| ErrorWrong["VerificationTokenError(wrong_purpose)"]
CheckPurpose --> |Yes| ReturnClaims["Return claims"]
```

**Diagram sources**
- [verification_token.py:35-79](file://backend/app/services/verification_token.py#L35-L79)
- [attendance_api.py:229-248](file://backend/app/api/attendance.py#L229-L248)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [attendance_api.py:229-248](file://backend/app/api/attendance.py#L229-L248)

### Zero-Proxy Security Model with Rotating QR Nonces and Numeric Codes
- Sessions maintain a rotating `current_nonce` with an expiry window.
- Background scheduler rotates nonces at configured intervals; clients rescan QR to get the current nonce.
- Numeric code is derived from the nonce; typed code paths are rate-limited per student and per session.
- Scans enforce strict ordering: verification token, session+nonce/code, device binding, on-chain lock.

```mermaid
flowchart TD
Start(["Scan Request"]) --> VT["Verify verification_token"]
VT --> Session["Load session by session_id"]
Session --> Active{"Active and not ended?"}
Active --> |No| ErrSession["session_inactive / session_ended"]
Active --> Mode{"nonce or numeric_code?"}
Mode --> |nonce| CheckNonce["nonce == current_nonce and not expired"]
Mode --> |code| ResolveCode["Resolve session by code<br/>rate-limit per student/session"]
CheckNonce --> |Fail| ErrNonce["nonce_mismatch / nonce_expired"]
ResolveCode --> |Fail| ErrCode["code_mismatch / ambiguous_code / too_many_attempts"]
CheckNonce --> Device["Validate device_id against student.device_id"]
ResolveCode --> Device
Device --> |Mismatch| ErrDevice["device_mismatch / device_not_bound"]
Device --> Chain["Check on-chain lock"]
Chain --> |Locked| ErrLock["attendance_already_locked"]
Chain --> Lock["lock_attendance() on-chain"]
Lock --> Mirror["Mirror locally and emit live event"]
Mirror --> Done(["locked + tx_hash"])
```

**Diagram sources**
- [attendance_api.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [session_model.py:22-69](file://backend/app/models/session.py#L22-L69)

**Section sources**
- [attendance_api.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [session_model.py:1-134](file://backend/app/models/session.py#L1-L134)
- [test_qr_nonce.py:49-129](file://backend/test_qr_nonce.py#L49-L129)

### Directory-Gated Registration and Verification Codes
- Directory-gated student registration issues a hash-only code stored in Redis.
- Attempts are limited and tracked atomically; consumption is atomic CAS.
- Delivery can be logging or SMTP; dev mode allows plaintext retrieval only from the issuing worker.

```mermaid
flowchart TD
Issue["issue(entry)"] --> Digest["Compute HMAC digest of entry fields + code"]
Digest --> Store["Store digest in Redis with TTL"]
Store --> Deliver["Deliver code via log or SMTP"]
Deliver --> DevCache["Optional dev cache update"]
Consume["consume(entry, submitted)"] --> Attempts["Atomic attempt counter"]
Attempts --> Exists{"Digest exists?"}
Exists --> |No| Expired["code_expired"]
Exists --> Shape{"Shape valid?"}
Shape --> |No| Invalid["code_invalid"]
Shape --> Match{"Constant-time match?"}
Match --> |No| Invalid
Match --> CAS["CAS delete digest"]
CAS --> |Fail| Expired
CAS --> Ok["Success"]
```

**Diagram sources**
- [registration_code.py:113-168](file://backend/app/services/registration_code.py#L113-L168)

**Section sources**
- [registration_code.py:1-187](file://backend/app/services/registration_code.py#L1-L187)
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)

### Live Attendance Mirroring and Audit Trail
- After on-chain lock succeeds, the backend mirrors the check-in locally and emits a live event.
- Local mirror is idempotent per (session, student).
- Live panel displays attendees and counts without replaying chain events.

**Section sources**
- [attendance_api.py:352-389](file://backend/app/api/attendance.py#L352-L389)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)

## Dependency Analysis
Key dependencies and their roles:
- Flask + SQLAlchemy: HTTP routing and persistence
- PyJWT: JWT encode/decode
- Argon2-cffi: secure password hashing
- PIL: image decoding for face embedding
- Optional face_recognition: real biometric embeddings
- Redis: distributed storage for registration codes and identity challenges
- Blockchain client: on-chain attendance locking

```mermaid
graph LR
Flask["Flask API"] --> PyJWT["PyJWT"]
Flask --> Argon2["Argon2-cffi"]
Flask --> SQLA["SQLAlchemy"]
Flask --> PIL["PIL"]
Flask --> FR["face_recognition (optional)"]
Flask --> Redis["Redis"]
Flask --> BC["Blockchain Client"]
```

**Diagram sources**
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [registration_code.py:1-187](file://backend/app/services/registration_code.py#L1-L187)

**Section sources**
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [registration_code.py:1-187](file://backend/app/services/registration_code.py#L1-L187)

## Performance Considerations
- Face embedding:
  - Real provider depends on CPU and Python version constraints; demo provider is deterministic but not biometrically secure.
  - Cosine similarity computation is O(n) in vector dimension.
- Redis fallback:
  - Identity challenges fall back to process memory if Redis is unreachable; this limits distribution across processes.
  - Registration codes require Redis; unavailability returns 503.
- Rotation windows:
  - QR nonce rotation interval should balance replay resistance and client refresh latency.
- On-chain operations:
  - Attendance lock is the critical path; local mirroring and event emission are decoupled to avoid blocking responses.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common error categories and diagnostics:
- Authentication:
  - Missing or invalid JWT: check `Authorization` header and token lifetime.
  - Insufficient role: ensure the user’s role matches endpoint requirements.
- Identity verification:
  - Face not enrolled or provider mismatch: re-enroll face with the correct provider.
  - Similarity below threshold: adjust `FACE_MATCH_THRESHOLD` or improve capture quality.
  - WebAuthn device mismatch: confirm device binding and assertion origin.
- Device biometric flow:
  - Challenge reused or expired: request a new challenge; ensure timely submission.
  - Bad HMAC response: verify secret is stored securely and HMAC includes device_id.
- Attendance scan:
  - Nonce mismatch or expired: rescan QR to get current nonce.
  - Code mismatch or ambiguous: ensure unique code visibility; retry after rotation.
  - Device not bound or mismatch: register device and ensure consistent device_id.
  - Already locked on-chain: duplicate scan; no action required.

**Section sources**
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [attendance_api.py:70-390](file://backend/app/api/attendance.py#L70-L390)
- [face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)
- [device_credential.py:171-204](file://backend/app/services/device_credential.py#L171-L204)

## Security Best Practices and Compliance
- Secrets and keys:
  - Use strong, environment-managed `JWT_SECRET` and `SECRET_KEY`; never commit secrets.
  - Rotate signing keys and redeploy with updated configuration.
- Passwords:
  - Continue using Argon2id; tune cost parameters according to deployment capacity.
- Biometric data:
  - Do not transmit raw biometrics beyond enrollment where necessary; prefer device-side processing.
  - Avoid storing raw images or embeddings longer than needed; consider secure keychain/keystore usage on devices.
- Token policies:
  - Keep verification tokens short-lived and purpose-bound; reject misuse attempts.
  - Enforce strict audience and issuer validation when integrating additional services.
- Replay protection:
  - Rely on rotating nonces and single-use challenges; monitor for replay patterns.
- Rate limiting:
  - Enforce per-user and per-session limits for code attempts and identity verification retries.
- Compliance:
  - Minimize collection and retention of sensitive biometric data.
  - Provide clear consent and opt-out mechanisms.
  - Ensure audit logs do not include sensitive payloads; log outcomes and identifiers only.
  - Follow applicable regulations for biometric data handling and cross-border transfers.

[No sources needed since this section provides general guidance]

## Conclusion
The system implements a robust, multi-layered security model:
- Strong authentication with Argon2id and JWT
- Role-based access control for protected endpoints
- Pluggable face embedding with clear provider constraints
- Device-bound biometric verification with single-use challenges
- Zero-proxy attendance with rotating nonces and numeric codes
- On-chain anchoring for tamper-evident attendance records

For production hardening, prioritize:
- Secure key management and rotation
- Full WebAuthn ceremony implementation
- Robust Redis availability and monitoring
- Careful tuning of thresholds and rotation windows
- Comprehensive auditing and privacy controls for biometric data

[No sources needed since this section summarizes without analyzing specific files]