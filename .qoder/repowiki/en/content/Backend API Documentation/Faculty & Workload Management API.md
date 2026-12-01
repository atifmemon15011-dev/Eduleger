# Faculty & Workload Management API

<cite>
**Referenced Files in This Document**
- [faculty.py](file://backend/app/api/faculty.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [workload.py](file://backend/app/services/workload.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [attendance_code.py](file://backend/app/services/attendance_code.py)
- [workload_models.py](file://backend/app/models/workload.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [WorkloadLedger.sol](file://contracts/contracts/WorkloadLedger.sol)
- [WorkloadLedger.json](file://contracts/deployed/WorkloadLedger.json)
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
This document provides comprehensive API documentation for faculty profile management and workload tracking endpoints. It covers:

- Faculty profile data model and role-based access.
- Faculty session lifecycle: starting a live QR session, student scan verification, zero-attendance declaration.
- Substitute teacher token issuance and redemption.
- On-chain workload anchoring through the `WorkloadLedger` smart contract.
- Relationships between faculty profiles, scheduled classes, workload sessions, session logs, and blockchain records.

The system uses Flask REST endpoints under `/api/v1`, integrates with an existing attendance session engine for rotating QR codes, and anchors final workload outcomes on a local Hardhat blockchain using a trusted backend signer.

## Project Structure
The relevant implementation is split across API routes, services, models, and Solidity contracts:

```mermaid
graph TB
Client["Client App"] --> API["Flask API Server"]
API --> FacultyAPI["Faculty Endpoints<br/>/api/v1/faculty/*"]
API --> SessionsAPI["Attendance Session Endpoints<br/>/api/v1/session/*"]
FacultyAPI --> WorkloadService["Workload Service<br/>services/workload.py"]
FacultyAPI --> SubstituteService["Substitute Token Service<br/>services/substitute_token.py"]
FacultyAPI --> AttendanceCode["Attendance Code Service<br/>services/attendance_code.py"]
WorkloadService --> Blockchain["Web3 / WorkloadLedger Contract"]
SessionsAPI --> AttendanceCode
FacultyAPI --> DB["Relational Database<br/>ScheduledClass / WorkloadSession / SessionLog / SubstituteToken"]
Blockchain --> Contract["WorkloadLedger.sol"]
```

**Diagram sources**
- [faculty.py:138-672](file://backend/app/api/faculty.py#L138-L672)
- [sessions.py:60-235](file://backend/app/api/sessions.py#L60-L235)
- [workload.py:107-355](file://backend/app/services/workload.py#L107-L355)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [attendance_code.py:103-155](file://backend/app/services/attendance_code.py#L103-L155)
- [WorkloadLedger.sol:104-142](file://contracts/contracts/WorkloadLedger.sol#L104-L142)

**Section sources**
- [faculty.py:1-35](file://backend/app/api/faculty.py#L1-L35)
- [sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [workload.py:1-14](file://backend/app/services/workload.py#L1-L14)

## Core Components
This section summarizes the core components used by the faculty and workload APIs.

### Faculty Profile Model
The faculty profile extends the base user account with institutional identity fields.

| Field | Type | Description |
|---|---|---|
| `id` | integer | Primary key of the faculty profile row. |
| `userId` | integer | Foreign key to the `User` table. |
| `employeeId` | string | Unique institutional employee identifier. |
| `profileCid` | string or null | Optional IPFS CID of pinned non-sensitive profile metadata. |

The base `User` model includes role, email, full name, department, creation timestamp, active status, and optional profile CID for roles without a dedicated profile row.

**Section sources**
- [auth_models.py:71-157](file://backend/app/models/auth.py#L71-L157)

### Scheduled Class Model
A scheduled class represents one taught slot with professor ownership, room, course code, start/end time, and timetable references.

| Field | Type | Description |
|---|---|---|
| `id` | integer | Primary key. |
| `professorId` | integer | Professor who owns the scheduled class. |
| `room` | string | Classroom or location. |
| `courseCode` | string | Course identifier; also exposed as `courseId`. |
| `startTime` | datetime | Scheduled start time. |
| `endTime` | datetime or null | Scheduled end time. |
| `slotId` | integer or null | Timetable slot reference. |
| `termId` | integer or null | Term reference. |
| `dayOfWeek` | integer | 0–6 weekday index. |

**Section sources**
- [workload_models.py:40-92](file://backend/app/models/workload.py#L40-L92)

### Workload Session Model
A workload session tracks the live meeting of a scheduled class, including who is conducting it and which attendance session carries its rotating QR nonce.

| Field | Type | Description |
|---|---|---|
| `id` | integer | Primary key. |
| `classId` | integer | Reference to `ScheduledClass`. |
| `attendanceSessionId` | integer | Reference to the underlying `AttendanceSession`. |
| `conductorId` | integer | User currently conducting the class (professor or substitute). |
| `startedAt` | datetime | When the live session started. |
| `isActive` | boolean | Whether the session is still live. |

**Section sources**
- [workload_models.py:95-134](file://backend/app/models/workload.py#L95-L134)

### Session Log Model
A session log is the permanent, on-chain-anchored outcome of a scheduled class.

| Field | Type | Description |
|---|---|---|
| `id` | integer | Primary key. |
| `classId` | integer | Scheduled class being concluded. |
| `status` | string | One of `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, or `UNCONDUCTED`. |
| `professorId` | integer or null | Credited professor at anchor time. |
| `conductedBy` | integer | Actual conductor recorded separately from credit. |
| `timestamp` | datetime | Local anchor timestamp. |
| `onchainTxHash` | string | Hash of the `WorkloadLedger.logWorkload` transaction. |

**Section sources**
- [workload_models.py:137-183](file://backend/app/models/workload.py#L137-L183)

### Substitute Token Model
A substitute token is a short-lived signed authorization allowing a named substitute to cover one specific class.

| Field | Type | Description |
|---|---|---|
| `id` | integer | Primary key. |
| `issuedBy` | integer | Professor who issued the token. |
| `redeemedBy` | integer or null | Substitute who redeemed the token. |
| `classId` | integer | Class covered by the token. |
| `token` | string | HS256 JWT value. |
| `expiresAt` | datetime | Expiration time. |
| `redeemedAt` | datetime or null | Redemption timestamp. |

**Section sources**
- [workload_models.py:186-218](file://backend/app/models/workload.py#L186-L218)

## Architecture Overview
The faculty workload workflow connects classroom scheduling, live QR attendance, substitute authorization, and immutable blockchain anchoring.

```mermaid
sequenceDiagram
participant Professor as "Professor"
participant API as "Faculty API"
participant DB as "Database"
participant QR as "QR Poll Endpoint"
participant Student as "Student"
participant Workload as "Workload Service"
participant Chain as "WorkloadLedger Contract"
Professor->>API : POST /api/v1/faculty/session/start
API->>DB : Create AttendanceSession + WorkloadSession
API-->>Professor : {session, workload_session, qr_poll_url}
Professor->>QR : GET /api/v1/session/{id}/qr
QR-->>Professor : Current QR + numeric code
Student->>API : POST /api/v1/faculty/session/scan
API->>DB : Validate session + nonce + workload session
API->>Workload : Anchor CONDUCTED
Workload->>Chain : logWorkload(classId, professorId, CONDUCTED)
Chain-->>Workload : Transaction receipt
Workload-->>API : {transaction_hash, block_number, logged_at, signer}
API-->>Student : {status : conducted, session_log, chain info}
```

**Diagram sources**
- [faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)
- [WorkloadLedger.sol:104-113](file://contracts/contracts/WorkloadLedger.sol#L104-L113)

## Detailed Component Analysis

### Faculty Session Start
**Endpoint:** `POST /api/v1/faculty/session/start`  
**Role:** `FACULTY`  
**Purpose:** Start a live QR session for a scheduled class owned by the authenticated professor.

#### Request Schema
| Field | Type | Required | Description |
|---|---|---:|---|
| `class_id` | integer | Yes | Positive `ScheduledClass.id`. |

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `session` | object | Underlying `AttendanceSession` representation. |
| `workload_session` | object | Live `WorkloadSession` with conductor and activity state. |
| `scheduled_class` | object | Basic scheduled class view. |
| `qr_poll_url` | string | URL to poll for the rotating QR image. |
| `rotation_seconds` | integer | Rotation interval configured by the application. |

#### Validation Rules
- The caller must be authenticated as `FACULTY`.
- `class_id` must be a positive integer.
- The scheduled class must exist.
- The authenticated professor must own the class.
- The class must not already have a final workload entry.
- The schedule gate must allow starting the class.

#### Example Request
```json
{
  "class_id": 7
}
```

#### Example Success Response
```json
{
  "session": {
    "id": 12,
    "classId": "workload-7",
    "currentNonce": "a1b2c3...",
    "numericCode": "123456",
    "nonceExpiresAt": "2026-01-01T12:00:30Z",
    "serverTime": "2026-01-01T12:00:00Z",
    "rotationSeconds": 30,
    "qrImage": "data:image/png;base64,..."
  },
  "workload_session": {
    "id": 5,
    "classId": 7,
    "attendanceSessionId": 12,
    "conductorId": 3,
    "startedAt": "2026-01-01T12:00:00Z",
    "isActive": true
  },
  "scheduled_class": {
    "id": 7,
    "professorId": 3,
    "room": "B-101",
    "startTime": "2026-01-01T12:00:00Z",
    "courseId": "CS401",
    "courseCode": "CS401",
    "dayOfWeek": 1,
    "endTime": "2026-01-01T13:00:00Z",
    "slotId": 10,
    "termId": 1,
    "sessionGroupId": null
  },
  "qr_poll_url": "/api/v1/session/12/qr",
  "rotation_seconds": 30
}
```

#### Error Responses
| Check | Error Code | HTTP Status | Meaning |
|---|---|---:|---|
| `request` | `missing_fields` | 400 | Missing or invalid `class_id`. |
| `class` | `class_not_found` | 404 | Scheduled class does not exist. |
| `professor` | `not_class_professor` | 403 | Caller is not the scheduled professor. |
| `session_log` | `class_already_logged` | 409 | Final workload entry already exists. |
| `timetable` | Gate-specific | 4xx/5xx | Schedule gate denies starting the class. |

**Section sources**
- [faculty.py:138-198](file://backend/app/api/faculty.py#L138-L198)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)

### Student Scan Verification
**Endpoint:** `POST /api/v1/faculty/session/scan`  
**Role:** `STUDENT`  
**Purpose:** Verify that a student scanned the live QR and anchor the class as `CONDUCTED` on-chain.

#### Request Schema
| Field | Type | Required | Description |
|---|---|---:|---|
| `session_id` | integer | Yes | `AttendanceSession.id` from the QR payload. |
| `nonce` | string | Yes | Current nonce from the QR payload. |

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `status` | string | `"already_logged"` or `"conducted"`. |
| `student_id` | integer | Authenticated student ID. |
| `session_log` | object | Anchored session log record. |
| `transaction_hash` | string | On-chain transaction hash. |
| `block_number` | integer | Block number where the workload was anchored. |
| `logged_at` | integer | Unix block timestamp. |
| `signer` | string | Backend signer address. |

#### Validation Flow
```mermaid
flowchart TD
Start(["Scan Request"]) --> ValidateFields["Validate session_id and nonce"]
ValidateFields --> FindSession["Find AttendanceSession"]
FindSession --> SessionExists{"Session exists?"}
SessionExists --> |No| NotFound["Return session_not_found"]
SessionExists --> |Yes| CheckActive["Check session is active"]
CheckActive --> Active{"Is active?"}
Active --> |No| Inactive["Return session_inactive"]
Active --> |Yes| CompareNonce["Compare scanned nonce with current_nonce"]
CompareNonce --> Match{"Nonce matches?"}
Match --> |No| Mismatch["Return nonce_mismatch"]
Match --> |Yes| CheckExpiry["Check nonce expiry"]
CheckExpiry --> Expired{"Nonce expired?"}
Expired --> |Yes| ExpireErr["Return nonce_expired"]
Expired --> |Yes| CheckWorkload["Check workload session link"]
CheckWorkload --> IsWorkload{"Is workload session?"}
IsWorkload --> |No| NotWorkload["Return not_a_workload_session"]
IsWorkload --> |Yes| CheckLogged["Check if class already logged"]
CheckLogged --> Logged{"Already logged?"}
Logged --> |Yes| AlreadyLogged["Return already_logged"]
Logged --> |No| Anchor["Anchor CONDUCTED on-chain"]
Anchor --> Persist["Persist SessionLog"]
Persist --> Success["Return conducted response"]
```

**Diagram sources**
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

#### Example Request
```json
{
  "session_id": 12,
  "nonce": "a1b2c3..."
}
```

#### Example Success Response
```json
{
  "status": "conducted",
  "student_id": 42,
  "session_log": {
    "id": 101,
    "classId": 7,
    "status": "CONDUCTED",
    "professorId": 3,
    "conductedBy": 3,
    "substituted": false,
    "timestamp": "2026-01-01T12:05:00Z",
    "onchainTxHash": "0xabcdef..."
  },
  "transaction_hash": "0xabcdef...",
  "block_number": 12345,
  "logged_at": 1735735500,
  "signer": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
}
```

#### Error Responses
| Check | Error Code | HTTP Status | Meaning |
|---|---|---:|---|
| `student` | `student_not_found` | 404 | Authenticated student does not exist. |
| `request` | `missing_fields` | 400 | Missing `session_id` or `nonce`. |
| `session_nonce` | `session_not_found` | 404 | Attendance session does not exist. |
| `session_nonce` | `session_inactive` | 409 | Session is no longer active. |
| `session_nonce` | `nonce_mismatch` | 400 | Scanned nonce does not match. |
| `session_nonce` | `nonce_expired` | 400 | Nonce has expired due to rotation lag. |
| `workload_session` | `not_a_workload_session` | 409 | QR does not belong to a faculty workload session. |
| `class` | `class_not_found` | 404 | Scheduled class behind the workload session is missing. |
| `workload_ledger` | Various | 502 | Blockchain unavailable or configuration error. |

**Section sources**
- [faculty.py:201-314](file://backend/app/api/faculty.py#L201-L314)
- [workload.py:107-171](file://backend/app/services/workload.py#L107-L171)

### Zero-Attendance Declaration
**Endpoint:** `POST /api/v1/faculty/session/zero-attendance`  
**Role:** `FACULTY`  
**Purpose:** Declare that a started class had zero students present and anchor it as `CONDUCTED_ZERO_STUDENTS`.

#### Request Schema
| Field | Type | Required | Description |
|---|---|---:|---|
| `class_id` | integer | Yes | Positive `ScheduledClass.id`. |

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `status` | string | `"conducted_zero_students"`. |
| `session_log` | object | Anchored session log record. |
| `transaction_hash` | string | On-chain transaction hash. |
| `block_number` | integer | Block number where the workload was anchored. |
| `logged_at` | integer | Unix block timestamp. |
| `signer` | string | Backend signer address. |

#### Validation Rules
- The caller must be authenticated as `FACULTY`.
- `class_id` must be a positive integer.
- The scheduled class must exist.
- A live workload session must exist for the class.
- The caller must be the current conductor of the session.
- The underlying attendance session must still be active.
- No final workload entry may already exist.

#### Example Request
```json
{
  "class_id": 7
}
```

#### Example Success Response
```json
{
  "status": "conducted_zero_students",
  "session_log": {
    "id": 102,
    "classId": 7,
    "status": "CONDUCTED_ZERO_STUDENTS",
    "professorId": 3,
    "conductedBy": 3,
    "substituted": false,
    "timestamp": "2026-01-01T12:10:00Z",
    "onchainTxHash": "0xabcdef..."
  },
  "transaction_hash": "0xabcdef...",
  "block_number": 12346,
  "logged_at": 1735735800,
  "signer": "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
}
```

#### Error Responses
| Check | Error Code | HTTP Status | Meaning |
|---|---|---:|---|
| `request` | `missing_fields` | 400 | Missing or invalid `class_id`. |
| `class` | `class_not_found` | 404 | Scheduled class does not exist. |
| `session` | `session_not_started` | 409 | No live workload session for the class. |
| `professor` | `not_session_conductor` | 403 | Caller is not the session conductor. |
| `session` | `session_inactive` | 409 | Live session is no longer active. |
| `session_log` | `workload_already_logged` | 409 | Final workload entry already exists. |
| `workload_ledger` | Various | 502 | Blockchain write failed. |

**Section sources**
- [faculty.py:317-397](file://backend/app/api/faculty.py#L317-L397)
- [workload.py:199-222](file://backend/app/services/workload.py#L199-L222)

### Substitute Token Issuance
**Endpoint:** `POST /api/v1/faculty/substitute/issue`  
**Role:** `FACULTY`  
**Purpose:** Issue a short-lived HS256 JWT authorizing another faculty member to conduct one specific class.

#### Request Schema
| Field | Type | Required | Description |
|---|---|---:|---|
| `class_id` | integer | Yes | Positive `ScheduledClass.id`. |
| `substitute_id` | integer | Yes | Positive user ID of the substitute faculty member. |

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `substitute_token` | string | HS256 JWT. |
| `substitute_id` | integer | Authorized substitute user ID. |
| `class_id` | integer | Covered class ID. |
| `issued_by` | integer | Issuing professor ID. |
| `expires_at` | string | ISO UTC expiration time. |
| `expires_in_minutes` | integer | Token lifetime from configuration. |

#### Validation Rules
- The caller must be authenticated as `FACULTY`.
- Both `class_id` and `substitute_id` must be positive integers.
- The scheduled class must exist.
- The caller must own the class.
- The substitute cannot be the same person as the issuer.
- The substitute must exist and have role `FACULTY`.
- The token is stored in the database with its expiration time.

#### Example Request
```json
{
  "class_id": 7,
  "substitute_id": 8
}
```

#### Example Success Response
```json
{
  "substitute_token": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI4IiwicHVycG9zZSI6ImZhY3VsdHlfc3Vic3RpdHV0ZSIsImNsYXNzX2lkIjo3LCJpc3N1ZWRfYnkiOjMsImlhdCI6MTczNTczNTUwMCwiZXhwIjoxNzM1NzM3MzAwfQ.signature",
  "substitute_id": 8,
  "class_id": 7,
  "issued_by": 3,
  "expires_at": "2026-01-01T12:30:00Z",
  "expires_in_minutes": 30
}
```

#### Error Responses
| Check | Error Code | HTTP Status | Meaning |
|---|---|---:|---|
| `request` | `missing_fields` | 400 | Missing or invalid `class_id` or `substitute_id`. |
| `class` | `class_not_found` | 404 | Scheduled class does not exist. |
| `professor` | `not_class_professor` | 403 | Caller is not the scheduled professor. |
| `request` | `invalid_substitute` | 400 | Substitute is the same as the issuer. |
| `substitute` | `substitute_not_found` | 404 | Substitute user does not exist. |
| `substitute` | `substitute_not_faculty` | 403 | Substitute is not a `FACULTY` user. |

**Section sources**
- [faculty.py:400-476](file://backend/app/api/faculty.py#L400-L476)
- [substitute_token.py:38-59](file://backend/app/services/substitute_token.py#L38-L59)
- [workload_models.py:186-218](file://backend/app/models/workload.py#L186-L218)

### Substitute Token Redemption
**Endpoint:** `POST /api/v1/faculty/substitute/redeem`  
**Role:** `FACULTY`  
**Purpose:** Redeem a substitute token and start the class session with the substitute as conductor.

#### Request Schema
| Field | Type | Required | Description |
|---|---|---:|---|
| `token` | string | Yes | HS256 JWT issued by `/faculty/substitute/issue`. |

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `status` | string | `"redeemed"`. |
| `substitute_id` | integer | Redeeming substitute user ID. |
| `class_id` | integer | Covered class ID. |
| `courseCode` | string | Course code. |
| `room` | string | Room. |
| `primaryProfessorName` | string or null | Name of the primary professor. |
| `session` | object | Underlying `AttendanceSession`. |
| `workload_session` | object | Live `WorkloadSession` with substitute as conductor. |
| `qr_poll_url` | string | URL to poll for the rotating QR image. |
| `rotation_seconds` | integer | Rotation interval. |

#### Validation Rules
- The caller must be authenticated as `FACULTY`.
- The token must be a non-empty string.
- The token must be valid, unexpired, and issued for the substitute purpose.
- The token subject must match the authenticated substitute.
- The token must exist in the database and be unredeemed.
- The covered class must exist.
- The class must not already have a final workload entry.
- The schedule gate must allow starting the class.
- Redemption marks the token as redeemed and starts a live session with the substitute as conductor.

#### Example Request
```json
{
  "token": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI4IiwicHVycG9zZSI6ImZhY3VsdHlfc3Vic3RpdHV0ZSIsImNsYXNzX2lkIjo3LCJpc3N1ZWRfYnkiOjMsImlhdCI6MTczNTczNTUwMCwiZXhwIjoxNzM1NzM3MzAwfQ.signature"
}
```

#### Example Success Response
```json
{
  "status": "redeemed",
  "substitute_id": 8,
  "class_id": 7,
  "courseCode": "CS401",
  "room": "B-101",
  "primaryProfessorName": "Dr. Ahmed Khan",
  "session": {
    "id": 13,
    "classId": "workload-7",
    "currentNonce": "x9y8z7...",
    "numericCode": "654321",
    "nonceExpiresAt": "2026-01-01T12:35:30Z",
    "serverTime": "2026-01-01T12:35:00Z",
    "rotationSeconds": 30,
    "qrImage": "data:image/png;base64,..."
  },
  "workload_session": {
    "id": 6,
    "classId": 7,
    "attendanceSessionId": 13,
    "conductorId": 8,
    "startedAt": "2026-01-01T12:35:00Z",
    "isActive": true
  },
  "qr_poll_url": "/api/v1/session/13/qr",
  "rotation_seconds": 30
}
```

#### Error Responses
| Check | Error Code | HTTP Status | Meaning |
|---|---|---:|---|
| `request` | `missing_fields` | 400 | Missing or empty `token`. |
| `substitute_token` | `substitute_token_invalid` | 401 | Token is malformed or invalid. |
| `substitute_token` | `substitute_token_expired` | 401 | Token expired. |
| `substitute_token` | `substitute_token_wrong_purpose` | 401 | Token not issued for substitute authorization. |
| `substitute` | `substitute_mismatch` | 403 | Token subject does not match caller. |
| `substitute_token` | `token_not_found` | 404 | Token was not issued by this API. |
| `substitute_token` | `token_already_redeemed` | 409 | Token already redeemed. |
| `class` | `class_not_found` | 404 | Covered class does not exist. |
| `session_log` | `class_already_logged` | 409 | Final workload entry already exists. |
| `timetable` | Gate-specific | 4xx/5xx | Schedule gate denies starting the class. |

**Section sources**
- [faculty.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [substitute_token.py:62-82](file://backend/app/services/substitute_token.py#L62-L82)

### Faculty Colleagues List
**Endpoint:** `GET /api/v1/faculty/colleagues`  
**Role:** `FACULTY`  
**Purpose:** Return other faculty users in the same department as the authenticated caller.

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `colleagues` | array | Faculty entries excluding the caller. |
| `count` | integer | Number of colleagues returned. |

Each colleague entry contains:
| Field | Type | Description |
|---|---|---|
| `id` | integer | User ID. |
| `full_name` | string | Full name. |
| `employee_id` | string or null | Faculty profile employee ID if available. |

#### Behavior
- If the caller has no department, returns an empty list.
- Only users with role `FACULTY` are included.
- Results are ordered by full name and user ID.

#### Example Response
```json
{
  "colleagues": [
    {
      "id": 8,
      "full_name": "Dr. Sara Ali",
      "employee_id": "EMP-008"
    }
  ],
  "count": 1
}
```

**Section sources**
- [faculty.py:574-601](file://backend/app/api/faculty.py#L574-L601)

### Faculty Classes List
**Endpoint:** `GET /api/v1/faculty/classes`  
**Role:** `FACULTY`  
**Purpose:** Return the authenticated faculty's scheduled occurrences and mirrored final outcomes.

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `classes` | array | Scheduled classes with minimal fields and outcome. |
| `count` | integer | Number of classes returned. |

Each class entry contains:
| Field | Type | Description |
|---|---|---|
| `id` | integer | Scheduled class ID. |
| `courseCode` | string | Course code. |
| `room` | string | Room. |
| `dayOfWeek` | integer | Weekday index. |
| `startTime` | string | ISO UTC start time. |
| `endTime` | string or null | ISO UTC end time. |
| `outcome` | string or null | Final status: `CONDUCTED`, `CONDUCTED_ZERO_STUDENTS`, or `UNCONDUCTED`. |

#### Behavior
- Ownership is derived from the authenticated user ID.
- Outcomes are taken from `SessionLog` rows mirroring on-chain results.

#### Example Response
```json
{
  "classes": [
    {
      "id": 7,
      "courseCode": "CS401",
      "room": "B-101",
      "dayOfWeek": 1,
      "startTime": "2026-01-01T12:00:00Z",
      "endTime": "2026-01-01T13:00:00Z",
      "outcome": "CONDUCTED"
    }
  ],
  "count": 1
}
```

**Section sources**
- [faculty.py:604-632](file://backend/app/api/faculty.py#L604-L632)

### Faculty Logs List
**Endpoint:** `GET /api/v1/faculty/logs`  
**Role:** `HOD` or `ADMIN`  
**Purpose:** Return every `SessionLog` entry for audit and history views.

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `logs` | array | Session log entries with conductor names and class details. |
| `count` | integer | Number of logs returned. |

Each log entry contains:
| Field | Type | Description |
|---|---|---|
| `id` | integer | Log ID. |
| `classId` | integer | Scheduled class ID. |
| `status` | string | Final workload status. |
| `professorId` | integer | Credited professor. |
| `conductedBy` | integer | Conductor user ID. |
| `conductedByName` | string or null | Conductor full name. |
| `substituted` | boolean | Whether someone other than the primary professor conducted. |
| `timestamp` | string | ISO UTC anchor timestamp. |
| `onchainTxHash` | string | On-chain transaction hash. |
| `class` | object or null | Mirrored scheduled class. |
| `late` | boolean or null | Late flag for conducted classes when applicable. |
| `lateMinutes` | integer or null | Minutes late for conducted classes when applicable. |

#### Behavior
- Results are ordered newest first.
- Conducted statuses include late calculation based on actual session start versus scheduled start.
- Legacy rows preserve original on-chain credit behavior.

#### Example Response
```json
{
  "logs": [
    {
      "id": 101,
      "classId": 7,
      "status": "CONDUCTED",
      "professorId": 3,
      "conductedBy": 3,
      "conductedByName": "Dr. Ahmed Khan",
      "substituted": false,
      "timestamp": "2026-01-01T12:05:00Z",
      "onchainTxHash": "0xabcdef...",
      "class": {
        "id": 7,
        "professorId": 3,
        "room": "B-101",
        "startTime": "2026-01-01T12:00:00Z",
        "courseId": "CS401",
        "courseCode": "CS401",
        "dayOfWeek": 1,
        "endTime": "2026-01-01T13:00:00Z",
        "slotId": 10,
        "termId": 1,
        "sessionGroupId": null
      },
      "late": false,
      "lateMinutes": null
    }
  ],
  "count": 1
}
```

**Section sources**
- [faculty.py:635-672](file://backend/app/api/faculty.py#L635-L672)

### Attendance Session QR Polling
Although this endpoint belongs to the attendance module, it is essential for faculty workload sessions because faculty sessions reuse the attendance session machinery.

**Endpoint:** `GET /api/v1/session/{session_id}/qr`  
**Role:** `FACULTY`  
**Purpose:** Return the current rotating QR image and supporting nonce data for a live session.

#### Response Schema
| Field | Type | Description |
|---|---|---|
| `session_id` | integer | Attendance session ID. |
| `class_id` | string | Namespaced class ID (`workload-<id>` for faculty sessions). |
| `current_nonce` | string | Current rotating nonce. |
| `numeric_code` | string | Six-digit code derived from the nonce. |
| `nonce_expires_at` | string | Expiration time of the current nonce. |
| `server_time` | string | Server time. |
| `rotation_seconds` | integer | Rotation interval. |
| `qr_image` | string | Base64 PNG data URI. |

#### Behavior
- Unknown sessions return 404.
- Inactive sessions return 409.
- The endpoint refreshes the nonce lazily if expired.
- Cache control prevents caching of QR images.

**Section sources**
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance_code.py:103-112](file://backend/app/services/attendance_code.py#L103-L112)

## Dependency Analysis
The faculty workload system depends on several layers:

```mermaid
graph LR
FacultyAPI["faculty.py"] --> Models["workload_models.py"]
FacultyAPI --> Services["workload.py"]
FacultyAPI --> SubService["substitute_token.py"]
FacultyAPI --> AttendanceCode["attendance_code.py"]
FacultyAPI --> SessionsAPI["sessions.py"]
Services --> Web3["web3.py"]
Services --> ContractABI["WorkloadLedger.json"]
Services --> ContractSol["WorkloadLedger.sol"]
Models --> AuthModels["auth_models.py"]
```

**Diagram sources**
- [faculty.py:41-64](file://backend/app/api/faculty.py#L41-L64)
- [workload.py:23-36](file://backend/app/services/workload.py#L23-L36)
- [substitute_token.py:12-15](file://backend/app/services/substitute_token.py#L12-L15)
- [attendance_code.py:20-30](file://backend/app/services/attendance_code.py#L20-L30)
- [sessions.py:25-34](file://backend/app/api/sessions.py#L25-L34)
- [WorkloadLedger.json:14-363](file://contracts/deployed/WorkloadLedger.json#L14-L363)
- [WorkloadLedger.sol:1-144](file://contracts/contracts/WorkloadLedger.sol#L1-L144)

### Component Coupling
- **Faculty API** is the main integration point for faculty operations.
- **Workload service** centralizes blockchain interaction and outcome derivation.
- **Substitute token service** isolates JWT minting and verification.
- **Attendance code service** provides deterministic six-digit code logic reused by QR flows.
- **Sessions API** provides QR polling and session lifecycle used by faculty workload sessions.
- **Models** define persistent entities and serialization helpers.

### External Dependencies
- **Web3**: Connects to the Hardhat node and signs transactions.
- **Solidity contract**: Enforces one immutable workload entry per class.
- **Database**: Stores scheduled classes, workload sessions, session logs, and substitute tokens.
- **JWT library**: Signs and verifies substitute tokens.

**Section sources**
- [workload.py:68-104](file://backend/app/services/workload.py#L68-L104)
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [WorkloadLedger.sol:26-25](file://contracts/contracts/WorkloadLedger.sol#L26-L25)

## Performance Considerations
- **QR polling frequency**: Clients should poll the QR endpoint every 1–2 seconds as documented.
- **Nonce rotation**: The background scheduler rotates nonces; the QR endpoint includes lazy refresh as a fallback.
- **Blockchain latency**: On-chain anchoring waits for transaction receipts with a timeout; clients should handle temporary blockchain unavailability.
- **Idempotency**: Multiple scans for the same class are idempotent; only the first successful scan anchors `CONDUCTED`.
- **One entry per class**: The contract enforces immutability; duplicate writes revert with `WorkloadAlreadyLogged`.
- **Redis fallback**: Wrong attendance code attempts use Redis when available and fall back to process memory otherwise.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Faculty Session Errors
| Symptom | Likely Cause | Resolution |
|---|---|---|
| `class_not_found` | Invalid or unknown `class_id`. | Verify the scheduled class exists and belongs to the authenticated professor. |
| `not_class_professor` | Wrong professor attempting to start a class. | Use the authenticated professor account assigned to the class. |
| `class_already_logged` | Final workload entry already exists. | Do not restart a concluded class; check `faculty/classes` outcome. |
| `session_not_started` | Zero-attendance called before starting a session. | Call `/faculty/session/start` first. |
| `not_session_conductor` | Wrong professor declaring zero attendance. | Only the current conductor can declare zero attendance. |
| `session_inactive` | Live session ended or replaced. | Start a new live session. |

### Common Scan Errors
| Symptom | Likely Cause | Resolution |
|---|---|---|
| `session_not_found` | Invalid `session_id`. | Use the `session_id` from the QR payload. |
| `session_inactive` | Session closed or replaced. | Start a new session and rescan. |
| `nonce_mismatch` | QR rotated after scanning. | Rescan the latest QR. |
| `nonce_expired` | Rotation lagged too long. | Refresh the QR and rescan quickly. |
| `not_a_workload_session` | QR belongs to a regular attendance session. | Use the QR generated by `/faculty/session/start`. |

### Common Substitute Token Errors
| Symptom | Likely Cause | Resolution |
|---|---|---|
| `substitute_token_invalid` | Malformed or tampered JWT. | Reissue the token. |
| `substitute_token_expired` | Token older than configured lifetime. | Ask the professor to issue a fresh token. |
| `substitute_token_wrong_purpose` | Token not issued for substitute authorization. | Use a token from `/faculty/substitute/issue`. |
| `substitute_mismatch` | Token issued for another substitute. | Use the correct substitute account. |
| `token_not_found` | Token not issued by this API. | Only redeem tokens from the API. |
| `token_already_redeemed` | Token already used. | Obtain a new token. |

### Blockchain Anchoring Errors
| Symptom | Likely Cause | Resolution |
|---|---|---|
| `blockchain_unavailable` | Hardhat node unreachable. | Ensure `npm run node` is running and `HARDHAT_RPC_URL` is correct. |
| `workload_ledger_not_configured` | Missing contract address or ABI. | Run deployment and ensure `WORKLOAD_LEDGER_CONTRACT_ADDRESS` or artifact is available. |
| `workload_already_logged` | Duplicate on-chain write. | Idempotent retry is safe; the class already has an immutable entry. |
| `blockchain_error` | Transaction reverted or network failure. | Check backend signer role, gas settings, and chain configuration. |

**Section sources**
- [faculty.py:66-77](file://backend/app/api/faculty.py#L66-L77)
- [workload.py:54-60](file://backend/app/services/workload.py#L54-L60)
- [workload.py:144-171](file://backend/app/services/workload.py#L144-L171)
- [substitute_token.py:20-35](file://backend/app/services/substitute_token.py#L20-L35)

## Conclusion
The Faculty & Workload Management API provides a complete workflow for managing faculty profiles, scheduling classes, conducting live QR sessions, verifying student attendance, issuing substitute tokens, and anchoring immutable workload records on-chain.

Key design principles include:
- Clear separation between live session conduct and workload credit.
- Reuse of the existing attendance session infrastructure for QR generation.
- Strict validation and consistent error shapes across all endpoints.
- Immutable on-chain workload records enforced by the `WorkloadLedger` contract.
- Support for substitute coverage while preserving primary professor credit.

For reliable operation, clients should:
- Poll the QR endpoint frequently during live sessions.
- Handle idempotent scan responses.
- Treat blockchain errors as transient unless they indicate misconfiguration.
- Respect role boundaries for faculty, HOD, and admin endpoints.

[No sources needed since this section summarizes without analyzing specific files]