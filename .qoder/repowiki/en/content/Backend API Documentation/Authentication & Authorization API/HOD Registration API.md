# HOD Registration API

<cite>
**Referenced Files in This Document**   
- [auth.py](file://backend/app/api/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [test_auth.py](file://backend/test_auth.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Endpoint Summary](#endpoint-summary)
3. [Request Parameters](#request-parameters)
4. [Validation Rules](#validation-rules)
5. [Institutional Whitelist Verification](#institutional-whitelist-verification)
6. [Duplicate Email Detection](#duplicate-email-detection)
7. [Password Security and Argon2id Hashing](#password-security-and-argon2id-hashing)
8. [Successful Response Schema](#successful-response-schema)
9. [Error Responses](#error-responses)
10. [Security Model](#security-model)
11. [End-to-End Request Flow](#end-to-end-request-flow)
12. [Concrete Examples](#concrete-examples)
13. [Troubleshooting Guide](#troubleshooting-guide)
14. [Conclusion](#conclusion)

## Introduction
This document describes the Head of Department registration endpoint used to onboard institutional HOD accounts. The endpoint performs three core security checks before creating an account:

- Input validation for required fields.
- Institutional whitelist verification against the `InstitutionWhitelist` table.
- Duplicate email detection across all registered users.

On success, it creates a user with role `HOD`, hashes the password using Argon2id, pins non-sensitive profile metadata to IPFS, and returns a response containing the created user object and the generated profile CID when available.

## Endpoint Summary

| Property | Value |
|---|---|
| **Method** | `POST` |
| **Path** | `/api/v1/auth/register/hod` |
| **Authentication** | None (public registration endpoint) |
| **Content-Type** | `application/json` |
| **Purpose** | Register and auto-verify an HOD account based on the institutional whitelist |
| **Success Status** | `201 Created` |
| **Primary Error Statuses** | `400 Bad Request`, `403 Forbidden`, `409 Conflict` |

The endpoint is documented at the top of the authentication routes module as one of the foundation authentication endpoints.

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth.py:78-94](file://backend/app/api/auth.py#L78-L94)

## Request Parameters

The request body must be a JSON object containing these fields:

| Field | Type | Required | Description | Validation Behavior |
|---|---|---:|---|---|
| `employee_id` | String | Yes | Official employee identifier used to match the institutional whitelist | Trimmed; must be non-empty after trimming |
| `department` | String | Yes | Academic department name associated with the HOD | Trimmed; must be non-empty after trimming |
| `full_name` | String | Yes | Full legal or official name of the HOD | Trimmed; must be non-empty after trimming |
| `email` | String | Yes | Institutional email address used for login and uniqueness checks | Trimmed, converted to lowercase, must be non-empty |
| `password` | String | Yes | Plain-text password that will be hashed before storage | Must be non-empty; no explicit minimum length is enforced by this endpoint |

If any required field is missing, empty, or null, the endpoint returns a `400 Bad Request` error with check code `missing_fields`.

**Section sources**
- [auth.py:95-108](file://backend/app/api/auth.py#L95-L108)

## Validation Rules

The HOD registration endpoint applies validation in this order:

1. Parse the JSON body safely.
2. Normalize string fields by converting them to strings and trimming whitespace.
3. Lowercase the email field.
4. Require all five fields: `employee_id`, `department`, `full_name`, `email`, and `password`.
5. Verify the combination of `employee_id` and `email` exists in the institutional whitelist.
6. Ensure no existing user already has the same email.
7. Hash the password using Argon2id.
8. Create the user record with role `HOD`.
9. Pin profile metadata to IPFS and store the resulting CID.

```mermaid
flowchart TD
Start(["POST /api/v1/auth/register/hod"]) --> Parse["Parse JSON Body"]
Parse --> Normalize["Normalize Fields<br/>Trim Strings<br/>Lowercase Email"]
Normalize --> ValidateFields{"All Required Fields Present?"}
ValidateFields --> |No| MissingFields["Return 400<br/>check: request<br/>error: missing_fields"]
ValidateFields --> |Yes| CheckWhitelist["Lookup InstitutionWhitelist<br/>by employee_id + email"]
CheckWhitelist --> Whitelisted{"Whitelist Match Found?"}
Whitelisted --> |No| NotWhitelisted["Return 403<br/>check: whitelist<br/>error: not_whitelisted"]
Whitelisted --> |Yes| CheckEmail["Check Existing User by Email"]
CheckEmail --> Duplicate{"User Already Registered?"}
Duplicate --> |Yes| DuplicateEmail["Return 409<br/>check: user<br/>error: email_already_registered"]
Duplicate --> |No| HashPassword["Hash Password with Argon2id"]
HashPassword --> CreateUser["Create User with Role HOD"]
CreateUser --> PinProfile["Pin Profile Metadata to IPFS"]
PinProfile --> Success["Return 201 with User Object and Profile CID"]
```

**Diagram sources**
- [auth.py:95-158](file://backend/app/api/auth.py#L95-L158)

**Section sources**
- [auth.py:95-158](file://backend/app/api/auth.py#L95-L158)

## Institutional Whitelist Verification

The HOD registration flow does not accept arbitrary credentials. It requires that the submitted `employee_id` and `email` pair exist in the `InstitutionWhitelist` table.

### InstitutionWhitelist Table

| Column | Type | Constraint | Purpose |
|---|---|---|---|
| `id` | Integer | Primary Key | Internal database identifier |
| `employee_id` | String | Unique, indexed | Official institutional employee identifier |
| `department` | String | Not null | Department associated with the whitelist entry |
| `name` | String | Not null | Official name stored in the institution directory |
| `email` | String | Unique, indexed | Institutional email address |

The whitelist lookup uses both `employee_id` and `email`. A mismatch in either field causes the registration to fail with a `403 Forbidden` response.

```mermaid
erDiagram
INSTITUTION_WHITELIST {
integer id PK
string employee_id UK
string department
string name
string email UK
}
USERS {
integer id PK
enum role
string email UK
string password_hash
string full_name
string department
datetime created_at
boolean is_active
string profile_cid
}
USERS ||--o{ FACULTY_PROFILES : "role-specific profile"
USERS ||--o{ STUDENT_PROFILES : "role-specific profile"
```

**Diagram sources**
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)

When no matching whitelist entry is found, the endpoint returns:

| Field | Value |
|---|---|
| HTTP Status | `403` |
| `check` | `"whitelist"` |
| `error` | `"not_whitelisted"` |
| Message | Indicates that the `employee_id` and `email` do not match any institutional whitelist record |

**Section sources**
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth.py:110-120](file://backend/app/api/auth.py#L110-L120)

## Duplicate Email Detection

After whitelist verification succeeds, the endpoint checks whether a user account already exists with the same email address.

The `users` table enforces a unique constraint on the `email` column. If a matching user is found, the endpoint returns:

| Field | Value |
|---|---|
| HTTP Status | `409` |
| `check` | `"user"` |
| `error` | `"email_already_registered"` |
| Message | Indicates that a user with the provided email is already registered |

This duplicate check occurs before the user row is inserted, so the failure path avoids partial state changes.

**Section sources**
- [auth_models.py:71-89](file://backend/app/models/auth.py#L71-L89)
- [auth.py:122-129](file://backend/app/api/auth.py#L122-L129)

## Password Security and Argon2id Hashing

Passwords are never stored in plain text. The endpoint uses the shared authentication service to hash passwords with Argon2id before persisting them.

### Password Handling Details

| Aspect | Behavior |
|---|---|
| Algorithm | Argon2id via `argon2-cffi` |
| Storage Column | `User.password_hash` |
| Exposure | Never included in serialized user responses |
| Login Verification | Uses `verify_password` during authentication |

The `hash_password` function delegates to a global `PasswordHasher` instance configured by the Argon2 library. The `verify_password` function handles invalid inputs and cryptographic verification errors gracefully by returning `False`.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AuthAPI as "register_hod()"
participant Service as "hash_password()"
participant DB as "Database"
Client->>AuthAPI : POST /api/v1/auth/register/hod
AuthAPI->>AuthAPI : Validate required fields
AuthAPI->>DB : Lookup InstitutionWhitelist
AuthAPI->>DB : Check duplicate email
AuthAPI->>Service : hash_password(password)
Service-->>AuthAPI : Argon2id hash
AuthAPI->>DB : Insert User(role=HOD)
AuthAPI-->>Client : 201 Created
```

**Diagram sources**
- [auth.py:131-141](file://backend/app/api/auth.py#L131-L141)
- [auth_service.py:19-21](file://backend/app/services/auth.py#L19-L21)

**Section sources**
- [auth_service.py:1-35](file://backend/app/services/auth.py#L1-L35)
- [auth_models.py:85-89](file://backend/app/models/auth.py#L85-L89)
- [auth.py:131-141](file://backend/app/api/auth.py#L131-L141)

## Successful Response Schema

On successful registration, the endpoint returns HTTP status `201 Created` with a JSON body containing:

| Field | Type | Description |
|---|---|---|
| `message` | String | Confirmation message indicating successful HOD registration and auto-verification |
| `user` | Object | Serialized user object returned by `User.to_dict()` |
| `verified` | Boolean | Always `true` for successful HOD registration because verification is performed through the institutional whitelist |
| `profile_cid` | String or Null | IPFS content identifier of the pinned non-sensitive profile metadata; may be `null` if IPFS pinning fails |

### User Object Fields

The `user` object includes:

| Field | Type | Description |
|---|---|---|
| `id` | Integer | Database-generated user identifier |
| `role` | String | Always `"HOD"` |
| `email` | String | Normalized lowercase email |
| `fullName` | String | Provided full name |
| `department` | String | Provided department |
| `createdAt` | String | ISO-formatted timestamp |
| `isActive` | Boolean | Always `true` for newly registered HODs |

The user object intentionally excludes `password_hash`.

### Profile CID Generation

For HODs, there is no separate role profile row. Instead, the system builds a non-sensitive profile metadata document from the user data and employee ID, pins it to IPFS, and stores the resulting CID directly on the `User.profile_cid` column.

If IPFS is unreachable or the CID write fails:

- The registration still succeeds.
- The response includes `profile_cid: null`.
- A background backfill process can later populate the CID.

**Section sources**
- [auth.py:131-158](file://backend/app/api/auth.py#L131-L158)
- [auth_models.py:119-129](file://backend/app/models/auth.py#L119-L129)
- [auth_models.py:101-103](file://backend/app/models/auth.py#L101-L103)

## Error Responses

### 400 Bad Request — Missing Fields

Returned when required input fields are missing or empty.

| Field | Value |
|---|---|
| HTTP Status | `400` |
| `check` | `"request"` |
| `error` | `"missing_fields"` |
| Message | Indicates that `employee_id`, `department`, `full_name`, `email`, and `password` are required |

### 403 Forbidden — Not Whitelisted

Returned when the submitted `employee_id` and `email` do not match any record in `InstitutionWhitelist`.

| Field | Value |
|---|---|
| HTTP Status | `403` |
| `check` | `"whitelist"` |
| `error` | `"not_whitelisted"` |
| Message | Indicates that the provided institutional credentials do not match the whitelist |

### 409 Conflict — Duplicate Email

Returned when another user account already uses the same email.

| Field | Value |
|---|---|
| HTTP Status | `409` |
| `check` | `"user"` |
| `error` | `"email_already_registered"` |
| Message | Indicates that the email is already registered |

**Section sources**
- [auth.py:102-129](file://backend/app/api/auth.py#L102-L129)

## Security Model

The HOD registration security model relies on institutional pre-approval rather than manual admin approval or email confirmation.

### Auto-Verification Through Institutional Whitelist

An HOD is considered verified automatically when:

1. The client submits valid-looking input.
2. The backend finds a matching `InstitutionWhitelist` entry for the given `employee_id` and `email`.
3. No existing user already owns the email.
4. The password is successfully hashed and the user record is persisted.

There is no additional verification step such as email confirmation, token exchange, or admin approval for HOD registration.

### Threat Mitigations

| Concern | Mitigation |
|---|---|
| Unauthorized HOD creation | Requires matching institutional whitelist entry |
| Credential leakage | Passwords stored as Argon2id hashes |
| Duplicate accounts | Email uniqueness enforced at application and database levels |
| Sensitive data exposure | `password_hash` excluded from serialized user objects |
| IPFS dependency failures | Registration remains successful even if profile CID pinning fails |

### Role Assignment

Newly created HOD accounts receive:

- `role = UserRole.HOD`
- `is_active = True`
- No separate faculty or student profile row
- Optional `profile_cid` stored directly on the user row

**Section sources**
- [auth.py:78-94](file://backend/app/api/auth.py#L78-L94)
- [auth.py:131-141](file://backend/app/api/auth.py#L131-L141)
- [auth_models.py:34-40](file://backend/app/models/auth.py#L34-L40)
- [auth_models.py:101-103](file://backend/app/models/auth.py#L101-L103)

## End-to-End Request Flow

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant DB as "PostgreSQL"
participant IPFS as "IPFS Layer"
Client->>API : POST /api/v1/auth/register/hod
API->>API : Validate required fields
API->>DB : Query InstitutionWhitelist(employee_id, email)
DB-->>API : Whitelist entry or null
alt Whitelist missing
API-->>Client : 403 {check : "whitelist", error : "not_whitelisted"}
else Whitelist present
API->>DB : Query User(email)
DB-->>API : Existing user or null
alt Email already registered
API-->>Client : 409 {check : "user", error : "email_already_registered"}
else New email
API->>API : hash_password(password)
API->>DB : Insert User(role=HOD)
API->>IPFS : Pin profile metadata document
IPFS-->>API : CID or null
API->>DB : Store profile_cid on User
API-->>Client : 201 {message, user, verified : true, profile_cid}
end
end
```

**Diagram sources**
- [auth.py:95-158](file://backend/app/api/auth.py#L95-L158)
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)

## Concrete Examples

### Successful HOD Registration

A successful request returns HTTP `201` with a response body similar to this structure:

```json
{
  "message": "HOD registered and auto-verified successfully",
  "user": {
    "id": 1,
    "role": "HOD",
    "email": "hod@institution.example",
    "fullName": "Dr. Head of Department",
    "department": "Computer Science",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "verified": true,
  "profile_cid": "QmExampleCIDGeneratedByIPFS"
}
```

Key observations:

- `user.role` is `"HOD"`.
- `verified` is `true`.
- `profile_cid` may be a string or `null`.
- `password_hash` is not present in the response.

### Unwhitelisted HOD Registration

A request with an `employee_id` and `email` not present in the institutional whitelist returns:

```json
{
  "check": "whitelist",
  "error": "not_whitelisted",
  "message": "employee_id and email do not match any institutional whitelist record"
}
```

HTTP status: `403`.

### Duplicate Email Registration

A request where the email is already registered returns:

```json
{
  "check": "user",
  "error": "email_already_registered",
  "message": "A user with email 'existing@example.com' is already registered"
}
```

HTTP status: `409`.

These behaviors are validated by the test suite, which asserts:

- `403` for unwhitelisted HOD registration.
- `201` for whitelisted HOD registration.
- `409` for duplicate email registration.
- That the successful response contains `user.role == "HOD"`.
- That the successful response contains the expected email.
- That a `profile_cid` is captured for testing purposes.

**Section sources**
- [auth.py:110-158](file://backend/app/api/auth.py#L110-L158)
- [test_auth.py:159-202](file://backend/test_auth.py#L159-L202)
- [test_auth.py:558-563](file://backend/test_auth.py#L558-L563)

## Troubleshooting Guide

| Symptom | Likely Cause | Resolution |
|---|---|---|
| `400 missing_fields` | One or more required fields are missing, empty, or null | Include `employee_id`, `department`, `full_name`, `email`, and `password` |
| `403 not_whitelisted` | The submitted `employee_id` and `email` do not match `InstitutionWhitelist` | Add or correct the institutional whitelist entry before registering |
| `409 email_already_registered` | Another user account already uses the same email | Use a different email or investigate the existing account |
| `profile_cid` is `null` | IPFS pinning failed or the CID could not be stored | Retry later; the registration is still valid and a backfill process may populate the CID |
| Login fails after registration | Incorrect password or inactive account | Verify password; check `is_active` and authentication logs |

### Common Operational Notes

- The whitelist lookup requires both `employee_id` and `email` to match.
- The email is normalized to lowercase before lookup and duplication checks.
- HOD registration does not require an authorization header.
- A failed IPFS pin does not roll back the user registration.
- The test suite expects the HOD registration endpoint to behave consistently with the documented error codes and response shape.

**Section sources**
- [auth.py:95-158](file://backend/app/api/auth.py#L95-L158)
- [auth.py:53-75](file://backend/app/api/auth.py#L53-L75)
- [test_auth.py:159-202](file://backend/test_auth.py#L159-L202)

## Conclusion

The HOD registration endpoint provides a secure, institutionally gated onboarding path for department heads. Its design emphasizes:

- Institutional trust through `InstitutionWhitelist` verification.
- Strong password security through Argon2id hashing.
- Clear error signaling for missing input, untrusted credentials, and duplicate emails.
- Resilient profile CID handling that keeps registration functional even when IPFS is unavailable.

Clients should ensure that HOD candidates are present in the institutional whitelist before calling the endpoint, use unique institutional emails, and handle the optional `profile_cid` field in successful responses.