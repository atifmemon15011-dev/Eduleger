# Authentication System

<cite>
**Referenced Files in This Document**   
- [auth.py](file://backend/app/api/auth.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [config.py](file://backend/app/config.py)
- [errors.py](file://backend/app/api/errors.py)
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
This document explains the multi-layered authentication system used by the backend. It covers:
- JWT token creation, validation, and expiration handling for login sessions.
- Argon2id password hashing and verification.
- The `require_auth` decorator for route protection, role-based access control, and error handling.
- Example flows for token generation and verification with Flask routes.
- Security considerations for token storage, transmission, and refresh mechanisms.

The implementation is centered around a small set of files: API endpoints for authentication, a shared authentication service, user and role models, configuration, and shared error formatting.

## Project Structure
The authentication-related code lives under the backend application:
- API layer: defines HTTP endpoints for registration, login, and protected profile retrieval.
- Service layer: provides reusable password hashing and JWT route protection.
- Model layer: defines users, roles, and role-specific profiles.
- Configuration: loads environment-driven settings such as JWT secret and expiry behavior.
- Error helpers: standardize structured JSON error responses.

```mermaid
graph TB
Client["Client App"] --> AuthAPI["Authentication API<br/>POST /auth/login<br/>GET /auth/me"]
AuthAPI --> AuthService["Auth Service<br/>hash_password<br/>verify_password<br/>require_auth"]
AuthAPI --> Models["User & Role Models"]
AuthAPI --> Config["Configuration<br/>JWT_SECRET<br/>INSTITUTION_EMAIL_DOMAIN"]
AuthService --> PyJWT["PyJWT Library"]
AuthService --> Argon2["Argon2-cffi"]
AuthAPI --> Errors["Structured Error Helper"]
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [config.py:156-158](file://backend/app/config.py#L156-L158)
- [errors.py:12-14](file://backend/app/api/errors.py#L12-L14)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth_service.py:1-6](file://backend/app/services/auth.py#L1-L6)
- [auth_models.py:1-21](file://backend/app/models/auth.py#L1-L21)
- [config.py:1-6](file://backend/app/config.py#L1-L6)
- [errors.py:1-7](file://backend/app/api/errors.py#L1-L7)

## Core Components
- Authentication API endpoints:
  - Registration endpoints for HOD, faculty, and student roles.
  - Login endpoint that verifies credentials and issues an 8-hour JWT.
  - Protected profile endpoint requiring a valid Bearer token.
- Authentication service:
  - Argon2id password hashing and verification.
  - `require_auth` decorator for JWT validation and optional role checks.
- User and role models:
  - Core `User` model with role enum, email, hashed password, active status, and IPFS profile CID.
  - Role-specific profiles for faculty and students.
- Configuration:
  - Environment-driven JWT secret and institution domain.
  - Additional auth-related flags for registration gating and development endpoints.
- Error helper:
  - Structured JSON errors with `check`, `error`, and `message`.

Key responsibilities:
- Passwords are never stored in plaintext; they are hashed with Argon2id.
- Login returns a signed HS256 JWT containing user identity and role.
- Protected routes validate tokens via `require_auth` and can restrict roles.

**Section sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:161-254](file://backend/app/api/auth.py#L161-L254)
- [auth.py:257-358](file://backend/app/api/auth.py#L257-L358)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth_models.py:34-41](file://backend/app/models/auth.py#L34-L41)
- [auth_models.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [config.py:156-158](file://backend/app/config.py#L156-L158)
- [errors.py:12-14](file://backend/app/api/errors.py#L12-L14)

## Architecture Overview
The authentication flow uses a layered approach:
- Clients send credentials to the login endpoint.
- The server verifies the password using Argon2id and issues a JWT if valid.
- Subsequent requests include a Bearer token in the Authorization header.
- The `require_auth` decorator validates the token, enforces role constraints, and exposes user context via Flask’s `g`.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Auth API"
participant Service as "Auth Service"
participant DB as "Database"
participant PyJWT as "PyJWT"
Client->>API : POST /auth/login {email, password}
API->>DB : Find user by email
DB-->>API : User record
API->>Service : verify_password(password, hash)
Service-->>API : boolean
alt Valid credentials and active account
API->>PyJWT : encode claims (user_id, role, exp)
PyJWT-->>API : JWT string
API-->>Client : {token, expiresIn, user}
else Invalid or inactive
API-->>Client : {check : "auth", error : "invalid_credentials" or "account_disabled"}
end
Client->>API : GET /auth/me (Authorization : Bearer <token>)
API->>Service : require_auth()
Service->>PyJWT : decode(token, JWT_SECRET)
PyJWT-->>Service : claims or error
Service-->>API : g.user_id, g.role
API-->>Client : {user, profile, profile_cid}
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [config.py:156-158](file://backend/app/config.py#L156-L158)

## Detailed Component Analysis

### JWT Token Management
Token creation:
- Login builds a payload including subject (`sub`), user ID, role, issued-at time, and expiration time.
- The token is encoded with HS256 using the configured JWT secret.
- The response includes the token and its lifetime in seconds.

Token validation:
- `require_auth` extracts the Bearer token from the Authorization header.
- It decodes the token using the same secret and algorithm.
- On success, it attaches user context to Flask’s `g` object.

Expiration handling:
- Expired tokens raise a specific error response indicating token expiration.
- Malformed or invalid tokens return a generic invalid token error.

```mermaid
flowchart TD
Start(["Login Request"]) --> ValidateInput["Validate email and password"]
ValidateInput --> LookupUser["Lookup user by email"]
LookupUser --> CheckPassword{"Password matches?"}
CheckPassword --> |No| ReturnInvalid["Return invalid_credentials"]
CheckPassword --> |Yes| CheckActive{"Account active?"}
CheckActive --> |No| ReturnDisabled["Return account_disabled"]
CheckActive --> |Yes| BuildClaims["Build claims: sub, user_id, role, iat, exp"]
BuildClaims --> EncodeToken["Encode JWT with HS256"]
EncodeToken --> ReturnToken["Return token and expiresIn"]
```

**Diagram sources**
- [auth.py:375-387](file://backend/app/api/auth.py#L375-L387)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)

**Section sources**
- [auth.py:361-387](file://backend/app/api/auth.py#L361-L387)
- [auth_service.py:83-102](file://backend/app/services/auth.py#L83-L102)
- [config.py:156-158](file://backend/app/config.py#L156-L158)

### Argon2id Password Hashing
Implementation:
- A global `PasswordHasher` instance is used for hashing and verifying passwords.
- Hashing wraps the Argon2id hasher to produce secure hashes.
- Verification safely handles exceptions and returns a boolean result.

Security parameters and best practices:
- Argon2id is used as recommended for modern password hashing.
- The library manages salt and parameters internally; avoid customizing unless necessary.
- Always store only the resulting hash string in the database.

```mermaid
classDiagram
class AuthService {
+hash_password(plain) string
+verify_password(plain, hash) bool
}
class PasswordHasher {
+hash(string) string
+verify(string, string) bool
}
AuthService --> PasswordHasher : "uses"
```

**Diagram sources**
- [auth_service.py:16-34](file://backend/app/services/auth.py#L16-L34)

**Section sources**
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)

### Require Auth Decorator and Role-Based Access Control
Decorator functionality:
- Validates presence and format of the Authorization header.
- Decodes the JWT and checks expiration.
- Optionally enforces allowed roles.
- Attaches user context to Flask’s `g` object.

Role-based access control:
- Routes can specify allowed roles, e.g., restricting attendance endpoints to students or administrative endpoints to HOD/ADMIN.
- If the token’s role is not in the allowed set, a 403 insufficient role error is returned.

Error handling patterns:
- Missing token: 401 with check "auth" and error "missing_token".
- Expired token: 401 with check "auth" and error "token_expired".
- Invalid token: 401 with check "auth" and error "invalid_token".
- Insufficient role: 403 with check "auth" and error "insufficient_role".

```mermaid
flowchart TD
Start(["Protected Route"]) --> GetHeader["Extract Authorization header"]
GetHeader --> HasBearer{"Has 'Bearer ' prefix?"}
HasBearer --> |No| MissingToken["Return missing_token"]
HasBearer --> |Yes| ExtractToken["Extract token string"]
ExtractToken --> DecodeToken["Decode JWT with HS256"]
DecodeToken --> Valid{"Valid and not expired?"}
Valid --> |No| InvalidOrExpired["Return invalid_token or token_expired"]
Valid --> CheckRoles{"Role allowed?"}
CheckRoles --> |No| InsufficientRole["Return insufficient_role"]
CheckRoles --> |Yes| SetContext["Set g.user_id, g.role, g.auth_claims"]
SetContext --> CallHandler["Call route handler"]
```

**Diagram sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

**Section sources**
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [errors.py:12-14](file://backend/app/api/errors.py#L12-L14)

### Flask Route Integration Examples
Login flow:
- Accepts email and password.
- Verifies credentials and account status.
- Returns a JWT and user data.

Profile retrieval:
- Requires a valid Bearer token.
- Returns current user profile and related profile metadata.

```mermaid
sequenceDiagram
participant Client as "Client"
participant AuthAPI as "Auth API"
participant DB as "Database"
participant Service as "Auth Service"
Client->>AuthAPI : POST /auth/login {email, password}
AuthAPI->>DB : Query user by email
DB-->>AuthAPI : User
AuthAPI->>Service : verify_password(password, hash)
Service-->>AuthAPI : boolean
AuthAPI-->>Client : {token, expiresIn, user}
Client->>AuthAPI : GET /auth/me (Authorization : Bearer <token>)
AuthAPI->>Service : require_auth()
Service-->>AuthAPI : g.user_id, g.role
AuthAPI-->>Client : {user, profile, profile_cid}
```

**Diagram sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth.py:436-472](file://backend/app/api/auth.py#L436-L472)

## Dependency Analysis
The authentication system depends on:
- PyJWT for encoding and decoding HS256 tokens.
- Argon2-cffi for secure password hashing.
- Flask’s request context and `g` object for passing authenticated user state.
- SQLAlchemy models for user lookup and persistence.
- Configuration for secrets and environment-specific behavior.

```mermaid
graph TB
AuthAPI["Auth API"] --> AuthService["Auth Service"]
AuthService --> PyJWT["PyJWT"]
AuthService --> Argon2["Argon2-cffi"]
AuthAPI --> Models["User & Role Models"]
AuthAPI --> Config["Config"]
AuthAPI --> Errors["Errors"]
```

**Diagram sources**
- [auth.py:20-36](file://backend/app/api/auth.py#L20-L36)
- [auth_service.py:8-16](file://backend/app/services/auth.py#L8-L16)
- [auth_models.py:23-26](file://backend/app/models/auth.py#L23-L26)
- [config.py:156-158](file://backend/app/config.py#L156-L158)
- [errors.py:9-14](file://backend/app/api/errors.py#L9-L14)

**Section sources**
- [auth.py:20-36](file://backend/app/api/auth.py#L20-L36)
- [auth_service.py:8-16](file://backend/app/services/auth.py#L8-L16)
- [auth_models.py:23-26](file://backend/app/models/auth.py#L23-L26)
- [config.py:156-158](file://backend/app/config.py#L156-L158)
- [errors.py:9-14](file://backend/app/api/errors.py#L9-L14)

## Performance Considerations
- Argon2id hashing is intentionally computationally expensive to resist brute-force attacks; this adds latency during registration and login but improves security.
- JWT decoding is lightweight and stateless, making route protection efficient.
- Avoid logging sensitive payloads such as tokens or passwords.
- Use short-lived tokens where possible and implement client-side refresh strategies if needed.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Missing token: Ensure the Authorization header is present and formatted as `Bearer <token>`.
- Invalid token: Verify the token was signed with the correct JWT secret and algorithm.
- Expired token: Refresh the token by re-authenticating or implementing a refresh mechanism.
- Insufficient role: Confirm the token’s role matches the endpoint’s allowed roles.

Validation examples:
- Tests assert that missing tokens return 401 with check "auth" and error "missing_token".
- Tests assert that malformed tokens return 401 with check "auth" and error "invalid_token".
- Tests assert that expired tokens return 401 with check "auth" and error "token_expired".

**Section sources**
- [test_auth.py:417-454](file://backend/test_auth.py#L417-L454)
- [auth_service.py:65-113](file://backend/app/services/auth.py#L65-L113)
- [errors.py:12-14](file://backend/app/api/errors.py#L12-L14)

## Conclusion
The authentication system combines secure password hashing, stateless JWT-based session management, and flexible route protection through a decorator. It supports role-based access control and standardized error responses. For production deployments, ensure strong secrets, enforce HTTPS, consider token refresh strategies, and monitor failed authentication attempts.

[No sources needed since this section summarizes without analyzing specific files]