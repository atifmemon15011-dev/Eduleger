# Core User Models

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/models/auth.py)
- [student.py](file://backend/app/models/student.py)
- [profile_metadata.py](file://backend/app/services/profile_metadata.py)
- [auth_api.py](file://backend/app/api/auth.py)
- [students_api.py](file://backend/app/api/students.py)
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
This document describes the core user authentication and profile data model for the system. It focuses on:
- The `InstitutionWhitelist`, `User`, `FacultyProfile`, and `StudentProfile` models.
- Role-based access control using `ADMIN`, `HOD`, `FACULTY`, and `STUDENT`.
- IPFS-backed non-sensitive profile metadata through `profile_cid` fields.
- Registration flows, profile creation patterns, validation rules, and security considerations.

The goal is to make the identity and governance foundation clear for both developers and stakeholders who need to understand how users are created, verified, and represented across roles.

## Project Structure
The relevant code lives under the backend application:
- Data models are defined in the authentication module.
- API endpoints handle registration, login, and profile retrieval.
- A service builds and pins non-sensitive profile documents to IPFS.
- Student identity endpoints manage device binding and biometric enrollment separately from the core role profiles.

```mermaid
graph TB
subgraph "Backend Application"
AuthModels["Authentication Models<br/>InstitutionWhitelist, User,<br/>FacultyProfile, StudentProfile"]
AuthAPI["Auth API Endpoints<br/>Register HOD/Faculty/Student,<br/>Login, Get Current User"]
ProfileMetadata["Profile Metadata Service<br/>Build + Pin Non-Sensitive Document"]
StudentsAPI["Student Identity API<br/>Device Binding,<br/>Biometric Enrollment"]
end
AuthAPI --> AuthModels
AuthAPI --> ProfileMetadata
StudentsAPI --> AuthModels
```

**Diagram sources**
- [auth.py:43-192](file://backend/app/models/auth.py#L43-L192)
- [auth_api.py:78-572](file://backend/app/api/auth.py#L78-L572)
- [profile_metadata.py:24-82](file://backend/app/services/profile_metadata.py#L24-L82)
- [students_api.py:54-73](file://backend/app/api/students.py#L54-L73)

**Section sources**
- [auth.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [auth_api.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [profile_metadata.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)

## Core Components
This section defines the primary entities and their responsibilities.

### InstitutionWhitelist
Purpose:
- Stores official institutional staff records used to auto-verify HOD registrations.
- Enforces uniqueness of employee identifiers and institutional email addresses.

Key attributes:
- `id`: Primary key.
- `employee_id`: Unique institutional employee identifier.
- `department`: Academic department name.
- `name`: Full name of the staff member.
- `email`: Institutional email address.

Constraints and business rules:
- `employee_id` is required and globally unique.
- `email` is required and globally unique.
- Used during HOD registration to verify that an applicant’s employee ID and email match an approved record.

### User
Purpose:
- Represents the core account for all institutional roles.
- Holds credentials, role, name, optional department, active status, and optionally a top-level `profile_cid`.

Key attributes:
- `id`: Primary key.
- `role`: Enumerated role (`ADMIN`, `HOD`, `FACULTY`, `STUDENT`).
- `email`: Required, globally unique institutional email.
- `password_hash`: Argon2id hashed password; never exposed.
- `full_name`: Required display name.
- `department`: Optional; may be null for cross-department roles.
- `created_at`: Account creation timestamp.
- `is_active`: Default true; can be disabled.
- `profile_cid`: Nullable IPFS CID for roles without a dedicated profile row (e.g., HOD).

Relationships:
- One-to-one with `FacultyProfile` when role is `FACULTY`.
- One-to-one with `StudentProfile` when role is `STUDENT`.

Validation and serialization:
- `to_dict()` returns safe JSON without exposing `password_hash`.
- Role values are normalized to strings or enum values for serialization.

### FacultyProfile
Purpose:
- Extends a `User` account with faculty-specific institutional identifiers.

Key attributes:
- `id`: Primary key.
- `user_id`: Foreign key to `User`; one-to-one.
- `employee_id`: Unique faculty employee identifier.
- `profile_cid`: Nullable IPFS CID for pinned non-sensitive profile metadata.

Constraints and business rules:
- `user_id` is unique per faculty account.
- `employee_id` is globally unique across faculty profiles.
- Used by faculty registration and colleague listing.

### StudentProfile
Purpose:
- Extends a `User` account with student-specific academic identifiers.

Key attributes:
- `id`: Primary key.
- `user_id`: Foreign key to `User`; one-to-one.
- `roll_number`: Unique institutional roll number.
- `batch`: Academic cohort string.
- `programme`: Optional programme snapshot.
- `profile_cid`: Nullable IPFS CID for pinned non-sensitive profile metadata.

Constraints and business rules:
- `user_id` is unique per student account.
- `roll_number` is globally unique.
- Used by student registration and directory-gated sign-up flows.

**Section sources**
- [auth.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth.py:132-157](file://backend/app/models/auth.py#L132-L157)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

## Architecture Overview
The authentication architecture combines relational identity storage with optional decentralized metadata anchoring.

```mermaid
classDiagram
class InstitutionWhitelist {
+int id
+string employee_id
+string department
+string name
+string email
+to_dict() dict
}
class User {
+int id
+UserRole role
+string email
+string password_hash
+string full_name
+string department
+datetime created_at
+bool is_active
+string profile_cid
+to_dict() dict
}
class FacultyProfile {
+int id
+int user_id
+string employee_id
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
class UserRole {
<<enum>>
ADMIN
HOD
FACULTY
STUDENT
}
User --> FacultyProfile : "one-to-one"
User --> StudentProfile : "one-to-one"
User --> UserRole : "has role"
```

**Diagram sources**
- [auth.py:28-40](file://backend/app/models/auth.py#L28-L40)
- [auth.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth.py:132-157](file://backend/app/models/auth.py#L132-L157)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

## Detailed Component Analysis

### Entity Relationship Diagram
This diagram shows how users connect to role-specific profiles and where IPFS metadata CIDs are stored.

```mermaid
erDiagram
INSTITUTION_WHITELIST {
int id PK
string employee_id UK
string department
string name
string email UK
}
USERS {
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
FACULTY_PROFILES {
int id PK
int user_id UK FK
string employee_id UK
string profile_cid
}
STUDENT_PROFILES {
int id PK
int user_id UK FK
string roll_number UK
string batch
string programme
string profile_cid
}
USERS ||--o| FACULTY_PROFILES : "role == FACULTY"
USERS ||--o| STUDENT_PROFILES : "role == STUDENT"
```

**Diagram sources**
- [auth.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth.py:132-157](file://backend/app/models/auth.py#L132-L157)
- [auth.py:160-192](file://backend/app/models/auth.py#L160-L192)

### Role-Based Access Control Structure
Roles mirror the institutional governance hierarchy:
- `ADMIN`: System administrator.
- `HOD`: Head of Department, verified against `InstitutionWhitelist`.
- `FACULTY`: Teaching staff with a faculty profile.
- `STUDENT`: Learners with a student profile.

Access control behavior:
- Login issues an 8-hour JWT containing the user’s role.
- Some endpoints require specific roles (for example, faculty-only operations).
- The current user endpoint returns role-specific profile data and the appropriate `profile_cid`.

Security notes:
- Passwords are hashed before storage.
- Email uniqueness is enforced at the database level.
- Active/inactive status controls login eligibility.

**Section sources**
- [auth.py:28-40](file://backend/app/models/auth.py#L28-L40)
- [auth_api.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [auth_api.py:436-472](file://backend/app/api/auth.py#L436-L472)

### IPFS Integration for Profile Metadata
Non-sensitive profile metadata is pinned to IPFS during registration:
- The document includes role, full name, department, registration time, and role-specific identifiers such as roll number or employee ID.
- Sensitive fields like email, password, and password hash are never included.
- For `FACULTY` and `STUDENT`, the CID is stored on the role profile.
- For `HOD`, there is no role profile row, so the CID is stored on the `User.profile_cid` field.
- If IPFS is unreachable, registration still succeeds with a null CID; a backfill process can fill it later.

```mermaid
flowchart TD
Start(["Registration Request"]) --> BuildDoc["Build Non-Sensitive Profile Document"]
BuildDoc --> PinIPFS["Pin Document to IPFS"]
PinIPFS --> IPFSOK{"IPFS Success?"}
IPFSOK --> |Yes| StoreCID["Store CID on Role Profile or User"]
IPFSOK --> |No| NullCID["Leave CID Null and Log Warning"]
StoreCID --> Commit["Commit Database Transaction"]
NullCID --> Commit
Commit --> Response(["Return Registered User and CID"])
```

**Diagram sources**
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)
- [auth_api.py:53-75](file://backend/app/api/auth.py#L53-L75)

**Section sources**
- [profile_metadata.py:1-13](file://backend/app/services/profile_metadata.py#L1-L13)
- [profile_metadata.py:24-82](file://backend/app/services/profile_metadata.py#L24-L82)
- [auth_api.py:53-75](file://backend/app/api/auth.py#L53-L75)

### User Registration Flows

#### HOD Registration Flow
Steps:
1. Validate required fields: employee ID, department, full name, email, password.
2. Verify the applicant against `InstitutionWhitelist`.
3. Check that the email is not already registered.
4. Hash the password and create a `User` with role `HOD`.
5. Pin non-sensitive metadata and store the CID on the `User` row.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AuthAPI as "Auth API"
participant DB as "Database"
participant Meta as "Profile Metadata Service"
Client->>AuthAPI : POST /auth/register/hod
AuthAPI->>DB : Lookup whitelist by employee_id and email
DB-->>AuthAPI : Whitelist entry or none
AuthAPI->>DB : Check email uniqueness
DB-->>AuthAPI : Uniqueness result
AuthAPI->>DB : Create User(role=HOD)
AuthAPI->>Meta : build_document(user, employee_id)
Meta-->>AuthAPI : document
AuthAPI->>Meta : pin(document)
Meta-->>AuthAPI : cid or None
AuthAPI->>DB : Store profile_cid on User
AuthAPI-->>Client : 201 with user and profile_cid
```

**Diagram sources**
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)

**Section sources**
- [auth_api.py:78-158](file://backend/app/api/auth.py#L78-L158)

#### Faculty Registration Flow
Steps:
1. Validate required fields: employee ID, full name, department, email, password.
2. Validate institutional email domain.
3. Check that the faculty employee ID is not already registered.
4. Check that the email is not already registered.
5. Create `User(role=FACULTY)` and `FacultyProfile`.
6. Pin non-sensitive metadata and store the CID on the faculty profile.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AuthAPI as "Auth API"
participant DB as "Database"
participant Meta as "Profile Metadata Service"
Client->>AuthAPI : POST /auth/register/faculty
AuthAPI->>AuthAPI : Validate institutional email domain
AuthAPI->>DB : Check employee_id uniqueness
DB-->>AuthAPI : Uniqueness result
AuthAPI->>DB : Check email uniqueness
DB-->>AuthAPI : Uniqueness result
AuthAPI->>DB : Create User(role=FACULTY)
AuthAPI->>DB : Create FacultyProfile
AuthAPI->>Meta : build_document(user, employee_id)
Meta-->>AuthAPI : document
AuthAPI->>Meta : pin(document)
Meta-->>AuthAPI : cid or None
AuthAPI->>DB : Store profile_cid on FacultyProfile
AuthAPI-->>Client : 201 with user, profile, and profile_cid
```

**Diagram sources**
- [auth_api.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)

**Section sources**
- [auth_api.py:161-254](file://backend/app/api/auth.py#L161-L254)

#### Student Registration Flow
There are two paths:

1. Legacy open registration:
   - Requires an explicit configuration flag.
   - Validates institutional email domain, roll number uniqueness, and email uniqueness.
   - Creates `User(role=STUDENT)` and `StudentProfile`.
   - Pins metadata and stores CID on the student profile.

2. Directory-gated registration:
   - Uses a two-step flow: start and verify.
   - Starts by reserving a directory roll number and issuing a registration code.
   - Verifies the code, checks section consistency, ensures roll number and email uniqueness, creates the user and student profile, links the student to a section, and pins metadata.

```mermaid
flowchart TD
Start(["Student Registration"]) --> PathChoice{"Open or Directory-Gated?"}
PathChoice --> |Open| OpenFlow["Validate Domain<br/>Check Roll Number<br/>Check Email<br/>Create User + StudentProfile<br/>Pin Metadata"]
PathChoice --> |Directory| DirFlow["Start: Reserve Directory Entry<br/>Verify: Validate Code + Section<br/>Create User + StudentProfile + Section<br/>Pin Metadata"]
OpenFlow --> Done(["Return Registered Student"])
DirFlow --> Done
```

**Diagram sources**
- [auth_api.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth_api.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [profile_metadata.py:24-59](file://backend/app/services/profile_metadata.py#L24-L59)

**Section sources**
- [auth_api.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth_api.py:497-572](file://backend/app/api/auth.py#L497-L572)

### Profile Creation Patterns
- HOD accounts have no role-specific profile row; their non-sensitive metadata CID is stored directly on `User.profile_cid`.
- Faculty accounts create a `FacultyProfile` row linked by `user_id`; CID is stored on `FacultyProfile.profile_cid`.
- Student accounts create a `StudentProfile` row linked by `user_id`; CID is stored on `StudentProfile.profile_cid`.
- The current user endpoint returns the role-specific profile when present and resolves the correct CID source.

**Section sources**
- [auth_api.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [profile_metadata.py:62-82](file://backend/app/services/profile_metadata.py#L62-L82)

### Data Validation Rules
Common validation rules:
- Missing fields return a structured error with check, code, and message.
- Institutional email domain is validated against a configured domain.
- Email uniqueness is enforced at both API and database levels.
- Role-specific identifiers are checked for uniqueness:
  - Faculty: `employee_id`.
  - Student: `roll_number`.
- Directory-gated student registration validates:
  - Directory entry existence and claim state.
  - Section consistency.
  - Roll number and email uniqueness.
  - Valid registration code consumption.

Error handling:
- Integrity errors and database errors are caught and converted into consistent API responses.
- IPFS pin failures do not fail registration; they log warnings and leave CID null.

**Section sources**
- [auth_api.py:41-50](file://backend/app/api/auth.py#L41-L50)
- [auth_api.py:95-158](file://backend/app/api/auth.py#L95-L158)
- [auth_api.py:177-254](file://backend/app/api/auth.py#L177-L254)
- [auth_api.py:274-358](file://backend/app/api/auth.py#L274-L358)
- [auth_api.py:497-572](file://backend/app/api/auth.py#L497-L572)

### Security Considerations

Password hashing:
- Passwords are hashed before being stored.
- The `password_hash` column is never exposed through `to_dict()` or API responses.

Email uniqueness:
- The `email` column has a unique constraint.
- Registration endpoints explicitly check for existing emails before creating users.

Institutional verification:
- HOD registration requires matching entries in `InstitutionWhitelist`.
- Faculty and student registration validate institutional email domains.
- Directory-gated student registration ties registration to pre-approved directory entries.

Account lifecycle:
- New accounts are active by default.
- Deactivated accounts cannot log in.

JWT issuance:
- Login returns an 8-hour JWT containing the user’s role.
- Protected endpoints use role checks where applicable.

**Section sources**
- [auth.py:85-129](file://backend/app/models/auth.py#L85-L129)
- [auth_api.py:122-141](file://backend/app/api/auth.py#L122-L141)
- [auth_api.py:192-228](file://backend/app/api/auth.py#L192-L228)
- [auth_api.py:293-339](file://backend/app/api/auth.py#L293-L339)
- [auth_api.py:416-433](file://backend/app/api/auth.py#L416-L433)

## Dependency Analysis
The authentication and profile system depends on:
- SQLAlchemy models for relational integrity.
- Flask request/response handling.
- Configuration for institutional domain and feature flags.
- IPFS upload service for metadata pinning.
- Registration code service for directory-gated flows.

```mermaid
graph LR
AuthAPI["Auth API"] --> Models["User, FacultyProfile, StudentProfile"]
AuthAPI --> Whitelist["InstitutionWhitelist"]
AuthAPI --> MetaService["Profile Metadata Service"]
AuthAPI --> RegCode["Registration Code Service"]
MetaService --> IPFS["IPFS Upload"]
```

**Diagram sources**
- [auth_api.py:24-36](file://backend/app/api/auth.py#L24-L36)
- [profile_metadata.py:19-21](file://backend/app/services/profile_metadata.py#L19-L21)

**Section sources**
- [auth_api.py:24-36](file://backend/app/api/auth.py#L24-L36)
- [profile_metadata.py:19-21](file://backend/app/services/profile_metadata.py#L19-L21)

## Performance Considerations
- Registration performs multiple database lookups for uniqueness and whitelist verification; indexes on `email`, `employee_id`, and `roll_number` help performance.
- IPFS pinning is best-effort and does not block registration; this avoids external service latency from failing user creation.
- Backfill processes can update missing `profile_cid` values after the fact.
- Avoid exposing sensitive fields in serialized responses to reduce payload size and risk.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing fields during registration: ensure all required fields are provided.
- Invalid institutional email domain: configure and use the expected domain.
- Duplicate email or role-specific identifier: choose a different email or identifier.
- HOD not whitelisted: confirm the employee ID and email exist in the institution whitelist.
- Directory roll already claimed: request a new registration code.
- IPFS pin failure: registration still succeeds; run the backfill script to populate missing CIDs.
- Account disabled: contact an administrator to reactivate the account.

**Section sources**
- [auth_api.py:95-158](file://backend/app/api/auth.py#L95-L158)
- [auth_api.py:177-254](file://backend/app/api/auth.py#L177-L254)
- [auth_api.py:274-358](file://backend/app/api/auth.py#L274-L358)
- [auth_api.py:497-572](file://backend/app/api/auth.py#L497-L572)

## Conclusion
The core user model separates identity from role-specific details while enforcing strong institutional verification and secure credential handling. Roles map cleanly to governance responsibilities, and IPFS integration anchors non-sensitive profile metadata without compromising privacy. Registration flows support both direct institutional verification and directory-gated student onboarding, with robust validation and error handling throughout.

[No sources needed since this section summarizes without analyzing specific files]