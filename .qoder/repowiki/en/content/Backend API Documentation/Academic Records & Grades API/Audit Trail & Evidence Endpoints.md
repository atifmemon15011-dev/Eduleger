# Audit Trail & Evidence Endpoints

<cite>
**Referenced Files in This Document**   
- [records.py](file://backend/app/api/records.py)
- [ipfs.py](file://backend/app/api/ipfs.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [ipfs_service.py](file://backend/app/services/ipfs.py)
- [proposal_model.py](file://backend/app/models/proposal.py)
- [RecordAuditTrail.sol](file://contracts/contracts/RecordAuditTrail.sol)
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
This document specifies the audit trail and evidence management endpoints for the EduLedger system. It covers:
- Creating, approving, reading, and listing record-change proposals.
- Uploading evidence documents to IPFS and retrieving them by CID.
- The relationship between audit entries, blockchain transactions, IPFS CIDs, and on-chain events.
- Current pagination, filtering, and performance characteristics.
- Concrete API call examples for proposal creation, approval, retrieval, and evidence upload.

The audit trail is implemented as a multi-signature workflow: an instructor proposes a change with an IPFS CID pointing at supporting evidence; a Head of Department or Exam Controller approves it; once two valid signatures are collected, the proposal auto-executes and emits an immutable `RecordUpdated` event.

## Project Structure
The audit trail and evidence features span three layers:
- API layer: Flask routes under `backend/app/api`.
- Service layer: blockchain client, IPFS client, and model helpers under `backend/app/services` and `backend/app/models`.
- On-chain layer: Solidity contract `RecordAuditTrail` under `contracts/contracts`.

```mermaid
graph TB
Client["Client"] --> API_Records["Flask API<br/>GET /api/v1/records/<id><br/>GET /api/v1/records/pending<br/>POST /api/v1/records/propose<br/>POST /api/v1/records/<id>/approve"]
Client --> API_IPFS["Flask API<br/>POST /api/v1/ipfs/upload"]
API_Records --> Service_Audit["AuditTrail service<br/>services/audit_trail.py"]
API_IPFS --> Service_IPFS["IPFS service<br/>services/ipfs.py"]
Service_Audit --> Contract["RecordAuditTrail.sol"]
Service_IPFS --> Local_IPFS["Local IPFS daemon"]
Service_IPFS --> Web3Storage["Web3.Storage fallback"]
```

**Diagram sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [ipfs_service.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [RecordAuditTrail.sol:172-276](file://contracts/contracts/RecordAuditTrail.sol#L172-L276)

**Section sources**
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [ipfs.py:1-8](file://backend/app/api/ipfs.py#L1-L8)

## Core Components
- Record-change proposal endpoints: propose, approve, get-by-ID, list pending.
- IPFS evidence upload endpoint: multipart file upload returning CID and gateway URL.
- Blockchain integration: instructor proposes, approver co-signs, threshold execution emits `RecordUpdated`.
- Local mirror: a database table mirrors on-chain proposals for fast dashboard queries.

Key responsibilities:
- `backend/app/api/records.py`: HTTP routes and request validation.
- `backend/app/services/audit_trail.py`: Web3 client, transaction signing, event decoding, and proposal normalization.
- `backend/app/api/ipfs.py`: Evidence policy enforcement and IPFS upload orchestration.
- `backend/app/services/ipfs.py`: Local Kubo daemon and Web3.Storage fallback.
- `backend/app/models/proposal.py`: Local proposal schema and serialization.
- `contracts/contracts/RecordAuditTrail.sol`: Multi-sig proposal lifecycle and events.

**Section sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [ipfs_service.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [proposal_model.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [RecordAuditTrail.sol:24-66](file://contracts/contracts/RecordAuditTrail.sol#L24-L66)

## Architecture Overview
The audit trail integrates three systems:
1. HTTP API for clients.
2. IPFS for storing evidence documents.
3. Ethereum-compatible blockchain for anchoring proposals and executions.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant IPFSSvc as "IPFS Service"
participant LocalIPFS as "Local IPFS Daemon"
participant Web3S as "Web3.Storage"
participant AuditSvc as "AuditTrail Service"
participant Chain as "RecordAuditTrail Contract"
Client->>API : POST /api/v1/ipfs/upload (multipart file)
API->>IPFSSvc : upload_to_ipfs(file_bytes, filename)
IPFSSvc->>LocalIPFS : ipfs add
alt Local daemon reachable
LocalIPFS-->>IPFSSvc : {Hash : CID}
else Fallback
IPFSSvc->>Web3S : upload with token
Web3S-->>IPFSSvc : {cid}
end
IPFSSvc-->>API : CID
API-->>Client : 201 {cid, gateway_url}
Client->>API : POST /api/v1/records/propose {studentId, field, oldValue, newValue, ipfsCid}
API->>AuditSvc : propose_change(...)
AuditSvc->>Chain : proposeChange(studentId, field, oldValue, newValue, ipfsCid)
Chain-->>AuditSvc : ProposalCreated + ProposalSigned
AuditSvc-->>API : {proposal_id, transaction_hash, block_number, signer, status, event, proposal}
API-->>Client : 201 {status, proposal, onchain_proposal_id, ...}
```

**Diagram sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs_service.py:37-146](file://backend/app/services/ipfs.py#L37-L146)
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

## Detailed Component Analysis

### IPFS Evidence Upload
Endpoint: `POST /api/v1/ipfs/upload`
- Authentication: Required.
- Content-Type: `multipart/form-data`.
- Request body:
  - `file`: Binary file.
- Allowed types: PDF, PNG, JPG/JPEG.
- Size limit: 10 MB per file.
- Success response: `201 Created`
  - Fields:
    - `cid`: Content identifier string.
    - `gateway_url`: Public gateway URL using `https://ipfs.io/ipfs/<cid>`.
- Error responses:
  - `400 Bad Request` for missing fields, invalid type, empty file, or oversized file.
  - `502 Bad Gateway` for IPFS upload failures.

Example request:
```
POST /api/v1/ipfs/upload
Authorization: Bearer <token>
Content-Type: multipart/form-data

file: <binary PDF/PNG/JPG>
```

Example success response:
```json
{
  "cid": "QmX...",
  "gateway_url": "https://ipfs.io/ipfs/QmX..."
}
```

Implementation notes:
- The API validates extension and MIME type, enforces size limits, and delegates pinning to the IPFS service.
- The IPFS service tries the local Kubo daemon first; if unreachable, it falls back to Web3.Storage.
- Errors are normalized into machine-readable codes via `IPFSUploadError`.

**Section sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs_service.py:28-146](file://backend/app/services/ipfs.py#L28-L146)

### Record-Change Proposals
Endpoints:
- `POST /api/v1/records/propose`
- `POST /api/v1/records/<proposal_id>/approve`
- `GET /api/v1/records/<proposal_id>`
- `GET /api/v1/records/pending`

#### POST /api/v1/records/propose
- Authentication: Required; role `FACULTY`.
- Request body:
  - `studentId`: Positive integer.
  - `field`: Non-empty string (e.g., `"attendance"`).
  - `oldValue`: String current value.
  - `newValue`: String proposed value.
  - `ipfsCid`: Non-empty string referencing uploaded evidence.
- Validation rules:
  - Course-specific grades must use `/grades/corrections`; generic fields proceed here.
  - Empty or invalid fields return `400`.
- Success response: `201 Created`
  - Fields:
    - `status`: `"Pending"` or `"Executed"`.
    - `proposer_id`: Authenticated faculty user ID.
    - `proposal`: Serialized proposal object.
    - `onchain_proposal_id`: On-chain proposal ID.
    - `mirror_action`: `"created"` or `"updated"`.
    - `transaction_hash`: Hex-encoded transaction hash.
    - `block_number`: Block number where proposal was created.
    - `signer`: Instructor signer address.
    - `event`: Decoded `ProposalCreated` event data.
- Error responses:
  - `400` for invalid input.
  - `403` for insufficient role.
  - `404` if proposal not found on chain.
  - `409` for state conflicts (already executed, already signed).
  - `502` for blockchain or database errors.

Example request:
```
POST /api/v1/records/propose
Authorization: Bearer <faculty_token>
Content-Type: application/json

{
  "studentId": 2024001,
  "field": "attendance",
  "oldValue": "70",
  "newValue": "75",
  "ipfsCid": "QmEvidenceCID"
}
```

Example success response:
```json
{
  "status": "Pending",
  "proposer_id": 123,
  "proposal": {
    "id": 1,
    "studentId": 2024001,
    "field": "attendance",
    "oldValue": "70",
    "newValue": "75",
    "ipfsCid": "QmEvidenceCID",
    "onchainProposalId": 1,
    "status": "Pending",
    "createdAt": "2025-01-01T12:00:00Z"
  },
  "onchain_proposal_id": 1,
  "mirror_action": "created",
  "transaction_hash": "0xabc...",
  "block_number": 12345,
  "signer": "0xInstructorSigner",
  "event": {
    "proposalId": 1,
    "studentId": 2024001,
    "proposer": "0xInstructorSigner",
    "field": "attendance",
    "oldValue": "70",
    "newValue": "75",
    "ipfsCid": "QmEvidenceCID"
  }
}
```

#### POST /api/v1/records/<proposal_id>/approve
- Authentication: Required; role `HOD`.
- Path parameter:
  - `proposal_id`: On-chain proposal ID.
- Behavior:
  - Co-signs the proposal from the HOD signer.
  - If signature count reaches 2, the contract auto-executes and emits `RecordUpdated`.
  - Local mirror is updated when present.
- Success response: `200 OK`
  - Fields:
    - `status`: Updated proposal status.
    - `proposal_id`: On-chain proposal ID.
    - `transaction_hash`: Hex-encoded transaction hash.
    - `block_number`: Block number of approval.
    - `signer`: HOD signer address.
    - `role`: `"hod"`.
    - `signature_count`: Number of valid signatures.
    - `executed_at`: ISO timestamp when executed (null while pending).
    - `record_updated`: Boolean indicating whether `RecordUpdated` was emitted.
    - `event`: Decoded `RecordUpdated` event data when executed.
    - `local_record`: Whether a local mirror row exists.
- Error responses:
  - `403` for non-HOD roles.
  - `404` if proposal not found.
  - `409` if proposal already executed or already signed.
  - `502` for blockchain or database errors.

Example request:
```
POST /api/v1/records/1/approve
Authorization: Bearer <hod_token>
```

Example success response:
```json
{
  "status": "Executed",
  "proposal_id": 1,
  "transaction_hash": "0xdef...",
  "block_number": 12346,
  "signer": "0xHODSigner",
  "role": "hod",
  "signature_count": 2,
  "executed_at": "2025-01-01T12:05:00Z",
  "record_updated": true,
  "event": {
    "studentId": 2024001,
    "field": "attendance",
    "oldValue": "70",
    "newValue": "75",
    "timestamp": 1735742700,
    "ipfsCid": "QmEvidenceCID"
  },
  "local_record": true
}
```

#### GET /api/v1/records/<proposal_id>
- Authentication: Required.
- Path parameter:
  - `proposal_id`: On-chain proposal ID.
- Behavior:
  - Reads proposal details directly from the contract (source of truth).
  - Returns full proposal including signature count and status.
- Success response: `200 OK`
  - Fields:
    - `proposalId`: On-chain proposal ID.
    - `studentId`: Student ID.
    - `field`: Field being changed.
    - `oldValue`: Original value.
    - `newValue`: Proposed value.
    - `ipfsCid`: Evidence CID.
    - `proposer`: Instructor proposer address.
    - `status`: `"Pending"` or `"Executed"`.
    - `signatureCount`: Number of valid signatures.
    - `createdAt`: ISO timestamp of proposal creation.
    - `executedAt`: ISO timestamp of execution (null while pending).
- Error responses:
  - `404` if proposal not found.
  - `502` for blockchain errors.

Example request:
```
GET /api/v1/records/1
Authorization: Bearer <any_authenticated_token>
```

Example success response:
```json
{
  "proposalId": 1,
  "studentId": 2024001,
  "field": "attendance",
  "oldValue": "70",
  "newValue": "75",
  "ipfsCid": "QmEvidenceCID",
  "proposer": "0xInstructorSigner",
  "status": "Executed",
  "signatureCount": 2,
  "createdAt": "2025-01-01T12:00:00Z",
  "executedAt": "2025-01-01T12:05:00Z"
}
```

#### GET /api/v1/records/pending
- Authentication: Required; roles `FACULTY`, `HOD`, or `ADMIN`.
- Behavior:
  - Lists locally mirrored proposals still in `Pending` state.
  - Ordered by creation time descending.
- Success response: `200 OK`
  - Fields:
    - `pending`: Array of serialized proposal objects.
    - `count`: Number of pending proposals.
- Notes:
  - This endpoint reads the local mirror for performance; authoritative state is available via `GET /records/<id>`.

Example request:
```
GET /api/v1/records/pending
Authorization: Bearer <hod_token>
```

Example success response:
```json
{
  "pending": [
    {
      "id": 1,
      "studentId": 2024001,
      "field": "attendance",
      "oldValue": "70",
      "newValue": "75",
      "ipfsCid": "QmEvidenceCID",
      "onchainProposalId": 1,
      "status": "Pending",
      "createdAt": "2025-01-01T12:00:00Z"
    }
  ],
  "count": 1
}
```

**Section sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [proposal_model.py:30-82](file://backend/app/models/proposal.py#L30-L82)

### Relationship Between Audit Entries and Blockchain Transactions
- Each proposal is anchored on-chain via `proposeChange`, emitting `ProposalCreated` and `ProposalSigned`.
- Approvals emit additional `ProposalSigned` events and, upon reaching the required signature threshold, emit `RecordUpdated`.
- The backend normalizes on-chain struct returns into JSON fields matching the contract’s naming convention.
- Transaction hashes and block numbers are returned for every write operation.
- The local `Proposal` table mirrors on-chain state for fast dashboard queries but is not authoritative.

```mermaid
flowchart TD
Start(["Propose Change"]) --> Validate["Validate Input"]
Validate --> ChainCall["Call proposeChange()"]
ChainCall --> EventCreated{"ProposalCreated?"}
EventCreated --> |Yes| Normalize["Normalize Proposal Struct"]
EventCreated --> |No| CountFallback["Use proposalCount()"]
Normalize --> Mirror["Upsert Local Mirror"]
CountFallback --> Mirror
Mirror --> Response["Return 201 with proposal + tx metadata"]
```

**Diagram sources**
- [records.py:56-167](file://backend/app/api/records.py#L56-L167)
- [audit_trail.py:252-282](file://backend/app/services/audit_trail.py#L252-L282)
- [RecordAuditTrail.sol:172-201](file://contracts/contracts/RecordAuditTrail.sol#L172-L201)

**Section sources**
- [audit_trail.py:204-249](file://backend/app/services/audit_trail.py#L204-L249)
- [RecordAuditTrail.sol:85-109](file://contracts/contracts/RecordAuditTrail.sol#L85-L109)

### Evidence Retrieval and CID Verification
- Evidence is pinned to IPFS via `POST /api/v1/ipfs/upload`, returning a CID and a public gateway URL.
- Clients can retrieve evidence using the CID through any IPFS gateway.
- The backend does not provide a dedicated endpoint to fetch evidence by CID; instead, it returns the CID and gateway URL so clients can access the file directly.
- CID verification:
  - Use the returned `gateway_url` to download the file.
  - Compute the content hash and compare it with the CID to ensure integrity.
  - Alternatively, query the on-chain proposal via `GET /api/v1/records/<proposal_id>` and verify that the stored `ipfsCid` matches the expected CID.

Example retrieval:
```
GET https://ipfs.io/ipfs/QmEvidenceCID
```

Verification steps:
1. Download the file from the gateway URL.
2. Compute the SHA-256 or IPFS content hash depending on the CID format.
3. Compare with the CID returned by the upload endpoint or stored in the proposal.

**Section sources**
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [records.py:248-261](file://backend/app/api/records.py#L248-L261)

### Pagination, Filtering, and Query Capabilities
Current capabilities:
- `GET /api/v1/records/pending`:
  - Filters by status `Pending`.
  - Orders by creation time descending.
  - No explicit pagination parameters; returns all pending rows.
- `GET /api/v1/records/<proposal_id>`:
  - Retrieves a single proposal by on-chain ID.
- No endpoints currently support:
  - Querying by student ID across multiple proposals.
  - Querying by user or proposer beyond the authenticated context.
  - Time-range filtering for audit trails.
  - Explicit pagination parameters like `page` or `limit`.

Recommendations for large datasets:
- Introduce query parameters such as `studentId`, `status`, `date_from`, `date_to`, `page`, and `limit`.
- Add database indexes on frequently filtered columns (`student_id`, `status`, `created_at`).
- Implement cursor-based pagination for efficient scrolling through large result sets.
- Consider read replicas or caching for high-frequency dashboard queries.

[No sources needed since this section provides general guidance]

### Compliance Reports
There is no dedicated compliance report generation endpoint in the audit trail module. However, compliance-related data can be assembled from:
- Proposal records via `GET /api/v1/records/<proposal_id>` and `GET /api/v1/records/pending`.
- Evidence CIDs via `POST /api/v1/ipfs/upload` and subsequent gateway retrieval.
- On-chain events via direct blockchain queries to `RecordAuditTrail`.

For compliance reporting:
- Aggregate pending and executed proposals over a time range.
- Include transaction hashes, block numbers, signer addresses, and evidence CIDs.
- Export to CSV or PDF for auditing purposes.

[No sources needed since this section provides general guidance]

## Dependency Analysis
The audit trail depends on:
- Flask API routes for HTTP handling.
- AuditTrail service for blockchain interactions.
- IPFS service for evidence pinning.
- Database model for local proposal mirroring.
- Solidity contract for immutable audit anchors.

```mermaid
graph LR
RecordsAPI["records.py"] --> AuditService["audit_trail.py"]
RecordsAPI --> ProposalModel["proposal.py"]
IPFSAPI["ipfs.py"] --> IPFSService["ipfs_service.py"]
AuditService --> Contract["RecordAuditTrail.sol"]
IPFSService --> LocalDaemon["Local IPFS Daemon"]
IPFSService --> Web3Storage["Web3.Storage"]
```

**Diagram sources**
- [records.py:56-279](file://backend/app/api/records.py#L56-L279)
- [ipfs.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [audit_trail.py:252-331](file://backend/app/services/audit_trail.py#L252-L331)
- [ipfs_service.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [proposal_model.py:30-82](file://backend/app/models/proposal.py#L30-L82)
- [RecordAuditTrail.sol:172-276](file://contracts/contracts/RecordAuditTrail.sol#L172-L276)

**Section sources**
- [records.py:1-23](file://backend/app/api/records.py#L1-L23)
- [ipfs.py:1-8](file://backend/app/api/ipfs.py#L1-L8)

## Performance Considerations
- Blockchain calls:
  - Each proposal and approval involves network latency and gas estimation.
  - Transaction receipts are awaited with timeouts to avoid hanging requests.
- IPFS uploads:
  - Local daemon is preferred; fallback to Web3.Storage ensures availability.
  - File size limits prevent memory exhaustion.
- Local mirror:
  - Reduces chain scanning for dashboard queries.
  - Upserts by on-chain ID to handle redeployments.
- Recommendations:
  - Cache frequent reads of proposal details.
  - Use background jobs to sync chain events to the local mirror.
  - Monitor blockchain RPC health and implement retries for transient failures.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing or invalid IPFS CID:
  - Ensure evidence is uploaded via `POST /api/v1/ipfs/upload` before proposing.
  - Verify CID format and accessibility via gateway URL.
- Insufficient role:
  - Faculty can propose; only HOD can approve.
  - Check authentication token roles.
- Proposal not found:
  - Confirm the on-chain proposal ID is correct.
  - Use `GET /api/v1/records/<proposal_id>` to verify existence.
- Blockchain unavailable:
  - Ensure Hardhat node is running and RPC URL is configured.
  - Check contract deployment and address configuration.
- IPFS upload failure:
  - Verify local IPFS daemon is running or configure Web3.Storage token.
  - Check file type and size constraints.

**Section sources**
- [records.py:37-53](file://backend/app/api/records.py#L37-L53)
- [ipfs.py:41-83](file://backend/app/api/ipfs.py#L41-L83)
- [audit_trail.py:72-108](file://backend/app/services/audit_trail.py#L72-L108)

## Conclusion
The EduLedger audit trail and evidence management system provides a robust, multi-signature workflow for recording and verifying academic record changes. By combining IPFS-stored evidence with on-chain anchors, it ensures tamper-resistant auditability. While current endpoints cover core proposal and evidence operations, future enhancements should include advanced querying, pagination, and compliance report generation to support larger datasets and regulatory requirements.

[No sources needed since this section summarizes without analyzing specific files]