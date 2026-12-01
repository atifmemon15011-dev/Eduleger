# Governance & Administration API

<cite>
**Referenced Files in This Document**
- [admin.py](file://backend/app/api/admin.py)
- [governance.py](file://backend/app/api/governance.py)
- [health.py](file://backend/app/api/health.py)
- [auth.py](file://backend/app/api/auth.py)
- [errors.py](file://backend/app/api/errors.py)
- [governance_service.py](file://backend/app/services/governance.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [auth_models.py](file://backend/app/models/auth.py)
- [seed_whitelist_demo.py](file://backend/seed_whitelist_demo.py)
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
This document specifies the system administration and governance endpoints exposed by the backend, including:
- System bootstrap and on-chain root lock management
- Administrative user operations
- Institutional whitelist usage for HOD registration
- Health monitoring and dependency checks
- Authentication, role enforcement, and error conventions

The API is implemented as a Flask application with blueprints under `/api/v1`. Security relies on JWT-based authentication for protected routes and an on-chain governance registry for one-time system bootstrap.

## Project Structure
The relevant backend components are organized into API route modules, shared services, models, and configuration-driven behavior:
- API routes: `admin.py`, `governance.py`, `health.py`, `auth.py`
- Services: `services/governance.py`, `services/auth.py`
- Models: `models/auth.py` (roles, users, whitelist)
- Utilities: `api/errors.py` for standardized error responses
- Seed utility: `seed_whitelist_demo.py` for demo data

```mermaid
graph TB
subgraph "API Layer"
A["GET /api/v1/health"]
B["GET /api/v1/governance/status"]
C["POST /api/v1/auth/bootstrap/admin"]
D["POST /api/v1/admin/rebind-device"]
E["POST /api/v1/auth/register/hod"]
F["POST /api/v1/auth/login"]
end
subgraph "Services"
G["GovernanceRegistry client"]
H["Auth service<br/>JWT + password hashing"]
end
subgraph "Data"
I["Users, Roles, Whitelist"]
end
A --> I
B --> G
C --> G
D --> I
E --> I
F --> H
```

**Diagram sources**
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [governance_service.py:93-105](file://backend/app/services/governance.py#L93-L105)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_models.py:34-68](file://backend/app/models/auth.py#L34-L68)

**Section sources**
- [health.py:1-37](file://backend/app/api/health.py#L1-L37)
- [governance.py:1-200](file://backend/app/api/governance.py#L1-L200)
- [admin.py:1-69](file://backend/app/api/admin.py#L1-L69)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [governance_service.py:1-181](file://backend/app/services/governance.py#L1-L181)
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [auth_models.py:1-193](file://backend/app/models/auth.py#L1-L193)

## Core Components
- Health endpoint: returns service status, version, environment, timestamp, and dependency configuration flags.
- Governance endpoints:
  - Public status check for on-chain root lock and admin presence.
  - One-time bootstrap to lock the system root on-chain and create the System Admin account.
- Administrative device rebind: allows HOD or ADMIN to force-bind a new device to a student.
- Authentication and roles:
  - HOD registration gated by institutional whitelist.
  - Login issues JWT tokens; protected routes enforce roles via decorator.
- Error handling: standardized JSON errors with machine-readable codes and human messages.

**Section sources**
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [errors.py:1-15](file://backend/app/api/errors.py#L1-L15)

## Architecture Overview
The governance bootstrap flow integrates application logic with an on-chain GovernanceRegistry contract. The health endpoint provides operational visibility without external calls. Administrative actions require appropriate roles and are enforced through JWT middleware.

```mermaid
sequenceDiagram
participant Client as "Client"
participant API as "Flask API"
participant Chain as "GovernanceRegistry Contract"
participant DB as "Database"
Client->>API : GET /api/v1/governance/status
API->>Chain : read isLocked(), rootAdmin()
Chain-->>API : {locked, root_admin}
API-->>Client : {locked, rootAdmin, adminUserExists}
Client->>API : POST /api/v1/auth/bootstrap/admin
API->>API : validate bootstrap_secret, email domain
API->>Chain : lockRoot(ADMIN_ROOT_ADDRESS)
Chain-->>API : receipt {transaction_hash, block_number, locked_at, root_admin, signer}
API->>DB : create User(role=ADMIN) if not exists
API-->>Client : {message, user, created, locked, rootAdmin, transactionHash, blockNumber, lockedAt, signer}
```

**Diagram sources**
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance_service.py:93-105](file://backend/app/services/governance.py#L93-L105)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)

## Detailed Component Analysis

### Health Monitoring
- Endpoint: `GET /api/v1/health`
- Purpose: Service liveness and dependency configuration status.
- Response fields:
  - `status`: string, typically `"ok"`
  - `service`: string identifier
  - `version`: application version
  - `environment`: runtime environment name
  - `timestamp`: ISO UTC timestamp
  - `dependencies`: object with boolean flags for configured subsystems:
    - `database_configured`
    - `blockchain_rpc_configured`
    - `ipfs_configured`
    - `contracts_configured`: map of contract names to configured flag

Example response shape:
```json
{
  "status": "ok",
  "service": "eduledger-backend",
  "version": "x.y.z",
  "environment": "development",
  "timestamp": "2025-01-01T00:00:00Z",
  "dependencies": {
    "database_configured": true,
    "blockchain_rpc_configured": true,
    "ipfs_configured": false,
    "contracts_configured": {
      "attendance": true,
      "governance": true,
      "workload": true
    }
  }
}
```

**Section sources**
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)

### Governance Status
- Endpoint: `GET /api/v1/governance/status`
- Purpose: Publicly report on-chain root lock state and whether an ADMIN user exists.
- Behavior:
  - Reads `isLocked()` and `rootAdmin()` from GovernanceRegistry.
  - Checks database for existing ADMIN user.
- Response fields:
  - `locked`: boolean
  - `rootAdmin`: string address
  - `adminUserExists`: boolean

Error mapping:
- Blockchain unavailable or misconfigured returns 503 with structured error.

**Section sources**
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance_service.py:93-105](file://backend/app/services/governance.py#L93-L105)

### Bootstrap System Admin
- Endpoint: `POST /api/v1/auth/bootstrap/admin`
- Purpose: Lock the system root on-chain and create the System Admin account.
- Request body:
  - `full_name`: string
  - `email`: string (institutional domain validated)
  - `password`: string (hashed with Argon2id)
  - `bootstrap_secret`: string matching server-side secret
- Flow:
  - Validate required fields.
  - Verify `bootstrap_secret` against configuration.
  - Validate institutional email domain.
  - Check for existing non-ADMIN user with same email (conflict).
  - Read chain lock state; if already locked, return conflict.
  - Send `lockRoot(ADMIN_ROOT_ADDRESS)` transaction.
  - Create or reuse ADMIN user in database.
- Response fields:
  - `message`: descriptive success message
  - `user`: serialized user object
  - `created`: boolean indicating if user was newly created
  - `locked`: boolean always true after successful bootstrap
  - `rootAdmin`: locked address
  - `transactionHash`: blockchain transaction hash
  - `blockNumber`: block number where lock occurred
  - `lockedAt`: Unix timestamp of block
  - `signer`: deployer signer address

Security considerations:
- No authentication decorator; protected by `BOOTSTRAP_ADMIN_SECRET` and on-chain lock.
- Chain write precedes DB write to ensure permanent lock authority.

Error responses:
- 400: missing fields or invalid email domain
- 403: wrong bootstrap secret
- 409: root already locked or email conflict
- 503: bootstrap secret unset or chain unreachable

**Section sources**
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)

### Administrative Device Rebind
- Endpoint: `POST /api/v1/admin/rebind-device`
- Purpose: Force-bind a new device to a student (lost/replaced phone), clearing old device secret.
- Authorization: Requires HOD or ADMIN role via JWT.
- Request body:
  - `student_id`: integer
  - `device_id`: string
- Validation:
  - Ensures both fields present and valid types.
  - Verifies student existence.
  - Prevents binding a device already assigned to another student.
- Side effects:
  - Updates student’s `device_id`.
  - Clears `device_secret` to invalidate previous device credentials.
- Response fields:
  - `student`: serialized student object
  - `previous_device_id`: prior device ID
  - `device_secret_cleared`: boolean indicating if secret was cleared
  - `note`: administrative note

Example request:
```json
{
  "student_id": 1001,
  "device_id": "NEW-DEVICE-ID"
}
```

Example response:
```json
{
  "student": {
    "id": 1001,
    "role": "STUDENT",
    "email": "student@example.edu",
    "fullName": "Jane Doe",
    "department": "Computer Science",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "previous_device_id": "OLD-DEVICE-ID",
  "device_secret_cleared": true,
  "note": "admin rebind stub - authentication not enforced yet"
}
```

**Section sources**
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Institutional Whitelist Usage
- Role: Pre-verification directory for HOD registration.
- Model: `InstitutionWhitelist` with unique `employee_id` and `email`.
- Registration flow:
  - HOD registration endpoint validates applicant against whitelist by `employee_id` and `email`.
  - If not found, returns 403 with whitelist-specific error.
  - If found and no existing user with that email, creates HOD account and pins profile metadata to IPFS.

Example HOD registration request:
```json
{
  "employee_id": "EMP-HOD-CS-01",
  "department": "Computer Science",
  "full_name": "Dr. Tariq Mahmood",
  "email": "tariq.cs@gcu.edu.pk",
  "password": "secure-password"
}
```

Example success response:
```json
{
  "message": "HOD registered and auto-verified successfully",
  "user": {
    "id": 1,
    "role": "HOD",
    "email": "tariq.cs@gcu.edu.pk",
    "fullName": "Dr. Tariq Mahmood",
    "department": "Computer Science",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "verified": true,
  "profile_cid": "Qm..."
}
```

Demo seeding:
- Development script seeds demo whitelist entries for local testing.

**Section sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [seed_whitelist_demo.py:29-67](file://backend/seed_whitelist_demo.py#L29-L67)

### Authentication and Role Enforcement
- Login:
  - Endpoint: `POST /api/v1/auth/login`
  - Validates email and password, returns JWT token with 8-hour expiry.
  - Response includes user profile and expiration seconds.
- Protected routes:
  - Decorator `require_auth(roles=[...])` enforces JWT presence and role membership.
  - Missing/expired/invalid tokens return 401 with structured errors.
  - Insufficient role returns 403.

Example login request:
```json
{
  "email": "tariq.cs@gcu.edu.pk",
  "password": "secure-password"
}
```

Example login response:
```json
{
  "message": "Login successful",
  "token": "eyJ...",
  "user": {
    "id": 1,
    "role": "HOD",
    "email": "tariq.cs@gcu.edu.pk",
    "fullName": "Dr. Tariq Mahmood",
    "department": "Computer Science",
    "createdAt": "2025-01-01T00:00:00Z",
    "isActive": true
  },
  "expiresIn": 28800
}
```

**Section sources**
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

### Error Handling Convention
All API errors follow a consistent JSON structure:
- `error`: machine-readable code
- `check`: validation stage or endpoint phase
- `message`: human-readable description
- Additional fields may be included depending on context

Examples:
- Missing fields: `{ "check": "request", "error": "missing_fields", "message": "..." }`
- Invalid credentials: `{ "check": "auth", "error": "invalid_credentials", "message": "Invalid email or password" }`
- Insufficient role: `{ "check": "auth", "error": "insufficient_role", "message": "Access forbidden: role '...' is not authorized" }`

**Section sources**
- [errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [auth.py:408-433](file://backend/app/api/auth.py#L408-L433)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)

## Dependency Analysis
The following diagram maps key dependencies between API endpoints, services, and data models:

```mermaid
graph LR
Health["GET /api/v1/health"] --> Config["App Config"]
GovernanceStatus["GET /api/v1/governance/status"] --> GovSvc["GovernanceService"]
Bootstrap["POST /api/v1/auth/bootstrap/admin"] --> GovSvc
AdminRebind["POST /api/v1/admin/rebind-device"] --> AuthDecorator["require_auth"]
HODRegister["POST /api/v1/auth/register/hod"] --> AuthModels["InstitutionWhitelist, User"]
Login["POST /api/v1/auth/login"] --> AuthService["hash_password, verify_password"]
GovSvc --> Chain["GovernanceRegistry Contract"]
AuthDecorator --> JWT["JWT Decode"]
```

**Diagram sources**
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [governance_service.py:93-105](file://backend/app/services/governance.py#L93-L105)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)

**Section sources**
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)
- [governance.py:42-69](file://backend/app/api/governance.py#L42-L69)
- [governance.py:72-200](file://backend/app/api/governance.py#L72-L200)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [governance_service.py:93-105](file://backend/app/services/governance.py#L93-L105)
- [governance_service.py:108-181](file://backend/app/services/governance.py#L108-L181)
- [auth_service.py:19-34](file://backend/app/services/auth.py#L19-L34)
- [auth_service.py:37-125](file://backend/app/services/auth.py#L37-L125)
- [auth_models.py:43-68](file://backend/app/models/auth.py#L43-L68)

## Performance Considerations
- Health endpoint performs only configuration checks; it does not probe external services like Hardhat node or IPFS daemon. Use logs for deeper dependency diagnostics.
- Governance status reads two contract views in a single connection, minimizing network overhead.
- Bootstrap writes a transaction before creating the DB record to avoid inconsistent states and reduce unnecessary DB writes when the chain rejects the operation.
- JWT decoding and role checks are lightweight and executed per protected request.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Bootstrap disabled:
  - Symptom: 503 with bootstrap_not_configured.
  - Cause: `BOOTSTRAP_ADMIN_SECRET` not set.
  - Resolution: Configure the secret and retry.
- Wrong bootstrap secret:
  - Symptom: 403 with invalid_bootstrap_secret.
  - Resolution: Ensure the provided secret matches the server configuration.
- Root already locked:
  - Symptom: 409 with root_already_locked.
  - Resolution: Do not attempt bootstrap again; use existing admin account.
- Invalid institutional email domain:
  - Symptom: 400 with invalid_email_domain.
  - Resolution: Use an email ending with the configured institutional domain.
- Unwhitelisted HOD registration:
  - Symptom: 403 with not_whitelisted.
  - Resolution: Add the employee’s entry to `InstitutionWhitelist` before registering.
- Device already bound:
  - Symptom: 409 with device_taken.
  - Resolution: Use a different device ID or unbind the current binding first.

**Section sources**
- [governance.py:101-163](file://backend/app/api/governance.py#L101-L163)
- [auth.py:110-129](file://backend/app/api/auth.py#L110-L129)
- [admin.py:33-53](file://backend/app/api/admin.py#L33-L53)

## Conclusion
The Governance & Administration API provides secure, auditable controls for system initialization, administrative device management, and institutional identity verification. It integrates with an on-chain governance registry to enforce a permanent root lock and uses JWT-based role enforcement for protected operations. Health endpoints offer operational visibility without external dependencies. For production deployments, ensure proper configuration of secrets, institutional domains, and blockchain connectivity, and consider extending audit logging around administrative actions to meet governance requirements.

[No sources needed since this section summarizes without analyzing specific files]