# Substitute Credit Management

<cite>
**Referenced Files in This Document**
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [workload.py](file://backend/app/models/workload.py)
- [workload_service.py](file://backend/app/services/workload.py)
- [faculty_api.py](file://backend/app/api/faculty.py)
- [RedeemSubstituteCard.jsx](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx)
- [test_workload.py](file://backend/test_workload.py)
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
This document explains the Substitute Credit Management interface used by instructors to manage substitute teacher credits, redeem substitute tokens for absences, and track credit outcomes. The system does not use a traditional “credit balance” ledger; instead, it uses a token-based authorization model where:

- A scheduled professor issues a short-lived substitute token for one specific class.
- A named substitute redeems that token to start the live session as conductor.
- Workload credit is always credited to the primary (scheduled) professor, while the substitute is recorded as the conductor.
- The final workload outcome is anchored on-chain, with local records mirroring the blockchain state.

The design separates **authorization** (the substitute token), **session execution** (live QR attendance), and **credit anchoring** (on-chain workload outcome).

## Project Structure
The substitute credit feature spans backend services, models, API endpoints, frontend UI components, and tests:

```mermaid
graph TB
subgraph "Frontend"
RedeemUI["RedeemSubstituteCard.jsx"]
end
subgraph "Backend API"
FacultyAPI["faculty.py<br/>Issue & Redeem Endpoints"]
end
subgraph "Backend Services"
TokenService["substitute_token.py<br/>JWT Mint & Verify"]
WorkloadService["workload.py<br/>On-chain Anchoring"]
end
subgraph "Database Models"
ScheduledClass["ScheduledClass"]
WorkloadSession["WorkloadSession"]
SessionLog["SessionLog"]
SubstituteToken["SubstituteToken"]
end
RedeemUI --> FacultyAPI
FacultyAPI --> TokenService
FacultyAPI --> WorkloadService
FacultyAPI --> SubstituteToken
FacultyAPI --> WorkloadSession
FacultyAPI --> SessionLog
FacultyAPI --> ScheduledClass
```

**Diagram sources**
- [RedeemSubstituteCard.jsx:1-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L1-L284)
- [faculty_api.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [workload_service.py:107-222](file://backend/app/services/workload.py#L107-L222)
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)

**Section sources**
- [RedeemSubstituteCard.jsx:1-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L1-L284)
- [faculty_api.py:1-35](file://backend/app/api/faculty.py#L1-L35)

## Core Components
The substitute credit system is built around four core concepts:

| Concept | Responsibility | Key Data |
|---|---|---|
| Substitute Token | Short-lived JWT authorizing a named substitute for one class | `issued_by`, `sub`, `class_id`, `iat`, `exp` |
| SubstituteToken Record | Database tracking of issued and redeemed tokens | `token`, `expires_at`, `redeemed_by`, `redeemed_at` |
| WorkloadSession | Live session conductor identity | `conductor_id`, `attendance_session_id`, `is_active` |
| SessionLog | Final workload outcome anchored on-chain | `status`, `professor_id`, `conducted_by`, `onchain_tx_hash` |

Important behavior:
- Tokens are one-shot: once redeemed, they cannot be reused.
- Tokens expire after a configured TTL (default 30 minutes).
- Only the named substitute can redeem the token.
- The primary professor receives workload credit; the substitute is recorded as conductor.

**Section sources**
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [workload.py:95-219](file://backend/app/models/workload.py#L95-L219)
- [faculty_api.py:400-571](file://backend/app/api/faculty.py#L400-L571)

## Architecture Overview
The substitute credit workflow connects frontend UI, backend API, JWT service, database models, and on-chain workload anchoring.

```mermaid
sequenceDiagram
participant Professor as "Primary Professor"
participant Frontend as "RedeemSubstituteCard.jsx"
participant API as "Faculty API"
participant TokenSvc as "SubstituteToken Service"
participant DB as "SubstituteToken / WorkloadSession / SessionLog"
participant Chain as "WorkloadLedger Contract"
Professor->>Frontend : Select class and colleague
Frontend->>API : POST /faculty/substitute/issue
API->>TokenSvc : mint(issued_by, substitute_id, class_id)
TokenSvc-->>API : JWT + expires_at
API->>DB : Create SubstituteToken record
API-->>Frontend : Return token, expiry, class info
Note over Professor : Share token with substitute
Substitute->>Frontend : Paste substitute key
Frontend->>API : POST /faculty/substitute/redeem
API->>TokenSvc : verify(token)
TokenSvc-->>API : claims
API->>DB : Validate token, class, session gates
API->>DB : Mark token redeemed
API->>DB : Start WorkloadSession (conductor = substitute)
API->>Chain : logWorkload(class_id, professor_id, status)
Chain-->>API : transaction hash
API-->>Frontend : Session started, QR available
```

**Diagram sources**
- [RedeemSubstituteCard.jsx:150-177](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L150-L177)
- [faculty_api.py:400-476](file://backend/app/api/faculty.py#L400-L476)
- [faculty_api.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)
- [workload_service.py:107-222](file://backend/app/services/workload.py#L107-L222)

## Detailed Component Analysis

### Substitute Token System
The substitute token is an HS256 JWT with a fixed purpose claim to prevent replay across other token types. It binds three identities together:

- `issued_by`: the scheduled professor who authorized coverage.
- `sub`: the only user allowed to redeem the token.
- `class_id`: the single class covered by this token.

The token also carries issuance and expiration timestamps. Verification enforces:
- Signature validity.
- Expiration.
- Purpose match.

```mermaid
flowchart TD
Start(["Mint Request"]) --> CheckTTL["Resolve TTL from config or parameter"]
CheckTTL --> BuildPayload["Build JWT payload:<br/>purpose, sub, class_id,<br/>issued_by, iat, exp"]
BuildPayload --> SignJWT["Sign with HS256 and JWT_SECRET"]
SignJWT --> ReturnToken["Return token + expires_at"]
Redeem(["Redeem Request"]) --> DecodeJWT["Decode and verify signature"]
DecodeJWT --> Expired{"Expired?"}
Expired --> |Yes| RejectExpired["Reject: substitute_token_expired"]
Expired --> |No| Invalid{"Invalid?"}
Invalid --> |Yes| RejectInvalid["Reject: substitute_token_invalid"]
Invalid --> |No| PurposeCheck{"Purpose == faculty_substitute?"}
PurposeCheck --> |No| RejectWrongPurpose["Reject: wrong purpose"]
PurposeCheck --> |Yes| AcceptClaims["Return verified claims"]
```

**Diagram sources**
- [substitute_token.py:38-82](file://backend/app/services/substitute_token.py#L38-L82)

**Section sources**
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)

### Issue Endpoint
The issue endpoint allows a scheduled professor to authorize another faculty member to cover one class. Validation includes:

- Positive integer inputs.
- Class existence.
- Caller owns the class.
- Substitute is a different faculty user.
- Token generation and persistence.

```mermaid
flowchart TD
Start(["POST /faculty/substitute/issue"]) --> ValidateInput["Validate class_id and substitute_id"]
ValidateInput --> LoadClass["Load ScheduledClass"]
LoadClass --> ClassExists{"Class exists?"}
ClassExists --> |No| ErrorClass["404 class_not_found"]
ClassExists --> |Yes| OwnershipCheck{"Caller is professor?"}
OwnershipCheck --> |No| ErrorOwner["403 not_class_professor"]
OwnershipCheck --> |Yes| SelfCheck{"substitute != issuer?"}
SelfCheck --> |No| ErrorSelf["400 invalid_substitute"]
SelfCheck --> |Yes| LoadSubstitute["Load User"]
LoadSubstitute --> SubExists{"User exists and is FACULTY?"}
SubExists --> |No| ErrorSub["404/403 substitute error"]
SubExists --> |Yes| MintToken["mint_substitute_token()"]
MintToken --> SaveRecord["Create SubstituteToken row"]
SaveRecord --> Response["Return token + expiry"]
```

**Diagram sources**
- [faculty_api.py:400-476](file://backend/app/api/faculty.py#L400-L476)

**Section sources**
- [faculty_api.py:400-476](file://backend/app/api/faculty.py#L400-L476)

### Redeem Endpoint
The redeem endpoint is the core of substitute credit redemption. It validates the token, ensures the caller matches the authorized substitute, checks that the token has not been redeemed, verifies the class exists, prevents redemption after a final workload outcome, applies timetable start gates, marks the token redeemed, starts the live session with the substitute as conductor, and returns session details.

```mermaid
sequenceDiagram
participant Client as "Substitute Frontend"
participant API as "redeem_substitute()"
participant TokenSvc as "verify_substitute_token()"
participant DB as "SubstituteToken / ScheduledClass / WorkloadSession"
participant Timetable as "start_gate()"
Client->>API : POST /faculty/substitute/redeem {token}
API->>TokenSvc : verify(token)
TokenSvc-->>API : claims or error
API->>API : check claims.sub == g.user_id
API->>DB : lookup token by JWT string
API->>DB : check redeemed_at is null
API->>DB : load ScheduledClass
API->>DB : check no SessionLog exists
API->>Timetable : start_gate(scheduled_class)
Timetable-->>API : allow or deny
API->>DB : mark token redeemed_by + redeemed_at
API->>DB : _start_live_session(conductor = substitute)
API-->>Client : 201 redeemed + session data
```

**Diagram sources**
- [faculty_api.py:479-571](file://backend/app/api/faculty.py#L479-L571)
- [substitute_token.py:62-82](file://backend/app/services/substitute_token.py#L62-L82)

**Section sources**
- [faculty_api.py:479-571](file://backend/app/api/faculty.py#L479-L571)

### Frontend Redeem Interface
The frontend component provides two related flows:

1. **Issue flow**: The primary professor selects a class and a colleague, calls `/faculty/substitute/issue`, and displays the generated token with expiry information.
2. **Redeem flow**: The substitute logs into their own account, pastes the full token, and calls `/faculty/substitute/redeem`. On success, the UI shows that the session started and indicates that workload credit stays with the primary professor.

Key UX behaviors:
- Token input validation.
- Copy-to-clipboard support for issued tokens.
- Human-readable error messages using shared workload error descriptions.
- Success banner showing course code, room, primary professor name, and QR availability.

**Section sources**
- [RedeemSubstituteCard.jsx:1-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L1-L284)

### Workload Integration and Credit Rules
The substitute system integrates with the broader workload tracking system through these rules:

- Live sessions reuse Module 1 attendance session machinery.
- The `WorkloadSession.conductor_id` tracks who is actually teaching.
- `SessionLog.professor_id` stores the credited professor (primary scheduled professor).
- `SessionLog.conducted_by` stores who conducted the class (substitute when applicable).
- Final outcomes are anchored on-chain via `logWorkload`.

```mermaid
classDiagram
class ScheduledClass {
+id
+professor_id
+course_code
+room
+start_time
+to_dict()
}
class WorkloadSession {
+id
+class_id
+attendance_session_id
+conductor_id
+started_at
+is_active
+to_dict()
}
class SessionLog {
+id
+class_id
+status
+professor_id
+conducted_by
+timestamp
+onchain_tx_hash
+to_dict()
}
class SubstituteToken {
+id
+issued_by
+redeemed_by
+class_id
+token
+expires_at
+redeemed_at
+to_dict()
}
ScheduledClass "1" --> "0..*" WorkloadSession : "has live sessions"
ScheduledClass "1" --> "0..*" SessionLog : "final outcomes"
ScheduledClass "1" --> "0..*" SubstituteToken : "tokens issued for"
WorkloadSession --> SessionLog : "conductor recorded in"
```

**Diagram sources**
- [workload.py:40-219](file://backend/app/models/workload.py#L40-L219)

**Section sources**
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [workload_service.py:199-222](file://backend/app/services/workload.py#L199-L222)

### Historical Credit Usage Tracking
Historical tracking is provided through:

- `GET /api/v1/faculty/classes`: Returns scheduled classes with mirrored outcomes.
- `GET /api/v1/faculty/logs`: Admin/HOD view of all `SessionLog` entries, including conductor names, class details, substitution flags, and late-start metrics.

The `SessionLog.to_dict()` method exposes:
- Whether the class was substituted.
- Who was credited (`professorId`).
- Who conducted (`conductedBy`).
- On-chain transaction hash.
- Timestamp.

**Section sources**
- [faculty_api.py:604-672](file://backend/app/api/faculty.py#L604-L672)
- [workload.py:137-183](file://backend/app/models/workload.py#L137-L183)

## Dependency Analysis
The substitute credit system has clear layering:

- Frontend depends on backend API endpoints.
- Backend API depends on:
  - JWT mint/verify service.
  - Database models.
  - Timetable gating logic.
  - On-chain workload anchoring service.
- Models are independent but referenced by API and services.
- Tests validate both happy paths and failure cases.

```mermaid
graph LR
RedeemUI["RedeemSubstituteCard.jsx"] --> FacultyAPI["faculty.py"]
FacultyAPI --> TokenSvc["substitute_token.py"]
FacultyAPI --> WorkloadModel["models/workload.py"]
FacultyAPI --> WorkloadSvc["services/workload.py"]
FacultyAPI --> TestSuite["test_workload.py"]
```

**Diagram sources**
- [RedeemSubstituteCard.jsx:1-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L1-L284)
- [faculty_api.py:400-571](file://backend/app/api/faculty.py#L400-L571)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [workload.py:1-219](file://backend/app/models/workload.py#L1-L219)
- [workload_service.py:1-356](file://backend/app/services/workload.py#L1-L356)
- [test_workload.py:518-612](file://backend/test_workload.py#L518-L612)

**Section sources**
- [faculty_api.py:1-35](file://backend/app/api/faculty.py#L1-L35)
- [test_workload.py:518-612](file://backend/test_workload.py#L518-L612)

## Performance Considerations
- Token verification is lightweight JWT decode and signature check.
- Redemption performs database lookups and writes within a single commit.
- On-chain anchoring introduces latency due to blockchain RPC calls and transaction confirmation.
- QR rotation and attendance scanning reuse existing attendance session machinery rather than duplicating logic.
- Historical queries join multiple tables but are scoped to authenticated users or admin roles.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Common Redeem Errors
| Error Condition | Meaning | Typical Resolution |
|---|---|---|
| `substitute_mismatch` | Token authorizes a different substitute than the logged-in user | Ensure the token was issued for the correct faculty member |
| `token_already_redeemed` | Token was already used | Generate a new token; tokens are one-shot |
| `substitute_token_expired` | Token exceeded its TTL | Ask the primary professor to issue a fresh token |
| `substitute_token_invalid` | Malformed or tampered token | Use the exact token returned by `/faculty/substitute/issue` |
| `class_already_logged` | Final workload outcome already exists | No further redemption is possible for that class |
| `not_a_workload_session` | Student scan targeted a non-faculty session | Ensure the QR belongs to a faculty workload session |

### Debugging Steps
1. Confirm the token format is a complete JWT string.
2. Verify the logged-in substitute matches the token’s `sub` claim.
3. Check whether the token has expired.
4. Confirm the class has not already reached a final workload outcome.
5. Review the frontend error banner and backend `check`/`code` fields.

**Section sources**
- [faculty_api.py:498-549](file://backend/app/api/faculty.py#L498-L549)
- [test_workload.py:518-612](file://backend/test_workload.py#L518-L612)
- [RedeemSubstituteCard.jsx:93-119](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L93-L119)

## Conclusion
The Substitute Credit Management interface implements a secure, auditable substitute coverage workflow:

- Professors issue time-limited, single-use tokens for specific classes.
- Named substitutes redeem tokens to start live sessions as conductors.
- Workload credit remains with the primary professor, while conductor identity is tracked separately.
- Final outcomes are anchored on-chain and mirrored locally for history and reporting.
- The frontend provides clear issuance and redemption flows with human-readable errors and success feedback.

This design avoids a mutable credit balance ledger and instead relies on immutable on-chain workload outcomes, making historical tracking reliable and tamper-resistant.

[No sources needed since this section summarizes without analyzing specific files]