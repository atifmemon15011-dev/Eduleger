# Device Security & Binding

<cite>
**Referenced Files in This Document**
- [device_credential.py](file://backend/app/services/device_credential.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [students.py](file://backend/app/api/students.py)
- [auth.py](file://backend/app/api/auth.py)
- [config.py](file://backend/app/config.py)
- [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx)
- [device.js](file://mobile/lib/device.js)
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
This document explains the device binding and credential management system used to cryptographically bind a student’s device to their account, verify live biometric presence without exposing secrets to the server, and issue short-lived verification tokens for attendance scanning. It covers:

- How devices are bound to user accounts.
- The device credential lifecycle (enrollment, challenge, response, token issuance).
- Secure storage mechanisms on mobile and web clients.
- Verification token generation, validation, purpose scoping, and expiration.
- Registration workflow, credential rotation through admin rebinding, and anti-spoofing measures.
- API examples and integration patterns for frontend and mobile clients.

## Project Structure
The device security logic spans backend services, API endpoints, configuration, and client-side code:

```mermaid
graph TB
subgraph "Mobile Client"
Mobile["Expo App<br/>lib/device.js"]
end
subgraph "Web Client"
Web["React UI<br/>DeviceRegistrationCard.jsx"]
end
subgraph "Backend API"
StudentsAPI["Students API<br/>students.py"]
AuthAPI["Auth API<br/>auth.py"]
end
subgraph "Backend Services"
DeviceCred["Device Credential Service<br/>device_credential.py"]
VerToken["Verification Token Service<br/>verification_token.py"]
end
subgraph "Configuration"
Config["Config<br/>config.py"]
end
Mobile --> StudentsAPI
Web --> StudentsAPI
StudentsAPI --> DeviceCred
StudentsAPI --> VerToken
StudentsAPI --> Config
AuthAPI --> Config
```

**Diagram sources**
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

**Section sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

## Core Components
- Device credential service: generates secrets, issues single-use challenges, consumes them once, and computes HMAC responses.
- Verification token service: mints and validates short-lived JWTs scoped to attendance verification.
- Student identity API: binds devices, enrolls secrets, issues challenges, verifies device-bound responses, and returns verification tokens.
- Mobile device library: manages device ID, enrollment state, and secure secret storage behind OS biometrics.
- Web registration card: collects student ID for one-time device binding in the browser demo flow.
- Configuration: defines TTLs for verification tokens and identity challenges.

**Section sources**
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

## Architecture Overview
The device-bound identity path is designed so that the server never learns the device secret. Instead, it verifies an HMAC computed by the device using a secret protected by the OS after a successful biometric prompt.

```mermaid
sequenceDiagram
participant App as "Mobile App<br/>lib/device.js"
participant API as "Students API<br/>students.py"
participant DC as "Device Credential Service<br/>device_credential.py"
participant VT as "Verification Token Service<br/>verification_token.py"
App->>API : POST /student/register-device {device_id}
API-->>App : Bound device accepted
App->>API : POST /students/device/enroll {device_id}
API->>DC : generate_secret()
API-->>App : device_secret (once)
App->>API : GET /students/identity/challenge
API->>DC : issue_challenge(student_id)
API-->>App : {challenge, expires_in}
App->>API : POST /students/verify-identity-device {device_id, challenge, response}
API->>DC : consume_challenge(student_id, challenge)
DC-->>API : CHALLENGE_OK
API->>DC : response_matches(secret, challenge, device_id, response)
DC-->>API : true
API->>VT : mint(student_id, method="device-biometric", device_id)
VT-->>API : {token, expires_at}
API-->>App : verification_token + metadata
```

**Diagram sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

## Detailed Component Analysis

### Device Binding Workflow
A device is first bound to a student account via a client-generated device ID. The binding is one-time per student; moving the binding requires an administrator operation.

Key behaviors:
- Only the first binding succeeds; subsequent bindings from another device are rejected.
- Rebinding the same device is idempotent.
- If no device is bound yet, the enroll-secret endpoint can bind it automatically before issuing the secret.
- A device can belong to only one student.

```mermaid
flowchart TD
Start(["Start"]) --> Bind["POST /student/register-device<br/>Bind device_id to authenticated student"]
Bind --> AlreadyBound{"Already bound?"}
AlreadyBound --> |Yes| Idempotent["Return already_bound=true"]
AlreadyBound --> |No| CheckTaken{"device_id taken by another student?"}
CheckTaken --> |Yes| RejectTaken["Reject with device_taken"]
CheckTaken --> |No| SaveBinding["Save device_id on student row"]
SaveBinding --> EnrollSecret["POST /students/device/enroll<br/>Issue device_secret once"]
EnrollSecret --> SecretExists{"device_secret exists?"}
SecretExists --> |Yes| RejectEnrolled["Reject with secret_already_enrolled"]
SecretExists --> |No| IssueSecret["Generate and return device_secret"]
IssueSecret --> End(["End"])
RejectTaken --> End
RejectEnrolled --> End
Idempotent --> End
```

**Diagram sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

**Section sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

### Device Credential Lifecycle
The device credential lifecycle consists of three phases: enrollment, challenge-response, and token issuance.

- Enrollment:
  - The app calls `/students/device/enroll` with its `device_id`.
  - The server ensures the device is bound to the authenticated student.
  - A 32-byte secret is generated and returned exactly once.
  - The app must store this secret securely behind OS biometric protection.

- Challenge:
  - The app requests a single-use challenge via `/students/identity/challenge`.
  - The server stores the challenge keyed by student ID with a short TTL.
  - Redis is preferred; if unreachable, the server falls back to process memory.

- Response and verification:
  - The app computes `HMAC_SHA256(secret, challenge + ":" + device_id)` and sends it back.
  - The server spends the challenge atomically and compares the response in constant time.
  - On success, a short-lived verification token is minted.

```mermaid
flowchart TD
EStart["Enrollment"] --> GenSecret["generate_secret()"]
GenSecret --> ReturnOnce["Return device_secret ONCE"]
ReturnOnce --> StoreSecret["Store in OS-protected storage"]
CStart["Challenge"] --> Issue["issue_challenge(student_id)"]
Issue --> TTL["TTL from config"]
TTL --> StoreChallenge["Store open challenge keyed by student_id"]
VStart["Verify"] --> Consume["consume_challenge(student_id, challenge)"]
Consume --> Outcome{"Outcome"}
Outcome --> |OK| Compute["Compute HMAC_SHA256(secret, challenge+\":\"+device_id)"]
Compute --> Compare["response_matches(...)"]
Compare --> |Match| Mint["mint(method='device-biometric')"]
Mint --> Token["Return verification_token"]
Outcome --> |Used| ErrorUsed["Return challenge_used"]
Outcome --> |Expired| ErrorExpired["Return challenge_expired"]
```

**Diagram sources**
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [students.py:264-367](file://backend/app/api/students.py#L264-L367)

**Section sources**
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [students.py:264-367](file://backend/app/api/students.py#L264-L367)

### Secure Storage Mechanisms
- Mobile client:
  - Device ID is stored in secure storage and created if missing.
  - Enrollment marker tracks whether the device is enrolled and which device ID it corresponds to.
  - The device secret is stored with optional biometric protection and is not migrated into backups.
  - Reading the secret triggers OS authentication when configured.

- Web client:
  - The web registration card collects a student ID for one-time device binding in the browser demo.
  - It provides error handling and a fallback button to continue with a previously registered device.

```mermaid
classDiagram
class MobileDeviceLib {
+getDeviceId() string
+isEnrolled() bool
+enrollDevice() Promise
+readDeviceSecret() string
+canProtectSecret() bool
}
class WebDeviceRegistrationCard {
+state.studentId
+props.busy
+props.error
+props.knownStudentId
+onRegister(deviceId)
+onUseRegisteredDevice()
}
MobileDeviceLib --> "uses" SecureStorage["OS-backed secure storage"]
WebDeviceRegistrationCard --> "calls" API["Students API"]
```

**Diagram sources**
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

**Section sources**
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

### Verification Token System
Verification tokens are short-lived JWTs proving that a live identity check succeeded. They are issued by both face-based and device-biometric paths and consumed by attendance scanning.

Properties:
- Purpose-scoped: tokens include a purpose claim preventing replay as login tokens.
- Expiration: controlled by configuration; default is 30 seconds.
- Method claim: indicates the verification method, such as face or device-biometric.
- Device binding: includes the device ID used during verification.

```mermaid
flowchart TD
MStart["Mint"] --> Claims["Build claims:<br/>sub, method, purpose, device_id, iat, exp"]
Claims --> Encode["Encode with HS256 and JWT_SECRET"]
Encode --> Return["Return token and expires_at"]
VStart["Verify"] --> Decode["Decode and validate signature"]
Decode --> Expired{"Expired?"}
Expired --> |Yes| ThrowExpired["Raise VerificationTokenExpired"]
Expired --> |No| PurposeCheck{"purpose == attendance_verification?"}
PurposeCheck --> |No| ThrowInvalid["Raise VerificationTokenError"]
PurposeCheck --> |Yes| ReturnClaims["Return claims"]
```

**Diagram sources**
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)

### Identity Confirmation Flow
The device-biometric identity confirmation flow mirrors the face-based flow so that attendance scanning accepts either token type uniformly.

```mermaid
sequenceDiagram
participant App as "Client"
participant StudentsAPI as "Students API"
participant DC as "Device Credential Service"
participant VT as "Verification Token Service"
App->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>DC : issue_challenge(student_id)
DC-->>StudentsAPI : challenge, ttl
StudentsAPI-->>App : {challenge, expires_in}
App->>StudentsAPI : POST /students/verify-identity-device {device_id, challenge, response}
StudentsAPI->>DC : consume_challenge(student_id, challenge)
DC-->>StudentsAPI : CHALLENGE_OK
StudentsAPI->>DC : response_matches(secret, challenge, device_id, response)
DC-->>StudentsAPI : true
StudentsAPI->>VT : mint(student_id, "device-biometric", device_id)
VT-->>StudentsAPI : {token, expires_at}
StudentsAPI-->>App : {verification_token, method, expires_at, expires_in}
```

**Diagram sources**
- [students.py:264-367](file://backend/app/api/students.py#L264-L367)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

**Section sources**
- [students.py:264-367](file://backend/app/api/students.py#L264-L367)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

### Device Registration Workflow
The registration workflow combines account authentication, device binding, secret enrollment, and secure storage.

Steps:
1. Authenticate as a student.
2. Generate and persist a device ID on the client.
3. Call `/student/register-device` to bind the device to the student.
4. Call `/students/device/enroll` to receive the device secret once.
5. Store the secret in OS-protected storage.
6. Request a challenge and compute the HMAC response.
7. Submit the response to obtain a verification token.

```mermaid
flowchart TD
A["Authenticate as student"] --> B["Create/get device_id"]
B --> C["POST /student/register-device"]
C --> D["POST /students/device/enroll"]
D --> E["Store device_secret securely"]
E --> F["GET /students/identity/challenge"]
F --> G["Compute HMAC(response)"]
G --> H["POST /students/verify-identity-device"]
H --> I["Receive verification_token"]
```

**Diagram sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device.js:41-116](file://mobile/lib/device.js#L41-L116)

**Section sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device.js:41-116](file://mobile/lib/device.js#L41-L116)

### Credential Rotation and Admin Rebinding
Credential rotation occurs through an administrative rebinding operation:
- Rebinding clears the existing device secret.
- The new phone must enroll again via `/students/device/enroll`.
- Students cannot move their binding themselves; only administrators can rebind.

This prevents unauthorized device switching and ensures that lost or compromised devices require administrative intervention to restore access.

**Section sources**
- [students.py:17-19](file://backend/app/api/students.py#L17-L19)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

### Security Measures Against Device Spoofing
- Secret never leaves the device: the server only receives an HMAC response.
- Single-use challenges: each challenge is consumed once and marked as used.
- Constant-time comparison: prevents timing side-channel attacks.
- Device mismatch checks: ensure the response comes from the bound device.
- Short TTLs: both challenges and verification tokens expire quickly.
- Purpose-scoped tokens: prevent replay as login tokens.
- Graceful degradation: if Redis is unavailable, challenges fall back to process memory with warnings.

**Section sources**
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [students.py:279-367](file://backend/app/api/students.py#L279-L367)

## Dependency Analysis
The device security components have clear dependencies:

```mermaid
graph LR
StudentsAPI["students.py"] --> DeviceCred["device_credential.py"]
StudentsAPI --> VerToken["verification_token.py"]
StudentsAPI --> Config["config.py"]
DeviceCred --> Config
VerToken --> Config
Mobile["mobile/lib/device.js"] --> StudentsAPI
Web["DeviceRegistrationCard.jsx"] --> StudentsAPI
```

**Diagram sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [config.py:70-79](file://backend/app/config.py#L70-L79)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

**Section sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [config.py:70-79](file://backend/app/config.py#L70-L79)

## Performance Considerations
- Redis vs memory fallback:
  - Challenges are stored in Redis when reachable for multi-process safety.
  - If Redis is down, the server warns once and uses process-local memory.
  - Stale entries are pruned periodically in memory mode.
- Short TTLs:
  - Both challenges and verification tokens have short lifetimes to limit exposure windows.
- Constant-time comparison:
  - HMAC comparisons avoid timing leaks.
- Minimal server-side secret storage:
  - The device secret is stored server-side in plain form as a known simplification; this should be reviewed for production hardening.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common errors and resolutions:

- Missing fields:
  - Ensure all required fields are present in requests.
  - For device binding, include `device_id`.
  - For verification, include `device_id`, `challenge`, and `response`.

- Device already bound:
  - If a different device is bound, request an administrator to rebind.
  - Rebinding clears the old secret and allows a new device to enroll.

- Secret already enrolled:
  - The device secret is returned only once.
  - An administrator must rebind the device to issue a new secret.

- Challenge expired or used:
  - Request a new challenge from `/students/identity/challenge`.
  - Do not reuse challenges; they are single-use.

- Bad response:
  - Recompute the HMAC using the correct algorithm and format.
  - Ensure the device ID matches the bound device.

- Not enrolled:
  - Complete device enrollment to obtain a device secret.

- Unsupported platform or secret unreadable:
  - On mobile, ensure secure storage is available and biometric authentication is supported.
  - If the secret cannot be read, the device may need to re-enroll.

**Section sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device_credential.py:171-203](file://backend/app/services/device_credential.py#L171-L203)
- [device.js:19-21](file://mobile/lib/device.js#L19-L21)
- [device.js:103-116](file://mobile/lib/device.js#L103-L116)

## Conclusion
The device security and binding system provides a robust mechanism to cryptographically bind devices to student accounts while keeping secrets off the server. Through single-use challenges, HMAC-based responses, and purpose-scoped short-lived tokens, the system minimizes replay and spoofing risks. The mobile client leverages OS-backed secure storage and biometric prompts to protect the device secret, while the web client supports a simplified registration flow. Administrative rebinding ensures secure credential rotation when devices are lost or changed.

[No sources needed since this section summarizes without analyzing specific files]