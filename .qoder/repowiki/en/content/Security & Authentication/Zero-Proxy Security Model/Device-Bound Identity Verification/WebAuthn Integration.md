# WebAuthn Integration

<cite>
**Referenced Files in This Document**
- [webauthn.py](file://backend/app/services/webauthn.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [students.py](file://backend/app/api/students.py)
- [auth.py](file://backend/app/models/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [attendance.js](file://mobile/lib/attendance.js)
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
9. [Security Considerations](#security-considerations)
10. [Conclusion](#conclusion)

## Introduction
This document explains the WebAuthn-style biometric authentication integration used by the project. The current implementation is a practical MVP that binds a student account to a mobile device and uses an OS-released secret after a successful biometric prompt (Face ID, Touch ID, Android BiometricPrompt, or Windows Hello). It does not yet implement the full standard WebAuthn credential ceremony; instead, it provides:

- Device binding to a stable `device_id`.
- A one-time device secret issued after enrollment.
- A single-use challenge-response flow using HMAC-SHA256.
- A short-lived verification token used for attendance check-in.
- A stubbed WebAuthn assertion path intended to be replaced with a real WebAuthn library later.

The documentation covers both the existing device-bound biometric flow and the planned full WebAuthn registration and authentication paths.

## Project Structure
The WebAuthn-related logic spans backend services, API routes, models, and the mobile client:

```mermaid
graph TB
subgraph "Mobile Client"
MJS["mobile/lib/attendance.js"]
end
subgraph "Backend API"
ATT["backend/app/api/attendance.py"]
STU["backend/app/api/students.py"]
end
subgraph "Backend Services"
WA["backend/app/services/webauthn.py"]
DC["backend/app/services/device_credential.py"]
AS["backend/app/services/auth.py"]
end
subgraph "Models"
AU["backend/app/models/auth.py"]
end
MJS --> STU
MJS --> ATT
STU --> DC
ATT --> WA
ATT --> AS
STU --> AS
AU --> ATT
AU --> STU
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

**Section sources**
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [students.py:1-20](file://backend/app/api/students.py#L1-L20)
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)

## Core Components
- **WebAuthn service stub**: Validates request shape and device binding for the MVP fingerprint path and raises typed errors.
- **Device credential service**: Generates secrets, issues single-use challenges, and verifies HMAC responses with Redis-backed TTL storage and in-memory fallback.
- **Attendance API**: Accepts face images or WebAuthn assertions for identity verification and performs the full attendance scan.
- **Student device API**: Registers devices, enrolls device secrets, issues challenges, and verifies device-biometric responses.
- **Authentication model and service**: Defines user roles and provides JWT-based route protection.
- **Mobile client**: Performs local biometric prompts, computes HMAC responses, and calls the server endpoints.

**Section sources**
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [device_credential.py:41-203](file://backend/app/services/device_credential.py#L41-L203)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

## Architecture Overview
The system supports two identity verification modalities before attendance scanning:

1. **Face embedding verification**: Compares a submitted face image against a stored embedding.
2. **Device-bound biometric verification**: Uses an OS-released secret after a biometric prompt to compute an HMAC response to a server-issued challenge.

Both flows return a short-lived verification token consumed by `/attendance/scan`.

```mermaid
sequenceDiagram
participant App as "Mobile App"
participant StudentsAPI as "Students API"
participant AttendanceAPI as "Attendance API"
participant DeviceCred as "Device Credential Service"
participant WebAuthn as "WebAuthn Service"
participant AuthSvc as "Auth Service"
App->>StudentsAPI : POST /students/device/enroll {device_id}
StudentsAPI->>DeviceCred : generate_secret()
DeviceCred-->>StudentsAPI : secret
StudentsAPI-->>App : {device_id, device_secret}
App->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>DeviceCred : issue_challenge(user_id)
DeviceCred-->>StudentsAPI : {challenge, ttl}
StudentsAPI-->>App : {challenge, expires_in}
App->>App : Compute HMAC(secret, challenge + " : " + device_id)
App->>StudentsAPI : POST /students/verify-identity-device {device_id, challenge, response}
StudentsAPI->>DeviceCred : consume_challenge()
DeviceCred-->>StudentsAPI : ok
StudentsAPI->>DeviceCred : response_matches()
DeviceCred-->>StudentsAPI : true
StudentsAPI-->>App : {verification_token, method : "device-biometric"}
App->>AttendanceAPI : POST /attendance/verify-identity {webauthn_assertion or face_image}
AttendanceAPI->>WebAuthn : verify_assertion(student, device_id, assertion)
WebAuthn-->>AttendanceAPI : success or error
AttendanceAPI-->>App : {verification_token, method : "webauthn"}
App->>AttendanceAPI : POST /attendance/scan {verification_token, device_id, session_id, nonce/code}
AttendanceAPI->>AuthSvc : require_auth()
AttendanceAPI-->>App : {status : "locked", transaction_hash}
```

**Diagram sources**
- [students.py:182-366](file://backend/app/api/students.py#L182-L366)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

## Detailed Component Analysis

### WebAuthn Assertion Stub
The WebAuthn service currently validates the assertion payload and ensures the device matches the student’s bound device. It raises a structured `WebAuthnError` on failure and leaves signature verification, challenge freshness, origin/rpId checks, and replay protection for future implementation.

Key responsibilities:
- Validate that the assertion is a non-empty object.
- Require a valid `device_id`.
- Ensure the student has a registered device.
- Ensure the assertion device matches the student’s bound device.
- Raise typed errors with codes and HTTP status values.

```mermaid
flowchart TD
Start(["verify_assertion(student, device_id, assertion)"]) --> CheckAssertion["Validate assertion is non-empty dict"]
CheckAssertion --> |Invalid| ErrorInvalid["Raise WebAuthnError 'invalid_webauthn_assertion'"]
CheckAssertion --> CheckDeviceId["Validate device_id"]
CheckDeviceId --> |Missing| ErrorMissing["Raise WebAuthnError 'missing_fields'"]
CheckDeviceId --> CheckBound["Check student.device_id exists"]
CheckBound --> |None| ErrorNotBound["Raise WebAuthnError 'device_not_bound'"]
CheckBound --> CheckMatch{"student.device_id == device_id?"}
CheckMatch --> |No| ErrorMismatch["Raise WebAuthnError 'device_mismatch'"]
CheckMatch --> Success["Return None (success)"]
```

**Diagram sources**
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)

**Section sources**
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)

### Device Credential Service
This service implements the MVP biometric trust anchor:

- Secret generation: 32 random bytes encoded as base64url.
- Challenge issuance: Single-use, time-limited challenge stored per student.
- Challenge consumption: Atomic spend with Redis when available, otherwise in-memory fallback.
- Response verification: Constant-time HMAC-SHA256 comparison.

Challenge storage behavior:
- Uses Redis if configured and reachable.
- Logs once when Redis is unreachable and falls back to process memory.
- Drops a failed Redis connection mid-operation and continues with fallback.
- Marks spent challenges so replays are reported as `challenge_used`.

```mermaid
flowchart TD
Issue(["issue_challenge(student_id)"]) --> Gen["Generate random challenge"]
Gen --> TryRedis["Try Redis SET open_key(open, ttl)"]
TryRedis --> |Success| ReturnIssue["Return (challenge, ttl)"]
TryRedis --> |Fail| Fallback["Use in-memory store"]
Fallback --> ReturnIssue
Consume(["consume_challenge(student_id, challenge)"]) --> KeyGen["Build open_key and used_key"]
KeyGen --> TryRedisConsume["Try Redis delete(open_key)"]
TryRedisConsume --> |Deleted| MarkUsed["SET used_key(used, grace_ttl)"]
MarkUsed --> Ok["Return CHALLENGE_OK"]
TryRedisConsume --> |Exists used_key| Used["Return CHALLENGE_USED"]
TryRedisConsume --> |Not found| Expired["Return CHALLENGE_EXPIRED"]
TryRedisConsume --> |Redis fail| FallbackConsume["Use in-memory store"]
FallbackConsume --> Ok
```

**Diagram sources**
- [device_credential.py:120-203](file://backend/app/services/device_credential.py#L120-L203)

**Section sources**
- [device_credential.py:41-203](file://backend/app/services/device_credential.py#L41-L203)

### Student Device API
The student device API manages device binding, secret enrollment, challenge issuance, and device-biometric verification:

- `/student/register-device`: Binds a client-generated `device_id` to the authenticated student. Only the first binding is allowed; rebinding requires admin action.
- `/students/device/enroll`: Issues a one-time device secret bound to the student’s device. The secret is returned only once.
- `/students/identity/challenge`: Returns a single-use challenge with TTL.
- `/students/verify-identity-device`: Verifies HMAC response and returns a short-lived verification token with method `device-biometric`.

```mermaid
sequenceDiagram
participant Client as "Client"
participant StudentsAPI as "Students API"
participant DB as "Database"
participant DC as "Device Credential Service"
Client->>StudentsAPI : POST /student/register-device {device_id}
StudentsAPI->>DB : Bind device_id to student (first binding only)
DB-->>StudentsAPI : student record
StudentsAPI-->>Client : {already_bound : false}
Client->>StudentsAPI : POST /students/device/enroll {device_id}
StudentsAPI->>DC : generate_secret()
DC-->>StudentsAPI : secret
StudentsAPI->>DB : Store device_secret
StudentsAPI-->>Client : {device_id, device_secret, algorithm, response_format}
Client->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>DC : issue_challenge(user_id)
DC-->>StudentsAPI : {challenge, ttl}
StudentsAPI-->>Client : {challenge, expires_in}
Client->>StudentsAPI : POST /students/verify-identity-device {device_id, challenge, response}
StudentsAPI->>DC : consume_challenge()
DC-->>StudentsAPI : ok
StudentsAPI->>DC : response_matches()
DC-->>StudentsAPI : true
StudentsAPI-->>Client : {verification_token, method : "device-biometric"}
```

**Diagram sources**
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)

**Section sources**
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)

### Attendance Identity Verification and Scan
The attendance API accepts either face images or WebAuthn assertions for identity verification and then performs the full check-in:

- `/attendance/verify-identity`:
  - Face path: embeds face image, compares with stored embedding, mints verification token with method `face`.
  - WebAuthn path: calls `verify_assertion`, mints verification token with method `webauthn`.
- `/attendance/scan`:
  - Validates verification token, session nonce/code, device binding, and on-chain lock.
  - Emits live attendance updates and records on-chain lock.

```mermaid
sequenceDiagram
participant App as "Mobile App"
participant AttendanceAPI as "Attendance API"
participant WebAuthn as "WebAuthn Service"
participant TokenSvc as "Verification Token Service"
participant Blockchain as "Blockchain Service"
App->>AttendanceAPI : POST /attendance/verify-identity {webauthn_assertion}
AttendanceAPI->>WebAuthn : verify_assertion(student, device_id, assertion)
WebAuthn-->>AttendanceAPI : success
AttendanceAPI->>TokenSvc : mint(student_id, "webauthn", device_id)
TokenSvc-->>AttendanceAPI : {token, expires_at}
AttendanceAPI-->>App : {verification_token, method : "webauthn"}
App->>AttendanceAPI : POST /attendance/scan {verification_token, device_id, session_id, nonce/code}
AttendanceAPI->>TokenSvc : verify(token)
TokenSvc-->>AttendanceAPI : claims
AttendanceAPI->>Blockchain : is_locked(student_id, session_id)
Blockchain-->>AttendanceAPI : false
AttendanceAPI->>Blockchain : lock_attendance(student_id, session_id)
Blockchain-->>AttendanceAPI : {transaction_hash, block_number, locked_at}
AttendanceAPI-->>App : {status : "locked", transaction_hash, checked_in_at}
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)

### Mobile Client Flow
The mobile client performs local biometric prompts, reads the device secret, requests a challenge, computes the HMAC response, and submits it to the server. It also handles cancellation and unavailability cases from the platform authenticator.

```mermaid
flowchart TD
Start(["Start device identity verification"]) --> GetDeviceId["Read device_id"]
GetDeviceId --> ReadSecret["Read device_secret from secure storage"]
ReadSecret --> Prompt["Trigger OS biometric prompt"]
Prompt --> PromptOk{"Biometric success?"}
PromptOk --> |No| HandleCancel["Handle cancel/unavailable error"]
PromptOk --> |Yes| FetchChallenge["GET /students/identity/challenge"]
FetchChallenge --> ComputeHMAC["Compute HMAC_SHA256(secret, challenge + ':' + device_id)"]
ComputeHMAC --> SubmitVerify["POST /students/verify-identity-device"]
SubmitVerify --> Result{"Server returns verification_token?"}
Result --> |Yes| Continue["Proceed to attendance scan"]
Result --> |No| ShowError["Show error to user"]
```

**Diagram sources**
- [attendance.js:105-136](file://mobile/lib/attendance.js#L105-L136)

**Section sources**
- [attendance.js:105-136](file://mobile/lib/attendance.js#L105-L136)

## Dependency Analysis
The following diagram shows how components depend on each other during the WebAuthn and device-biometric flows:

```mermaid
graph LR
WA["webauthn.py"] --> ATT["attendance.py"]
DC["device_credential.py"] --> STU["students.py"]
DC --> ATT
AS["auth_service.py"] --> ATT
AS --> STU
AU["auth.py"] --> ATT
AU --> STU
MJS["attendance.js"] --> STU
MJS --> ATT
```

**Diagram sources**
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [attendance.js:105-136](file://mobile/lib/attendance.js#L105-L136)

**Section sources**
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [device_credential.py:41-203](file://backend/app/services/device_credential.py#L41-L203)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [attendance.js:105-136](file://mobile/lib/attendance.js#L105-L136)

## Performance Considerations
- **Challenge storage**: Redis is preferred for multi-process deployments; the module logs once and falls back to in-memory storage if Redis is unreachable.
- **Constant-time comparison**: HMAC responses use constant-time comparison to mitigate timing attacks.
- **Short-lived tokens**: Verification tokens have a small TTL to reduce exposure windows.
- **Atomic operations**: Challenge consumption is designed to be atomic where possible, preventing retries on the same challenge.
- **Minimal server-side computation**: The MVP avoids expensive cryptographic verification until the full WebAuthn implementation is added.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common error scenarios and their meanings:

- **WebAuthn assertion validation failures**:
  - `invalid_webauthn_assertion`: Assertion payload is missing or malformed.
  - `missing_fields`: `device_id` is required alongside the assertion.
  - `device_not_bound`: Student has no registered device.
  - `device_mismatch`: Assertion device does not match the student’s bound device.

- **Device credential failures**:
  - `challenge_expired`: Challenge unknown or expired.
  - `challenge_used`: Challenge already spent; request a new one.
  - `bad_response`: HMAC response does not match expected value.
  - `not_enrolled`: No device secret issued yet; enroll via the device enrollment endpoint.
  - `device_taken`: Device ID already bound to another student.
  - `device_already_bound`: Student already has a different device bound; admin rebinding required.
  - `secret_already_enrolled`: Device secret already issued; administrator must rebind to issue a new one.

- **Attendance scan failures**:
  - `verification_token_invalid`: Token missing, expired, or invalid.
  - `student_mismatch`: Verification token belongs to a different student.
  - `session_not_found`, `session_inactive`, `session_ended`: Session issues.
  - `nonce_mismatch`, `nonce_expired`, `code_mismatch`: Nonce or numeric code mismatch.
  - `device_not_bound`, `device_mismatch`: Device binding issues.
  - `attendance_already_locked`: Attendance already locked on-chain.

**Section sources**
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [students.py:35-46](file://backend/app/api/students.py#L35-L46)
- [students.py:324-366](file://backend/app/api/students.py#L324-L366)
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)

## Security Considerations
- **Phishing resistance**:
  - The MVP relies on device binding and OS-controlled secrets rather than full WebAuthn rpId/origin checks.
  - Full WebAuthn should enforce origin and rpId validation to prevent phishing sites from reusing credentials.

- **Replay attack prevention**:
  - Challenges are single-use and time-limited.
  - Spent challenges are marked to distinguish replay attempts from expiration.
  - Verification tokens are short-lived and scoped to specific methods and students.

- **Fallback mechanisms**:
  - If biometric authentication is unavailable, the system can fall back to face embedding verification or numeric code entry depending on the flow.
  - The mobile client maps platform errors such as `not_enrolled`, `not_available`, and `passcode_not_set` to user-friendly messages.

- **Credential storage patterns**:
  - Device secrets are stored securely on the device behind biometric access control.
  - Server-side secrets are stored in plain form in the MVP; production should encrypt or use a secure key management system.
  - Public keys for full WebAuthn should be stored securely and associated with device credentials.

- **Future WebAuthn implementation**:
  - Replace the stub `verify_assertion` with a real WebAuthn library.
  - Implement public key credential creation and verification.
  - Add challenge freshness, origin/rpId checks, and counter-based replay protection.

**Section sources**
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [attendance.js:105-136](file://mobile/lib/attendance.js#L105-L136)

## Conclusion
The current WebAuthn integration provides a practical MVP for passwordless biometric authentication through device binding and challenge-response verification. It integrates with platform authenticators by leveraging OS-released secrets after successful biometric prompts. The architecture supports both face-based and device-biometric verification paths, returning short-lived tokens consumed by the attendance scan endpoint.

For production readiness, the system should adopt a full WebAuthn implementation with proper credential registration, public key verification, origin/rpId enforcement, and robust replay protection. Until then, the existing device-bound biometric flow offers a secure-enough foundation for campus environments while maintaining clear migration paths to standard WebAuthn.

[No sources needed since this section summarizes without analyzing specific files]