# Application Factory & Configuration

<cite>
**Referenced Files in This Document**
- [run.py](file://backend/run.py)
- [app/__init__.py](file://backend/app/__init__.py)
- [app/config.py](file://backend/app/config.py)
- [app/extensions.py](file://backend/app/extensions.py)
- [app/scheduler.py](file://backend/app/scheduler.py)
- [app/sockets.py](file://backend/app/sockets.py)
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
10. [Appendices](#appendices)

## Introduction
This document explains the Flask application factory and configuration system used by the backend. It covers how the application is created, how environment-based profiles are selected, how extensions and background jobs are registered, and how sensitive settings are managed through environment variables. It also provides practical guidance for creating custom configurations, validating settings, and handling deployment-specific concerns such as security and performance.

## Project Structure
The relevant backend code for application creation and configuration lives under `backend/app`, with a development entry point at `backend/run.py`. The key files are:

- `backend/run.py`: Development entry point that loads the app and starts the server with WebSocket support.
- `backend/app/__init__.py`: Flask application factory that builds, configures, and wires the app.
- `backend/app/config.py`: Environment-driven configuration classes and profile registry.
- `backend/app/extensions.py`: Shared extension instances (`db`, `socketio`) to avoid circular imports.
- `backend/app/scheduler.py`: Background job initialization and logic.
- `backend/app/sockets.py`: WebSocket handlers for live attendance.

```mermaid
graph TB
Run["Development Entry Point<br/>backend/run.py"] --> Factory["Application Factory<br/>backend/app/__init__.py"]
Factory --> Config["Configuration Profiles<br/>backend/app/config.py"]
Factory --> Extensions["Shared Extensions<br/>backend/app/extensions.py"]
Factory --> Scheduler["Background Scheduler<br/>backend/app/scheduler.py"]
Factory --> Sockets["WebSocket Handlers<br/>backend/app/sockets.py"]
```

**Diagram sources**
- [run.py:13-30](file://backend/run.py#L13-L30)
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/config.py:176-194](file://backend/app/config.py#L176-L194)
- [app/extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [app/sockets.py:74-88](file://backend/app/sockets.py#L74-L88)

**Section sources**
- [run.py:1-31](file://backend/run.py#L1-L31)
- [app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)
- [app/config.py:1-195](file://backend/app/config.py#L1-L195)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [app/scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [app/sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

## Core Components
- Application factory: Creates a configured Flask instance, selects a configuration profile, registers CORS, initializes database and SocketIO, imports blueprints and socket handlers, and starts background jobs.
- Configuration profiles: A base configuration class defines all settings sourced from environment variables; development, testing, and production subclasses adjust behavior.
- Extension management: Shared extension instances are imported by other modules to avoid circular imports; they are initialized inside the factory where configuration is available.
- Background scheduler: APScheduler manages periodic tasks like nonce rotation, workload auto-flagging, and timetable occurrence generation.
- WebSocket layer: Live attendance uses Socket.IO with JWT-based authentication and role-based room access.

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)
- [app/config.py:23-194](file://backend/app/config.py#L23-L194)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [app/sockets.py:74-167](file://backend/app/sockets.py#L74-L167)

## Architecture Overview
The runtime sequence begins with the development entry point, which calls the factory to build the app. The factory resolves the configuration profile, applies it, sets up CORS, initializes SQLAlchemy and SocketIO, imports models and API blueprints, registers Socket.IO handlers, and starts the scheduler.

```mermaid
sequenceDiagram
participant Dev as "Dev Server"
participant Run as "run.py"
participant Factory as "create_app()"
participant Config as "config.py"
participant Ext as "extensions.py"
participant DB as "SQLAlchemy"
participant WS as "SocketIO"
participant Sched as "scheduler.py"
Dev->>Run : Start process
Run->>Factory : create_app()
Factory->>Config : Resolve FLASK_CONFIG and load profile
Factory->>Ext : Initialize db and socketio
Factory->>DB : create_all() (if enabled)
Factory->>WS : init_app(message_queue, cors_allowed_origins)
Factory->>Sched : init_scheduler(app)
Run-->>Dev : socketio.run(host, port, debug)
```

**Diagram sources**
- [run.py:13-30](file://backend/run.py#L13-L30)
- [app/__init__.py:32-84](file://backend/app/__init__.py#L32-L84)
- [app/config.py:176-194](file://backend/app/config.py#L176-L194)
- [app/extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

## Detailed Component Analysis

### Application Factory (`create_app`)
Responsibilities:
- Create the Flask instance.
- Select configuration profile via parameter or `FLASK_CONFIG` environment variable.
- Apply configuration and set `ENVIRONMENT`.
- Configure CORS using `CORS_ORIGINS`.
- Initialize SQLAlchemy with `DB_URL` and disable modification tracking.
- Import models to register them for schema creation.
- Optionally create tables and seed periods.
- Register REST API blueprint.
- Initialize Socket.IO with Redis message queue when available.
- Import socket handlers to register event routes.
- Initialize background scheduler.

Key behaviors:
- Unknown configuration names raise an error with allowed values.
- Database initialization can be disabled for read-only tools.
- Socket.IO uses threading mode and shares events across processes via Redis when `REDIS_URL` is set.

```mermaid
flowchart TD
Start(["create_app"]) --> CreateFlask["Create Flask instance"]
CreateFlask --> LoadConfig["Load profile from FLASK_CONFIG or argument"]
LoadConfig --> ValidateProfile{"Profile exists?"}
ValidateProfile --> |No| RaiseError["Raise ValueError with allowed profiles"]
ValidateProfile --> |Yes| ApplyConfig["Apply config and set ENVIRONMENT"]
ApplyConfig --> SetupCORS["Configure CORS origins"]
SetupCORS --> InitDB["Set SQLALCHEMY_DATABASE_URI and init db"]
InitDB --> ImportModels["Import models (register schemas)"]
ImportModels --> MaybeSeed{"initialise_database?"}
MaybeSeed --> |Yes| SeedDB["create_all() + seed_periods()"]
MaybeSeed --> |No| SkipSeed["Skip DB seeding"]
SeedDB --> RegisterAPI["Register API blueprint"]
SkipSeed --> RegisterAPI
RegisterAPI --> InitWS["Init Socket.IO with message queue and CORS"]
InitWS --> ImportSockets["Import sockets (register handlers)"]
ImportSockets --> InitScheduler["init_scheduler(app)"]
InitScheduler --> ReturnApp["Return configured Flask app"]
```

**Diagram sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

**Section sources**
- [app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

### Configuration Profiles and Hierarchy
Profiles:
- BaseConfig: Defines all settings sourced from environment variables, including secrets, database URL, Redis URL, attendance session parameters, blockchain signer keys, contract addresses, IPFS endpoints, JWT settings, SMTP settings, and CORS origins.
- DevelopmentConfig: Enables debug mode.
- TestingConfig: Enables testing mode, disables scheduler, and uses an in-memory SQLite database.
- ProductionConfig: Disables debug mode.

Environment variable handling:
- dotenv loads `backend/.env` on import so local secrets are available without changing code.
- `_env_list` parses comma-separated lists for multi-value settings like `CORS_ORIGINS`.
- Boolean-like strings are normalized for flags such as `SCHEDULER_ENABLED`, `SMTP_USE_TLS`, and `GRANDFATHER_OPEN_REGISTRATION`.

Configuration hierarchy:
- Settings are defined once in `BaseConfig` and inherited by each profile.
- Profile-specific overrides exist for `DEBUG`, `TESTING`, `SCHEDULER_ENABLED`, and `DB_URL`.
- The factory maps profile names to classes via `CONFIG_BY_NAME`.

Secret management:
- Secrets such as `SECRET_KEY`, `JWT_SECRET`, blockchain private keys, and bootstrap admin secret are loaded from environment variables.
- Some defaults are present only for local demo/testing and should not be used in production.

Validation and safety:
- Unknown profile names cause explicit errors listing allowed profiles.
- Missing required secrets (e.g., bootstrap admin secret) intentionally disable risky routes rather than proceeding insecurely.

```mermaid
classDiagram
class BaseConfig {
+string SECRET_KEY
+string JWT_SECRET
+string DB_URL
+string REDIS_URL
+int ATTENDANCE_ROTATION_SECONDS
+bool SCHEDULER_ENABLED
+dict CONTRACT_ADDRESSES
+list CORS_ORIGINS
}
class DevelopmentConfig {
+bool DEBUG = True
}
class TestingConfig {
+bool TESTING = True
+bool SCHEDULER_ENABLED = False
+string DB_URL = " : memory : "
}
class ProductionConfig {
+bool DEBUG = False
}
BaseConfig <|-- DevelopmentConfig
BaseConfig <|-- TestingConfig
BaseConfig <|-- ProductionConfig
```

**Diagram sources**
- [app/config.py:23-194](file://backend/app/config.py#L23-L194)

**Section sources**
- [app/config.py:1-195](file://backend/app/config.py#L1-L195)

### Dependency Injection Patterns
Extension instances:
- `db` and `socketio` are created in `app/extensions.py` and imported wherever needed.
- This avoids circular imports between models, blueprints, and socket handlers.
- The factory initializes these extensions with the app context and configuration.

Service-level injection:
- Background jobs receive the Flask app instance explicitly, allowing tests to pass mock apps or override configuration in-process.
- Socket handlers use `current_app.config` to access runtime configuration securely within request scope.

```mermaid
graph LR
Ext["extensions.py<br/>db, socketio"] --> Models["models/*"]
Ext --> Blueprints["api/*"]
Ext --> Sockets["sockets.py"]
Factory["__init__.py<br/>create_app"] --> Ext
Factory --> Jobs["scheduler.py<br/>init_scheduler(app)"]
```

**Diagram sources**
- [app/extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [app/__init__.py:46-84](file://backend/app/__init__.py#L46-L84)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [app/__init__.py:46-84](file://backend/app/__init__.py#L46-L84)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

### Main Entry Point and App Initialization Sequence
Entry point:
- `run.py` imports `create_app`, builds the app, and starts the server with `socketio.run`.
- It reads `PORT` from environment variables and passes `debug` from the app’s debug flag.
- The reloader is disabled to prevent duplicate scheduler instances.

Initialization sequence:
- Factory resolves configuration, applies it, sets environment, configures CORS, initializes database and Socket.IO, imports models and API blueprints, registers socket handlers, and starts the scheduler.

```mermaid
sequenceDiagram
participant CLI as "Terminal"
participant Run as "run.py"
participant Factory as "create_app()"
participant Server as "socketio.run"
CLI->>Run : python run.py
Run->>Factory : create_app()
Factory-->>Run : Flask app
Run->>Server : start dev server with host/port/debug
```

**Diagram sources**
- [run.py:13-30](file://backend/run.py#L13-L30)
- [app/__init__.py:32-84](file://backend/app/__init__.py#L32-L84)

**Section sources**
- [run.py:1-31](file://backend/run.py#L1-L31)
- [app/__init__.py:32-84](file://backend/app/__init__.py#L32-L84)

### Extension Registration
Database:
- `SQLALCHEMY_DATABASE_URI` is derived from `DB_URL`.
- Modification tracking is disabled.
- Tables are created if initialization is enabled.

WebSocket:
- Socket.IO is initialized with threading mode and optional Redis message queue based on `REDIS_URL`.
- CORS origins are passed to allow browser clients from configured origins.

Background jobs:
- Scheduler is started once per process unless disabled by `SCHEDULER_ENABLED`.
- Jobs include nonce rotation, unconducted class auto-flagging, and timetable occurrence generation.

```mermaid
flowchart TD
RegStart["Extension Registration"] --> DBInit["Initialize SQLAlchemy with DB_URL"]
DBInit --> WSInit["Initialize Socket.IO with message_queue and CORS"]
WSInit --> JobInit["Initialize APScheduler jobs"]
JobInit --> Ready["App ready"]
```

**Diagram sources**
- [app/__init__.py:46-84](file://backend/app/__init__.py#L46-L84)
- [app/extensions.py:14-18](file://backend/app/extensions.py#L14-L18)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [app/__init__.py:46-84](file://backend/app/__init__.py#L46-L84)
- [app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

### Practical Examples

#### Creating Custom Configurations
- Add a new configuration class inheriting from `BaseConfig` to override specific settings.
- Register the new profile in `CONFIG_BY_NAME` with a unique name.
- Select the profile via `FLASK_CONFIG` or by passing the name to `create_app`.

Considerations:
- Keep secrets out of code; always source them from environment variables.
- Use profile-specific overrides for things like `DEBUG`, `TESTING`, and `DB_URL`.

**Section sources**
- [app/config.py:176-194](file://backend/app/config.py#L176-L194)
- [app/__init__.py:34-42](file://backend/app/__init__.py#L34-L42)

#### Managing Environment-Specific Settings
- Local development: Set `FLASK_CONFIG=development`; ensure `.env` contains local secrets and endpoints.
- Testing: Set `FLASK_CONFIG=testing`; in-memory DB and disabled scheduler simplify test runs.
- Production: Set `FLASK_CONFIG=production`; provide secure secrets and external services (Redis, IPFS, blockchain RPC).

**Section sources**
- [app/config.py:176-194](file://backend/app/config.py#L176-L194)
- [app/__init__.py:34-42](file://backend/app/__init__.py#L34-L42)

#### Implementing Configuration Validation
- Rely on explicit errors for unknown profiles to catch misconfiguration early.
- For critical secrets, validate presence at startup and fail fast if missing.
- Normalize boolean-like environment variables consistently.

**Section sources**
- [app/__init__.py:34-42](file://backend/app/__init__.py#L34-L42)
- [app/config.py:18-20](file://backend/app/config.py#L18-L20)

### Security Considerations for Sensitive Data
- Never commit secrets; use environment variables for `SECRET_KEY`, `JWT_SECRET`, blockchain private keys, SMTP credentials, and bootstrap admin secret.
- Avoid exposing debug mode in production.
- Restrict CORS origins to trusted domains.
- Ensure Redis is secured and only accessible from trusted hosts.
- Use strong, unique secrets for JWT signing and blockchain signers.

**Section sources**
- [app/config.py:27-170](file://backend/app/config.py#L27-L170)
- [app/__init__.py:44-44](file://backend/app/__init__.py#L44-L44)

### Deployment-Specific Optimizations
- Run behind a WSGI server with WebSocket support (e.g., Gunicorn with appropriate workers).
- Disable the dev reloader to avoid duplicate background jobs.
- Tune `ATTENDANCE_ROTATION_SECONDS` and `SCHEDULER_INTERVAL_SECONDS` for expected load.
- Enable Redis for horizontal scaling of live attendance events.
- Pin contract artifacts and RPC URLs for stable deployments.

**Section sources**
- [run.py:1-31](file://backend/run.py#L1-L31)
- [app/config.py:44-55](file://backend/app/config.py#L44-L55)
- [app/__init__.py:68-75](file://backend/app/__init__.py#L68-L75)

## Dependency Analysis
The factory depends on configuration, shared extensions, models, API blueprints, socket handlers, and the scheduler. The scheduler depends on models and services. The sockets module depends on extensions, models, and live attendance services.

```mermaid
graph TB
Factory["app/__init__.py"] --> Config["app/config.py"]
Factory --> Ext["app/extensions.py"]
Factory --> Models["app/models/*"]
Factory --> API["app/api/*"]
Factory --> Sockets["app/sockets.py"]
Factory --> Scheduler["app/scheduler.py"]
Scheduler --> Models
Scheduler --> Services["app/services/*"]
Sockets --> Ext
Sockets --> Models
Sockets --> Services
```

**Diagram sources**
- [app/__init__.py:46-84](file://backend/app/__init__.py#L46-L84)
- [app/scheduler.py:41-48](file://backend/app/scheduler.py#L41-L48)
- [app/sockets.py:24-34](file://backend/app/sockets.py#L24-L34)

**Section sources**
- [app/__init__.py:46-84](file://backend/app/__init__.py#L46-L84)
- [app/scheduler.py:41-48](file://backend/app/scheduler.py#L41-L48)
- [app/sockets.py:24-34](file://backend/app/sockets.py#L24-L34)

## Performance Considerations
- Threading mode for Socket.IO avoids monkey-patching and keeps standard library behavior intact for psycopg2, web3, and APScheduler.
- Redis-backed message queue enables multi-process scalability for live attendance events.
- Scheduler jobs are idempotent and resilient; failures are logged and retried on subsequent ticks.
- Disabling the scheduler in tests reduces overhead and allows direct invocation of job functions.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Unknown configuration profile: Ensure `FLASK_CONFIG` matches one of the registered profiles; check spelling and case.
- Database not initialized: Confirm `initialise_database=True` during app creation or pre-provision the schema.
- WebSocket connection refused: Verify JWT handshake token is valid and unexpired; check CORS origins.
- Scheduler not running: Check `SCHEDULER_ENABLED`; in tests, call job functions directly.
- Redis connectivity: If `REDIS_URL` is invalid, Socket.IO falls back to process-local messaging; verify Redis availability for multi-process scenarios.

**Section sources**
- [app/__init__.py:34-42](file://backend/app/__init__.py#L34-L42)
- [app/__init__.py:55-61](file://backend/app/__init__.py#L55-L61)
- [app/sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

## Conclusion
The backend uses a clear Flask application factory pattern with environment-driven configuration profiles. Secrets and service endpoints are managed via environment variables, ensuring safe and portable deployments. Shared extensions avoid circular imports, while background jobs and WebSocket handlers are registered cleanly during app initialization. Following the guidance here will help you extend configurations, validate settings, and deploy securely and efficiently.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Configuration Reference Summary
- Environment variables: All settings are sourced from environment variables; see `BaseConfig` for the full list.
- Profiles: `development`, `testing`, `production`; add new ones by subclassing `BaseConfig` and registering in `CONFIG_BY_NAME`.
- Secrets: Provide `SECRET_KEY`, `JWT_SECRET`, blockchain private keys, SMTP credentials, and bootstrap admin secret via environment.

**Section sources**
- [app/config.py:23-170](file://backend/app/config.py#L23-L170)
- [app/config.py:176-194](file://backend/app/config.py#L176-L194)