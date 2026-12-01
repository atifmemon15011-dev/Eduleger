---
kind: dependency_management
name: Per-Workspace Dependency Manifests with Lockfiles (No Vendoring, No Private Registry)
category: dependency_management
scope:
    - '**'
source_files:
    - backend/requirements.txt
    - contracts/package.json
    - contracts/package-lock.json
    - contracts/hardhat.config.js
    - frontend/package.json
    - frontend/package-lock.json
    - mobile/package.json
    - mobile/package-lock.json
---

## Approach

EduLedger is a multi-workspace monorepo where each subproject manages its own dependencies independently:

| Workspace | Package manager | Manifest | Lockfile |
|---|---|---|---|
| Backend (Flask/Python) | pip / `requirements.txt` | `backend/requirements.txt` | none committed (`.venv/` ignored) |
| Contracts (Hardhat/Solidity) | npm | `contracts/package.json` | `contracts/package-lock.json` |
| Frontend (Vite/React SPA) | npm | `frontend/package.json` | `frontend/package-lock.json` |
| Mobile (Expo/React Native) | npm | `mobile/package.json` | `mobile/package-lock.json` |

There is no top-level lockfile or workspace tool (no `pnpm-workspace.yaml`, no `lerna`, no `pip-tools`/`Pipfile`, no Poetry). Each workspace is an independent install.

## Versioning conventions

- **Backend (`requirements.txt`)**: Uses broad upper-bounded ranges (e.g. `Flask>=3.0,<4.0`, `web3>=7.0,<8.0`, `flask-socketio>=5.3,<6.0`). The comment at the top of the file states the intent: "Keep this list minimal; add dependencies as the MVP modules are built." This pins major versions while allowing minor/patch upgrades.
- **Contracts**: OpenZeppelin contracts use caret ranges (`^5.1.0`); Hardhat and ethers devDependencies also use carets. Node engine is pinned via `"engines": { "node": ">=18" }`.
- **Frontend**: Caret ranges for all deps (`react ^18.3.1`, `vite ^5.4.11`, `tailwindcss ^4.3.3`). Node engine pinned to `>=18`.
- **Mobile**: Tilde ranges for Expo ecosystem packages (`expo ~58.0.21`, `expo-router ~58.0.28`) — these allow patch updates but not minor bumps, matching Expo's recommended policy. React/React Native core packages use exact versions (`react 19.3.0`, `react-native 0.88.1`, `react-native-reanimated 4.7.1`).

## Lockfiles and vendoring

- npm workspaces ship `package-lock.json` files under `contracts/`, `frontend/`, and `mobile/`; these are committed and used to pin transitive dependency trees.
- Python has no lockfile committed. A local virtualenv lives at `backend/.venv/` (ignored by `.gitignore`), so reproducible installs rely on the range-pinned `requirements.txt` plus whatever pip resolves at install time.
- There is no vendored third-party code in any workspace (no `vendor/`, no `lib/` snapshots of JS/CSS frameworks). All third-party code comes from public registries.

## Registries and private sources

No evidence of private registries was found:
- No `PIP_INDEX_URL`, `PYPI_MIRROR`, `pip.conf`, or `.pypirc` configuration anywhere in the repo.
- No `.npmrc` with a custom registry.
- No `GOPRIVATE` or Go module proxy overrides (Go is not used).
- Hardhat config (`contracts/hardhat.config.js`) only declares networks (`hardhat`, `localhost`); it does not configure a custom Solidity compiler source or package registry.

All dependencies resolve against the default PyPI and npm.org registries.

## Build-time vs runtime split

The backend separates concerns between runtime and test-only needs inside `requirements.txt` via comments (e.g. `# Socket.IO client - used by backend/test_socket.py`), rather than separate requirement files. The frontend and mobile projects keep build tools (`vite`, `@vitejs/plugin-react`, `typescript`) under `devDependencies`, while the contracts project puts Hardhat, ethers, and Chai matchers under `devDependencies` and only `@openzeppelin/contracts` under `dependencies`.

## Key files

- `backend/requirements.txt` — single Python manifest with range-pinned versions and inline rationale comments.
- `contracts/package.json` + `contracts/package-lock.json` — Hardhat/Ethers/OpenZeppelin stack.
- `contracts/hardhat.config.js` — Solidity compiler version (`0.8.24`) and network targets.
- `frontend/package.json` + `frontend/package-lock.json` — Vite/React/Tailwind SPA.
- `mobile/package.json` + `mobile/package-lock.json` — Expo Router app with tilde-pinned Expo SDK family.

## Constraints observed

- Node ≥ 18 is enforced for both the contracts and frontend workspaces via `engines.node`.
- Python ≥ 3.11 is documented in the first line of `backend/requirements.txt`.
- Major versions of Python packages are constrained with `<X.0` upper bounds to avoid breaking changes across majors.
- Expo ecosystem packages in the mobile app use tilde (`~`) ranges, aligning with Expo's SDK versioning policy.