---
kind: configuration_system
name: 'EduLedger Configuration System: Env-Driven Flask Profiles with Per-Client .env Files'
category: configuration_system
scope:
    - '**'
source_files:
    - backend/app/config.py
    - backend/app/__init__.py
    - backend/run.py
    - backend/.env.example
    - backend/.env
    - mobile/.env.example
    - mobile/.env
    - contracts/hardhat.config.js
---

## Overview

EduLedger uses a **pure environment-variable configuration system** across all four subprojects. There is no YAML/JSON/TOML config file format; every runtime setting is read from `os.getenv` (Python) or `process.env` (JS/TS), with `.env` files loaded by `python-dotenv` for the backend and by Expo's bundler for the mobile client. The contracts use Hardhat's native config.

## Backend (Flask)

### Core loader — `backend/app/config.py`

- Loads `backend/.env` via `dotenv.load_dotenv(BACKEND_DIR / ".env")` at import time, so `FLASK_CONFIG`, `SECRET_KEY`, `DB_URL`, etc. are available to every module that imports `app.config`.
- Defines a class hierarchy:
  - `BaseConfig` — single source of truth for every setting (Flask keys, DB URL, Redis URL, attendance rotation windows, face-match threshold, blockchain signer private keys, contract addresses, IPFS URLs, SMTP settings, CORS origins).
  - `DevelopmentConfig(BaseConfig)` — sets `DEBUG = True`.
  - `TestingConfig(BaseConfig)` — sets `TESTING = True`, `SCHEDULER_ENABLED = False`, `DB_URL = "sqlite:///:memory:"`.
  - `ProductionConfig(BaseConfig)` — sets `DEBUG = False`.
- A helper `_env_list(name, default)` parses comma-separated env vars into trimmed lists (used for `CORS_ORIGINS`).
- Boolean env vars are normalized via `.strip().lower() in {"1", "true", "yes"}` (e.g. `SCHEDULER_ENABLED`, `GRANDFATHER_OPEN_REGISTRATION`, `ALLOW_DEV_CODE_ENDPOINT`, `SMTP_USE_TLS`).
- `CONFIG_BY_NAME` maps string names to classes; unknown names raise `ValueError`.

### App factory — `backend/app/__init__.py`

- `create_app(config_name=None)` reads `FLASK_CONFIG` from the environment (defaulting to `"development"`) and looks it up in `CONFIG_BY_NAME`; an invalid name raises `ValueError("Unknown config ... Expected one of: development, testing, production.")`.
- Sets `app.config["ENVIRONMENT"] = config_name` and `app.config["SQLALCHEMY_DATABASE_URI"] = app.config["DB_URL"]`.
- Wires Flask-CORS using `CORS_ORIGINS`, initializes SQLAlchemy, registers blueprints, initializes Socket.IO with `REDIS_URL` as the message queue (or process-local when empty), and starts the scheduler.

### Entry point — `backend/run.py`

- Reads `PORT` from the environment and runs the app through `socketio.run(...)` on `0.0.0.0` with `use_reloader=False` (to avoid a second nonce-rotation scheduler process).

### Environment files

- `backend/.env.example` — canonical template documenting every variable with comments explaining purpose, defaults, and security notes (e.g. Hardhat test private keys are labeled "LOCAL TESTING ONLY").
- `backend/.env` — local overrides (PostgreSQL URL, deployed contract addresses, bootstrap secret, feature toggles like `GRANDFATHER_OPEN_REGISTRATION=true`, `ALLOW_DEV_CODE_ENDPOINT=true`, `SCHEDULER_ENABLED=false`).

### Secrets handling

- Private keys (`BACKEND_SIGNER_PRIVATE_KEY`, `INSTRUCTOR_SIGNER_PRIVATE_KEY`, `HOD_SIGNER_PRIVATE_KEY`, `EXAM_CONTROLLER_SIGNER_PRIVATE_KEY`) and `JWT_SECRET` are read from env only; no secrets are committed beyond the `.env.example` template which contains public Hardhat test keys.
- `BOOTSTRAP_ADMIN_SECRET` intentionally has no default in `config.py` — if unset, the bootstrap route is disabled entirely, enforced by the absence of a fallback value.

## Frontend (React/Vite)

The React SPA does not have its own config loader; it consumes the backend via relative `/api/v1` paths, so no frontend-specific env variables are needed beyond Vite defaults.

## Mobile (Expo)

- `mobile/.env.example` documents `EXPO_PUBLIC_API_URL=http://192.168.1.10:5000/api/v1` and explicitly warns: "EXPO_PUBLIC_* values are bundled into the app. Never put tokens/secrets here."
- `mobile/.env` holds the developer's LAN IP pointing at the local backend.
- Expo's bundler exposes these as `process.env.EXPO_PUBLIC_API_URL` at build time.

## Contracts (Hardhat)

- `contracts/hardhat.config.js` defines `solidity.version = "0.8.24"`, optimizer enabled with `runs: 200`, and two networks (`hardhat` chainId 31337, `localhost` url `http://127.0.0.1:8545`).
- Deployment scripts under `scripts/` read contract addresses from `deployed/*.json` artifacts rather than env vars.

## Conventions and Constraints

1. **All backend settings come from environment variables.** `BaseConfig` reads every value via `os.getenv(key, default)`; there is no `.yaml`/`.toml`/`.ini` config file format used at runtime.
2. **Environment profiles are selected by `FLASK_CONFIG`** with exactly three allowed values: `development`, `testing`, `production`. Any other value causes `create_app` to raise `ValueError` (enforced in `app/__init__.py`).
3. **Boolean flags are normalized** via `.strip().lower() in {"1", "true", "yes"}` — both `true` and `1` are accepted.
4. **List-valued settings use comma-separated strings** parsed by `_env_list` (e.g. `CORS_ORIGINS`).
5. **`.env` files are loaded automatically** by importing `app.config`; developers create `backend/.env` from `backend/.env.example`.
6. **Secrets must not be embedded in code.** Private keys and JWT secrets are read from env; the example `.env` contains only public Hardhat test keys, annotated as such.
7. **Bootstrap admin registration is opt-in:** `BOOTSTRAP_ADMIN_SECRET` has no default in `config.py`, so the bootstrap route is disabled unless explicitly set.
8. **Mobile env vars are public by design:** `EXPO_PUBLIC_*` variables are bundled into the Expo app bundle; the `.env.example` explicitly forbids putting tokens/secrets there.
9. **Redis is optional but required for directory registration:** When `REDIS_URL` is empty, live-attendance events stay process-local and wrong-code attempt counters fall back to process memory; however, directory-gated registration fails closed without Redis.