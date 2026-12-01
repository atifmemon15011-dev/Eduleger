Solidity contracts live under `contracts/` and are compiled by Hardhat (`hardhat.config.js`, Solidity 0.8.24 with optimizer enabled) into `artifacts/`. Five top-level contracts form the platform:
- `GovernanceRegistry.sol` — immutable root-admin lock deployed first; no AccessControl, only deployer can call `lockRoot` once.
- `EduLedgerRoles.sol` — shared role registry extending OpenZeppelin `AccessControl`, defining STUDENT / INSTRUCTOR / HOD / EXAM_CONTROLLER roles.
- `AttendanceLedger.sol` — per-student+session immutability anchor using `AccessControl` (BACKEND_ROLE).
- `RecordAuditTrail.sol` — multi-sig anti-tamper audit trail consuming the same role set.
- `WorkloadLedger.sol` — faculty workload ledger.

Each contract has a sibling test file under `test/` and a dedicated deployment script under `scripts/` (`deploy-governance.js`, `deploy-attendance.js`, `deploy-workload.js`, `deploy.js` for RecordAuditTrail). Deployment scripts read pre-seeded addresses from `deployed/accounts.json`, grant roles via the deployed contract's own role APIs, then write `{address, abi, roles}` metadata to `deployed/<Contract>.json` for the off-chain backend. Build outputs and dependency artifacts (OpenZeppelin v5) are cached in `artifacts/` and `cache/`.