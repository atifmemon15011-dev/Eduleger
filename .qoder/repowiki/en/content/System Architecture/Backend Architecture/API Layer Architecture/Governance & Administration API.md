# Governance & Administration API

<cite>
**Referenced Files in This Document**   
- [admin.py](file://backend/app/api/admin.py)
- [governance.py](file://backend/app/api/governance.py)
- [health.py](file://backend/app/api/health.py)
- [auth.py](file://backend/app/api/auth.py)
- [audit_trail.py](file://backend/app/services/audit_trail.py)
- [governance_service.py](file://backend/app/services/governance.py)
- [auth_service.py](file://backend/app/services/auth.py)
- [models_auth.py](file://backend/app/models/auth.py)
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
This document provides comprehensive API documentation for system administration and governance capabilities in the EduLedger backend. It focuses on:

- Institutional whitelist management used to gate privileged registrations.
- Role-based permission enforcement through JWT authentication.
- System bootstrap and governance root locking via an on-chain registry.
- Health monitoring endpoints for service and dependency status.
- Administrative operations such as device rebinding.
- Governance workflow mechanisms including multi-signature audit proposals.
- Audit logging and on-chain proposal tracking.
- Operational guidance for administrators, auditors, and operators.

The documentation is designed for both technical implementers and non-technical administrators who need to understand how administrative privileges are granted, how governance workflows operate, and how system health and maintenance tasks are exposed.

## Project Structure
The governance and administration features span several backend modules:

- API layer: Flask blueprints expose HTTP endpoints under `/api/v1`.
- Services layer: Blockchain clients, audit trail client, and authentication utilities.
- Models layer: User roles, institution whitelist, and profile entities.
- Seed scripts: Development utilities for demo data.

```mermaid
graph TB
Client["Client or Admin Tool"] --> API["Flask API Layer<br/>/api/v1/*"]
API --> AuthService["Authentication Service<br/>JWT + role checks"]
API --> GovernanceAPI["Governance API<br/>Bootstrap + Status"]
API --> AdminAPI["Admin API<br/>Device Rebind"]
API --> HealthAPI["Health API<br/>/health"]
GovernanceAPI --> GovernanceService["On-chain GovernanceRegistry Client"]
GovernanceAPI --> DB["Database"]
AdminAPI --> DB
HealthAPI --> Config["Application Configuration"]
GovernanceService --> Chain["Blockchain Node"]
```

**Diagram sources**
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [health.py:1-38](file://backend/app/api/health.py#L1-L38)
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [governance_service.py:1-182](file://backend/app/services/governance.py#L1-L182)

**Section sources**
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [health.py:1-38](file://backend/app/api/health.py#L1-L38)
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [governance_service.py:1-182](file://backend/app/services/governance.py#L1-L182)

## Core Components
This section summarizes the core administrative and governance components:

- **Institutional Whitelist**: A database table that stores official employee identifiers, names, departments, and institutional emails. It is used to verify HOD registration and supports controlled privilege escalation.
- **User Roles**: The system defines ADMIN, HOD, FACULTY, and STUDENT roles. Authentication returns a JWT containing the user’s role, which is enforced by route decorators.
- **Governance Bootstrap**: A one-time operation that locks the system root on-chain and creates the first System Admin account. It uses a shared bootstrap secret and an on-chain lock to prevent repeated bootstrapping.
- **Admin Operations**: Protected routes allow privileged users to perform administrative actions, such as force-rebinding a student device.
- **Health Monitoring**: A public endpoint reports service version, environment, timestamp, and configured dependencies without performing external network probes.
- **Audit Trail**: A blockchain-backed proposal system allows instructors to propose record changes and requires approvals from authorized roles before execution.

**Section sources**
- [models_auth.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [models_auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [health.py:1-38](file://backend/app/api/health.py#L1-L38)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

## Architecture Overview
The governance and administration architecture combines local application logic with on-chain state:

- **Local Identity and Roles**: Users are stored in the database with hashed passwords and roles. Registration validates institutional identity constraints.
- **JWT Authorization**: Login issues a time-limited token carrying the user ID and role. Route protection enforces required roles.
- **On-chain Governance Root**: The system root address is locked once on the GovernanceRegistry contract. Bootstrap requires a shared secret and valid configuration.
- **On-chain Audit Proposals**: Record changes are proposed and approved through the RecordAuditTrail contract using role-specific signers.
- **Health and Dependency Checks**: The health endpoint reads application configuration to report whether database, blockchain RPC, IPFS, and contracts are configured.

```mermaid
sequenceDiagram
participant Admin as "Administrator"
participant API as "Governance API"
participant Service as "Governance Service"
participant Chain as "GovernanceRegistry Contract"
participant DB as "Database"
Admin->>API : POST /api/v1/auth/bootstrap/admin
API->>API : Validate bootstrap secret and email domain
API->>Service : Check root_status()
Service->>Chain : isLocked(), rootAdmin()
Chain-->>Service : {locked, root_admin}
Service-->>API : {locked, root_admin}
alt Root not locked
API->>Service : lock_root(ADMIN_ROOT_ADDRESS)
Service->>Chain : lockRoot(address)
Chain-->>Service : receipt
Service-->>API : receipt
API->>DB : Create or reuse ADMIN user
DB-->>API : user
API-->>Admin : 201 with user and chain metadata
else Root already locked
API-->>Admin : 409 root_already_locked
end
```

**Diagram sources**
- [governance.py:72-201](file://backend/app/api/governance.py#L72-L201)
- [governance_service.py:93-182](file://backend/app/services/governance.py#L93-L182)

**Section sources**
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [governance_service.py:1-182](file://backend/app/services/governance.py#L1-L182)

## Detailed Component Analysis

### Institutional Whitelist Management
The institutional whitelist is the authoritative source for verifying privileged staff during registration. It contains:

- `employee_id`: Unique institutional identifier.
- `department`: Academic department.
- `name`: Official name.
- `email`: Institutional email address.

HOD registration validates the applicant against this list. If the combination of employee ID and email does not match a whitelist entry, registration is rejected.

```mermaid
flowchart TD
Start(["HOD Registration Request"]) --> ValidateFields["Validate Required Fields"]
ValidateFields --> LookupWhitelist["Lookup InstitutionWhitelist by employee_id and email"]
LookupWhitelist --> Found{"Whitelist Match?"}
Found --> |No| RejectNotWhitelisted["Return 403 not_whitelisted"]
Found --> |Yes| CheckExistingUser["Check if email already registered"]
CheckExistingUser --> Exists{"Email Already Registered?"}
Exists --> |Yes| RejectDuplicate["Return 409 email_already_registered"]
Exists --> |No| CreateUser["Create User(role=HOD)"]
CreateUser --> PinProfile["Pin Non-sensitive Profile Metadata"]
PinProfile --> Success["Return 201 with user and profile_cid"]
```

**Diagram sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [models_auth.py:43-68](file://backend/app/models/auth.py#L43-L68)

Administrative operations related to the whitelist include seeding demo entries for development. The seed script clears existing rows and inserts predefined HOD entries for testing.

**Section sources**
- [auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [models_auth.py:43-68](file://backend/app/models/auth.py#L43-L68)
- [seed_whitelist_demo.py:1-73](file://backend/seed_whitelist_demo.py#L1-L73)

### Role-Based Permission System
The permission system is built around:

- **Roles**: ADMIN, HOD, FACULTY, STUDENT.
- **JWT Claims**: The login response includes a token with `user_id` and `role`.
- **Route Protection**: The `require_auth` decorator validates tokens and optionally restricts access to specific roles.

Protected admin endpoints enforce role checks at the route level. For example, device rebinding requires either HOD or ADMIN roles.

```mermaid
classDiagram
class UserRole {
+ADMIN
+HOD
+FACULTY
+STUDENT
}
class User {
+id
+role
+email
+full_name
+department
+is_active
+to_dict()
}
class AuthDecorator {
+require_auth(roles)
+validate_token()
+check_role()
}
class AdminEndpoint {
+rebind_device()
}
UserRole <.. User : "role"
AuthDecorator --> AdminEndpoint : "enforces roles"
User --> AdminEndpoint : "authenticated context"
```

**Diagram sources**
- [models_auth.py:34-40](file://backend/app/models/auth.py#L34-L40)
- [models_auth.py:71-129](file://backend/app/models/auth.py#L71-L129)
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)

**Section sources**
- [auth_service.py:37-126](file://backend/app/services/auth.py#L37-L126)
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)
- [models_auth.py:34-40](file://backend/app/models/auth.py#L34-L40)
- [models_auth.py:71-129](file://backend/app/models/auth.py#L71-L129)

### System Bootstrap and Governance Root Locking
The governance bootstrap endpoint performs a one-time initialization:

1. Validates required fields: full name, email, password, and bootstrap secret.
2. Verifies the bootstrap secret matches the configured value.
3. Validates the email belongs to the expected institutional domain.
4. Prevents reusing an email belonging to a non-ADMIN user.
5. Reads on-chain root status to avoid unnecessary transactions.
6. Sends `lockRoot` on the GovernanceRegistry contract.
7. Creates or reuses the ADMIN user in the database.

```mermaid
sequenceDiagram
participant Client as "Bootstrap Caller"
participant API as "POST /api/v1/auth/bootstrap/admin"
participant Config as "Application Config"
participant Chain as "GovernanceRegistry"
participant DB as "Database"
Client->>API : {full_name, email, password, bootstrap_secret}
API->>Config : Read BOOTSTRAP_ADMIN_SECRET
API->>API : Validate fields and email domain
API->>Chain : root_status()
Chain-->>API : {locked, root_admin}
alt Not locked
API->>Chain : lockRoot(ADMIN_ROOT_ADDRESS)
Chain-->>API : receipt
API->>DB : Create or reuse ADMIN user
DB-->>API : user
API-->>Client : 201 with user and chain metadata
else Locked
API-->>Client : 409 root_already_locked
end
```

**Diagram sources**
- [governance.py:72-201](file://backend/app/api/governance.py#L72-L201)
- [governance_service.py:108-182](file://backend/app/services/governance.py#L108-L182)

**Section sources**
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [governance_service.py:1-182](file://backend/app/services/governance.py#L1-L182)

### Administrative Device Rebinding
The admin device rebinding endpoint allows privileged users to replace a student’s bound device. It:

- Requires HOD or ADMIN roles.
- Accepts `student_id` and `device_id`.
- Validates input types and presence.
- Ensures the target student exists.
- Ensures the new device is not already bound to another student.
- Clears the previous device secret when replacing the binding.
- Returns metadata about the previous device and whether the secret was cleared.

```mermaid
flowchart TD
Start(["POST /api/v1/admin/rebind-device"]) --> RequireAuth["Require HOD or ADMIN role"]
RequireAuth --> ParseBody["Parse student_id and device_id"]
ParseBody --> ValidateInput{"Valid Input?"}
ValidateInput --> |No| ErrorMissing["Return missing_fields error"]
ValidateInput --> |Yes| FindStudent["Find Student by student_id"]
FindStudent --> StudentFound{"Student Exists?"}
StudentFound --> |No| NotFound["Return 404 student_not_found"]
StudentFound --> |Yes| CheckDevice["Check if device_id is already taken"]
CheckDevice --> Taken{"Device Already Bound?"}
Taken --> |Yes| Conflict["Return 409 device_taken"]
Taken --> |No| UpdateBinding["Update device_id and clear device_secret"]
UpdateBinding --> Commit["Commit Transaction"]
Commit --> Response["Return updated student and metadata"]
```

**Diagram sources**
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)

**Section sources**
- [admin.py:18-69](file://backend/app/api/admin.py#L18-L69)

### Health Monitoring Endpoints
The health endpoint provides operational visibility:

- Reports service status, name, version, environment, and UTC timestamp.
- Reports configuration flags for database, blockchain RPC, IPFS, and contract addresses.
- Does not perform liveness probes; it only checks configuration values.

```mermaid
flowchart TD
Start(["GET /api/v1/health"]) --> ReadConfig["Read Application Config"]
ReadConfig --> BuildResponse["Build JSON Response"]
BuildResponse --> IncludeDeps["Include Database, RPC, IPFS, Contracts Flags"]
IncludeDeps --> Return["Return 200 with health object"]
```

**Diagram sources**
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)

**Section sources**
- [health.py:1-38](file://backend/app/api/health.py#L1-L38)

### Governance Workflow and Audit Logging
The audit trail service integrates with the RecordAuditTrail contract to support governance workflows:

- Instructors propose changes to records with field, old value, new value, and IPFS CID evidence.
- Authorized approvers (HOD or Exam Controller) approve proposals using role-specific signer keys.
- Approvals can auto-execute when the required signature threshold is reached.
- Proposal state is read directly from the contract, ensuring the blockchain is the source of truth.

```mermaid
sequenceDiagram
participant Instructor as "Instructor Signer"
participant AuditService as "AuditTrail Service"
participant Contract as "RecordAuditTrail Contract"
participant Approver as "HOD or Exam Controller Signer"
Instructor->>AuditService : proposeChange(student_id, field, old_value, new_value, ipfs_cid)
AuditService->>Contract : proposeChange(...)
Contract-->>AuditService : ProposalCreated event
AuditService-->>Instructor : proposal_id, transaction_hash, status
Approver->>AuditService : approve_proposal(proposal_id, role)
AuditService->>Contract : approve(proposal_id)
Contract-->>AuditService : RecordUpdated event (if executed)
AuditService-->>Approver : proposal_id, transaction_hash, status, signature_count
```

**Diagram sources**
- [audit_trail.py:252-332](file://backend/app/services/audit_trail.py#L252-L332)

**Section sources**
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)

### Administrative Privilege Escalation
Privilege escalation in this system is intentionally constrained:

- The first ADMIN account is created only through the bootstrap endpoint.
- Bootstrap requires a shared secret and succeeds only when the on-chain root is not yet locked.
- After bootstrap, the on-chain lock prevents further bootstrap attempts.
- Existing ADMIN accounts are reused rather than overwritten if the same email is provided again.
- Other privileged operations, such as device rebinding, require explicit role checks.

```mermaid
stateDiagram-v2
[*] --> Uninitialized
Uninitialized --> Bootstrapping : "bootstrap_secret valid"
Bootstrapping --> RootLocked : "lockRoot succeeds"
RootLocked --> AdminExists : "ADMIN user created or reused"
AdminExists --> [*]
Uninitialized --> Failed : "bootstrap_secret invalid"
Bootstrapping --> AlreadyLocked : "root already locked on-chain"
```

**Diagram sources**
- [governance.py:72-201](file://backend/app/api/governance.py#L72-L201)
- [governance_service.py:108-182](file://backend/app/services/governance.py#L108-L182)

**Section sources**
- [governance.py:72-201](file://backend/app/api/governance.py#L72-L201)
- [governance_service.py:108-182](file://backend/app/services/governance.py#L108-L182)

## Dependency Analysis
The governance and administration APIs depend on several internal and external components:

- **Flask Blueprint**: Routes are registered under `/api/v1`.
- **Authentication Service**: Provides password hashing, verification, and JWT route protection.
- **Database Models**: User roles, institution whitelist, and profiles.
- **Blockchain Clients**: GovernanceRegistry and RecordAuditTrail integration.
- **Configuration**: Environment variables control bootstrap secrets, RPC URLs, contract addresses, and feature flags.

```mermaid
graph LR
AdminAPI["Admin API"] --> AuthService["Auth Service"]
GovernanceAPI["Governance API"] --> AuthService
GovernanceAPI --> GovernanceService["Governance Service"]
GovernanceService --> Blockchain["Blockchain Node"]
AuditService["Audit Trail Service"] --> Blockchain
HealthAPI["Health API"] --> Config["Config"]
AuthAPI["Auth API"] --> Models["Models"]
AdminAPI --> Models
```

**Diagram sources**
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [health.py:1-38](file://backend/app/api/health.py#L1-L38)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [governance_service.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [models_auth.py:1-193](file://backend/app/models/auth.py#L1-L193)

**Section sources**
- [admin.py:1-70](file://backend/app/api/admin.py#L1-L70)
- [governance.py:1-201](file://backend/app/api/governance.py#L1-L201)
- [health.py:1-38](file://backend/app/api/health.py#L1-L38)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [auth_service.py:1-126](file://backend/app/services/auth.py#L1-L126)
- [governance_service.py:1-182](file://backend/app/services/governance.py#L1-L182)
- [audit_trail.py:1-332](file://backend/app/services/audit_trail.py#L1-L332)
- [models_auth.py:1-193](file://backend/app/models/auth.py#L1-L193)

## Performance Considerations
- **Health Endpoint**: Fast configuration check; no external network calls.
- **Bootstrap Endpoint**: Performs on-chain reads and possibly one write; avoid repeated calls after root is locked.
- **Audit Trail Calls**: Each proposal and approval involves blockchain transactions; batch operations should be minimized.
- **Device Rebinding**: Simple database update; ensure idempotency at the client level to avoid duplicate requests.
- **JWT Validation**: Lightweight per-request validation; consider caching token decoding where appropriate in higher-level services.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common administrative and governance issues include:

- **Bootstrap Secret Mismatch**: Ensure `BOOTSTRAP_ADMIN_SECRET` is set and matches the request payload.
- **Invalid Institutional Email Domain**: Confirm `INSTITUTION_EMAIL_DOMAIN` is configured and the email ends with the expected domain.
- **Root Already Locked**: If the GovernanceRegistry is already locked, bootstrap will return a conflict; do not retry bootstrap.
- **Blockchain Unavailable**: Health and governance endpoints may return errors if the Hardhat node or RPC URL is unreachable.
- **Insufficient Role**: Requests to protected endpoints must include a valid JWT with the required role.
- **Device Already Bound**: When rebinding devices, ensure the new device ID is not already associated with another student.
- **Audit Trail Errors**: Proposal creation or approval failures map to specific blockchain revert codes; inspect the returned error code and message.

**Section sources**
- [governance.py:95-201](file://backend/app/api/governance.py#L95-L201)
- [health.py:11-37](file://backend/app/api/health.py#L11-L37)
- [admin.py:29-69](file://backend/app/api/admin.py#L29-L69)
- [audit_trail.py:118-201](file://backend/app/services/audit_trail.py#L118-L201)

## Conclusion
The EduLedger governance and administration API provides a secure, role-based foundation for institutional system management. It combines local identity and permissions with on-chain governance and audit trails to ensure accountability and immutability where appropriate. Administrators should use the bootstrap endpoint carefully, maintain correct configuration, and rely on health and audit endpoints for operational visibility. Governance workflows should be treated as multi-step processes involving both local authorization and blockchain confirmation.

[No sources needed since this section summarizes without analyzing specific files]