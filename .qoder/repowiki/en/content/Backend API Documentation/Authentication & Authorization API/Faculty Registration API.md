# Faculty Registration API

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [profile_metadata.py](file://backend/app/services/profile_metadata.py)
- [ipfs_client.py](file://backend/app/services/ipfs.py)
- [config.py](file://backend/app/config.py)
- [errors.py](file://backend/app/api/errors.py)
- [test_auth.py](file://backend/test_auth.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Endpoint Summary](#endpoint-summary)
3. [Request Schema](#request-schema)
4. [Validation Rules](#validation-rules)
5. [Processing Flow](#processing-flow)
6. [Response Schema](#response-schema)
7. [Error Responses](#error-responses)
8. [IPFS Profile Metadata and CID Storage](#ipfs-profile-metadata-and-cid-storage)
9. [Practical Examples](#practical-examples)
10. [Architecture Overview](#architecture-overview)
11. [Detailed Component Analysis](#detailed-component-analysis)
12. [Dependency Analysis](#dependency-analysis)
13. [Performance Considerations](#performance-considerations)
14. [Troubleshooting Guide](#troubleshooting-guide)
15. [Conclusion](#conclusion)

## Introduction
This document provides comprehensive API documentation for the faculty member registration endpoint: `POST /api/v1/auth/register/faculty`. It explains how the endpoint validates institutional email domains, enforces employee ID uniqueness, detects email conflicts, creates both a `User` account and a `FacultyProfile`, pins non-sensitive profile metadata to IPFS, stores the resulting content identifier (CID), and returns structured success or error responses.

The implementation is part of the backend authentication module and integrates with configuration-driven domain validation, database models, shared error formatting, and IPFS pinning utilities.

## Endpoint Summary
- **Method:** `POST`
- **Path:** `/api/v1/auth/register/faculty`
- **Purpose:** Register a new faculty member using an institutional email and unique employee ID.
- **Authentication:** None; this is a public registration endpoint.
- **Success status:** `201 Created`
- **Main responsibilities:**
  - Validate required fields.
  - Validate that the email belongs to the configured institutional domain.
  - Check that the employee ID is not already registered.
  - Check that the email is not already associated with another user.
  - Create a `User` record with role `FACULTY`.
  - Create a linked `FacultyProfile` record.
  - Pin non-sensitive profile metadata to IPFS and store the CID.
  - Return both the created user and profile objects.

**Section sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)

## Request Schema
The request body must be JSON and include all of the following fields:

| Field | Type | Required | Description | Validation Notes |
|---|---|---:|---|---|
| `employee_id` | string | Yes | Official faculty employee identifier | Must be non-empty after trimming whitespace |
| `full_name` | string | Yes | Full name of the faculty member | Must be non-empty after trimming whitespace |
| `department` | string | Yes | Academic department name | Must be non-empty after trimming whitespace |
| `email` | string | Yes | Institutional email address | Trimmed and normalized to lowercase before validation |
| `password` | string | Yes | Plain text password used to create a secure hash | No explicit length or complexity rules are enforced by this endpoint |

If any required field is missing or empty, the endpoint returns a `400 Bad Request` error indicating missing fields.

**Section sources**
- [auth.py:177-190](file://backend/app/api/auth.py#L177-L190)

## Validation Rules
The endpoint applies validation in a strict order:

1. **Required field validation**
   - All five fields must be present and non-empty.
   - Missing or blank values produce a `400` response with check `request` and error code `missing_fields`.

2. **Institutional email domain validation**
   - The email domain is compared against the `INSTITUTION_EMAIL_DOMAIN` configuration value.
   - By default, the expected domain is `gcu.edu.pk`.
   - Acceptable forms include the exact domain or subdomains ending with `.gcu.edu.pk`.
   - Invalid domains produce a `400` response with check `email` and error code `invalid_email_domain`.

3. **Employee ID uniqueness check**
   - The system checks whether the provided `employee_id` already exists in `FacultyProfile`.
   - Duplicate employee IDs produce a `409 Conflict` response with check `faculty` and error code `employee_id_already_registered`.

4. **Email conflict detection**
   - The system checks whether the provided email already exists in the `User` table.
   - Duplicate emails produce a `409 Conflict` response with check `user` and error code `email_already_registered`.

```mermaid
flowchart TD
Start(["POST /api/v1/auth/register/faculty"]) --> Parse["Parse JSON body"]
Parse --> RequiredFields{"All required fields present?"}
RequiredFields --> |No| MissingFields["Return 400 missing_fields"]
RequiredFields --> |Yes| ValidateDomain["Validate institutional email domain"]
ValidateDomain --> DomainValid{"Domain valid?"}
DomainValid --> |No| InvalidDomain["Return 400 invalid_email_domain"]
DomainValid --> |Yes| CheckEmployeeId["Check employee_id uniqueness"]
CheckEmployeeId --> EmployeeExists{"Employee ID already registered?"}
EmployeeExists --> |Yes| DuplicateEmployeeId["Return 409 employee_id_already_registered"]
EmployeeExists --> |No| CheckEmail["Check email uniqueness"]
CheckEmail --> EmailExists{"Email already registered?"}
EmailExists --> |Yes| DuplicateEmail["Return 409 email_already_registered"]
EmailExists --> |No| CreateUser["Create User and FacultyProfile"]
CreateUser --> PinMetadata["Pin profile metadata to IPFS"]
PinMetadata --> Success["Return 201 with user, profile, and profile_cid"]
```

**Diagram sources**
- [auth.py:177-254](file://backend/app/api/auth.py#L177-L254)

**Section sources**
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)
- [auth.py:177-218](file://backend/app/api/auth.py#L177-L218)
- [config.py:158](file://backend/app/config.py#L158)

## Processing Flow
When the request passes validation, the endpoint performs the following steps:

1. Hash the password using the shared authentication service.
2. Create a `User` object with:
   - Role set to `FACULTY`.
   - Normalized email.
   - Provided full name and department.
   - Active status enabled.
3. Flush the database session to obtain the generated user ID.
4. Create a `FacultyProfile` object linked to the user by `user_id` and storing the `employee_id`.
5. Commit both records.
6. Build a non-sensitive profile metadata document.
7. Pin the document to IPFS and store the returned CID on the faculty profile.
8. Return a `201` response containing:
   - A success message.
   - The serialized `User` object.
   - The serialized `FacultyProfile` object.
   - The optional `profile_cid`.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AuthAPI as "register_faculty()"
participant DB as "Database"
participant Metadata as "profile_metadata.build_document()"
participant IPFS as "IPFS pinning"
Client->>AuthAPI : POST /api/v1/auth/register/faculty
AuthAPI->>AuthAPI : Validate required fields
AuthAPI->>AuthAPI : Validate institutional email domain
AuthAPI->>DB : Check employee_id uniqueness
AuthAPI->>DB : Check email uniqueness
AuthAPI->>DB : Create User(FACULTY)
AuthAPI->>DB : Create FacultyProfile
AuthAPI->>DB : Commit transaction
AuthAPI->>Metadata : Build non-sensitive profile document
AuthAPI->>IPFS : Pin document and get CID
IPFS-->>AuthAPI : CID or null
AuthAPI-->>Client : 201 {message, user, profile, profile_cid}
```

**Diagram sources**
- [auth.py:220-254](file://backend/app/api/auth.py#L220-L254)
- [profile_metadata.py:24-44](file://backend/app/services/profile_metadata.py#L24-L44)

**Section sources**
- [auth.py:220-254](file://backend/app/api/auth.py#L220-L254)

## Response Schema

### Successful Response
**Status:** `201 Created`

| Field | Type | Description |
|---|---|---|
| `message` | string | Human-readable success message |
| `user` | object | Serialized `User` record |
| `profile` | object | Serialized `FacultyProfile` record |
| `profile_cid` | string or null | IPFS CID of the pinned profile metadata, or null if pinning failed |

#### `user` Object
| Field | Type | Description |
|---|---|---|
| `id` | integer | Database-generated user identifier |
| `role` | string | Always `FACULTY` for this endpoint |
| `email` | string | Normalized institutional email |
| `fullName` | string | Faculty full name |
| `department` | string | Academic department |
| `createdAt` | string | ISO timestamp of account creation |
| `isActive` | boolean | Account activation status |

#### `profile` Object
| Field | Type | Description |
|---|---|---|
| `id` | integer | Database-generated faculty profile identifier |
| `userId` | integer | Foreign key to the created `User` |
| `employeeId` | string | Unique institutional employee identifier |
| `profileCid` | string or null | IPFS CID stored on the profile row |

**Section sources**
- [auth.py:244-254](file://backend/app/api/auth.py#L244-L254)
- [auth_models.py:119-129](file://backend/app/models/auth.py#L119-L129)
- [auth_models.py:150-157](file://backend/app/models/auth.py#L150-L157)

## Error Responses

### Missing Fields
**Status:** `400 Bad Request`  
**Check:** `request`  
**Error Code:** `missing_fields`  
**Cause:** One or more required fields (`employee_id`, `full_name`, `department`, `email`, `password`) are missing or empty.

### Invalid Institutional Email Domain
**Status:** `400 Bad Request`  
**Check:** `email`  
**Error Code:** `invalid_email_domain`  
**Cause:** The email does not end with the configured institutional domain.

### Duplicate Employee ID
**Status:** `409 Conflict`  
**Check:** `faculty`  
**Error Code:** `employee_id_already_registered`  
**Cause:** The provided `employee_id` already exists in `FacultyProfile`.

### Duplicate Email
**Status:** `409 Conflict`  
**Check:** `user`  
**Error Code:** `email_already_registered`  
**Cause:** The provided email is already associated with another `User` account.

All errors use the shared error helper, which returns a consistent structure containing `error`, `check`, and `message`.

**Section sources**
- [auth.py:184-218](file://backend/app/api/auth.py#L184-L218)
- [errors.py:12-14](file://backend/app/api/errors.py#L12-L14)

## IPFS Profile Metadata and CID Storage
During successful faculty registration, the system builds a small, non-sensitive profile metadata document and attempts to pin it to IPFS.

### What Is Pinned
The pinned document contains only safe, non-sensitive information:
- Role
- Full name
- Department
- Registration timestamp
- Employee ID for faculty accounts

It explicitly excludes:
- Email address
- Password
- Password hash

### How CID Storage Works
1. The endpoint calls the profile metadata builder to construct the document.
2. The metadata service pins the document using the IPFS client.
3. If pinning succeeds, the returned CID is stored on the `FacultyProfile.profile_cid` column.
4. If pinning fails, the registration still succeeds, but `profile_cid` is `null`.
5. A background backfill process can later populate missing CIDs.

### IPFS Fallback Behavior
The IPFS client first tries the local Kubo daemon configured via `IPFS_API_URL`. If the local daemon is unreachable, it falls back to Web3.Storage using `WEB3_STORAGE_TOKEN`. Failures are logged and surfaced through `IPFSUploadError`, but registration remains resilient because CID storage is best-effort.

```mermaid
flowchart TD
BuildDoc["Build non-sensitive profile document"] --> Encode["Encode document to JSON bytes"]
Encode --> TryLocal["Try local IPFS daemon"]
TryLocal --> LocalOK{"Local daemon reachable?"}
LocalOK --> |Yes| GetCID["Get CID from local daemon"]
LocalOK --> |No| TryWeb3["Try Web3.Storage fallback"]
TryWeb3 --> Web3OK{"Web3.Storage available?"}
Web3OK --> |Yes| GetCID
Web3OK --> |No| LogWarning["Log warning and return null CID"]
GetCID --> StoreCID["Store CID on FacultyProfile"]
StoreCID --> Done([Registration complete])
LogWarning --> Done
```

**Diagram sources**
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [ipfs_client.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)

**Section sources**
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [profile_metadata.py:1-12](file://backend/app/services/profile_metadata.py#L1-L12)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [ipfs_client.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

## Practical Examples

### Successful Faculty Registration
A valid request uses an institutional email matching the configured domain and a unique employee ID.

**Example Request Body**
```json
{
  "employee_id": "EMP-10042",
  "full_name": "Dr. Ayesha Khan",
  "department": "Computer Science",
  "email": "ayesha.khan@gcu.edu.pk",
  "password": "secure-password-here"
}
```

**Expected Success Response**
```json
{
  "message": "Faculty registered successfully",
  "user": {
    "id": 1,
    "role": "FACULTY",
    "email": "ayesha.khan@gcu.edu.pk",
    "fullName": "Dr. Ayesha Khan",
    "department": "Computer Science",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "profile": {
    "id": 1,
    "userId": 1,
    "employeeId": "EMP-10042",
    "profileCid": "QmXyZ..."
  },
  "profile_cid": "QmXyZ..."
}
```

### Invalid Institutional Email Domain
Using a personal email such as `@gmail.com` when the configured domain is `gcu.edu.pk` results in a domain validation error.

**Example Request Body**
```json
{
  "employee_id": "EMP-10043",
  "full_name": "Ali Raza",
  "department": "Mathematics",
  "email": "ali.raza@gmail.com",
  "password": "secure-password-here"
}
```

**Expected Error Response**
```json
{
  "error": "invalid_email_domain",
  "check": "email",
  "message": "Email must belong to institutional domain '@gcu.edu.pk'"
}
```

### Existing Employee ID
Submitting a duplicate `employee_id` produces a conflict response even if the email is different.

**Example Request Body**
```json
{
  "employee_id": "EMP-10042",
  "full_name": "Another Faculty Member",
  "department": "Physics",
  "email": "other.faculty@gcu.edu.pk",
  "password": "secure-password-here"
}
```

**Expected Error Response**
```json
{
  "error": "employee_id_already_registered",
  "check": "faculty",
  "message": "Faculty member with employee ID 'EMP-10042' is already registered"
}
```

### Existing Email
Submitting an email already associated with another user produces a conflict response.

**Example Request Body**
```json
{
  "employee_id": "EMP-10044",
  "full_name": "New Faculty Member",
  "department": "Chemistry",
  "email": "ayesha.khan@gcu.edu.pk",
  "password": "secure-password-here"
}
```

**Expected Error Response**
```json
{
  "error": "email_already_registered",
  "check": "user",
  "message": "A user with email 'ayesha.khan@gcu.edu.pk' is already registered"
}
```

**Section sources**
- [test_auth.py:221-269](file://backend/test_auth.py#L221-L269)
- [auth.py:192-218](file://backend/app/api/auth.py#L192-L218)

## Architecture Overview
The faculty registration endpoint sits at the intersection of API routing, business validation, data persistence, and decentralized storage.

```mermaid
graph TB
Client["HTTP Client"] --> AuthAPI["Flask API<br/>register_faculty()"]
AuthAPI --> Config["Configuration<br/>INSTITUTION_EMAIL_DOMAIN"]
AuthAPI --> Models["Database Models<br/>User, FacultyProfile"]
AuthAPI --> MetadataService["Profile Metadata Service<br/>build_document(), pin()"]
MetadataService --> IPFSClient["IPFS Client<br/>upload_to_ipfs()"]
Models --> Database["Relational Database"]
IPFSClient --> LocalIPFS["Local IPFS Daemon"]
IPFSClient --> Web3Storage["Web3.Storage Fallback"]
```

**Diagram sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth_models.py:71-157](file://backend/app/models/auth.py#L71-L157)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [ipfs_client.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [config.py:148-158](file://backend/app/config.py#L148-L158)

## Detailed Component Analysis

### Faculty Registration Endpoint
The `register_faculty()` function implements the core registration workflow. It parses the request, validates inputs, enforces uniqueness constraints, persists records, and returns structured responses.

Key behaviors:
- Uses `request.get_json(silent=True)` to safely parse JSON.
- Trims and normalizes input values.
- Validates institutional email domain using `_validate_institution_email`.
- Checks `FacultyProfile.employee_id` uniqueness.
- Checks `User.email` uniqueness.
- Creates `User` with `UserRole.FACULTY`.
- Creates `FacultyProfile` linked by `user_id`.
- Pins profile metadata and stores CID.
- Returns both `user` and `profile` objects.

```mermaid
classDiagram
class RegisterFacultyEndpoint {
+parse_request_body()
+validate_required_fields()
+validate_institutional_email()
+check_employee_id_uniqueness()
+check_email_uniqueness()
+create_user_and_profile()
+pin_profile_metadata()
+return_response()
}
```

**Diagram sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)

**Section sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)

### Data Models
The authentication and profile models define the persistent schema used during registration.

#### User Model
- Stores role, email, password hash, full name, department, timestamps, active status, and optional profile CID.
- Provides relationships to role-specific profiles.
- Exposes a dictionary view that omits sensitive fields like password hashes.

#### FacultyProfile Model
- Links a `User` to an institutional `employee_id`.
- Stores its own optional `profile_cid`.
- Enforces uniqueness on `employee_id`.

```mermaid
erDiagram
USER {
int id PK
enum role
string email UK
string password_hash
string full_name
string department
datetime created_at
boolean is_active
string profile_cid
}
FACULTY_PROFILE {
int id PK
int user_id FK UK
string employee_id UK
string profile_cid
}
USER ||--o| FACULTY_PROFILE : "has one"
```

**Diagram sources**
- [auth_models.py:71-157](file://backend/app/models/auth.py#L71-L157)

**Section sources**
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth_models.py:132-157](file://backend/app/models/auth.py#L132-L157)

### Profile Metadata Service
The profile metadata service separates concerns between document construction and IPFS pinning.

Responsibilities:
- Build a non-sensitive JSON document based on user role and identifiers.
- Attempt to pin the document to IPFS.
- Return `None` when IPFS is unavailable instead of failing registration.
- Support backfilling CIDs for existing users.

**Section sources**
- [profile_metadata.py:1-12](file://backend/app/services/profile_metadata.py#L1-L12)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [profile_metadata.py:62-82](file://backend/app/services/profile_metadata.py#L62-L82)

### IPFS Client
The IPFS client handles low-level uploads and fallback behavior.

Responsibilities:
- Upload to local Kubo daemon first.
- Fall back to Web3.Storage when the local daemon is unreachable.
- Raise typed `IPFSUploadError` exceptions with machine-readable codes.
- Return a CID string on success.

**Section sources**
- [ipfs_client.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [ipfs_client.py:28-35](file://backend/app/services/ipfs.py#L28-L35)
- [ipfs_client.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

### Configuration
The endpoint depends on environment-driven configuration:

| Configuration Key | Default Value | Purpose |
|---|---:|---|
| `INSTITUTION_EMAIL_DOMAIN` | `gcu.edu.pk` | Defines the allowed institutional email domain |
| `IPFS_API_URL` | `http://127.0.0.1:5001` | Local IPFS daemon API URL |
| `WEB3_STORAGE_TOKEN` | empty | Optional Web3.Storage bearer token for fallback pinning |

**Section sources**
- [config.py:148-158](file://backend/app/config.py#L148-L158)

## Dependency Analysis
The faculty registration flow has clear layered dependencies:

- The API layer depends on:
  - Configuration for domain validation.
  - Database models for persistence.
  - Shared error formatting.
  - Profile metadata service for document building and pinning.
- The profile metadata service depends on:
  - IPFS client for storage.
  - Utility functions for timestamps and serialization.
- The IPFS client depends on:
  - HTTP libraries for local and cloud storage APIs.
  - Application configuration for endpoints and tokens.

```mermaid
graph LR
API["auth.register_faculty()"] --> Models["User, FacultyProfile"]
API --> Errors["api_error()"]
API --> Metadata["profile_metadata.build_document(), pin()"]
Metadata --> IPFS["upload_to_ipfs()"]
IPFS --> Local["Local IPFS Daemon"]
IPFS --> Cloud["Web3.Storage"]
API --> Config["INSTITUTION_EMAIL_DOMAIN"]
```

**Diagram sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [errors.py:12-14](file://backend/app/api/errors.py#L12-L14)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [ipfs_client.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [config.py:158](file://backend/app/config.py#L158)

**Section sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [ipfs_client.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

## Performance Considerations
- **Database operations:** Two writes occur per successful registration: one `User` row and one `FacultyProfile` row. The endpoint flushes after creating the user to obtain the ID before creating the profile.
- **Uniqueness checks:** Two read queries run before writes to prevent duplicates. These checks should remain fast due to indexed columns on `email` and `employee_id`.
- **IPFS pinning:** IPFS operations are asynchronous from the perspective of registration resilience. Because CID storage is best-effort, slow or unavailable IPFS services do not block registration.
- **Password hashing:** Password hashing occurs once per registration and uses a secure algorithm. Clients should avoid retrying unnecessarily to reduce redundant hashing overhead.
- **Network timeouts:** The IPFS client uses separate timeouts for local and cloud uploads to balance responsiveness and reliability.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Issues

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `400 missing_fields` | One or more required fields are missing or empty | Ensure `employee_id`, `full_name`, `department`, `email`, and `password` are provided |
| `400 invalid_email_domain` | Email does not match `INSTITUTION_EMAIL_DOMAIN` | Use an institutional email such as `@gcu.edu.pk` or configure the correct domain |
| `409 employee_id_already_registered` | Duplicate faculty employee ID | Use a new, unique employee ID |
| `409 email_already_registered` | Email already exists in the system | Use a different institutional email |
| `profile_cid` is null | IPFS pinning failed | Verify local IPFS daemon or Web3.Storage configuration; run the CID backfill process |
| Registration succeeds but login fails | Incorrect password or inactive account | Reset credentials or verify account activation separately |

### Debugging Tips
- Inspect the `check` and `error` fields in error responses to identify the failing validation stage.
- Confirm that `INSTITUTION_EMAIL_DOMAIN` matches the intended institutional domain.
- Check application logs for IPFS warnings when `profile_cid` is null.
- Use the test cases as reference for expected status codes and error structures.

**Section sources**
- [auth.py:184-218](file://backend/app/api/auth.py#L184-L218)
- [profile_metadata.py:47-59](file://backend/app/services/profile_metadata.py#L47-L59)
- [test_auth.py:221-269](file://backend/test_auth.py#L221-L269)

## Conclusion
The `POST /api/v1/auth/register/faculty` endpoint provides a robust, validation-first faculty registration flow. It enforces institutional email domain compliance, prevents duplicate employee IDs and emails, creates both a `User` and a `FacultyProfile`, and attempts to pin non-sensitive profile metadata to IPFS while remaining resilient to storage failures. Clients should validate their requests against the documented schema, handle the defined error responses, and treat `profile_cid` as optional due to best-effort IPFS pinning.

[No sources needed since this section summarizes without analyzing specific files]