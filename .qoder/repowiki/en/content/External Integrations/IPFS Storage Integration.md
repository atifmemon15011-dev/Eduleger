# IPFS Storage Integration

<cite>
**Referenced Files in This Document**
- [ipfs.py](file://backend/app/api/ipfs.py)
- [ipfs.py](file://backend/app/services/ipfs.py)
- [config.py](file://backend/app/config.py)
- [grades.py](file://backend/app/api/grades.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [records.js](file://frontend/src/lib/records.js)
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
This document explains the decentralized file storage integration used by the system to store immutable evidence for audit-trail records and grade corrections. Evidence is uploaded to an IPFS layer, producing a content identifier (CID). The CID is then anchored on-chain through the audit trail contract so that the evidence can be retrieved later using standard IPFS gateways.

The implementation supports:
- Multipart evidence uploads with type and size validation.
- Local IPFS daemon pinning as the primary path.
- Web3.Storage free-tier fallback when the local daemon is unreachable.
- CID-based retrieval via public and local gateway URLs.
- Integration with the audit trail workflow for immutable record-change evidence.

## Project Structure
The IPFS integration spans backend API routes, a dedicated service module, configuration, frontend helpers, and end-to-end tests.

```mermaid
graph TB
Client["Client or Frontend"] --> ApiIPFS["Backend IPFS API<br/>POST /api/v1/ipfs/upload"]
ApiGrades["Backend Grades API<br/>Grade correction flow"] --> ServiceIPFS["IPFS Service<br/>upload_to_ipfs()"]
ApiIPFS --> ServiceIPFS
ServiceIPFS --> Kubo["Local IPFS Daemon<br/>Kubo RPC"]
ServiceIPFS --> Web3Storage["Web3.Storage Fallback"]
ServiceIPFS --> AuditTrail["Audit Trail Service<br/>on-chain proposal"]
AuditTrail --> Blockchain["RecordAuditTrail Contract"]
FrontendRecords["Frontend Records Helpers<br/>gateway URL + uploadEvidence()"] --> ApiIPFS
```

**Diagram sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [records.js:18-33](file://frontend/src/lib/records.js#L18-L33)

**Section sources**
- [ipfs.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [records.js:1-36](file://frontend/src/lib/records.js#L1-L36)

## Core Components
- IPFS API endpoint: validates multipart evidence, enforces allowed types and size limits, calls the IPFS service, and returns a CID plus a public gateway URL.
- IPFS service: pins files to a local Kubo daemon first; if the daemon is unreachable, it falls back to Web3.Storage. It raises structured errors for both paths.
- Configuration: exposes IPFS API URL, local gateway URL, and Web3.Storage token.
- Grade correction integration: converts justification metadata into JSON evidence, pins it to IPFS, and passes the CID to the audit trail proposal.
- Frontend helpers: provide a local gateway URL builder and a function to call the backend upload endpoint.
- End-to-end test: exercises authentication, upload, CID validation, gateway reachability, and error cases.

**Section sources**
- [ipfs.py:19-83](file://backend/app/api/ipfs.py#L19-L83)
- [ipfs.py:28-146](file://backend/app/services/ipfs.py#L28-L146)
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [records.js:18-33](file://frontend/src/lib/records.js#L18-L33)
- [test_ipfs_upload.py:115-152](file://backend/test_ipfs_upload.py#L115-L152)

## Architecture Overview
The evidence storage architecture uses content addressing rather than server-side file paths. A client uploads a file to the backend; the backend pins it to IPFS and receives a CID. That CID becomes the immutable reference for the evidence. For audit-related changes, the CID is included in the on-chain proposal so that anyone can later retrieve the original evidence from any IPFS gateway.

```mermaid
sequenceDiagram
participant FE as "Frontend"
participant API as "IPFS API"
participant SVC as "IPFS Service"
participant KUBO as "Local IPFS Daemon"
participant W3S as "Web3.Storage"
participant AUDIT as "Audit Trail Service"
participant CHAIN as "RecordAuditTrail Contract"
FE->>API : POST /api/v1/ipfs/upload (multipart file)
API->>API : validate type, size, empty body
API->>SVC : upload_to_ipfs(file_bytes, filename)
alt Local daemon reachable
SVC->>KUBO : add file
KUBO-->>SVC : CID
else Local daemon unreachable
SVC->>W3S : upload with bearer token
W3S-->>SVC : CID
end
SVC-->>API : CID
API-->>FE : {cid, gateway_url}
Note over FE,AUDIT : For grade corrections, the frontend or business flow also calls the grades API, which pins evidence JSON and anchors the CID on-chain.
```

**Diagram sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

## Detailed Component Analysis

### IPFS API Endpoint
Responsibilities:
- Accept multipart uploads with a `file` field.
- Enforce allowed evidence types: PDF, PNG, JPG/JPEG.
- Reject missing fields, invalid types, oversized files, and empty bodies.
- Call the IPFS service and return a CID plus a public gateway URL.
- Map IPFS service failures to HTTP 502 responses with structured error shapes.

Key behaviors:
- Allowed extensions are checked against a fixed mapping.
- Declared MIME types are validated unless they are generic octet-stream.
- File reads are limited to one byte above the maximum to avoid buffering large payloads.
- Successful uploads return HTTP 201 with `cid` and `gateway_url`.

```mermaid
flowchart TD
Start(["POST /api/v1/ipfs/upload"]) --> CheckFile["Check 'file' field exists"]
CheckFile --> |Missing| ErrorMissing["Return 400 missing_fields"]
CheckFile --> ValidateExt["Validate extension and MIME type"]
ValidateExt --> |Invalid| ErrorType["Return 400 invalid_file_type"]
ValidateExt --> ReadLimit["Read up to limit+1 bytes"]
ReadLimit --> TooLarge{"Length > 10 MB?"}
TooLarge --> |Yes| ErrorSize["Return 400 file_too_large"]
TooLarge --> |No| EmptyBody{"Data empty?"}
EmptyBody --> |Yes| ErrorEmpty["Return 400 invalid_file"]
EmptyBody --> |No| Upload["Call upload_to_ipfs()"]
Upload --> Success["Return 201 {cid, gateway_url}"]
Upload --> IPFSError["Catch IPFSUploadError -> 502"]
```

**Diagram sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)

**Section sources**
- [ipfs.py:19-83](file://backend/app/api/ipfs.py#L19-L83)

### IPFS Service and Fallback Strategy
Responsibilities:
- Pin file bytes to IPFS and return the CID.
- Try the local Kubo daemon first.
- Fall back to Web3.Storage only when the local daemon is unreachable.
- Raise structured `IPFSUploadError` exceptions with machine-readable codes.

Fallback logic:
- If the local daemon connection fails, the service attempts Web3.Storage.
- If the local daemon responds with an error, that error is surfaced directly without falling back.
- If both methods fail, a combined failure code is raised.

```mermaid
flowchart TD
Entry(["upload_to_ipfs(bytes, filename)"]) --> TryLocal["_add_to_local_daemon()"]
TryLocal --> LocalOK{"Local success?"}
LocalOK --> |Yes| ReturnCID["Return CID"]
LocalOK --> |No| CheckCode{"Error code = ipfs_daemon_unreachable?"}
CheckCode --> |No| Reraise["Reraise local error"]
CheckCode --> |Yes| TryWeb3["_upload_to_web3_storage()"]
TryWeb3 --> Web3OK{"Web3.Storage success?"}
Web3OK --> |Yes| ReturnCID
Web3OK --> |No| Combined["Raise ipfs_upload_failed with both failures"]
```

**Diagram sources**
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)

Configuration keys used by this component:
- `IPFS_API_URL`: local Kubo RPC base URL.
- `WEB3_STORAGE_TOKEN`: bearer token for Web3.Storage fallback.

**Section sources**
- [ipfs.py:18-25](file://backend/app/services/ipfs.py#L18-L25)
- [ipfs.py:28-146](file://backend/app/services/ipfs.py#L28-L146)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

### Audit Trail Integration for Immutable Evidence
The audit trail system anchors record changes on-chain. For grade corrections, the backend creates JSON evidence containing student context, course code, old and new grades, justification, proposer, and timestamp. That JSON is pinned to IPFS, and its CID is passed to the audit trail proposal.

Key integration points:
- Grade correction endpoint builds evidence JSON and calls `upload_to_ipfs`.
- On IPFS success, it calls `audit_trail.propose_change` with the CID.
- The audit trail service sends a transaction to `RecordAuditTrail.proposeChange`, including the CID.
- The contract stores the CID as part of the proposal state.

```mermaid
sequenceDiagram
participant FE as "Frontend"
participant Grades as "Grades API"
participant IPFS as "IPFS Service"
participant Audit as "Audit Trail Service"
participant Chain as "RecordAuditTrail Contract"
FE->>Grades : propose_grade_correction(student_id, course_code, new_grade, justification)
Grades->>Grades : build evidence JSON
Grades->>IPFS : upload_to_ipfs(evidence_json, filename)
IPFS-->>Grades : ipfs_cid
Grades->>Audit : propose_change(student_id, field, old_grade, new_grade, ipfs_cid)
Audit->>Chain : proposeChange(...)
Chain-->>Audit : proposal_id, event, receipt
Audit-->>Grades : on-chain result
Grades-->>FE : correction response with ipfs_cid
```

**Diagram sources**
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

**Section sources**
- [grades.py:15-20](file://backend/app/api/grades.py#L15-L20)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

### Frontend Gateway URL Generation and Upload Helper
The frontend provides:
- A helper to generate a local gateway URL for a CID.
- A function to upload evidence via the backend’s `/api/v1/ipfs/upload` endpoint.

Important note:
- The frontend comment indicates that only the local gateway reliably serves CIDs pinned on the local machine, even though the backend returns a public `ipfs.io` gateway URL.

```mermaid
flowchart TD
CID["CID from backend"] --> BuildURL["ipfsGatewayUrl(cid)"]
BuildURL --> LocalURL["http://localhost:8080/ipfs/<cid>"]
Upload["uploadEvidence(file)"] --> FormData["FormData with 'file'"]
FormData --> Backend["POST /api/v1/ipfs/upload"]
Backend --> Response["{cid, gateway_url}"]
```

**Diagram sources**
- [records.js:18-33](file://frontend/src/lib/records.js#L18-L33)

**Section sources**
- [records.js:1-36](file://frontend/src/lib/records.js#L1-L36)

### End-to-End Test Coverage
The test script validates:
- Authentication before calling protected endpoints.
- Health check and IPFS configuration presence.
- Successful upload returning a valid CID and expected gateway URL.
- Public gateway reachability.
- Rejection of missing files, wrong file types, and oversized files.

It also documents CID shape expectations:
- Local Kubo daemon may return CIDv0 values.
- Web3.Storage fallback returns CIDv1 values.

**Section sources**
- [test_ipfs_upload.py:1-26](file://backend/test_ipfs_upload.py#L1-L26)
- [test_ipfs_upload.py:115-152](file://backend/test_ipfs_upload.py#L115-L152)
- [test_ipfs_upload.py:155-188](file://backend/test_ipfs_upload.py#L155-L188)

## Dependency Analysis
The IPFS integration depends on several environment-driven components:

```mermaid
graph LR
Config["app/config.py"] --> API["app/api/ipfs.py"]
Config --> Service["app/services/ipfs.py"]
API --> Service
API --> Grades["app/api/grades.py"]
Grades --> Service
Service --> Kubo["Local IPFS Daemon"]
Service --> Web3["Web3.Storage"]
Grades --> Audit["app/services/audit_trail.py"]
Audit --> Contract["RecordAuditTrail Contract"]
```

**Diagram sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs.py:37-146](file://backend/app/services/ipfs.py#L37-L146)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

Coupling and cohesion observations:
- The IPFS service is cohesive around pinning and fallback behavior.
- The IPFS API is thin and focused on request validation and response shaping.
- Grade correction couples IPFS pinning with audit trail anchoring, making the CID central to the workflow.
- Configuration is centralized, keeping IPFS settings accessible across modules.

**Section sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)
- [ipfs.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [grades.py:185-206](file://backend/app/api/grades.py#L185-L206)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)

## Performance Considerations
- Evidence size limit: files are capped at 10 MB to prevent excessive memory usage and long uploads.
- Read-limit strategy: the API reads at most `limit + 1` bytes to reject oversized uploads early.
- Timeouts:
  - Local daemon requests use a short connect timeout and longer read timeout.
  - Web3.Storage requests use slightly higher timeouts to accommodate network variability.
- Fallback cost: falling back to Web3.Storage adds external network latency and depends on token availability.
- CID shape differences:
  - Local Kubo may produce CIDv0 identifiers.
  - Web3.Storage produces CIDv1 identifiers.
  - Clients should accept both forms.

Recommendations:
- Keep evidence small and relevant.
- Prefer local IPFS daemon operation for predictable performance.
- Configure a reliable local gateway for development and internal access.
- Monitor Web3.Storage token validity and quota limits.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

Common issues and resolutions:

- Local IPFS daemon unreachable:
  - Symptom: IPFS upload fails with a daemon-unreachable error.
  - Resolution: Ensure the local IPFS daemon is running and `IPFS_API_URL` points to the correct address.
  - Behavior: The service falls back to Web3.Storage if configured.

- Web3.Storage not configured:
  - Symptom: Fallback upload fails because no token is set.
  - Resolution: Set `WEB3_STORAGE_TOKEN` in the backend environment.

- Invalid evidence type:
  - Symptom: Upload rejected with invalid file type.
  - Resolution: Upload only PDF, PNG, JPG, or JPEG files.

- File too large:
  - Symptom: Upload rejected because the file exceeds 10 MB.
  - Resolution: Reduce file size or split evidence into smaller attachments where possible.

- Empty or missing file:
  - Symptom: Upload rejected due to missing or empty file field.
  - Resolution: Ensure multipart form data includes a non-empty `file` field.

- Gateway URL not serving content:
  - Symptom: Public gateway returns non-200 status.
  - Resolution: Content pinned locally may not yet propagate to the public network; use the local gateway for immediate access.

- Audit trail CID errors:
  - Symptom: On-chain proposal fails due to empty or invalid CID.
  - Resolution: Confirm that IPFS pinning succeeded before proposing the change.

**Section sources**
- [ipfs.py:41-83](file://backend/app/api/ipfs.py#L41-L83)
- [ipfs.py:37-119](file://backend/app/services/ipfs.py#L37-L119)
- [test_ipfs_upload.py:155-188](file://backend/test_ipfs_upload.py#L155-L188)

## Conclusion
The IPFS storage integration provides a robust, decentralized evidence layer for audit-trail records and grade corrections. By combining local IPFS pinning with a Web3.Storage fallback, the system remains resilient while preserving immutability through CID-based content addressing. The CID is anchored on-chain, enabling verifiable retrieval through any IPFS gateway. Proper configuration of IPFS endpoints and tokens, along with adherence to evidence policies, ensures reliable operation across development and production environments.

[No sources needed since this section summarizes without analyzing specific files]