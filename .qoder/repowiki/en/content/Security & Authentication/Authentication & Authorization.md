# Authentication & Authorization

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [config.py](file://backend/app/config.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [students.py](file://backend/app/api/students.py)
- [verification_token.py](file://backend/app/services/verification_token.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
- [frontend_auth.js](file://frontend/src/lib/auth.js)
- [frontend_api.js](file://frontend/src/lib/api.js)
- [mobile_auth.js](file://mobile/lib/auth.js)
- [mobile_api.js](file://mobile/lib/api.js)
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
This document explains the authentication and authorization system used by the application. It covers:
- JWT token lifecycle management for login sessions and short-lived verification tokens.
- User registration flows for HOD, faculty, and students, including directory-gated student onboarding.
- Role-based access control using ADMIN, HOD, FACULTY, and STUDENT roles.
- Session management on web and mobile clients.
- Multi-factor authentication support through password-based login and device-bound biometric verification.
- Token refresh behavior, security posture, and practical examples for middleware, role checks, and protected routes.

The backend uses Flask with SQLAlchemy models, Argon2id password hashing, HS256-signed JWTs, and optional Redis-backed services for challenges and counters. The frontend stores a Bearer token in local storage; the mobile app stores it in secure storage and validates identity against the server.

## Project Structure
Authentication-related code is split across API endpoints, shared auth services, data models, configuration, and client libraries:
- Backend API endpoints define registration, login, profile retrieval, and device-biometric flows.
- Shared auth service provides password hashing and a reusable `require_auth` decorator.
- Models define users, role profiles, and whitelist entries.
- Configuration centralizes JWT secrets, expiration, email domain policy, and feature flags.
- Frontend and mobile libraries implement session persistence, logout, and unauthorized handling.

```mermaid
graph TB
subgraph "Backend"
A["API: /auth/register/*<br/>/auth/login<br/>/auth/me"]
B["Service: require_auth<br/>hash_password<br/>verify_password"]
C["Models: User<br/>FacultyProfile<br/>StudentProfile<br/>InstitutionWhitelist"]
D["Config: JWT_SECRET<br/>JWT_EXPIRES<br/>INSTITUTION_EMAIL_DOMAIN"]
E["Service: verification_token<br/>substitute_token"]
end
subgraph "Frontend"
F["lib/auth.js<br/>login/logout/storeToken"]
G["lib/api.js<br/>Bearer header<br/>401 logout"]
end
subgraph "Mobile"
H["lib/auth.js<br/>SecureStore session"]
I["lib/api.js<br/>onUnauthorized handler"]
end
A --> B
A --> C
A --> D
A --> E
F --> A
G --> A
H --> A
I --> A
```

**Diagram sources**
- [auth.py:78-433](file://backend/app/api/auth.py#L78-L433)
- [auth_service.py:19-125](file://backend/app/services/auth.py#L19-L125)
- [auth_models.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [config.py:23-164](file://backend/app/config.py#L23-L164)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [substitute_token.py:38-42](file://backend/app/services/substitute_token.py#L38-L42)
- [frontend_auth.js:16-62](file://frontend/src/lib/auth.js#L16-L62)
- [frontend_api.js:53-63](file://frontend/src/lib/api.js#L53-L63)
- [mobile_auth.js:53-114](file://mobile/lib/auth.js#L53-L114)
- [mobile_api.js:73-86](file://mobile/lib/api.js#L73-L86)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [auth_models.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [config.py:1-16](file://backend/app/config.py#L1-L16)

## Core Components
- Password hashing and verification use Argon2id to securely store and compare passwords.
- JWT-based route protection is implemented via a reusable decorator that validates Bearer tokens, enforces roles, and attaches user context.
- Registration endpoints enforce institutional policies (whitelist for HODs, email domain validation, uniqueness constraints).
- Login issues an 8-hour HS256 JWT containing user identity and role.
- Short-lived verification tokens are minted after successful biometric or face/WebAuthn verification and consumed within a small time window.
- Client libraries persist tokens securely and handle unauthorized responses consistently.

Key responsibilities:
- `auth.py`: Registration, login, current user profile, directory-gated student registration.
- `services/auth.py`: Argon2id hashing and `require_auth` decorator.
- `models/auth.py`: User, role enum, and role-specific profiles.
- `config.py`: JWT secret, expiration, email domain, and feature flags.
- `services/verification_token.py`: Minting and verifying short-lived attendance verification tokens.
- `services/substitute_token.py`: Minting and validating substitute authorization tokens.
- Frontend/mobile libraries: Session persistence, logout, and error handling.

**Section sources**
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [auth_models.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [config.py:155-164](file://backend/app/config.py#L155-L164)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [substitute_token.py:38-42](file://backend/app/services/substitute_token.py#L38-L42)
- [frontend_auth.js:16-62](file://frontend/src/lib/auth.js#L16-L62)
- [mobile_auth.js:53-114](file://mobile/lib/auth.js#L53-L114)

## Architecture Overview
The authentication architecture combines server-side JWT issuance and validation with client-side session management and role-aware routing.

```mermaid
sequenceDiagram
participant Client as "Client App"
participant API as "Flask API"
participant AuthSvc as "Auth Service"
participant DB as "Database"
participant Verif as "Verification Tokens"
Client->>API : POST /auth/login {email,password}
API->>DB : Find user by email
DB-->>API : User row
API->>AuthSvc : verify_password(password, hash)
AuthSvc-->>API : True/False
API->>API : Build claims {user_id,role,iat,exp}
API->>API : jwt.encode(HS256)
API-->>Client : {token,user,expiresIn}
Client->>API : GET /auth/me (Authorization : Bearer <token>)
API->>AuthSvc : require_auth()
AuthSvc->>AuthSvc : jwt.decode(JWT_SECRET)
AuthSvc-->>API : g.user_id,g.role
API->>DB : Load user/profile
API-->>Client : {user,profile,profile_cid}
Note over Client,Verif : Biometric path mints short-lived verification tokens
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

## Detailed Component Analysis

### JWT Token Lifecycle Management
- Issuance: Login endpoint builds claims with `user_id`, `role`, `iat`, and `exp`, then encodes with HS256 using the configured JWT secret.
- Validation: `require_auth` decodes the token, rejects missing/expired/invalid tokens, and enforces optional role restrictions.
- Expiration: Login tokens expire after 8 hours; clients should re-authenticate or refresh when encountering expired-token errors.
- Claims usage: Routes read `g.user_id` and `g.role` to authorize actions and fetch user context.

```mermaid
flowchart TD
Start(["Login Request"]) --> Validate["Validate email/password"]
Validate --> Valid{"Valid?"}
Valid --> |No| Reject["Return 401 invalid_credentials"]
Valid --> |Yes| BuildClaims["Build claims {user_id,role,iat,exp}"]
BuildClaims --> Encode["Encode HS256 JWT"]
Encode --> Respond["Return {token,user,expiresIn}"]
Respond --> NextReq["Subsequent requests include Authorization: Bearer"]
NextReq --> RequireAuth["require_auth decodes and validates"]
RequireAuth --> RoleCheck{"Role allowed?"}
RoleCheck --> |No| Forbidden["Return 403 insufficient_role"]
RoleCheck --> |Yes| Proceed["Attach g.user_id,g.role and proceed"]
```

**Diagram sources**
- [auth.py:375-433](file://backend/app/api/auth.py#L375-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth.py:361-433](file://backend/app/api/auth.py#L361-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [config.py:155-158](file://backend/app/config.py#L155-L158)

### User Registration Flows
- HOD registration: Requires matching institutional whitelist entry; creates a User with role HOD; pins non-sensitive profile metadata to IPFS and persists CID.
- Faculty registration: Validates institutional email domain, ensures unique employee ID and email, creates User + FacultyProfile, pins profile CID.
- Student registration: Two modes:
  - Legacy open registration (disabled by default; gated by feature flag).
  - Directory-gated registration: start issues a one-time code tied to a directory entry; verify consumes the code, creates User + StudentProfile + StudentSection, and returns a login token.

```mermaid
flowchart TD
RegStart(["Register HOD/Faculty/Student"]) --> CheckPolicy["Check policy:<br/>whitelist/email/domain/uniqueness"]
CheckPolicy --> PolicyOK{"Policy OK?"}
PolicyOK --> |No| Error["Return 400/403/409"]
PolicyOK --> |Yes| CreateUser["Create User + role profile"]
CreateUser --> PinCID["Pin profile metadata to IPFS<br/>persist profile_cid"]
PinCID --> Success["Return created user + profile_cid"]
```

**Diagram sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)

**Section sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [auth_models.py:43-129](file://backend/app/models/auth.py#L43-L129)

### Role-Based Access Control (ADMIN, HOD, FACULTY, STUDENT)
- Roles are defined in the model enum and stored on the User row.
- `require_auth(roles=[...])` enforces role checks at the route level.
- Examples:
  - Attendance session endpoints restrict to FACULTY or allow HOD/ADMIN observers.
  - Profile retrieval requires authentication and returns role-specific profile data.

```mermaid
classDiagram
class UserRole {
+ADMIN
+HOD
+FACULTY
+STUDENT
}
class User {
+int id
+UserRole role
+string email
+string full_name
+bool is_active
+to_dict()
}
class FacultyProfile {
+int id
+int user_id
+string employee_id
+string profileCid
+to_dict()
}
class StudentProfile {
+int id
+int user_id
+string roll_number
+string batch
+string programme
+string profileCid
+to_dict()
}
User "1" --> "1" FacultyProfile : "optional"
User "1" --> "1" StudentProfile : "optional"
```

**Diagram sources**
- [auth_models.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [auth_models.py:132-193](file://backend/app/models/auth.py#L132-L193)

**Section sources**
- [auth_models.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)

### Multi-Factor Authentication Support
- Password-based authentication: Email + password verified via Argon2id; returns a long-lived JWT.
- Device-bound biometric authentication:
  - Enroll device secret once per bound device.
  - Issue single-use challenge with TTL.
  - Client computes HMAC-SHA256(secret, challenge:device_id) and submits response.
  - On success, mint a short-lived verification token for attendance operations.

```mermaid
sequenceDiagram
participant App as "Mobile App"
participant API as "Students API"
participant DevCred as "Device Credential Service"
participant Verif as "Verification Token Service"
App->>API : POST /students/device/enroll {device_id}
API->>DevCred : generate_secret()
DevCred-->>API : secret
API-->>App : {device_secret,algorithm,response_format}
App->>API : GET /students/identity/challenge
API->>DevCred : issue_challenge(user_id)
DevCred-->>API : {challenge,expires_in}
API-->>App : {challenge,expires_in}
App->>App : Compute HMAC(secret, challenge : device_id)
App->>API : POST /students/verify-identity-device {device_id,challenge,response}
API->>DevCred : consume_challenge + response_matches
DevCred-->>API : OK
API->>Verif : mint(student_id,"device-biometric",device_id)
Verif-->>API : {token,expires_at}
API-->>App : {verification_token,method,expires_in}
```

**Diagram sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)

**Section sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)
- [students.py:264-366](file://backend/app/api/students.py#L264-L366)
- [verification_token.py:1-78](file://backend/app/services/verification_token.py#L1-L78)

### Token Refresh Mechanisms
- There is no explicit refresh endpoint for the main login JWT. Clients must re-authenticate when encountering expired-token errors.
- Short-lived verification tokens have a small TTL (default 30 seconds) and are re-minted after successful biometric verification.
- Substitute tokens are short-lived and purpose-bound to prevent replay across different flows.

Practical guidance:
- On receiving `token_expired`, prompt the user to log in again.
- For attendance verification, re-run the identity verification flow to obtain a fresh verification token.

**Section sources**
- [auth_service.py:83-102](file://backend/app/services/auth.py#L83-L102)
- [verification_token.py:35-78](file://backend/app/services/verification_token.py#L35-L78)
- [substitute_token.py:38-42](file://backend/app/services/substitute_token.py#L38-L42)

### Password Reset Procedures
- No password reset endpoint is present in the analyzed codebase. Administrators may need to manage accounts externally or extend the API to add a reset flow if required.

[No sources needed since this section summarizes absence of functionality]

### Account Security Features
- Institutional email domain enforcement for faculty/student registration.
- Whitelist-based pre-verification for HOD registration.
- Argon2id password hashing.
- Single-use challenges and HMAC-based device binding to mitigate replay attacks.
- Feature flags to disable legacy open registration and development endpoints.

**Section sources**
- [auth.py:41-50](file://backend/app/api/auth.py#L41-L50)
- [auth.py:110-129](file://backend/app/api/auth.py#L110-L129)
- [auth.py:192-218](file://backend/app/api/auth.py#L192-L218)
- [auth.py:293-319](file://backend/app/api/auth.py#L293-L319)
- [config.py:155-164](file://backend/app/config.py#L155-L164)

### Practical Examples

#### Authentication Middleware Implementation
- Use `@require_auth()` to protect routes requiring any authenticated user.
- Use `@require_auth(roles=["FACULTY"])` to restrict access to specific roles.

Examples in codebase:
- `/auth/me` requires authentication.
- Attendance session endpoints restrict to FACULTY or allow HOD/ADMIN observers.

**Section sources**
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)

#### Role Checking Decorators
- `require_auth` supports string or list of allowed roles.
- If the role does not match, returns 403 with `insufficient_role`.

**Section sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

#### Protected Route Configuration
- Register endpoints under the API blueprint and decorate them with `require_auth` and role lists.
- Example patterns:
  - `@api_v1.post("/session/start") @require_auth(roles=["FACULTY"])`
  - `@api_v1.get("/session/<int:session_id>/attendees") @require_auth(roles=["FACULTY","HOD","ADMIN"])`

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:207-235](file://backend/app/api/sessions.py#L207-L235)

## Dependency Analysis
The authentication subsystem depends on:
- Flask request/response cycle and `g` context for user identity.
- SQLAlchemy models for users and profiles.
- PyJWT for encoding/decoding HS256 tokens.
- Argon2id for secure password hashing.
- Optional Redis-backed services for challenges and counters.

```mermaid
graph LR
API["API Endpoints"] --> Svc["Auth Service"]
API --> Models["Auth Models"]
API --> Config["Config"]
API --> Verif["Verification Tokens"]
API --> Subst["Substitute Tokens"]
Front["Frontend lib/auth.js"] --> API
Mobile["Mobile lib/auth.js"] --> API
```

**Diagram sources**
- [auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [auth_service.py:11-16](file://backend/app/services/auth.py#L11-L16)
- [auth_models.py:23-26](file://backend/app/models/auth.py#L23-L26)
- [config.py:155-164](file://backend/app/config.py#L155-L164)
- [verification_token.py:9-12](file://backend/app/services/verification_token.py#L9-L12)
- [substitute_token.py:12-15](file://backend/app/services/substitute_token.py#L12-L15)
- [frontend_auth.js:1-10](file://frontend/src/lib/auth.js#L1-L10)
- [mobile_auth.js:1-10](file://mobile/lib/auth.js#L1-L10)

**Section sources**
- [auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [auth_service.py:11-16](file://backend/app/services/auth.py#L11-L16)
- [auth_models.py:23-26](file://backend/app/models/auth.py#L23-L26)
- [config.py:155-164](file://backend/app/config.py#L155-L164)

## Performance Considerations
- Prefer stateless JWT validation where possible; avoid unnecessary database reads inside high-frequency routes.
- Cache user profile lookups on the client side when safe; revalidate periodically or on logout.
- Keep QR polling intervals reasonable (1–2 seconds) and honor nonce expiry hints from the server.
- Use Redis-backed challenges/counters in production to scale horizontally; ensure graceful degradation in tests.
- Avoid logging sensitive data such as tokens or secrets.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing or malformed Authorization header: Ensure clients attach `Authorization: Bearer <token>` for protected routes.
- Expired token: Re-authenticate the user; there is no automatic refresh for the main login JWT.
- Invalid credentials: Verify email spelling and password; account may be deactivated.
- Insufficient role: Confirm the user’s role matches the route’s allowed roles.
- Device-biometric failures:
  - Not enrolled: Complete device enrollment first.
  - Challenge expired or used: Request a new challenge; do not retry old ones.
  - Bad response: Recompute HMAC correctly using the stored secret and the exact challenge format.

Operational tips:
- Frontend: On 401 (except domain-specific checks like substitute tokens), clear session and redirect to login.
- Mobile: SecureStore failures should surface clear messages; on unauthorized, log out and clean state.

**Section sources**
- [auth_service.py:65-102](file://backend/app/services/auth.py#L65-L102)
- [auth.py:404-433](file://backend/app/api/auth.py#L404-L433)
- [students.py:308-366](file://backend/app/api/students.py#L308-L366)
- [frontend_api.js:53-63](file://frontend/src/lib/api.js#L53-L63)
- [mobile_api.js:73-86](file://mobile/lib/api.js#L73-L86)

## Conclusion
The system implements robust, role-based authentication using HS256 JWTs and Argon2id password hashing. Registration flows enforce institutional policies, while device-bound biometric verification adds strong multi-factor capabilities for attendance scenarios. Clients manage sessions securely and handle unauthorized states consistently. For production deployments, ensure strong secrets, configure appropriate token lifetimes, and monitor performance-critical paths such as QR polling and challenge issuance.

[No sources needed since this section summarizes without analyzing specific files]