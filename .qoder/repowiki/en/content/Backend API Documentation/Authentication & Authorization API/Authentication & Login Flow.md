# Authentication & Login Flow

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [models_auth.py](file://backend/app/models/auth.py)
- [config.py](file://backend/app/config.py)
- [test_auth.py](file://backend/test_auth.py)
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
This document explains the authentication and login system for the backend API. It focuses on:
- Email/password login via `POST /api/v1/auth/login`
- JWT token generation with an 8-hour expiration
- Protected profile retrieval via `GET /api/v1/auth/me`
- The `_login_payload` function that builds JWT claims
- The `require_auth` decorator and token validation process
- Role-based user data inclusion, including student section information
- Request/response examples and error handling for invalid credentials, disabled accounts, and missing fields

The implementation uses Flask routes, SQLAlchemy models, Argon2id password hashing, PyJWT for token creation and decoding, and a shared configuration object for secrets and environment settings.

## Project Structure
The authentication logic is primarily implemented in three layers:
- API layer: HTTP endpoints for login and current-user retrieval
- Service layer: Password hashing, verification, and route protection
- Model layer: User, role, and profile entities used during authentication

```mermaid
graph TB
Client["Client Application"] --> API["Flask API Layer<br/>POST /auth/login<br/>GET /auth/me"]
API --> Service["Authentication Service<br/>Password hashing<br/>require_auth decorator"]
API --> Models["Database Models<br/>User, FacultyProfile,<br/>StudentProfile, UserRole"]
API --> Config["Configuration<br/>JWT_SECRET,<br/>INSTITUTION_EMAIL_DOMAIN"]
Service --> Config
Models --> DB["SQLAlchemy Database"]
```

**Diagram sources**
- [auth.py:390-472](file://backend/app/api/auth.py#L390-L472)
- [auth_service.py:19-125](file://backend/app/services/auth.py#L19-L125)
- [models_auth.py:34-129](file://backend/app/models/auth.py#L34-L129)
- [config.py:155-158](file://backend/app/config.py#L155-L158)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [models_auth.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [config.py:1-6](file://backend/app/config.py#L1-L6)

## Core Components
- Login endpoint: validates email and password, checks account status, and returns a JWT with an 8-hour lifetime.
- Current-user endpoint: requires a valid Bearer token and returns the authenticated user’s profile and optional student section.
- Token payload builder: constructs JWT claims including subject, user identifier, role, issued-at time, and expiration time.
- Route protection: extracts and validates the Authorization header, decodes the JWT, enforces optional role restrictions, and attaches request-scoped identity data.
- Password security: hashes passwords using Argon2id and verifies them safely against stored hashes.

**Section sources**
- [auth.py:361-472](file://backend/app/api/auth.py#L361-L472)
- [auth_service.py:19-125](file://backend/app/services/auth.py#L19-L125)
- [models_auth.py:34-129](file://backend/app/models/auth.py#L34-L129)

## Architecture Overview
The authentication flow consists of two main paths: login and protected access.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant Service as "Auth Service"
participant DB as "Database"
participant JWT as "PyJWT"
Note over Client,API : Login Flow
Client->>API : POST /api/v1/auth/login {email, password}
API->>DB : Find user by email
DB-->>API : User or None
API->>Service : verify_password(password, hash)
Service-->>API : boolean
alt Valid credentials and active account
API->>API : _login_payload(user)
API->>JWT : encode(claims, secret, HS256)
JWT-->>API : token
API-->>Client : {message, token, user, expiresIn}
else Invalid credentials or inactive account
API-->>Client : {check, error, message}
end
Note over Client,API : Protected Access Flow
Client->>API : GET /api/v1/auth/me (Authorization : Bearer <token>)
API->>Service : require_auth()
Service->>JWT : decode(token, secret)
JWT-->>Service : claims
Service->>API : g.user_id, g.role
API->>DB : Load user by id
DB-->>API : User
API-->>Client : {user, profile, profile_cid, section?}
```

**Diagram sources**
- [auth.py:390-472](file://backend/app/api/auth.py#L390-L472)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [models_auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

## Detailed Component Analysis

### Login Endpoint: `POST /api/v1/auth/login`
Purpose:
- Accepts email and password
- Validates presence of required fields
- Looks up the user by email
- Verifies the password using Argon2id
- Ensures the account is active
- Returns an 8-hour JWT along with user data and expiration metadata

Key behaviors:
- Missing fields return a structured error response
- Invalid credentials return a generic authentication error
- Disabled accounts return a forbidden response
- Successful login returns a token and user profile

```mermaid
flowchart TD
Start(["Request Received"]) --> Parse["Parse JSON body"]
Parse --> ValidateFields{"email and password present?"}
ValidateFields --> |No| ErrorMissing["Return missing_fields error"]
ValidateFields --> |Yes| Lookup["Lookup user by email"]
Lookup --> Found{"User found?"}
Found --> |No| ErrorInvalid["Return invalid_credentials error"]
Found --> Verify["Verify password with Argon2id"]
Verify --> Active{"Account active?"}
Active --> |No| ErrorDisabled["Return account_disabled error"]
Active --> |Yes| BuildPayload["_login_payload(user)"]
BuildPayload --> Encode["Encode JWT with HS256"]
Encode --> Success["Return token, user, expiresIn"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)

Example request:
- Method: POST
- Path: `/api/v1/auth/login`
- Body: `{ "email": "student@example.com", "password": "securepassword" }`

Example success response:
- Status: 200
- Body: `{ "message": "Login successful", "token": "<jwt>", "user": { ... }, "expiresIn": 28800 }`

Example error responses:
- Missing fields: 400 with `check: "request"`, `error: "missing_fields"`
- Invalid credentials: 401 with `check: "auth"`, `error: "invalid_credentials"`
- Disabled account: 403 with `check: "auth"`, `error: "account_disabled"`

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)

### JWT Payload Builder: `_login_payload`
Purpose:
- Builds the JWT claims and response payload for successful login
- Includes standard and custom claims:
  - `sub`: stringified user ID
  - `user_id`: numeric user ID
  - `role`: user role value
  - `iat`: issued-at timestamp
  - `exp`: expiration timestamp set to 8 hours after issue time
- Encodes the token using HS256 with the configured secret
- Adds user profile data and expiration seconds to the response
- For students, includes section information derived from the student section membership

Claims structure:
- Subject (`sub`)
- User identifier (`user_id`)
- Role (`role`)
- Issued-at (`iat`)
- Expiration (`exp`)

Response structure:
- Message
- Token
- User profile
- Expiration in seconds

Student section inclusion:
- If the user is a student, the response includes a `section` object containing section identifiers and attributes such as programme, batch year, and letter.

```mermaid
flowchart TD
Entry(["_login_payload(user)"]) --> Now["Get current time"]
Now --> Claims["Build claims:<br/>sub, user_id, role, iat, exp"]
Claims --> Encode["Encode JWT with HS256"]
Encode --> Response["Build response:<br/>message, token, user, expiresIn"]
Response --> StudentCheck{"Role == STUDENT?"}
StudentCheck --> |Yes| AddSection["Add section info"]
StudentCheck --> |No| Return["Return response"]
AddSection --> Return
```

**Diagram sources**
- [auth.py:361-387](file://backend/app/api/auth.py#L361-L387)

**Section sources**
- [auth.py:361-387](file://backend/app/api/auth.py#L361-L387)

### Protected Profile Endpoint: `GET /api/v1/auth/me`
Purpose:
- Requires a valid Bearer token
- Retrieves the current user from the database using the decoded token’s user ID
- Returns user profile data, role-specific profile data, and IPFS profile CID
- For students, also includes section information

Protection mechanism:
- Uses the `require_auth` decorator to validate the Authorization header and JWT
- Sets request-scoped variables for user ID, role, and full claims

Response composition:
- User profile
- Role-specific profile (faculty or student)
- Profile CID (from role profile when available, otherwise from user row)
- Section information for students

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "get_current_user"
participant Decorator as "require_auth"
participant DB as "Database"
Client->>API : GET /api/v1/auth/me (Authorization : Bearer <token>)
API->>Decorator : Validate token
Decorator-->>API : g.user_id, g.role
API->>DB : Get user by id
DB-->>API : User
alt User exists
API->>API : Compose profile and section
API-->>Client : {user, profile, profile_cid, section?}
else User not found
API-->>Client : {check : "auth", error : "user_not_found"}
end
```

**Diagram sources**
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

Example request:
- Method: GET
- Path: `/api/v1/auth/me`
- Header: `Authorization: Bearer <jwt>`

Example success response:
- Status: 200
- Body: `{ "user": { ... }, "profile": { ... }, "profile_cid": "<cid>", "section": { ... } }` (section included only for students)

Example error responses:
- Missing token: 401 with `check: "auth"`, `error: "missing_token"`
- Invalid token: 401 with `check: "auth"`, `error: "invalid_token"`
- Expired token: 401 with `check: "auth"`, `error: "token_expired"`
- User not found: 404 with `check: "auth"`, `error: "user_not_found"`

**Section sources**
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)

### Token Validation and Role-Based Protection: `require_auth`
Purpose:
- Enforces JWT authentication on protected routes
- Supports optional role restrictions
- Attaches request-scoped identity data for downstream handlers

Validation steps:
- Extracts the Authorization header
- Checks for the Bearer scheme and non-empty token
- Decodes the JWT using HS256 and the configured secret
- Handles expired tokens and malformed tokens
- Optionally checks if the token’s role is allowed
- Sets `g.user_id`, `g.role`, and `g.auth_claims`

Error handling:
- Missing or malformed Authorization header: 401
- Missing token value: 401
- Expired token: 401
- Invalid token: 401
- Insufficient role: 403

```mermaid
flowchart TD
Start(["require_auth wrapper"]) --> Header["Extract Authorization header"]
Header --> Scheme{"Starts with 'Bearer '?"}
Scheme --> |No| MissingToken["Return missing_token error"]
Scheme --> |Yes| TokenValue["Extract token value"]
TokenValue --> Empty{"Token empty?"}
Empty --> |Yes| MissingToken
Empty --> |No| Decode["Decode JWT with HS256"]
Decode --> Expired{"ExpiredSignatureError?"}
Expired --> |Yes| TokenExpired["Return token_expired error"]
Expired --> |No| Invalid{"InvalidTokenError?"}
Invalid --> |Yes| InvalidToken["Return invalid_token error"]
Invalid --> |No| Roles{"Roles specified?"}
Roles --> |Yes| RoleCheck{"Token role allowed?"}
RoleCheck --> |No| Insufficient["Return insufficient_role error"]
RoleCheck --> |Yes| Attach["Attach g.user_id, g.role, g.auth_claims"]
Roles --> |No| Attach
Attach --> Next["Call decorated handler"]
```

**Diagram sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Student Section Information
Purpose:
- Provides additional context for student users, including section identifiers and academic attributes

Behavior:
- Only applies when the user’s role is student
- Queries the student section membership table
- Returns section details such as programme, batch year, and letter
- Returns null when no section membership exists

Usage:
- Included in login response via `_login_payload`
- Included in current-user response via the same helper

**Section sources**
- [auth.py:364-372](file://backend/app/api/auth.py#L364-L372)
- [auth.py:468-468](file://backend/app/api/auth.py#L468-L468)

## Dependency Analysis
The authentication system depends on several components:

```mermaid
graph LR
AuthAPI["API auth.py"] --> AuthService["Service auth_service.py"]
AuthAPI --> ModelsAuth["Models models_auth.py"]
AuthAPI --> Config["Config config.py"]
AuthService --> PyJWT["PyJWT"]
AuthService --> Argon2["Argon2id"]
ModelsAuth --> SQLAlchemy["SQLAlchemy"]
```

**Diagram sources**
- [auth.py:20-36](file://backend/app/api/auth.py#L20-L36)
- [auth_service.py:8-14](file://backend/app/services/auth.py#L8-L14)
- [models_auth.py:23-26](file://backend/app/models/auth.py#L23-L26)
- [config.py:155-158](file://backend/app/config.py#L155-L158)

Key dependencies:
- PyJWT for encoding and decoding HS256 tokens
- Argon2id for secure password hashing and verification
- SQLAlchemy for database access and model relationships
- Flask request context for headers and scoped variables
- Configuration for secrets and environment-specific values

**Section sources**
- [auth.py:20-36](file://backend/app/api/auth.py#L20-L36)
- [auth_service.py:8-14](file://backend/app/services/auth.py#L8-L14)
- [models_auth.py:23-26](file://backend/app/models/auth.py#L23-L26)
- [config.py:155-158](file://backend/app/config.py#L155-L158)

## Performance Considerations
- Password hashing uses Argon2id, which is computationally intensive by design to resist brute-force attacks.
- JWT decoding is lightweight and performed per protected request; ensure the secret is securely managed.
- Database queries are minimal for login and profile retrieval; indexing on email and user ID improves lookup performance.
- Avoid unnecessary serialization; reuse user dictionaries where possible.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:

- Missing fields in login request:
  - Ensure both email and password are provided in the JSON body
  - Check client-side form validation and payload construction

- Invalid credentials:
  - Verify the email exists and matches the registered account
  - Confirm the password is correct; consider resetting if necessary
  - Generic error prevents enumeration of nonexistent users

- Disabled account:
  - Account may have been deactivated by administration
  - Contact support to reactivate the account

- Missing or invalid token on protected endpoints:
  - Ensure the Authorization header uses the Bearer scheme
  - Verify the token has not expired and was signed with the correct secret
  - Check for malformed tokens or incorrect algorithm usage

- User not found on profile endpoint:
  - Token may reference a deleted or migrated user
  - Re-authenticate to obtain a fresh token

Test coverage references:
- Missing token returns 401 with `missing_token`
- Invalid token returns 401 with `invalid_token`
- Expired token returns 401 with `token_expired`

**Section sources**
- [auth.py:408-433](file://backend/app/api/auth.py#L408-L433)
- [auth_service.py:65-102](file://backend/app/services/auth.py#L65-L102)
- [test_auth.py:417-454](file://backend/test_auth.py#L417-L454)

## Conclusion
The authentication system provides secure email/password login, robust JWT issuance with an 8-hour lifetime, and protected access to user profiles. It leverages Argon2id for password security, PyJWT for token management, and a clear separation between API, service, and model layers. Role-based protections and student section data enhance usability while maintaining security boundaries. Proper error handling ensures predictable behavior for clients across common failure scenarios.

[No sources needed since this section summarizes without analyzing specific files]