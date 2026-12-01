# Face Recognition System

<cite>
**Referenced Files in This Document**   
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [students.py](file://backend/app/api/students.py)
- [config.py](file://backend/app/config.py)
- [student.py](file://backend/app/models/student.py)
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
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
This document explains the face recognition system used for student identity verification and attendance check-in. It covers:

- The pluggable embedding provider architecture with two backends: a real biometric backend using `face_recognition` and a deterministic Pillow-based demo backend.
- Facial feature extraction, embedding generation, and cosine similarity comparison.
- The enrollment workflow that captures an image, computes an embedding, and stores it on the student record.
- Real-time verification against stored templates through a short-lived verification token.
- Frontend camera capture and integration points for batch processing.
- Performance tuning, memory considerations, accuracy thresholds, and error handling for poor lighting, partial faces, and failed enrollments.

The system is part of the backend’s zero-proxy attendance engine and integrates with device binding, verification tokens, session nonces, and blockchain locking.

## Project Structure
The face recognition functionality spans backend services, API endpoints, configuration, models, and frontend components:

- Backend service: `backend/app/services/face_embedding.py` implements provider selection, image decoding, embedding generation, and similarity comparison.
- Enrollment API: `backend/app/api/students.py` exposes `/api/v1/student/enroll-face`.
- Verification API: `backend/app/api/attendance.py` exposes `/api/v1/attendance/verify-identity` and `/api/v1/attendance/scan`.
- Configuration: `backend/app/config.py` defines `FACE_MATCH_THRESHOLD`, `FACE_EMBEDDING_PROVIDER`, and related settings.
- Student model: `backend/app/models/student.py` stores the face embedding as JSON.
- Frontend capture: `frontend/src/components/student/FaceCaptureCard.jsx` and `frontend/src/hooks/useCamera.js` provide live camera capture and base64 encoding.
- Tests: `backend/test_identity_scan.py` demonstrates synthetic face images and end-to-end enrollment/verification flows.

```mermaid
graph TB
subgraph "Frontend"
Capture["FaceCaptureCard.jsx"]
CameraHook["useCamera.js"]
end
subgraph "Backend API"
StudentsAPI["students.py<br/>enroll-face"]
AttendanceAPI["attendance.py<br/>verify-identity / scan"]
end
subgraph "Backend Services"
FaceEmbedding["face_embedding.py<br/>provider + embed + compare"]
end
subgraph "Data"
StudentModel["student.py<br/>face_embedding JSON"]
end
subgraph "Configuration"
Config["config.py<br/>thresholds + provider"]
end
Capture --> |base64 PNG| StudentsAPI
Capture --> |base64 PNG| AttendanceAPI
StudentsAPI --> FaceEmbedding
AttendanceAPI --> FaceEmbedding
FaceEmbedding --> StudentModel
StudentsAPI --> StudentModel
AttendanceAPI --> StudentModel
FaceEmbedding --> Config
AttendanceAPI --> Config
StudentsAPI --> Config
```

**Diagram sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)

**Section sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)

## Core Components
The core components are:

- Pluggable embedding provider: selects between `face_recognition` and the demo PIL embedder based on configuration and availability.
- Image decoder: accepts base64 or data-URI images and converts them to PIL images.
- Embedding generators:
  - Demo generator: grayscale 32x32, mean-centered, L2-normalized vector.
  - Real generator: 128-d dlib encodings via `face_recognition.face_encodings`.
- Similarity comparator: cosine similarity with provider/dimension validation.
- Enrollment endpoint: creates or updates the student row and persists the embedding.
- Verification endpoint: embeds the submitted face, compares it with the stored embedding, and issues a short-lived verification token when similarity meets the threshold.
- Frontend capture: uses the browser camera API to render a video stream and capture a PNG frame as base64.

Key responsibilities:

- Provider resolution avoids runtime errors when optional dependencies are missing.
- Embeddings include metadata (`provider`, `dims`, `vector`, `enrolled_at`) so mismatches can be detected during comparison.
- Thresholding is configurable per deployment environment.

**Section sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Architecture Overview
The face recognition flow consists of enrollment and verification paths:

- Enrollment path:
  - Frontend captures a photo and sends it to `/api/v1/student/enroll-face`.
  - Backend decodes the image, computes an embedding using the active provider, and stores it on the student record.
- Verification path:
  - Frontend captures a photo and sends it to `/api/v1/attendance/verify-identity`.
  - Backend computes a candidate embedding, compares it with the stored embedding, and returns a verification token if similarity meets the configured threshold.
  - The client then calls `/api/v1/attendance/scan` with the verification token, session nonce/code, and device ID to complete attendance.

```mermaid
sequenceDiagram
participant Client as "Frontend App"
participant StudentsAPI as "students.py<br/>enroll-face"
participant AttendanceAPI as "attendance.py<br/>verify-identity"
participant FaceService as "face_embedding.py"
participant DB as "Student Model"
Client->>StudentsAPI : POST enroll-face {face_image}
StudentsAPI->>FaceService : embed_face_image(face_image)
FaceService-->>StudentsAPI : embedding {provider,dims,vector,enrolled_at}
StudentsAPI->>DB : store face_embedding
StudentsAPI-->>Client : {student, embedding metadata, created}
Client->>AttendanceAPI : POST verify-identity {face_image}
AttendanceAPI->>FaceService : embed_face_image(face_image)
FaceService-->>AttendanceAPI : candidate embedding
AttendanceAPI->>DB : load stored face_embedding
AttendanceAPI->>FaceService : compare_embeddings(stored, candidate)
FaceService-->>AttendanceAPI : similarity score
AttendanceAPI-->>Client : verification_token (if similarity >= threshold)
Client->>AttendanceAPI : POST scan {verification_token, nonce/code, device_id}
AttendanceAPI-->>Client : locked attendance response
```

**Diagram sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)

