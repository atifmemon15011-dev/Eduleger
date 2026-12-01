# Developer Guidelines

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [backend/app/__init__.py](file://backend/app/__init__.py)
- [backend/app/config.py](file://backend/app/config.py)
- [backend/app/extensions.py](file://backend/app/extensions.py)
- [backend/app/scheduler.py](file://backend/app/scheduler.py)
- [backend/app/api/__init__.py](file://backend/app/api/__init__.py)
- [backend/app/api/errors.py](file://backend/app/api/errors.py)
- [backend/app/util.py](file://backend/app/util.py)
- [frontend/src/App.jsx](file://frontend/src/App.jsx)
- [frontend/vite.config.js](file://frontend/vite.config.js)
- [frontend/package.json](file://frontend/package.json)
- [mobile/src/app/_layout.tsx](file://mobile/src/app/_layout.tsx)
- [mobile/lib/auth.js](file://mobile/lib/auth.js)
- [contracts/hardhat.config.js](file://contracts/hardhat.config.js)
- [contracts/package.json](file://contracts/package.json)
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
This document provides developer guidelines for the EduLedger project, covering code organization, naming conventions, coding standards, module structure, error handling, logging and debugging, contribution workflows, environment setup, code review practices, documentation standards, extension patterns, backward compatibility, performance optimization, security considerations, and technology-specific best practices. The repository implements a blockchain-backed university trust and verification platform with three main layers: Solidity smart contracts, a Flask backend API, and React-based web and mobile clients.

The system enforces honesty through cryptographic verification, time-based automation, and multi-party on-chain approval. Development is organized around versioned REST APIs, background jobs, role-based dashboards, and local tooling for contract deployment and testing.

## Project Structure
EduLedger is a multi-package monorepo with clear boundaries:

- `contracts/`: Hardhat-based Solidity contracts and tests.
- `backend/`: Flask application factory, configuration, blueprints, models, services, and background jobs.
- `frontend/`: React + Vite UI with role-based routes and WebSocket support.
- `mobile/`: Expo-based React Native app for student attendance flows.
- `scripts/`: Deployment and seeding scripts used by Hardhat.

```mermaid
graph TB
subgraph "Contracts"
C_Pkg["contracts/package.json"]
C_HH["contracts/hardhat.config.js"]
end
subgraph "Backend"
B_Init["backend/app/__init__.py"]
B_Config["backend/app/config.py"]
B_Ext["backend/app/extensions.py"]
B_API["backend/app/api/__init__.py"]
B_Sched["backend/app/scheduler.py"]
end
subgraph "Frontend"
F_App["frontend/src/App.jsx"]
F_Vite["frontend/vite.config.js"]
F_Pkg["frontend/package.json"]
end
subgraph "Mobile"
M_Layout["mobile/src/app/_layout.tsx"]
M_Auth["mobile/lib/auth.js"]
end
C_Pkg --> C_HH
B_Init --> B_Config
B_Init --> B_Ext
B_Init --> B_API
B_Init --> B_Sched
F_App --> F_Vite
F_App --> F_Pkg
M_Layout --> M_Auth
```

**Diagram sources**
- [contracts/package.json:1-32](file://contracts/package.json#L1-L32)
- [contracts/hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [backend/app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)
- [backend/app/config.py:1-195](file://backend/app/config.py#L1-L195)
- [backend/app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [frontend/vite.config.js:1-26](file://frontend/vite.config.js#L1-L26)
- [frontend/package.json:1-28](file://frontend/package.json#L1-L28)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)

**Section sources**
- [README.md:20-29](file://README.md#L20-L29)

## Core Components
- Backend application factory: builds the Flask app, loads configuration, initializes extensions (database, Socket.IO), registers blueprints, starts background jobs, and wires up WebSocket handlers.
- Configuration profiles: environment-driven settings for development, testing, and production, including database URLs, JWT secrets, rotation intervals, blockchain addresses, IPFS endpoints, and CORS origins.
- Shared extensions: centralized SQLAlchemy and SocketIO instances to avoid circular imports.
- Versioned API blueprints: `/api/v1` blueprint aggregates feature modules such as health, auth, attendance, sessions, students, governance, grades, records, timetable, and IPFS.
- Background scheduler: APScheduler-based jobs rotate QR nonces, auto-flag un-conducted classes, and generate timetable occurrences.
- Frontend routing and protection: React Router-based protected routes and role guards.
- Mobile layout and authentication: Expo Router layout with student-only guards and secure session management.

Key responsibilities and entry points are defined in the referenced files above.

**Section sources**
- [backend/app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)
- [backend/app/config.py:1-195](file://backend/app/config.py#L1-L195)
- [backend/app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)

## Architecture Overview
The system integrates four primary layers:

- Smart contracts deployed on a local Hardhat network.
- Flask backend exposing versioned REST APIs and WebSocket events.
- Web frontend using React and Vite, proxying API calls during development.
- Mobile client using Expo Router with secure storage and student-only access.

```mermaid
graph TB
subgraph "Client Layer"
FE["Frontend App<br/>React + Vite"]
MOBILE["Mobile App<br/>Expo Router"]
end
subgraph "API Layer"
FLASK["Flask App Factory<br/>Blueprints + Extensions"]
WS["Socket.IO Events"]
end
subgraph "Data & Chain Layer"
DB["SQLAlchemy / Database"]
CHAIN["Hardhat Local Chain"]
IPFS["IPFS Node / Gateway"]
end
FE --> FLASK
MOBILE --> FLASK
FLASK --> DB
FLASK --> CHAIN
FLASK --> IPFS
FE --- WS
MOBILE --- WS
```

**Diagram sources**
- [backend/app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)
- [backend/app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [frontend/vite.config.js:1-26](file://frontend/vite.config.js#L1-L26)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)
- [contracts/hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)

## Detailed Component Analysis

### Backend Application Factory and Module Registration
The Flask application factory centralizes configuration loading, extension initialization, model registration, blueprint mounting, WebSocket setup, and background job startup. It supports optional database initialization for read-only tools and ensures idempotent seed operations.

```mermaid
flowchart TD
Start(["create_app(config_name)"]) --> LoadConfig["Load config profile from env"]
LoadConfig --> InitCORS["Initialize CORS with allowed origins"]
InitCORS --> InitDB["Configure SQLAlchemy URI and init db"]
InitDB --> ImportModels["Import models to register tables"]
ImportModels --> SeedPeriods["Seed canonical periods (idempotent)"]
SeedPeriods --> RegisterAPI["Register api_v1 blueprint"]
RegisterAPI --> InitWS["Init Socket.IO with Redis queue"]
InitWS --> ImportSockets["Import socket handlers"]
ImportSockets --> InitScheduler["Start APScheduler jobs"]
InitScheduler --> ReturnApp(["Return configured Flask app"])
```

**Diagram sources**
- [backend/app/__init__.py:24-86](file://backend/app/__init__.py#L24-L86)

**Section sources**
- [backend/app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)

### Configuration Profiles and Environment Variables
Configuration is strictly environment-driven. Base settings define defaults for Flask secrets, database URL, Redis, attendance rotation, timetable timezone/window, workload thresholds, face matching, blockchain signer keys, contract addresses, governance bootstrap, audit trail signers, IPFS endpoints, JWT settings, and CORS origins. Profile classes override behavior per environment.

Guidelines:
- Never hardcode secrets; use `.env` variables.
- Keep sensitive values out of source control.
- Use explicit artifact paths when deploying multiple environments.
- Validate required variables before starting services.

**Section sources**
- [backend/app/config.py:1-195](file://backend/app/config.py#L1-L195)

### Shared Extensions and Circular Import Avoidance
Extensions expose shared SQLAlchemy and SocketIO instances. They are initialized in the app factory while imported elsewhere without causing circular dependencies. The async mode is set to threading to avoid monkey-patching issues with other libraries.

Best practices:
- Import extensions from the shared module.
- Initialize them once in the factory.
- Do not create additional instances in blueprints or services.

**Section sources**
- [backend/app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)

### Versioned API Blueprint Aggregation
All v1 endpoints are mounted under `/api/v1`. Feature modules import the blueprint and register routes. New features should follow this pattern: create a new module under `app/api`, define routes, and import it in the aggregator so routes are registered automatically.

Naming conventions:
- Use kebab-case filenames for modules.
- Prefix route groups logically (e.g., `/attendance`, `/sessions`).
- Keep responses consistent with the shared error helper.

**Section sources**
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)

### Error Handling Patterns
The API uses a shared error helper that returns JSON payloads containing:
- `error`: machine-readable error code.
- `check`: validation step or endpoint stage where failure occurred.
- `message`: human-readable explanation.
- Optional details.

Guidelines:
- Always include `check` to identify the failing gate.
- Use stable error codes for client-side handling.
- Keep verbose messages for development; sanitize for production.

**Section sources**
- [backend/app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)

### Time Utilities and Nonce Generation
Time utilities provide UTC-aware helpers and nonce generation combining randomness with timestamps. These ensure deterministic serialization for clients and unpredictable nonces for replay protection.

Standards:
- Store naive UTC datetimes in the database.
- Serialize times with explicit UTC offsets for clients.
- Generate nonces using cryptographically secure randomness plus timestamps.

**Section sources**
- [backend/app/util.py:1-27](file://backend/app/util.py#L1-L27)

### Background Scheduler Jobs
APScheduler manages three core jobs:
- Rotate expired nonces for active attendance sessions.
- Auto-flag un-conducted classes and resolve outcomes based on attendance evidence.
- Generate timetable occurrences daily at a fixed local time.

Jobs run within an app context, handle exceptions gracefully, log outcomes, and commit changes atomically where appropriate.

```mermaid
flowchart TD
StartJob(["init_scheduler(app)"]) --> CheckEnabled{"SCHEDULER_ENABLED?"}
CheckEnabled --> |No| Noop["Return None"]
CheckEnabled --> |Yes| CreateScheduler["Create BackgroundScheduler"]
CreateScheduler --> AddRotate["Add rotate_expired_nonces job"]
AddRotate --> AddAutoFlag["Add flag_unconducted_classes job"]
AddAutoFlag --> AddOccurrences["Add generate_occurrences cron job"]
AddOccurrences --> RunStartupFill["Run immediate occurrence fill"]
RunStartupFill --> StartScheduler["Start scheduler"]
StartScheduler --> LogInfo["Log started jobs"]
LogInfo --> End(["Scheduler running"])
```

**Diagram sources**
- [backend/app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)

**Section sources**
- [backend/app/scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)

### Frontend Routing and Role Guards
The React app defines public and protected routes, validates tokens, loads user profiles, and enforces role-based navigation. Protected routes redirect unauthorized users and display errors with retry/logout options.

Patterns:
- Centralize token storage and retrieval.
- Validate roles against supported mappings.
- Provide graceful error states and recovery actions.

**Section sources**
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)

### Frontend Development Proxy and WebSocket Upgrade
Vite proxies `/api` to the Flask backend and upgrades `/socket.io` to WebSocket for live attendance events. This avoids CORS configuration in development and enables real-time updates.

Guidelines:
- Keep proxy targets aligned with backend ports.
- Enable WebSocket upgrade for Socket.IO routes.
- Ensure CORS origins match frontend dev server.

**Section sources**
- [frontend/vite.config.js:1-26](file://frontend/vite.config.js#L1-L26)

### Mobile Layout and Student-Only Access
The mobile root layout restores sessions, guards student-only screens, and redirects non-student users to login/register. It uses Expo Router’s protected stack and displays loading states appropriately.

Standards:
- Enforce role checks at the layout level.
- Handle restoration failures gracefully.
- Separate student and non-student navigation stacks.

**Section sources**
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)

### Mobile Authentication and Secure Storage
Mobile authentication stores sessions securely, serializes mutations to prevent race conditions, and validates tokens via the backend. It handles unsupported platforms, missing tokens, and invalid sessions with structured errors.

Practices:
- Use secure storage for tokens and session data.
- Queue storage mutations to avoid concurrent writes.
- Configure global auth hooks for unauthorized cleanup.

**Section sources**
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)

### Contract Tooling and Local Network Configuration
Hardhat configuration sets compiler version, optimizer settings, and networks for in-process testing and persistent local chains. Scripts manage deployment and seeding of demo roles.

Recommendations:
- Pin compiler versions compatible with OpenZeppelin.
- Use separate networks for test and local development.
- Export deployment artifacts for backend consumption.

**Section sources**
- [contracts/hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [contracts/package.json:1-32](file://contracts/package.json#L1-L32)

## Dependency Analysis
The following diagram shows key package-level dependencies across the repository:

```mermaid
graph LR
Contracts["contracts/package.json"] --> HH["hardhat.config.js"]
BackendInit["backend/app/__init__.py"] --> Config["backend/app/config.py"]
BackendInit --> Ext["backend/app/extensions.py"]
BackendInit --> API["backend/app/api/__init__.py"]
BackendInit --> Sched["backend/app/scheduler.py"]
FrontendApp["frontend/src/App.jsx"] --> ViteCfg["frontend/vite.config.js"]
FrontendApp --> FrontPkg["frontend/package.json"]
MobileLayout["mobile/src/app/_layout.tsx"] --> MobileAuth["mobile/lib/auth.js"]
```

**Diagram sources**
- [contracts/package.json:1-32](file://contracts/package.json#L1-L32)
- [contracts/hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [backend/app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)
- [backend/app/config.py:1-195](file://backend/app/config.py#L1-L195)
- [backend/app/extensions.py:1-19](file://backend/app/extensions.py#L1-L19)
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [backend/app/scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [frontend/vite.config.js:1-26](file://frontend/vite.config.js#L1-L26)
- [frontend/package.json:1-28](file://frontend/package.json#L1-L28)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)

**Section sources**
- [README.md:20-29](file://README.md#L20-L29)

## Performance Considerations
- Background jobs:
  - Rotate nonces only for expired sessions to minimize DB writes.
  - Coalesce scheduler runs and limit max instances to avoid overlapping work.
  - Commit changes atomically after batch operations.
- Database:
  - Use SQLAlchemy efficiently; avoid N+1 queries in hot paths.
  - Prefer indexed filters for session and class lookups.
- Blockchain interactions:
  - Batch operations where possible; handle chain errors gracefully.
  - Retry transient failures with backoff in services.
- Frontend:
  - Debounce polling for QR endpoints if needed.
  - Reuse components and avoid unnecessary re-renders.
- Mobile:
  - Queue storage mutations to prevent contention.
  - Minimize network calls by caching validated user state locally.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Health check failures:
  - Verify backend is running and reachable.
  - Confirm database and blockchain RPC are configured.
  - Check contract addresses and artifacts.
- Port conflicts:
  - Stop previous processes or change ports in backend and frontend configs.
- MetaMask connection:
  - Add custom network with correct RPC URL and chain ID.
  - Import demo accounts for local development.
- Scheduler disabled:
  - Tests call job functions directly; ensure SCHEDULER_ENABLED is false in test profiles.
- WebSocket connectivity:
  - Ensure Vite proxy includes `/socket.io` with WebSocket upgrade enabled.
- Mobile secure store:
  - Handle unsupported platform errors and fallback messaging.

**Section sources**
- [README.md:313-322](file://README.md#L313-L322)
- [backend/app/scheduler.py:271-324](file://backend/app/scheduler.py#L271-L324)
- [frontend/vite.config.js:1-26](file://frontend/vite.config.js#L1-L26)
- [mobile/lib/auth.js:40-47](file://mobile/lib/auth.js#L40-L47)

## Conclusion
EduLedger follows a modular, environment-driven architecture with clear separation between contracts, backend, and clients. Developers should adhere to the established patterns for configuration, error handling, background jobs, routing, and authentication. Extending functionality requires adding new blueprints, services, and components while maintaining backward compatibility through stable API contracts and robust error codes. Security and performance must be considered at every layer, especially around secret management, role enforcement, and chain interactions.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Development Environment Setup
- Install Node.js and Python as specified in prerequisites.
- Set up contracts with Hardhat, compile, deploy, and seed demo roles.
- Configure backend `.env` with contract addresses and secrets.
- Start backend and frontend dev servers.
- Optionally run IPFS daemon for evidence pinning.

**Section sources**
- [README.md:30-118](file://README.md#L30-L118)

### Contribution Workflow
- Create feature branches per module or bug fix.
- Follow naming conventions for modules, routes, and components.
- Write tests for new logic; ensure existing tests pass.
- Update documentation and environment variables as needed.
- Submit pull requests with clear descriptions and linked issues.

[No sources needed since this section provides general guidance]

### Code Review Checklist
- Configuration is environment-driven; no hardcoded secrets.
- Errors include stable codes and check identifiers.
- Background jobs handle exceptions and log outcomes.
- Frontend routes enforce roles and handle errors gracefully.
- Mobile auth uses secure storage and handles platform limitations.
- Contract tooling pins compiler versions and uses proper networks.

**Section sources**
- [backend/app/config.py:1-195](file://backend/app/config.py#L1-L195)
- [backend/app/api/errors.py:1-15](file://backend/app/api/errors.py#L1-L15)
- [backend/app/scheduler.py:1-325](file://backend/app/scheduler.py#L1-L325)
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [mobile/lib/auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [contracts/hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)

### Extending Functionality
- Add new API endpoints under `backend/app/api/<feature>.py` and import in the aggregator.
- Implement business logic in `backend/app/services/<feature>.py`.
- Extend models in `backend/app/models/<feature>.py` and update migrations as needed.
- Add frontend pages/components under `frontend/src/pages/` and `frontend/src/components/`.
- For mobile, add screens under `mobile/src/app/` and reuse auth utilities.

**Section sources**
- [backend/app/api/__init__.py:1-14](file://backend/app/api/__init__.py#L1-L14)
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)

### Backward Compatibility
- Maintain stable API error codes and response shapes.
- Avoid breaking changes to contract interfaces; deploy new versions alongside old ones when necessary.
- Preserve existing environment variable names; deprecate with migration guides.
- Test against both legacy and new flows during transitions.

[No sources needed since this section provides general guidance]

### Security Considerations
- Rotate secrets regularly; never commit `.env` files.
- Enforce role checks on both frontend and backend.
- Validate all inputs and reject malformed requests early.
- Use secure storage on mobile devices for tokens.
- Limit CORS origins and enable HTTPS in production.

**Section sources**
- [backend/app/config.py:155-173](file://backend/app/config.py#L155-L173)
- [mobile/lib/auth.js:40-47](file://mobile/lib/auth.js#L40-L47)
- [frontend/src/App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)

### Best Practices by Technology Stack
- Solidity/Hardhat:
  - Pin compiler versions and optimizer settings.
  - Use OpenZeppelin libraries and write comprehensive tests.
- Flask/Python:
  - Use application factory pattern and environment-driven configuration.
  - Centralize extensions and avoid circular imports.
  - Leverage APScheduler for background tasks with robust error handling.
- React/Vite:
  - Use role-based protected routes and centralized auth utilities.
  - Proxy API and WebSocket endpoints in development.
- Expo/React Native:
  - Use secure storage and guard student-only screens.
  - Handle platform limitations gracefully.

**Section sources**
- [contracts/hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [backend/app/__init__.py:1-87](file://backend/app/__init__.py#L1-L87)
- [frontend/src/App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [mobile/src/app/_layout.tsx:1-47](file://mobile/src/app/_layout.tsx#L1-L47)