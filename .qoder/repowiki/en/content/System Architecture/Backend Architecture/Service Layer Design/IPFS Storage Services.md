# IPFS Storage Services

<cite>
**Referenced Files in This Document**
- [ipfs.py](file://backend/app/services/ipfs.py)
- [ipfs_api.py](file://backend/app/api/ipfs.py)
- [config.py](file://backend/app/config.py)
- [health.py](file://backend/app/api/health.py)
- [test_ipfs_upload.py](file://backend/test_ipfs_upload.py)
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
This document explains the IPFS storage service implementation used for decentralized file storage and evidence management in the project. The system supports a dual backend architecture:

- Primary backend: local IPFS Kubo daemon via HTTP RPC.
- Fallback backend: Web3.Storage free-tier API when the local daemon is unreachable.

The service uses CID-based content addressing, validates evidence files, pins them to IPFS, and returns both the CID and a public gateway URL. It also exposes health checks that report whether IPFS configuration is present.

## Project Structure
The IPFS functionality spans two main layers:

- API layer: Flask routes that validate uploads and return CIDs plus gateway URLs.
- Service layer: IPFS client logic that implements the dual backend upload strategy.

```mermaid
graph TB
Client["Client or Test Script"] --> API["Flask Route<br/>POST /api/v1/ipfs/upload"]
API --> Service["IPFS Service<br/>upload_to_ipfs()"]
Service --> Local["Local IPFS Daemon<br/>Kubo RPC /api/v0/add"]
Service --> Web3["Web3.Storage API<br/>https://api.web3.storage/upload"]
API --> Response["JSON Response<br/>{cid, gateway_url}"]
```

**Diagram sources**
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)

**Section sources**
- [ipfs_api.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)

## Core Components
The IPFS feature consists of:

| Component | Responsibility | Key Behavior |
|---|---|---|
| IPFS Service | Pin files to IPFS and return CIDs | Tries local Kubo first; falls back to Web3.Storage only on connection-level failures |
| IPFS Upload Error | Machine-readable failure reporting | Carries `code` and `message` for structured error handling |
| IPFS API Route | Validate and accept evidence files | Enforces allowed types, size limits, and required fields |
| Configuration | Provide IPFS endpoints and fallback token | Reads from environment variables |
| Health Endpoint | Report dependency configuration status | Reports whether `IPFS_API_URL` is configured |

**Section sources**
- [ipfs.py:28-146](file://backend/app/services/ipfs.py#L28-L146)
- [ipfs_api.py:19-83](file://backend/app/api/ipfs.py#L19-L83)
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)

## Architecture Overview
The upload flow follows a strict validation-first design, then attempts IPFS pinning through a resilient dual-backend strategy.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask Route"
participant Service as "IPFS Service"
participant Local as "Local IPFS Daemon"
participant Web3 as "Web3.Storage"
Client->>API : POST multipart/form-data with file
API->>API : Validate presence, extension, MIME type, size
alt Validation fails
API-->>Client : 400 error response
else Validation passes
API->>Service : upload_to_ipfs(file_bytes, filename)
Service->>Local : POST /api/v0/add
alt Local reachable and success
Local-->>Service : CID
Service-->>API : CID
else Local unreachable
Service->>Web3 : POST /upload with bearer token
alt Web3 success
Web3-->>Service : CID
Service-->>API : CID
else Web3 failure
Service-->>API : IPFSUploadError
end
end
API-->>Client : 201 {cid, gateway_url}
end
```

**Diagram sources**
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)

## Detailed Component Analysis

### IPFS Service Layer
The service layer encapsulates all IPFS interaction logic. It defines:

- A custom exception class for structured error reporting.
- A private helper for uploading to the local Kubo daemon.
- A private helper for uploading to Web3.Storage.
- A public function that coordinates the dual-backend strategy.

```mermaid
classDiagram
class IPFSUploadError {
+string code
+string message
}
class IPFSService {
+upload_to_ipfs(file_bytes, filename) string
-_add_to_local_daemon(file_bytes, filename) string
-_upload_to_web3_storage(file_bytes, filename) string
}
IPFSService --> IPFSUploadError : "raises"
```

**Diagram sources**
- [ipfs.py:28-146](file://backend/app/services/ipfs.py#L28-L146)

Key behaviors:

- Local daemon upload uses the configured `IPFS_API_URL` and posts multipart data to `/api/v0/add`.
- Connection errors and timeouts are treated as daemon-unreachable conditions.
- Non-connection HTTP errors from the local daemon are surfaced directly rather than falling back.
- Web3.Storage requires a bearer token from `WEB3_STORAGE_TOKEN`; missing tokens raise a configuration error.
- The coordinator function only retries Web3.Storage when the local daemon is unreachable.
- If both backends fail, a combined error is raised indicating both failure reasons.

**Section sources**
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)

### IPFS API Route
The API route handles HTTP-level concerns:

- Requires authentication.
- Validates the multipart field.
- Validates file extension against an allowlist.
- Rejects contradictory MIME types.
- Limits file size to 10 MB.
- Calls the service layer.
- Returns a CID and a public gateway URL on success.
- Maps service-layer errors to structured API errors.

```mermaid
flowchart TD
Start(["POST /api/v1/ipfs/upload"]) --> CheckFile["Check 'file' field exists"]
CheckFile --> FileExists{"File present?"}
FileExists --> |No| MissingField["Return 400 missing_fields"]
FileExists --> |Yes| CheckExtension["Validate extension"]
CheckExtension --> ExtensionAllowed{"Extension allowed?"}
ExtensionAllowed --> |No| InvalidType["Return 400 invalid_file_type"]
ExtensionAllowed --> |Yes| CheckMIME["Validate MIME type"]
CheckMIME --> MIMEValid{"MIME valid?"}
MIMEValid --> |No| InvalidType
MIMEValid --> |Yes| ReadData["Read up to limit+1 bytes"]
ReadData --> SizeOK{"Size within 10 MB?"}
SizeOK --> |No| TooLarge["Return 400 file_too_large"]
SizeOK --> |Yes| EmptyCheck{"File empty?"}
EmptyCheck --> |Yes| InvalidFile["Return 400 invalid_file"]
EmptyCheck --> |No| Upload["Call upload_to_ipfs()"]
Upload --> UploadSuccess{"Upload succeeded?"}
UploadSuccess --> |Yes| ReturnCID["Return 201 {cid, gateway_url}"]
UploadSuccess --> |No| MapError["Return 502 structured IPFS error"]
```

**Diagram sources**
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)

**Section sources**
- [ipfs_api.py:1-84](file://backend/app/api/ipfs.py#L1-L84)

### Configuration and Health
Configuration values relevant to IPFS include:

| Setting | Default | Purpose |
|---|---:|---|
| `IPFS_API_URL` | `http://127.0.0.1:5001` | Local Kubo daemon RPC endpoint |
| `IPFS_GATEWAY_URL` | `http://127.0.0.1:8080` | Local IPFS gateway address |
| `WEB3_STORAGE_TOKEN` | empty | Bearer token for Web3.Storage fallback |

The health endpoint reports whether `IPFS_API_URL` is configured. It does not perform live network probes; it is a configuration check.

**Section sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)

### Evidence Management Workflow
Evidence documents are intended for record-change justifications and other verifiable attachments. The current MVP policy restricts evidence to common document formats and enforces a 10 MB per-file limit.

```mermaid
flowchart TD
EvidenceStart["Evidence Document Created"] --> Validate["Validate format and size"]
Validate --> Pin["Pin to IPFS via dual backend"]
Pin --> CID["Receive CID"]
CID --> Anchor["Optionally anchor CID on-chain later"]
Anchor --> Gateway["Expose via public gateway URL"]
```

[No sources needed since this diagram shows conceptual workflow, not actual code structure]

## Dependency Analysis
The IPFS feature has clear boundaries between HTTP validation and storage logic.

```mermaid
graph LR
Config["Config<br/>IPFS_API_URL, WEB3_STORAGE_TOKEN"] --> Service["IPFS Service"]
Health["Health Endpoint"] --> Config
API["IPFS API Route"] --> Service
Service --> LocalDaemon["Local IPFS Daemon"]
Service --> Web3Storage["Web3.Storage"]
```

**Diagram sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)

Coupling and cohesion observations:

- The API route depends only on the service’s public function and error type.
- The service depends on Flask’s application config but isolates HTTP calls to external IPFS systems.
- There is no direct coupling between the API route and the external IPFS backends.
- Errors are propagated upward using a structured exception type.

**Section sources**
- [ipfs_api.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

## Performance Considerations
The current implementation prioritizes correctness and simplicity over high-throughput optimization.

Relevant characteristics:

- File reads are limited to `MAX_FILE_BYTES + 1` to avoid buffering oversized uploads entirely in memory.
- Evidence files are capped at 10 MB.
- Timeouts are set separately for local and Web3.Storage requests.
- No explicit chunked upload, streaming, or background job is implemented for large files.
- No client-side caching or deduplication is present.
- No retry loop is implemented beyond the single fallback attempt.

Optimization opportunities:

- For large files, consider streaming uploads instead of loading full payloads into memory.
- Add configurable retry logic with exponential backoff for transient network failures.
- Implement content-addressed deduplication by checking existing CIDs before re-uploading.
- Introduce background upload jobs for large evidence files.
- Cache successful CID mappings locally to avoid repeated uploads.
- Use multiple IPFS gateways for retrieval resilience.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Upload Failures

| Symptom | Likely Cause | Resolution |
|---|---|---|
| Missing multipart field | Request did not include `file` | Send `multipart/form-data` with a `file` field |
| Invalid file type | Unsupported extension or conflicting MIME type | Use PDF, PNG, or JPG/JPEG |
| File too large | Upload exceeds 10 MB | Reduce file size or adjust policy if appropriate |
| Local IPFS daemon unreachable | `ipfs daemon` not running or wrong `IPFS_API_URL` | Start the local daemon or configure the correct URL |
| Web3.Storage unauthorized | Missing or invalid `WEB3_STORAGE_TOKEN` | Set a valid token in the environment |
| Both backends failed | Local daemon unreachable and Web3.Storage unavailable | Check network, credentials, and service availability |

### CID-Based Content Addressing
- Local Kubo uploads typically produce CIDv0 identifiers.
- Web3.Storage uploads typically produce CIDv1 identifiers.
- The test suite accepts both shapes and treats them as valid CIDs.

### Gateway URL Behavior
- The API returns a public gateway URL constructed from the returned CID.
- Public gateway reachability may lag behind local pinning because propagation to the public IPFS network can take time.
- A non-200 response from the public gateway does not necessarily mean the upload failed; it may indicate delayed propagation.

### Health Checks
- Use the health endpoint to verify that IPFS configuration is present.
- Do not treat the health endpoint as a live liveness probe for the IPFS daemon.

### Practical Examples

#### Uploading Attendance Evidence
1. Authenticate with the backend.
2. Prepare a small evidence file such as a PNG image.
3. Send a multipart POST request to `/api/v1/ipfs/upload`.
4. Expect a 201 response containing:
   - `cid`: the content identifier.
   - `gateway_url`: a public gateway URL based on the CID.

Validation examples covered by tests:

- Missing file field returns a 400 error.
- Unsupported file type returns a 400 error.
- Oversized file returns a 400 error.

**Section sources**
- [test_ipfs_upload.py:115-188](file://backend/test_ipfs_upload.py#L115-L188)
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)

#### Retrieving Stored Documents
- Use the returned `gateway_url` to retrieve the document through a public IPFS gateway.
- Alternatively, use the configured local gateway URL for local access.
- Treat gateway non-200 responses as potential propagation delays when the content was pinned locally.

**Section sources**
- [test_ipfs_upload.py:134-152](file://backend/test_ipfs_upload.py#L134-L152)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

#### Managing IPFS Gateways
- `IPFS_API_URL` controls where uploads go through the local daemon.
- `IPFS_GATEWAY_URL` represents the local gateway address.
- The API currently constructs the public gateway URL using a hardcoded public gateway path rather than reading `IPFS_GATEWAY_URL`.

**Section sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [ipfs_api.py:78-83](file://backend/app/api/ipfs.py#L78-L83)

## Conclusion
The IPFS storage service provides a robust, dual-backend approach to evidence pinning. It validates inputs strictly, prefers a local IPFS daemon, and falls back to Web3.Storage only when the local daemon is unreachable. Errors are structured and machine-readable, making integration with higher-level modules straightforward.

For production readiness, consider adding retry mechanisms, streaming uploads, deduplication, and more flexible gateway configuration. The current design is well-suited for local development and controlled environments while remaining extensible for larger-scale deployments.