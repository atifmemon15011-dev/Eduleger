# Deployment & Operations

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [run.py](file://backend/run.py)
- [config.py](file://backend/app/config.py)
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [deploy.js](file://scripts/deploy.js)
- [vite.config.js](file://frontend/vite.config.js)
- [blockchain.py](file://backend/app/services/blockchain.py)
- [governance.py](file://backend/app/services/governance.py)
- [governance_api.py](file://backend/app/api/governance.py)
- [smoke_test_full.py](file://backend/smoke_test_full.py)
- [DEMO_RESET.md](file://backend/DEMO_RESET.md)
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
This document provides deployment and operations guidance for the EduLedger platform, covering development environment setup, production deployment procedures, container orchestration strategies, monitoring configurations, environment variable management, database migration strategies, backup and recovery procedures, scaling considerations, performance monitoring, security updates, maintenance operations, CI/CD pipeline recommendations, deployment automation scripts, and operational runbooks. The content is grounded in the repository’s existing configuration, scripts, and service contracts.

## Project Structure
EduLedger consists of:
- Smart contracts under `contracts/` (Hardhat project).
- A Flask backend API under `backend/`.
- A React frontend under `frontend/`.
- Deployment and seeding scripts under `scripts/`.
- Optional IPFS integration for evidence pinning.

```mermaid
graph TB
subgraph "Frontend"
FE["React + Vite<br/>frontend/vite.config.js"]
end
subgraph "Backend"
API["Flask REST API<br/>backend/run.py"]
CFG["Configuration<br/>backend/app/config.py"]
BC["Blockchain Client<br/>backend/app/services/blockchain.py"]
GOV["Governance Client<br/>backend/app/services/governance.py"]
GOV_API["Governance API<br/>backend/app/api/governance.py"]
end
subgraph "Contracts"
HH["Hardhat Config<br/>contracts/hardhat.config.js"]
DEP["Deploy Script<br/>scripts/deploy.js"]
end
DB["Database<br/>DB_URL"]
RPC["Blockchain RPC<br/>HARDHAT_RPC_URL"]
IPFS["IPFS Node<br/>IPFS_API_URL / IPFS_GATEWAY_URL"]
FE --> API
API --> DB
API --> BC
API --> GOV
GOV_API --> GOV
BC --> RPC
GOV --> RPC
API --> IPFS
DEP --> HH
```

**Diagram sources**
- [vite.config.js:6-26](file://frontend/vite.config.js#L6-L26)
- [run.py:1-31](file://backend/run.py#L1-L31)
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [blockchain.py:1-37](file://backend/app/services/blockchain.py#L1-L37)
- [governance.py:1-34](file://backend/app/services/governance.py#L1-L34)
- [governance_api.py:1-38](file://backend/app/api/governance.py#L1-L38)
- [hardhat.config.js:7-29](file://contracts/hardhat.config.js#L7-L29)
- [deploy.js:1-66](file://scripts/deploy.js#L1-L66)

**Section sources**
- [README.md:20-34](file://README.md#L20-L34)
- [README.md:258-265](file://README.md#L258-L265)

## Core Components
- Backend runtime: Flask application with Socket.IO support for live attendance events.
- Configuration: Environment-driven profiles for development, testing, and production.
- Blockchain integration: Web3 clients for AttendanceLedger and GovernanceRegistry.
- Frontend dev proxy: Vite proxies `/api` and `/socket.io` to the backend during development.
- Contract tooling: Hardhat configuration and deploy script for local chain and contract artifacts.

Key responsibilities:
- `backend/run.py`: Development entry point; starts the app with WebSocket support.
- `backend/app/config.py`: Loads `.env`, defines config profiles, and exposes all runtime settings.
- `backend/app/services/blockchain.py`: AttendanceLedger client and artifact resolution.
- `backend/app/services/governance.py`: GovernanceRegistry client and root lock flow.
- `frontend/vite.config.js`: Dev server proxy rules for API and WebSocket.
- `contracts/hardhat.config.js`: Local networks and compiler settings.
- `scripts/deploy.js`: Deploys role registry and writes deployment metadata.

**Section sources**
- [run.py:1-31](file://backend/run.py#L1-L31)
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [blockchain.py:1-37](file://backend/app/services/blockchain.py#L1-L37)
- [governance.py:1-34](file://backend/app/services/governance.py#L1-L34)
- [vite.config.js:6-26](file://frontend/vite.config.js#L6-L26)
- [hardhat.config.js:7-29](file://contracts/hardhat.config.js#L7-L29)
- [deploy.js:1-66](file://scripts/deploy.js#L1-L66)

## Architecture Overview
The system integrates a React frontend, a Flask backend, a blockchain network, optional IPFS storage, and a relational database. The backend orchestrates on-chain interactions and off-chain state, while the frontend communicates via HTTP and WebSocket.

```mermaid
sequenceDiagram
participant User as "User Browser"
participant FE as "Vite Dev Server"
participant API as "Flask App"
participant BC as "Blockchain Client"
participant CHAIN as "Blockchain RPC"
participant IPFS as "IPFS Node"
User->>FE : GET /login
FE->>API : GET /api/v1/health
API-->>FE : 200 OK
FE-->>User : UI
User->>FE : POST /api/v1/attendance/scan
FE->>API : Forward request
API->>BC : lockAttendance()
BC->>CHAIN : Sign and send transaction
CHAIN-->>BC : Tx hash
API->>IPFS : Pin evidence (optional)
IPFS-->>API : CID
API-->>FE : {txHash, blockNumber}
FE-->>User : Success response
```

**Diagram sources**
- [vite.config.js:8-24](file://frontend/vite.config.js#L8-L24)
- [run.py:18-30](file://backend/run.py#L18-L30)
- [blockchain.py:30-37](file://backend/app/services/blockchain.py#L30-L37)
- [config.py:96-105](file://backend/app/config.py#L96-L105)

## Detailed Component Analysis

### Development Environment Setup
- Prerequisites: Node.js 18+, Python 3.11+, optional IPFS daemon.
- Contracts: Install dependencies, compile, start local chain, deploy contracts, seed roles.
- Backend: Create virtual environment, install requirements, copy `.env.example` to `.env`, configure contract addresses, start server.
- Frontend: Install dependencies, start dev server; Vite proxies API and WebSocket calls.

Operational notes:
- Health endpoint validates dependencies and contract configuration.
- Ports: Backend 5000, Frontend 5173, Hardhat JSON-RPC 8545, IPFS API 5001, IPFS Gateway 8080.

**Section sources**
- [README.md:30-34](file://README.md#L30-L34)
- [README.md:36-77](file://README.md#L36-L77)
- [README.md:93-118](file://README.md#L93-L118)
- [README.md:246-265](file://README.md#L246-L265)

### Production Deployment Procedures
- Runtime: Run behind a WSGI server with WebSocket support (e.g., Gunicorn with gthread workers).
- Configuration: Set `FLASK_CONFIG=production`, secure `SECRET_KEY`, set `JWT_SECRET`, configure `DB_URL`, `HARDHAT_RPC_URL`, `CHAIN_ID`, contract addresses, IPFS URLs, CORS origins.
- Database: Use a managed PostgreSQL instance; ensure migrations are applied before startup.
- Blockchain: Point to a production RPC provider; ensure backend signer holds required roles.
- IPFS: Configure API and gateway URLs or use a pinning service token.

Deployment checklist:
- Verify health endpoint returns `status: ok` and all dependencies configured.
- Confirm contract artifacts are accessible or override artifact paths via environment variables.
- Ensure Redis is available if using it for message queue and counters.

**Section sources**
- [run.py:1-9](file://backend/run.py#L1-L9)
- [config.py:176-194](file://backend/app/config.py#L176-L194)
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [README.md:284-311](file://README.md#L284-L311)

### Container Orchestration Strategies
Recommended approach:
- Build separate images for frontend, backend, and optionally IPFS sidecar.
- Use Docker Compose for local orchestration; Kubernetes manifests for production.
- Expose only the frontend publicly; route API traffic internally to the backend.
- Manage secrets via environment variables injected by the orchestrator (Kubernetes Secrets, Docker Secrets).
- Scale backend horizontally; ensure Redis is used for shared state (WebSocket pub/sub, wrong-code counters).

Containerization tips:
- Multi-stage builds for frontend static assets.
- Non-root user for backend process.
- Health checks against `/api/v1/health`.
- Resource limits and requests for CPU/memory.
- Persistent volumes for database backups and logs.

[No sources needed since this section provides general guidance]

### Monitoring Configurations
- Health endpoint: Expose `/api/v1/health` for liveness/readiness probes.
- Metrics: Integrate application metrics (requests, errors, latency) and export to Prometheus.
- Logging: Structured logs with correlation IDs; ship to centralized logging.
- Alerts: Thresholds for error rates, dependency failures (database, blockchain RPC, IPFS), and contract configuration mismatches.
- Observability: Distributed tracing across API and blockchain calls.

[No sources needed since this section provides general guidance]

### Environment Variable Management
Centralized in `backend/app/config.py`, loaded from `backend/.env`:
- Application keys: `SECRET_KEY`, `JWT_SECRET`, `JWT_EXPIRES_HOURS`.
- Database: `DB_URL`.
- Blockchain: `HARDHAT_RPC_URL`, `CHAIN_ID`, contract addresses (`ROLE_REGISTRY_CONTRACT_ADDRESS`, `ATTENDANCE_ENGINE_CONTRACT_ADDRESS`, `AUDIT_TRAIL_CONTRACT_ADDRESS`, `WORKLOAD_LEDGER_CONTRACT_ADDRESS`, `GOVERNANCE_CONTRACT_ADDRESS`).
- Signers: `BACKEND_SIGNER_PRIVATE_KEY`, `INSTRUCTOR_SIGNER_PRIVATE_KEY`, `HOD_SIGNER_PRIVATE_KEY`, `EXAM_CONTROLLER_SIGNER_PRIVATE_KEY`.
- IPFS: `IPFS_API_URL`, `IPFS_GATEWAY_URL`, `WEB3_STORAGE_TOKEN`.
- Auth and registration: `INSTITUTION_EMAIL_DOMAIN`, `REGISTRATION_CODE_TTL_SECONDS`, `REGISTRATION_CODE_MAX_ATTEMPTS`, `AUTH_CODE_DELIVERY`, `SMTP_*`.
- HTTP: `CORS_ORIGINS`.
- Attendance/session tuning: `ATTENDANCE_ROTATION_SECONDS`, `SESSION_START_GRACE_MINUTES`, `TIMETABLE_TIMEZONE`, `TIMETABLE_WINDOW_DAYS`, `LATE_AFTER_MINUTES`, `SCHEDULER_ENABLED`, `SCHEDULER_INTERVAL_SECONDS`.
- Identity verification: `FACE_MATCH_THRESHOLD`, `VERIFICATION_TOKEN_SECONDS`, `FACE_EMBEDDING_PROVIDER`.
- Governance bootstrap: `BOOTSTRAP_ADMIN_SECRET`, `ADMIN_ROOT_ADDRESS`.

Best practices:
- Never commit `.env`; use secret managers in production.
- Validate minimum length and entropy for JWT secrets.
- Rotate signers and secrets regularly; never reuse local test keys.

**Section sources**
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [README.md:284-311](file://README.md#L284-L311)

### Database Migration Strategies
- Migrations are provided as SQL files under `backend/` (e.g., `migrate_*.sql`).
- Apply migrations before starting the backend in production.
- Use a migration tool compatible with your database (e.g., Alembic for SQLAlchemy) or apply SQL files via CI/CD.
- Back up the database before applying migrations.
- Test migrations in staging with production-like data.

Operational steps:
- Stop backend instances.
- Backup database.
- Apply migration file(s).
- Verify schema integrity.
- Restart backend.

**Section sources**
- [README.md:284-311](file://README.md#L284-L311)

### Backup and Recovery Procedures
- Database: Schedule regular backups (full and incremental); store securely offsite.
- Artifacts: Version control contract artifacts (`contracts/deployed/*.json`) and deployment metadata (`scripts/deployments/<network>.json`).
- Secrets: Rotate and back up secrets separately from code.
- Recovery: Restore database, reconfigure environment variables, redeploy contracts if necessary, verify health endpoint.

[No sources needed since this section provides general guidance]

### Scaling Considerations
- Horizontal scaling: Multiple backend replicas behind a load balancer.
- Shared state: Use Redis for WebSocket pub/sub and rate limiting counters.
- Concurrency: Tune worker processes and threads based on workload.
- Database: Read replicas for reporting endpoints; connection pooling.
- Blockchain: Use a robust RPC provider with rate limits and failover.

[No sources needed since this section provides general guidance]

### Performance Monitoring
- Track API latency, error rates, and throughput.
- Monitor blockchain call success/failure and latency.
- Observe IPFS upload/pin times.
- Alert on scheduler job delays and nonce rotation issues.

[No sources needed since this section provides general guidance]

### Security Updates
- Rotate secrets: `SECRET_KEY`, `JWT_SECRET`, SMTP credentials, IPFS tokens.
- Update signers: Replace private keys for backend and role signers; update contract roles accordingly.
- Patch dependencies: Regularly update Python, Node.js, and Solidity toolchains.
- Harden CORS: Restrict `CORS_ORIGINS` to trusted domains.
- Enforce least privilege: Limit backend signer permissions to required roles.

**Section sources**
- [config.py:23-174](file://backend/app/config.py#L23-L174)

### Maintenance Operations
- Scheduler jobs: Control via `SCHEDULER_ENABLED` and `SCHEDULER_INTERVAL_SECONDS`.
- Session tuning: Adjust `ATTENDANCE_ROTATION_SECONDS`, `SESSION_START_GRACE_MINUTES`, `LATE_AFTER_MINUTES`.
- Identity verification: Tune `FACE_MATCH_THRESHOLD`, `VERIFICATION_TOKEN_SECONDS`, `FACE_EMBEDDING_PROVIDER`.
- Governance bootstrap: Use `BOOTSTRAP_ADMIN_SECRET` and `ADMIN_ROOT_ADDRESS` for one-time admin creation.

**Section sources**
- [config.py:41-83](file://backend/app/config.py#L41-L83)
- [config.py:107-123](file://backend/app/config.py#L107-L123)

### CI/CD Pipeline Recommendations
- Lint and test:
  - Contracts: Compile, run tests (`npm test`).
  - Backend: Unit and integration tests; linting; type checks.
  - Frontend: Build and test.
- Deploy contracts:
  - Use Hardhat scripts to deploy to target networks; export artifacts.
- Build images:
  - Frontend static build.
  - Backend image with dependencies.
- Deploy services:
  - Apply Kubernetes manifests or Docker Compose.
  - Inject secrets via secret managers.
- Post-deploy validation:
  - Health checks and smoke tests.

[No sources needed since this section provides general guidance]

### Deployment Automation Scripts
- Hardhat configuration: Defines local networks and compiler settings.
- Deploy script: Deploys role registry and writes deployment metadata to `scripts/deployments/<network>.json`.
- Contract deployments: Additional scripts for audit trail, attendance, workload, governance; artifacts exported to `contracts/deployed/*.json`.

Operational guidance:
- Always deploy contracts in canonical order and record addresses.
- Update backend environment variables after each deployment.
- Restart backend to pick up new contract addresses.

**Section sources**
- [hardhat.config.js:7-29](file://contracts/hardhat.config.js#L7-L29)
- [deploy.js:1-66](file://scripts/deploy.js#L1-L66)
- [README.md:36-77](file://README.md#L36-L77)

### Operational Runbooks

#### Common Tasks
- Start local development stack:
  - Start Hardhat node.
  - Deploy contracts and seed roles.
  - Start backend and frontend.
- Verify health:
  - Call `/api/v1/health` and confirm all dependencies configured.
- Reset demo state:
  - Follow canonical contract deployment order and update `.env`.

**Section sources**
- [README.md:36-77](file://README.md#L36-L77)
- [README.md:93-118](file://README.md#L93-L118)
- [DEMO_RESET.md:365-397](file://backend/DEMO_RESET.md#L365-L397)

#### Incident Response
- Backend unhealthy:
  - Check health endpoint details; validate database, RPC, and contract configuration.
- Blockchain unavailable:
  - Verify RPC URL and chain ID; check signer permissions.
- IPFS unreachable:
  - Confirm API/Gateway URLs; consider fallback pinning service.
- Frontend cannot reach API:
  - In production, ensure reverse proxy routes `/api` correctly; check CORS settings.

**Section sources**
- [smoke_test_full.py:642-693](file://backend/smoke_test_full.py#L642-L693)
- [README.md:313-322](file://README.md#L313-L322)

## Dependency Analysis
Runtime dependencies:
- Database: Configured via `DB_URL`.
- Blockchain RPC: Configured via `HARDHAT_RPC_URL` and `CHAIN_ID`.
- IPFS: Configured via `IPFS_API_URL` and `IPFS_GATEWAY_URL`.
- Redis: Used for WebSocket message queue and counters (graceful degradation when down).

Contract dependencies:
- Role registry, attendance engine, audit trail, workload ledger, governance registry.
- Artifact paths can be overridden via environment variables.

```mermaid
graph LR
CFG["Config<br/>backend/app/config.py"] --> DB["Database"]
CFG --> RPC["Blockchain RPC"]
CFG --> IPFS["IPFS"]
API["Flask API"] --> CFG
API --> BC["Blockchain Client"]
API --> GOV["Governance Client"]
BC --> RPC
GOV --> RPC
```

**Diagram sources**
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [blockchain.py:1-37](file://backend/app/services/blockchain.py#L1-L37)
- [governance.py:1-34](file://backend/app/services/governance.py#L1-L34)

**Section sources**
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [blockchain.py:1-37](file://backend/app/services/blockchain.py#L1-L37)
- [governance.py:1-34](file://backend/app/services/governance.py#L1-L34)

## Performance Considerations
- Scheduler intervals: Tune `SCHEDULER_INTERVAL_SECONDS` and session rotation parameters.
- Face matching threshold: Adjust `FACE_MATCH_THRESHOLD` based on embedding provider.
- Token lifetimes: Configure `VERIFICATION_TOKEN_SECONDS` and `JWT_EXPIRES_HOURS`.
- Concurrency: Use multiple workers behind a WSGI server; ensure Redis is enabled for distributed sessions.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Health gate: Use the smoke test to validate stack configuration and dependency readiness.
- Port conflicts: Change backend port or frontend dev server port.
- MetaMask connection: Add custom network with correct RPC and chain ID.
- Contract artifacts: Ensure deployment outputs exist and backend env points to them.

**Section sources**
- [smoke_test_full.py:642-693](file://backend/smoke_test_full.py#L642-L693)
- [README.md:313-322](file://README.md#L313-L322)

## Conclusion
EduLedger’s deployment model emphasizes environment-driven configuration, clear separation between frontend, backend, and blockchain layers, and robust operational controls. By following the outlined procedures for environment setup, production deployment, container orchestration, monitoring, and maintenance, operators can reliably run the platform in both development and production environments.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Environment Variables Reference
- Application: `FLASK_CONFIG`, `SECRET_KEY`, `PORT`.
- Database: `DB_URL`.
- Blockchain: `HARDHAT_RPC_URL`, `CHAIN_ID`, contract addresses.
- Signers: Backend and role-specific private keys.
- IPFS: API and gateway URLs, optional pinning token.
- Auth: `JWT_SECRET`, `JWT_EXPIRES_HOURS`, `INSTITUTION_EMAIL_DOMAIN`, registration and SMTP settings.
- HTTP: `CORS_ORIGINS`.
- Attendance/session: Rotation grace periods, timezone, window days, late thresholds, scheduler toggles.
- Identity: Face match threshold, verification token lifetime, embedding provider.
- Governance: Bootstrap secret and admin root address.

**Section sources**
- [config.py:23-174](file://backend/app/config.py#L23-L174)
- [README.md:284-311](file://README.md#L284-L311)