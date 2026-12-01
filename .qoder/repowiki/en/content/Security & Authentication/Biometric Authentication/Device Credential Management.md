# Device Credential Management

<cite>
**Referenced Files in This Document**
- [device_credential.py](file://backend/app/services/device_credential.py)
- [students.py](file://backend/app/api/students.py)
- [student.py](file://backend/app/models/student.py)
- [auth.py](file://backend/app/api/auth.py)
- [config.py](file://backend/app/config.py)
- [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx)
- [device.js](file://mobile/lib/device.js)
- [attendance.js](file://mobile/lib/attendance.js)
- [webauthn.py](file://backend/app/services/webauthn.py)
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
9. [Conclusion](#conclusion)

## Introduction
This document explains how the system binds a user identity to a specific device and uses that binding to issue short-lived attendance verification tokens without requiring the server to perform biometric matching. The design centers on:

- A client-generated device identifier.
- A one-time device secret issued by the server after enrollment.
- A challenge-response flow using HMAC-SHA256.
- Secure local storage of the device secret behind an OS biometric prompt.
- Single-use challenges with Redis-backed or process-memory fallback semantics.
- Admin-controlled device rebinding for lost or changed phones.

The implementation spans backend API routes, a dedicated device credential service, student model fields, mobile app secure storage, and frontend device registration UI.

## Project Structure
The device credential feature is implemented across several layers:

| Layer | Responsibility | Key Files |
|---|---|---|
| Backend API | Student device binding, enrollment, challenge issuance, and verification | [students.py](file://backend/app/api/students.py) |
| Backend Service | Challenge minting, consumption, HMAC helpers, Redis/memory store | [device_credential.py](file://backend/app/services/device_credential.py) |
| Data Model | Student row holding `device_id`, `device_secret`, and biometric embeddings | [student.py](file://backend/app/models/student.py) |
| Configuration | Challenge TTL, verification token lifetime, Redis URL | [config.py](file://backend/app/config.py) |
| Mobile App | Device ID generation, secure secret storage, biometric prompt, HMAC computation | [device.js](file://mobile/lib/device.js), [attendance.js](file://mobile/lib/attendance.js) |
| Frontend Web | One-time device registration card for web demo flows | [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx) |
| Tests | End-to-end checks for enrollment, replay protection, and verification | [test_device_auth.py](file://backend/test_device_auth.py) |

```mermaid
graph TB
Client["Mobile App<br/>device.js + attendance.js"] --> API["Backend API<br/>students.py"]
API --> Service["Device Credential Service<br/>device_credential.py"]
API --> Model["Student Model<br/>student.py"]
API --> Config["Configuration<br/>config.py"]
API --> DB["Database"]
Service --> Redis["Redis or Process Memory"]
WebUI["Frontend Web<br/>DeviceRegistrationCard.jsx"] --> API
```

**Diagram sources**
- [students.py:129-366](file://backend/app/api/students.py#L129-L366)
- [device_credential.py:120-203](file://backend/app/services/device_credential.py#L120-L203)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)
- [config.py:70-79](file://backend/app/config.py#L70-L79)
- [device.js:41-115](file://mobile/lib/device.js#L41-L115)
- [attendance.js:44-136](file://mobile/lib/attendance.js#L44-L136)
- [DeviceRegistrationCard.jsx:7-63](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L63)

**Section sources**
- [students.py:1-20](file://backend/app/api/students.py#L1-L20)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [student.py:1-14](file://backend/app/models/student.py#L1-L14)
- [device.js:1-16](file://mobile/lib/device.js#L1-L16)
- [DeviceRegistrationCard.jsx:7-11](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L11)

## Core Components
The core device credential mechanism consists of five interacting parts:

1. **Device Identifier Generation**
   - The mobile app generates a UUID-like device identifier and stores it in secure storage.
   - The same identifier is sent to the server during device binding.

2. **Device Binding**
   - The server associates the device identifier with the authenticated student account.
   - Only one device can be bound per student; re-binding requires admin intervention.

3. **One-Time Secret Enrollment**
   - After binding, the server issues a 32-byte random secret once.
   - The mobile app stores this secret behind the OS biometric prompt.

4. **Challenge-Response Verification**
   - The server issues a single-use challenge with a short TTL.
   - The mobile app computes HMAC-SHA256 over the challenge and device identifier.
   - The server verifies the response and issues a short-lived verification token.

5. **Verification Token Usage**
   - The verification token is consumed by the attendance verification path.
   - It has the same shape as the face-based verification token, allowing unified scanning.

**Section sources**
- [device.js:41-115](file://mobile/lib/device.js#L41-L115)
- [students.py:129-261](file://backend/app/api/students.py#L129-L261)
- [device_credential.py:120-203](file://backend/app/services/device_credential.py#L120-L203)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)

## Architecture Overview
The device credential architecture separates trust anchors from server-side processing:

- The mobile OS is the trust anchor for releasing the device secret only after a successful biometric prompt.
- The server never performs biometric matching; it validates that the correct device holds the correct secret.
- Challenges are single-use and time-limited to prevent replay attacks.
- Device binding enforces a one-device-per-student policy unless an administrator explicitly rebinds.

```mermaid
sequenceDiagram
participant App as "Mobile App"
participant API as "Backend API"
participant Service as "Device Credential Service"
participant Store as "Redis / Memory"
participant DB as "Database"
App->>API : POST /student/register-device
API->>DB : Bind device_id to student
API-->>App : Bound successfully
App->>API : POST /students/device/enroll
API->>DB : Check existing device_secret
API->>Service : generate_secret()
Service-->>API : Random 32-byte secret
API->>DB : Store device_secret once
API-->>App : Return device_secret once
App->>API : GET /students/identity/challenge
API->>Service : issue_challenge()
Service->>Store : Create single-use challenge
API-->>App : challenge + expires_in
App->>App : Biometric prompt -> readDeviceSecret()
App->>App : Compute HMAC(secret, challenge : device_id)
App->>API : POST /students/verify-identity-device
API->>Service : consume_challenge()
Service->>Store : Mark challenge used
API->>Service : response_matches()
API-->>App : verification_token + method=device-biometric
```

**Diagram sources**
- [students.py:129-261](file://backend/app/api/students.py#L129-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)
- [device_credential.py:120-203](file://backend/app/services/device_credential.py#L120-L203)
- [device.js:64-115](file://mobile/lib/device.js#L64-L115)
- [attendance.js:121-136](file://mobile/lib/attendance.js#L121-L136)

## Detailed Component Analysis

### Device Fingerprinting and Unique Identifier Generation
The mobile app treats the device identifier as a non-secret stable handle for the phone. It is generated once and persisted in secure storage. If secure storage is unavailable, the operation fails early rather than falling back to insecure storage.

Key behaviors:
- Device ID is created using a platform UUID generator when not already present.
- Device ID is stored under a stable key in secure storage.
- Enrollment checks whether the device is already enrolled by comparing stored markers and device ID.
- The device ID is included in the HMAC message so the response is bound to both the secret and the device.

```mermaid
flowchart TD
Start(["Start Device Setup"]) --> CheckSecure["Check Secure Storage Availability"]
CheckSecure --> Available{"Secure Storage Available?"}
Available --> |No| ErrorUnsupported["Throw unsupported_platform error"]
Available --> |Yes| ReadDeviceId["Read device_id from secure storage"]
ReadDeviceId --> HasId{"Device ID Exists?"}
HasId --> |Yes| UseExisting["Use existing device_id"]
HasId --> |No| GenerateId["Generate UUID device_id"]
GenerateId --> SaveId["Save device_id to secure storage"]
SaveId --> UseExisting
UseExisting --> EnrollCheck["Check enrollment marker"]
EnrollCheck --> Ready(["Ready for enrollment"])
```

**Diagram sources**
- [device.js:41-62](file://mobile/lib/device.js#L41-L62)

**Section sources**
- [device.js:1-16](file://mobile/lib/device.js#L1-L16)
- [device.js:41-62](file://mobile/lib/device.js#L41-L62)

### Secure Credential Storage Patterns
The mobile app uses secure storage with optional biometric protection:

- The device secret is returned only once by the server.
- The app attempts to store it with biometric access control when supported.
- The secret is marked as accessible only on the current device and not migrated through encrypted backups.
- Reading the secret triggers the OS biometric prompt where supported.
- If secure storage fails after the server has committed the secret, recovery requires administrative rebinding.

```mermaid
classDiagram
class DeviceStorage {
+getDeviceId() string
+isEnrolled() bool
+enrollDevice() Promise
+readDeviceSecret() string
+canProtectSecret() bool
}
class SecureStore {
+setItemAsync(key, value, options)
+getItemAsync(key, options)
+isAvailableAsync() boolean
+canUseBiometricAuthentication() boolean
}
class Crypto {
+randomUUID() string
+digest(algorithm, bytes) Uint8Array
}
DeviceStorage --> SecureStore : "uses"
DeviceStorage --> Crypto : "uses"
```

**Diagram sources**
- [device.js:23-115](file://mobile/lib/device.js#L23-L115)

**Section sources**
- [device.js:23-39](file://mobile/lib/device.js#L23-L39)
- [device.js:64-89](file://mobile/lib/device.js#L64-L89)
- [device.js:103-115](file://mobile/lib/device.js#L103-L115)

### Device Binding Workflow
Device binding links a user identity to a specific device. The backend enforces:

- One device per student.
- Idempotent re-registration of the same device.
- Rejection when another student already owns the device.
- Administrative rebinding when the student wants to move to a different device.

```mermaid
flowchart TD
Request["POST /student/register-device"] --> Validate["Validate device_id"]
Validate --> EnsureStudent["Ensure student row exists"]
EnsureStudent --> HasBinding{"Student Already Bound?"}
HasBinding --> |No| CheckTaken["Check if device_id is taken by another student"]
CheckTaken --> Taken{"Device Taken?"}
Taken --> |Yes| RejectTaken["Reject device_taken"]
Taken --> |No| BindDevice["Bind device_id to student"]
HasBinding --> |Yes| SameDevice{"Same Device?"}
SameDevice --> |Yes| AlreadyBound["Return already_bound"]
SameDevice --> |No| RejectBound["Reject device_already_bound"]
BindDevice --> Success["Return bound student"]
```

**Diagram sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)

**Section sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [student.py:27-36](file://backend/app/models/student.py#L27-L36)

### Enrollment Verification and Multi-Device Support Limitations
Enrollment is intentionally restrictive:

- The device secret is issued only once per student.
- A second enrollment attempt returns a conflict indicating the secret is already enrolled.
- A student cannot independently move their binding to another device.
- Multi-device support is limited: each student identity is tied to one device at a time.
- Lost or changed devices require an administrative rebind operation.

```mermaid
flowchart TD
EnrollRequest["POST /students/device/enroll"] --> ValidateDevice["Validate device_id"]
ValidateDevice --> EnsureStudentRow["Ensure student row"]
EnsureStudentRow --> NoSecret{"device_secret Present?"}
NoSecret --> |Yes| RejectAlreadyEnrolled["Reject secret_already_enrolled"]
NoSecret --> |No| GenerateSecret["Generate 32-byte random secret"]
GenerateSecret --> CommitSecret["Commit device_secret to database"]
CommitSecret --> ReturnOnce["Return device_secret once"]
```

**Diagram sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

**Section sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [test_device_auth.py:377-386](file://backend/test_device_auth.py#L377-L386)

### Credential Lifecycle: Registration Through Rotation and Revocation
The credential lifecycle includes these stages:

1. **Initial Registration**
   - User registers via the authentication flow.
   - The student profile and user account are created.

2. **Device Binding**
   - The client sends its device identifier.
   - The server binds the device to the student.

3. **Secret Enrollment**
   - The server issues a one-time device secret.
   - The client stores it securely behind biometric protection.

4. **Verification Token Issuance**
   - The client requests a challenge.
   - The client computes HMAC over the challenge and device identifier.
   - The server verifies and issues a short-lived verification token.

5. **Rotation and Revocation**
   - There is no automatic rotation endpoint in the analyzed code.
   - Revocation occurs implicitly when an administrator rebinds the device, which clears the stored secret.
   - After rebinding, the new device must enroll again to receive a fresh secret.

```mermaid
stateDiagram-v2
[*] --> Registered
Registered --> DeviceBound : "register-device"
DeviceBound --> SecretEnrolled : "device/enroll"
SecretEnrolled --> Verified : "challenge + HMAC"
Verified --> Scanned : "verification_token accepted"
DeviceBound --> Revoked : "admin rebind clears secret"
SecretEnrolled --> Revoked : "admin rebind clears secret"
Revoked --> DeviceBound : "new device binds"
DeviceBound --> SecretEnrolled : "new device enrolls"
```

**Diagram sources**
- [students.py:129-261](file://backend/app/api/students.py#L129-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [students.py:129-261](file://backend/app/api/students.py#L129-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)

### Implementation Examples: Generating Device Fingerprints, Validating Authenticity, and Managing Updates

#### Generating Device Fingerprints
The mobile app generates a device identifier and persists it securely. The frontend web interface provides a simple device registration card for demo purposes.

- Mobile device fingerprinting: [device.js:41-49](file://mobile/lib/device.js#L41-L49)
- Frontend device registration UI: [DeviceRegistrationCard.jsx:7-63](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L63)

#### Validating Device Authenticity
The backend validates authenticity by:

- Ensuring the device is enrolled.
- Checking that the submitted device identifier matches the bound device.
- Consuming the challenge exactly once.
- Comparing the HMAC response using constant-time comparison.

- Challenge issuance: [students.py:264-276](file://backend/app/api/students.py#L264-L276)
- Challenge consumption and HMAC verification: [students.py:279-366](file://backend/app/api/students.py#L279-L366)
- HMAC helper functions: [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)

#### Managing Credential Updates Across Platforms
- Mobile app reads the secret after biometric authentication and computes HMAC using expo-crypto.
- Frontend web does not implement the full HMAC flow in the analyzed component; it focuses on device registration UI.
- Backend configuration controls challenge TTL and verification token lifetime.

- Mobile HMAC implementation: [attendance.js:44-73](file://mobile/lib/attendance.js#L44-L73)
- Mobile verification flow: [attendance.js:121-136](file://mobile/lib/attendance.js#L121-L136)
- Backend configuration: [config.py:70-79](file://backend/app/config.py#L70-L79)

**Section sources**
- [device.js:41-49](file://mobile/lib/device.js#L41-L49)
- [DeviceRegistrationCard.jsx:7-63](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L7-L63)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)
- [attendance.js:44-73](file://mobile/lib/attendance.js#L44-L73)
- [attendance.js:121-136](file://mobile/lib/attendance.js#L121-L136)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

## Dependency Analysis
The device credential system has clear dependency boundaries:

- The student API depends on the device credential service for challenge management and HMAC validation.
- The device credential service depends on Redis when configured, otherwise falls back to process memory.
- The mobile app depends on secure storage and crypto libraries.
- The student model exposes device-related fields but does not contain business logic.
- WebAuthn integration references device binding but leaves full assertion verification as future work.

```mermaid
graph LR
StudentsAPI["students.py"] --> DeviceCredential["device_credential.py"]
StudentsAPI --> StudentModel["student.py"]
StudentsAPI --> Config["config.py"]
DeviceCredential --> RedisOrMemory["Redis or Process Memory"]
MobileApp["device.js + attendance.js"] --> StudentsAPI
WebAuthn["webauthn.py"] --> StudentModel
```

**Diagram sources**
- [students.py:22-33](file://backend/app/api/students.py#L22-L33)
- [device_credential.py:28-37](file://backend/app/services/device_credential.py#L28-L37)
- [student.py:16-19](file://backend/app/models/student.py#L16-L19)
- [webauthn.py:33-57](file://backend/app/services/webauthn.py#L33-L57)

**Section sources**
- [students.py:22-33](file://backend/app/api/students.py#L22-L33)
- [device_credential.py:28-37](file://backend/app/services/device_credential.py#L28-L37)
- [webauthn.py:33-57](file://backend/app/services/webauthn.py#L33-L57)

## Performance Considerations
- Challenge storage prefers Redis for cross-process safety; if Redis is unreachable, the module warns once and falls back to process-local memory.
- In-memory challenges are pruned based on expiration time to avoid unbounded growth.
- HMAC comparison uses constant-time comparison to reduce timing side-channel risk.
- The device secret is stored in plain form in the database as an explicit FYP simplification; this should not be treated as production-grade secret storage.
- Short TTLs for challenges and verification tokens limit the window for replay or misuse.

**Section sources**
- [device_credential.py:73-118](file://backend/app/services/device_credential.py#L73-L118)
- [device_credential.py:141-148](file://backend/app/services/device_credential.py#L141-L148)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

## Troubleshooting Guide

### Device Migration Issues
Symptoms:
- Device binding rejected because another device is already bound.
- Enrollment rejected because a device secret already exists.
- New device cannot authenticate because the old secret is gone.

Resolution:
- Confirm whether the device is already bound to another student.
- If the student changed phones, use the administrative rebind endpoint to clear the old binding and secret.
- After rebinding, enroll the new device to receive a fresh secret.

Relevant paths:
- Device binding rejection: [students.py:153-179](file://backend/app/api/students.py#L153-L179)
- Enrollment conflict: [students.py:233-240](file://backend/app/api/students.py#L233-L240)

**Section sources**
- [students.py:153-179](file://backend/app/api/students.py#L153-L179)
- [students.py:233-240](file://backend/app/api/students.py#L233-L240)

### Credential Corruption Recovery
Symptoms:
- Mobile app reports secret unreadable or not enrolled.
- Secure storage is unavailable on the platform.
- Enrollment succeeds on the server but local secret storage fails.

Resolution:
- If secure storage is unavailable, the platform may not support this flow.
- If local secret storage fails after server enrollment, the server still considers the device enrolled; recovery requires administrative rebinding.
- Verify enrollment state by checking whether the device secret exists on the server.

Relevant paths:
- Secure storage errors: [device.js:19-21](file://mobile/lib/device.js#L19-L21)
- Secret storage failure handling: [device.js:76-83](file://mobile/lib/device.js#L76-L83)
- Secret read errors: [device.js:103-115](file://mobile/lib/device.js#L103-L115)

**Section sources**
- [device.js:19-21](file://mobile/lib/device.js#L19-L21)
- [device.js:76-83](file://mobile/lib/device.js#L76-L83)
- [device.js:103-115](file://mobile/lib/device.js#L103-L115)

### Cross-Platform Compatibility Challenges
Symptoms:
- Unsupported platform errors.
- Biometric prompts failing due to missing hardware or OS configuration.
- HMAC computation differences between platforms.

Resolution:
- Check secure storage availability before attempting enrollment.
- Handle biometric cancellation versus unavailability differently.
- Use the mobile HMAC implementation that explicitly handles UTF-8 encoding and SHA-256 digesting.

Relevant paths:
- Unsupported platform check: [device.js:41-44](file://mobile/lib/device.js#L41-L44)
- Biometric description and error mapping: [attendance.js:75-119](file://mobile/lib/attendance.js#L75-L119)
- HMAC implementation: [attendance.js:44-73](file://mobile/lib/attendance.js#L44-L73)

**Section sources**
- [device.js:41-44](file://mobile/lib/device.js#L41-L44)
- [attendance.js:75-119](file://mobile/lib/attendance.js#L75-L119)
- [attendance.js:44-73](file://mobile/lib/attendance.js#L44-L73)

### Security Considerations

#### Preventing Device Spoofing
- The device identifier is bound to the student account.
- The HMAC response includes both the challenge and the device identifier.
- The server rejects responses from a device that does not match the bound device.
- WebAuthn integration also checks device binding, though full assertion verification is marked as future work.

Relevant paths:
- Device mismatch check: [students.py:334-340](file://backend/app/api/students.py#L334-L340)
- WebAuthn device binding check: [webauthn.py:33-57](file://backend/app/services/webauthn.py#L33-L57)

**Section sources**
- [students.py:334-340](file://backend/app/api/students.py#L334-L340)
- [webauthn.py:33-57](file://backend/app/services/webauthn.py#L33-L57)

#### Handling Device Theft Scenarios
- A stolen device can attempt to use the stored secret until the secret is revoked.
- Revocation is achieved by administrative rebinding, which clears the stored device secret.
- After revocation, the attacker cannot obtain a new secret without administrative action.

Relevant paths:
- Enrollment conflict preventing unauthorized secret issuance: [students.py:233-240](file://backend/app/api/students.py#L233-L240)

**Section sources**
- [students.py:233-240](file://backend/app/api/students.py#L233-L240)

#### Implementing Proper Credential Isolation
- Challenges are keyed by student identifier, preventing cross-user challenge reuse.
- Device secrets are per-student and per-device.
- The HMAC input binds the challenge and device identifier together.
- Redis fallback ensures isolation even when Redis is unavailable, though only within a single process.

Relevant paths:
- Challenge keying: [device_credential.py:65-70](file://backend/app/services/device_credential.py#L65-L70)
- HMAC input construction: [device_credential.py:135-138](file://backend/app/services/device_credential.py#L135-L138)

**Section sources**
- [device_credential.py:65-70](file://backend/app/services/device_credential.py#L65-L70)
- [device_credential.py:135-138](file://backend/app/services/device_credential.py#L135-L138)

## Conclusion
The device credential system implements a practical compromise between security and simplicity:

- It avoids server-side biometric processing by relying on the mobile OS to gate access to the device secret.
- It enforces one-device-per-student binding with administrative rebinding for device changes.
- It uses single-use challenges and short-lived verification tokens to limit replay risk.
- It degrades gracefully when Redis is unavailable, trading multi-process safety for local process behavior.
- It acknowledges known limitations, including plain-text storage of the device secret on the server and incomplete WebAuthn verification.

For production hardening, consider encrypting the device secret at rest, adding explicit rotation endpoints, supporting controlled multi-device policies, and completing WebAuthn assertion verification.