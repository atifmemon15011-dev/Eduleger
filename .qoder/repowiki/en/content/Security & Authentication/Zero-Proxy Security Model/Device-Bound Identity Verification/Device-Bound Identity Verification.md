# Device-Bound Identity Verification

<cite>
**Referenced Files in This Document**   
- [students.py](file://backend/app/api/students.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [webauthn.py](file://backend/app/services/webauthn.py)
- [student.py](file://backend/app/models/student.py)
- [admin.py](file://backend/app/api/admin.py)
- [device.js](file://mobile/lib/device.js)
- [attendance.js](file://mobile/lib/attendance.js)
- [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx)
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
9. [Privacy, Data Retention, and Compliance](#privacy-data-retention-and-compliance)
10. [Conclusion](#conclusion)

## Introduction
This document explains the device-bound identity verification system that ties a student’s identity to a specific mobile or web device. The design uses:
- A one-time device binding step that associates a client-generated device identifier with a student account.
- A server-issued HMAC secret stored only on the device behind the operating system’s biometric prompt.
- A short-lived, single-use challenge-response flow that proves possession of the device secret without transmitting it.
- A fallback WebAuthn-style assertion gate for future full cryptographic verification.
- An administrative rebind path for lost or replaced devices.

The system is designed so that the trust anchor is not just “the user knows a password,” but “the user is present on the registered device.”

## Project Structure
The relevant implementation spans backend API endpoints, a device credential service, a simplified WebAuthn verifier, data models, admin operations, and both mobile and frontend UI components.

```mermaid
graph TB
subgraph "Mobile App"
M_Device["mobile/lib/device.js"]
M_Attendance["mobile/lib/attendance.js"]
end
subgraph "Web Frontend"
F_Card["frontend/src/components/student/DeviceRegistrationCard.jsx"]
end
subgraph "Backend API"
S_Students["backend/app/api/students.py"]
S_Admin["backend/app/api/admin.py"]
end
subgraph "Backend Services"
S_DeviceCred["backend/app/services/device_credential.py"]
S_WebAuthn["backend/app/services/webauthn.py"]
end
subgraph "Data Model"
M_Student["backend/app/models/student.py"]
end
M_Device --> S_Students
M_Attendance --> S_Students
F_Card --> S_Students
S_Students --> S_DeviceCred
S_Students --> M_Student
S_Admin --> M_Student
S_Students --> S_WebAuthn
```

**Diagram sources**
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [attendance.js:44-136](file://mobile/lib/attendance.js#L44-L136)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

**Section sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [attendance.js:44-136](file://mobile/lib/attendance.js#L44-L136)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

## Core Components
- **Device binding endpoint**: Associates a client-generated device identifier with a student account. Only one device can be bound per student; rebinding requires an administrator.
- **Device enrollment endpoint**: Issues a one-time HMAC secret after confirming the request comes from the bound device.
- **Challenge service**: Generates short-lived, single-use challenges stored in Redis when available, falling back to process memory.
- **Identity verification endpoint**: Validates the HMAC response against the stored secret and returns a short-lived verification token.
- **Simplified WebAuthn verifier**: Currently validates device binding and fields; full signature verification is marked as future work.
- **Admin rebind endpoint**: Allows administrators to replace a lost or compromised device and clear the old device secret.
- **Mobile device helper**: Manages device identifiers, enrolled state, and secure storage of the device secret behind biometric prompts.
- **Frontend device registration card**: Provides a simple UI for entering a student ID and initiating device registration.

**Section sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device_credential.py:41-204](file://backend/app/services/device_credential.py#L41-L204)
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [admin.py:18-70](file://backend/app/api/admin.py#L18-L70)
- [device.js:23-116](file://mobile/lib/device.js#L23-L116)
- [DeviceRegistrationCard.jsx:7-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L64)

## Architecture Overview
The device-bound identity flow consists of three main phases:
1. **Device binding and enrollment**: Bind the device identifier and issue the one-time secret.
2. **Challenge-response verification**: Prove possession of the secret using a short-lived challenge.
3. **Verification token issuance**: Produce a token usable by the attendance verification pipeline.

```mermaid
sequenceDiagram
participant Client as "Mobile/Web Client"
participant StudentsAPI as "students.py"
participant CredentialService as "device_credential.py"
participant Model as "student.py"
participant AdminAPI as "admin.py"
Note over Client,Model : Phase 1 - Binding and Enrollment
Client->>StudentsAPI : POST /student/register-device
StudentsAPI->>Model : Ensure student row and bind device_id
StudentsAPI-->>Client : Bound device confirmed
Client->>StudentsAPI : POST /students/device/enroll
StudentsAPI->>CredentialService : generate_secret()
StudentsAPI->>Model : Store device_secret once
StudentsAPI-->>Client : Return device_secret (one time)
Note over Client,Model : Phase 2 - Challenge and Response
Client->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>CredentialService : issue_challenge()
StudentsAPI-->>Client : {challenge, expires_in}
Client->>StudentsAPI : POST /students/verify-identity-device
StudentsAPI->>CredentialService : consume_challenge()
StudentsAPI->>CredentialService : response_matches()
StudentsAPI-->>Client : verification_token
Note over Client,Model : Phase 3 - Lost Device Recovery
Admin->>AdminAPI : POST /admin/rebind-device
AdminAPI->>Model : Replace device_id and clear device_secret
AdminAPI-->>Admin : Rebind result
```

**Diagram sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [admin.py:18-70](file://backend/app/api/admin.py#L18-L70)

## Detailed Component Analysis

### Device Binding Workflow
The binding workflow ensures that each student identity is associated with exactly one device. The first successful binding sets `device_id`; subsequent bindings are rejected unless they repeat the same device. If another student already owns the device identifier, the request fails with a conflict error.

Key behaviors:
- A missing student row is created automatically when needed.
- Device identifiers are globally unique across students.
- Rebinding a different device requires an administrator operation.

```mermaid
flowchart TD
Start(["POST /student/register-device"]) --> Validate["Validate device_id"]
Validate --> EnsureStudent["Ensure student row exists"]
EnsureStudent --> HasBinding{"Has existing device_id?"}
HasBinding --> |No| CheckTaken["Check if device_id is taken by another student"]
CheckTaken --> |Taken| Conflict["Return device_taken"]
CheckTaken --> |Available| Bind["Set student.device_id"]
HasBinding --> |Yes| SameDevice{"Same device_id?"}
SameDevice --> |Yes| Idempotent["Return already_bound"]
SameDevice --> |No| AlreadyBound["Return device_already_bound"]
Bind --> Success["Return bound student"]
Idempotent --> End(["Done"])
AlreadyBound --> End
Conflict --> End
Success --> End
```

**Diagram sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [student.py:27-36](file://backend/app/models/student.py#L27-L36)

**Section sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [student.py:19-36](file://backend/app/models/student.py#L19-L36)

### Device Enrollment and Secret Storage
Enrollment issues a one-time secret tied to the bound device. The secret is generated by the device credential service and stored in the student model. The API returns the secret only once; repeated enrollment attempts return a conflict indicating that the secret is already enrolled.

Important properties:
- The secret is generated as random bytes encoded as base64url.
- The secret is stored in plain form in the database as a documented simplification.
- The enrollment endpoint also enforces the same device-binding rules as the binding endpoint.

```mermaid
flowchart TD
Start(["POST /students/device/enroll"]) --> Validate["Validate device_id"]
Validate --> EnsureStudent["Ensure student row exists"]
EnsureStudent --> CheckDevice["Check device_id matches bound device"]
CheckDevice --> |Mismatch| DeviceAlreadyBound["Return device_already_bound"]
CheckDevice --> |Match| HasSecret{"Has device_secret?"}
HasSecret --> |Yes| SecretAlreadyEnrolled["Return secret_already_enrolled"]
HasSecret --> |No| Generate["generate_secret()"]
Generate --> Store["Store device_secret"]
Store --> Return["Return device_secret once"]
```

**Diagram sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [device_credential.py:130-132](file://backend/app/services/device_credential.py#L130-L132)
- [student.py:31-36](file://backend/app/models/student.py#L31-L36)

**Section sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [device_credential.py:130-132](file://backend/app/services/device_credential.py#L130-L132)
- [student.py:31-36](file://backend/app/models/student.py#L31-L36)

### Challenge Issuance and Consumption
Challenges are short-lived tokens used to prove possession of the device secret. They are issued per student and consumed exactly once. The service prefers Redis for distributed storage and falls back to in-memory storage when Redis is unavailable.

Behavioral details:
- Challenges have a configurable TTL.
- Spent challenges leave a grace-period marker so replay attempts are reported as `challenge_used`.
- Unknown or expired challenges are reported as `challenge_expired`.

```mermaid
flowchart TD
Start(["GET /students/identity/challenge"]) --> Issue["issue_challenge(student_id)"]
Issue --> RedisCheck{"Redis reachable?"}
RedisCheck --> |Yes| SetOpen["Set open challenge with TTL"]
RedisCheck --> |No| MemStore["Store in process memory"]
SetOpen --> ReturnChallenge["Return challenge and TTL"]
MemStore --> ReturnChallenge
ReturnChallenge --> Verify["POST /students/verify-identity-device"]
Verify --> Consume["consume_challenge(student_id, challenge)"]
Consume --> Outcome{"OK / Used / Expired"}
Outcome --> |Used| ReplayError["Return challenge_used"]
Outcome --> |Expired| ExpireError["Return challenge_expired"]
Outcome --> |OK| Continue["Continue HMAC verification"]
```

**Diagram sources**
- [students.py:264-276](file://backend/app/api/students.py#L264-L276)
- [device_credential.py:151-204](file://backend/app/services/device_credential.py#L151-L204)

**Section sources**
- [students.py:264-276](file://backend/app/api/students.py#L264-L276)
- [device_credential.py:151-204](file://backend/app/services/device_credential.py#L151-L204)

### HMAC-Based Identity Verification
The identity verification endpoint validates that the client possesses the device secret without transmitting it. The client computes `HMAC_SHA256(secret, challenge + ":" + device_id)` and sends the lowercase hex digest. The server recomputes the expected value and compares it in constant time.

Security characteristics:
- The challenge is consumed before comparing the response, preventing retry attacks on the same challenge.
- The device identifier is included in the HMAC message to bind the response to the registered device.
- On success, a verification token is minted with method `device-biometric`.

```mermaid
flowchart TD
Start(["POST /students/verify-identity-device"]) --> Parse["Parse device_id, challenge, response"]
Parse --> EnsureStudent["Ensure student row"]
EnsureStudent --> Enrolled{"Has device_secret?"}
Enrolled --> |No| NotEnrolled["Return not_enrolled"]
Enrolled --> |Yes| DeviceMatch{"device_id matches?"}
DeviceMatch --> |No| DeviceMismatch["Return device_mismatch"]
DeviceMatch --> |Yes| Consume["consume_challenge()"]
Consume --> ValidChallenge{"Valid?"}
ValidChallenge --> |No| ChallengeError["Return challenge_expired or challenge_used"]
ValidChallenge --> |Yes| Compare["response_matches()"]
Compare --> Match{"HMAC matches?"}
Match --> |No| BadResponse["Return bad_response"]
Match --> |Yes| MintToken["Mint verification_token"]
MintToken --> Return["Return verification_token and method"]
```

**Diagram sources**
- [students.py:279-367](file://backend/app/api/students.py#L279-L367)
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)

**Section sources**
- [students.py:279-367](file://backend/app/api/students.py#L279-L367)
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)

### WebAuthn Integration and Assertion Gate
The WebAuthn module currently acts as a stub for Module 1. It validates that:
- The assertion payload is a non-empty object.
- The device identifier is present.
- The student has a bound device.
- The assertion device matches the registered device.

Full WebAuthn verification—public key signature validation, challenge freshness, origin/rpId checks, and counter replay protection—is marked as future work.

```mermaid
classDiagram
class WebAuthnError {
+string code
+string message
+int status
}
class WebAuthnVerifier {
+verify_assertion(student, device_id, assertion) void
}
class StudentModel {
+int id
+string device_id
}
WebAuthnVerifier --> StudentModel : "checks device binding"
WebAuthnVerifier --> WebAuthnError : "raises on failure"
```

**Diagram sources**
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [student.py:19-36](file://backend/app/models/student.py#L19-L36)

**Section sources**
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)

### Mobile Device Credential Management
The mobile device helper manages:
- A persistent device identifier stored securely.
- Enrollment state tracking.
- Secure storage of the device secret behind biometric authentication where supported.
- HMAC computation matching the backend expectation.

Operational notes:
- The device identifier is not secret; it is stored next to the account on the server.
- The secret is protected by the OS biometric prompt and should not be migrated through backups.
- Enrollment calls bind the device first, then request the one-time secret.

```mermaid
flowchart TD
Start(["Mobile setup"]) --> GetDeviceId["getDeviceId()"]
GetDeviceId --> RegisterDevice["POST /student/register-device"]
RegisterDevice --> EnrollSecret["POST /students/device/enroll"]
EnrollSecret --> StoreSecret["SecureStore.setItemAsync(secret)"]
StoreSecret --> MarkEnrolled["Mark enrolled"]
MarkEnrolled --> Ready["Ready for identity verification"]
Ready --> BiometricPrompt["LocalAuthentication prompt"]
BiometricPrompt --> ReadSecret["readDeviceSecret()"]
ReadSecret --> ComputeHMAC["hmacSha256Hex(secret, challenge:device_id)"]
ComputeHMAC --> Submit["POST /students/verify-identity-device"]
```

**Diagram sources**
- [device.js:41-116](file://mobile/lib/device.js#L41-L116)
- [attendance.js:121-136](file://mobile/lib/attendance.js#L121-L136)
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)

**Section sources**
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [attendance.js:44-136](file://mobile/lib/attendance.js#L44-L136)

### Frontend Device Registration Card
The frontend component provides a minimal interface for entering a student ID and triggering device registration. It displays errors and offers a demo continuation option when appropriate.

Design characteristics:
- Accepts numeric student IDs.
- Disables actions while busy.
- Shows structured error banners with API error descriptions.

**Section sources**
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

### Multi-Device Support Limitations
The current design intentionally limits multi-device support:
- Each student can have only one bound device.
- Moving a binding to another device is blocked at the API level.
- Rebinding requires an administrator operation.
- The device secret is cleared during admin rebind, forcing the new device to enroll again.

This limitation reduces risk from credential sharing and device cloning but requires operational procedures for device loss or replacement.

**Section sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [admin.py:18-70](file://backend/app/api/admin.py#L18-L70)

## Dependency Analysis
The device-bound identity system depends on several backend services and models:

```mermaid
graph LR
StudentsAPI["students.py"] --> DeviceCred["device_credential.py"]
StudentsAPI --> StudentModel["student.py"]
StudentsAPI --> WebAuthn["webauthn.py"]
AdminAPI["admin.py"] --> StudentModel
MobileDevice["mobile/lib/device.js"] --> StudentsAPI
MobileAttendance["mobile/lib/attendance.js"] --> StudentsAPI
FrontendCard["DeviceRegistrationCard.jsx"] --> StudentsAPI
```

**Diagram sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [attendance.js:44-136](file://mobile/lib/attendance.js#L44-L136)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

**Section sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [attendance.js:44-136](file://mobile/lib/attendance.js#L44-L136)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

## Performance Considerations
- **Challenge storage**: Redis is preferred for distributed, shared-state challenge handling. When Redis is unreachable, the service falls back to in-memory storage, which is suitable for single-process demos but does not scale across processes.
- **Constant-time comparison**: HMAC responses are compared using constant-time comparison to reduce timing side-channel risk.
- **Short-lived tokens**: Verification tokens have a short lifetime, reducing the window for misuse.
- **Single-use challenges**: Challenges are consumed immediately, limiting replay opportunities.
- **Minimal server-side secret exposure**: The device secret is returned only once and is intended to be stored securely on the device.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common error scenarios and their meanings:

- **Missing fields**: Required parameters such as `device_id`, `challenge`, or `response` were absent or empty.
- **Device taken**: The provided device identifier is already bound to another student.
- **Device already bound**: The student already has a different device bound; rebinding requires an administrator.
- **Secret already enrolled**: The student already has a device secret; enrollment must be performed by an administrator who rebinds the device first.
- **Not enrolled**: No device secret was issued yet; the device must complete enrollment.
- **Device mismatch**: The submitted device identifier does not match the student’s registered device.
- **Challenge expired**: The challenge is unknown or older than its TTL.
- **Challenge used**: The challenge was already spent; request a new challenge.
- **Bad response**: The HMAC response does not match the expected value.
- **Biometric unavailable or cancelled**: The mobile app detected that biometrics are unavailable, cancelled, or failed locally.

Recommended recovery steps:
- For enrollment failures, ensure the device is bound first and then call the enrollment endpoint.
- For challenge errors, request a fresh challenge after the biometric prompt.
- For device mismatch, use the correct registered device or request an administrator rebind.
- For lost devices, use the admin rebind endpoint to assign a new device and clear the old secret.

**Section sources**
- [students.py:35-46](file://backend/app/api/students.py#L35-L46)
- [students.py:146-179](file://backend/app/api/students.py#L146-L179)
- [students.py:204-261](file://backend/app/api/students.py#L204-L261)
- [students.py:308-367](file://backend/app/api/students.py#L308-L367)
- [device.js:19-21](file://mobile/lib/device.js#L19-L21)
- [attendance.js:105-119](file://mobile/lib/attendance.js#L105-L119)

## Privacy, Data Retention, and Compliance
The system handles sensitive identity material and therefore requires careful privacy and compliance considerations:

- **Device secret storage**: The device secret is stored in plain form in the database as a documented simplification. Production deployments should encrypt secrets at rest and restrict access to the database.
- **Biometric data handling**: The current flow treats the OS biometric prompt as the trust anchor rather than uploading raw biometric templates. However, the device secret is still sensitive and must be treated as equivalent to a long-lived credential.
- **Device identifier**: The device identifier is not secret and is stored next to the account. It should not be used alone as proof of identity.
- **Challenge lifecycle**: Challenges are short-lived and single-use, minimizing exposure windows.
- **Multi-device policy**: Restricting one device per student reduces credential-sharing risk but increases operational overhead for device changes.
- **Auditability**: Administrators should log rebind operations and secret clearance events for accountability.
- **Retention policy**: Device secrets should be retained only as long as necessary for active device binding. When a device is rebound, the old secret should be cleared.
- **Compliance requirements**: Depending on jurisdiction, biometric-related flows may fall under biometric privacy laws. Even though raw biometric images are not transmitted in this flow, the system should document consent, purpose limitation, data minimization, and user rights.

[No sources needed since this section provides general guidance]

## Conclusion
The device-bound identity verification system anchors student identity to a specific device through a combination of device binding, one-time secret enrollment, and challenge-response verification. The mobile app protects the secret behind the OS biometric prompt, while the backend enforces single-use challenges and constant-time HMAC verification. Full WebAuthn signature verification is planned as future work. Multi-device support is intentionally limited to reduce risk, with administrator-controlled rebinding for lost or compromised devices. Operational hardening should focus on securing the device secret at rest, strengthening audit logging, and aligning data retention and privacy practices with applicable regulations.

[No sources needed since this section summarizes without analyzing specific files]