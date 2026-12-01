# Biometric Verification

<cite>
**Referenced Files in This Document**   
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [webauthn.py](file://backend/app/services/webauthn.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [students.py](file://backend/app/api/students.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [student.py](file://backend/app/models/student.py)
- [config.py](file://backend/app/config.py)
- [README.md](file://README.md)
- [mobile README.md](file://mobile/README.md)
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
9. [Privacy, Retention, and Compliance](#privacy-retention-and-compliance)
10. [Conclusion](#conclusion)

## Introduction
This document explains the biometric verification system used for attendance identity checks. It covers two identity paths:

- **Face recognition path**: a base64-encoded image is embedded and compared against a stored face embedding using cosine similarity.
- **Device-bound biometric path**: the mobile device proves that an OS-level biometric prompt succeeded by computing an HMAC over a server-provided challenge; this path currently uses a simplified WebAuthn-style assertion flow.

Both paths mint a short-lived verification token that authorizes the subsequent attendance scan. The system supports configurable providers, thresholds, and fallbacks, and it stores sensitive biometric-related data in the database with explicit privacy notes.

## Project Structure
The biometric verification logic is implemented in the backend service layer and exposed through Flask API routes. The key files are:

| Area | File | Responsibility |
|---|---|---|
| Face embeddings | `backend/app/services/face_embedding.py` | Provider selection, image decoding, vector normalization, cosine similarity, and comparison |
| WebAuthn stub | `backend/app/services/webauthn.py` | Assertion validation stub and error type |
| Device credential | `backend/app/services/device_credential.py` | Secret generation, challenge issuance/consumption, HMAC computation and constant-time comparison |
| Verification tokens | `backend/app/services/verification_token.py` | Short-lived JWT minting and verification for attendance verification |
| Student identity endpoints | `backend/app/api/students.py` | Face enrollment, device binding, device secret enrollment, challenge issuance, and device-biometric verification |
| Attendance endpoints | `backend/app/api/attendance.py` | Identity verification (face or WebAuthn stub), attendance scanning, session nonce/code handling, and on-chain locking |
| Student model | `backend/app/models/student.py` | Database fields for device binding, device secret, face embedding, and reserved periocular embedding |
| Configuration | `backend/app/config.py` | Environment-driven settings including thresholds, provider selection, TTLs, and Redis URL |
| Documentation | `README.md`, `mobile/README.md` | High-level project context and mobile biometric behavior |

```mermaid
graph TB
Client["Mobile / Web Client"] --> StudentsAPI["Students API<br/>enroll-face, register-device,<br/>device enroll, challenge, verify-identity-device"]
Client --> AttendanceAPI["Attendance API<br/>verify-identity, scan"]
StudentsAPI --> DeviceCredential["Device Credential Service"]
StudentsAPI --> FaceEmbedding["Face Embedding Service"]
AttendanceAPI --> FaceEmbedding
AttendanceAPI --> WebAuthnStub["WebAuthn Stub"]
AttendanceAPI --> VerificationToken["Verification Token Service"]
StudentsAPI --> VerificationToken
StudentsAPI --> StudentModel["Student Model"]
AttendanceAPI --> StudentModel
DeviceCredential --> Redis["Redis (optional)"]
```

**Diagram sources**
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [face_embedding.py:50-152](file://backend/app/services/face_embedding.py#L50-L152)
- [webauthn.py:16-57](file://backend/app/services/webauthn.py#L16-L57)
- [device_credential.py:125-203](file://backend/app/services/device_credential.py#L125-L203)
- [verification_token.py:1-41](file://backend/app/services/verification_token.py#L1-L41)
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

**Section sources**
- [students.py:1-20](file://backend/app/api/students.py#L1-L20)
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [student.py:1-14](file://backend/app/models/student.py#L1-L14)

## Core Components
This section summarizes the main building blocks and their roles in biometric verification.

### Face Embedding Service
- Resolves the active provider based on configuration and runtime availability.
- Decodes base64 images into PIL images.
- Produces normalized vectors either from the optional real `face_recognition` library or from a deterministic Pillow-based demo embedder.
- Computes cosine similarity between equal-length vectors.
- Compares stored and candidate embeddings while enforcing provider and dimension consistency.

Key behaviors:
- Provider resolution supports `"auto"`, `"demo-pil-32x32"`, and `"face_recognition"`.
- Demo embeddings are grayscale 32x32, mean-centered, and L2-normalized.
- Real embeddings use 128-dimensional encodings when available.
- Comparison raises a mismatch error if stored and candidate embeddings come from different providers or dimensions.

**Section sources**
- [face_embedding.py:50-68](file://backend/app/services/face_embedding.py#L50-L68)
- [face_embedding.py:71-101](file://backend/app/services/face_embedding.py#L71-L101)
- [face_embedding.py:104-127](file://backend/app/services/face_embedding.py#L104-L127)
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)

### WebAuthn Stub
- Defines a `WebAuthnError` exception with code, message, and HTTP status.
- Validates that the assertion is a non-empty object and that `device_id` is present.
- Requires the student to have a registered device.
- Rejects assertions whose device does not match the student’s bound device.
- Contains a TODO indicating full WebAuthn ceremony work remains.

**Section sources**
- [webauthn.py:16-57](file://backend/app/services/webauthn.py#L16-L57)

### Device Credential Service
- Generates a 32-byte random secret as base64url.
- Issues single-use challenges with a configurable TTL.
- Consumes challenges once, marking them as used for a grace period so replays are reported precisely.
- Stores open and used challenges in Redis when reachable, falling back to process-local memory otherwise.
- Computes expected HMAC-SHA256 responses and compares them in constant time.

**Section sources**
- [device_credential.py:41-57](file://backend/app/services/device_credential.py#L41-L57)
- [device_credential.py:73-99](file://backend/app/services/device_credential.py#L73-L99)
- [device_credential.py:120-148](file://backend/app/services/device_credential.py#L120-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

### Verification Token Service
- Mints short-lived JWTs proving live biometric verification.
- Uses a fixed purpose claim to prevent replay as login tokens.
- Returns both the token string and its Unix expiration timestamp.

**Section sources**
- [verification_token.py:1-41](file://backend/app/services/verification_token.py#L1-L41)

### Student Model
- Stores the student’s name, bound device ID, device secret, face embedding, and a reserved periocular embedding field.
- Embeddings are JSON dicts produced by the face embedding service.
- Exposes a safe dictionary view that does not include raw embeddings.

**Section sources**
- [student.py:1-14](file://backend/app/models/student.py#L1-L14)
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

## Architecture Overview
The biometric verification architecture separates identity proof from attendance recording.

```mermaid
sequenceDiagram
participant Client as "Client"
participant StudentsAPI as "Students API"
participant AttendanceAPI as "Attendance API"
participant FaceService as "Face Embedding Service"
participant WebAuthn as "WebAuthn Stub"
participant DeviceCred as "Device Credential Service"
participant TokenSvc as "Verification Token Service"
participant DB as "Database"
Note over Client,DB : Face Enrollment
Client->>StudentsAPI : POST /student/enroll-face
StudentsAPI->>FaceService : embed_face_image(face_image)
FaceService-->>StudentsAPI : embedding
StudentsAPI->>DB : store face_embedding
Note over Client,DB : Device-Bound Biometric Flow
Client->>StudentsAPI : POST /students/device/enroll
StudentsAPI->>DeviceCred : generate_secret()
StudentsAPI->>DB : store device_secret
Client->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>DeviceCred : issue_challenge()
DeviceCred-->>StudentsAPI : challenge, ttl
StudentsAPI-->>Client : challenge
Client->>StudentsAPI : POST /students/verify-identity-device
StudentsAPI->>DeviceCred : consume_challenge(), response_matches()
DeviceCred-->>StudentsAPI : ok
StudentsAPI->>TokenSvc : mint(method="device-biometric")
TokenSvc-->>StudentsAPI : verification_token
StudentsAPI-->>Client : verification_token
Note over Client,DB : Identity Verification + Scan
Client->>AttendanceAPI : POST /attendance/verify-identity
alt face_image
AttendanceAPI->>FaceService : embed_face_image()
FaceService-->>AttendanceAPI : candidate embedding
AttendanceAPI->>DB : read stored face_embedding
AttendanceAPI->>FaceService : compare_embeddings()
FaceService-->>AttendanceAPI : similarity
AttendanceAPI->>TokenSvc : mint(method="face")
else webauthn_assertion
AttendanceAPI->>WebAuthn : verify_assertion()
WebAuthn-->>AttendanceAPI : success
AttendanceAPI->>TokenSvc : mint(method="webauthn")
end
AttendanceAPI-->>Client : verification_token
Client->>AttendanceAPI : POST /attendance/scan
AttendanceAPI->>DB : validate session, device, lock on-chain
AttendanceAPI-->>Client : locked result
```

**Diagram sources**
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [webauthn.py:26-57](file://backend/app/services/webauthn.py#L26-L57)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token.py:35-41](file://backend/app/services/verification_token.py#L35-L41)

## Detailed Component Analysis

### Face Recognition Integration
The face recognition integration provides two implementation paths:

1. **Real biometric path**: uses the optional `face_recognition` library to produce 128-dimensional encodings.
2. **Demo path**: uses a deterministic Pillow-based embedder producing grayscale 32x32 vectors.

#### Provider Resolution
- If configured explicitly to `"face_recognition"` but the package is missing, a mismatch error is raised.
- If configured to `"demo-pil-32x32"`, the demo embedder is used.
- For `"auto"` or unknown values, the real provider is preferred when installed; otherwise, the demo provider is selected.

#### Image Processing and Embedding Generation
- Base64 input is decoded, tolerating data-URI prefixes.
- Invalid base64 or undecodable images raise a face image error.
- The demo embedder resizes to 32x32, converts to grayscale, normalizes pixel values, removes the mean, and applies L2 normalization.
- The real embedder converts to RGB, computes face encodings, and normalizes the first encoding.

#### Comparison and Thresholding
- Cosine similarity is computed between equal-length vectors.
- Stored and candidate embeddings must share the same provider and dimension count; otherwise, a mismatch error requires re-enrollment.
- The attendance endpoint reads `FACE_MATCH_THRESHOLD` from configuration and rejects matches below the threshold.

```mermaid
flowchart TD
Start(["Face Verification Entry"]) --> Decode["Decode base64 image"]
Decode --> ValidImage{"Valid image?"}
ValidImage --> |No| ErrorInvalid["Return invalid_face_image"]
ValidImage --> |Yes| Provider["Resolve active provider"]
Provider --> RealProvider{"face_recognition available?"}
RealProvider --> |Yes| RealEmbed["Compute 128-d encoding"]
RealProvider --> |No| DemoEmbed["Compute 32x32 grayscale embedding"]
RealEmbed --> Candidate["Normalize candidate vector"]
DemoEmbed --> Candidate
Candidate --> LoadStored["Load stored face_embedding"]
LoadStored --> HasStored{"Stored embedding exists?"}
HasStored --> |No| ErrorNotEnrolled["Return face_not_enrolled"]
HasStored --> |Yes| Compare["Compare embeddings"]
Compare --> Match{"Similarity >= threshold?"}
Match --> |No| ErrorLowSimilarity["Return identity_verification_failed"]
Match --> |Yes| MintToken["Mint verification token"]
MintToken --> End(["Identity verified"])
ErrorInvalid --> End
ErrorNotEnrolled --> End
ErrorLowSimilarity --> End
```

**Diagram sources**
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)
- [attendance.py:106-148](file://backend/app/api/attendance.py#L106-L148)

**Section sources**
- [face_embedding.py:50-68](file://backend/app/services/face_embedding.py#L50-L68)
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)
- [attendance.py:106-148](file://backend/app/api/attendance.py#L106-L148)

### WebAuthn Support and Hardware-Backed Authentication
The current WebAuthn support is intentionally simplified for the MVP:

- The client performs the OS-level biometric prompt before sending the assertion.
- The server validates that the assertion belongs to the student’s registered device.
- Full WebAuthn ceremony details such as credential registration, challenge freshness, origin/rpId checks, public key signature verification, and counter replay protection are marked as future work.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AttendanceAPI as "Attendance API"
participant WebAuthn as "WebAuthn Stub"
participant TokenSvc as "Verification Token Service"
Client->>AttendanceAPI : POST /attendance/verify-identity<br/>with webauthn_assertion and device_id
AttendanceAPI->>WebAuthn : verify_assertion(student, device_id, assertion)
WebAuthn-->>AttendanceAPI : success or WebAuthnError
AttendanceAPI->>TokenSvc : mint(method="webauthn", device_id)
TokenSvc-->>AttendanceAPI : verification_token
AttendanceAPI-->>Client : verification_token
```

**Diagram sources**
- [attendance.py:150-164](file://backend/app/api/attendance.py#L150-L164)
- [webauthn.py:26-57](file://backend/app/services/webauthn.py#L26-L57)
- [verification_token.py:35-41](file://backend/app/services/verification_token.py#L35-L41)

**Section sources**
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [webauthn.py:16-57](file://backend/app/services/webauthn.py#L16-L57)
- [attendance.py:150-164](file://backend/app/api/attendance.py#L150-L164)

### Device-Bound Biometric Challenge-Response Flow
The device-bound biometric flow treats the OS biometric prompt as the trust anchor. After the prompt succeeds, the app releases a secret and computes an HMAC over a server-provided challenge.

```mermaid
sequenceDiagram
participant Client as "Mobile App"
participant StudentsAPI as "Students API"
participant DeviceCred as "Device Credential Service"
participant TokenSvc as "Verification Token Service"
participant DB as "Database"
Client->>StudentsAPI : POST /students/device/enroll
StudentsAPI->>DeviceCred : generate_secret()
DeviceCred-->>StudentsAPI : secret
StudentsAPI->>DB : store device_secret
StudentsAPI-->>Client : device_secret (once)
Client->>StudentsAPI : GET /students/identity/challenge
StudentsAPI->>DeviceCred : issue_challenge()
DeviceCred-->>StudentsAPI : challenge, ttl
StudentsAPI-->>Client : challenge
Client->>StudentsAPI : POST /students/verify-identity-device
StudentsAPI->>DeviceCred : consume_challenge()
DeviceCred-->>StudentsAPI : ok
StudentsAPI->>DeviceCred : response_matches(secret, challenge, device_id, response)
DeviceCred-->>StudentsAPI : true
StudentsAPI->>TokenSvc : mint(method="device-biometric")
TokenSvc-->>StudentsAPI : verification_token
StudentsAPI-->>Client : verification_token
```

**Diagram sources**
- [students.py:182-366](file://backend/app/api/students.py#L182-L366)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)
- [verification_token.py:35-41](file://backend/app/services/verification_token.py#L35-L41)

**Section sources**
- [students.py:182-366](file://backend/app/api/students.py#L182-L366)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)

### Threshold Settings and Identity Matching
- The face matching threshold is read from `FACE_MATCH_THRESHOLD`.
- The default value is tuned for the demo embedder; the configuration comment indicates a lower threshold is appropriate for the real 128-dimensional encodings.
- When similarity is below the threshold, the attendance endpoint returns an identity verification failure with the computed similarity and threshold.

Configuration options relevant to identity matching:
- `FACE_MATCH_THRESHOLD`: cosine similarity threshold.
- `FACE_EMBEDDING_PROVIDER`: provider selection (`"auto"`, `"demo"`, `"face_recognition"`).
- `VERIFICATION_TOKEN_SECONDS`: lifetime of the verification token after successful identity verification.
- `IDENTITY_CHALLENGE_TTL_SECONDS`: lifetime of the device-biometric challenge.

**Section sources**
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [attendance.py:122-148](file://backend/app/api/attendance.py#L122-L148)

## Dependency Analysis
The biometric verification components have clear dependencies:

- API routes depend on services for embedding, WebAuthn validation, device credentials, and token minting.
- Services depend on configuration for thresholds, provider selection, and Redis connectivity.
- The student model persists device binding, device secrets, and face embeddings.
- Redis is optional for challenge storage; the system falls back to process-local memory when Redis is unavailable.

```mermaid
graph LR
Config["Config"] --> FaceEmbedding["Face Embedding Service"]
Config --> DeviceCred["Device Credential Service"]
Config --> AttendanceAPI["Attendance API"]
Config --> StudentsAPI["Students API"]
FaceEmbedding --> AttendanceAPI
WebAuthn["WebAuthn Stub"] --> AttendanceAPI
DeviceCred --> StudentsAPI
VerificationToken["Verification Token Service"] --> AttendanceAPI
VerificationToken --> StudentsAPI
StudentsAPI --> StudentModel["Student Model"]
AttendanceAPI --> StudentModel
DeviceCred --> Redis["Redis"]
```

**Diagram sources**
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [face_embedding.py:50-68](file://backend/app/services/face_embedding.py#L50-L68)
- [device_credential.py:73-99](file://backend/app/services/device_credential.py#L73-L99)
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

**Section sources**
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [face_embedding.py:50-68](file://backend/app/services/face_embedding.py#L50-L68)
- [device_credential.py:73-99](file://backend/app/services/device_credential.py#L73-L99)
- [students.py:76-366](file://backend/app/api/students.py#L76-L366)
- [attendance.py:70-389](file://backend/app/api/attendance.py#L70-L389)
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

## Performance Considerations
- **Face embedding provider choice**: The real `face_recognition` path depends on optional packages and may be slower than the demo embedder. Use `"auto"` to prefer the real provider when installed.
- **Image decoding**: Base64 decoding and PIL image loading occur per request; large images increase CPU and memory usage.
- **Cosine similarity**: Computation is linear in vector length; 128-dimensional vectors are small, but repeated comparisons can add up under load.
- **Redis fallback**: Challenge storage prefers Redis; when unreachable, the service logs a warning and falls back to process-local memory. This degrades gracefully but loses cross-process challenge sharing.
- **Verification token lifetime**: A 30-second token window balances security and usability; shorter lifetimes reduce replay risk but require faster client flows.
- **Threshold tuning**: The demo embedder defaults to a higher threshold; the real encoder should use a lower threshold as indicated by configuration comments.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `invalid_face_image` | Base64 is malformed or the image cannot be decoded | Verify the client sends valid base64 without extra wrapping errors |
| `face_not_enrolled` | No stored face embedding for the student | Enroll the student’s face via `/student/enroll-face` |
| `embedding_provider_mismatch` | Stored embedding was created with a different provider than the active one | Re-enroll the student’s face after changing `FACE_EMBEDDING_PROVIDER` |
| `identity_verification_failed` | Similarity below `FACE_MATCH_THRESHOLD` | Adjust threshold or improve capture quality; ensure the correct provider is active |
| `missing_fields` in WebAuthn path | Assertion is empty or `device_id` is missing | Ensure the client sends a non-empty assertion object and the bound device ID |
| `device_not_bound` | Student has no registered device | Bind the device via `/student/register-device` or `/students/device/enroll` |
| `device_mismatch` | Assertion device does not match the student’s bound device | Use the correct device ID associated with the student |
| `challenge_expired` or `challenge_used` | Challenge TTL expired or already consumed | Request a new challenge before verifying |
| `bad_response` | HMAC does not match the enrolled secret | Verify the secret, challenge, device ID, and HMAC computation |
| `too_many_attempts` | Too many wrong numeric code attempts | Wait for rate limiting to reset or switch to QR scanning |

**Section sources**
- [face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)
- [face_embedding.py:71-85](file://backend/app/services/face_embedding.py#L71-L85)
- [face_embedding.py:140-152](file://backend/app/services/face_embedding.py#L140-L152)
- [attendance.py:106-164](file://backend/app/api/attendance.py#L106-L164)
- [webauthn.py:26-57](file://backend/app/services/webauthn.py#L26-L57)
- [students.py:308-366](file://backend/app/api/students.py#L308-L366)
- [device_credential.py:171-203](file://backend/app/services/device_credential.py#L171-L203)

## Privacy, Retention, and Compliance
The repository contains explicit privacy-related notes:

- **Biometric data storage**: Face embeddings are stored as JSON in the student record. The model documentation states that raw vectors should not be exposed via the API.
- **Device secret storage**: The device-bound HMAC secret is stored server-side in plain form, which is documented as an FYP simplification and a known gap.
- **Reserved anti-spoofing field**: A periocular embedding field is reserved for future liveness or anti-spoofing functionality.
- **Mobile biometric behavior**: The mobile README documents that the OS biometric prompt gates access to the device secret, and that the secret is stored securely on the device.

Compliance considerations derived from the implementation:

- **Data minimization**: Only necessary biometric-related data is stored: face embedding, device ID, and device secret.
- **Access control**: Routes require authentication and role checks where applicable.
- **Limited exposure**: The student model’s dictionary view excludes raw embeddings.
- **Known limitations**: The plain-text server-side device secret is a security weakness that should be addressed before production deployment.
- **Retention policy**: There is no automatic deletion or retention policy visible in the analyzed files; operational policies would need to be added at the application or infrastructure level.

**Section sources**
- [student.py:1-14](file://backend/app/models/student.py#L1-L14)
- [student.py:31-42](file://backend/app/models/student.py#L31-L42)
- [device_credential.py:24-26](file://backend/app/services/device_credential.py#L24-L26)
- [mobile README.md:64-75](file://mobile/README.md#L64-L75)

## Conclusion
The biometric verification system implements two identity paths:

- A face recognition path that embeds images and compares them using cosine similarity against a stored embedding.
- A device-bound biometric path that uses an OS-gated secret and HMAC challenge-response to prove that a biometric prompt succeeded on the registered device.

The system is configurable through environment variables, supports provider fallbacks, and integrates with Redis for challenge storage. While the face embedding pipeline is complete, the WebAuthn implementation is a stub intended to evolve into a full hardware-backed credential ceremony. Privacy-sensitive data is stored in the database, and the current design includes known simplifications that should be reviewed before production use.

[No sources needed since this section summarizes without analyzing specific files]