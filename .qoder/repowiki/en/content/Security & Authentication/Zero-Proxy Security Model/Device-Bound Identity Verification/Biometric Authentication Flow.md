# Biometric Authentication Flow

<cite>
**Referenced Files in This Document**
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [students.py](file://backend/app/api/students.py)
- [auth.py](file://backend/app/api/auth.py)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
- [device.js](file://mobile/lib/device.js)
- [auth.js](file://mobile/lib/auth.js)
- [test_identity_scan.py](file://backend/test_identity_scan.py)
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
This document explains the biometric authentication flow that combines face recognition with device-bound credentials. The system has two complementary layers:

- **Local biometric layer (mobile app):** The mobile app triggers the operating system’s biometric prompt and, only after success, accesses a secret stored behind the OS keychain or keystore. It does not send raw biometric data to the server.
- **Backend verification layer:** The backend validates either a live face image against an enrolled embedding or a cryptographic challenge-response derived from the device secret. On success, it issues a short-lived verification token used for attendance scanning.

The design keeps sensitive biometric templates on the server but avoids transmitting them during verification. Face images are processed locally where possible, and the mobile device proves ownership through a one-time HMAC bound to both the challenge and the device identifier.

## Project Structure
The biometric flow spans three main areas:

| Area | Responsibility | Key files |
|---|---|---|
| Backend services | Face embedding generation, cosine similarity comparison, device secret management, challenge issuance, and HMAC verification | `backend/app/services/face_embedding.py`, `backend/app/services/device_credential.py` |
| Backend APIs | Student enrollment, device binding, identity challenge/response, and verification endpoints | `backend/app/api/students.py`, `backend/app/api/auth.py` |
| Frontend and mobile clients | UI flows, camera capture, local storage of device identifiers, secure secret access, and API calls | `frontend/src/pages/StudentPage.jsx`, `frontend/src/components/student/FaceCaptureCard.jsx`, `mobile/lib/device.js`, `mobile/lib/auth.js` |

```mermaid
graph TB
Mobile["Mobile App<br/>expo-secure-store + OS biometric prompt"] --> DeviceAPI["Device Credential Service<br/>challenge + HMAC"]
WebFrontend["Web Frontend<br/>camera + student flow"] --> FaceAPI["Face Embedding Service<br/>embedding + comparison"]
FaceAPI --> StudentsAPI["Students API<br/>enroll-face, verify-identity"]
DeviceAPI --> StudentsAPI
StudentsAPI --> Attendance["Attendance Scan<br/>verification_token + device_id"]
```

**Diagram sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [StudentPage.jsx:126-184](file://frontend/src/pages/StudentPage.jsx#L126-L184)
- [device.js:64-115](file://mobile/lib/device.js#L64-L115)

**Section sources**
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [students.py:1-20](file://backend/app/api/students.py#L1-L20)

## Core Components
The biometric authentication system is built around four core components:

1. **Face embedding service:** Converts a base64-encoded face image into a normalized vector and compares it with a stored embedding using cosine similarity.
2. **Device credential service:** Generates secrets, issues single-use challenges, consumes challenges, and verifies HMAC responses in constant time.
3. **Students API:** Exposes enrollment, device binding, challenge retrieval, and device-biometric verification endpoints.
4. **Client flows:** The web frontend captures a face image and requests a verification token; the mobile app performs OS-level biometric protection and computes an HMAC response.

Key responsibilities:

| Component | Primary inputs | Primary outputs | Security role |
|---|---|---|---|
| Face embedding service | Base64 face image, stored embedding | Cosine similarity score, provider metadata | Local or server-side biometric matching |
| Device credential service | Student ID, device ID, challenge, submitted HMAC | Challenge TTL, match result | Cryptographic proof of device ownership |
| Students API | Authenticated student request body | Enrollment result, verification token, error codes | Orchestrates enrollment and verification |
| Client flows | Camera input, OS biometric prompt, stored device ID | Captured image, HMAC response | Keeps secrets local and limits network exposure |

**Section sources**
- [face_embedding.py:50-153](file://backend/app/services/face_embedding.py#L50-L153)
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [StudentPage.jsx:126-184](file://frontend/src/pages/StudentPage.jsx#L126-L184)
- [device.js:64-115](file://mobile/lib/device.js#L64-L115)

## Architecture Overview
The dual-layer authentication process separates what the client can prove from what the server must validate.

```mermaid
sequenceDiagram
participant User as "User"
participant Mobile as "Mobile App"
participant Web as "Web Frontend"
participant StudentsAPI as "Students API"
participant FaceService as "Face Embedding Service"
participant DeviceService as "Device Credential Service"
participant Attendance as "Attendance Scan"
Note over User,Web : Enrollment phase
User->>Web : Capture face photo
Web->>StudentsAPI : POST enroll-face
StudentsAPI->>FaceService : embed_face_image()
FaceService-->>StudentsAPI : embedding
StudentsAPI-->>Web : enrollment result
Note over User,Mobile : Device binding phase
User->>Mobile : Trigger OS biometric prompt
Mobile->>StudentsAPI : POST students/device/enroll
StudentsAPI->>DeviceService : generate_secret()
DeviceService-->>StudentsAPI : secret
StudentsAPI-->>Mobile : one-time secret
Mobile->>Mobile : Store secret in secure storage
Note over User,Web : Verification phase
User->>Web : Capture face photo
Web->>StudentsAPI : POST attendance/verify-identity
StudentsAPI->>FaceService : compare_embeddings()
FaceService-->>StudentsAPI : similarity score
StudentsAPI-->>Web : verification_token
Note over User,Mobile : Alternative device-biometric path
User->>Mobile : OS biometric prompt succeeds
Mobile->>StudentsAPI : GET students/identity/challenge
StudentsAPI->>DeviceService : issue_challenge()
DeviceService-->>StudentsAPI : challenge
Mobile->>Mobile : compute HMAC(secret, challenge + " : " + device_id)
Mobile->>StudentsAPI : POST students/verify-identity-device
StudentsAPI->>DeviceService : consume_challenge() + response_matches()
DeviceService-->>StudentsAPI : ok
StudentsAPI-->>Mobile : verification_token
Note over Web,Attendance : Final scan
Web->>Attendance : POST attendance/scan with verification_token
Attendance-->>Web : attendance locked
```

**Diagram sources**
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [StudentPage.jsx:126-184](file://frontend/src/pages/StudentPage.jsx#L126-L184)
- [device.js:64-115](file://mobile/lib/device.js#L64-L115)

## Detailed Component Analysis

### Face Embedding and Comparison
The face embedding component supports two providers:

- **Real provider:** Uses a face recognition library when available to produce a normalized 128-dimensional embedding.
- **Demo provider:** Produces a deterministic grayscale 32x32 embedding suitable for demonstration but explicitly not biometrically secure.

Embeddings include provider metadata, dimension count, and enrollment timestamp. Comparison uses cosine similarity and rejects mismatches between different providers or dimensions.

```mermaid
flowchart TD
Start(["Receive base64 face image"]) --> Decode["Decode image"]
Decode --> ProviderCheck{"Active provider"}
ProviderCheck --> |face_recognition| RealEmbed["Compute real face embedding"]
ProviderCheck --> |demo-pil-32x32| DemoEmbed["Compute demo embedding"]
RealEmbed --> Normalize["Normalize vector"]
DemoEmbed --> Normalize
Normalize --> ReturnEmbed["Return embedding with provider and dims"]
ReturnEmbed --> Compare["Compare with stored embedding"]
Compare --> Similarity["Cosine similarity"]
Similarity --> Threshold{"Above threshold?"}
Threshold --> |Yes| Match["Identity verified"]
Threshold --> |No| Mismatch["Identity rejected"]
```

**Diagram sources**
- [face_embedding.py:50-153](file://backend/app/services/face_embedding.py#L50-L153)

Key implementation points:

- Image decoding handles both plain base64 and data URIs.
- Invalid or undecodable images raise a dedicated face image error.
- No-face detection raises a specific error when the real provider finds no face.
- Provider mismatch raises a dedicated mismatch error requiring re-enrollment.
- Cosine similarity returns zero for zero vectors rather than failing silently.

**Section sources**
- [face_embedding.py:38-68](file://backend/app/services/face_embedding.py#L38-L68)
- [face_embedding.py:71-101](file://backend/app/services/face_embedding.py#L71-L101)
- [face_embedding.py:104-153](file://backend/app/services/face_embedding.py#L104-L153)

### Device-Bound Credential and Challenge-Response
The device credential module implements a challenge-response protocol designed around the fact that the mobile app cannot prove a biometric match directly to the server. Instead, the trust anchor is a secret released by the OS only after a successful biometric prompt.

```mermaid
sequenceDiagram
participant Server as "Server"
participant Redis as "Redis or In-Memory Store"
participant App as "Mobile App"
Server->>App : Issue one-time device secret
App->>App : Store secret in secure storage
App->>Server : Request challenge
Server->>Redis : Store open challenge with TTL
Redis-->>Server : Success or fallback to memory
Server-->>App : Single-use challenge + TTL
App->>App : Compute HMAC(secret, challenge + " : " + device_id)
App->>Server : Submit HMAC response
Server->>Redis : Consume challenge atomically
Redis-->>Server : ok / used / expired
Server->>Server : Constant-time HMAC comparison
Server-->>App : Verification token or error
```

**Diagram sources**
- [device_credential.py:130-204](file://backend/app/services/device_credential.py#L130-L204)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)

Important security properties:

- Secrets are 32 random bytes.
- Challenges are 32 random bytes with a configurable TTL.
- Challenges are single-use and tracked per student.
- HMAC computation binds the challenge and device ID together.
- Response comparison uses constant-time comparison to reduce timing side-channel risk.
- Redis is preferred for distributed challenge tracking, with a documented in-memory fallback.

**Section sources**
- [device_credential.py:41-57](file://backend/app/services/device_credential.py#L41-L57)
- [device_credential.py:73-128](file://backend/app/services/device_credential.py#L73-L128)
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)
- [device_credential.py:151-204](file://backend/app/services/device_credential.py#L151-L204)

### Students API Endpoints
The students API coordinates enrollment, device binding, and verification.

| Endpoint | Purpose | Main checks | Output |
|---|---|---|---|
| `POST /student/enroll-face` | Enroll or update a face embedding | Valid base64 image, authenticated student | Student record and embedding metadata |
| `POST /student/register-device` | Bind a device ID to a student | Device ID present, first binding rule | Bound device status |
| `POST /students/device/enroll` | Issue one-time device secret | Device matches bound device, no existing secret | One-time secret and algorithm details |
| `GET /students/identity/challenge` | Issue single-use challenge | Authenticated student | Challenge and TTL |
| `POST /students/verify-identity-device` | Verify HMAC response | Not enrolled, device match, challenge validity, HMAC match | Verification token |

```mermaid
flowchart TD
Start(["Verify Identity Device Request"]) --> Parse["Parse device_id, challenge, response"]
Parse --> Missing{"Required fields present?"}
Missing --> |No| MissingError["Return missing_fields error"]
Missing --> |Yes| EnsureStudent["Ensure student row exists"]
EnsureStudent --> SecretCheck{"Device secret exists?"}
SecretCheck --> |No| NotEnrolled["Return not_enrolled error"]
SecretCheck --> |Yes| DeviceMatch{"device_id matches bound device?"}
DeviceMatch --> |No| DeviceMismatch["Return device_mismatch error"]
DeviceMatch --> |Yes| Consume["Consume challenge"]
Consume --> ChallengeOK{"Challenge valid?"}
ChallengeOK --> |No| ChallengeError["Return challenge_expired or challenge_used"]
ChallengeOK --> |Yes| HMACCheck["Constant-time HMAC comparison"]
HMACCheck --> HMACValid{"HMAC matches?"}
HMACValid --> |No| BadResponse["Return bad_response error"]
HMACValid --> |Yes| MintToken["Mint verification token"]
MintToken --> Token["Return verification_token + method"]
```

**Diagram sources**
- [students.py:279-366](file://backend/app/api/students.py#L279-L366)

**Section sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [students.py:129-179](file://backend/app/api/students.py#L129-L179)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)

### Web Frontend Attendance Flow
The web frontend implements a step-based attendance flow:

1. **Idle:** User chooses to mark attendance.
2. **Camera:** User captures a face photo.
3. **Verifying:** Frontend calls `/attendance/verify-identity`.
4. **Scanner:** Frontend scans a QR code or enters a numeric code.
5. **Success:** Attendance is locked.

When the backend reports that no usable face template exists, the frontend offers a demo enrollment path using the captured photo.

```mermaid
stateDiagram-v2
[*] --> Idle
Idle --> Camera : "Mark Attendance"
Camera --> Verifying : "Capture face"
Verifying --> Scanner : "Verification token received"
Verifying --> Camera : "Try again"
Verifying --> Idle : "Cancel"
Scanner --> Success : "Scan or enter code"
Scanner --> Verifying : "Re-verify identity"
Scanner --> Idle : "Cancel"
Success --> Idle : "Done"
```

**Diagram sources**
- [StudentPage.jsx:17-84](file://frontend/src/pages/StudentPage.jsx#L17-L84)
- [StudentPage.jsx:126-184](file://frontend/src/pages/StudentPage.jsx#L126-L184)
- [StudentPage.jsx:186-229](file://frontend/src/pages/StudentPage.jsx#L186-L229)

**Section sources**
- [StudentPage.jsx:17-84](file://frontend/src/pages/StudentPage.jsx#L17-L84)
- [StudentPage.jsx:126-184](file://frontend/src/pages/StudentPage.jsx#L126-L184)
- [StudentPage.jsx:186-229](file://frontend/src/pages/StudentPage.jsx#L186-L229)
- [FaceCaptureCard.jsx:8-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L8-L24)

### Mobile Device Credential Flow
The mobile app manages device enrollment and secure secret access:

- A device ID is generated and persisted securely.
- Enrollment binds the device and receives a one-time secret.
- The secret is stored in secure storage with optional biometric protection.
- Reading the secret requires the OS biometric prompt when supported.
- The app computes an HMAC response using the secret, challenge, and device ID.

```mermaid
flowchart TD
Start(["Mobile Setup"]) --> GetDeviceId["Get or create device ID"]
GetDeviceId --> RegisterDevice["Register device with server"]
RegisterDevice --> EnrollSecret["Request one-time device secret"]
EnrollSecret --> SecureStore{"Secure storage available?"}
SecureStore --> |Yes| StoreSecret["Store secret with biometric protection"]
SecureStore --> |No| StorePlain["Store secret without biometric protection"]
StoreSecret --> MarkEnrolled["Mark device enrolled"]
StorePlain --> MarkEnrolled
MarkEnrolled --> Ready(["Ready for verification"])
```

**Diagram sources**
- [device.js:41-89](file://mobile/lib/device.js#L41-L89)
- [device.js:103-115](file://mobile/lib/device.js#L103-L115)

**Section sources**
- [device.js:7-15](file://mobile/lib/device.js#L7-L15)
- [device.js:23-39](file://mobile/lib/device.js#L23-L39)
- [device.js:41-89](file://mobile/lib/device.js#L41-L89)
- [device.js:103-115](file://mobile/lib/device.js#L103-L115)

## Dependency Analysis
The biometric authentication flow has clear dependency boundaries:

```mermaid
graph LR
AuthAPI["Auth API<br/>JWT login"] --> StudentsAPI["Students API"]
StudentsAPI --> FaceService["Face Embedding Service"]
StudentsAPI --> DeviceService["Device Credential Service"]
WebFrontend["Web Frontend"] --> StudentsAPI
MobileApp["Mobile App"] --> StudentsAPI
FaceService --> PIL["Pillow"]
FaceService --> OptionalFaceLib["Optional face_recognition library"]
DeviceService --> Redis["Redis"]
DeviceService --> Memory["In-memory fallback"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [face_embedding.py:28-60](file://backend/app/services/face_embedding.py#L28-L60)
- [device_credential.py:73-128](file://backend/app/services/device_credential.py#L73-L128)

Coupling and cohesion observations:

- The students API depends on both the face embedding and device credential services, making it the orchestration point.
- The face embedding service is self-contained and exposes simple functions for embedding and comparison.
- The device credential service abstracts Redis availability and provides a consistent interface for challenge lifecycle operations.
- Clients depend on the students API rather than directly on internal services.

Potential risks:

- If the optional face recognition library is unavailable, the system falls back to the demo provider, which is explicitly not secure.
- If Redis is unreachable, challenge uniqueness is limited to a single process unless multiple processes share the same in-memory store.
- The device secret is stored server-side in plain form, noted as a simplification.

**Section sources**
- [face_embedding.py:28-60](file://backend/app/services/face_embedding.py#L28-L60)
- [device_credential.py:73-128](file://backend/app/services/device_credential.py#L73-L128)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)

## Performance Considerations
- **Face embedding:** The demo provider operates on a small 32x32 grayscale image, which is fast but not secure. The real provider uses a more computationally expensive face recognition pipeline.
- **Cosine similarity:** Normalized embeddings allow dot product equivalence to cosine similarity; the implementation computes norms explicitly and handles zero vectors safely.
- **Challenge storage:** Redis provides distributed atomic operations for challenge issuance and consumption. The in-memory fallback is simpler and intended for single-process demos.
- **HMAC verification:** Constant-time comparison avoids leaking information through timing differences.
- **Client-side processing:** The mobile app performs HMAC computation locally, reducing server load and keeping the secret off the network.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Error Categories

| Error category | Meaning | Likely cause | Recommended action |
|---|---|---|---|
| `missing_fields` | Required request field is absent | Client did not send device ID, challenge, response, or face image | Validate request payload before sending |
| `invalid_face_image` | Face image could not be decoded or contains no face | Corrupted base64, unsupported format, or no face detected | Re-capture image or check encoding |
| `not_enrolled` | No device secret exists for the student | Device enrollment was never completed | Run device enrollment flow |
| `device_mismatch` | Submitted device ID does not match the bound device | Wrong device ID or device was rebound by admin | Use the correct bound device or rebinding workflow |
| `challenge_expired` | Challenge is unknown or past its TTL | Delayed verification or stale challenge | Request a new challenge |
| `challenge_used` | Challenge was already consumed | Replay attempt or concurrent verification | Request a new challenge |
| `bad_response` | HMAC does not match | Wrong secret, wrong challenge, or wrong device ID | Re-run OS biometric prompt and retry |
| `secret_already_enrolled` | Device secret already exists | Attempting enrollment on a previously enrolled device | Use existing device or ask admin to rebind |

### Fallback Mechanisms
- **Face enrollment fallback:** When the backend reports no usable face template, the web frontend allows the user to enroll using the captured photo.
- **Code entry fallback:** The web frontend supports entering a numeric code instead of scanning a QR code.
- **Redis fallback:** If Redis is unreachable, the device credential service warns once and falls back to in-memory challenge storage.
- **Biometric protection fallback:** If the mobile platform cannot protect the secret with biometrics, the app still stores the secret but without biometric access control.

**Section sources**
- [students.py:35-46](file://backend/app/api/students.py#L35-L46)
- [students.py:324-366](file://backend/app/api/students.py#L324-L366)
- [device_credential.py:18-25](file://backend/app/services/device_credential.py#L18-L25)
- [device_credential.py:91-110](file://backend/app/services/device_credential.py#L91-L110)
- [StudentPage.jsx:20-22](file://frontend/src/pages/StudentPage.jsx#L20-L22)
- [StudentPage.jsx:364-386](file://frontend/src/pages/StudentPage.jsx#L364-L386)
- [device.js:31-39](file://mobile/lib/device.js#L31-L39)

## Conclusion
The biometric authentication flow combines local biometric prompts with backend cryptographic verification. The mobile app proves device ownership through a secret protected by the OS, while the backend validates either a live face image or a challenge-response HMAC. The design emphasizes:

- Keeping secrets local whenever possible.
- Using short-lived, single-use challenges.
- Providing clear error codes for both biometric and device-related failures.
- Supporting fallback paths for enrollment, code entry, and infrastructure unavailability.
- Maintaining a consistent verification token shape so attendance scanning accepts both face and device-biometric methods.

For production hardening, consider stronger server-side secret storage, explicit threshold configuration, rate limiting on challenge and verification endpoints, and comprehensive audit logging for biometric and device events.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Complete Authentication Workflow Examples

#### Enrollment Through Ongoing Verification
1. **Account creation:** The user logs in via the auth endpoint and obtains a JWT.
2. **Face enrollment:** The web frontend sends a captured face image to `/student/enroll-face`.
3. **Device binding:** The mobile app registers the device and receives a one-time secret.
4. **Challenge retrieval:** The mobile app requests a single-use challenge.
5. **HMAC computation:** The mobile app computes `HMAC_SHA256(secret, challenge + ":" + device_id)`.
6. **Device verification:** The mobile app submits the HMAC and receives a verification token.
7. **Attendance scan:** The frontend or mobile client submits the verification token along with session data to `/attendance/scan`.

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)
- [test_identity_scan.py:266-305](file://backend/test_identity_scan.py#L266-L305)

### Privacy and Compliance Notes
- **Local processing benefits:** The mobile app performs HMAC computation locally and uses the OS biometric prompt as a gatekeeper for secret access.
- **Biometric data handling:** Face images are sent to the backend for embedding generation in the current flow; raw biometric traits are not transmitted as reusable credentials.
- **Regulatory considerations:** Biometric data is sensitive personal data under many regulations. Operators should document retention policies, consent mechanisms, data minimization, and deletion procedures.
- **Known simplifications:** The device secret is stored server-side in plain form, which is acknowledged as a simplification and should be reviewed before production deployment.

**Section sources**
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device.js:7-15](file://mobile/lib/device.js#L7-L15)
- [face_embedding.py:6-12](file://backend/app/services/face_embedding.py#L6-L12)