## Detailed Component Analysis

### Pluggable Embedding Provider Architecture
The embedding provider is resolved per request using `FACE_EMBEDDING_PROVIDER`:

- `"auto"` prefers `face_recognition` when installed; otherwise falls back to the demo embedder.
- `"face_recognition"` requires the optional package; otherwise raises a mismatch error.
- `"demo"` forces the deterministic Pillow-based embedder.

Provider constants and behavior:

- `PROVIDER_FACE_RECOGNITION = "face_recognition"`
- `PROVIDER_DEMO = "demo-pil-32x32"`
- `_DEMO_SIZE = 32`

Error classes:

- `FaceImageError`: invalid or undecodable image.
- `NoFaceDetected`: no face found by the real provider.
- `EmbeddingMismatchError`: stored and candidate embeddings come from different providers or dimensions.

```mermaid
flowchart TD
Start(["Request"]) --> ReadConfig["Read FACE_EMBEDDING_PROVIDER"]
ReadConfig --> CheckAuto{"Is 'auto'?"}
CheckAuto --> |Yes| CheckInstalled{"face_recognition installed?"}
CheckInstalled --> |Yes| UseReal["Use PROVIDER_FACE_RECOGNITION"]
CheckInstalled --> |No| UseDemo["Use PROVIDER_DEMO"]
CheckAuto --> |No| CheckExplicit{"Is 'face_recognition' or 'demo'?"}
CheckExplicit --> |face_recognition| ValidatePackage{"face_recognition available?"}
ValidatePackage --> |No| RaiseMismatch["Raise EmbeddingMismatchError"]
ValidatePackage --> |Yes| UseReal
CheckExplicit --> |demo| UseDemo
UseReal --> End(["Active provider selected"])
UseDemo --> End
```

