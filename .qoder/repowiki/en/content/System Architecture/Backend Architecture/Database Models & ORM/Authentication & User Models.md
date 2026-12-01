# Authentication & User Models

<cite>
**Referenced Files in This Document**   
- [auth.py](file://backend/app/models/auth.py)
- [student.py](file://backend/app/models/student.py)
- [device_credential.py](file://backend/app/services/device_credential.py)
- [auth_api.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [extensions.py](file://backend/app/extensions.py)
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
This document describes the authentication and user management data model for the system, focusing on how institutional users are represented, validated, registered, and authenticated. It covers:

- The core identity models: `User`, `UserRole`, `InstitutionWhitelist`, `FacultyProfile`, and `StudentProfile`.
- Role-based access control through the `UserRole` enum and JWT-based authorization.
- Device binding and biometric enrollment flows for students.
- Practical examples of registration, profile retrieval, and permission checking.
- Security considerations for password hashing, token handling, session behavior, and device secrets.

The implementation uses SQLAlchemy models, Argon2id password hashing, JWT bearer tokens, and a challenge-response device credential mechanism backed by Redis or an in-memory fallback.

## Project Structure
The authentication and user model code is primarily located under the backend application:

- Data models live in `backend/app/models/`.
- API endpoints for registration and login live in `backend/app/api/auth.py`.
- Authentication utilities (password hashing, JWT decorator) live in `backend/app/services/auth.py`.
- Device credential logic lives in `backend/app/services/device_credential.py`.
- Shared database extension is defined in `backend/app/extensions.py`.

```mermaid
graph TB
subgraph "Backend Application"
Models["Models<br/>User, UserRole,<br/>FacultyProfile,<br/>StudentProfile,<br/>InstitutionWhitelist"]
API["API Layer<br/>Registration & Login Endpoints"]
AuthSvc["Auth Service<br/>Password Hashing & JWT Decorator"]
DeviceCred["Device Credential Service<br/>Challenge & HMAC Verification"]
Extensions["Extensions<br/>SQLAlchemy db"]
end
API --> Models
API --> AuthSvc
API --> Extensions
DeviceCred --> Extensions
```

**Diagram sources**
- [auth.py:71-117](file://backend/app/models/auth.py#L71-L117)
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [extensions.py:14-18](file://backend/app/extensions.py#L14-L18)

**Section sources**
- [auth.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [auth_api.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [extensions.py:1-12](file://backend/app/extensions.py#L1-L12)

## Core Components
This section documents the primary data entities and their relationships.

### UserRole Enum
`UserRole` defines the institutional roles used across the system:

- `ADMIN`
- `HOD`
- `FACULTY`
- `STUDENT`

It is stored as a database enum and also exposed via the `role` field on `User`.

**Section sources**
- [auth.py:28-40](file://backend/app/models/auth.py#L28-L40)

### InstitutionWhitelist
`InstitutionWhitelist` represents official university directory entries used to pre-verify HODs at registration time.

Key fields:
- `id`: Primary key.
- `employee_id`: Unique institutional employee identifier.
- `department`: Academic department name.
- `name`: Full name of the institution staff member.
- `email`: Institutional email address, unique and indexed.

Validation rules:
- `employee_id` and `email` must be present and unique.
- Used during HOD registration to ensure only whitelisted institutional staff can register.

**Section sources**
- [auth.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth_api.py:110-120](file://backend/app/api/auth.py#L110-L120)

### User
`User` is the core account row for all institutional roles.

Key fields:
- `id`: Primary key.
- `role`: Enum from `UserRole`.
- `email`: Unique institutional email.
- `password_hash`: Argon2id hashed password.
- `full_name`: Display name.
- `department`: Nullable; top-level roles may span departments.
- `created_at`: Timestamp.
- `is_active`: Boolean flag for account activation.
- `profile_cid`: Optional IPFS CID for pinned non-sensitive profile metadata.

Relationships:
- One-to-one with `FacultyProfile` via `faculty_profile`.
- One-to-one with `StudentProfile` via `student_profile`.

Validation rules:
- Email must be unique.
- Role must be one of the defined `UserRole` values.
- Password is never stored in plain text; it is hashed before persistence.

Serialization:
- `to_dict()` returns JSON-friendly fields without exposing `password_hash`.

**Section sources**
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

### FacultyProfile
`FacultyProfile` extends `User` for faculty members.

Key fields:
- `id`: Primary key.
- `user_id`: Foreign key to `User.id`, unique.
- `employee_id`: Unique faculty employee identifier.
- `profile_cid`: Optional IPFS CID for pinned profile metadata.

Validation rules:
- `user_id` must exist and be unique per faculty profile.
- `employee_id` must be unique across all faculty profiles.

Serialization:
- `to_dict()` exposes role-specific fields without sensitive data.

**Section sources**
- [auth.py:132-157](file://backend/app/models/auth.py#L132-L157)

### StudentProfile
`StudentProfile` extends `User` for student accounts.

Key fields:
- `id`: Primary key.
- `user_id`: Foreign key to `User.id`, unique.
- `roll_number`: Unique institutional roll number.
- `batch`: Academic cohort string.
- `programme`: Programme snapshot; nullable for legacy users.
- `profile_cid`: Optional IPFS CID for pinned profile metadata.

Validation rules:
- `user_id` must exist and be unique per student profile.
- `roll_number` must be unique across all student profiles.

Serialization:
- `to_dict()` exposes role-specific fields without sensitive data.

**Section sources**
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

### Student Identity and Device Binding
A separate `Student` model anchors a student’s identity to a registered device and optional biometric embeddings.

Key fields:
- `id`: Primary key.
- `name`: Student display name.
- `device_id`: Bound device identifier; unique across students.
- `device_secret`: Base64url-encoded 32-byte secret issued once during enrollment.
- `face_embedding`: JSON dict containing face embedding vector metadata.
- `periocular_embedding`: Reserved JSON dict for future anti-spoofing.

Validation rules:
- `device_id` is unique when bound.
- Embeddings are stored as structured JSON and should not be exposed directly via APIs.

Serialization:
- `to_dict()` exposes capability flags (`has_device_secret`, `has_face_embedding`, etc.) without raw vectors.

**Section sources**
- [student.py:19-53](file://backend/app/models/student.py#L19-L53)

## Architecture Overview
The authentication architecture combines:

- Role-based identity models (`User`, `FacultyProfile`, `StudentProfile`).
- Directory-backed verification (`InstitutionWhitelist`).
- JWT-based authorization with a custom Flask decorator.
- Device-bound biometric enrollment using challenge-response HMAC.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant API as "Auth API"
participant DB as "Database"
participant AuthSvc as "Auth Service"
participant DeviceCred as "Device Credential Service"
participant Redis as "Redis"
Client->>API : POST /auth/register/hod
API->>DB : Check InstitutionWhitelist
DB-->>API : Whitelist entry or none
API->>AuthSvc : hash_password(password)
AuthSvc-->>API : Hashed password
API->>DB : Create User(role=HOD)
API->>DB : Pin profile metadata and store CID
API-->>Client : 201 Registered
Client->>API : POST /auth/login
API->>DB : Load User by email
API->>AuthSvc : verify_password()
AuthSvc-->>API : Verified or not
API->>AuthSvc : require_auth() for protected routes
AuthSvc-->>API : g.user_id, g.role
API-->>Client : 200 JWT + user info
Client->>API : POST /students/device/enroll
API->>DeviceCred : generate_secret()
DeviceCred-->>API : base64url secret
API->>DB : Store device_secret on Student
API-->>Client : 201 Secret issued once
Client->>API : GET /students/identity/challenge
API->>DeviceCred : issue_challenge(student_id)
DeviceCred->>Redis : Set open challenge TTL
DeviceCred-->>API : challenge, ttl
API-->>Client : Challenge response
Client->>API : POST /students/verify-identity-device
API->>DeviceCred : expected_response(secret, challenge, device_id)
API->>DeviceCred : consume_challenge(student_id, challenge)
DeviceCred->>Redis : Delete open key, set used marker
DeviceCred-->>API : ok/expired/used
API-->>Client : Verification result
```

**Diagram sources**
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth_api.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

## Detailed Component Analysis

### Role-Based Access Control Through UserRole
`UserRole` provides a strict enumeration of allowed roles. The `User.role` column stores this enum, and API endpoints use it to determine profile behavior and permissions.

Authorization flow:
- Login endpoint verifies credentials and issues a JWT containing `user_id`, `role`, `iat`, and `exp`.
- Protected endpoints use `require_auth()` to validate the Bearer token and optionally enforce allowed roles.
- On success, `g.user_id`, `g.role`, and `g.auth_claims` are attached for downstream handlers.

```mermaid
flowchart TD
Start(["Request"]) --> HeaderCheck["Check Authorization header"]
HeaderCheck --> HasToken{"Bearer token present?"}
HasToken --> |No| MissingToken["Return 401 missing_token"]
HasToken --> |Yes| DecodeJWT["Decode JWT with HS256"]
DecodeJWT --> ValidToken{"Valid and not expired?"}
ValidToken --> |No| InvalidOrExpired["Return 401 invalid_token or token_expired"]
ValidToken --> |Yes| RoleCheck{"Role allowed?"}
RoleCheck --> |No| InsufficientRole["Return 403 insufficient_role"]
RoleCheck --> |Yes| AttachContext["Attach g.user_id, g.role, g.auth_claims"]
AttachContext --> HandleRoute["Execute route handler"]
MissingToken --> End(["Response"])
InvalidOrExpired --> End
InsufficientRole --> End
HandleRoute --> End
```

**Diagram sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth.py:28-40](file://backend/app/models/auth.py#L28-L40)
- [auth_api.py:375-387](file://backend/app/api/auth.py#L375-L387)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Device Binding Mechanism and Biometric Enrollment
The device binding mechanism ties a student identity to a specific device and uses a challenge-response protocol to prove possession of a secret stored securely on the device.

Process overview:
1. Enrollment: Server generates a 32-byte secret and stores it on the student record.
2. Challenge: Server issues a single-use challenge with a short TTL.
3. Verification: Client computes HMAC-SHA256(secret, challenge + ":" + device_id) and sends it back.
4. Consumption: Server consumes the challenge exactly once and validates the HMAC in constant time.

```mermaid
flowchart TD
EnrollStart["Enrollment Request"] --> GenerateSecret["Generate 32-byte secret"]
GenerateSecret --> StoreSecret["Store device_secret on Student"]
StoreSecret --> EnrollDone["Return secret once to client"]
ChallengeStart["Challenge Request"] --> IssueChallenge["issue_challenge(student_id)"]
IssueChallenge --> RedisSet["Set open challenge in Redis with TTL"]
RedisSet --> ChallengeDone["Return challenge and TTL"]
VerifyStart["Verification Request"] --> ComputeHMAC["Compute HMAC_SHA256(secret, challenge:device_id)"]
ComputeHMAC --> SendHMAC["Send hex HMAC to server"]
SendHMAC --> Expected["expected_response(secret, challenge, device_id)"]
Expected --> Consume["consume_challenge(student_id, challenge)"]
Consume --> RedisDelete["Delete open key, set used marker"]
RedisDelete --> Result{"Result"}
Result --> |ok| Success["Verification successful"]
Result --> |challenge_used| Replay["Replay detected"]
Result --> |challenge_expired| Expired["Challenge expired"]
```

**Diagram sources**
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

**Section sources**
- [student.py:27-42](file://backend/app/models/student.py#L27-L42)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)
- [device_credential.py:130-148](file://backend/app/services/device_credential.py#L130-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

### User Registration Flows
There are multiple registration paths depending on the role and verification method.

#### HOD Registration
- Validates against `InstitutionWhitelist` using `employee_id` and `email`.
- Checks that the email is not already registered.
- Creates `User(role=HOD)` with hashed password.
- Pins non-sensitive profile metadata and stores `profile_cid` on the `User` row.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Auth API"
participant DB as "Database"
participant Meta as "Profile Metadata"
Client->>API : POST /auth/register/hod
API->>DB : Lookup InstitutionWhitelist(employee_id, email)
DB-->>API : Entry found or not
API->>DB : Check email uniqueness
DB-->>API : Uniqueness result
API->>DB : Create User(role=HOD)
API->>Meta : Pin profile document
Meta-->>API : CID or None
API->>DB : Update User.profile_cid
API-->>Client : 201 Registered
```

**Diagram sources**
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)

**Section sources**
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)

#### Faculty Registration
- Validates institutional email domain.
- Ensures `employee_id` and `email` are unique.
- Creates `User(role=FACULTY)` and `FacultyProfile`.
- Pins profile metadata and stores `profile_cid` on `FacultyProfile`.

**Section sources**
- [auth_api.py:161-254](file://backend/app/api/auth.py#L161-L254)

#### Student Registration (Directory-Gated)
- Starts with a directory claim to obtain a registration code.
- Verifies the code and creates `User(role=STUDENT)` and `StudentProfile`.
- Optionally links the student to a section and pins profile metadata.

**Section sources**
- [auth_api.py:497-572](file://backend/app/api/auth.py#L497-L572)

### Profile Management Operations
After authentication, clients can retrieve the current user’s profile information.

- `/auth/me` returns the authenticated user’s basic profile, role-specific profile data, and `profile_cid`.
- For faculty and students, the role-specific profile is included if present.
- For HODs, `profile_cid` is taken from the `User` row since there is no role-specific profile.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Auth API"
participant DB as "Database"
Client->>API : GET /auth/me (Bearer token)
API->>DB : Load User by g.user_id
DB-->>API : User object
API->>API : Build role-specific profile dict
API->>API : Resolve profile_cid from profile or User
API-->>Client : 200 {user, profile, profile_cid}
```

**Diagram sources**
- [auth_api.py:436-472](file://backend/app/api/auth.py#L436-L472)

**Section sources**
- [auth_api.py:436-472](file://backend/app/api/auth.py#L436-L472)

### Permission Checking Patterns
Permission checks are performed at the API layer using:

- `require_auth()` decorator for JWT validation and optional role enforcement.
- Role-aware responses, such as including student section data only for `STUDENT` users.
- Explicit checks in registration and profile endpoints to ensure correct role assignment and data scoping.

Examples:
- Login payload includes role and expiration.
- Current user endpoint conditionally includes section data for students.
- Registration endpoints enforce role-specific uniqueness constraints.

**Section sources**
- [auth_api.py:375-387](file://backend/app/api/auth.py#L375-L387)
- [auth_api.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

## Dependency Analysis
The authentication and user management components have clear dependencies:

- `User` depends on `UserRole` enum and has relationships to `FacultyProfile` and `StudentProfile`.
- Registration endpoints depend on `InstitutionWhitelist` for HOD verification and on profile metadata services for CID pinning.
- Device credential service depends on Redis for challenge storage and falls back to in-memory state when Redis is unavailable.
- Authentication service depends on Argon2id for secure password hashing and PyJWT for token operations.
- Database access is centralized through the shared SQLAlchemy extension.

```mermaid
graph LR
UserRole["UserRole Enum"] --> User["User Model"]
User --> FacultyProfile["FacultyProfile"]
User --> StudentProfile["StudentProfile"]
InstitutionWhitelist["InstitutionWhitelist"] --> RegisterHOD["Register HOD Endpoint"]
AuthService["Auth Service"] --> RequireAuth["require_auth Decorator"]
DeviceCredential["Device Credential Service"] --> Redis["Redis"]
Extensions["SQLAlchemy Extension"] --> Models["All Models"]
```

**Diagram sources**
- [auth.py:28-117](file://backend/app/models/auth.py#L28-L117)
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [device_credential.py:73-98](file://backend/app/services/device_credential.py#L73-L98)
- [extensions.py:14-18](file://backend/app/extensions.py#L14-L18)

**Section sources**
- [auth.py:28-117](file://backend/app/models/auth.py#L28-L117)
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [device_credential.py:73-98](file://backend/app/services/device_credential.py#L73-L98)
- [extensions.py:14-18](file://backend/app/extensions.py#L14-L18)

## Performance Considerations
- Password hashing uses Argon2id, which is computationally intensive by design to resist brute-force attacks.
- JWT decoding and signature verification are lightweight but should be performed per request for protected endpoints.
- Device challenge issuance and consumption use Redis for distributed single-use semantics; the in-memory fallback is suitable for single-process demos but does not scale across processes.
- Profile metadata pinning to IPFS is asynchronous in effect: failures do not block registration, and a background process can backfill CIDs later.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

- **Invalid credentials**: Occurs when email is not found or password verification fails. Ensure the email exists and the password matches the stored Argon2id hash.
- **Account disabled**: The `is_active` flag on `User` is false. Reactivate the account or investigate administrative actions.
- **Missing or invalid token**: The `Authorization` header is missing, malformed, or the JWT is expired or invalid. Re-authenticate and ensure the token is passed correctly.
- **Insufficient role**: The requested endpoint requires a different role than the one in the JWT. Use a token with the appropriate role.
- **Challenge expired or used**: The device challenge was either past its TTL or already consumed. Request a new challenge and avoid replaying old responses.
- **Profile CID not stored**: IPFS pinning failed or the CID write failed. The registration still succeeds; a background backfill process can populate the CID later.

**Section sources**
- [auth_api.py:408-433](file://backend/app/api/auth.py#L408-L433)
- [auth_service.py:60-125](file://backend/app/services/auth.py#L60-L125)
- [device_credential.py:171-203](file://backend/app/services/device_credential.py#L171-L203)
- [auth_api.py:53-75](file://backend/app/api/auth.py#L53-L75)

## Conclusion
The authentication and user management system centers on a robust `User` model extended by role-specific profiles, strict role enumeration, and secure password handling. Authorization is implemented via JWT bearer tokens with a flexible decorator supporting role checks. Device binding and biometric enrollment provide a strong trust anchor for student identity verification using challenge-response HMAC. The design balances security, scalability, and operational resilience, with clear separation between identity models, API endpoints, and cryptographic utilities.

[No sources needed since this section summarizes without analyzing specific files]