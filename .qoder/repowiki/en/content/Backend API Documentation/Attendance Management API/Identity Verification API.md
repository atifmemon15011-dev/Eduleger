# Identity Verification API

<cite>
**Referenced Files in This Document**
- [attendance.py](file://backend/app/api/attendance.py)
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [webauthn.py](file://backend/app/services/webauthn.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [students.py](file://backend/app/api/students.py)
- [config.py](file://backend/app/config.py)
- [student.py](file://backend/app/models/student.py)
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
This document provides detailed API documentation for the identity verification flow used by the attendance system. The primary endpoint is:

- `POST /api/v1/attendance/verify-identity`

It supports two authentication modalities:
- Face recognition using a base64-encoded face image.
- WebAuthn-style fingerprint authentication through a simplified stub that validates device-bound biometric assertions.

On success, the endpoint mints a short-lived JWT called a verification token. That token is then consumed by the attendance check-in endpoint to lock attendance on-chain.

The face verification path performs:
- Base64 decoding of the submitted image.
- Embedding generation using an active provider (real face recognition or a deterministic demo embedder).
- Cosine similarity comparison against the student’s stored embedding.
- Threshold-based matching using a configurable similarity threshold.

The WebAuthn path is intentionally minimal for the MVP: it checks that the assertion belongs to the student’s registered device and does not yet perform full cryptographic signature verification.

## Project Structure
The identity verification feature spans several backend modules:

- API layer:
  - Attendance endpoints: `/api/v1/attendance/verify-identity`, `/api/v1/attendance/scan`.
  - Student enrollment and device binding endpoints.
- Services:
  - Face embedding computation and comparison.
  - WebAuthn stub validation.
  - Short-lived verification token minting and verification.
- Configuration:
  - Face match threshold.
  - Verification token lifetime.
- Data model:
  - Student record with optional face embedding and device binding fields.

```mermaid
graph TB
Client["Client App"] --> VerifyAPI["POST /api/v1/attendance/verify-identity"]
VerifyAPI --> FaceEmbed["Face Embedding Service"]
VerifyAPI --> WebAuthnStub["WebAuthn Stub Service"]
VerifyAPI --> TokenService["Verification Token Service"]
VerifyAPI --> DB["Student Database"]
TokenService --> JWT["HS256 JWT"]
DB --> StudentModel["Student Model"]
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)

**Section sources**
- [attendance.py:1-8](file://backend/app/api/attendance.py#L1-L8)
- [students.py:1-20](file://backend/app/api/students.py#L1-L20)

## Core Components
The identity verification workflow is built from four main components:

| Component | Responsibility | Key Behavior |
|---|---|---|
| Attendance API | Handles identity verification requests | Accepts face images or WebAuthn assertions, enforces required fields, resolves the authenticated student, and returns a verification token on success. |
| Face Embedding Service | Processes face images into vectors | Decodes base64 images, selects an embedding provider, computes normalized embeddings, and compares them using cosine similarity. |
| WebAuthn Stub Service | Validates device-bound biometric assertions | Checks assertion shape, device presence, and device binding; raises structured errors for invalid inputs. |
| Verification Token Service | Mints and verifies short-lived JWTs | Creates HS256 tokens with subject, method, purpose, device ID, issued-at, and expiration claims; rejects expired or wrong-purpose tokens. |

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [verification_token.py:1-7](file://backend/app/services/verification_token.py#L1-L7)

## Architecture Overview
The identity verification endpoint is the entry point for proving a student’s live identity before allowing attendance scanning.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Attendance API"
participant FaceSvc as "Face Embedding Service"
participant WebAuthn as "WebAuthn Stub"
participant TokenSvc as "Verification Token Service"
participant DB as "Student Record"
Client->>API : POST verify-identity<br/>{"face_image" or {"device_id","webauthn_assertion"}}
API->>DB : Load student by authenticated user id
alt Face modality
API->>FaceSvc : embed_face_image(base64)
FaceSvc-->>API : candidate embedding
API->>DB : Read stored face embedding
API->>FaceSvc : compare_embeddings(stored, candidate)
FaceSvc-->>API : similarity score
API->>TokenSvc : mint(student_id, "face")
TokenSvc-->>API : verification_token, expires_at
API-->>Client : {verification_token, method, similarity, threshold, expires_at, expires_in}
else WebAuthn modality
API->>WebAuthn : verify_assertion(student, device_id, assertion)
WebAuthn-->>API : success or error
API->>TokenSvc : mint(student_id, "webauthn", device_id)
TokenSvc-->>API : verification_token, expires_at
API-->>Client : {verification_token, method, expires_at, expires_in}
end
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

## Detailed Component Analysis

### Endpoint: POST /api/v1/attendance/verify-identity
This endpoint authenticates the request through the existing auth layer and derives identity from the authenticated student context. It then branches based on the provided modality.

#### Request Formats

| Modality | Required Body Fields | Description |
|---|---|---|
| Face | `face_image` | A base64-encoded image string. May be raw base64 or a data URI. |
| WebAuthn Fingerprint | `device_id`, `webauthn_assertion` | A client-generated device identifier and a WebAuthn-style assertion object. |

At least one modality must be present. If neither `face_image` nor `webauthn_assertion` is provided, the endpoint returns a missing-fields error.

#### Face Recognition Workflow
1. Decode the base64 image.
2. Generate a candidate embedding using the active provider.
3. Retrieve the student’s stored face embedding.
4. Compare the stored and candidate embeddings using cosine similarity.
5. Compare the similarity score against the configured threshold.
6. On success, mint a verification token.

```mermaid
flowchart TD
Start(["Request Received"]) --> CheckFields["Check face_image or webauthn_assertion"]
CheckFields --> |Missing| MissingError["Return missing_fields error"]
CheckFields --> |Present| LoadStudent["Load student by authenticated user id"]
LoadStudent --> |Not Found| NotFound["Return student_not_found"]
LoadStudent --> HasFace{"Has face_image?"}
HasFace --> |Yes| DecodeImage["Decode base64 image"]
DecodeImage --> EmbedCandidate["Generate candidate embedding"]
EmbedCandidate --> LoadStored["Load stored face embedding"]
LoadStored --> |None| NotEnrolled["Return face_not_enrolled"]
LoadStored --> Compare["Compare embeddings via cosine similarity"]
Compare --> BelowThreshold{"Similarity >= threshold?"}
BelowThreshold --> |No| MatchFailed["Return identity_verification_failed with similarity and threshold"]
BelowThreshold --> |Yes| MintFace["Mint verification token with method 'face'"]
MintFace --> FaceResponse["Return verification_token, method, similarity, threshold, expires_at, expires_in"]
HasFace --> |No| WebAuthnPath["Validate WebAuthn assertion"]
WebAuthnPath --> WebAuthnSuccess{"Assertion valid?"}
WebAuthnSuccess --> |No| WebAuthnError["Return WebAuthn error"]
WebAuthnSuccess --> |Yes| MintWebAuthn["Mint verification token with method 'webauthn'"]
MintWebAuthn --> WebAuthnResponse["Return verification_token, method, expires_at, expires_in"]
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

#### WebAuthn Stub Workflow
The WebAuthn stub does not implement the full credential registration, challenge freshness, origin/rpId checks, or public-key signature verification. Instead, it treats the OS-level biometric prompt as the trust anchor and verifies that the assertion comes from the student’s registered device.

Validation steps:
- Ensure `webauthn_assertion` is a non-empty object.
- Ensure `device_id` is present and non-empty.
- Ensure the student has a bound device.
- Ensure the assertion’s device matches the student’s registered device.

On success, the endpoint mints a verification token with method `webauthn`.

```mermaid
flowchart TD
WAStart["WebAuthn Assertion Received"] --> AssertShape["Validate assertion is non-empty object"]
AssertShape --> |Invalid| InvalidAssert["Return invalid_webauthn_assertion"]
AssertShape --> DeviceCheck["Validate device_id"]
DeviceCheck --> |Missing| MissingDevice["Return missing_fields"]
DeviceCheck --> BoundCheck["Check student.device_id exists"]
BoundCheck --> |None| DeviceNotBound["Return device_not_bound"]
BoundCheck --> MatchCheck["Compare assertion device_id with student.device_id"]
MatchCheck --> |Mismatch| DeviceMismatch["Return device_mismatch"]
MatchCheck --> Success["Accept assertion"]
```

**Diagram sources**
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [attendance.py:150-164](file://backend/app/api/attendance.py#L150-L164)

#### Successful Responses

| Field | Face Response | WebAuthn Response |
|---|---|---|
| `verification_token` | Yes | Yes |
| `method` | `"face"` | `"webauthn"` |
| `similarity` | Numeric similarity score rounded to four decimal places | Not included |
| `threshold` | Configured face match threshold | Not included |
| `expires_at` | ISO-8601 UTC timestamp derived from token expiration | ISO-8601 UTC timestamp derived from token expiration |
| `expires_in` | Seconds from configuration | Seconds from configuration |

Example successful face response structure:
- `verification_token`: string JWT.
- `method`: `"face"`.
- `similarity`: number such as `0.9123`.
- `threshold`: number such as `0.85`.
- `expires_at`: ISO-8601 UTC string.
- `expires_in`: integer seconds, default `30`.

Example successful WebAuthn response structure:
- `verification_token`: string JWT.
- `method`: `"webauthn"`.
- `expires_at`: ISO-8601 UTC string.
- `expires_in`: integer seconds, default `30`.

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

### Face Image Processing and Embedding Comparison
The face embedding service supports two providers:

| Provider | Behavior | Security Note |
|---|---|---|
| `face_recognition` | Uses a real face recognition library to generate a normalized 128-dimensional vector. | Intended for production-like behavior when installed. |
| `demo-pil-32x32` | Converts the image to grayscale, resizes to 32x32, mean-centers pixel values, and normalizes the resulting vector. | Explicitly documented as not biometrically secure; only suitable for demos. |

The active provider is resolved per call:
- If configured explicitly and available, use it.
- If configured as `face_recognition` but the package is missing, raise a provider mismatch error.
- If configured as `auto` or another value, prefer the real provider when available, otherwise fall back to the demo provider.

Base64 decoding tolerates both raw base64 strings and data URIs. Invalid base64 or undecodable images raise a face image error.

Embeddings are compared using cosine similarity. If the stored and candidate embeddings come from different providers or have different dimensions, a provider mismatch error is raised.

```mermaid
flowchart TD
Input["Base64 Image String"] --> Decode["Decode base64 or data URI"]
Decode --> ValidImage{"Valid decodable image?"}
ValidImage --> |No| ImageError["Raise FaceImageError"]
ValidImage --> Provider["Resolve active provider"]
Provider --> RealProvider{"Real face recognition available?"}
RealProvider --> |Yes| FaceVec["Generate normalized face embedding"]
RealProvider --> |No| DemoVec["Generate demo grayscale 32x32 embedding"]
FaceVec --> Candidate["Return candidate embedding"]
DemoVec --> Candidate
Candidate --> Compare["Cosine similarity against stored embedding"]
Compare --> Similarity["Return similarity score"]
```

**Diagram sources**
- [face_embedding.py:50-60](file://backend/app/services/face_embedding.py#L50-L60)
- [face_embedding.py:71-85](file://backend/app/services/face_embedding.py#L71-L85)
- [face_embedding.py:88-127](file://backend/app/services/face_embedding.py#L88-L127)
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)

**Section sources**
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [face_embedding.py:50-60](file://backend/app/services/face_embedding.py#L50-L60)
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)

### WebAuthn Stub Implementation
The WebAuthn stub is intentionally limited:

- It validates input shape.
- It validates device presence.
- It validates device binding.
- It does not verify cryptographic signatures, challenges, origins, rpIds, or replay counters.

Errors are raised as a structured exception containing:
- `code`: machine-readable error code.
- `message`: human-readable message.
- `status`: HTTP status code.

This design allows the attendance API to map WebAuthn failures directly into consistent API error responses.

**Section sources**
- [webauthn.py:1-13](file://backend/app/services/webauthn.py#L1-L13)
- [webauthn.py:16-24](file://backend/app/services/webauthn.py#L16-L24)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)

### Verification Token Minting and JWT Structure
The verification token is a short-lived JWT used to authorize the subsequent attendance scan.

#### Minting Process
- TTL defaults to `VERIFICATION_TOKEN_SECONDS` from configuration.
- Current time is used as `iat`.
- Expiration is `iat + ttl_seconds`.
- The token is signed with HS256 using `JWT_SECRET`.

#### JWT Claims
| Claim | Type | Meaning |
|---|---|---|
| `sub` | String | Student ID. |
| `method` | String | Authentication method: `"face"`, `"webauthn"`, or `"device-biometric"`. |
| `purpose` | String | Fixed value `"attendance_verification"` to prevent replay as login tokens. |
| `device_id` | String or null | Device identifier when applicable. |
| `iat` | Integer | Issued-at Unix timestamp. |
| `exp` | Integer | Expiration Unix timestamp. |

#### Verification Process
- Decode and validate the token using HS256 and the configured secret.
- Reject expired tokens with a specific expired-token error.
- Reject malformed or invalid tokens with a generic invalid-token error.
- Reject tokens whose `purpose` claim is not `"attendance_verification"`.

```mermaid
flowchart TD
MintStart["Mint Called"] --> GetTTL["Read VERIFICATION_TOKEN_SECONDS"]
GetTTL --> Now["Compute current Unix time"]
Now --> Exp["Compute exp = now + ttl"]
Exp --> Payload["Build payload: sub, method, purpose, device_id, iat, exp"]
Payload --> Sign["Sign with HS256 and JWT_SECRET"]
Sign --> Return["Return token and expires_at"]
```

**Diagram sources**
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

**Section sources**
- [verification_token.py:1-7](file://backend/app/services/verification_token.py#L1-L7)
- [verification_token.py:17-33](file://backend/app/services/verification_token.py#L17-L33)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)
- [verification_token.py:57-78](file://backend/app/services/verification_token.py#L57-L78)

### Face Enrollment Requirements
Before face verification can succeed, the student must enroll a face embedding.

#### Enrollment Endpoint
- `POST /api/v1/student/enroll-face`
- Requires an authenticated student.
- Accepts `face_image` as a base64-encoded image.
- Optionally accepts `name`.
- Stores the generated embedding in the student record.

#### Enrollment Response
- Returns the student object.
- Returns embedding metadata including provider and dimension count.
- Indicates whether the student row was newly created.

#### Enrollment Error Cases
- Missing `face_image`.
- Invalid base64 encoding.
- Undecodable image format.
- No face detected when using the real face recognition provider.

```mermaid
flowchart TD
EnrollStart["POST /student/enroll-face"] --> ValidateBody["Validate face_image present"]
ValidateBody --> |Missing| MissingField["Return missing_fields"]
ValidateBody --> Embed["Call embed_face_image"]
Embed --> Store["Store embedding in student.face_embedding"]
Store --> Commit["Commit database transaction"]
Commit --> EnrollResponse["Return student and embedding metadata"]
```

**Diagram sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [face_embedding.py:114-127](file://backend/app/services/face_embedding.py#L114-L127)

**Section sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)

### Configuration Values
Two key configuration values control identity verification behavior:

| Configuration Key | Default Value | Purpose |
|---|---:|---|
| `FACE_MATCH_THRESHOLD` | `0.85` | Minimum cosine similarity required for a face match. |
| `VERIFICATION_TOKEN_SECONDS` | `30` | Lifetime of the verification token in seconds. |

These values are read from environment variables and applied by the attendance API and verification token service.

**Section sources**
- [config.py:73-75](file://backend/app/config.py#L73-L75)
- [attendance.py:122-146](file://backend/app/api/attendance.py#L122-L146)
- [attendance.py:156-163](file://backend/app/api/attendance.py#L156-L163)
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)

## Dependency Analysis
The identity verification flow depends on several internal services and models.

```mermaid
graph LR
AttendanceAPI["attendance.py"] --> FaceEmbedding["face_embedding.py"]
AttendanceAPI --> WebAuthn["webauthn.py"]
AttendanceAPI --> VerificationToken["verification_token.py"]
StudentsAPI["students.py"] --> FaceEmbedding
StudentsAPI --> VerificationToken
FaceEmbedding --> StudentModel["student.py"]
VerificationToken --> Config["config.py"]
AttendanceAPI --> Config
```

**Diagram sources**
- [attendance.py:18-28](file://backend/app/api/attendance.py#L18-L28)
- [students.py:26-33](file://backend/app/api/students.py#L26-L33)
- [face_embedding.py:25-31](file://backend/app/services/face_embedding.py#L25-L31)
- [verification_token.py:9-14](file://backend/app/services/verification_token.py#L9-L14)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)
- [config.py:73-75](file://backend/app/config.py#L73-L75)

**Section sources**
- [attendance.py:18-28](file://backend/app/api/attendance.py#L18-L28)
- [students.py:26-33](file://backend/app/api/students.py#L26-L33)

## Performance Considerations
- Face embedding generation may involve heavy image processing and optional external libraries.
- The demo embedder is lightweight and deterministic but not biometrically secure.
- Cosine similarity computation is linear in vector length; for the real provider this operates on a fixed 128-dimensional vector.
- Verification token operations are fast JSON Web Token encode/decode operations.
- The attendance scan endpoint performs additional session, nonce, device, and blockchain checks after identity verification.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Face Verification Errors

| Error Code | Meaning | Likely Cause | Resolution |
|---|---|---|---|
| `missing_fields` | Neither face image nor WebAuthn assertion provided | Request body lacks required modality fields. | Provide either `face_image` or `webauthn_assertion` with `device_id`. |
| `invalid_face_image` | Face image could not be decoded or processed | Invalid base64, unsupported image format, or no face detected. | Submit a valid base64-encoded image with a detectable face. |
| `face_not_enrolled` | Student has no stored face embedding | Enrollment was skipped or failed. | Call `POST /api/v1/student/enroll-face` first. |
| `embedding_provider_mismatch` | Stored and candidate embeddings come from different providers | Enrollment and verification used different embedding providers. | Re-enroll the student’s face so the stored embedding matches the active provider. |
| `identity_verification_failed` | Similarity below threshold | Submitted face does not match the enrolled face well enough. | Improve image quality, lighting, and pose; adjust threshold only if appropriate. |

### Common WebAuthn Errors

| Error Code | Meaning | Likely Cause | Resolution |
|---|---|---|---|
| `invalid_webauthn_assertion` | Assertion is not a non-empty object | Malformed assertion payload. | Ensure the client sends a valid object. |
| `missing_fields` | `device_id` is missing with WebAuthn assertion | Request omitted device identifier. | Include `device_id`. |
| `device_not_bound` | Student has no registered device | Device binding was not performed. | Bind the device via the student device registration endpoint. |
| `device_mismatch` | Assertion device does not match registered device | Wrong device ID or device was rebound. | Use the correct device ID or rebinding process. |

### Token-Related Errors

| Error Code | Meaning | Likely Cause | Resolution |
|---|---|---|---|
| `verification_token_expired` | Token exceeded its short lifetime | Scan attempted after the token expired. | Re-run identity verification to obtain a new token. |
| `verification_token_invalid` | Token is malformed or cannot be verified | Corrupted, tampered, or improperly signed token. | Obtain a fresh token from the identity verification endpoint. |
| `verification_token_wrong_purpose` | Token was not issued for attendance verification | Token intended for another purpose. | Use a token minted by the identity verification flow. |

### Example Scenarios

#### Face Enrollment Requirement
A student attempts face verification without prior enrollment:
- Request: `POST /api/v1/attendance/verify-identity` with `face_image`.
- Response: `face_not_enrolled` with a message directing the client to enroll via `/api/v1/student/enroll-face`.

#### Successful Face Verification
A student submits a clear face image that matches their enrolled embedding:
- Request: `POST /api/v1/attendance/verify-identity` with `face_image`.
- Response includes:
  - `verification_token`
  - `method: "face"`
  - `similarity` above the configured threshold
  - `threshold`
  - `expires_at`
  - `expires_in`

#### Unmatched Face
A student submits an image that does not match their enrolled face:
- Request: `POST /api/v1/attendance/verify-identity` with `face_image`.
- Response: `identity_verification_failed` with `similarity` and `threshold` included for debugging.

#### Expired Verification Token
A client uses a verification token after its lifetime:
- Request: `POST /api/v1/attendance/scan` with an expired token.
- Response: `verification_token_expired` instructing the client to re-run identity verification.

**Section sources**
- [attendance.py:93-164](file://backend/app/api/attendance.py#L93-L164)
- [face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [verification_token.py:17-78](file://backend/app/services/verification_token.py#L17-L78)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)

## Conclusion
The identity verification API provides a controlled bridge between biometric proof and attendance authorization. Face verification relies on configurable embedding providers and cosine similarity thresholds, while the WebAuthn path currently validates device-bound assertions at a higher level rather than performing full cryptographic ceremony verification.

The verification token is intentionally short-lived, purpose-bound, and tied to the authenticated student’s subject claim. Clients should treat it as a temporary credential for the attendance scan endpoint and refresh it whenever it expires.

For production hardening:
- Prefer the real face recognition provider and ensure enrollment and verification use the same provider.
- Replace the WebAuthn stub with a full implementation including signature verification, challenge freshness, origin/rpId validation, and replay protection.
- Monitor similarity scores and thresholds to balance security and usability.
- Treat verification tokens as sensitive, short-lived credentials and never reuse them beyond the intended scan window.

[No sources needed since this section summarizes without analyzing specific files]