**Diagram sources**
- [face_embedding.py:50-60](file://backend/app/services/face_embedding.py#L50-L60)

**Section sources**
- [face_embedding.py:28-60](file://backend/app/services/face_embedding.py#L28-L60)
- [config.py:80-82](file://backend/app/config.py#L80-L82)

### Facial Feature Extraction Algorithms
Two algorithms are implemented:

- Demo algorithm:
  - Converts the image to grayscale.
  - Resizes to 32x32 pixels.
  - Normalizes pixel values to `[0, 1]`.
  - Mean-centers the flattened vector to remove DC brightness.
  - L2-normalizes the vector.
- Real algorithm:
  - Converts the image to RGB.
  - Uses `face_recognition.face_encodings` to produce a 128-d vector.
  - Raises `NoFaceDetected` if no face is found.
  - L2-normalizes the resulting vector.

Both algorithms return normalized vectors suitable for cosine similarity.

```mermaid
flowchart TD
Input["PIL Image"] --> Branch{"Active provider"}
Branch --> |Demo| Gray["Convert to grayscale"]
Gray --> Resize["Resize to 32x32"]
Resize --> Flatten["Flatten pixels to [0,1]"]
Flatten --> MeanCenter["Mean-center"]
MeanCenter --> NormalizeDemo["L2-normalize"]
NormalizeDemo --> DemoVector["Demo embedding vector"]
Branch --> |Real| RGB["Convert to RGB"]
RGB --> Encodings["face_recognition.face_encodings()"]
Encodings --> HasFace{"Face detected?"}
HasFace --> |No| NoFace["Raise NoFaceDetected"]
HasFace --> |Yes| NormalizeReal["L2-normalize"]
NormalizeReal --> RealVector["Real 128-d embedding vector"]
```

**Diagram sources**
- [face_embedding.py:88-111](file://backend/app/services/face_embedding.py#L88-L111)

**Section sources**
- [face_embedding.py:88-111](file://backend/app/services/face_embedding.py#L88-L111)

### Embedding Generation Process
The public entry point `embed_face_image(image_b64)` performs:

1. Decoding:
   - Accepts base64 or data-URI strings.
   - Strips the data-URI prefix if present.
   - Decodes bytes and loads into a PIL image.
   - Raises `FaceImageError` for invalid base64 or undecodable images.
2. Provider selection:
   - Calls `active_provider()` to determine which embedder to use.
3. Vector computation:
   - Calls `_face_recognition_vector` or `_demo_vector`.
4. Metadata assembly:
   - Returns `{provider, dims, vector, enrolled_at}`.

```mermaid
flowchart TD
Start(["embed_face_image"]) --> Decode["_decode_base64_image"]
Decode --> Provider["active_provider()"]
Provider --> Select{"Provider type"}
Select --> |face_recognition| ComputeReal["_face_recognition_vector"]
Select --> |demo| ComputeDemo["_demo_vector"]
ComputeReal --> Assemble["Assemble embedding dict"]
ComputeDemo --> Assemble
Assemble --> Return(["Return embedding"])
```

**Diagram sources**
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)

**Section sources**
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)

### Similarity Comparison Methods
Similarity is computed using cosine similarity:

- `cosine_similarity(a, b)` computes dot product divided by norms.
- If either norm is zero, similarity is defined as `0.0`.
- `compare_embeddings(stored, candidate)` validates provider and dimension compatibility before computing similarity.
- Mismatched providers raise `EmbeddingMismatchError`, requiring re-enrollment.

```mermaid
flowchart TD
Start(["compare_embeddings"]) --> CheckMeta{"Provider and dims match?"}
CheckMeta --> |No| RaiseMismatch["Raise EmbeddingMismatchError"]
CheckMeta --> |Yes| Cosine["cosine_similarity(vector_a, vector_b)"]
Cosine --> ZeroNorm{"Any zero norm?"}
ZeroNorm --> |Yes| ReturnZero["Return 0.0"]
ZeroNorm --> |No| ReturnScore["Return similarity score"]
```

**Diagram sources**
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)

**Section sources**
- [face_embedding.py:130-152](file://backend/app/services/face_embedding.py#L130-L152)

### Enrollment Workflow
The enrollment endpoint `/api/v1/student/enroll-face`:

- Requires authentication with role `STUDENT`.
- Validates presence of `face_image`.
- Computes the embedding via `embed_face_image`.
- Creates or updates the student row.
- Stores the full embedding dictionary in `Student.face_embedding`.
- Returns student metadata and embedding provider info.

```mermaid
sequenceDiagram
participant Client as "Frontend"
participant StudentsAPI as "students.py"
participant FaceService as "face_embedding.py"
participant DB as "Student Model"
Client->>StudentsAPI : POST /api/v1/student/enroll-face {face_image, name?}
StudentsAPI->>FaceService : embed_face_image(face_image)
FaceService-->>StudentsAPI : embedding
StudentsAPI->>DB : get/create Student
StudentsAPI->>DB : update face_embedding
StudentsAPI-->>Client : {student, embedding.provider, embedding.dims, created}
```

**Diagram sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [face_embedding.py:114-127](file://backend/app/services/face_embedding.py#L114-L127)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)

**Section sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [face_embedding.py:114-127](file://backend/app/services/face_embedding.py#L114-L127)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)

### Real-Time Verification Against Stored Templates
The verification endpoint `/api/v1/attendance/verify-identity`:

- Requires authentication with role `STUDENT`.
- Accepts either `face_image` or a WebAuthn stub assertion.
- For face modality:
  - Computes candidate embedding.
  - Loads stored embedding from the student record.
  - Compares embeddings.
  - Checks similarity against `FACE_MATCH_THRESHOLD`.
  - Issues a short-lived verification token on success.

```mermaid
sequenceDiagram
participant Client as "Frontend"
participant AttendanceAPI as "attendance.py"
participant FaceService as "face_embedding.py"
participant DB as "Student Model"
Client->>AttendanceAPI : POST /api/v1/attendance/verify-identity {face_image}
AttendanceAPI->>FaceService : embed_face_image(face_image)
FaceService-->>AttendanceAPI : candidate embedding
AttendanceAPI->>DB : load student.face_embedding
AttendanceAPI->>FaceService : compare_embeddings(stored, candidate)
FaceService-->>AttendanceAPI : similarity
AttendanceAPI->>AttendanceAPI : similarity >= FACE_MATCH_THRESHOLD?
AttendanceAPI-->>Client : verification_token + method + expires_in
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

### Implementation Examples

#### Face Capture from Camera Feeds
The frontend component `FaceCaptureCard.jsx` provides:

- A live `<video>` element bound to the user-facing camera.
- A hidden `<canvas>` used to draw the current video frame.
- A capture button that exports the canvas as a PNG data URL.
- Error handling for camera unavailability and retry logic.

The `useCamera.js` hook manages:

- MediaDevices permission checks.
- Stream acquisition and attachment to the video element.
- Cleanup on unmount.
- Status states: `starting`, `ready`, `error`.

```mermaid
flowchart TD
Init["Initialize useCamera"] --> CheckAPI{"navigator.mediaDevices available?"}
CheckAPI --> |No| ShowError["Set status='error'"]
CheckAPI --> |Yes| GetUserMedia["getUserMedia({video:true})"]
GetUserMedia --> AttachStream["Attach stream to <video>"]
AttachStream --> Ready["status='ready'"]
Ready --> Capture["Draw video frame to canvas"]
Capture --> ToDataURL["canvas.toDataURL('image/png')"]
ToDataURL --> Send["Send base64 to backend"]
```

**Diagram sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)

**Section sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)

#### Batch Processing of Existing Images
Batch processing is not exposed as a dedicated API endpoint in the analyzed code. However, the same embedding pipeline can be reused:

- Convert existing images to base64 or data-URI format.
- Call `embed_face_image` directly or reuse the enrollment endpoint for each image.
- Store returned embeddings in bulk via database operations.

For testing, `backend/test_identity_scan.py` demonstrates generating synthetic PNG images and converting them to data URIs, which illustrates how batch inputs can be prepared.

**Section sources**
- [face_embedding.py:71-127](file://backend/app/services/face_embedding.py#L71-L127)
- [test_identity_scan.py:67-102](file://backend/test_identity_scan.py#L67-L102)

#### Real-Time Verification Against Stored Templates
The real-time verification flow is implemented in `/api/v1/attendance/verify-identity`:

- Client captures a frame and sends it as base64.
- Server computes candidate embedding and compares it with the stored template.
- If similarity meets the threshold, a verification token is issued.
- The client then proceeds to `/api/v1/attendance/scan` with the token and session nonce/code.

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)

## Dependency Analysis
The face recognition system has clear boundaries:

- Frontend depends on browser APIs for camera access and base64 encoding.
- Backend APIs depend on the embedding service for image processing and comparison.
- The embedding service depends on optional external libraries (`face_recognition`, `numpy`) and standard libraries (`PIL`).
- Configuration controls provider selection and matching thresholds.

```mermaid
graph TB
FE["Frontend<br/>FaceCaptureCard.jsx + useCamera.js"] --> API_STUDENTS["students.py"]
FE --> API_ATTENDANCE["attendance.py"]
API_STUDENTS --> SVC_FACE["face_embedding.py"]
API_ATTENDANCE --> SVC_FACE
SVC_FACE --> EXTERNAL_REAL["face_recognition (optional)"]
SVC_FACE --> EXTERNAL_NUMPY["numpy (optional)"]
SVC_FACE --> PIL["PIL"]
API_STUDENTS --> MODEL_STUDENT["student.py"]
API_ATTENDANCE --> MODEL_STUDENT
SVC_FACE --> CONFIG["config.py"]
```

**Diagram sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:28-60](file://backend/app/services/face_embedding.py#L28-L60)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

**Section sources**
- [face_embedding.py:28-60](file://backend/app/services/face_embedding.py#L28-L60)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Performance Considerations
- Provider choice affects performance and accuracy:
  - The demo embedder is lightweight and deterministic but not biometrically secure.
  - The real embedder uses `face_recognition` and `numpy`, which may introduce CPU overhead and dependency constraints.
- Image preprocessing:
  - The demo embedder resizes to 32x32 and flattens pixels, which is fast but low-resolution.
  - The real embedder relies on dlib face detection and encoding, which is more computationally intensive.
- Memory management:
  - Base64 decoding and PIL image loading occur per request.
  - Large images increase memory usage; consider resizing or downsampling at the client side before sending.
- Accuracy tuning:
  - `FACE_MATCH_THRESHOLD` defaults to `0.85` for the demo embedder.
  - The documentation recommends approximately `0.6` for the real 128-d encodings.
- Scalability:
  - Cosine similarity is computed per verification request.
  - For large-scale databases, consider indexing strategies or approximate nearest neighbor search if comparing against many stored embeddings.
  - Current implementation compares one candidate against one stored embedding per student.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their handling:

- Invalid or undecodable images:
  - Raised as `FaceImageError` with messages indicating invalid base64 or undecodable image content.
  - Frontend should validate image format and size before submission.
- No face detected:
  - Raised as `NoFaceDetected` when the real provider finds no face.
  - Causes: poor lighting, partial face, wrong angle, or low-quality image.
  - Mitigation: improve lighting, ensure full face visibility, retry capture.
- Provider mismatch:
  - Raised as `EmbeddingMismatchError` when stored and candidate embeddings differ in provider or dimensions.
  - Requires re-enrollment with the active provider.
- Identity verification failed:
  - Occurs when similarity is below `FACE_MATCH_THRESHOLD`.
  - Adjust threshold based on deployment and provider.
- Enrollment failures:
  - Missing `face_image` field returns a clear error.
  - Ensure the frontend always sends a valid base64 image.

Operational tips:

- Verify `FACE_EMBEDDING_PROVIDER` matches the installed dependencies.
- Confirm `FACE_MATCH_THRESHOLD` aligns with the chosen provider.
- Log similarity scores and thresholds for debugging verification outcomes.
- Use test utilities like `backend/test_identity_scan.py` to generate synthetic images and validate flows.

**Section sources**
- [face_embedding.py:38-60](file://backend/app/services/face_embedding.py#L38-L60)
- [face_embedding.py:71-111](file://backend/app/services/face_embedding.py#L71-L111)
- [face_embedding.py:140-152](file://backend/app/services/face_embedding.py#L140-L152)
- [attendance.py:106-136](file://backend/app/api/attendance.py#L106-L136)
- [students.py:90-100](file://backend/app/api/students.py#L90-L100)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Conclusion
The face recognition system provides a flexible, pluggable architecture supporting both a lightweight demo embedder and a real biometric backend. Enrollment and verification workflows are clearly separated, with robust error handling for image quality, provider compatibility, and threshold-based decisions. The frontend integrates seamlessly with browser camera APIs to capture frames and send them to the backend. For production deployments, careful tuning of `FACE_MATCH_THRESHOLD`, provider selection, and image preprocessing is essential to balance accuracy, performance, and reliability.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Configuration Reference
- `FACE_MATCH_THRESHOLD`: Default `0.85`; recommended ~`0.6` for real 128-d encodings.
- `FACE_EMBEDDING_PROVIDER`: `"auto"`, `"demo"`, or `"face_recognition"`.
- `VERIFICATION_TOKEN_SECONDS`: Lifetime of the short-lived verification token.

**Section sources**
- [config.py:70-82](file://backend/app/config.py#L70-L82)

### Data Model Reference
- `Student.face_embedding`: JSON field storing `{provider, dims, vector, enrolled_at}`.
- `Student.to_dict`: Exposes safe metadata without raw embeddings.

**Section sources**
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)