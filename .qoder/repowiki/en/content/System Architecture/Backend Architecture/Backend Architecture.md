# Backend Architecture

<cite>
**Referenced Files in This Document**
- [app/__init__.py](file://backend/app/__init__.py)
- [app/config.py](file://backend/app/config.py)
- [app/extensions.py](file://backend/app/extensions.py)
- [run.py](file://backend/run.py)
- [app/scheduler.py](file://backend/app/scheduler.py)
- [app/sockets.py](file://backend/app/sockets.py)
- [app/api/__init__.py](file://backend/app/api/__init__.py)
- [app/api/auth.py](file://backend/app/api/auth.py)
- [app/api/sessions.py](file://backend/app/api/sessions.py)
- [app/api/errors.py](file://backend/app/api/errors.py)
- [app/models/__init__.py](file://backend/app/models/__init__.py)
- [app/services/__init__.py](file://backend/app/services/__init__.py)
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
This document explains the backend architecture of the EduLedger Flask application with a focus on:
- Application factory design and environment-based configuration
- Modular API structure using versioned blueprints
- Service layer organization for business logic, blockchain, IPFS, and identity features
- Database abstraction through SQLAlchemy ORM
- Background job scheduling with APScheduler
- WebSocket integration for live attendance
- Error handling, middleware-like decorators, and deployment considerations

The goal is to make the system understandable for both developers and stakeholders while preserving precise references to the source code.

## Project Structure
The backend lives under `backend/app` and follows a layered layout:
- `app/__init__.py`: Flask application factory that wires configuration, extensions, models, blueprints, sockets, and scheduler.
- `app/config.py`: Environment-driven configuration profiles (development, testing, production).
- `app/extensions.py`: Shared extension instances (`db`, `socketio`) to avoid circular imports.
- `app/api/`: Versioned REST endpoints grouped by feature.
- `app/models/`: SQLAlchemy ORM models.
- `app/services/`: Domain services encapsulating business logic, external integrations, and cross-cutting operations.
- `app/scheduler.py`: APScheduler jobs for nonce rotation, workload auto-flagging, and timetable occurrence generation.
- `app/sockets.py`: Socket.IO handlers for live attendance events.
- `run.py`: Development entry point running the app with WebSocket support.

```mermaid
graph TB
Run["run.py<br/>Development entry"] --> Factory["app/__init__.py<br/>create_app()"]
Factory --> Config["app/config.py<br/>Profiles"]
Factory --> Extensions["app/extensions.py<br/>db, socketio"]
Factory --> Models["app/models/__init__.py<br/>ORM models"]
Factory --> Blueprints["app/api/__init__.py<br/>api_v1 blueprint"]
Factory --> Sockets["app/sockets.py<br/>WebSocket handlers"]
Factory --> Scheduler["app/scheduler.py<br/>APScheduler jobs"]
Blueprints --> AuthAPI["app/api/auth.py"]
Blueprints --> SessionsAPI["app/api/sessions.py"]
Blueprints --> Errors["app/api/errors.py"]
Services["app/services/__init__.py<br/>Domain services"] --> AuthAPI
Services --> SessionsAPI
```

**Diagram sources**
- [run.py:1-31](file://backend/run.py#L1-L31)
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/config.py:23-194](file://backend/app/config.py#L23-L194)
- [app/extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [app/api/__init__.py:9-13](file://backend/app/api/__init__.py#L9-L13)
- [app/sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [app/scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [app/api/auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [app/api/sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [app/models/__init__.py:1-24](file://backend/app/models/__init__.py#L1-L24)
- [app/services/__init__.py:1-17](file://backend/app/services/__init__.py#L1-L17)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [run.py:1-31](file://backend/run.py#L1-L31)

## Core Components
- Application factory: Builds the Flask app, loads configuration, initializes CORS, database, blueprints, WebSocket, and background scheduler. It also ensures model registration before schema creation.
- Configuration management: Centralized environment variables with base and profile classes; supports development, testing, and production modes.
- Extension initialization: Shared `db` and `socketio` objects are created once and initialized in the factory to prevent circular imports.
- Modular API: A single versioned blueprint mounts feature modules; each module registers routes and uses shared error helpers and auth decorators.
- Service layer: Business logic is extracted into reusable services such as authentication, attendance codes, live attendance, blockchain clients, IPFS upload, and timetable utilities.
- Database abstraction: SQLAlchemy ORM models are imported via a central package so migrations and schema creation can discover them.
- Background jobs: APScheduler runs periodic tasks for nonce rotation, workload auto-flagging, and timetable occurrence generation.
- WebSocket integration: Socket.IO provides real-time session updates with JWT-based connection validation and role-based room access.

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/config.py:23-194](file://backend/app/config.py#L23-L194)
- [app/extensions.py:1-18](file://backend/app/extensions.py#L1-L18)
- [app/api/__init__.py:1-13](file://backend/app/api/__init__.py#L1-L13)
- [app/services/__init__.py:1-17](file://backend/app/services/__init__.py#L1-L17)
- [app/models/__init__.py:1-24](file://backend/app/models/__init__.py#L1-L24)
- [app/scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)
- [app/sockets.py:1-22](file://backend/app/sockets.py#L1-L22)

## Architecture Overview
The backend follows a layered architecture:
- Entry point starts the app with WebSocket support.
- The factory configures the app and wires components.
- REST endpoints delegate to services for domain logic.
- Services interact with the database via SQLAlchemy and optional external systems (blockchain, IPFS).
- Background jobs run independently but share the same app context and configuration.
- WebSocket handlers provide real-time updates for live sessions.

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant Run as "run.py"
participant App as "app/__init__.py"
participant DB as "SQLAlchemy db"
participant API as "Flask Blueprints"
participant WS as "Socket.IO"
participant Jobs as "APScheduler"
Dev->>Run : Start server
Run->>App : create_app()
App->>App : Load config profiles
App->>DB : init_app(app), create_all()
App->>API : Register api_v1 blueprint
App->>WS : init_app(app, message_queue=REDIS_URL)
App->>Jobs : init_scheduler(app)
Note over App,DB : Models imported to register tables
Note over WS,Jobs : Redis URL enables multi-process event sharing
```

**Diagram sources**
- [run.py:13-30](file://backend/run.py#L13-L30)
- [app/__init__.py:32-84](file://backend/app/__init__.py#L32-L84)
- [app/extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [app/sockets.py:74-88](file://backend/app/sockets.py#L74-L88)

## Detailed Component Analysis

### Application Factory Pattern
The factory builds a fully configured Flask instance:
- Loads the correct configuration class based on `FLASK_CONFIG`.
- Enables CORS with configured origins.
- Initializes SQLAlchemy with the database URL from configuration.
- Imports models to ensure table discovery.
- Registers the versioned API blueprint.
- Initializes Socket.IO with an optional Redis message queue.
- Starts the APScheduler with configured intervals.

```mermaid
flowchart TD
Start(["create_app"]) --> LoadConfig["Load config class from CONFIG_BY_NAME"]
LoadConfig --> SetEnv["Set app.config['ENVIRONMENT']"]
SetEnv --> InitCORS["Initialize CORS"]
InitCORS --> InitDB["Configure SQLALCHEMY_* and init db"]
InitDB --> ImportModels["Import models package"]
ImportModels --> CreateTables["create_all() + seed periods"]
CreateTables --> RegisterBlueprints["Register api_v1 blueprint"]
RegisterBlueprints --> InitSockets["Init Socket.IO with REDIS_URL"]
InitSockets --> ImportSockets["Import sockets module"]
ImportSockets --> InitScheduler["init_scheduler(app)"]
InitScheduler --> ReturnApp["Return Flask app"]
```

**Diagram sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

### Configuration Management System
Configuration is environment-driven:
- Base settings define defaults for secrets, database URLs, Redis, attendance rotation windows, timezone, thresholds, blockchain signer keys, contract artifacts, governance settings, IPFS endpoints, JWT options, SMTP, and CORS.
- Profiles extend base settings for development, testing, and production.
- `.env` is loaded automatically at import time.

Key aspects:
- All values come from environment variables, enabling consistent local and deployment behavior.
- Testing profile disables the scheduler and uses an in-memory SQLite database.
- Production profile disables debug mode.

**Section sources**
- [app/config.py:1-194](file://backend/app/config.py#L1-L194)

### Extension Initialization and Dependency Injection
Extensions are defined in a dedicated module:
- `db` and `socketio` are instantiated once and initialized in the factory.
- Using `async_mode="threading"` avoids monkey-patching issues with other libraries like psycopg2 and web3.
- This pattern prevents circular imports between models, blueprints, and socket handlers.

**Section sources**
- [app/extensions.py:1-18](file://backend/app/extensions.py#L1-L18)
- [app/__init__.py:46-78](file://backend/app/__init__.py#L46-L78)

### Modular API Structure
The API is organized around a versioned blueprint:
- `api_v1` is mounted at `/api/v1`.
- Feature modules (auth, sessions, faculty, governance, grades, health, ipfs, records, students, timetable, admin, attendance exports, attendance portal) are imported to register their routes.
- Endpoints use shared error helpers and authentication decorators.

Example endpoint organization:
- Authentication endpoints handle registration, login, and current user retrieval.
- Attendance session endpoints manage starting, QR polling, ending, and attendee listing.

**Section sources**
- [app/api/__init__.py:1-13](file://backend/app/api/__init__.py#L1-L13)
- [app/api/auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [app/api/sessions.py:1-16](file://backend/app/api/sessions.py#L1-L16)

### Service Layer Organization
Services encapsulate domain logic and external integrations:
- Authentication service provides password hashing, verification, and authorization decorators.
- Attendance code service generates rolling numeric codes and enforces brute-force protection.
- Live attendance service tracks check-ins and conductor identity.
- Workload service interacts with the blockchain ledger for faculty workload outcomes.
- Profile metadata service pins non-sensitive registration documents to IPFS.
- Timetable service manages schedule gates and occurrence generation.

This separation keeps API handlers focused on request/response concerns while business rules remain testable and reusable.

**Section sources**
- [app/services/__init__.py:1-17](file://backend/app/services/__init__.py#L1-L17)
- [app/api/auth.py:24-38](file://backend/app/api/auth.py#L24-L38)
- [app/api/sessions.py:25-35](file://backend/app/api/sessions.py#L25-L35)

### Database Abstraction Layer (SQLAlchemy ORM)
Models are centralized:
- Importing the models package registers all ORM classes with SQLAlchemy.
- The factory calls `create_all()` to ensure tables exist.
- Key entities include users, roles, profiles, attendance sessions, check-ins, scheduled classes, session logs, workloads, terms, sections, rooms, and timetable slots.

```mermaid
classDiagram
class User {
+id
+email
+role
+password_hash
+full_name
+department
+is_active
+profile_cid
}
class FacultyProfile {
+user_id
+employee_id
+profileCid
}
class StudentProfile {
+user_id
+roll_number
+batch
+programme
+profileCid
}
class AttendanceSession {
+id
+class_id
+current_nonce
+nonce_expires_at
+is_active
+ended_at
}
class ScheduledClass {
+id
+professor_id
+start_time
+end_time
}
class SessionLog {
+class_id
+status
+professor_id
+conducted_by
+timestamp
+onchain_tx_hash
}
User "1" --> "1" FacultyProfile : "optional"
User "1" --> "1" StudentProfile : "optional"
AttendanceSession "many" --> "1" ScheduledClass : "belongs_to"
SessionLog "many" --> "1" ScheduledClass : "belongs_to"
```

**Diagram sources**
- [app/models/__init__.py:7-23](file://backend/app/models/__init__.py#L7-L23)

**Section sources**
- [app/models/__init__.py:1-54](file://backend/app/models/__init__.py#L1-L54)
- [app/__init__.py:46-61](file://backend/app/__init__.py#L46-L61)

### Background Job Scheduling (APScheduler)
Three primary jobs run in a single process-local scheduler:
- Rotate expired nonces: Refreshes active sessions whose nonce TTL has passed.
- Flag un-conducted classes: Auto-flags overdue classes on-chain and resolves started classes from attendance evidence.
- Generate occurrences: Fills the active term’s rolling future horizon without chain writes.

```mermaid
flowchart TD
Start(["init_scheduler"]) --> CheckEnabled{"SCHEDULER_ENABLED?"}
CheckEnabled --> |No| ExitNoop["Return None"]
CheckEnabled --> |Yes| CreateScheduler["Create BackgroundScheduler"]
CreateScheduler --> AddRotate["Add rotate_expired_nonces (interval)"]
CreateScheduler --> AddAutoFlag["Add flag_unconducted_classes (interval)"]
CreateScheduler --> AddOccurrences["Add generate_occurrences (cron daily 00:05)"]
AddOccurrences --> InitialFill["Run initial fill"]
InitialFill --> StartJobs["scheduler.start()"]
StartJobs --> AtExit["Register shutdown hook"]
AtExit --> Done(["Jobs running"])
```

**Diagram sources**
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [app/scheduler.py:1-324](file://backend/app/scheduler.py#L1-L324)

### WebSocket Integration for Real-Time Features
Live attendance uses Socket.IO:
- Connections require a valid JWT in the handshake payload.
- Each session has a dedicated room named `session:<id>`.
- Only the session conductor or observer roles (HOD, ADMIN) can join.
- Events include student check-ins and session end notifications.
- Emission failures are swallowed to avoid impacting core attendance flows.

```mermaid
sequenceDiagram
participant Client as "Instructor Panel"
participant WS as "Socket.IO Server"
participant Auth as "JWT Decoder"
participant DB as "AttendanceSession"
participant Room as "Room Manager"
Client->>WS : connect(auth={token})
WS->>Auth : decode(token)
Auth-->>WS : claims or None
alt Valid token
WS->>Client : accept
Client->>WS : join_session({session_id})
WS->>DB : get(session_id)
DB-->>WS : session or None
alt Session exists and role allowed
WS->>Room : join_room("session : <id>")
WS-->>Client : joined({count, is_active})
else Role not allowed
WS-->>Client : join_error(...)
end
else Invalid token
WS-->>Client : refuse
end
```

**Diagram sources**
- [app/sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [app/sockets.py:98-143](file://backend/app/sockets.py#L98-L143)

**Section sources**
- [app/sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

### Practical Examples of Endpoint Organization
Authentication endpoints:
- Registration endpoints for HOD, faculty, and student (including directory-gated flow).
- Login endpoint issuing JWTs.
- Current user retrieval protected by an auth decorator.

Attendance session endpoints:
- Start session for a class after schedule gate checks.
- QR polling endpoint returning a rotating nonce and numeric code.
- End session endpoint closing the session, emitting a WebSocket event, and resolving workload outcome.
- Attendees listing endpoint for conductors and observers.

Error handling:
- A shared helper returns structured JSON errors with machine-readable codes and human-readable messages.

```mermaid
flowchart TD
Request["HTTP Request"] --> Validate["Validate body and params"]
Validate --> AuthCheck{"Authenticated and authorized?"}
AuthCheck --> |No| ErrAuth["api_error(check='auth'/'request', code, message)"]
AuthCheck --> |Yes| Business["Call service layer"]
Business --> Success["JSON response"]
Business --> ErrService["api_error(check='business', code, message)"]
```

**Diagram sources**
- [app/api/auth.py:78-158](file://backend/app/api/auth.py#L78-L158)
- [app/api/auth.py:390-433](file://backend/app/api/auth.py#L390-L433)
- [app/api/sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [app/api/sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [app/api/sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [app/api/errors.py:12-14](file://backend/app/api/errors.py#L12-L14)

**Section sources**
- [app/api/auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [app/api/sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)

### Middleware Implementation Patterns
While there is no explicit global middleware pipeline shown, the codebase implements middleware-like patterns:
- Decorator-based authorization: Endpoints use `require_auth` to enforce role checks.
- Connection-level authentication: Socket.IO `connect` handler validates JWTs before allowing any event processing.
- Request validation helpers: Endpoints validate inputs early and return structured errors.

These patterns keep cross-cutting concerns close to the boundary where they apply, simplifying testing and debugging.

**Section sources**
- [app/api/auth.py:436-472](file://backend/app/api/auth.py#L436-L472)
- [app/sockets.py:74-88](file://backend/app/sockets.py#L74-L88)

## Dependency Analysis
The backend exhibits clear separation of concerns:
- The factory depends on configuration, extensions, models, blueprints, sockets, and scheduler.
- API modules depend on services and shared error helpers.
- Services depend on models and external integrations (blockchain, IPFS).
- WebSocket handlers depend on models and services for live attendance state.

```mermaid
graph LR
Factory["app/__init__.py"] --> Config["app/config.py"]
Factory --> Extensions["app/extensions.py"]
Factory --> Models["app/models/__init__.py"]
Factory --> API["app/api/__init__.py"]
Factory --> Sockets["app/sockets.py"]
Factory --> Scheduler["app/scheduler.py"]
API --> Services["app/services/__init__.py"]
API --> Errors["app/api/errors.py"]
Sockets --> Services
Scheduler --> Services
```

**Diagram sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/api/__init__.py:9-13](file://backend/app/api/__init__.py#L9-L13)
- [app/services/__init__.py:1-17](file://backend/app/services/__init__.py#L1-L17)
- [app/sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [app/scheduler.py:1-35](file://backend/app/scheduler.py#L1-L35)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/api/__init__.py:1-13](file://backend/app/api/__init__.py#L1-L13)
- [app/services/__init__.py:1-17](file://backend/app/services/__init__.py#L1-L17)

## Performance Considerations
- Use a production WSGI server with WebSocket support instead of the dev server. The development entry point explicitly notes this and shows a Gunicorn command example.
- Disable the reloader in development to avoid multiple scheduler processes.
- Configure Redis when scaling horizontally so Socket.IO events are broadcast across worker processes.
- Keep background jobs idempotent; nonce rotation only touches expired nonces, and auto-flagging skips already anchored classes.
- Avoid caching sensitive or rapidly changing data; QR responses disable caching to always reflect the latest nonce.
- Tune rotation intervals and thresholds via configuration to balance freshness and load.

**Section sources**
- [run.py:1-31](file://backend/run.py#L1-L31)
- [app/__init__.py:68-75](file://backend/app/__init__.py#L68-L75)
- [app/scheduler.py:57-85](file://backend/app/scheduler.py#L57-L85)
- [app/scheduler.py:156-251](file://backend/app/scheduler.py#L156-L251)
- [app/api/sessions.py:149-152](file://backend/app/api/sessions.py#L149-L152)

## Troubleshooting Guide
Common issues and strategies:
- Unknown configuration name: The factory raises a clear error listing expected config names.
- Missing or invalid credentials: Authentication endpoints return structured errors indicating missing fields or invalid credentials.
- Directory registration conflicts: Registration flows return specific error codes for missing rows, already claimed entries, section mismatches, and master data conflicts.
- Blockchain write failures: Background jobs log warnings and skip problematic classes, retrying on subsequent ticks.
- WebSocket emit failures: Emit helpers swallow exceptions and log details without failing the underlying attendance operation.

Recommended steps:
- Verify environment variables and `.env` contents.
- Ensure Redis is reachable if using horizontal scaling.
- Check scheduler logs for nonce rotation and auto-flagging outcomes.
- Inspect structured error responses for `check`, `error`, and `message` fields.

**Section sources**
- [app/__init__.py:34-39](file://backend/app/__init__.py#L34-L39)
- [app/api/auth.py:408-433](file://backend/app/api/auth.py#L408-L433)
- [app/api/auth.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [app/scheduler.py:203-251](file://backend/app/scheduler.py#L203-L251)
- [app/sockets.py:156-166](file://backend/app/sockets.py#L156-L166)

## Conclusion
The EduLedger backend employs a clean, modular Flask architecture:
- An application factory centralizes setup and wiring.
- Environment-driven configuration supports multiple deployment profiles.
- A versioned API organizes endpoints by feature, delegating to a robust service layer.
- SQLAlchemy models provide a clear database abstraction.
- APScheduler handles critical background tasks reliably.
- Socket.IO delivers real-time updates for live attendance.
- Structured error handling and middleware-like decorators improve reliability and developer experience.

For scalability, deploy behind a production WSGI server, enable Redis for multi-process WebSocket broadcasting, and tune scheduler intervals and thresholds according to workload characteristics.