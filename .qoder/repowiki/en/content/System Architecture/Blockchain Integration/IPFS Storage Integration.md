# IPFS Storage Integration

<cite>
**Referenced Files in This Document**
- [ipfs.py](file://backend/app/api/ipfs.py)
- [ipfs.py](file://backend/app/services/ipfs.py)
- [config.py](file://backend/app/config.py)
- [auth.py](file://backend/app/api/auth.py)
- [profile_metadata.py](file://backend/app/services/profile_metadata.py)
- [grades.py](file://backend/app/api/grades.py)
- [records.js](file://frontend/src/lib/records.js)
- [smoke_test_full.py](file://backend/smoke_test_full.py)
- [test_ipfs_upload.py](file://backend/test_ipfs_upload.py)
- [backfill_profile_cids.py](file://backend/backfill_profile_cids.py)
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
This document explains how the system integrates with IPFS to store decentralized evidence and metadata while anchoring only content identifiers on-chain. The implementation supports:

- Evidence documents such as attendance justifications and grade correction attachments.
- Non-sensitive profile metadata for HOD, faculty, and student accounts.
- CID-based content addressing so blockchain records point to immutable data without storing large payloads on-chain.
- A local IPFS daemon upload path with a Web3.Storage fallback for persistence.
- Public gateway URLs for browser-accessible retrieval.

The design keeps sensitive credentials out of IPFS, uses small deterministic JSON payloads where possible, and treats IPFS failures as non-fatal for registration while still surfacing clear errors for evidence uploads.

## Project Structure
IPFS-related functionality is split between API endpoints, a shared service layer, configuration, frontend helpers, and tests:

```mermaid
graph TB
subgraph "Backend"
API_IPFS["API: /api/v1/ipfs/upload<br/>backend/app/api/ipfs.py"]
API_AUTH["Auth Registration<br/>backend/app/api/auth.py"]
API_GRADES["Grade Corrections<br/>backend/app/api/grades.py"]
SVC_IPFS["IPFS Service Layer<br/>backend/app/services/ipfs.py"]
SVC_PROFILE["Profile Metadata Builder<br/>backend/app/services/profile_metadata.py"]
CONFIG["Environment Configuration<br/>backend/app/config.py"]
end
subgraph "Frontend"
FE_RECORDS["Evidence Upload Helpers<br/>frontend/src/lib/records.js"]
end
subgraph "External"
KUBO["Local Kubo IPFS Daemon<br/>http://127.0.0.1:5001"]
WEB3["Web3.Storage Fallback<br/>https://api.web3.storage/upload"]
GATEWAY["Public Gateway<br/>https://ipfs.io/ipfs/<cid>"]
end
API_IPFS --> SVC_IPFS
API_AUTH --> SVC_PROFILE
SVC_PROFILE --> SVC_IPFS
API_GRADES --> SVC_IPFS
FE_RECORDS --> API_IPFS
SVC_IPFS --> KUBO
SVC_IPFS --> WEB3
API_IPFS --> GATEWAY
CONFIG --> SVC_IPFS
```

**Diagram sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [records.js:28-38](file://frontend/src/lib/records.js#L28-L38)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

**Section sources**
- [ipfs.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [profile_metadata.py:1-83](file://backend/app/services/profile_metadata.py#L1-L83)
- [grades.py:1-28](file://backend/app/api/grades.py#L1-L28)
- [records.js:1-39](file://frontend/src/lib/records.js#L1-L39)

## Core Components
The IPFS integration has three primary responsibilities:

1. **Evidence upload endpoint**: Validates file type and size, pins the file to IPFS, and returns a CID plus a public gateway URL.
2. **IPFS service layer**: Implements upload logic against a local Kubo daemon and a Web3.Storage fallback, raising structured errors.
3. **Profile metadata pinning**: Builds a minimal, non-sensitive JSON document per user role and pins it during registration.

Key behaviors:

- Allowed evidence types are PDF, PNG, JPG, and JPEG.
- Maximum evidence file size is 10 MB.
- Local daemon connectivity failure triggers a fallback to Web3.Storage when configured.
- Profile metadata pinning is best-effort; registration remains successful even if IPFS is unavailable.
- Grade correction proposals serialize their justification payload to JSON before pinning.

**Section sources**
- [ipfs.py:19-26](file://backend/app/api/ipfs.py#L19-L26)
- [ipfs.py:41-83](file://backend/app/api/ipfs.py#L41-L83)
- [ipfs.py:28-35](file://backend/app/services/ipfs.py#L28-L35)
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [profile_metadata.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)

## Architecture Overview
The system follows a layered architecture:

- API layer exposes REST endpoints for evidence uploads and record changes.
- Service layer encapsulates IPFS transport details and error mapping.
- Configuration centralizes environment variables for IPFS daemon, gateway, and Web3.Storage token.
- Frontend helpers mirror backend policy and provide convenient functions for attaching evidence.
- External systems include the local IPFS daemon, Web3.Storage, and public gateways.

```mermaid
sequenceDiagram
participant Client as "Client or Test"
participant API as "POST /api/v1/ipfs/upload"
participant Validator as "File Policy Validation"
participant Service as "upload_to_ipfs"
participant Local as "Local Kubo Daemon"
participant Fallback as "Web3.Storage"
participant Gateway as "Public Gateway"
Client->>API : "multipart/form-data with file"
API->>Validator : "Check filename, MIME, size"
Validator-->>API : "Valid or validation error"
API->>Service : "Pin bytes + filename"
Service->>Local : "POST /api/v0/add"
alt Local reachable
Local-->>Service : "CID"
else Local unreachable
Service->>Fallback : "Bearer-token upload"
Fallback-->>Service : "CID"
end
Service-->>API : "CID"
API-->>Client : "{ cid, gateway_url }"
Client->>Gateway : "GET https : //ipfs.io/ipfs/{cid}"
Gateway-->>Client : "File content"
```

**Diagram sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

## Detailed Component Analysis

### Evidence Upload Endpoint
The evidence upload endpoint enforces an MVP policy for evidence documents:

- Accepts multipart form data with a `file` field.
- Rejects missing files, empty files, disallowed extensions, contradictory MIME types, oversized files, and invalid uploaded content.
- Delegates pinning to the IPFS service layer.
- Returns HTTP 201 with a CID and a public gateway URL on success.
- Returns HTTP 400 for client-side validation issues and HTTP 502 for IPFS-level failures.

```mermaid
flowchart TD
Start(["Request POST /api/v1/ipfs/upload"]) --> HasFile["Has 'file' field?"]
HasFile --> |No| MissingField["Return missing_fields error"]
HasFile --> |Yes| CheckExtension["Validate extension"]
CheckExtension --> |Invalid| InvalidType["Return invalid_file_type error"]
CheckExtension --> |Valid| CheckMIME["Validate declared MIME"]
CheckMIME --> |Invalid| InvalidType
CheckMIME --> |Valid| ReadBytes["Read up to limit+1 bytes"]
ReadBytes --> TooLarge{"Exceeds 10 MB?"}
TooLarge --> |Yes| FileTooLarge["Return file_too_large error"]
TooLarge --> |No| EmptyFile{"Empty data?"}
EmptyFile --> |Yes| InvalidFile["Return invalid_file error"]
EmptyFile --> |No| Pin["Call upload_to_ipfs"]
Pin --> Success["Return { cid, gateway_url }"]
Pin --> Failure["Return ipfs error with 502"]
```

**Diagram sources**
- [ipfs.py:41-83](file://backend/app/api/ipfs.py#L41-L83)

**Section sources**
- [ipfs.py:19-26](file://backend/app/api/ipfs.py#L19-L26)
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)

### IPFS Service Layer
The service layer abstracts two upload targets:

1. **Local Kubo daemon**: Uses `/api/v0/add` with multipart upload.
2. **Web3.Storage fallback**: Uses a bearer-token upload endpoint.

It raises `IPFSUploadError` with machine-readable codes such as:

- `ipfs_daemon_unreachable`: Local daemon cannot be contacted.
- `ipfs_daemon_error`: Local daemon responded with an unexpected or failing response.
- `web3_storage_not_configured`: Fallback token is missing.
- `web3_storage_unauthorized`: Token rejected by Web3.Storage.
- `web3_storage_unreachable`: Network failure reaching Web3.Storage.
- `web3_storage_error`: Unexpected or failing Web3.Storage response.
- `ipfs_upload_failed`: Both upload methods failed.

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
- [ipfs.py:28-35](file://backend/app/services/ipfs.py#L28-L35)
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

**Section sources**
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)

### Profile Metadata Pinning
Profile metadata is a small JSON document containing non-sensitive identity information:

- Role, full name, department, registration timestamp.
- Student-specific fields: roll number and batch.
- Faculty/HOD-specific fields: employee ID.
- Never includes email, password, or password hash.

Registration calls build the document and attempt to pin it. If pinning fails, the account is still created and the CID remains null until a backfill process runs.

```mermaid
flowchart TD
Build["Build non-sensitive profile document"] --> Serialize["Serialize to JSON bytes"]
Serialize --> TryPin["Call upload_to_ipfs"]
TryPin --> Pinned{"Pinning succeeded?"}
Pinned --> |Yes| StoreCID["Persist CID on profile or user row"]
Pinned --> |No| LogWarning["Log warning and return None"]
StoreCID --> Done(["Registration continues"])
LogWarning --> Done
```

**Diagram sources**
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)

**Section sources**
- [profile_metadata.py:1-83](file://backend/app/services/profile_metadata.py#L1-L83)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [auth.py:143-158](file://backend/app/api/auth.py#L143-L158)
- [auth.py:239-254](file://backend/app/api/auth.py#L239-L254)
- [auth.py:341-358](file://backend/app/api/auth.py#L341-L358)

### Grade Correction Evidence
Grade corrections use IPFS to anchor justification evidence:

- The backend serializes a structured evidence object including student ID, course code, old grade, new grade, justification, proposer, and timestamp.
- The JSON payload is pinned to IPFS and its CID is stored in the proposal mirror and sent on-chain.
- The request holds database locks through the IPFS pin and chain call to prevent concurrent conflicting proposals.

```mermaid
sequenceDiagram
participant Faculty as "Faculty Client"
participant GradesAPI as "POST /grades/corrections"
participant DB as "Database Lock"
participant IPFS as "upload_to_ipfs"
participant Audit as "RecordAuditTrail"
Faculty->>GradesAPI : "student_id, course_code, new_grade, justification"
GradesAPI->>DB : "Lock grade row"
GradesAPI->>GradesAPI : "Validate inputs"
GradesAPI->>IPFS : "Pin JSON evidence"
IPFS-->>GradesAPI : "CID"
GradesAPI->>Audit : "Propose change with CID"
Audit-->>GradesAPI : "Proposal result"
GradesAPI->>DB : "Create proposal mirror and lock"
DB-->>GradesAPI : "Success"
GradesAPI-->>Faculty : "Correction, CID, transaction info"
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)

**Section sources**
- [grades.py:1-28](file://backend/app/api/grades.py#L1-L28)
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)

### Frontend Evidence Helper
The frontend provides helper utilities that mirror backend policy:

- `uploadEvidence` sends a `FormData` payload to `/ipfs/upload`.
- `ipfsGatewayUrl` builds a local gateway URL for CIDs pinned on the local machine.
- Constants enforce the same 10 MB limit and allowed extensions as the backend.
- User-facing messages map backend check/error codes to readable text.

```mermaid
flowchart TD
SelectFile["User selects PDF/PNG/JPG"] --> ValidateFE["Frontend validates size and extension"]
ValidateFE --> |Invalid| ShowMessage["Show human-readable error"]
ValidateFE --> |Valid| FormData["Create FormData with file"]
FormData --> CallAPI["POST /ipfs/upload"]
CallAPI --> Response["Receive { cid, gateway_url }"]
Response --> UseCID["Store CID and display via gateway URL"]
```

**Diagram sources**
- [records.js:13-38](file://frontend/src/lib/records.js#L13-L38)
- [records.js:35-55](file://frontend/src/lib/records.js#L35-L55)

**Section sources**
- [records.js:1-55](file://frontend/src/lib/records.js#L1-L55)

### Configuration and Gateways
Configuration defines IPFS-related settings:

- `IPFS_API_URL`: Local Kubo daemon RPC address.
- `IPFS_GATEWAY_URL`: Optional local gateway address used by some components.
- `WEB3_STORAGE_TOKEN`: Free-tier token enabling the Web3.Storage fallback.

The evidence upload endpoint always returns a public gateway URL using `https://ipfs.io/ipfs/{cid}`. The frontend also constructs a local gateway URL for reliable access to locally pinned content.

**Section sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [ipfs.py:32-39](file://backend/app/api/ipfs.py#L32-L39)
- [records.js:13-20](file://frontend/src/lib/records.js#L13-L20)

## Dependency Analysis
The following diagram shows how modules depend on each other for IPFS operations:

```mermaid
graph LR
API_IPFS["app/api/ipfs.py"] --> SVC_IPFS["app/services/ipfs.py"]
API_AUTH["app/api/auth.py"] --> SVC_PROFILE["app/services/profile_metadata.py"]
SVC_PROFILE --> SVC_IPFS
API_GRADES["app/api/grades.py"] --> SVC_IPFS
CONFIG["app/config.py"] --> SVC_IPFS
FE_RECORDS["frontend/src/lib/records.js"] --> API_IPFS
```

**Diagram sources**
- [ipfs.py:15-16](file://backend/app/api/ipfs.py#L15-L16)
- [auth.py:35-38](file://backend/app/api/auth.py#L35-L38)
- [profile_metadata.py:19-21](file://backend/app/services/profile_metadata.py#L19-L21)
- [grades.py:40-42](file://backend/app/api/grades.py#L40-L42)
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [records.js:11-38](file://frontend/src/lib/records.js#L11-L38)

**Section sources**
- [ipfs.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [profile_metadata.py:1-83](file://backend/app/services/profile_metadata.py#L1-L83)
- [grades.py:1-45](file://backend/app/api/grades.py#L1-L45)
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [records.js:1-55](file://frontend/src/lib/records.js#L1-L55)

## Performance Considerations
- **File size limits**: Evidence is capped at 10 MB to avoid excessive memory buffering and slow uploads.
- **Timeout strategy**: Local daemon requests use shorter connect/read timeouts than Web3.Storage, reflecting expected network conditions.
- **Best-effort profile pinning**: Registration does not block on IPFS availability; missing CIDs are filled later by a backfill script.
- **Deterministic JSON payloads**: Grade correction evidence is serialized with sorted keys and UTF-8 encoding, improving reproducibility and reducing ambiguity.
- **Gateway choice**: The backend returns a public gateway URL, but the frontend prefers a local gateway for reliably serving locally pinned content.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### IPFS Connectivity Issues
Symptoms:
- Upload fails with a daemon-unreachable error.
- Health checks show IPFS is configured but unreachable.

Checks:
- Ensure the local IPFS daemon is running and listening at `IPFS_API_URL`.
- Verify network reachability from the backend process.
- Inspect logs for `ipfs_daemon_unreachable` or `ipfs_daemon_error`.

Remediation:
- Start the local IPFS daemon.
- Confirm `IPFS_API_URL` points to the correct Kubo RPC endpoint.
- If the daemon is intentionally unavailable, configure `WEB3_STORAGE_TOKEN` to enable the Web3.Storage fallback.

**Section sources**
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [test_ipfs_upload.py:104-112](file://backend/test_ipfs_upload.py#L104-L112)

### Web3.Storage Fallback Not Working
Symptoms:
- Error indicates Web3.Storage is not configured.
- Authentication or authorization errors from Web3.Storage.
- Network timeout when reaching the fallback endpoint.

Checks:
- Confirm `WEB3_STORAGE_TOKEN` is set in the backend environment.
- Validate the token’s permissions and expiration.
- Check outbound network access to `https://api.web3.storage/upload`.

Remediation:
- Add or refresh the token in the backend `.env`.
- Retry after correcting token configuration.
- Fall back to starting the local IPFS daemon if preferred.

**Section sources**
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

### Content Resolution Problems
Symptoms:
- CID returned successfully but the file cannot be retrieved.
- Public gateway returns missing content.
- Local gateway serves the file while public gateway does not.

Checks:
- Confirm the CID format matches expectations.
- Verify whether the content was pinned locally or to Web3.Storage.
- Prefer the local gateway URL for locally pinned content.
- Use the public gateway URL only when the content is publicly accessible.

Remediation:
- Re-upload the evidence to ensure it is pinned.
- Use the local gateway URL constructed by the frontend helper for development.
- For production, deploy a reliable IPFS gateway or pinning service.

**Section sources**
- [ipfs.py:32-39](file://backend/app/api/ipfs.py#L32-L39)
- [records.js:13-20](file://frontend/src/lib/records.js#L13-L20)
- [smoke_test_full.py:977-992](file://backend/smoke_test_full.py#L977-L992)

### Profile Metadata Missing CID
Symptoms:
- Registration succeeds but `profile_cid` is null.
- Backfill script reports missing CIDs.

Checks:
- Review backend logs for warnings about profile metadata pinning.
- Confirm IPFS availability during registration.
- Run the profile CID backfill script.

Remediation:
- Restore IPFS connectivity and rerun the backfill.
- Verify that the backfill script reads `IPFS_API_URL` and attempts to pin missing profiles.

**Section sources**
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [profile_metadata.py:47-59](file://backend/app/services/profile_metadata.py#L47-L59)
- [backfill_profile_cids.py:72-96](file://backend/backfill_profile_cids.py#L72-L96)

### Evidence Type or Size Validation Errors
Symptoms:
- Request rejected for missing fields, invalid file type, too large file, or invalid file.
- Frontend shows human-readable messages corresponding to backend checks.

Checks:
- Ensure the file extension is one of PDF, PNG, JPG, or JPEG.
- Ensure the file size is under 10 MB.
- Avoid sending contradictory MIME types.

Remediation:
- Convert or compress the evidence into an allowed format.
- Mirror frontend validation rules to reduce unnecessary network calls.

**Section sources**
- [ipfs.py:19-26](file://backend/app/api/ipfs.py#L19-L26)
- [ipfs.py:41-83](file://backend/app/api/ipfs.py#L41-L83)
- [records.js:35-55](file://frontend/src/lib/records.js#L35-L55)

## Conclusion
The IPFS integration provides decentralized storage for evidence and profile metadata while keeping blockchain records lightweight and verifiable through CID references. The implementation prioritizes:

- Clear validation and error reporting for evidence uploads.
- Resilient upload behavior with a local daemon and cloud fallback.
- Safe, non-sensitive profile metadata pinning.
- Deterministic JSON payloads for on-chain evidence anchoring.
- Practical gateway strategies for both local development and public accessibility.

For robust operation, maintain a running local IPFS daemon, configure the Web3.Storage token when needed, and use appropriate gateways for content resolution. When IPFS is temporarily unavailable, rely on the best-effort registration behavior and backfill processes to recover missing profile CIDs.

[No sources needed since this section summarizes without analyzing specific files]