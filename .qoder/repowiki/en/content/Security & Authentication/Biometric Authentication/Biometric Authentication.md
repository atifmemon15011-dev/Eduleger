# Biometric Authentication

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [webauthn.py](file://backend/app/services/webauthn.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [students.py](file://backend/app/api/students.py)
- [student.py](file://backend/app/models/student.py)
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
- [camera.js](file://frontend/src/lib/camera.js)
</cite>

## Table of Contents
1. Introduction
2. Project Structure
3. Core Components
4. Architecture Overview
5. Detailed Component Analysis
6. Dependency Analysis
7. Performance Considerations
8. Troubleshooting Guide
9. Conclusion

## Introduction
This document explains the biometric authentication system that enables secure, device-bound student check-in for zero-proxy attendance. It covers:
- Face recognition with pluggable embedding providers (demo and face_recognition).
- Facial feature extraction and comparison algorithms.
- Enrollment workflows and template management.
- WebAuthn support for hardware-backed authentication and device credential management.
- Verification tokens for identity confirmation and device binding mechanisms.
- Cross-platform compatibility considerations between web and mobile clients.
- Privacy and security measures for sensitive biometric data.
- Error handling for biometric failures and performance optimization for real-time face recognition.

The MVP integrates a Flask backend API, React frontend components, and optional mobile flows. The system issues short-lived verification tokens after successful identity checks and uses those tokens to perform attendance scans against rotating session nonces and on-chain locks.

**Section sources**
- [README.md:10-18](file://README.md#L10-L18)
- [README.md:175-244](file://README.md#L175-L244)

## Project Structure
The biometric authentication spans backend services, API endpoints, models, and frontend capture components:
- Backend services implement face embeddings, WebAuthn stubs, device credentials, and verification tokens.
- API endpoints expose enrollment, device registration, identity verification, and attendance scanning.
- Models store student records, device bindings, and biometric templates.
- Frontend provides camera capture and error messaging for face enrollment and verification.

```mermaid
graph TB
subgraph "Frontend"
FFC["FaceCaptureCard.jsx"]
CAM["camera.js"]
end
subgraph "Backend API"
AAPI["attendance.py<br/>verify-identity / scan"]
SAPI["students.py<br/>enroll-face / register-device / device flows"]
end
subgraph "Backend Services"
FE["face_embedding.py"]
WA["webauthn.py"]
DC["device_credential.py"]
VT["verification_token.py"]
end
subgraph "Models"
SM["student.py"]
end
FFC --> AAPI
CAM --> FFC
AAPI --> FE
AAPI --> WA
AAPI --> VT
SAPI --> FE
SAPI --> DC
SAPI --> VT
AAPI --> SM
SAPI --> SM
```

**Diagram sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

**Section sources**
- [README.md:20-29](file://README.md#L20-L29)
- [README.md:93-118](file://README.md#L93-L118)

## Core Components
- Face embedding provider chain: selects the active provider based on configuration and environment, supports demo and face_recognition backends, and computes normalized vectors for cosine similarity.
- WebAuthn assertion verifier: validates device binding and assertion structure; full cryptographic verification is future work.
- Device credential service: generates secrets, issues single-use challenges, and verifies HMAC responses using Redis or in-memory fallback.
- Verification token service: mints and validates short-lived JWTs for attendance verification with purpose scoping.
- Student model: stores device binding, device secret, and biometric embeddings.

Key responsibilities:
- Face enrollment and comparison are isolated in the embedding service.
- Device-bound biometrics use challenge-response with HMAC-SHA256.
- Verification tokens bind method type and device context for subsequent scans.

**Section sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

## Architecture Overview
The biometric authentication flow has two primary paths:
- Face path: client captures a photo, server embeds it, compares with stored embedding, and mints a verification token.
- Device-biometric path: client obtains a challenge, computes an HMAC response using a device-secret released by the OS prompt, server verifies and mints a verification token.

Both paths converge at the attendance scan endpoint, which validates the token, session nonce/code, device binding, and on-chain lock before recording attendance.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant API as "attendance.py verify-identity"
participant Embed as "face_embedding.py"
participant WA as "webauthn.py"
participant DC as "device_credential.py"
participant VT as "verification_token.py"
Note over Client,VT : Face Path
Client->>API : POST verify-identity {face_image}
API->>Embed : embed_face_image()
Embed-->>API : candidate embedding
API->>API : compare_embeddings(stored, candidate)
API->>VT : mint(student_id, "face")
VT-->>API : verification_token
API-->>Client : {verification_token, method : "face"}
Note over Client,VT : Device-Biometric Path
Client->>DC : GET /students/identity/challenge
DC-->>Client : {challenge, expires_in}
Client->>Client : compute HMAC(secret, challenge + " : " + device_id)
Client->>API : POST verify-identity {device_id, webauthn_assertion}
API->>WA : verify_assertion(student, device_id, assertion)
WA-->>API : ok
API->>VT : mint(student_id, "webauthn", device_id)
VT-->>API : verification_token
API-->>Client : {verification_token, method : "webauthn"}
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [device_credential.py:151-204](file://backend/app/services/device_credential.py#L151-L204)
- [verification_token.py:35-79](file://backend/app/services/verification_token.py#L35-L79)

## Detailed Component Analysis

### Face Recognition and Embedding Providers
The face embedding service implements a provider chain:
- Provider selection: resolves configured provider ("auto", "demo", "face_recognition"), preferring the real provider when available.
- Image decoding: decodes base64 or data-URI images into PIL images.
- Demo vector: deterministic grayscale 32x32 mean-centered unit-norm vector.
- Real vector: dlib-based 128-d encodings via face_recognition library.
- Comparison: cosine similarity with provider/dims validation to prevent cross-provider mismatches.

Complexity:
- Vector normalization: O(n).
- Cosine similarity: O(n).
- Image processing: depends on image size; demo resizes to 32x32 for efficiency.

Error handling:
- Invalid base64 or undecodable images raise FaceImageError.
- No face detected raises NoFaceDetected.
- Provider mismatch raises EmbeddingMismatchError.

Optimization opportunities:
- Cache provider availability per process.
- Pre-normalize stored embeddings once during enrollment.
- Use GPU acceleration for face_recognition where supported.

```mermaid
flowchart TD
Start(["embed_face_image(image_b64)"]) --> Decode["Decode base64/data-URI to PIL image"]
Decode --> Provider{"Active provider?"}
Provider --> |face_recognition| RealVec["_face_recognition_vector()"]
Provider --> |demo| DemoVec["_demo_vector()"]
RealVec --> Normalize["Normalize vector"]
DemoVec --> Normalize
Normalize --> Build["Build embedding dict {provider, dims, vector, enrolled_at}"]
Build --> End(["Return embedding"])
```

**Diagram sources**
- [face_embedding.py:50-61](file://backend/app/services/face_embedding.py#L50-L61)
- [face_embedding.py:71-85](file://backend/app/services/face_embedding.py#L71-L85)
- [face_embedding.py:88-111](file://backend/app/services/face_embedding.py#L88-L111)
- [face_embedding.py:114-127](file://backend/app/services/face_embedding.py#L114-L127)

**Section sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)

### Enrollment Process and Template Management
Enrollment workflow:
- Client sends a base64-encoded face image to the enrollment endpoint.
- Server embeds the image using the active provider and persists the embedding in the student record.
- Response includes embedding metadata (provider, dimensions) without exposing raw vectors.

Template storage:
- Student.face_embedding stores JSON dicts with provider, dims, vector, and enrollment timestamp.
- Periocular embedding field reserved for anti-spoofing.

Security considerations:
- Raw vectors are never exposed via APIs.
- Provider consistency enforced during comparison to avoid cross-provider attacks.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant StudentsAPI as "students.py enroll-face"
participant Embed as "face_embedding.py"
participant DB as "Student Model"
Client->>StudentsAPI : POST /student/enroll-face {face_image}
StudentsAPI->>Embed : embed_face_image(face_image)
Embed-->>StudentsAPI : embedding {provider, dims, vector, enrolled_at}
StudentsAPI->>DB : persist student.face_embedding
StudentsAPI-->>Client : {student, embedding : {provider,dims}, created}
```

**Diagram sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [face_embedding.py:114-127](file://backend/app/services/face_embedding.py#L114-L127)
- [student.py:38-42](file://backend/app/models/student.py#L38-L42)

**Section sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

### WebAuthn Support and Device Credential Management
WebAuthn stub:
- Validates assertion payload and device binding.
- Ensures student has a registered device and device_id matches.
- Full signature verification and challenge freshness are future work.

Device credential service:
- Generates 32-byte secrets returned only once to the app.
- Issues single-use challenges with TTL, stored in Redis or in-memory fallback.
- Verifies HMAC-SHA256(secret, challenge + ":" + device_id) using constant-time comparison.

Cross-platform considerations:
- On mobile, the OS prompt releases the secret only after biometric success.
- On web, device_id is generated client-side and bound to the student account.

```mermaid
classDiagram
class DeviceCredentialService {
+generate_secret() string
+issue_challenge(student_id) tuple
+consume_challenge(student_id, challenge) string
+expected_response(secret, challenge, device_id) string
+response_matches(secret, challenge, device_id, submitted) bool
}
class WebAuthnVerifier {
+verify_assertion(student, device_id, assertion) void
}
class VerificationTokenService {
+mint(student_id, method, device_id, ttl_seconds) tuple
+verify(token) dict
}
DeviceCredentialService --> VerificationTokenService : "used by device-biometric flow"
WebAuthnVerifier --> VerificationTokenService : "used by webauthn flow"
```

**Diagram sources**
- [device_credential.py:120-148](file://backend/app/services/device_credential.py#L120-L148)
- [device_credential.py:151-204](file://backend/app/services/device_credential.py#L151-L204)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:35-79](file://backend/app/services/verification_token.py#L35-L79)

**Section sources**
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)

### Verification Token System
Verification tokens:
- Short-lived JWTs minted after successful face or device-biometric verification.
- Include claims: subject (student_id), method ("face", "webauthn", "device-biometric"), purpose ("attendance_verification"), device_id, iat, exp.
- Enforced purpose prevents replay as login tokens.

Validation:
- Decodes and verifies HS256 signature.
- Checks expiration and purpose claim.
- Raises specific errors for expired or invalid tokens.

```mermaid
flowchart TD
MintStart(["mint(student_id, method, device_id, ttl_seconds)"]) --> Now["Compute now and expires_at"]
Now --> Claims["Build claims {sub, method, purpose, device_id, iat, exp}"]
Claims --> Encode["Encode JWT with HS256"]
Encode --> Return(["Return (token, expires_at)"])
VerifyStart(["verify(token)"]) --> Decode["Decode JWT"]
Decode --> CheckPurpose{"purpose == 'attendance_verification'?"}
CheckPurpose --> |No| WrongPurpose["Raise VerificationTokenError(wrong_purpose)"]
CheckPurpose --> |Yes| ReturnClaims["Return claims"]
```

**Diagram sources**
- [verification_token.py:35-54](file://backend/app/services/verification_token.py#L35-L54)
- [verification_token.py:57-79](file://backend/app/services/verification_token.py#L57-L79)

**Section sources**
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)

### Identity Verification Endpoint
The verify-identity endpoint supports both face and WebAuthn paths:
- Face path: embeds image, compares with stored embedding, checks threshold, mints token.
- WebAuthn path: validates assertion and device binding, mints token.

Error handling:
- Missing fields, invalid face image, no enrollment, provider mismatch, low similarity, WebAuthn errors.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant API as "attendance.py verify-identity"
participant Embed as "face_embedding.py"
participant WA as "webauthn.py"
participant VT as "verification_token.py"
Client->>API : POST verify-identity {face_image OR webauthn_assertion}
alt Face Path
API->>Embed : embed_face_image()
Embed-->>API : candidate
API->>API : compare_embeddings(stored, candidate)
API->>VT : mint("face")
VT-->>API : token
API-->>Client : {verification_token, method : "face"}
else WebAuthn Path
API->>WA : verify_assertion()
WA-->>API : ok
API->>VT : mint("webauthn", device_id)
VT-->>API : token
API-->>Client : {verification_token, method : "webauthn"}
end
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-153](file://backend/app/services/face_embedding.py#L114-L153)
- [webauthn.py:26-58](file://backend/app/services/webauthn.py#L26-L58)
- [verification_token.py:35-79](file://backend/app/services/verification_token.py#L35-L79)

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

### Attendance Scan Endpoint
The scan endpoint enforces a fixed order of checks:
- (a) verification_token validity and student match.
- (b) session existence/activity, nonce/code match, and expiration.
- (c) device binding match.
- (d) on-chain lock status and transaction submission.

Error handling:
- Specific codes for each check failure (e.g., verification_token_invalid, session_not_found, device_mismatch, attendance_already_locked).

```mermaid
flowchart TD
Start(["scan(request)"]) --> Parse["Parse body fields"]
Parse --> ValidateFields{"Required fields present?"}
ValidateFields --> |No| ErrMissing["Return missing_fields"]
ValidateFields --> |Yes| VerifyToken["verify(verification_token)"]
VerifyToken --> TokenOK{"Token valid and student match?"}
TokenOK --> |No| ErrToken["Return verification_token error"]
TokenOK --> ResolveSession["Resolve session (nonce or code)"]
ResolveSession --> SessionOK{"Session exists, active, nonce/code valid?"}
SessionOK --> |No| ErrSession["Return session_nonce/session error"]
SessionOK --> DeviceCheck["Validate device_id matches student"]
DeviceCheck --> DeviceOK{"Device bound and matches?"}
DeviceOK --> |No| ErrDevice["Return device_match error"]
DeviceOK --> OnChain["Check on-chain lock and submit lockAttendance()"]
OnChain --> Mirror["Mirror locally and emit live update"]
Mirror --> End(["Return locked result"])
```

**Diagram sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)

**Section sources**
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)

### Frontend Face Capture Workflow
The React component provides a live camera preview and captures frames for enrollment and verification:
- Uses a camera hook to manage stream lifecycle and errors.
- Draws video frame to canvas and converts to PNG data URL.
- Displays user-friendly error messages for permission, hardware, and concurrency issues.

```mermaid
sequenceDiagram
participant UI as "FaceCaptureCard.jsx"
participant CameraHook as "useCamera()"
participant Canvas as "HTMLCanvas"
participant API as "attendance.py verify-identity"
UI->>CameraHook : initialize("user")
CameraHook-->>UI : status "starting" -> "ready"
UI->>Canvas : drawImage(video)
UI->>UI : canvas.toDataURL("image/png")
UI->>API : POST verify-identity {face_image}
API-->>UI : {verification_token, method}
```

**Diagram sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

**Section sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)

## Dependency Analysis
Component relationships:
- attendance.py depends on face_embedding.py, webauthn.py, verification_token.py, and student model.
- students.py depends on face_embedding.py, device_credential.py, verification_token.py, and student model.
- device_credential.py may depend on Redis for distributed challenge storage.
- Frontend components depend on camera utilities and call backend APIs.

Potential coupling:
- Strong coupling between attendance.py and verification_token.py for token issuance and consumption.
- Face embedding provider abstraction isolates backend dependencies.

External integrations:
- Optional face_recognition library for real embeddings.
- Redis for challenge distribution.
- Blockchain for attendance locking.

```mermaid
graph LR
AAPI["attendance.py"] --> FE["face_embedding.py"]
AAPI --> WA["webauthn.py"]
AAPI --> VT["verification_token.py"]
SAPI["students.py"] --> FE
SAPI --> DC["device_credential.py"]
SAPI --> VT
AAPI --> SM["student.py"]
SAPI --> SM
DC --> Redis["Redis (optional)"]
```

**Diagram sources**
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [students.py:1-367](file://backend/app/api/students.py#L1-L367)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [webauthn.py:1-58](file://backend/app/services/webauthn.py#L1-L58)
- [device_credential.py:1-204](file://backend/app/services/device_credential.py#L1-L204)
- [verification_token.py:1-79](file://backend/app/services/verification_token.py#L1-L79)
- [student.py:1-54](file://backend/app/models/student.py#L1-L54)

**Section sources**
- [README.md:175-244](file://README.md#L175-L244)

## Performance Considerations
- Face embedding: prefer face_recognition for accuracy; ensure Python version compatibility and consider GPU acceleration if available.
- Demo embedder: fast but not biometric-grade; suitable for development and testing.
- Challenge storage: Redis improves scalability across processes; fallback to in-memory for single-process demos.
- Token lifetime: keep VERIFICATION_TOKEN_SECONDS short to limit replay windows.
- Threshold tuning: adjust FACE_MATCH_THRESHOLD based on provider (higher for demo, lower for face_recognition).
- Image preprocessing: minimize resolution and avoid unnecessary conversions to reduce CPU usage.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid face image: ensure base64 encoding and valid image format; handle FaceImageError.
- No face detected: re-capture with better lighting and alignment; handle NoFaceDetected.
- Provider mismatch: re-enroll face if switching providers; handle EmbeddingMismatchError.
- Low similarity score: adjust threshold or improve capture quality.
- WebAuthn assertion errors: validate device binding and assertion structure; handle WebAuthnError.
- Challenge expired or used: request a new challenge; handle CHALLENGE_EXPIRED/CHALLENGE_USED.
- Bad HMAC response: ensure correct secret and message construction; handle bad_response.
- Verification token expired: re-run identity verification; handle VerificationTokenExpired.
- Session nonce mismatch: rescan QR or refresh projector; handle nonce_mismatch/nonce_expired.
- Device mismatch: ensure device_id matches registered device; handle device_mismatch.
- Attendance already locked: cannot resubmit; handle attendance_already_locked.

**Section sources**
- [face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)
- [webauthn.py:16-58](file://backend/app/services/webauthn.py#L16-L58)
- [device_credential.py:171-204](file://backend/app/services/device_credential.py#L171-L204)
- [verification_token.py:17-79](file://backend/app/services/verification_token.py#L17-L79)
- [attendance.py:106-164](file://backend/app/api/attendance.py#L106-L164)
- [attendance.py:229-350](file://backend/app/api/attendance.py#L229-L350)

## Conclusion
The biometric authentication system provides a robust foundation for secure attendance verification through face recognition and device-bound biometrics. It leverages pluggable embedding providers, strict verification token scoping, and device binding to mitigate replay and spoofing risks. While the current implementation includes a demo embedder and a WebAuthn stub, the architecture supports future enhancements such as full cryptographic verification, anti-spoofing measures, and optimized performance for real-time recognition. Proper error handling, privacy safeguards, and clear troubleshooting guidance ensure reliable operation across platforms.

[No sources needed since this section summarizes without analyzing specific files]