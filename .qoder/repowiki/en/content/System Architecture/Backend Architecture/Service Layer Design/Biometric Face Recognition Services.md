# Biometric Face Recognition Services

<cite>
**Referenced Files in This Document**
- [face_embedding.py](file://backend/app/services/face_embedding.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [config.py](file://backend/app/config.py)
- [profile_metadata.py](file://backend/app/services/profile_metadata.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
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

## Introduction
This document explains the biometric face recognition and attendance verification services in the project. It focuses on:
- The pluggable provider architecture for face embedding backends, including the demo backend and the real `face_recognition` backend.
- Face detection behavior, embedding generation, and cosine similarity comparison.
- Profile metadata management and privacy-preserving storage strategies.
- Enrollment and verification workflows used by the student-facing UI and backend API.
- Practical guidance for integrating new providers, tuning accuracy, handling edge cases, optimizing performance, and troubleshooting recognition issues.

The system is designed so that enrollment and verification are decoupled from the underlying embedding algorithm. A configuration value selects the active provider, while stored embeddings carry their provider identity and dimensionality to prevent accidental cross-provider comparisons.

## Project Structure
The biometric flow spans a small set of focused modules:
- Backend API layer exposes identity verification and attendance scanning endpoints.
- Service layer implements face embedding, comparison, live attendance recording, and profile metadata pinning.
- Configuration centralizes thresholds, provider selection, and token lifetimes.
- Frontend orchestrates camera capture and calls the backend verification endpoint.
- Tests exercise the end-to-end verification and scan flow.

```mermaid
graph TB
Client["Frontend Student Page<br/>Camera capture"] --> API["Backend Attendance API<br/>verify-identity / scan"]
API --> Embedding["Face Embedding Service<br/>provider selection + vectorization"]
API --> Token["Verification Token Service"]
API --> Live["Live Attendance Service"]
API --> Blockchain["Blockchain Locking"]
Embedding --> Storage["Stored Face Embedding"]
API --> DB["Database"]
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:50-127](file://backend/app/services/face_embedding.py#L50-L127)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

**Section sources**
- [attendance.py:1-30](file://backend/app/api/attendance.py#L1-L30)
- [face_embedding.py:1-17](file://backend/app/services/face_embedding.py#L1-L17)
- [config.py:1-6](file://backend/app/config.py#L1-L6)

## Core Components
- Face embedding service: resolves the active provider, decodes base64 images, generates normalized vectors, computes cosine similarity, and compares stored versus candidate embeddings.
- Attendance API: validates request fields, embeds the submitted face image, compares it against the enrolled embedding, issues a short-lived verification token on success, and performs the full attendance scan with nonce/code validation, device binding, and on-chain locking.
- Configuration: defines `FACE_MATCH_THRESHOLD`, `FACE_EMBEDDING_PROVIDER`, and `VERIFICATION_TOKEN_SECONDS`.
- Profile metadata service: builds non-sensitive user documents and pins them to IPFS, returning a CID or safely falling back when IPFS is unavailable.
- Live attendance service: records check-ins idempotently, counts attendees, and formats payloads for the live panel.

Key responsibilities:
- Provider abstraction keeps the API independent of the embedding implementation.
- Stored embeddings include provider and dimension metadata to enforce safe comparisons.
- Threshold-based matching allows tuning between strictness and false positives.
- Privacy-preserving profile metadata excludes email and password data.

**Section sources**
- [face_embedding.py:38-152](file://backend/app/services/face_embedding.py#L38-L152)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [profile_metadata.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

## Architecture Overview
The face recognition flow consists of two main phases:
1. Identity verification: the client sends a base64-encoded face image; the server embeds it, compares it with the stored embedding, and returns a short-lived verification token if the similarity meets the threshold.
2. Attendance scan: the client presents the verification token along with session and nonce (or numeric code), device ID, and optional session context; the server validates everything and locks attendance on-chain.

```mermaid
sequenceDiagram
participant UI as "Student UI"
participant API as "Attendance API"
participant FE as "Face Embedding Service"
participant VT as "Verification Token Service"
participant LA as "Live Attendance Service"
participant BC as "Blockchain Layer"
UI->>API : POST verify-identity {face_image}
API->>FE : embed_face_image(face_image)
FE-->>API : candidate embedding
API->>API : compare_embeddings(stored, candidate)
alt similarity >= threshold
API->>VT : mint(token, method="face")
VT-->>API : verification_token, expires_at
API-->>UI : {verification_token, method, similarity, threshold, expires_at}
else similarity < threshold
API-->>UI : error identity_verification_failed
end
UI->>API : POST scan {verification_token, device_id, session_id, nonce|numeric_code}
API->>API : validate token, session, nonce/code, device
API->>BC : lock_attendance(student_id, session_id)
BC-->>API : transaction_hash, block_number, locked_at
API->>LA : record_check_in(...)
LA-->>API : checked_in_at
API-->>UI : {status : locked, transaction_hash, checked_in_at}
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

## Detailed Component Analysis

### Face Embedding Service
The embedding service provides:
- Provider resolution based on configuration and runtime availability.
- Image decoding from base64 or data URIs.
- Two backends:
  - Demo backend: deterministic grayscale 32x32 mean-centered, L2-normalized vector.
  - Real backend: uses the `face_recognition` library to produce a 128-d normalized encoding.
- Cosine similarity computation and provider-aware comparison.

Provider selection rules:
- If configured explicitly to the real backend but the package is missing, an error is raised.
- If configured to the demo backend, it is used.
- In auto mode, the real backend is preferred when available; otherwise, the demo backend is used.

Embedding structure:
- Includes provider name, vector dimensionality, normalized vector, and enrollment timestamp.

Comparison safety:
- Stored and candidate embeddings must share the same provider and dimensionality; otherwise, a mismatch error instructs re-enrollment.

```mermaid
flowchart TD
Start(["embed_face_image(image_b64)"]) --> Decode["Decode base64 image"]
Decode --> Provider["Resolve active provider"]
Provider --> IsReal{"Real backend available?"}
IsReal --> |Yes| RealVec["Generate 128-d normalized encoding"]
IsReal --> |No| DemoVec["Generate 32x32 grayscale mean-centered normalized vector"]
RealVec --> BuildDict["Build embedding dict"]
DemoVec --> BuildDict
BuildDict --> End(["Return embedding"])
```

**Diagram sources**
- [face_embedding.py:50-127](file://backend/app/services/face_embedding.py#L50-L127)

**Section sources**
- [face_embedding.py:38-152](file://backend/app/services/face_embedding.py#L38-L152)

### Attendance Verification API
The verification endpoint:
- Accepts either a face image or a WebAuthn assertion.
- Embeds the face image using the active provider.
- Compares the candidate embedding with the stored embedding.
- Issues a short-lived verification token if similarity meets the configured threshold.

Error handling includes:
- Invalid or undecodable face images.
- Missing enrollment.
- Provider mismatch requiring re-enrollment.
- Similarity below threshold.

```mermaid
flowchart TD
VStart(["POST /attendance/verify-identity"]) --> Parse["Parse JSON body"]
Parse --> CheckFields{"face_image or webauthn_assertion?"}
CheckFields --> |Neither| ErrMissing["Return missing_fields"]
CheckFields --> |Face| Embed["embed_face_image(face_image)"]
Embed --> Compare["compare_embeddings(stored, candidate)"]
Compare --> Threshold{"similarity >= threshold?"}
Threshold --> |No| ErrLow["Return identity_verification_failed"]
Threshold --> |Yes| Mint["mint(verification_token, method='face')"]
Mint --> VEnd(["Return token, similarity, threshold, expiry"])
```

**Diagram sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [face_embedding.py:114-152](file://backend/app/services/face_embedding.py#L114-L152)

**Section sources**
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)

### Attendance Scan API
The scan endpoint validates:
- Verification token claims and subject match.
- Session existence, activity, and expiration state.
- Nonce or numeric code correctness and rate limits.
- Device binding to the authenticated student.
- On-chain lock status before issuing a lock transaction.

On success:
- The backend locks attendance on-chain.
- The check-in is mirrored locally.
- The live panel receives an event with attendee payload.

```mermaid
flowchart TD
SStart(["POST /attendance/scan"]) --> ValidateReq["Validate required fields"]
ValidateReq --> VerifyToken["Verify token claims and subject"]
VerifyToken --> ResolveSession["Resolve session and nonce/code"]
ResolveSession --> DeviceCheck["Validate device binding"]
DeviceCheck --> OnChainLock["Check and lock on-chain"]
OnChainLock --> Mirror["Mirror check-in locally"]
Mirror --> Emit["Emit live attendance event"]
Emit --> SEnd(["Return locked status and timestamps"])
```

**Diagram sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

**Section sources**
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)

### Profile Metadata Management
Profile metadata is a privacy-preserving JSON document pinned to IPFS:
- Contains role, full name, department, registration timestamp, and role-specific identifiers (roll number/batch for students, employee ID for faculty/HOD).
- Never includes email, password, or password hash.
- Pinning is best effort: failures log warnings and return null CID without failing registration.
- Backfill utilities can rebuild and pin documents later.

```mermaid
flowchart TD
PStart(["pin_for_user(user)"]) --> BuildDoc["build_document(role, identifiers)"]
BuildDoc --> TryPin["upload_to_ipfs(document)"]
TryPin --> Success{"Upload success?"}
Success --> |Yes| ReturnCID["Return CID"]
Success --> |No| LogWarn["Log warning and return None"]
```

**Diagram sources**
- [profile_metadata.py:24-82](file://backend/app/services/profile_metadata.py#L24-L82)

**Section sources**
- [profile_metadata.py:1-82](file://backend/app/services/profile_metadata.py#L1-L82)

### Frontend Integration
The student page:
- Presents a camera capture card for identity verification.
- Calls the backend verification endpoint with the captured image.
- Displays enrollment and verification states, including errors and captured image previews.

```mermaid
sequenceDiagram
participant UI as "StudentPage.jsx"
participant API as "Backend /attendance/verify-identity"
UI->>API : send captured face_image
API-->>UI : verification_token or error
UI->>UI : show verifying/enrolled/error state
```

**Diagram sources**
- [StudentPage.jsx:248-287](file://frontend/src/pages/StudentPage.jsx#L248-L287)

**Section sources**
- [StudentPage.jsx:248-287](file://frontend/src/pages/StudentPage.jsx#L248-L287)

### Conceptual Overview
The biometric system separates concerns:
- Providers implement embedding generation.
- APIs orchestrate verification and attendance flows.
- Configuration controls thresholds and provider selection.
- Metadata storage ensures privacy and resilience.

```mermaid
graph TB
subgraph "Providers"
Demo["Demo Embedder<br/>grayscale 32x32"]
Real["face_recognition<br/>128-d encoding"]
end
subgraph "Services"
Embed["Face Embedding Service"]
Attend["Attendance API"]
Meta["Profile Metadata Service"]
end
subgraph "Storage"
DB["Database"]
IPFS["IPFS"]
end
Demo --> Embed
Real --> Embed
Embed --> Attend
Attend --> DB
Meta --> IPFS
```

[No sources needed since this diagram shows conceptual workflow, not actual code structure]

## Dependency Analysis
Key dependencies and relationships:
- Attendance API depends on face embedding, verification tokens, live attendance, blockchain, and database models.
- Face embedding depends on PIL and optionally `face_recognition` and NumPy.
- Configuration supplies thresholds, provider selection, and token lifetimes.
- Profile metadata depends on IPFS upload utilities.

```mermaid
graph LR
Config["config.py"] --> API["attendance.py"]
Config --> Embed["face_embedding.py"]
API --> Embed
API --> Live["live_attendance.py"]
API --> Block["blockchain"]
API --> DB["models"]
Meta["profile_metadata.py"] --> IPFS["ipfs"]
```

**Diagram sources**
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [face_embedding.py:19-31](file://backend/app/services/face_embedding.py#L19-L31)
- [profile_metadata.py:15-21](file://backend/app/services/profile_metadata.py#L15-L21)

**Section sources**
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [face_embedding.py:19-31](file://backend/app/services/face_embedding.py#L19-L31)
- [config.py:70-82](file://backend/app/config.py#L70-L82)
- [profile_metadata.py:15-21](file://backend/app/services/profile_metadata.py#L15-L21)

## Performance Considerations
- Real-time processing:
  - Prefer the real backend (`face_recognition`) for better accuracy and robustness; ensure the environment supports Python <= 3.12 and has the package installed.
  - Use auto provider mode to automatically select the real backend when available.
  - Tune `FACE_MATCH_THRESHOLD`: around 0.85 for the demo embedder and approximately 0.6 for the real backend’s 128-d encodings.
- Memory management:
  - Avoid loading large batches of images into memory at once; process images incrementally.
  - Reuse decoded PIL images within a single request and release references promptly.
  - For large datasets, consider streaming uploads and temporary file storage instead of base64 strings.
- Accuracy optimization:
  - Ensure good lighting and frontal face orientation during enrollment and verification.
  - Re-enroll faces if provider or dimensionality changes.
  - Monitor similarity scores and adjust thresholds per deployment characteristics.
- Scalability:
  - Offload heavy embedding computations to worker processes or separate services if CPU-bound.
  - Cache embeddings where appropriate, but keep provider and dimension metadata consistent.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Invalid or undecodable face image:
  - Ensure the submitted string is valid base64 or a proper data URI.
  - Confirm the image format is supported by PIL.
- No face detected:
  - The real backend requires at least one face in the image; prompt the user to retake the photo.
- Provider mismatch:
  - If stored and candidate embeddings come from different providers or dimensions, re-enroll the student’s face.
- Low similarity score:
  - Adjust `FACE_MATCH_THRESHOLD` according to the backend; lower thresholds increase acceptance but may raise false positives.
- Missing enrollment:
  - Enroll the student’s face via the enrollment endpoint before attempting verification.
- Device mismatch:
  - Ensure the device ID matches the registered device for the student.
- Session or nonce issues:
  - Verify the session is active and the nonce or numeric code matches the current rotation.
- IPFS pinning failure:
  - Profile metadata pinning is best effort; logs will indicate failures, and registration still succeeds with a null CID.

Operational checks:
- Verify `FACE_EMBEDDING_PROVIDER` and `FACE_MATCH_THRESHOLD` environment variables.
- Confirm the presence of the `face_recognition` package if using the real backend.
- Review logs for IPFS upload warnings and blockchain errors.

**Section sources**
- [face_embedding.py:38-152](file://backend/app/services/face_embedding.py#L38-L152)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [profile_metadata.py:47-59](file://backend/app/services/profile_metadata.py#L47-L59)
- [config.py:70-82](file://backend/app/config.py#L70-L82)

## Conclusion
The biometric face recognition services provide a flexible, secure, and configurable foundation for attendance verification. The pluggable provider architecture enables running a lightweight demo backend or upgrading to a production-grade embedding engine without changing the API surface. Stored embeddings carry provider and dimension metadata to ensure safe comparisons, while threshold-based matching allows tuning for accuracy. Profile metadata is pinned to IPFS with privacy-preserving content, and the attendance flow integrates token validation, device binding, and on-chain locking for robust auditability. With careful configuration, monitoring, and operational practices, the system can support both development workflows and real-world deployments.

[No sources needed since this section summarizes without analyzing specific files]