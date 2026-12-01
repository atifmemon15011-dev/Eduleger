# Authentication & Authorization API

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [students_api.py](file://backend/app/api/students.py)
- [directory_service.py](file://backend/app/services/directory.py)
- [profile_metadata_service.py](file://backend/app/services/profile_metadata.py)
- [ipfs_service.py](file://backend/app/services/ipfs.py)
- [ipfs_api.py](file://backend/app/api/ipfs.py)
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
9. [Conclusion](#conclusion)

## Introduction
This document specifies the authentication and authorization API for the system. It covers:
- Role-based user registration for HOD, faculty, and student accounts.
- Directory-gated student registration with institutional email validation.
- Login and profile retrieval endpoints.
- JWT token issuance, validation, and role-based access control.
- Non-sensitive profile metadata pinning to IPFS.
- Error handling patterns, security considerations, and integration points.

The API is exposed under the `/api/v1` base path. All JSON responses use a consistent error shape returned by the shared `api_error` helper, and successful responses include typed payloads per endpoint.

## Project Structure
The authentication and authorization functionality spans Flask API routes, service utilities, database models, configuration, and external integrations:

```mermaid
graph TB
Client["Client App"] --> API_V1["Flask API v1"]
API_V1 --> AuthRoutes["Authentication Routes<br/>/api/v1/auth/*"]
API_V1 --> StudentsRoutes["Student Identity Routes<br/>/api/v1/student/*"]
API_V1 --> IPFSAPI["IPFS Upload Endpoint<br/>/api/v1/ipfs/upload"]
AuthRoutes --> AuthService["Auth Service<br/>Password hashing + require_auth"]
AuthRoutes --> Models["Auth Models<br/>User, FacultyProfile, StudentProfile"]
AuthRoutes --> ProfileMeta["Profile Metadata Service<br/>build_document + pin"]
ProfileMeta --> IPFSService["IPFS Service<br/>upload_to_ipfs"]
AuthRoutes --> Config["Configuration<br/>JWT, domain, flags"]
```

**Diagram sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [auth_models.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [profile_metadata_service.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [ipfs_service.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [config.py:148-168](file://backend/app/config.py#L148-L168)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [auth_models.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [profile_metadata_service.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [ipfs_service.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [config.py:148-168](file://backend/app/config.py#L148-L168)

## Core Components
- Authentication routes define registration, login, and profile endpoints.
- The auth service provides Argon2id password hashing and a JWT route decorator for protected endpoints.
- Auth models define users, roles, and role-specific profiles.
- Profile metadata builds non-sensitive documents and pins them to IPFS.
- IPFS service uploads evidence or metadata to local Kubo or Web3.Storage fallback.
- Configuration centralizes JWT secrets, token lifetimes, institutional domain, and feature flags.

Key responsibilities:
- Registration enforces institutional identity rules and uniqueness constraints.
- Login issues an 8-hour HS256 JWT containing user identity and role.
- Protected endpoints validate tokens and optionally enforce roles.
- IPFS pinning is best-effort; failures do not block account creation.

**Section sources**
- [auth.py:78-358](file://backend/app/api/auth.py#L78-L358)
- [auth_service.py:19-35](file://backend/app/services/auth.py#L19-L35)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth_models.py:34-40](file://backend/app/models/auth.py#L34-L40)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [profile_metadata_service.py:24-44](file://backend/app/services/profile_metadata.py#L24-L44)
- [ipfs_service.py:122-146](file://backend/app/services/ipfs.py#L122-L146)
- [config.py:155-168](file://backend/app/config.py#L155-L168)

## Architecture Overview
The authentication flow uses Flask routes backed by services and models. Registration creates a User row and optional role profile, hashes passwords, and pins non-sensitive profile metadata to IPFS. Login validates credentials and returns a signed JWT. Protected endpoints use the `require_auth` decorator to decode and validate tokens, attach user context, and enforce roles when required.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AuthAPI as "Auth API"
participant DB as "Database"
participant Meta as "Profile Metadata"
participant IPFS as "IPFS"
Client->>AuthAPI : POST /api/v1/auth/register/{role}
AuthAPI->>DB : Validate inputs + uniqueness
AuthAPI->>DB : Create User (+ role profile if applicable)
AuthAPI->>Meta : build_document(user)
Meta->>IPFS : upload_to_ipfs(document)
IPFS-->>Meta : CID or failure
Meta-->>AuthAPI : CID or None
AuthAPI-->>Client : 201 {user, profile, profile_cid}
```

**Diagram sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [profile_metadata_service.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [ipfs_service.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

## Detailed Component Analysis

### Authentication Endpoints

#### Register HOD
- Method: `POST`
- URL: `/api/v1/auth/register/hod`
- Authentication: None
- Request body fields:
  - `employee_id`: string
  - `department`: string
  - `full_name`: string
  - `email`: string (institutional)
  - `password`: string
- Success response:
  - Status: `201`
  - Body: `{ message, user, verified: true, profile_cid }`
- Errors:
  - `400` missing fields
  - `403` not whitelisted
  - `409` email already registered

Validation and behavior:
- Checks against institutional whitelist using employee ID and email.
- Hashes password with Argon2id.
- Pins non-sensitive profile metadata to IPFS; `profile_cid` may be null if IPFS fails.

Example request:
```json
{
  "employee_id": "EMP123",
  "department": "Computer Science",
  "full_name": "Jane Doe",
  "email": "jane@gcu.edu.pk",
  "password": "SecurePass!"
}
```

Example success response:
```json
{
  "message": "HOD registered and auto-verified successfully",
  "user": {
    "id": 1,
    "role": "HOD",
    "email": "jane@gcu.edu.pk",
    "fullName": "Jane Doe",
    "department": "Computer Science",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "verified": true,
  "profile_cid": "Qm..."
}
```

**Section sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [profile_metadata_service.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)

#### Register Faculty
- Method: `POST`
- URL: `/api/v1/auth/register/faculty`
- Authentication: None
- Request body fields:
  - `employee_id`: string
  - `full_name`: string
  - `department`: string
  - `email`: string (must match institutional domain)
  - `password`: string
- Success response:
  - Status: `201`
  - Body: `{ message, user, profile, profile_cid }`
- Errors:
  - `400` missing fields or invalid email domain
  - `409` employee ID or email already registered

Validation and behavior:
- Validates institutional email domain via configuration.
- Ensures unique employee ID and email.
- Creates User and FacultyProfile; pins profile metadata.

Example request:
```json
{
  "employee_id": "FAC456",
  "full_name": "John Smith",
  "department": "Mathematics",
  "email": "john@gcu.edu.pk",
  "password": "FacultyPass!"
}
```

Example success response:
```json
{
  "message": "Faculty registered successfully",
  "user": {
    "id": 2,
    "role": "FACULTY",
    "email": "john@gcu.edu.pk",
    "fullName": "John Smith",
    "department": "Mathematics",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "profile": {
    "id": 1,
    "userId": 2,
    "employeeId": "FAC456",
    "profileCid": "Qm..."
  },
  "profile_cid": "Qm..."
}
```

**Section sources**
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth_models.py:132-157](file://backend/app/models/auth.py#L132-L157)
- [profile_metadata_service.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)

#### Register Student (Legacy Open Registration)
- Method: `POST`
- URL: `/api/v1/auth/register/student`
- Authentication: None
- Request body fields:
  - `full_name`: string
  - `roll_number`: string
  - `batch`: string
  - `department`: string
  - `email`: string (must match institutional domain)
  - `password`: string
- Success response:
  - Status: `201`
  - Body: `{ message, user, profile, profile_cid }`
- Errors:
  - `400` missing fields or invalid email domain
  - `403` open registration disabled (use directory registration)
  - `409` roll number or email already registered

Behavior:
- Requires explicit feature flag to enable legacy open registration.
- Validates institutional email domain.
- Creates User and StudentProfile; pins profile metadata.

Example request:
```json
{
  "full_name": "Alice Brown",
  "roll_number": "STU789",
  "batch": "2022-2026",
  "department": "Engineering",
  "email": "alice@gcu.edu.pk",
  "password": "StudentPass!"
}
```

Example success response:
```json
{
  "message": "Student registered successfully",
  "user": {
    "id": 3,
    "role": "STUDENT",
    "email": "alice@gcu.edu.pk",
    "fullName": "Alice Brown",
    "department": "Engineering",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "profile": {
    "id": 1,
    "userId": 3,
    "rollNumber": "STU789",
    "batch": "2022-2026",
    "programme": null,
    "profileCid": "Qm..."
  },
  "profile_cid": "Qm..."
}
```

**Section sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth_models.py:160-192](file://backend/app/models/auth.py#L160-L192)
- [profile_metadata_service.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)

#### Directory-Gated Student Registration
Two-step process:
1. Start: `POST /api/v1/auth/register/student/start`
   - Request body: `{ roll_number }`
   - Response: `{ message, expiresIn }`
   - Errors:
     - `400` invalid roll number
     - `404` roll absent from directory
     - `409` roll already claimed
     - `500` database error
2. Verify: `POST /api/v1/auth/register/student/verify`
   - Request body: `{ roll_number, code, password }`
   - Response: `{ message, token, user, section, expiresIn }`
   - Errors:
     - `400` missing or invalid fields
     - `401` invalid or expired code
     - `404` roll absent from directory
     - `409` roll already claimed, section mismatch, roll/email already registered
     - `500` database error

Behavior:
- Uses atomic directory planning and claims.
- Issues short-lived registration codes stored in Redis-backed storage.
- On verify, creates User, StudentProfile, and StudentSection membership.
- Pins profile metadata; returns login payload including JWT.

Example start request:
```json
{
  "roll_number": "STU789"
}
```

Example start response:
```json
{
  "message": "Registration code sent to the directory address",
  "expiresIn": 600
}
```

Example verify request:
```json
{
  "roll_number": "STU789",
  "code": "ABCDEF",
  "password": "StudentPass!"
}
```

Example verify success response:
```json
{
  "message": "Student registered successfully",
  "token": "eyJ...",
  "user": {
    "id": 3,
    "role": "STUDENT",
    "email": "alice@gcu.edu.pk",
    "fullName": "Alice Brown",
    "department": "Engineering",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "section": {
    "id": 10,
    "programme": "BS Computer Science",
    "batchYear": 2022,
    "letter": "A"
  },
  "expiresIn": 28800
}
```

Development-only code retrieval:
- Method: `GET`
- URL: `/api/v1/auth/register/student/dev-code/<roll_number>`
- Authentication: None
- Behavior: Only enabled via explicit development flag; returns current registration code if available.

**Section sources**
- [auth.py:475-592](file://backend/app/api/auth.py#L475-L592)
- [directory_service.py:1-157](file://backend/app/services/directory.py#L1-L157)
- [config.py:155-164](file://backend/app/config.py#L155-L164)

#### Login
- Method: `POST`
- URL: `/api/v1/auth/login`
- Authentication: None
- Request body fields:
  - `email`: string
  - `password`: string
- Success response:
  - Status: `200`
  - Body: `{ message, token, user, expiresIn }`
  - For students, includes `section`.
- Errors:
  - `400` missing fields
  - `401` invalid credentials
  - `403` account deactivated

Token details:
- Algorithm: HS256
- Expiration: 8 hours
- Claims include user ID, role, issued-at, and expiration time.

Example request:
```json
{
  "email": "alice@gcu.edu.pk",
  "password": "StudentPass!"
}
```

Example success response:
```json
{
  "message": "Login successful",
  "token": "eyJ...",
  "user": {
    "id": 3,
    "role": "STUDENT",
    "email": "alice@gcu.edu.pk",
    "fullName": "Alice Brown",
    "department": "Engineering",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "section": {
    "id": 10,
    "programme": "BS Computer Science",
    "batchYear": 2022,
    "letter": "A"
  },
  "expiresIn": 28800
}
```

**Section sources**
- [auth.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

#### Get Current User Profile
- Method: `GET`
- URL: `/api/v1/auth/me`
- Authentication: Required (`Authorization: Bearer <token>`)
- Success response:
  - Status: `200`
  - Body: `{ user, profile, profile_cid }`
  - For students, includes `section`.
- Errors:
  - `401` missing, invalid, or expired token
  - `404` user not found

Behavior:
- Decodes JWT and attaches user context.
- Returns role-specific profile data when present.
- Resolves `profile_cid` from role profile or user row.

Example request headers:
```
Authorization: Bearer eyJ...
```

Example success response:
```json
{
  "user": {
    "id": 3,
    "role": "STUDENT",
    "email": "alice@gcu.edu.pk",
    "fullName": "Alice Brown",
    "department": "Engineering",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "profile": {
    "id": 1,
    "userId": 3,
    "rollNumber": "STU789",
    "batch": "2022-2026",
    "programme": "BS Computer Science",
    "profileCid": "Qm..."
  },
  "profile_cid": "Qm...",
  "section": {
    "id": 10,
    "programme": "BS Computer Science",
    "batchYear": 2022,
    "letter": "A"
  }
}
```

**Section sources**
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Logout
There is no dedicated logout endpoint in the authentication module. Clients should invalidate their local JWT and stop sending it in subsequent requests. Server-side token revocation is not implemented in the referenced files.

[No sources needed since this section summarizes behavior without analyzing specific files]

### Student Identity and Device-Bound Biometric Flow
These endpoints are part of the student identity module and complement authentication:
- Enroll face: `POST /api/v1/student/enroll-face`
- Register device: `POST /api/v1/student/register-device`
- Enroll device secret: `POST /api/v1/students/device/enroll`
- Issue challenge: `GET /api/v1/students/identity/challenge`
- Verify device identity: `POST /api/v1/students/verify-identity-device`

All require a valid JWT with role `STUDENT`.

**Section sources**
- [students_api.py:76-126](file://backend/app/api/students.py#L76-L126)
- [students_api.py:129-179](file://backend/app/api/students.py#L129-L179)
- [students_api.py:182-261](file://backend/app/api/students.py#L182-L261)
- [students_api.py:264-276](file://backend/app/api/students.py#L264-L276)
- [students_api.py:279-366](file://backend/app/api/students.py#L279-L366)

### IPFS Evidence Upload
- Method: `POST`
- URL: `/api/v1/ipfs/upload`
- Authentication: Required (`Authorization: Bearer <token>`)
- Content type: `multipart/form-data`
- Allowed file types: PDF, PNG, JPG/JPEG
- Max size: 10 MB
- Success response:
  - Status: `201`
  - Body: `{ cid, gateway_url }`
- Errors:
  - `400` missing field, invalid type, too large, empty file
  - `502` IPFS upload failure

Behavior:
- Validates extension and MIME type.
- Reads limited bytes to avoid memory bloat.
- Uploads to local IPFS daemon first; falls back to Web3.Storage.

Example request:
```
POST /api/v1/ipfs/upload
Content-Type: multipart/form-data

file: evidence.pdf
```

Example success response:
```json
{
  "cid": "Qm...",
  "gateway_url": "https://ipfs.io/ipfs/Qm..."
}
```

**Section sources**
- [ipfs_api.py:29-83](file://backend/app/api/ipfs.py#L29-L83)
- [ipfs_service.py:122-146](file://backend/app/services/ipfs.py#L122-L146)

## Dependency Analysis
The authentication subsystem depends on:
- Database models for users, roles, and profiles.
- Auth service for password hashing and JWT protection.
- Configuration for JWT secret, token lifetime, institutional domain, and feature flags.
- IPFS service for non-sensitive profile metadata pinning.

```mermaid
graph LR
AuthAPI["Auth API"] --> AuthService["Auth Service"]
AuthAPI --> AuthModels["Auth Models"]
AuthAPI --> Config["Config"]
AuthAPI --> ProfileMeta["Profile Metadata"]
ProfileMeta --> IPFSService["IPFS Service"]
```

**Diagram sources**
- [auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [auth_models.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [profile_metadata_service.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [ipfs_service.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [config.py:155-168](file://backend/app/config.py#L155-L168)

**Section sources**
- [auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [auth_models.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [profile_metadata_service.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [ipfs_service.py:1-11](file://backend/app/services/ipfs.py#L1-L11)
- [config.py:155-168](file://backend/app/config.py#L155-L168)

## Performance Considerations
- Password hashing uses Argon2id, which is computationally intensive but secure; ensure appropriate server resources.
- JWT decoding and validation occur on every protected request; keep tokens small and avoid unnecessary claims.
- IPFS pinning is best-effort; network latency or unavailability does not block registration.
- Directory registration uses atomic operations and short-lived codes to reduce contention and improve security.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common errors and resolutions:
- Missing fields: Ensure all required fields are present and correctly typed.
- Invalid email domain: Confirm the email belongs to the configured institutional domain.
- Not whitelisted (HOD): Verify employee ID and email exist in the institutional whitelist.
- Already registered: Check for duplicate email, employee ID, or roll number.
- Token expired or invalid: Refresh the token after login; ensure the correct secret is configured.
- Account disabled: Contact an administrator to reactivate the account.
- IPFS upload failed: Check local IPFS daemon status or configure Web3.Storage token.

Security considerations:
- Passwords are hashed with Argon2id; never store or log plain text passwords.
- JWTs are signed with HS256 using a strong secret; rotate secrets regularly.
- Tokens expire after 8 hours; clients should handle expiration gracefully.
- Profile metadata excludes sensitive fields like email and password.

**Section sources**
- [auth.py:95-158](file://backend/app/api/auth.py#L95-L158)
- [auth.py:177-254](file://backend/app/api/auth.py#L177-L254)
- [auth.py:274-358](file://backend/app/api/auth.py#L274-L358)
- [auth.py:404-433](file://backend/app/api/auth.py#L404-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [profile_metadata_service.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [ipfs_api.py:78-83](file://backend/app/api/ipfs.py#L78-L83)

## Conclusion
The authentication and authorization API provides secure, role-based registration, login, and profile management with robust validation, IPFS-backed metadata pinning, and JWT-based access control. Directory-gated student registration ensures controlled enrollment, while best-effort IPFS pinning maintains resilience. Clients should handle token expiration, validate institutional identities, and follow the documented error patterns for reliable integration.

[No sources needed since this section summarizes without analyzing specific files]