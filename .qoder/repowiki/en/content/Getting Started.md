# Getting Started

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [backend\.env.example](file://backend/.env.example)
- [backend\requirements.txt](file://backend/requirements.txt)
- [backend\run.py](file://backend/run.py)
- [contracts\package.json](file://contracts/package.json)
- [contracts\hardhat.config.js](file://contracts/hardhat.config.js)
- [scripts\deploy.js](file://scripts/deploy.js)
- [scripts\seed.js](file://scripts/seed.js)
- [frontend\package.json](file://frontend/package.json)
- [frontend\vite.config.js](file://frontend/vite.config.js)
- [mobile\package.json](file://mobile/package.json)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Prerequisites](#prerequisites)
3. [Project Structure](#project-structure)
4. [Installation Overview](#installation-overview)
5. [Smart Contracts Setup](#smart-contracts-setup)
6. [Backend Setup and Configuration](#backend-setup-and-configuration)
7. [Frontend Setup](#frontend-setup)
8. [Mobile App Setup](#mobile-app-setup)
9. [Initial Deployment Procedure](#initial-deployment-procedure)
10. [Development Workflow](#development-workflow)
11. [Environment Configuration Reference](#environment-configuration-reference)
12. [Ports and Services](#ports-and-services)
13. [Troubleshooting Guide](#troubleshooting-guide)
14. [Next Steps](#next-steps)

## Introduction
EduLedger is a blockchain-backed university trust and verification platform. It combines:
- Solidity smart contracts for on-chain attendance, audit trail, governance, and workload tracking.
- A Python Flask backend that exposes REST and WebSocket APIs.
- A React + Vite frontend dashboard.
- An Expo-based mobile app for student attendance flows.

The MVP focuses on zero-proxy attendance with rotating QR nonces, multi-signature audit trails, and faculty workload ledger features. The repository layout separates contracts, backend, frontend, and mobile code so each component can be installed, configured, and run independently.

**Section sources**
- [README.md:1-18](file://README.md#L1-L18)

## Prerequisites
Before installing any component, ensure your machine has the required runtime tools.

| Requirement | Minimum Version | Notes |
|---|---:|---|
| Node.js | 18+ | Used by contracts, frontend, and mobile projects. |
| npm | Latest stable | Tested with newer npm versions alongside Node 24. |
| Python | 3.11+ | Used by the Flask backend. |
| IPFS (optional) | Kubo daemon recommended | Local IPFS API at port `5001` and gateway at port `8080`. |

Expected behavior:
- `node --version` should return `v18` or higher.
- `python --version` should return `3.11` or higher.
- If you plan to use IPFS evidence pinning, start the local IPFS daemon before running the backend.

**Section sources**
- [README.md:30-34](file://README.md#L30-L34)

## Project Structure
The repository is organized into four main application areas plus shared deployment scripts.

```mermaid
graph TB
Root["EduLedger Repository"]
Contracts["contracts/"]
Backend["backend/"]
Frontend["frontend/"]
Mobile["mobile/"]
Scripts["scripts/"]
Root --> Contracts
Root --> Backend
Root --> Frontend
Root --> Mobile
Root --> Scripts
Contracts --> Hardhat["Hardhat project<br/>Solidity contracts"]
Backend --> Flask["Flask REST API<br/>Python environment"]
Frontend --> Vite["React + Vite dev server"]
Mobile --> Expo["Expo mobile app"]
Scripts --> Deploy["Local deployment scripts"]
```

**Diagram sources**
- [README.md:20-28](file://README.md#L20-L28)
- [contracts\package.json:1-21](file://contracts/package.json#L1-L21)
- [frontend\package.json:1-13](file://frontend/package.json#L1-L13)
- [mobile\package.json:1-45](file://mobile/package.json#L1-L45)

**Section sources**
- [README.md:20-28](file://README.md#L20-L28)

## Installation Overview
You will install dependencies in this order:
1. Smart contracts (`contracts/`)
2. Backend (`backend/`)
3. Frontend (`frontend/`)
4. Mobile app (`mobile/`)

Do not skip the contract deployment step before starting the backend, because the backend expects contract addresses in its environment configuration.

**Section sources**
- [README.md:36-111](file://README.md#L36-L111)

## Smart Contracts Setup
The smart contracts are managed with Hardhat and OpenZeppelin.

### Install Contract Dependencies
Run these commands from the `contracts` directory:

```bash
cd contracts
npm install
npm run compile
```

Expected results:
- `node_modules` is created.
- Compiled artifacts are generated.
- No compilation errors are reported.

### Start the Local Blockchain
Open one terminal and keep it running:

```bash
cd contracts
npm run node
```

Expected output:
- A local JSON-RPC endpoint starts at `http://127.0.0.1:8545`.
- The chain ID is `31337`.
- Hardhat test accounts are available.

If the command fails with a connection error later during deployment, verify that this terminal is still running.

**Section sources**
- [README.md:36-48](file://README.md#L36-L48)
- [contracts\hardhat.config.js:18-27](file://contracts/hardhat.config.js#L18-L27)

## Backend Setup and Configuration
The backend is a Flask application with optional Redis, IPFS, and blockchain integration.

### Create the Python Virtual Environment
From the `backend` directory:

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

- Windows:
  ```bash
  .venv\Scripts\activate
  ```
- macOS/Linux:
  ```bash
  source .venv/bin/activate
  ```

Install backend dependencies:

```bash
pip install -r requirements.txt
```

Expected result:
- All packages listed in `backend/requirements.txt` are installed into the virtual environment.

### Copy and Edit the Environment File
Copy the example environment file:

```bash
copy .env.example .env
```

On macOS/Linux, use:

```bash
cp .env.example .env
```

Then edit `.env` and paste the values printed by the contract deployment steps. At minimum, set:
- `HARDHAT_RPC_URL`
- `CHAIN_ID`
- `ROLE_REGISTRY_CONTRACT_ADDRESS`
- `ATTENDANCE_ENGINE_CONTRACT_ADDRESS`
- `AUDIT_TRAIL_CONTRACT_ADDRESS`
- `BACKEND_SIGNER_PRIVATE_KEY` if you need the backend to sign attendance transactions locally.

**Section sources**
- [README.md:93-111](file://README.md#L93-L111)
- [backend\requirements.txt:1-32](file://backend/requirements.txt#L1-L32)
- [backend\.env.example:1-142](file://backend/.env.example#L1-L142)

## Frontend Setup
The frontend is a React application built with Vite and Tailwind CSS.

### Install Dependencies
From the `frontend` directory:

```bash
cd frontend
npm install
```

### Start the Development Server
```bash
npm run dev
```

Expected result:
- The Vite development server starts at `http://localhost:5173`.
- Requests to `/api/*` are proxied to the Flask backend at `http://localhost:5000`.
- Socket.IO requests under `/socket.io` are also proxied to the backend.

**Section sources**
- [README.md:246-256](file://README.md#L246-L256)
- [frontend\package.json:9-13](file://frontend/package.json#L9-L13)
- [frontend\vite.config.js:8-24](file://frontend/vite.config.js#L8-L24)

## Mobile App Setup
The mobile app uses Expo and React Native.

### Install Dependencies
From the `mobile` directory:

```bash
cd mobile
npm install
```

### Start the Expo Development Server
```bash
npm start
```

Common Expo commands:
- Run on Android: `npm run android`
- Run on iOS: `npm run ios`
- Run on web: `npm run web`
- Reset project scaffolding: `npm run reset-project`

The mobile app communicates with the backend through its API endpoints. Make sure the backend is running before testing attendance flows on the device or simulator.

**Section sources**
- [mobile\package.json:38-45](file://mobile/package.json#L38-L45)

## Initial Deployment Procedure
This section describes the full local deployment flow for a new developer.

### Step 1: Start the Local Chain
Open Terminal A:

```bash
cd contracts
npm run node
```

Keep this terminal open while deploying and developing.

### Step 2: Deploy the Role Registry
Open Terminal B:

```bash
cd contracts
npm run deploy:local
```

Expected output:
- The script prints the network, chain ID, deployer address, and the deployed `EduLedgerRoles` address.
- It prints instructions to add `HARDHAT_RPC_URL`, `CHAIN_ID`, and `ROLE_REGISTRY_CONTRACT_ADDRESS` to `backend/.env`.

### Step 3: Seed Demo Roles
```bash
cd contracts
npm run seed:local
```

Expected output:
- Demo roles are assigned to Hardhat test accounts.
- The script confirms which actors received roles.

### Step 4: Export Labeled Accounts
```bash
cd contracts
npm run seed:accounts
```

Expected output:
- Labeled account addresses are refreshed in `contracts/deployed/accounts.json`.
- Private keys are printed to the console for local demo use only.

### Step 5: Deploy Module Contracts
Deploy the audit trail module:

```bash
cd contracts
npm run deploy:audit-trail
```

Deploy the attendance module:

```bash
cd contracts
npm run deploy:attendance
```

Expected results:
- Addresses and ABIs are exported to `contracts/deployed/*.json`.
- Required roles are granted to the labeled accounts.
- The backend can read the contract artifacts and addresses.

### Step 6: Configure the Backend
Edit `backend/.env` and set the contract addresses printed by the deployment steps. Then start the backend:

```bash
cd backend
python run.py
```

Expected result:
- The Flask API starts at `http://127.0.0.1:5000`.
- The health endpoint reports service status and dependency configuration.

### Step 7: Start the Frontend
Open another terminal:

```bash
cd frontend
npm run dev
```

Expected result:
- The frontend loads at `http://localhost:5173`.
- API calls are forwarded to the backend without CORS issues in development.

**Section sources**
- [README.md:50-76](file://README.md#L50-L76)
- [README.md:107-141](file://README.md#L107-L141)
- [scripts\deploy.js:24-58](file://scripts/deploy.js#L24-L58)
- [scripts\seed.js:31-63](file://scripts/seed.js#L31-L63)

## Development Workflow
Use separate terminals for each long-running service.

### Recommended Terminal Layout
| Terminal | Service | Command | URL |
|---|---|---|---|
| Terminal A | Hardhat local chain | `cd contracts && npm run node` | `http://127.0.0.1:8545` |
| Terminal B | Flask backend | `cd backend && python run.py` | `http://127.0.0.1:5000` |
| Terminal C | Frontend dev server | `cd frontend && npm run dev` | `http://localhost:5173` |
| Terminal D | Mobile app | `cd mobile && npm start` | Expo QR / device URL |
| Optional Terminal E | IPFS daemon | `ipfs daemon` | API `:5001`, Gateway `:8080` |

### Typical Development Sequence
1. Start the local blockchain.
2. Deploy contracts and seed demo data.
3. Update `backend/.env` with contract addresses.
4. Start the backend.
5. Start the frontend.
6. Start the mobile app if testing attendance flows.
7. Use the health endpoint to verify backend readiness.

### Health Check
After the backend starts, verify it with:

```bash
curl http://127.0.0.1:5000/api/v1/health
```

Expected response includes:
- `status: ok`
- `service: eduledger-backend`
- Dependency flags such as `blockchain_rpc_configured`, `database_configured`, and `ipfs_configured`.

When contracts are deployed and configured, the relevant `contracts_configured` flags become true.

**Section sources**
- [README.md:113-141](file://README.md#L113-L141)
- [README.md:258-265](file://README.md#L258-L265)
- [backend\run.py:1-31](file://backend/run.py#L1-L31)

## Environment Configuration Reference
The backend reads configuration from `backend/.env`. Below is a practical reference grouped by purpose.

| Category | Key Variables | Purpose |
|---|---|---|
| Flask | `FLASK_CONFIG`, `SECRET_KEY`, `PORT` | Config profile, session signing key, backend port. |
| Database | `DB_URL` | SQLite or PostgreSQL connection string. |
| Redis | `REDIS_URL` | Optional message queue and counter store. |
| Attendance | `ATTENDANCE_ROTATION_SECONDS`, `SESSION_START_GRACE_MINUTES`, `SCHEDULER_ENABLED` | QR rotation, scheduling, and grace windows. |
| Blockchain | `HARDHAT_RPC_URL`, `CHAIN_ID`, role registry and module contract addresses | Connects the backend to the local chain and deployed contracts. |
| IPFS | `IPFS_API_URL`, `IPFS_GATEWAY_URL`, `WEB3_STORAGE_TOKEN` | Local IPFS node or free-tier fallback. |
| Auth | `JWT_SECRET`, `JWT_EXPIRES_HOURS`, `INSTITUTION_EMAIL_DOMAIN` | Token signing, lifetime, and registration domain. |
| Identity Verification | `FACE_MATCH_THRESHOLD`, `VERIFICATION_TOKEN_SECONDS`, `FACE_EMBEDDING_PROVIDER`, `BACKEND_SIGNER_PRIVATE_KEY` | Face matching, verification tokens, and transaction signer. |
| Governance | `BOOTSTRAP_ADMIN_SECRET`, `ADMIN_ROOT_ADDRESS` | Bootstrap admin secret and locked root address. |
| CORS | `CORS_ORIGINS` | Allowed browser origins. |

Important notes:
- `BACKEND_SIGNER_PRIVATE_KEY` defaults to a public Hardhat test key for local development only.
- Contract artifact paths can be overridden with explicit artifact variables when needed.
- Redis is optional; some features fall back to process memory, but directory registration requires Redis.

**Section sources**
- [backend\.env.example:1-142](file://backend/.env.example#L1-L142)
- [README.md:284-311](file://README.md#L284-L311)

## Ports and Services
The following services use fixed default ports during local development.

| Service | Default Port | Started By |
|---|---:|---|
| Hardhat JSON-RPC | `8545` | `npm run node` in `contracts/` |
| Flask API | `5000` | `python run.py` in `backend/` |
| Vite Dev Server | `5173` | `npm run dev` in `frontend/` |
| IPFS API | `5001` | `ipfs daemon` |
| IPFS Gateway | `8080` | `ipfs daemon` |
| Redis | `6379` | External Redis server (optional) |

If a port is already in use:
- Stop the previous process using that port.
- Change the backend port by setting `PORT` in `backend/.env`.
- Change the frontend port by editing `server.port` in `frontend/vite.config.js`.

**Section sources**
- [README.md:258-265](file://README.md#L258-L265)
- [frontend\vite.config.js:8-10](file://frontend/vite.config.js#L8-L10)
- [backend\run.py:23-30](file://backend/run.py#L23-L30)

## Troubleshooting Guide

### Connection Errors During Contract Deployment
**Symptom:** `npm run deploy:local` fails with a connection error.  
**Cause:** The Hardhat node is not running.  
**Fix:** Start the local chain first:
```bash
cd contracts
npm run node
```
Then retry the deployment.

**Section sources**
- [README.md:315-316](file://README.md#L315-L316)

### Port Already in Use
**Symptom:** Backend or frontend refuses to start because the port is occupied.  
**Fixes:**
- Stop the process using the port.
- Set `PORT=5000` (or another value) in `backend/.env`.
- Change `server.port` in `frontend/vite.config.js`.

**Section sources**
- [README.md:317-318](file://README.md#L317-L318)
- [frontend\vite.config.js:8-10](file://frontend/vite.config.js#L8-L10)

### MetaMask or Wallet Connection Issues
**Symptom:** Wallet cannot connect to the local chain.  
**Fix:** Add a custom network:
- Network URL: `http://127.0.0.1:8545`
- Chain ID: `31337`
- Import demo accounts from the deployment output.

**Section sources**
- [README.md:319-320](file://README.md#L319-L320)

### Missing Contract Artifacts or Deployment Files
**Symptom:** Backend cannot find contract addresses or artifacts.  
**Cause:** Contracts were not deployed or `.env` was not updated.  
**Fix:**
1. Run `npm run deploy:local`.
2. Run `npm run deploy:audit-trail`.
3. Run `npm run deploy:attendance`.
4. Paste the printed addresses into `backend/.env`.

**Section sources**
- [README.md:60-76](file://README.md#L60-L76)
- [scripts\deploy.js:54-58](file://scripts/deploy.js#L54-L58)

### Backend Health Shows Contracts Not Configured
**Symptom:** The health endpoint shows contract-related configuration as false.  
**Cause:** Contract addresses are missing or incorrect in `backend/.env`.  
**Fix:** Verify that `ROLE_REGISTRY_CONTRACT_ADDRESS`, `ATTENDANCE_ENGINE_CONTRACT_ADDRESS`, and `AUDIT_TRAIL_CONTRACT_ADDRESS` match the deployed contracts.

**Section sources**
- [README.md:120-141](file://README.md#L120-L141)
- [backend\.env.example:42-53](file://backend/.env.example#L42-L53)

### Python Dependency Problems
**Symptom:** Backend fails to import modules or raises version conflicts.  
**Fix:**
1. Recreate the virtual environment.
2. Activate it.
3. Reinstall dependencies:
   ```bash
   pip install -r requirements.txt
   ```

**Section sources**
- [backend\requirements.txt:1-32](file://backend/requirements.txt#L1-L32)

### Frontend Cannot Reach the Backend
**Symptom:** Frontend API calls fail in development.  
**Checks:**
- Backend is running on port `5000`.
- Frontend dev server is running.
- Vite proxy forwards `/api` and `/socket.io` to the backend.

**Section sources**
- [frontend\vite.config.js:10-24](file://frontend/vite.config.js#L10-L24)

### Mobile App Cannot Connect to the Backend
**Symptom:** Mobile attendance flows fail.  
**Checks:**
- Backend is reachable from the device or emulator.
- The mobile app uses the correct backend URL.
- CORS allows the origin used by the app.
- IPFS is configured if evidence upload is required.

**Section sources**
- [backend\.env.example:55-60](file://backend/.env.example#L55-L60)
- [backend\.env.example:139-142](file://backend/.env.example#L139-L142)

## Next Steps
After the basic setup works:
- Explore the attendance session endpoints described in the README.
- Try the identity verification and check-in scan flow.
- Review the contract tests:
  ```bash
  cd contracts
  npm test
  ```
- Extend the system by adding more module contracts, UI pages, or mobile screens according to the roadmap.

**Section sources**
- [README.md:143-244](file://README.md#L143-L244)
- [README.md:78-91](file://README.md#L78-L91)
- [README.md:324-332](file://README.md#L324-L332)