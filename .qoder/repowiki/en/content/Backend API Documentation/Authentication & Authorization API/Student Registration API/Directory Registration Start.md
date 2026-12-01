# Directory Registration Start

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [registration_code.py](file://backend/app/services/registration_code.py)
- [timetable.py](file://backend/app/models/timetable.py)
- [directory.py](file://backend/app/services/directory.py)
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
This document explains the directory registration start flow for students, centered on the `POST /api/v1/auth/register/student/start` endpoint. It describes how the endpoint validates a student roll number against the `DirectoryEntry` table, generates a secure six-digit registration code, stores only its cryptographic digest in Redis with an expiration time, and returns that expiration duration to the client. It also documents the relationship between directory entries, sections, and student accounts, including automatic section assignment during verification, rate limiting, duplicate prevention, and configuration-driven delivery behavior.

## Project Structure
The directory registration start flow spans three layers:

- API layer: Flask route handling request parsing, validation, database locking, and response formatting.
- Service layer: Registration code generation, Redis storage, attempt tracking, and optional email delivery.
- Data layer: SQLAlchemy models for directory entries, sections, and student memberships.

```mermaid
graph TB
Client["Client App"] --> API["Flask Auth API<br/>register_student_start()"]
API --> DB["SQLAlchemy Database<br/>DirectoryEntry, Section, StudentSection"]
API --> RCService["Registration Code Service<br/>issue(), consume()"]
RCService --> Redis["Redis Cache<br/>code digest + attempts"]
RCService --> Delivery["Code Delivery<br/>log or SMTP"]
```

**Diagram sources**
- [auth.py:497-517](file://backend/app/api/auth.py#L497-L517)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)
- [timetable.py:339-367](file://backend/app/models/timetable.py#L339-L367)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [registration_code.py:1-6](file://backend/app/services/registration_code.py#L1-L6)

## Core Components
- `register_student_start`: Validates the request, locks and checks the directory entry, issues a registration code, and returns the TTL.
- `registration_code.issue`: Generates a six-digit code, binds it to directory data using HMAC, stores only the digest in Redis with expiration, optionally delivers the plaintext code, and supports development caching.
- `_directory_request` and `_directory_claim_error`: Enforce roll number format and prevent duplicate code issuance for already claimed entries.
- `DirectoryEntry`, `Section`, and `StudentSection`: Model the imported identity, permanent cohort, and student membership used across registration and verification.

**Section sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)
- [registration_code.py:39-142](file://backend/app/services/registration_code.py#L39-L142)
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

## Architecture Overview
The directory registration start flow is intentionally split into two phases:

1. **Start**: Issue a short-lived registration code tied to a directory entry.
2. **Verify**: Consume the code, create the user account, assign the correct section, and mark the directory entry as claimed.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "auth.register_student_start"
participant DB as "Database"
participant RC as "registration_code.issue"
participant Redis as "Redis"
participant Delivery as "Delivery (log/SMTP)"
Client->>API : POST /api/v1/auth/register/student/start {roll_number}
API->>DB : SELECT DirectoryEntry WHERE roll_number FOR UPDATE
DB-->>API : DirectoryEntry or None
API->>API : Validate claim state
API->>RC : issue(entry)
RC->>Redis : SET code_digest EX ttl
RC->>Delivery : Deliver plaintext code (log or SMTP)
Delivery-->>RC : Success or failure
RC-->>API : ttl
API-->>Client : 200 {message, expiresIn}
```

**Diagram sources**
- [auth.py:497-517](file://backend/app/api/auth.py#L497-L517)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)

## Detailed Component Analysis

### Request Validation and Directory Lookup
The endpoint first parses the JSON body and enforces these rules:
- The body must be a JSON object.
- `roll_number` must be present, nonempty, ASCII text, and at most 64 characters.
- The directory entry is fetched with row-level locking to avoid concurrent claims.
- If no directory row exists, the request fails with a directory-not-found error.
- If the directory row is already claimed by another user, the request fails with a conflict error.

```mermaid
flowchart TD
Start(["Request Received"]) --> Parse["Parse JSON body"]
Parse --> ValidateRoll{"roll_number valid?"}
ValidateRoll --> |No| Error400["Return missing_fields 400"]
ValidateRoll --> |Yes| LockEntry["Lock DirectoryEntry by roll_number"]
LockEntry --> Found{"Entry found?"}
Found --> |No| Error404["Return directory_row_missing 404"]
Found --> |Yes| Claimed{"claimed_by is null?"}
Claimed --> |No| Error409["Return directory_already_claimed 409"]
Claimed --> |Yes| IssueCode["Call registration_code.issue(entry)"]
IssueCode --> Commit["Commit transaction"]
Commit --> Response["Return 200 {message, expiresIn}"]
```

**Diagram sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)

**Section sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)

### Registration Code Generation and Expiration
The service layer handles code lifecycle:
- A six-digit numeric code is generated securely.
- The code is bound to the directory entry fields using HMAC so that codes cannot be reused across different rolls, names, emails, programmes, batches, sections, departments, or after re-imports.
- Only the HMAC digest is stored in Redis under a hashed key derived from the roll number.
- Redis stores the digest with an expiration configured by `REGISTRATION_CODE_TTL_SECONDS`.
- The endpoint returns `expiresIn`, which is the TTL in seconds.
- Plaintext delivery is controlled by `AUTH_CODE_DELIVERY`; production should use SMTP, while development may log the code.

```mermaid
flowchart TD
Gen["Generate six-digit code"] --> Digest["Compute HMAC digest over entry fields + code"]
Digest --> Key["Build Redis key from roll_number hash"]
Key --> Store["SET digest EX ttl"]
Store --> DeliveryCheck{"Delivery enabled?"}
DeliveryCheck --> |Log| LogDelivery["Log code to application logger"]
DeliveryCheck --> |SMTP| SendMail["Send email with code and expiry"]
LogDelivery --> DevCache["Optional process-local dev cache"]
SendMail --> DevCache
DevCache --> ReturnTTL["Return ttl to caller"]
```

**Diagram sources**
- [registration_code.py:53-68](file://backend/app/services/registration_code.py#L53-L68)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)

**Section sources**
- [registration_code.py:39-142](file://backend/app/services/registration_code.py#L39-L142)
- [config.py:160-165](file://backend/app/config.py#L160-L165)

### Duplicate Code Prevention and Atomicity
Duplicate code issuance is prevented through several mechanisms:
- Directory rows are locked with `with_for_update()` before checking `claimed_by`.
- Redis keys are based on a SHA-256 hash of the roll number, avoiding exposure of personal identifiers in cache keys.
- Codes are not stored as plaintext; only HMAC digests are cached.
- Consumption uses an atomic Redis script to compare and delete the stored digest, preventing race conditions where multiple requests try to consume the same code.
- Development plaintext caching is process-local and cleared when Redis operations fail or when consumption occurs.

```mermaid
flowchart TD
Attempt["Consume request"] --> Attempts["Atomic attempt counter"]
Attempts --> Limit{"Attempts exceeded?"}
Limit --> |Yes| RateLimit["Return 429 code_attempts_exceeded"]
Limit --> |No| GetDigest["GET stored digest"]
GetDigest --> Exists{"Digest exists?"}
Exists --> |No| Expired["Return code_expired 401"]
Exists --> |Yes| Compare["Constant-time HMAC compare"]
Compare --> Valid{"Valid shape and match?"}
Valid --> |No| Invalid["Return code_invalid 401"]
Valid --> |Yes| CAS["Atomic DEL if value unchanged"]
CAS --> Consumed{"Deleted successfully?"}
Consumed --> |No| AlreadyUsed["Return code_expired 401"]
Consumed --> |Yes| ClearDev["Clear dev cache"]
```

**Diagram sources**
- [registration_code.py:21-34](file://backend/app/services/registration_code.py#L21-L34)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)

**Section sources**
- [registration_code.py:21-34](file://backend/app/services/registration_code.py#L21-L34)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)

### Section Assignment and Directory-to-Section Relationship
Automatic section assignment happens during verification, not during start:
- The verifier looks up the `Section` matching the directory entry’s `programme`, `batch_year`, and `section_letter`.
- It verifies that the section’s department matches the directory entry’s department.
- On success, it creates the user, student profile, and `StudentSection` membership pointing to that section.
- The directory entry is then marked as claimed by the new user.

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
class StudentSection {
+int user_id
+int section_id
+datetime since
}
DirectoryEntry --> Section : "Verifier matches programme,batch_year,letter"
StudentSection --> Section : "Permanent membership"
```

**Diagram sources**
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)
- [auth.py:539-560](file://backend/app/api/auth.py#L539-L560)

**Section sources**
- [auth.py:539-560](file://backend/app/api/auth.py#L539-L560)
- [timetable.py:61-84](file://backend/app/models/timetable.py#L61-L84)
- [timetable.py:339-381](file://backend/app/models/timetable.py#L339-L381)

### Request Parameters and Response Format
- **Request body**:
  - `roll_number`: Required string, nonempty, at most 64 characters.
- **Successful response**:
  - HTTP status `200`.
  - JSON object containing:
    - `message`: Confirmation that a registration code was sent to the directory address.
    - `expiresIn`: Integer seconds representing the code TTL.

**Section sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)

### Business Logic Summary
- Roll numbers are validated against the `DirectoryEntry` table.
- Only unclaimed directory entries can receive a new registration code.
- Each code is unique, short-lived, and bound to the specific directory identity.
- Redis provides fast, atomic, and secure storage for code digests and attempt counters.
- Section assignment is enforced during verification using master data from the `Section` table.
- Duplicate code generation is prevented by directory claim state, Redis keying, and atomic consumption.

**Section sources**
- [auth.py:497-517](file://backend/app/api/auth.py#L497-L517)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)
- [auth.py:539-560](file://backend/app/api/auth.py#L539-L560)

## Dependency Analysis
The start endpoint depends on:
- Request parsing helpers for roll number validation.
- Directory claim validation helpers.
- The registration code service for code issuance and Redis interaction.
- SQLAlchemy models for directory entries and sections.
- Configuration values for Redis URL, code TTL, delivery mode, and development endpoints.

```mermaid
graph LR
AuthAPI["auth.register_student_start"] --> DirReq["_directory_request"]
AuthAPI --> DirClaim["_directory_claim_error"]
AuthAPI --> RC["registration_code.issue"]
RC --> RedisCfg["REDIS_URL"]
RC --> TTL["REGISTRATION_CODE_TTL_SECONDS"]
RC --> Delivery["AUTH_CODE_DELIVERY"]
AuthAPI --> Models["DirectoryEntry, Section, StudentSection"]
```

**Diagram sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)
- [config.py:39](file://backend/app/config.py#L39)
- [config.py:160-165](file://backend/app/config.py#L160-L165)

**Section sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)
- [config.py:39](file://backend/app/config.py#L39)
- [config.py:160-165](file://backend/app/config.py#L160-L165)

## Performance Considerations
- Redis connection timeouts are set to two seconds for both socket connect and read operations, reducing latency spikes when Redis is unavailable.
- Atomic Lua scripts in Redis minimize contention for code consumption and attempt counting.
- Directory lookups use row-level locking to serialize conflicting claims safely.
- Code delivery defaults to logging, which avoids external network overhead in development.
- Process-local development code caching is bounded and cleaned up to avoid unbounded memory growth.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Errors from the Start Endpoint
- **Missing or invalid roll number**: Occurs when the request body is not a JSON object or `roll_number` is empty or exceeds 64 characters.
- **Directory row missing**: Occurs when no `DirectoryEntry` matches the provided roll number.
- **Directory already claimed**: Occurs when the directory entry has a non-null `claimed_by`.
- **Database error**: Occurs when a SQLAlchemy exception prevents starting registration.

**Section sources**
- [auth.py:475-517](file://backend/app/api/auth.py#L475-L517)

### Common Errors from the Registration Code Service
- **Redis unavailable**: Occurs when `REDIS_URL` is missing or Redis operations fail.
- **Invalid configuration**: Occurs when code TTL is not positive or delivery mode is unsupported.
- **Code delivery failed**: Occurs when SMTP delivery is enabled but credentials or host configuration are missing or sending fails.
- **Rate limit exceeded**: Occurs when too many code attempts are made within the attempt window.
- **Code expired or already used**: Occurs when the stored digest is missing or consumed atomically by another request.
- **Code invalid**: Occurs when the submitted code does not match the expected six-digit ASCII digit shape or HMAC digest.

**Section sources**
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)
- [registration_code.py:71-73](file://backend/app/services/registration_code.py#L71-L73)
- [registration_code.py:85-110](file://backend/app/services/registration_code.py#L85-L110)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)
- [registration_code.py:145-168](file://backend/app/services/registration_code.py#L145-L168)

### Section Assignment Failures During Verification
- **Section not found or inconsistent**: Occurs when no `Section` matches the directory entry’s programme, batch year, and section letter, or when the section’s department differs from the directory entry’s department.
- **Master data conflict**: Occurs when integrity constraints prevent creating duplicate identities.

**Section sources**
- [auth.py:539-570](file://backend/app/api/auth.py#L539-L570)

### Directory Import and Section Consistency
Directory imports validate departments against known departments and ensure section consistency:
- Departments are derived from staff whitelist, timetable courses, rooms, and existing sections.
- Section definitions must agree on department per programme, batch year, and letter.
- New sections are created only when the triple `(programme, batch_year, letter)` is absent.

**Section sources**
- [directory.py:21-26](file://backend/app/services/directory.py#L21-L26)
- [directory.py:91-123](file://backend/app/services/directory.py#L91-L123)
- [directory.py:145-157](file://backend/app/services/directory.py#L145-L157)

## Conclusion
The directory registration start endpoint provides a secure, auditable, and scalable way to initiate student registration. It validates roll numbers against authoritative directory data, issues short-lived codes whose digests are safely cached in Redis, and returns clear expiration information to clients. Duplicate code generation is prevented through directory claim state, cryptographic binding, and atomic Redis operations. Automatic section assignment is enforced during verification using master data from the `Section` table, ensuring students are placed into the correct permanent cohort. Proper configuration of Redis, code TTL, and delivery mode is essential for reliable operation in both development and production environments.