# Face Capture & Biometric Enrollment

<cite>
**Referenced Files in This Document**
- [FaceCaptureCard.jsx](file://frontend/src/components/student/FaceCaptureCard.jsx)
- [useCamera.js](file://frontend/src/hooks/useCamera.js)
- [camera.js](file://frontend/src/lib/camera.js)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [students.py](file://backend/app/api/students.py)
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [student.py](file://backend/app/models/student.py)
- [config.py](file://backend/app/config.py)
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
9. [Privacy, Security, and Compliance](#privacy-security-and-compliance)
10. [Conclusion](#conclusion)

## Introduction
This document explains the face capture and biometric enrollment system used by the student attendance flow. It covers:
- The React `FaceCaptureCard` component and its camera stream lifecycle.
- Frontend image capture and conversion to a base64 data URL.
- Backend face embedding generation using an optional real face recognition provider or a deterministic demo embedder.
- Storage of the embedding in the student record.
- Identity verification against the stored embedding during attendance marking.
- Enrollment workflow, retry behavior, error handling, and configuration for thresholds and providers.

The system is designed so that a student can capture a photo, optionally enroll a face template if none exists, verify identity, scan a live session code, and lock attendance on-chain.

## Project Structure
The relevant parts of the repository are split between the frontend React application and the backend Flask API:

```mermaid
graph TB
subgraph "Frontend"
FSC["FaceCaptureCard.jsx"]
UC["useCamera.js"]
FC["camera.js"]
SP["StudentPage.jsx"]
end
subgraph "Backend"
STU_API["students.py"]
ATT_API["attendance.py"]
FE["face_embedding.py"]
STU_MODEL["student.py"]
CFG["config.py"]
end
SP --> FSC
FSC --> UC
FSC --> FC
SP --> STU_API
SP --> ATT_API
STU_API --> FE
ATT_API --> FE
STU_API --> STU_MODEL
FE --> CFG
```

**Diagram sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

**Section sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Core Components
- **FaceCaptureCard**: Renders a live user-facing camera preview, captures a frame into an offscreen canvas, converts it to a PNG data URL, and calls the parent’s `onCapture` callback.
- **useCamera hook**: Manages browser camera access via `getUserMedia`, sets up the video element, handles permission and hardware errors, exposes a `retry()` function, and stops tracks on cleanup.
- **camera.js**: Converts raw `getUserMedia` errors into human-readable messages for UI banners.
- **StudentPage**: Orchestrates the full attendance flow, including device registration, face capture, identity verification, QR/code scanning, and enrollment fallback when no face template exists.
- **Backend `/student/enroll-face`**: Accepts a base64 image, generates a face embedding, creates or updates the student row, and stores the embedding.
- **Backend `/attendance/verify-identity`**: Computes a candidate embedding from the submitted image, compares it with the stored embedding, and returns a short-lived verification token when similarity meets the configured threshold.
- **face_embedding service**: Provides provider selection, base64 decoding, vector normalization, cosine similarity, and comparison logic.
- **Student model**: Holds the JSON face embedding alongside other identity fields.
- **Configuration**: Controls the face match threshold, verification token lifetime, and embedding provider selection.

**Section sources**
- [FaceCaptureCard.jsx:12-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L12-L24)
- [useCamera.js:8-67](file://frontend/src/hooks/useCamera.js#L8-L67)
- [camera.js:2-15](file://frontend/src/lib/camera.js#L2-L15)
- [StudentPage.jsx:126-218](file://frontend/src/pages/StudentPage.jsx#L126-L218)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:50-153](file://backend/app/services/face_embedding.py#L50-L153)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Architecture Overview
The enrollment and verification architecture connects the browser camera to a backend embedding pipeline and database storage.

```mermaid
sequenceDiagram
participant User as "Student"
participant Browser as "Browser Camera"
participant Page as "StudentPage.jsx"
participant Card as "FaceCaptureCard.jsx"
participant Hook as "useCamera.js"
participant API as "Flask API"
participant Embed as "face_embedding.py"
participant DB as "Student Model / Database"
User->>Card : Tap "Capture Photo"
Card->>Hook : Start camera stream
Hook-->>Browser : getUserMedia(video)
Browser-->>Hook : Video stream
Hook-->>Card : Status "ready"
Card->>Card : Draw current frame to canvas
Card->>Page : onCapture(dataURL)
Page->>API : POST /attendance/verify-identity {student_id, face_image}
API->>Embed : embed_face_image(face_image)
Embed->>Embed : Decode base64<br/>Select provider<br/>Normalize vector
Embed-->>API : Candidate embedding
API->>DB : Read stored face_embedding
DB-->>API : Stored embedding
API->>Embed : compare_embeddings(stored, candidate)
Embed-->>API : Cosine similarity
alt Similarity >= threshold
API-->>Page : Verification token
Page->>API : POST /attendance/scan with token
API-->>Page : Attendance locked
else Similarity < threshold or no enrollment
API-->>Page : Error with enrollment hint
Page->>API : POST /student/enroll-face {name, face_image}
API->>Embed : embed_face_image(face_image)
Embed-->>API : New embedding
API->>DB : Store embedding
DB-->>API : Success
API-->>Page : Enrollment response
Page->>API : Retry verify-identity
end
```

**Diagram sources**
- [FaceCaptureCard.jsx:16-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L16-L24)
- [useCamera.js:28-47](file://frontend/src/hooks/useCamera.js#L28-L47)
- [StudentPage.jsx:126-218](file://frontend/src/pages/StudentPage.jsx#L126-L218)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:71-153](file://backend/app/services/face_embedding.py#L71-L153)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)

## Detailed Component Analysis

### FaceCaptureCard Component
`FaceCaptureCard` is responsible for presenting the live camera feed and capturing a single frame. It:
- Uses `useCamera("user")` to request the front-facing camera.
- Draws the current video frame onto a hidden canvas.
- Converts the canvas content to a PNG data URL.
- Calls `onCapture` with the data URL.
- Displays status indicators for starting, ready, and error states.
- Offers retry and cancel actions when the camera fails.

```mermaid
flowchart TD
Start(["Component Mount"]) --> UseCamera["Call useCamera('user')"]
UseCamera --> StatusCheck{"Status"}
StatusCheck --> |starting| ShowSpinner["Show spinner and 'Starting the camera…'"]
StatusCheck --> |ready| ShowControls["Enable Capture Photo and Cancel"]
StatusCheck --> |error| ShowError["Show camera error banner<br/>Try Again + Cancel"]
ShowControls --> Capture["Draw video frame to canvas<br/>Convert to PNG data URL"]
Capture --> OnCapture["Call onCapture(dataURL)"]
ShowError --> Retry["Retry camera acquisition"]
Retry --> UseCamera
ShowError --> Cancel["Cancel enrollment flow"]
```

**Diagram sources**
- [FaceCaptureCard.jsx:12-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L12-L24)
- [FaceCaptureCard.jsx:26-63](file://frontend/src/components/student/FaceCaptureCard.jsx#L26-L63)

**Section sources**
- [FaceCaptureCard.jsx:12-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L12-L24)
- [FaceCaptureCard.jsx:26-63](file://frontend/src/components/student/FaceCaptureCard.jsx#L26-L63)

### Camera Stream Management
The `useCamera` hook encapsulates the browser media API:
- Initializes state as `starting`.
- Checks whether `navigator.mediaDevices.getUserMedia` is available.
- Requests a video-only stream with a preferred facing mode.
- Attaches the stream to the provided `videoRef`.
- Attempts to play the video; autoplay failures are tolerated because the element is muted and inline.
- Sets status to `ready` on success.
- Catches permission, hardware, and context errors and sets status to `error`.
- Exposes `retry()` to restart acquisition by incrementing an internal attempt counter.
- Stops all tracks on unmount to release the camera.

`camera.js` translates low-level error names such as `NotAllowedError`, `NotFoundError`, and `NotReadableError` into friendly messages.

```mermaid
flowchart TD
Init["Initialize state: starting, no error"] --> CheckAPI{"mediaDevices.getUserMedia available?"}
CheckAPI --> |No| SetError["Set status 'error'<br/>Set generic camera API error"]
CheckAPI --> |Yes| RequestStream["Request video stream<br/>facingMode='user', audio=false"]
RequestStream --> Attach["Attach stream to video element"]
Attach --> Play["Attempt video.play()"]
Play --> Ready["Set status 'ready'"]
RequestStream --> CatchError["Catch exception"]
CatchError --> SetError
Ready --> Cleanup["On unmount: stop all tracks"]
```

**Diagram sources**
- [useCamera.js:8-67](file://frontend/src/hooks/useCamera.js#L8-L67)
- [camera.js:2-15](file://frontend/src/lib/camera.js#L2-L15)

**Section sources**
- [useCamera.js:8-67](file://frontend/src/hooks/useCamera.js#L8-L67)
- [camera.js:2-15](file://frontend/src/lib/camera.js#L2-L15)

### Image Capture and Processing
The capture process is intentionally simple:
- The captured frame uses the native video resolution.
- The frame is drawn directly from the live `<video>` element.
- The resulting image is encoded as a PNG data URL.
- No client-side face detection, cropping, lighting correction, or quality scoring is performed.

This means poor lighting, bad positioning, blur, or missing faces are not filtered before upload. Quality control is delegated to the backend embedding step and the similarity threshold.

**Section sources**
- [FaceCaptureCard.jsx:16-24](file://frontend/src/components/student/FaceCaptureCard.jsx#L16-L24)

### Face Detection Algorithms and Embedding Generation
The backend embedding service supports two providers:
- **Real provider**: `face_recognition`, which uses dlib-based face encodings. If installed, it detects faces and produces a normalized 128-dimensional vector.
- **Demo provider**: A deterministic Pillow-based embedder that resizes the image to grayscale 32x32, mean-centers pixel values, and normalizes the result. The module explicitly warns that this is not biometrically secure.

Key behaviors:
- Provider selection reads `FACE_EMBEDDING_PROVIDER`; `"auto"` prefers the real provider when available.
- Base64 input is decoded, tolerating both plain base64 and data URIs.
- Invalid or undecodable images raise `FaceImageError`.
- Real face detection without any face raises `NoFaceDetected`.
- Vectors are L2-normalized so dot product equals cosine similarity.
- Comparison checks provider and dimension compatibility; mismatched providers require re-enrollment.

```mermaid
flowchart TD
Input["Base64 image input"] --> Decode["Decode base64 / data URI"]
Decode --> Valid{"Valid decodable image?"}
Valid --> |No| FaceError["Raise FaceImageError"]
Valid --> |Yes| SelectProvider["Resolve active provider"]
SelectProvider --> Real{"face_recognition available?"}
Real --> |Yes| Detect["Detect faces<br/>Extract first encoding"]
Detect --> Found{"Face found?"}
Found --> |No| NoFace["Raise NoFaceDetected"]
Found --> |Yes| Normalize["Normalize vector"]
Real --> |No| Demo["Grayscale 32x32<br/>Mean-center<br/>Normalize"]
Normalize --> Output["Return embedding dict"]
Demo --> Output
```

**Diagram sources**
- [face_embedding.py:50-127](file://backend/app/services/face_embedding.py#L50-L127)

**Section sources**
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)

### Enrollment Workflow
The enrollment endpoint `/api/v1/student/enroll-face`:
- Requires authentication as a student.
- Validates that `face_image` is present.
- Generates an embedding through `embed_face_image`.
- Creates a student row if one does not exist, otherwise updates the name if provided.
- Stores the embedding in the student record.
- Returns the student view and embedding metadata.

The frontend enrollment flow is triggered when identity verification reports that no usable face template exists. `StudentPage.jsx` treats specific error codes as enrollable conditions and offers an “Enroll & Continue” option.

```mermaid
sequenceDiagram
participant Page as "StudentPage.jsx"
participant API as "students.py"
participant Embed as "face_embedding.py"
participant DB as "Student Model"
Page->>API : POST /student/enroll-face {name, face_image}
API->>API : Validate body
API->>Embed : embed_face_image(face_image)
Embed-->>API : Embedding
API->>DB : Create or update Student
DB-->>API : Persisted student
API-->>Page : {student, embedding metadata, created}
```

**Diagram sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [face_embedding.py:114-127](file://backend/app/services/face_embedding.py#L114-L127)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)

**Section sources**
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [StudentPage.jsx:186-218](file://frontend/src/pages/StudentPage.jsx#L186-L218)

### Identity Verification and Attendance Submission
During attendance marking:
1. The student captures a photo.
2. The frontend calls `/attendance/verify-identity` with the student ID and face image.
3. The backend computes a candidate embedding and compares it with the stored embedding.
4. If similarity meets `FACE_MATCH_THRESHOLD`, a short-lived verification token is returned.
5. The frontend then submits `/attendance/scan` with the token and session payload.

If verification fails due to missing enrollment or provider mismatch, the frontend offers enrollment with the same captured image.

```mermaid
sequenceDiagram
participant Page as "StudentPage.jsx"
participant AttendAPI as "attendance.py"
participant Embed as "face_embedding.py"
participant DB as "Student Model"
Page->>AttendAPI : POST /attendance/verify-identity {student_id, face_image}
AttendAPI->>Embed : embed_face_image(face_image)
Embed-->>AttendAPI : Candidate embedding
AttendAPI->>DB : Load stored face_embedding
DB-->>AttendAPI : Stored embedding
AttendAPI->>Embed : compare_embeddings(stored, candidate)
Embed-->>AttendAPI : Similarity
alt Similarity >= threshold
AttendAPI-->>Page : Verification token
Page->>AttendAPI : POST /attendance/scan
AttendAPI-->>Page : Attendance locked
else Missing enrollment or low similarity
AttendAPI-->>Page : Error with enrollment hint
end
```

**Diagram sources**
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:130-153](file://backend/app/services/face_embedding.py#L130-L153)
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)

**Section sources**
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [StudentPage.jsx:126-218](file://frontend/src/pages/StudentPage.jsx#L126-L218)

### Retry Mechanisms and Error Handling
Frontend retry mechanisms:
- Camera errors show a “Try Again” button that calls `useCamera.retry()`.
- Verification failures display “Try Again” to return to the camera step.
- When the backend indicates no usable face template, the UI shows an enrollment prompt with the already-captured photo.

Backend error handling:
- Missing face image returns a clear enrollment validation error.
- Invalid base64 or undecodable images raise `FaceImageError`.
- Real face detection without a face raises `NoFaceDetected`.
- Mismatched embedding providers raise `EmbeddingMismatchError`.
- Low similarity returns a verification failure with similarity and threshold details.

```mermaid
flowchart TD
Capture["Capture photo"] --> Verify["Verify identity"]
Verify --> Ok{"Similarity >= threshold?"}
Ok --> |Yes| Token["Issue verification token"]
Ok --> |No| Code{"Enrollable error code?"}
Code --> |Yes| Enroll["Offer enrollment with captured image"]
Enroll --> RetryVerify["Retry verify-identity"]
Code --> |No| Reattempt["Allow Try Again camera capture"]
Token --> Scan["Submit attendance scan"]
Reattempt --> Capture
```

**Diagram sources**
- [StudentPage.jsx:126-218](file://frontend/src/pages/StudentPage.jsx#L126-L218)
- [students.py:90-100](file://backend/app/api/students.py#L90-L100)
- [attendance.py:106-137](file://backend/app/api/attendance.py#L106-L137)
- [face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)

**Section sources**
- [StudentPage.jsx:126-218](file://frontend/src/pages/StudentPage.jsx#L126-L218)
- [students.py:90-100](file://backend/app/api/students.py#L90-L100)
- [attendance.py:106-137](file://backend/app/api/attendance.py#L106-L137)
- [face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)

## Dependency Analysis
The face capture and enrollment system has clear layering:

```mermaid
graph LR
UI["React UI"] --> Capture["FaceCaptureCard.jsx"]
UI --> Flow["StudentPage.jsx"]
Capture --> CameraHook["useCamera.js"]
Capture --> CameraMessages["camera.js"]
Flow --> StudentsAPI["students.py"]
Flow --> AttendanceAPI["attendance.py"]
StudentsAPI --> EmbedService["face_embedding.py"]
AttendanceAPI --> EmbedService
StudentsAPI --> StudentModel["student.py"]
EmbedService --> Config["config.py"]
```

**Diagram sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [useCamera.js:1-69](file://frontend/src/hooks/useCamera.js#L1-L69)
- [camera.js:1-16](file://frontend/src/lib/camera.js#L1-L16)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

**Section sources**
- [FaceCaptureCard.jsx:1-66](file://frontend/src/components/student/FaceCaptureCard.jsx#L1-L66)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [attendance.py:98-137](file://backend/app/api/attendance.py#L98-L137)
- [face_embedding.py:1-153](file://backend/app/services/face_embedding.py#L1-L153)
- [student.py:32-53](file://backend/app/models/student.py#L32-L53)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Performance Considerations
- **Client-side processing**: The frontend only draws one frame and encodes it as PNG. There is no heavy preprocessing, which keeps the UI responsive.
- **Network payload**: Data URLs can be large. For production, consider sending compressed binary images over a dedicated upload endpoint rather than base64 data URIs.
- **Backend embedding cost**: The real `face_recognition` provider performs face detection and encoding, which is more expensive than the demo embedder.
- **Threshold tuning**: `FACE_MATCH_THRESHOLD` defaults to `0.85` for the demo embedder; the documentation notes that lower thresholds may suit the real 128-d embeddings.
- **Provider consistency**: Switching providers after enrollment causes mismatches; re-enrollment is required.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

| Symptom | Likely Cause | Recommended Action |
|---|---|---|
| Camera unavailable | Permission denied, missing hardware, or another app using the camera | Use the “Try Again” button; check browser permissions and device availability |
| Camera starts but cannot play | Autoplay policy or muted inline requirements | Ensure the video element is muted and inline; rely on existing implementation |
| Enrollment fails with invalid image | Malformed base64 or unsupported image format | Recapture the photo; avoid manually editing the data URL |
| Verification fails with no face detected | Real provider did not find a face | Improve lighting and positioning; try again |
| Verification fails with low similarity | Poor image quality, wrong person, or threshold too strict | Adjust environment; tune `FACE_MATCH_THRESHOLD` for the chosen provider |
| Enrollment succeeds but verification fails with provider mismatch | Stored embedding was created with a different provider | Re-enroll the face under the active provider |
| Device binding conflicts | Another device is already bound to the student | Follow admin rebinding flow or adopt the registered device in development |

**Section sources**
- [camera.js:2-15](file://frontend/src/lib/camera.js#L2-L15)
- [students.py:90-100](file://backend/app/api/students.py#L90-L100)
- [attendance.py:106-137](file://backend/app/api/attendance.py#L106-L137)
- [face_embedding.py:38-47](file://backend/app/services/face_embedding.py#L38-L47)

## Privacy, Security, and Compliance
Important privacy and security characteristics of the current implementation:

- **Biometric data representation**: The system stores a face embedding vector rather than storing the original photo in the student record. The embedding is sensitive biometric data and should be treated as confidential.
- **Storage format**: The embedding is stored as JSON in the database. The student model’s `to_dict` method excludes raw embeddings from normal student views, reducing accidental exposure.
- **Encryption at rest**: The repository does not show explicit encryption of the embedding field in the database. Production deployments should evaluate encryption at rest for biometric fields.
- **Encryption in transit**: HTTPS/TLS is required for secure browser-to-server communication. The frontend relies on standard HTTP requests through the API helper.
- **Authentication**: Enrollment and verification endpoints require authenticated student tokens.
- **Provider choice**: The demo embedder is explicitly documented as not biometrically secure and must not be used for real verification.
- **Compliance considerations**: Biometric data is highly regulated in many jurisdictions. Organizations should implement consent management, retention policies, audit logs, data minimization, and deletion workflows. The current codebase does not include explicit consent flows or biometric data retention controls.

**Section sources**
- [student.py:38-53](file://backend/app/models/student.py#L38-L53)
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [students.py:76-126](file://backend/app/api/students.py#L76-L126)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Conclusion
The face capture and biometric enrollment system combines a lightweight React camera interface with a configurable backend embedding pipeline. The frontend captures a single frame and sends it to the backend, where either a real face recognition provider or a demo embedder generates a normalized vector. The vector is stored in the student record and compared during attendance verification using cosine similarity.

For production readiness:
- Prefer the real `face_recognition` provider and ensure consistent provider usage across enrollment and verification.
- Tune `FACE_MATCH_THRESHOLD` based on empirical false acceptance and false rejection rates.
- Add client-side quality checks for lighting, face size, and pose if acceptable.
- Encrypt biometric embeddings at rest and enforce strict access controls.
- Implement explicit consent, retention, and deletion policies aligned with applicable biometric regulations.
- Consider replacing base64 data URLs with binary uploads for better performance and reduced payload size.

[No sources needed since this section summarizes without analyzing specific files]