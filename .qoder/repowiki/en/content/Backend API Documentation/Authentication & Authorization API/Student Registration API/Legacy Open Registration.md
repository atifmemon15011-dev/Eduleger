# Legacy Open Registration

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [config.py](file://backend/app/config.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [DEMO_RESET.md](file://backend/DEMO_RESET.md)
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
This document explains the legacy open registration endpoint `POST /api/v1/auth/register/student`. It is intentionally disabled by default and must be explicitly enabled through the `GRANDFATHER_OPEN_REGISTRATION` environment flag. When enabled, it accepts student data directly from clients, validates institutional email format, checks uniqueness constraints, assigns the `STUDENT` role immediately, creates both a user account and a student profile without directory verification, and pins non-sensitive profile metadata to IPFS.

The endpoint is deprecated because it bypasses the directory-gated registration flow that verifies identity against institutional records before creating an account.

## Project Structure
The legacy registration logic lives in the backend authentication API module. Configuration for the feature flag is loaded from environment variables. The database models define the user account, roles, and student profile structures used during registration.

```mermaid
graph TB
Client["Client"] --> AuthAPI["Authentication API<br/>POST /api/v1/auth/register/student"]
AuthAPI --> Config["Configuration<br/>GRANDFATHER_OPEN_REGISTRATION"]
AuthAPI --> Models["Database Models<br/>User, StudentProfile, UserRole"]
AuthAPI --> IPFS["IPFS Metadata Pinning"]
Models --> Database["Database"]
```

**Diagram sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [config.py:155-164](file://backend/app/config.py#L155-L164)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [config.py:1-15](file://backend/app/config.py#L1-L15)

## Core Components
- **Legacy student registration endpoint**: Accepts direct student registration when the grandfather flag is enabled.
- **Feature flag configuration**: Reads `GRANDFATHER_OPEN_REGISTRATION` from environment variables; defaults to disabled.
- **Role assignment**: Automatically assigns the `STUDENT` role to newly created accounts.
- **Student profile creation**: Creates a student profile with roll number and batch.
- **Email validation**: Validates that the email belongs to the configured institutional domain.
- **Uniqueness enforcement**: Prevents duplicate roll numbers and duplicate emails.
- **IPFS metadata pinning**: Pins non-sensitive profile metadata and stores its CID.

**Section sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [config.py:155-164](file://backend/app/config.py#L155-L164)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)

## Architecture Overview
The legacy registration flow is a straightforward request-processing pipeline. It does not interact with the directory service or require a registration code.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Auth API"
participant Config as "Config"
participant DB as "Database"
participant IPFS as "IPFS"
Client->>API : POST /api/v1/auth/register/student
API->>Config : Check GRANDFATHER_OPEN_REGISTRATION
Config-->>API : Enabled or Disabled
alt Flag Disabled
API-->>Client : 403 open_registration_disabled
else Flag Enabled
API->>API : Validate required fields
API->>API : Validate institutional email domain
API->>DB : Check roll_number uniqueness
DB-->>API : Uniqueness result
API->>DB : Check email uniqueness
DB-->>API : Uniqueness result
API->>DB : Create User(STUDENT)
API->>DB : Create StudentProfile
API->>IPFS : Pin profile metadata
IPFS-->>API : CID or null
API-->>Client : 201 registration response
end
```

**Diagram sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [config.py:163-164](file://backend/app/config.py#L163-L164)

## Detailed Component Analysis

### Endpoint Behavior and Security Model
The endpoint first checks whether `GRANDFATHER_OPEN_REGISTRATION` is enabled. If disabled, it returns a `403` error indicating that open registration is disabled and directing callers to use the directory registration start-and-verify flow. When enabled, it logs a warning that the legacy open student registration path was used.

This design makes the endpoint opt-in only. It should not be enabled in production unless there is a controlled migration scenario.

**Section sources**
- [auth.py:274-276](file://backend/app/api/auth.py#L274-L276)
- [config.py:163-164](file://backend/app/config.py#L163-L164)

### Request Schema
The endpoint expects a JSON body containing:
- `full_name`: Required string.
- `roll_number`: Required string; unique across students.
- `batch`: Required string; academic cohort such as `2022-2026`.
- `department`: Required string.
- `email`: Required string; normalized to lowercase.
- `password`: Required string; hashed before storage.

All text fields are trimmed. Empty values after trimming are treated as missing.

**Section sources**
- [auth.py:277-291](file://backend/app/api/auth.py#L277-L291)

### Validation Rules
1. **Required fields**: Missing any of `full_name`, `roll_number`, `batch`, `department`, `email`, or `password` returns a `400` error with a missing-fields message.
2. **Institutional email domain**: The email must belong to the configured `INSTITUTION_EMAIL_DOMAIN`. By default, this is `gcu.edu.pk`. Invalid domains return a `400` error.
3. **Roll number uniqueness**: A student profile with the same roll number already exists returns a `409` conflict.
4. **Email uniqueness**: A user with the same email already exists returns a `409` conflict.

These validations occur before any database writes.

**Section sources**
- [auth.py:285-319](file://backend/app/api/auth.py#L285-L319)
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)

### Role Assignment and Account Creation
On successful validation:
- A `User` record is created with `role=STUDENT`.
- The password is hashed using the application’s password hashing utility.
- The user is marked active.
- A `StudentProfile` record is created with the provided roll number and batch.
- The database transaction is committed.

This means the account becomes usable immediately after registration. There is no directory verification step.

**Section sources**
- [auth.py:321-339](file://backend/app/api/auth.py#L321-L339)
- [auth_models.py:34-40](file://backend/app/models/auth.py#L34-L40)
- [auth_models.py:71-117](file://backend/app/models/auth.py#L71-L117)
- [auth_models.py:160-192](file://backend/app/models/auth.py#L160-L192)

### Profile Metadata and IPFS
After the user and student profile are created, the system builds non-sensitive profile metadata and attempts to pin it to IPFS. The resulting CID is stored on the student profile. If IPFS is unavailable or the write fails, the registration still succeeds, but the CID may remain null and can later be backfilled by a maintenance script.

**Section sources**
- [auth.py:341-346](file://backend/app/api/auth.py#L341-L346)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)

### Response Schema
A successful registration returns HTTP `201` with:
- `message`: Success message.
- `user`: Serialized user object including id, role, email, fullName, department, createdAt, and isActive.
- `profile`: Serialized student profile including userId, rollNumber, batch, programme, and profileCid.
- `profile_cid`: The pinned IPFS CID if available, otherwise null.

The response does not include the password or password hash.

**Section sources**
- [auth.py:348-358](file://backend/app/api/auth.py#L348-L358)
- [auth_models.py:119-129](file://backend/app/models/auth.py#L119-L129)
- [auth_models.py:183-192](file://backend/app/models/auth.py#L183-L192)

### Error Responses
| Condition | Status Code | Error Category | Meaning |
|---|---:|---|---|
| Feature flag disabled | `403` | `directory.open_registration_disabled` | Open registration is disabled; use directory registration start and verify. |
| Missing required fields | `400` | `request.missing_fields` | One or more required fields are empty or absent. |
| Invalid institutional email domain | `400` | `email.invalid_email_domain` | Email does not match the configured institutional domain. |
| Duplicate roll number | `409` | `student.roll_number_already_registered` | A student profile with the same roll number already exists. |
| Duplicate email | `409` | `user.email_already_registered` | A user with the same email already exists. |

**Section sources**
- [auth.py:274-319](file://backend/app/api/auth.py#L274-L319)

### Migration Guidance
The preferred registration path is the directory-gated flow:
1. Start registration with `POST /api/v1/auth/register/student/start`.
2. Verify with `POST /api/v1/auth/register/student/verify`.

That flow verifies the roll number against the directory, prevents reuse, enforces section consistency, consumes a one-time registration code, and creates the student account with stronger identity assurance.

For legacy systems still calling the open registration endpoint:
- Keep `GRANDFATHER_OPEN_REGISTRATION` disabled unless you are actively migrating old clients.
- Prefer migrating clients to the directory-based registration flow.
- Use the development-only dev-code endpoint only when explicitly enabled through `ALLOW_DEV_CODE_ENDPOINT`.

**Section sources**
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)

## Dependency Analysis
The legacy registration endpoint depends on:
- Flask request handling and configuration access.
- Application configuration for the feature flag and institutional email domain.
- Database models for users, student profiles, and roles.
- Password hashing utilities.
- IPFS metadata pinning utilities.

```mermaid
graph LR
RegisterStudent["register_student()"] --> ConfigCheck["GRANDFATHER_OPEN_REGISTRATION"]
RegisterStudent --> EmailValidation["_validate_institution_email()"]
RegisterStudent --> UserModel["User model"]
RegisterStudent --> StudentProfileModel["StudentProfile model"]
RegisterStudent --> UserRoleEnum["UserRole.STUDENT"]
RegisterStudent --> PasswordHash["hash_password()"]
RegisterStudent --> IPFSPin["_store_profile_cid()"]
```

**Diagram sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [auth_models.py:34-40](file://backend/app/models/auth.py#L34-L40)

**Section sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)

## Performance Considerations
- The endpoint performs two database uniqueness checks before writing.
- It hashes the password once.
- It commits the user and student profile in a single transaction.
- IPFS pinning is asynchronous in effect: a failure does not fail registration, so the main path remains responsive even if IPFS is slow or unavailable.
- Because the endpoint bypasses directory verification, enabling it increases exposure to automated registration abuse if exposed publicly.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Why the Endpoint Returns 403
If `GRANDFATHER_OPEN_REGISTRATION` is not set to an enabled value, the endpoint returns `403 open_registration_disabled`. To enable it:
- Set `GRANDFATHER_OPEN_REGISTRATION=true` (or `1` or `yes`) in the environment.
- Restart the backend process so the configuration is loaded.

**Section sources**
- [auth.py:274-276](file://backend/app/api/auth.py#L274-L276)
- [config.py:163-164](file://backend/app/config.py#L163-L164)

### Duplicate Roll Number Errors
A `409 student.roll_number_already_registered` response means the requested roll number is already associated with a student profile. Resolve this by:
- Using a different roll number.
- Investigating existing student records.
- Migrating legacy roll numbers into the directory-gated flow rather than reusing them.

**Section sources**
- [auth.py:303-310](file://backend/app/api/auth.py#L303-L310)

### Duplicate Email Errors
A `409 user.email_already_registered` response means the email is already associated with a user account. Resolve this by:
- Using a different email address.
- Checking whether the email belongs to another role such as faculty or HOD.
- Avoiding public exposure of the legacy endpoint to prevent accidental duplicate registrations.

**Section sources**
- [auth.py:312-319](file://backend/app/api/auth.py#L312-L319)

### Invalid Email Domain Errors
A `400 email.invalid_email_domain` response indicates the email does not end with the configured institutional domain. Adjust the client payload or update `INSTITUTION_EMAIL_DOMAIN` if the institution uses a different domain.

**Section sources**
- [auth.py:293-301](file://backend/app/api/auth.py#L293-L301)
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)

### Missing Field Errors
A `400 request.missing_fields` response means one or more required fields were empty or missing. Ensure the request includes all six fields: `full_name`, `roll_number`, `batch`, `department`, `email`, and `password`.

**Section sources**
- [auth.py:285-291](file://backend/app/api/auth.py#L285-L291)

## Conclusion
The legacy open registration endpoint is a backward-compatible path for registering students without directory verification. It is disabled by default and should remain disabled in production. Its primary risks are reduced identity assurance and potential abuse if exposed publicly. For new integrations, use the directory-gated registration flow. For legacy migrations, enable the flag temporarily, monitor usage, and migrate clients to the secure registration workflow as soon as possible.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Environment Configuration Summary
| Setting | Default | Purpose |
|---|---|---|
| `GRANDFATHER_OPEN_REGISTRATION` | `false` | Enables or disables the legacy open student registration endpoint. |
| `INSTITUTION_EMAIL_DOMAIN` | `gcu.edu.pk` | Defines the allowed institutional email domain for registration. |
| `ALLOW_DEV_CODE_ENDPOINT` | `false` | Enables the development-only registration code endpoint. |

**Section sources**
- [config.py:155-164](file://backend/app/config.py#L155-L164)

### Deprecated Endpoint Reference
The legacy endpoint is documented alongside other authentication endpoints and explicitly labeled as legacy registration requiring explicit opt-in.

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [DEMO_RESET.md:465](file://backend/DEMO_RESET.md#L465)