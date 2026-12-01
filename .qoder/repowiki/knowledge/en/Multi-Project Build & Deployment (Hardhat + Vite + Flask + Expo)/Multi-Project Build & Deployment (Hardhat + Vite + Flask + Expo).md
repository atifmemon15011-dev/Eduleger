---
kind: build_system
name: Multi-Project Build & Deployment (Hardhat + Vite + Flask + Expo)
category: build_system
scope:
    - '**'
source_files:
    - contracts/package.json
    - contracts/hardhat.config.js
    - contracts/scripts/deploy.js
    - backend/requirements.txt
    - backend/run.py
    - frontend/package.json
    - frontend/vite.config.js
    - mobile/package.json
---

## Overview

EduLedger is a multi-project monorepo with four independently built subsystems — Solidity smart contracts, a Flask backend, a React SPA frontend, and an Expo mobile app. There is no top-level Makefile or CI pipeline; each project owns its own build tooling and scripts, coordinated through the root `scripts/deploy.js` for on-chain deployment.

## Subsystems and Toolchains

### Smart Contracts (`contracts/`)
- **Framework**: Hardhat 2.x with `@nomicfoundation/hardhat-ethers` and `@nomicfoundation/hardhat-chai-matchers`.
- **Compiler**: Solidity `0.8.24` (minimum for OpenZeppelin v5), optimizer enabled with `runs: 200`.
- **Networks**:
  - `hardhat` (in-process, chainId 31337) used by `npm test`.
  - `localhost` pointing at `http://127.0.0.1:8545`, started via `npm run node`.
- **Scripts**:
  - `compile`, `node`, `test` — standard Hardhat tasks.
  - `deploy:local`, `seed:local`, `seed:accounts` — convenience wrappers around `hardhat run ../scripts/deploy.js` / `../scripts/seed.js` against `--network localhost`.
  - Per-module deployers: `deploy-attendance.js`, `deploy-workload.js`, `deploy-governance.js`, `deploy.js`.
- **Artifacts**: Compiled bytecode and ABIs land in `contracts/artifacts/`; per-network deployment metadata is written to `contracts/deployed/`.
- **Node requirement**: `engines.node >= 18`.

### Backend (`backend/`)
- **Runtime**: Python 3.11+ (per `requirements.txt` header comment).
- **Dependency management**: `requirements.txt` with pinned major/minor ranges (e.g. `Flask>=3.0,<4.0`). No virtualenv lockfile committed; development uses either `.venv/` or `venv/`.
- **Entry point**: `python run.py` boots the Flask app factory and serves via `socketio.run` (development). Production guidance in the file's docstring recommends `gunicorn -k gthread -w 1 run:app` behind a WSGI server with WebSocket support.
- **Configuration**: Environment-driven via `python-dotenv` from `backend/.env` (template at `backend/.env.example`). Keys include `FLASK_CONFIG`, `SECRET_KEY`, `PORT`, `HARDHAT_RPC_URL`, `CHAIN_ID`, `ROLE_REGISTRY_CONTRACT_ADDRESS`.
- **Database**: SQLAlchemy + PostgreSQL driver `psycopg2-binary`; migrations live as standalone SQL files (`migrate_2_*.sql`) applied outside the build.
- **Testing**: Plain pytest-style modules under `backend/test_*.py` plus `smoke_test_full.py`.

### Frontend (`frontend/`)
- **Framework**: Vite 5 + React 18 + Tailwind CSS v4 (`@tailwindcss/vite`).
- **Scripts**: `dev` (`vite`), `build` (`vite build`), `preview` (`vite preview`).
- **Dev server**: Port 5173, proxies `/api` → `http://localhost:5000` and `/socket.io` → same target with `ws: true` so the SPA talks REST + Socket.IO to the Flask backend without CORS juggling.
- **Node requirement**: `engines.node >= 18`.

### Mobile (`mobile/`)
- **Framework**: Expo Router (~58) on React Native 0.88 / React 19.3.
- **Scripts**: `start`, `android`, `ios`, `web`, `lint`, `reset-project`.
- **Config**: `app.json` + `tsconfig.json`; environment via `mobile/.env` (template at `mobile/.env.example`).

## Cross-Project Coordination

- **Root `scripts/deploy.js`**: A shared Hardhat runner that deploys the contract suite to a local network and writes addresses to `scripts/deployments/<network>.json`. It explicitly resolves `hardhat` from `contracts/node_modules` because it lives under `scripts/` at repo root.
- **Deployment flow** (documented in `scripts/deploy.js` comments):
  1. `cd contracts && npm install`
  2. `npm run node` (terminal A — keeps local chain alive)
  3. `npm run deploy:local` (terminal B — runs `scripts/deploy.js`)
  4. Copy printed `HARDHAT_RPC_URL`, `CHAIN_ID`, `ROLE_REGISTRY_CONTRACT_ADDRESS` into `backend/.env`.
- **Contract address resolution**: The backend reads deployed contract addresses from environment variables rather than parsing `artifacts/` or `deployed/` JSON at runtime.

## Conventions Observed

- Each subproject declares its Node/Python version requirements inline (`engines.node` in `package.json`, Python version comment in `requirements.txt`).
- Dependency versions are expressed as semver ranges anchored to major versions (e.g. `Flask>=3.0,<4.0`, `react-router-dom:^6.28.0`) — no global lockfile across projects.
- Development servers for all three UI/backend layers default to well-known ports: Flask 5000, Vite 5173, Hardhat local node 8545.
- Environment configuration is uniform: every layer reads from a `.env` file generated from a checked-in `.env.example` template.
- There is no top-level orchestrator script, Dockerfile, Makefile, or CI pipeline in the repository; builds are invoked per-subsystem via `npm`/`python` commands.
- Contract artifacts (`artifacts/`, `cache/`, `deployed/`) are committed alongside source, indicating a convention of shipping pre-built bytecode rather than compiling on every deployment.