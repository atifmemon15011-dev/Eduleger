# Student Registration API

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [registration_code.py](file://backend/app/services/registration_code.py)
- [directory.py](file://backend/app/services/directory.py)
- [timetable.py](file://backend/app/models/timetable.py)
- [auth.py](file://backend/app/models/auth.py)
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
This document describes the student registration surface for EduLedger, covering both the legacy open registration flow and the new directory-gated two-step registration flow. It explains:

- The legacy `POST /api/v1/auth/register/student` endpoint, which is disabled by default and requires the `GRANDFATHER_OPEN_REGISTRATION` configuration flag.
- The new directory-based registration workflow:
  - `POST /api/v1/auth/register/student/start`: issues a six-digit registration code bound to a directory entry.
  - `POST /api/v1/auth/register/student/verify`: validates the code and creates the student account, profile, and permanent section membership.
- The `DirectoryEntry`-based verification model, including claim ownership, email binding, and department consistency checks.
- Section assignment from the `Section` table and creation of a permanent `StudentSection` membership.
- Error handling for already claimed directory entries, missing sections, duplicate roll numbers or emails, expired codes, and Redis failures.
- The development-only `GET /api/v1/auth/register/student/dev-code/<roll_number>` endpoint for testing code issuance.

The documentation is organized so that implementers can understand the full request lifecycle, while non-technical readers can follow the high-level workflow without needing to inspect source code.

## Project Structure
The student registration feature spans three backend layers:

| Layer | Responsibility | Relevant Files |
|---|---|---|
| API layer | HTTP endpoints, request validation, error responses, login payload generation | [auth.py](file://backend/app/api/auth.py) |
| Service layer | Registration code storage, delivery, attempt limiting, and development helper | [registration_code.py](file://backend/app/services/registration_code.py) |
| Directory service | CSV planning/import, directory row validation, section creation planning | [directory.py](file://backend/app/services/directory.py) |
| Data models | Directory entries, sections, student profiles, and section memberships | [timetable.py](file://backend/app/models/timetable.py), [auth.py](file://backend/app/models/auth.py) |
| Configuration | Feature flags, TTLs, SMTP settings, Redis URL, domain policy | [config.py](file://backend/app/config.py) |

```mermaid
graph TB
Client["Client App"] --> AuthAPI["Auth API<br/>register_student_start / verify / dev-code"]
AuthAPI --> DirectoryModel["DirectoryEntry Model"]
AuthAPI --> SectionModel["Section Model"]
AuthAPI --> StudentProfileModel["StudentProfile Model"]
AuthAPI --> StudentSectionModel["StudentSection Model"]
AuthAPI --> CodeService["RegistrationCode Service"]
CodeService --> Redis["Redis Store"]
CodeService --> Delivery["SMTP or Log Delivery"]
DirectoryImport["Directory Import Service"] --> DirectoryModel
DirectoryImport --> SectionModel
```

**Diagram sources**
- [auth.py:497-592](file://backend/app/api/auth.py#L497-L592)
- [registration_code.py:113-186](file://backend/app/services/registration_code.py#L113-L186)
- [directory.py:29-157](file://backend/app/services/directory.py#L29-L157)
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [config.py:155-170](file://backend/app/config.py#L155-L170)

## Core Components
The student registration system has five core components:

| Component | Purpose | Key Behavior |
|---|---|---|
| Legacy student registration endpoint | Allows direct student registration when explicitly enabled | Requires `GRANDFATHER_OPEN_REGISTRATION`; validates institutional email, roll number uniqueness, and email uniqueness |
| Directory start endpoint | Issues a one-time registration code for a directory roll number | Locks the directory row, stores a hashed code in Redis, delivers it via log or SMTP, and returns expiration time |
| Directory verify endpoint | Creates the student account after successful code verification | Validates directory claim, section existence and department match, roll/email uniqueness, consumes the code, and creates user, profile, and section membership |
| Registration code service | Manages secure, atomic code issuance and consumption | Uses Redis for hashed code storage, HMAC-bound digests, attempt limits, rate limiting, and optional plaintext dev cache |
| Directory import service | Plans and applies directory CSV imports | Validates columns, domains, departments, years, section letters, duplicates, and existing section department consistency |

**Section sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:497-592](file://backend/app/api/auth.py#L497-L592)
- [registration_code.py:39-186](file://backend/app/services/registration_code.py#L39-L186)
- [directory.py:12-157](file://backend/app/services/directory.py#L12-L157)

## Architecture Overview
The directory-gated registration flow is intentionally split into two phases: issuing a code and verifying it. This separation ensures that only students with an approved directory entry can obtain a code, and that the code cannot be reused or guessed.

```mermaid
sequenceDiagram
participant Client as "Client"
participant Auth as "Auth API"
participant DB as "Database"
participant Redis as "Redis"
participant Delivery as "Email Delivery"
Note over Client,Delivery : Step 1 — Request registration code
Client->>Auth : POST /auth/register/student/start {roll_number}
Auth->>DB : SELECT DirectoryEntry WITH LOCK
DB-->>Auth : DirectoryEntry or not found
Auth->>Auth : Validate directory claim state
Auth->>Redis : STORE hashed code with TTL
Redis-->>Auth : Success
Auth->>Delivery : Deliver code (SMTP or log)
Delivery-->>Auth : Delivery result
Auth-->>Client : 200 {message, expiresIn}
Note over Client,Delivery : Step 2 — Verify code and create account
Client->>Auth : POST /auth/register/student/verify {roll_number, code, password}
Auth->>DB : SELECT DirectoryEntry WITH LOCK
DB-->>Auth : DirectoryEntry
Auth->>DB : SELECT Section BY programme/batch_year/letter WITH LOCK
DB-->>Auth : Section or missing
Auth->>DB : Check roll_number and email uniqueness
Auth->>Redis : ATTEMPT consume hashed code
Redis-->>Auth : Consumed or rejected
Auth->>DB : INSERT User, StudentProfile, StudentSection
Auth->>DB : Mark DirectoryEntry.claimed_by
DB-->>Auth : Committed
Auth-->>Client : 201 {token, user, section}
```

**Diagram sources**
- [auth.py:497-592](file://backend/app/api/auth.py#L497-L592)
- [registration_code.py:113-186](file://backend/app/services/registration_code.py#L113-L186)

## Detailed Component Analysis

### Legacy Open Student Registration Endpoint
`POST /api/v1/auth/register/student`

This endpoint implements the original open registration path. It is disabled by default and must be explicitly enabled through the `GRANDFATHER_OPEN_REGISTRATION` configuration value. When enabled, it logs a warning indicating that the legacy path is being used.

#### Request
| Field | Type | Required | Validation |
|---|---|---:|---|
| `full_name` | string | Yes | Nonempty after trimming |
| `roll_number` | string | Yes | Nonempty after trimming; unique across student profiles |
| `batch` | string | Yes | Nonempty after trimming |
| `department` | string | Yes | Nonempty after trimming |
| `email` | string | Yes | Lowercased and trimmed; must belong to the configured institutional domain |
| `password` | string | Yes | Stored as a hashed password |

#### Response
On success, the endpoint returns a 201 response containing:
- A success message
- The created `User` object
- The created `StudentProfile` object
- An optional `profile_cid` if IPFS pinning succeeded

#### Error Responses
| Status | Error Domain | Meaning |
|---:|---|---|
| 403 | `directory` | Legacy open registration is disabled; clients should use the directory start and verify endpoints |
| 400 | `request` | Missing required fields |
| 400 | `email` | Email does not belong to the expected institutional domain |
| 409 | `student` | Roll number is already registered |
| 409 | `user` | Email is already registered |

#### Processing Logic
```mermaid
flowchart TD
Start(["Legacy Register Entry"]) --> FlagCheck{"GRANDFATHER_OPEN_REGISTRATION enabled?"}
FlagCheck --> |No| Disabled["Return 403 directory_open_registration_disabled"]
FlagCheck --> |Yes| ParseBody["Parse and trim request fields"]
ParseBody --> ValidateFields{"All required fields present?"}
ValidateFields --> |No| MissingFields["Return 400 missing_fields"]
ValidateFields --> |Yes| ValidateDomain["Validate institutional email domain"]
ValidateDomain --> DomainValid{"Domain valid?"}
DomainValid --> |No| InvalidDomain["Return 400 invalid_email_domain"]
DomainValid --> |Yes| CheckRoll["Check roll_number uniqueness"]
CheckRoll --> RollExists{"Roll already exists?"}
RollExists --> |Yes| RollConflict["Return 409 roll_number_already_registered"]
RollExists --> |No| CheckEmail["Check email uniqueness"]
CheckEmail --> EmailExists{"Email already registered?"}
EmailExists --> |Yes| EmailConflict["Return 409 email_already_registered"]
EmailExists --> |No| CreateAccount["Create User and StudentProfile"]
CreateAccount --> PinProfile["Pin profile metadata to IPFS"]
PinProfile --> ReturnSuccess["Return 201 with user, profile, profile_cid"]
```

**Diagram sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)

**Section sources**
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [config.py:163-163](file://backend/app/config.py#L163-L163)

### Directory-Gated Registration: Start Endpoint
`POST /api/v1/auth/register/student/start`

This endpoint initiates directory-gated registration. It does not create an account. Instead, it verifies that the roll number exists in the directory, is not already claimed, and then issues a six-digit registration code.

#### Request
| Field | Type | Required | Validation |
|---|---|---:|---|
| `roll_number` | string | Yes | Nonempty text, at most 64 characters |

#### Response
On success, the endpoint returns a 200 response containing:
- A message indicating that the registration code was sent to the directory address
- An `expiresIn` value representing the code TTL in seconds

#### Error Responses
| Status | Error Domain | Meaning |
|---:|---|---|
| 400 | `request` | Missing or malformed `roll_number` |
| 404 | `directory` | Directory row is missing |
| 409 | `directory` | Directory roll is already claimed |
| 503 | `registration` | Redis store is unavailable |
| 500 | `registration` | Invalid configuration or delivery failure |
| 500 | `directory` | Database error during start |

#### Processing Logic
```mermaid
flowchart TD
Start(["Start Entry"]) --> ParseRoll["Parse roll_number"]
ParseRoll --> ValidRoll{"Valid roll?"}
ValidRoll --> |No| BadRequest["Return 400 missing_fields"]
ValidRoll --> |Yes| LockEntry["Lock DirectoryEntry by roll_number"]
LockEntry --> CheckClaim{"Entry exists and unclaimed?"}
CheckClaim --> |No| ClaimError["Return 404 or 409 directory error"]
CheckClaim --> |Yes| IssueCode["Issue hashed code in Redis"]
IssueCode --> Delivery["Deliver code via log or SMTP"]
Delivery --> DeliveryOK{"Delivery succeeded?"}
DeliveryOK --> |Yes| Commit["Commit transaction"]
DeliveryOK --> |No| Cleanup["Consume stored code and raise delivery error"]
Commit --> ReturnTTL["Return 200 with expiresIn"]
```

**Diagram sources**
- [auth.py:497-517](file://backend/app/api/auth.py#L497-L517)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)

**Section sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)

### Directory-Gated Registration: Verify Endpoint
`POST /api/v1/auth/register/student/verify`

This endpoint completes registration. It validates the submitted code against the directory entry, assigns the student to a section, creates the user and student profile, and records a permanent section membership.

#### Request
| Field | Type | Required | Validation |
|---|---|---:|---|
| `roll_number` | string | Yes | Nonempty text, at most 64 characters |
| `code` | string | Yes | Six ASCII digits, verified against the hashed Redis value |
| `password` | string | Yes | Nonempty string, at most 1024 characters |

#### Response
On success, the endpoint returns a 201 response containing:
- A success message
- A JWT token
- The created `User` object
- The created `StudentProfile` object
- The assigned `section` object for students

#### Error Responses
| Status | Error Domain | Meaning |
|---:|---|---|
| 400 | `request` | Missing or malformed request fields |
| 401 | `registration` | Code expired or already used |
| 401 | `registration` | Invalid registration code |
| 409 | `directory` | Directory row missing or already claimed |
| 409 | `directory` | Section missing or inconsistent |
| 409 | `student` | Roll number already registered |
| 409 | `user` | Directory email already registered |
| 409 | `directory` | Master data conflict during concurrent registration |
| 429 | `rate_limit` | Too many code attempts within the window |
| 500 | `directory` | Database error during verification |

#### Processing Logic
```mermaid
flowchart TD
Start(["Verify Entry"]) --> ParseRequest["Parse roll_number, code, password"]
ParseRequest --> ValidRequest{"Request valid?"}
ValidRequest --> |No| BadRequest["Return 400 missing_fields"]
ValidRequest --> |Yes| LockEntry["Lock DirectoryEntry by roll_number"]
LockEntry --> CheckClaim{"Entry exists and unclaimed?"}
CheckClaim --> |No| ClaimError["Return 404 or 409 directory error"]
CheckClaim --> |Yes| LoadSection["Load Section by programme/batch_year/letter"]
LoadSection --> SectionValid{"Section exists and department matches?"}
SectionValid --> |No| SectionError["Return 409 section_not_found"]
SectionValid --> |Yes| UniquenessChecks["Check roll_number and email uniqueness"]
UniquenessChecks --> Unique{"Unique?"}
Unique --> |No| Conflict["Return 409 duplicate error"]
Unique --> |Yes| ConsumeCode["Atomically consume hashed code"]
ConsumeCode --> CodeOK{"Code consumed?"}
CodeOK --> |No| CodeError["Return 401 or 429 registration/rate-limit error"]
CodeOK --> |Yes| CreateEntities["Create User, StudentProfile, StudentSection"]
CreateEntities --> ClaimEntry["Set DirectoryEntry.claimed_by"]
ClaimEntry --> Commit["Commit transaction"]
Commit --> PinProfile["Pin profile metadata to IPFS"]
PinProfile --> LoginPayload["Build login payload with section"]
LoginPayload --> Return201["Return 201 with token and user data"]
```

**Diagram sources**
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)

**Section sources**
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)

### Development-Only Dev Code Endpoint
`GET /api/v1/auth/register/student/dev-code/<roll_number>`

This endpoint is intended for development and testing. It is disabled by default and requires the `ALLOW_DEV_CODE_ENDPOINT` configuration flag. When enabled, it returns the plaintext registration code associated with a directory entry.

#### Path Parameter
| Field | Type | Required | Validation |
|---|---|---:|---|
| `roll_number` | string | Yes | Must correspond to an existing, unclaimed directory entry |

#### Response
On success, the endpoint returns a 200 response containing:
- `code`: the six-digit plaintext registration code

#### Error Responses
| Status | Error Domain | Meaning |
|---:|---|---|
| 404 | `auth` | Development code endpoint is disabled |
| 404 | `directory` | Directory row is missing |
| 409 | `directory` | Directory roll is already claimed |
| 401 | `registration` | No current code in this development worker |
| 503 | `registration` | Redis store unavailable |

#### Important Security Note
The endpoint is public only behind the explicit `ALLOW_DEV_CODE_ENDPOINT` opt-in. It should never be enabled in production.

**Section sources**
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [config.py:164-164](file://backend/app/config.py#L164-L164)

### DirectoryEntry-Based Verification System
The directory system is the gatekeeper for student registration. A directory entry represents a pre-approved student record imported from a CSV file. It contains:

| Field | Meaning |
|---|---|
| `roll_number` | Unique student identifier used to locate the entry |
| `full_name` | Name copied into the student profile on registration |
| `university_email` | Verified institutional email used for account creation |
| `programme` | Academic programme snapshot |
| `batch_year` | Four-digit year used for section matching and profile batch |
| `section_letter` | Section letter used to find the corresponding `Section` row |
| `department` | Department validated against known departments |
| `claimed_by` | Foreign key to the created `User`, preventing reuse |

Key behaviors:
- A directory entry can be claimed only once.
- The email used for registration comes from the directory, not the client request.
- The department in the directory entry must match the department of the resolved `Section`.
- If a directory entry is already claimed, both start and verify endpoints reject the request.

```mermaid
classDiagram
class DirectoryEntry {
+string roll_number
+string full_name
+string university_email
+string programme
+int batch_year
+string section_letter
+string department
+int claimed_by
}
class Section {
+int id
+string programme
+int batch_year
+string letter
+string department
}
class StudentProfile {
+int id
+int user_id
+string roll_number
+string batch
+string programme
+string profile_cid
}
class StudentSection {
+int user_id
+int section_id
}
DirectoryEntry --> Section : "verified by programme/batch_year/letter"
StudentProfile --> DirectoryEntry : "uses roll_number"
StudentSection --> Section : "permanent membership"
StudentSection --> StudentProfile : "links user to section"
```

**Diagram sources**
- [directory.py:12-157](file://backend/app/services/directory.py#L12-L157)
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

**Section sources**
- [directory.py:12-157](file://backend/app/services/directory.py#L12-L157)
- [auth.py:485-490](file://backend/app/api/auth.py#L485-L490)

### Registration Code Lifecycle Management
Registration codes are short-lived, single-use tokens tied to a specific directory entry. They are not stored as plaintext in Redis. Instead, the server stores an HMAC digest bound to:

- Roll number
- Full name
- University email
- Programme
- Batch year
- Section letter
- Department
- Code value

This binding prevents replay attacks where a code issued for one roll number could be used for another identity.

#### Code Lifecycle Stages
| Stage | Storage | Behavior |
|---|---|---|
| Issuance | Redis hashed digest | Generates a six-digit code, computes HMAC digest, stores with TTL, optionally delivers via SMTP or logs |
| Attempt tracking | Redis attempt counter | Tracks failed attempts per roll number within a fixed window |
| Consumption | Redis CAS delete | Atomically compares and deletes the stored digest |
| Dev cache | Process-local dictionary | Holds plaintext code only for development when explicitly enabled |

#### Security Properties
- Codes are six ASCII digits.
- Codes expire after the configured TTL.
- Each code can be consumed only once.
- Wrong attempts are rate-limited.
- Plaintext codes are never stored in Redis.
- Dev plaintext cache is process-local and bounded.

```mermaid
flowchart TD
Issue["Issue Code"] --> Hash["Compute HMAC digest"]
Hash --> StoreRedis["Store hashed digest in Redis with TTL"]
StoreRedis --> Deliver["Deliver code via SMTP or log"]
Deliver --> Attempt["Client submits code"]
Attempt --> RateLimit["Check attempt counter"]
RateLimit --> ValidShape{"Six ASCII digits?"}
ValidShape --> |No| Reject["Reject invalid shape"]
ValidShape --> |Yes| Compare["Constant-time HMAC compare"]
Compare --> Match{"Digest matches?"}
Match --> |No| Increment["Increment attempt counter"]
Increment --> Reject
Match --> |Yes| Consume["Atomic delete stored digest"]
Consume --> Success["Verification succeeds"]
```

**Diagram sources**
- [registration_code.py:62-68](file://backend/app/services/registration_code.py#L62-L68)
- [registration_code.py:113-186](file://backend/app/services/registration_code.py#L113-L186)

**Section sources**
- [registration_code.py:1-186](file://backend/app/services/registration_code.py#L1-L186)
- [config.py:159-164](file://backend/app/config.py#L159-L164)

### Section Assignment and StudentSection Membership Creation
When a student successfully verifies their registration code, the system assigns them to a section based on the directory entry.

#### Section Resolution Rules
1. The `Section` is selected by matching:
   - `programme`
   - `batch_year`
   - `letter`
2. The resolved `Section.department` must match the directory entry's `department`.
3. If no matching section exists or the department is inconsistent, registration fails with a 409 error.

#### Permanent Membership
On successful verification:
- A `User` row is created with role `STUDENT`.
- A `StudentProfile` row is created using the directory roll number, batch year, and programme.
- A `StudentSection` row is created linking the user to the resolved section.
- The `DirectoryEntry.claimed_by` field is set to the new user ID.
- The section information is included in the login payload and subsequent authenticated user responses.

```mermaid
erDiagram
DIRECTORY_ENTRY {
int id PK
string roll_number UK
string full_name
string university_email
string programme
int batch_year
string section_letter
string department
int claimed_by FK
}
SECTION {
int id PK
string programme
int batch_year
string letter
string department
}
USER {
int id PK
enum role
string email
string full_name
string department
boolean is_active
}
STUDENT_PROFILE {
int id PK
int user_id UK FK
string roll_number UK
string batch
string programme
string profile_cid
}
STUDENT_SECTION {
int user_id PK FK
int section_id PK FK
}
DIRECTORY_ENTRY ||--o{ USER : "claims"
STUDENT_PROFILE ||--|| USER : "belongs to"
STUDENT_SECTION ||--|| USER : "links"
STUDENT_SECTION ||--|| SECTION : "assigns"
```

**Diagram sources**
- [auth.py:539-561](file://backend/app/api/auth.py#L539-L561)
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

**Section sources**
- [auth.py:539-561](file://backend/app/api/auth.py#L539-L561)
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

### Complete Registration Workflow Example
Below is a practical example of how a client should perform directory-gated registration.

#### Prerequisites
- A directory CSV has been imported.
- The directory contains a row with the target `roll_number`.
- The `Section` table contains a matching row for the same `programme`, `batch_year`, and `section_letter`.
- Redis is available.
- For production, SMTP is configured if email delivery is required.

#### Step 1: Request a Registration Code
```text
POST /api/v1/auth/register/student/start
Content-Type: application/json

{
  "roll_number": "EXAMPLE-ROLL-123"
}
```

Expected success response:
```json
{
  "message": "Registration code sent to the directory address",
  "expiresIn": 600
}
```

#### Step 2: Receive the Code
- In production with SMTP delivery, the code is sent to the `university_email` stored in the directory row.
- In development with log delivery, the code appears in application logs.
- With `ALLOW_DEV_CODE_ENDPOINT=true`, the code can be retrieved via the development endpoint.

#### Step 3: Verify the Code and Create the Account
```text
POST /api/v1/auth/register/student/verify
Content-Type: application/json

{
  "roll_number": "EXAMPLE-ROLL-123",
  "code": "123456",
  "password": "SecurePassword123!"
}
```

Expected success response includes:
- A JWT token
- The user object
- The student profile
- The assigned section

#### Step 4: Use the Token
After verification, the client can use the returned JWT for authenticated requests. Subsequent login and `/auth/me` responses include the student's section information.

**Section sources**
- [auth.py:497-592](file://backend/app/api/auth.py#L497-L592)
- [registration_code.py:85-142](file://backend/app/services/registration_code.py#L85-L142)

### Error Handling for Already Claimed Directory Entries
If a directory entry has already been claimed, the system rejects both the start and verify endpoints.

#### Common Scenarios
| Scenario | Endpoint | Error |
|---|---|---|
| Another client already completed registration for the same roll number | `/start` or `/verify` | `directory_already_claimed` with status 409 |
| Admin resets the claim and the same roll number is reused | `/start` | Returns a new code; `/verify` proceeds normally |
| A client retries `/verify` after a previous successful registration | `/verify` | `directory_already_claimed` with status 409 |

#### Recommended Client Behavior
1. If `/start` returns `directory_already_claimed`, do not retry code issuance for the same roll number.
2. If `/verify` returns `directory_already_claimed`, treat the account as already registered and proceed to login.
3. If `/verify` returns `code_expired` or `code_invalid`, request a new code unless the directory row is already claimed.
4. If `/verify` returns `section_not_found`, notify administrators that the directory and section master data are inconsistent.

**Section sources**
- [auth.py:485-490](file://backend/app/api/auth.py#L485-L490)
- [auth.py:503-517](file://backend/app/api/auth.py#L503-L517)
- [auth.py:531-572](file://backend/app/api/auth.py#L531-L572)

## Dependency Analysis
The student registration system depends on several external services and configuration values.

```mermaid
graph LR
Config["Configuration"] --> Flags["Feature Flags"]
Config --> TTL["Code TTL and Attempts"]
Config --> Domain["Institutional Email Domain"]
Config --> RedisURL["Redis URL"]
Config --> SMTP["SMTP Settings"]
Flags --> LegacyFlag["GRANDFATHER_OPEN_REGISTRATION"]
Flags --> DevFlag["ALLOW_DEV_CODE_ENDPOINT"]
TTL --> TTLValue["REGISTRATION_CODE_TTL_SECONDS"]
TTL --> MaxAttempts["REGISTRATION_CODE_MAX_ATTEMPTS"]
RedisURL --> Redis["Redis"]
SMTP --> Delivery["SMTP Delivery"]
AuthAPI["Auth API"] --> CodeService["RegistrationCode Service"]
AuthAPI --> Models["Database Models"]
CodeService --> Redis
CodeService --> Delivery
```

**Diagram sources**
- [config.py:155-170](file://backend/app/config.py#L155-L170)
- [auth.py:274-276](file://backend/app/api/auth.py#L274-L276)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)

**Section sources**
- [config.py:155-170](file://backend/app/config.py#L155-L170)
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)

## Performance Considerations
- **Redis dependency**: The directory registration flow requires Redis. If Redis is unavailable, code issuance and verification return service-unavailable errors rather than falling back to memory.
- **Atomic operations**: Code issuance, attempt counting, and consumption use Redis scripts to avoid race conditions between concurrent requests.
- **Database locking**: Directory entries and sections are loaded with database locks during registration to prevent duplicate claims and inconsistent section resolution.
- **IPFS pinning**: Profile CID pinning is decoupled from account creation. A failed IPFS operation does not fail registration; the CID remains null until a backfill job processes it.
- **Attempt rate limiting**: Excessive wrong-code attempts are limited per roll number and window, reducing brute-force risk.
- **Dev cache bounds**: The development plaintext cache is process-local and bounded to prevent unbounded memory growth.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

| Symptom | Likely Cause | Action |
|---|---|---|
| Legacy registration returns 403 | `GRANDFATHER_OPEN_REGISTRATION` is false | Use the directory start and verify endpoints instead |
| Start endpoint returns 404 | Roll number is absent from the directory | Import the correct directory CSV or check the roll number |
| Start endpoint returns 409 | Directory entry is already claimed | Treat the account as registered; proceed to login |
| Verify endpoint returns 401 code expired | Code TTL elapsed or already consumed | Request a new code |
| Verify endpoint returns 401 code invalid | Submitted code does not match stored digest | Check code formatting and correctness |
| Verify endpoint returns 429 too many attempts | More than allowed attempts in the time window | Wait for the attempt window to reset |
| Verify endpoint returns 409 section_not_found | Missing or inconsistent section data | Ensure the `Section` table has a matching programme, batch year, letter, and department |
| Verify endpoint returns 409 roll_number_already_registered | Student profile already exists | Proceed to login |
| Verify endpoint returns 409 email_already_registered | Directory email is already registered | Investigate duplicate accounts or incorrect directory data |
| Dev code endpoint returns 404 | `ALLOW_DEV_CODE_ENDPOINT` is false | Enable the flag only in development |
| Dev code endpoint returns 401 | No current code in this development worker | Restart the development worker or request a new code |
| Registration fails due to Redis | Redis URL is missing or unreachable | Configure `REDIS_URL` and ensure Redis is running |
| SMTP delivery fails | SMTP configuration missing or connection error | Configure `SMTP_HOST`, `SMTP_FROM`, and related settings |

**Section sources**
- [auth.py:274-276](file://backend/app/api/auth.py#L274-L276)
- [auth.py:485-490](file://backend/app/api/auth.py#L485-L490)
- [auth.py:503-572](file://backend/app/api/auth.py#L503-L572)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)
- [registration_code.py:85-110](file://backend/app/services/registration_code.py#L85-L110)
- [config.py:159-170](file://backend/app/config.py#L159-L170)

## Conclusion
EduLedger’s student registration system provides two paths:

- The legacy open registration endpoint remains available only when explicitly enabled through `GRANDFATHER_OPEN_REGISTRATION`. It is intended for backward compatibility and should not be used in normal production flows.
- The directory-gated two-step registration flow is the recommended production path. It ensures that only pre-approved directory entries can register, binds codes cryptographically to directory data, enforces single-use semantics, and creates permanent section memberships.

For reliable operation, administrators should:
- Keep `GRANDFATHER_OPEN_REGISTRATION` disabled unless legacy behavior is required.
- Keep `ALLOW_DEV_CODE_ENDPOINT` disabled outside development.
- Maintain accurate directory CSV data.
- Ensure the `Section` table contains consistent programme, batch year, letter, and department rows.
- Provide Redis connectivity and, when needed, SMTP configuration for code delivery.