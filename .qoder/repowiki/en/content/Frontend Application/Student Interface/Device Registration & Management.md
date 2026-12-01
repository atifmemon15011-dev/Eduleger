# Device Registration & Management

<cite>
**Referenced Files in This Document**   
- [DeviceRegistrationCard.jsx](file://frontend/src/components/student/DeviceRegistrationCard.jsx)
- [students.py](file://backend/app/api/students.py)
- [admin.py](file://backend/app/api/admin.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [student.py](file://backend/app/models/student.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [device.js](file://mobile/lib/device.js)
- [auth.js](file://frontend/src/lib/auth.js)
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
This document explains the device registration and management system used to bind a student’s identity to a specific device, generate and protect device credentials, perform challenge-response verification, issue short-lived attendance tokens, and handle lost or replaced devices. It covers both the web interface and the mobile app flows, with emphasis on security, conflict resolution, token lifecycle, and integration with the authentication system.

The system supports one primary registered device per student account. A second device can be bound only through an administrative rebinding operation, which also revokes the previous device’s secret.

## Project Structure
The device registration and management logic spans three layers:

- Frontend UI layer: a React card that collects a student identifier for demo binding and surfaces errors.
- Mobile client layer: generates a stable device identifier, performs enrollment, stores secrets behind OS biometric protection, and participates in challenge-response verification.
- Backend service layer: binds devices, issues one-time secrets, manages single-use challenges, verifies HMAC responses, and mints short-lived verification tokens. Administrative endpoints allow recovery when a device is lost or changed.

```mermaid
graph TB
subgraph "Frontend"
WebUI["DeviceRegistrationCard.jsx"]
AuthJS["auth.js"]
end
subgraph "Mobile App"
MobileDevice["device.js"]
end
subgraph "Backend API"
StudentsAPI["students.py"]
AdminAPI["admin.py"]
end
subgraph "Backend Services"
DeviceCred["device_credential.py"]
VerifToken["verification_token.py"]
end
subgraph "Data Model"
StudentModel["student.py"]
end
WebUI --> StudentsAPI
MobileDevice --> StudentsAPI
AuthJS --> StudentsAPI
StudentsAPI --> DeviceCred
StudentsAPI --> VerifToken
AdminAPI --> StudentModel
StudentsAPI --> StudentModel
```

**Diagram sources**
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

**Section sources**
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

## Core Components
- DeviceRegistrationCard (web): Collects a numeric student ID for a simple demo binding flow and displays error feedback.
- Mobile device module: Generates and persists a device identifier, enrolls the device, stores the server-issued secret behind biometric protection, and reads it when needed.
- Student device endpoints: Bind a device to a student, enroll a one-time device secret, issue single-use identity challenges, and verify device-bound HMAC responses.
- Device credential service: Generates secrets, computes expected HMAC responses, compares them securely, and manages single-use challenges with TTL and replay protection.
- Verification token service: Mints and validates short-lived JWTs used by attendance scanning after successful identity verification.
- Admin rebind endpoint: Allows administrators to replace a student’s device binding and clear the old device’s secret.
- Student model: Stores the bound device identifier, the one-time device secret, and optional biometric embeddings.

**Section sources**
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

## Architecture Overview
The device registration and management architecture follows a layered design:

- Client-side trust anchors: The mobile app uses OS-backed secure storage to hold a device identifier and a secret released only after a successful biometric prompt.
- Server-side binding: The backend records a unique device identifier per student and issues a one-time secret for that device.
- Challenge-response verification: The server issues a short-lived, single-use challenge; the client returns an HMAC computed over the challenge and device identifier using the stored secret.
- Token issuance: After successful verification, the server mints a short-lived verification token for attendance operations.
- Administrative recovery: Lost or replaced devices are handled via an admin-only rebinding operation that clears the old secret.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant API as "students.py"
participant Cred as "device_credential.py"
participant Token as "verification_token.py"
participant DB as "student.py"
Client->>API : POST /student/register-device
API->>DB : Bind device_id to student
API-->>Client : Binding result
Client->>API : POST /students/device/enroll
API->>DB : Check existing binding and secret
API->>Cred : generate_secret()
API->>DB : Store device_secret once
API-->>Client : Return device_secret once
Client->>API : GET /students/identity/challenge
API->>Cred : issue_challenge(student_id)
Cred-->>API : challenge + ttl
API-->>Client : challenge + expires_in
Client->>API : POST /students/verify-identity-device
API->>DB : Load device_secret and device_id
API->>Cred : consume_challenge()
API->>Cred : response_matches()
API->>Token : mint(student_id, method, device_id)
Token-->>API : verification_token + expiry
API-->>Client : verification_token + method + expires_at
```

**Diagram sources**
- [students.py:129-367](file://backend/app/api/students.py#L129-L367)
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)

## Detailed Component Analysis

### DeviceRegistrationCard (Web Demo Binding)
The web component provides a minimal registration card for demo purposes. It accepts a numeric student ID, validates it, and calls a parent-provided registration callback. On failure, it shows an error banner and may offer a demo fallback button.

Key behaviors:
- Input validation ensures a positive integer student ID.
- Error display includes a descriptive message and optional demo continuation action.
- The card is intentionally lightweight; real device binding occurs through authenticated mobile flows and backend endpoints.

```mermaid
flowchart TD
Start(["Render DeviceRegistrationCard"]) --> Validate["Validate studentId input"]
Validate --> Valid{"Valid positive integer?"}
Valid --> |No| Disabled["Disable Register Device button"]
Valid --> |Yes| Enabled["Enable Register Device button"]
Enabled --> Click["User clicks Register Device"]
Click --> Callback["Call onRegister(studentId)"]
Callback --> Result{"Server response"}
Result --> |Success| Done(["Binding complete"])
Result --> |Error| ShowError["Show StatusBanner with error details"]
ShowError --> Fallback{"Demo fallback available?"}
Fallback --> |Yes| DemoContinue["Show Continue with registered device button"]
Fallback --> |No| End(["End"])
DemoContinue --> End
Disabled --> End
```

**Diagram sources**
- [DeviceRegistrationCard.jsx:12-63](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L12-L63)

**Section sources**
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)

### Mobile Device Enrollment and Secret Protection
The mobile device module handles:
- Generating a persistent device identifier.
- Checking whether the device is enrolled.
- Performing enrollment by calling the backend twice: first to bind the device, then to enroll the secret.
- Storing the secret behind OS biometric protection where supported.
- Reading the secret only after a successful biometric prompt.

Important properties:
- The device identifier is not secret but is bound to the account on the server.
- The secret is returned only once by the server and must be stored securely on the device.
- If secret storage fails after enrollment, the server has already committed the secret and will not return it again; recovery requires an administrator rebind.

```mermaid
flowchart TD
Start(["enrollDevice()"]) --> GetID["getDeviceId()"]
GetID --> Bind["POST /student/register-device"]
Bind --> Enroll["POST /students/device/enroll"]
Enroll --> HasSecret{"device_secret present?"}
HasSecret --> |No| LocalError["Throw local enrollment error"]
HasSecret --> |Yes| ProtectSecret["Store secret with biometric options"]
ProtectSecret --> MarkEnrolled["Write enrollment marker"]
MarkEnrolled --> Return(["Return deviceId and protection status"])
```

**Diagram sources**
- [device.js:41-101](file://mobile/lib/device.js#L41-L101)

**Section sources**
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)

### Backend Device Binding and Enrollment
The student device endpoints enforce strict binding rules:
- Only the first binding is allowed per student.
- A device cannot be bound to multiple students.
- Rebinding a different device requires an administrator.
- Enrollment returns the device secret only once.

Endpoints:
- POST /api/v1/student/register-device: Binds a device to the authenticated student.
- POST /api/v1/students/device/enroll: Issues the device secret once and enforces binding consistency.

Conflict handling:
- `device_taken`: Another student owns the device.
- `device_already_bound`: The current student already has a different device bound.
- `secret_already_enrolled`: The student already has a device secret; admin rebind is required.

```mermaid
flowchart TD
Start(["POST /student/register-device"]) --> Parse["Parse device_id"]
Parse --> EnsureStudent["ensure_student_row()"]
EnsureStudent --> Bound{"student.device_id is null?"}
Bound --> |Yes| CheckTaken["Check if device_id belongs to another student"]
CheckTaken --> Taken{"device taken?"}
Taken --> |Yes| Conflict["Return device_taken"]
Taken --> |No| Bind["Set student.device_id and commit"]
Bound --> |No| Same{"device_id equals stored device_id?"}
Same --> |Yes| AlreadyBound["Return already_bound true"]
Same --> |No| Conflict2["Return device_already_bound"]
Bind --> Success["Return binding result"]
```

**Diagram sources**
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)

**Section sources**
- [students.py:129-261](file://backend/app/api/students.py#L129-L261)

### Device Credential Service: Secrets, Challenges, and HMAC
The device credential service implements the cryptographic core:
- Secret generation: 32 random bytes encoded as base64url.
- Expected HMAC computation: HMAC-SHA256(secret, challenge + ":" + device_id), returned as lowercase hex.
- Constant-time comparison: Uses a secure comparison function to prevent timing attacks.
- Single-use challenges: Challenges are issued with a TTL and consumed exactly once.
- Storage resilience: Prefers Redis for shared state across processes; falls back to in-memory storage with pruning.

Challenge states:
- OK: Challenge consumed successfully.
- EXPIRED: Unknown or past TTL.
- USED: Already spent; replay attempts are detected.

```mermaid
classDiagram
class DeviceCredential {
+generate_secret() string
+expected_response(secret, challenge, device_id) string
+response_matches(secret, challenge, device_id, submitted) bool
+issue_challenge(student_id) tuple
+consume_challenge(student_id, challenge) string
}
class ChallengeStore {
+open_challenges map
+used_challenges map
+ttl_seconds() int
+_redis_client() object
+_prune(now) void
}
DeviceCredential --> ChallengeStore : "uses"
```

**Diagram sources**
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)

**Section sources**
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)

### Identity Verification Flow
The identity verification flow combines device binding, challenge issuance, HMAC verification, and token issuance:

1. Client requests a challenge.
2. Client computes HMAC using the stored secret and sends it back with the challenge and device identifier.
3. Server consumes the challenge, checks device binding, verifies HMAC, and mints a verification token.

```mermaid
sequenceDiagram
participant Client as "Mobile device.js"
participant API as "students.py"
participant Cred as "device_credential.py"
participant Token as "verification_token.py"
Client->>API : GET /students/identity/challenge
API->>Cred : issue_challenge(student_id)
Cred-->>API : challenge + ttl
API-->>Client : challenge + expires_in
Client->>API : POST /students/verify-identity-device
API->>Cred : consume_challenge(student_id, challenge)
Cred-->>API : CHALLENGE_OK | CHALLENGE_USED | CHALLENGE_EXPIRED
API->>Cred : response_matches(device_secret, challenge, device_id, response)
Cred-->>API : bool
API->>Token : mint(student_id, "device-biometric", device_id)
Token-->>API : verification_token + expires_at
API-->>Client : verification_token + method + expires_at
```

**Diagram sources**
- [students.py:264-367](file://backend/app/api/students.py#L264-L367)
- [device_credential.py:151-204](file://backend/app/services/device_credential.py#L151-L204)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

**Section sources**
- [students.py:264-367](file://backend/app/api/students.py#L264-L367)

### Verification Token Lifecycle
Verification tokens are short-lived JWTs used for attendance scanning after successful identity verification. They include:
- Subject: student ID.
- Method: verification method such as face or device-biometric.
- Purpose: attendance verification.
- Device ID: bound device identifier.
- Issued at and expiration timestamps.

Lifecycle:
- Minted by the identity verification endpoint.
- Consumed by attendance scanning within the configured TTL.
- Invalidated if expired or if purpose does not match.

```mermaid
flowchart TD
Start(["mint(student_id, method, device_id)"]) --> Now["Compute now and expires_at"]
Now --> Claims["Build claims: sub, method, purpose, device_id, iat, exp"]
Claims --> Encode["Encode JWT with HS256"]
Encode --> Return(["Return token and expires_at"])
```

**Diagram sources**
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)

### Administrative Device Rebinding and Revocation
Administrative rebinding is the controlled path for replacing a lost or compromised device:
- Requires administrator or HOD role.
- Validates student existence and device availability.
- Clears the previous device’s secret to revoke its access.
- Returns metadata indicating whether the secret was cleared.

Recovery procedure:
- Administrator calls the rebind endpoint with the student ID and new device ID.
- Old device becomes invalid because its secret is cleared.
- New device must enroll again to receive a fresh secret.

```mermaid
flowchart TD
Start(["POST /admin/rebind-device"]) --> Validate["Validate student_id and device_id"]
Validate --> FindStudent["Load student by id"]
FindStudent --> Exists{"Student exists?"}
Exists --> |No| NotFound["Return student_not_found"]
Exists --> |Yes| CheckTaken["Check if device_id is bound to another student"]
CheckTaken --> Taken{"device taken?"}
Taken --> |Yes| Conflict["Return device_taken"]
Taken --> |No| ClearSecret["Record previous_device_id and clear device_secret"]
ClearSecret --> Update["Update device_id and commit"]
Update --> Response["Return student, previous_device_id, device_secret_cleared"]
```

**Diagram sources**
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)

**Section sources**
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)

### Data Model and Security Fields
The student model captures:
- Bound device identifier: unique across students until enrollment.
- Device secret: one-time secret issued during enrollment.
- Optional biometric embeddings: face embedding and reserved periocular embedding.

Security notes:
- The device secret is stored in plain form in this implementation; this is documented as a simplification.
- The model’s serialization excludes raw embedding vectors.

```mermaid
erDiagram
STUDENT {
int id PK
string name
string device_id UK
string device_secret
json face_embedding
json periocular_embedding
}
```

**Diagram sources**
- [student.py:19-54](file://backend/app/models/student.py#L19-L54)

**Section sources**
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

## Dependency Analysis
The device registration and management system has clear dependency boundaries:

- Frontend components depend on API routes and error messages.
- Mobile device logic depends on secure storage and API endpoints.
- Backend student endpoints depend on the device credential service and verification token service.
- Admin endpoints depend on the student model for rebinding and revocation.

```mermaid
graph LR
WebUI["DeviceRegistrationCard.jsx"] --> StudentsAPI["students.py"]
MobileDevice["device.js"] --> StudentsAPI
AuthJS["auth.js"] --> StudentsAPI
StudentsAPI --> DeviceCred["device_credential.py"]
StudentsAPI --> VerifToken["verification_token.py"]
AdminAPI["admin.py"] --> StudentModel["student.py"]
StudentsAPI --> StudentModel
```

**Diagram sources**
- [DeviceRegistrationCard.jsx:1-64](file://frontend/src/components/student/DeviceRegistrationCard.jsx#L1-L64)
- [device.js:1-116](file://mobile/lib/device.js#L1-L116)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

**Section sources**
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

## Performance Considerations
- Challenge storage prefers Redis for multi-process safety; if Redis is unreachable, the system falls back to in-memory storage with periodic pruning.
- HMAC comparison uses constant-time comparison to mitigate timing side channels.
- Verification tokens are short-lived, reducing exposure windows for replay attacks.
- Enrollment is intentionally one-time for secrets to minimize repeated sensitive data transmission.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

Common issues and resolutions:

- Missing device binding:
  - Symptom: Identity verification reports no device secret.
  - Resolution: Complete device enrollment via POST /students/device/enroll after binding.

- Device mismatch:
  - Symptom: Verification rejects the request because the device identifier does not match the bound device.
  - Resolution: Use the correct enrolled device or rebinding via admin endpoint.

- Challenge expired or used:
  - Symptom: Verification returns challenge_expired or challenge_used.
  - Resolution: Request a new challenge and avoid replaying old responses.

- Wrong HMAC response:
  - Symptom: Verification returns bad_response.
  - Resolution: Recompute HMAC using the correct secret, challenge, and device identifier.

- Secret already enrolled:
  - Symptom: Enrollment returns secret_already_enrolled.
  - Resolution: An administrator must rebind the device to clear the existing secret before issuing a new one.

- Device taken by another student:
  - Symptom: Binding returns device_taken.
  - Resolution: Unbind from the other student or use an unbound device.

- Lost or replaced device:
  - Resolution: Administrator calls POST /admin/rebind-device with the student ID and new device ID; the old device’s secret is cleared automatically.

**Section sources**
- [students.py:279-367](file://backend/app/api/students.py#L279-L367)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)

## Conclusion
The device registration and management system provides a strong foundation for device-bound identity verification. It enforces one primary device per student, protects secrets with OS-backed storage, uses single-use challenges and HMAC verification, and issues short-lived verification tokens for attendance operations. Administrative rebinding ensures safe recovery for lost or compromised devices while revoking previous credentials. For production hardening, consider encrypting device secrets at rest, strengthening admin authentication, and expanding multi-device support with explicit permission controls.

[No sources needed since this section summarizes without analyzing specific files]