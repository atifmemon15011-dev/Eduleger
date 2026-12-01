# Directory Registration Verify

<cite>
**Referenced Files in This Document**   
- [auth.py](file://backend/app/api/auth.py)
- [registration_code.py](file://backend/app/services/registration_code.py)
- [directory.py](file://backend/app/services/directory.py)
- [timetable.py](file://backend/app/models/timetable.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [test_timetable_v2.py](file://backend/test_timetable_v2.py)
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
This document explains the directory registration verification endpoint `POST /api/v1/auth/register/student/verify`. It is the second step of a two-step, directory-gated student registration flow:

1. **Start**: The client sends only its roll number to request a one-time registration code. The server issues and delivers a six-digit code bound to the directory row for that roll number.
2. **Verify**: The client submits the roll number, the received registration code, and a password. On success, the system creates a student account, assigns the Student role, copies identity data from the directory, links the student to their section, and returns an authentication token.

The endpoint does not accept arbitrary personal fields such as `first_name` or `last_name`; it uses the authoritative directory values for name, email, programme, batch, section, and department.

## Project Structure
The verification endpoint lives in the authentication API layer and depends on models, services, and configuration used by the rest of the platform.

```mermaid
graph TB
Client["Client App"] --> AuthAPI["Authentication API<br/>register_student_verify()"]
AuthAPI --> Models["Models<br/>User, StudentProfile, StudentSection,<br/>DirectoryEntry, Section"]
AuthAPI --> CodeService["Registration Code Service<br/>issue(), consume()"]
CodeService --> Redis["Redis<br/>hashed codes, attempt counters"]
AuthAPI --> ProfileMeta["Profile Metadata Service<br/>build_document(), pin()"]
ProfileMeta --> IPFS["IPFS<br/>non-sensitive profile CID"]
```

**Diagram sources**
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:113-168](file://backend/app/services/registration_code.py#L113-L168)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

**Section sources**
- [auth.py:1-38](file://backend/app/api/auth.py#L1-L38)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)

## Core Components
The verification workflow combines several components:

| Component | Responsibility |
|---|---|
| Authentication API handler | Validates input, loads directory data, validates the code, creates the account, and returns a login payload. |
| Registration code service | Issues hashed codes, enforces TTL, limits attempts, and atomically consumes a code once. |
| Directory service | Imports and plans directory rows; directory rows are the source of truth for student identity and section assignment. |
| Models | Represent users, student profiles, directory entries, sections, and permanent student-section membership. |
| Profile metadata service | Builds non-sensitive profile documents and pins them to IPFS, returning a content identifier when available. |

Key responsibilities:

- **Input validation**: Roll number, password presence and length, and code presence.
- **Directory gating**: Ensures the roll number exists in the directory and has not already been claimed.
- **Section resolution**: Finds the matching section by programme, batch year, and section letter, and checks department consistency.
- **Uniqueness checks**: Prevents duplicate roll numbers and duplicate university emails.
- **Code verification**: Uses constant-time comparison against a Redis-stored HMAC digest, with expiration and single-use enforcement.
- **Account creation**: Creates a `User`, `StudentProfile`, and `StudentSection`, then marks the directory row as claimed.
- **Token issuance**: Returns a JWT-like login payload including user data and, for students, the resolved section.

**Section sources**
- [auth.py:475-572](file://backend/app/api/auth.py#L475-L572)
- [registration_code.py:39-168](file://backend/app/services/registration_code.py#L39-L168)
- [directory.py:12-18](file://backend/app/services/directory.py#L12-L18)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

## Architecture Overview
The verification endpoint is part of a two-step registration flow controlled by directory data and Redis-backed registration codes.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Auth API<br/>register_student_verify()"
participant DB as "Database"
participant Redis as "Redis"
participant Meta as "Profile Metadata"
participant IPFS as "IPFS"
Client->>API : POST /api/v1/auth/register/student/verify<br/>roll_number, code, password
API->>DB : Load DirectoryEntry by roll_number
DB-->>API : DirectoryEntry or missing
API->>DB : Load Section by programme, batch_year, section_letter
DB-->>API : Section or inconsistent
API->>DB : Check StudentProfile uniqueness
DB-->>API : Uniqueness result
API->>DB : Check User email uniqueness
DB-->>API : Uniqueness result
API->>Redis : Validate code via consume()
Redis-->>API : Valid or error
API->>DB : Create User, StudentProfile, StudentSection
API->>DB : Mark DirectoryEntry.claimed_by
API->>Meta : Build non-sensitive profile document
Meta->>IPFS : Pin document
IPFS-->>Meta : Optional CID
Meta-->>API : Optional CID
API-->>Client : 201 login payload with token, user, section
```

**Diagram sources**
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

## Detailed Component Analysis

### Request Schema
The verify endpoint expects a JSON body containing:

| Field | Type | Required | Validation | Source or Purpose |
|---|---|---:|---|---|
| `roll_number` | string | Yes | Nonempty, trimmed, at most 64 characters | Identifies the directory row and is copied into the student profile. |
| `code` | string | Yes | Six ASCII digits | One-time registration code issued by the start step. |
| `password` | string | Yes | Present, maximum 1024 characters | Used to create the hashed password for the new student account. |

Fields such as `first_name`, `last_name`, `email`, `programme`, `batch`, and `section` are **not accepted** from the request. They are taken from the directory entry associated with `roll_number`.

**Section sources**
- [auth.py:475-482](file://backend/app/api/auth.py#L475-L482)
- [auth.py:520-530](file://backend/app/api/auth.py#L520-L530)
- [auth.py:550-558](file://backend/app/api/auth.py#L550-L558)

### Verification Logic
The endpoint performs these checks in order:

1. Parse and validate the JSON body.
2. Extract and normalize `roll_number`.
3. Validate `password` presence and length.
4. Require the `code` field.
5. Load the directory entry using a row lock.
6. Reject if the directory row is missing or already claimed.
7. Resolve the corresponding section by programme, batch year, and section letter.
8. Reject if the section is missing or its department does not match the directory entry.
9. Reject if a student profile already exists for the roll number.
10. Reject if the directory email is already registered as a user.
11. Call the registration code service to validate and consume the code.
12. Create the account and related records.
13. Commit the transaction.
14. Pin the non-sensitive profile document to IPFS when possible.
15. Return a successful login response.

```mermaid
flowchart TD
Start(["Request received"]) --> ValidateBody["Validate roll_number, code, password"]
ValidateBody --> BodyValid{"Body valid?"}
BodyValid --> |No| BadRequest["Return missing_fields error"]
BodyValid --> |Yes| LoadDir["Load DirectoryEntry by roll_number"]
LoadDir --> DirExists{"Directory row exists and unclaimed?"}
DirExists --> |No| DirError["Return directory error"]
DirExists --> |Yes| LoadSection["Load Section by programme, batch_year, section_letter"]
LoadSection --> SectionValid{"Section exists and department matches?"}
SectionValid --> |No| SectionError["Return section_not_found error"]
SectionValid --> |Yes| CheckRoll["Check StudentProfile uniqueness"]
CheckRoll --> RollUnique{"Roll number unused?"}
RollUnique --> |No| RollError["Return roll_number_already_registered"]
RollUnique --> |Yes| CheckEmail["Check User email uniqueness"]
CheckEmail --> EmailUnique{"Email unused?"}
EmailUnique --> |No| EmailError["Return email_already_registered"]
EmailUnique --> |Yes| ValidateCode["Validate and consume registration code"]
ValidateCode --> CodeValid{"Code valid and unused?"}
CodeValid --> |No| CodeError["Return registration code error"]
CodeValid --> |Yes| CreateAccount["Create User, StudentProfile, StudentSection"]
CreateAccount --> ClaimDir["Mark DirectoryEntry.claimed_by"]
ClaimDir --> Commit["Commit transaction"]
Commit --> PinProfile["Pin non-sensitive profile to IPFS"]
PinProfile --> Success["Return 201 login payload"]
```

**Diagram sources**
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)

**Section sources**
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)

### Two-Step Registration Flow
The verify endpoint is only meaningful after the start endpoint has issued a code.

| Step | Endpoint | Input | Output |
|---|---|---|---|
| Start | `POST /api/v1/auth/register/student/start` | `roll_number` | Message confirming code delivery and `expiresIn` TTL. |
| Verify | `POST /api/v1/auth/register/student/verify` | `roll_number`, `code`, `password` | 201 login payload with token, user, and section. |

The start step:

- Validates the roll number.
- Loads the directory row with a row lock.
- Checks that the row is not already claimed.
- Issues a hashed registration code through the registration code service.
- Returns the TTL configured for registration codes.

The verify step consumes that code and completes registration.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Auth API"
participant Redis as "Redis"
participant DB as "Database"
Client->>API : POST /auth/register/student/start {roll_number}
API->>DB : Load DirectoryEntry (locked)
DB-->>API : DirectoryEntry
API->>Redis : issue() hashed code
Redis-->>API : TTL
API-->>Client : 200 {message, expiresIn}
Client->>API : POST /auth/register/student/verify {roll_number, code, password}
API->>Redis : consume() hashed code
Redis-->>API : success or error
API->>DB : Create account and membership
API-->>Client : 201 login payload
```

**Diagram sources**
- [auth.py:497-517](file://backend/app/api/auth.py#L497-L517)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:113-168](file://backend/app/services/registration_code.py#L113-L168)

**Section sources**
- [auth.py:497-517](file://backend/app/api/auth.py#L497-L517)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)

### Account Creation Workflow
On successful verification, the endpoint performs the following account creation steps:

1. **User model instantiation**: A `User` row is created with:
   - Role: `STUDENT`
   - Email: lowercase version of the directory’s `university_email`
   - Password hash: derived from the submitted password
   - Full name: copied from the directory’s `full_name`
   - Department: copied from the directory’s `department`
   - Active status: enabled

2. **Automatic role assignment**: The user role is set to `UserRole.STUDENT`.

3. **Initial password setup**: The plain-text password is hashed before storage.

4. **StudentProfile creation**: A student profile is created with:
   - `user_id`: the newly created user
   - `roll_number`: the verified roll number
   - `batch`: the directory’s `batch_year` converted to a string
   - `programme`: the directory’s `programme`

5. **StudentSection membership creation**: A permanent membership is created linking the user to the resolved section.

6. **Directory claim update**: The directory row’s `claimed_by` field is set to the new user ID.

7. **Profile CID pinning**: A non-sensitive profile document is built and pinned to IPFS when available.

8. **Login payload return**: The response includes a message, JWT-based token, user data, expiry time, and student section information.

```mermaid
classDiagram
class User {
+int id
+UserRole role
+string email
+string full_name
+string department
+bool is_active
+string profile_cid
+to_dict() dict
}
class StudentProfile {
+int id
+int user_id
+string roll_number
+string batch
+string programme
+string profile_cid
+to_dict() dict
}
class StudentSection {
+int user_id
+int section_id
}
class DirectoryEntry {
+int id
+string roll_number
+string full_name
+string university_email
+string programme
+int batch_year
+string section_letter
+string department
+int claimed_by
+to_dict() dict
}
class Section {
+int id
+string programme
+int batch_year
+string letter
+string department
+to_dict() dict
}
User "1" -- "1" StudentProfile : "has"
User "1" -- "1" StudentSection : "owns membership"
Section "1" -- "1" StudentSection : "linked by"
DirectoryEntry "1" -- "1" User : "claimed_by"
```

**Diagram sources**
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

**Section sources**
- [auth.py:550-572](file://backend/app/api/auth.py#L550-L572)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

### Successful Response
A successful verification returns HTTP 201 with a login payload. The payload contains:

| Field | Meaning |
|---|---|
| `message` | Confirmation that the student was registered successfully. |
| `token` | JWT-based authentication token. |
| `user` | Serialized user object, including role, email, full name, department, active status, and creation timestamp. |
| `expiresIn` | Token lifetime in seconds. |
| `section` | For students, the resolved section object containing section ID, programme, batch year, and letter. |

The test suite confirms that:

- The response status is 201.
- The response includes a token and the expected eight-hour expiry.
- The directory row is marked as claimed.
- The student profile exists and contains the correct roll number, batch, and programme.
- The student has exactly one `StudentSection` membership.
- The membership references the correct section.
- The `/auth/me` endpoint returns the same section.
- The student can subsequently log in with the directory email and chosen password.

**Section sources**
- [auth.py:375-387](file://backend/app/api/auth.py#L375-L387)
- [auth.py:571-572](file://backend/app/api/auth.py#L571-L572)
- [test_timetable_v2.py:1403-1419](file://backend/test_timetable_v2.py#L1403-L1419)

### Error Handling
The endpoint handles several categories of errors:

| Scenario | Status | Error Category | Error Code | Behavior |
|---|---:|---|---|---|
| Missing or invalid JSON body | 400 | `request` | `missing_fields` | Roll number must be present, nonempty, and at most 64 characters. |
| Missing or invalid password | 400 | `request` | `missing_fields` | Password must be present and at most 1024 characters. |
| Missing code | 400 | `request` | `missing_fields` | The `code` field is required. |
| Directory row missing | 404 | `directory` | `directory_row_missing` | The roll number is absent from the directory. |
| Directory row already claimed | 409 | `directory` | `directory_already_claimed` | Another user already owns this directory identity. |
| Section missing or inconsistent | 409 | `directory` | `section_not_found` | No matching section or department mismatch. |
| Roll number already registered | 409 | `student` | `roll_number_already_registered` | A student profile already exists for the roll number. |
| Email already registered | 409 | `user` | `email_already_registered` | The directory email is already a user. |
| Code expired or already used | 401 | `registration` | `code_expired` | The code no longer exists in Redis or was consumed. |
| Invalid code shape or value | 401 | `registration` | `code_invalid` | Code is not six ASCII digits or does not match the stored digest. |
| Too many attempts | 429 | `rate_limit` | `code_attempts_exceeded` | More than the configured maximum attempts within the window. |
| Database integrity conflict | 409 | `directory` | `master_data_conflict` | A concurrent or unexpected uniqueness violation occurred. |
| Database failure | 500 | `directory` | `database_error` | A database exception occurred during registration. |

The registration code service also raises structured errors for:

- Missing or unavailable Redis store.
- Invalid configuration values.
- SMTP delivery failures when SMTP delivery is configured.

**Section sources**
- [auth.py:485-494](file://backend/app/api/auth.py#L485-L494)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:39-73](file://backend/app/services/registration_code.py#L39-L73)
- [registration_code.py:113-168](file://backend/app/services/registration_code.py#L113-L168)

### Relationship Between Directory Entries, Sections, and Student Profiles
The directory is the authoritative source of student identity. Importing the directory does not create accounts; it only creates or updates `DirectoryEntry` rows and ensures the corresponding `Section` exists.

| Entity | Role in Registration | Key Fields |
|---|---|---|
| `DirectoryEntry` | Authoritative student identity record imported by administration. | `roll_number`, `full_name`, `university_email`, `programme`, `batch_year`, `section_letter`, `department`, `claimed_by` |
| `Section` | Permanent academic cohort definition. | `programme`, `batch_year`, `letter`, `department` |
| `User` | Core account with credentials and role. | `role=STUDENT`, `email`, `password_hash`, `full_name`, `department`, `is_active` |
| `StudentProfile` | Role-specific extension linking the user to institutional identity. | `user_id`, `roll_number`, `batch`, `programme` |
| `StudentSection` | Permanent membership linking a student to exactly one section. | `user_id`, `section_id` |

The verify endpoint:

- Reads identity from `DirectoryEntry`.
- Resolves `Section` by programme, batch year, and section letter.
- Creates `User` and `StudentProfile`.
- Creates `StudentSection` linking the user to the resolved section.
- Marks the directory row as claimed.

```mermaid
erDiagram
DIRECTORY_ENTRY {
int id PK
string roll_number UK
string full_name
string university_email UK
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
string email UK
string password_hash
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
}
STUDENT_SECTION {
int user_id PK FK
int section_id FK
}
DIRECTORY_ENTRY ||--o{ USER : "claimed_by"
SECTION ||--o{ STUDENT_SECTION : "contains"
USER ||--o{ STUDENT_PROFILE : "has"
USER ||--o{ STUDENT_SECTION : "member"
```

**Diagram sources**
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)

**Section sources**
- [directory.py:12-18](file://backend/app/services/directory.py#L12-L18)
- [directory.py:145-157](file://backend/app/services/directory.py#L145-L157)
- [auth.py:534-560](file://backend/app/api/auth.py#L534-L560)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)
- [auth_models.py:71-192](file://backend/app/models/auth.py#L71-L192)

## Dependency Analysis
The verification endpoint has clear dependencies:

- **Flask request/response**: Parses JSON and returns JSON responses.
- **SQLAlchemy session**: Performs locked reads, inserts, and commits.
- **Models**: `User`, `StudentProfile`, `StudentSection`, `DirectoryEntry`, `Section`.
- **Registration code service**: Encapsulates Redis-backed code issuance, consumption, rate limiting, and delivery.
- **Profile metadata service**: Builds and pins non-sensitive profile documents.
- **Configuration**: Controls email domain validation, code TTL, attempt limits, delivery mode, and development endpoints.

```mermaid
graph LR
AuthAPI["auth.py<br/>register_student_verify()"] --> Models["models/auth.py<br/>User, StudentProfile"]
AuthAPI --> TimetableModels["models/timetable.py<br/>DirectoryEntry, Section, StudentSection"]
AuthAPI --> CodeService["services/registration_code.py"]
AuthAPI --> ProfileMeta["services/profile_metadata.py"]
CodeService --> Redis["Redis"]
```

**Diagram sources**
- [auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:45-59](file://backend/app/services/registration_code.py#L45-L59)

**Section sources**
- [auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:45-59](file://backend/app/services/registration_code.py#L45-L59)

## Performance Considerations
- **Row locking**: Directory and section queries use row locks to prevent race conditions during registration.
- **Atomic Redis operations**: Code issuance, attempt counting, and consumption use Redis scripts to ensure atomicity.
- **Constant-time comparison**: Submitted codes are compared using constant-time comparison to reduce timing side-channel risk.
- **Attempt limiting**: Excessive failed attempts are rate-limited per roll number.
- **Single-use codes**: Codes are deleted from Redis upon successful consumption.
- **TTL-based expiration**: Codes expire after the configured TTL.
- **IPFS decoupling**: Profile CID pinning is best-effort; registration succeeds even if IPFS is unavailable.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and recommended actions:

| Symptom | Likely Cause | Recommended Action |
|---|---|---|
| 400 `missing_fields` | Missing `roll_number`, `code`, or `password`; wrong types or lengths. | Ensure the request includes all three fields with correct types and constraints. |
| 404 `directory_row_missing` | Roll number not present in the imported directory. | Confirm the directory import succeeded and the roll number exists. |
| 409 `directory_already_claimed` | Another user already registered this directory identity. | Use a different roll number or have an administrator reset the claim. |
| 409 `section_not_found` | No matching section or department mismatch. | Verify the directory row’s programme, batch year, section letter, and department match an existing section. |
| 409 `roll_number_already_registered` | Student profile already exists. | Use a different roll number or investigate duplicate registration attempts. |
| 409 `email_already_registered` | Directory email already belongs to another user. | Use a different directory email or resolve the duplicate email externally. |
| 401 `code_expired` | Code expired or already used. | Request a new code via the start endpoint. |
| 401 `code_invalid` | Wrong code format or value. | Confirm the code is six digits and matches what was delivered. |
| 429 `code_attempts_exceeded` | Too many attempts within the time window. | Wait for the attempt window to reset and try again. |
| 503 `code_store_unavailable` | Redis is missing or unreachable. | Configure `REDIS_URL` and ensure Redis is running. |
| 500 `database_error` | Database exception during registration. | Retry after resolving database issues; request a new code if necessary. |

**Section sources**
- [auth.py:485-494](file://backend/app/api/auth.py#L485-L494)
- [auth.py:520-572](file://backend/app/api/auth.py#L520-L572)
- [registration_code.py:39-73](file://backend/app/services/registration_code.py#L39-L73)
- [registration_code.py:113-168](file://backend/app/services/registration_code.py#L113-L168)

## Conclusion
The `POST /api/v1/auth/register/student/verify` endpoint is the secure completion point for directory-gated student registration. It enforces directory authority, section correctness, uniqueness constraints, and one-time code semantics while creating a fully initialized student account. Clients should call the start endpoint first, receive a six-digit code, and then submit that code along with a password to complete registration. Errors are categorized clearly so clients can distinguish between missing input, directory problems, code problems, uniqueness conflicts, and infrastructure failures.

[No sources needed since this section summarizes without analyzing specific files]