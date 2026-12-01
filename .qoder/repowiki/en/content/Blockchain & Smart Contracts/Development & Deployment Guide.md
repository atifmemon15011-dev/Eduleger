# Development & Deployment Guide

<cite>
**Referenced Files in This Document**
- [README.md](file://README.md)
- [hardhat.config.js](file://contracts/hardhat.config.js)
- [package.json](file://contracts/package.json)
- [deploy.js](file://scripts/deploy.js)
- [seed.js](file://scripts/seed.js)
- [deploy-attendance.js](file://contracts/scripts/deploy-attendance.js)
- [deploy-governance.js](file://contracts/scripts/deploy-governance.js)
- [deploy-workload.js](file://contracts/scripts/deploy-workload.js)
- [seed-accounts.js](file://contracts/scripts/seed-accounts.js)
- [AttendanceLedger.test.js](file://contracts/test/AttendanceLedger.test.js)
- [GovernanceRegistry.test.js](file://contracts/test/GovernanceRegistry.test.js)
- [RecordAuditTrail.test.js](file://contracts/test/RecordAuditTrail.test.js)
- [WorkloadLedger.test.js](file://contracts/test/WorkloadLedger.test.js)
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
This guide documents the blockchain development and deployment workflow for the EduLedger project, focusing on the Hardhat-based smart contract environment under `contracts/`. It explains how to set up the local development environment, configure Hardhat, run tests, manage accounts, deploy contracts, seed roles, and initialize contract state. It also covers common issues, debugging techniques, and performance considerations for the Solidity contracts and their test suite.

The repository includes:
- Smart contracts and Hardhat configuration under `contracts/`
- Top-level deployment and seeding scripts under `scripts/`
- Backend and frontend code that consume deployed contracts
- A comprehensive test suite using Mocha and Chai

## Project Structure
The blockchain-related code is primarily located in:
- `contracts/`: Solidity contracts, Hardhat configuration, deployment scripts, and tests
- `scripts/`: Top-level deployment and seeding scripts used by the npm scripts defined in `contracts/package.json`

```mermaid
graph TB
subgraph "Contracts Project"
HHC["hardhat.config.js"]
PKG["package.json"]
SOL["Solidity Contracts"]
TESTS["Test Suite"]
DEPLOY_SCRIPTS["Deployment Scripts"]
SEED_ACCOUNTS["seed-accounts.js"]
end
subgraph "Top-Level Scripts"
TOP_DEPLOY["scripts/deploy.js"]
TOP_SEED["scripts/seed.js"]
end
PKG --> HHC
PKG --> TOP_DEPLOY
PKG --> TOP_SEED
PKG --> DEPLOY_SCRIPTS
PKG --> TESTS
DEPLOY_SCRIPTS --> SOL
TOP_DEPLOY --> SOL
TOP_SEED --> SOL
TESTS --> SOL
SEED_ACCOUNTS --> DEPLOY_SCRIPTS
```

**Diagram sources**
- [hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [package.json:10-20](file://contracts/package.json#L10-L20)
- [deploy.js:1-66](file://scripts/deploy.js#L1-L66)
- [seed.js:1-71](file://scripts/seed.js#L1-L71)
- [deploy-attendance.js:1-80](file://contracts/scripts/deploy-attendance.js#L1-L80)
- [deploy-governance.js:1-86](file://contracts/scripts/deploy-governance.js#L1-L86)
- [deploy-workload.js:1-81](file://contracts/scripts/deploy-workload.js#L1-L81)
- [seed-accounts.js:1-121](file://contracts/scripts/seed-accounts.js#L1-L121)

**Section sources**
- [README.md:20-28](file://README.md#L20-L28)
- [README.md:36-58](file://README.md#L36-L58)
- [package.json:1-32](file://contracts/package.json#L1-L32)

## Core Components
This section summarizes the key components involved in development and deployment:

- Hardhat configuration and compiler settings
- Network definitions for local development
- NPM scripts for compiling, testing, running a local node, and deploying contracts
- Account seeding script for deterministic local test accounts
- Per-contract deployment scripts that grant roles and export artifacts
- Test suites validating access control, proposal workflows, and idempotency rules

Key responsibilities:
- `hardhat.config.js`: Configures Solidity version, optimizer, and networks
- `package.json`: Defines commands for compile, node, test, and deployments
- `scripts/deploy.js`: Deploys the role registry and writes deployment metadata
- `scripts/seed.js`: Seeds demo roles into the role registry
- `contracts/scripts/deploy-*.js`: Deploy individual module contracts and grant roles
- `contracts/scripts/seed-accounts.js`: Export labeled local test accounts
- Tests: Validate contract behavior and access control

**Section sources**
- [hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [package.json:10-20](file://contracts/package.json#L10-L20)
- [deploy.js:24-58](file://scripts/deploy.js#L24-L58)
- [seed.js:25-63](file://scripts/seed.js#L25-L63)
- [deploy-attendance.js:23-72](file://contracts/scripts/deploy-attendance.js#L23-L72)
- [deploy-governance.js:33-78](file://contracts/scripts/deploy-governance.js#L33-L78)
- [deploy-workload.js:23-73](file://contracts/scripts/deploy-workload.js#L23-L73)
- [seed-accounts.js:29-113](file://contracts/scripts/seed-accounts.js#L29-L113)

## Architecture Overview
The development workflow uses Hardhat as the central toolchain:
- Local chain via `hardhat node`
- Contract compilation with Solidity 0.8.24 and optimizer enabled
- Role-based access control through a role registry
- Module contracts (attendance, audit trail, workload) that depend on roles
- Tests running against an in-process Hardhat network

```mermaid
graph TB
Dev["Developer"]
HH["Hardhat CLI"]
Node["Local Hardhat Node<br/>http://127.0.0.1:8545"]
Compiler["Solidity Compiler<br/>v0.8.24 + Optimizer"]
Roles["EduLedgerRoles"]
Attendance["AttendanceLedger"]
Audit["RecordAuditTrail"]
Workload["WorkloadLedger"]
Governance["GovernanceRegistry"]
Tests["Mocha/Chai Test Suite"]
Dev --> HH
HH --> Compiler
HH --> Node
HH --> Tests
HH --> Roles
Roles --> Attendance
Roles --> Audit
Roles --> Workload
Governance -. bootstrap .-> Governance
```

**Diagram sources**
- [hardhat.config.js:8-27](file://contracts/hardhat.config.js#L8-L27)
- [deploy.js:33-36](file://scripts/deploy.js#L33-L36)
- [deploy-attendance.js:31-34](file://contracts/scripts/deploy-attendance.js#L31-L34)
- [deploy-governance.js:41-44](file://contracts/scripts/deploy-governance.js#L41-L44)
- [deploy-workload.js:31-34](file://contracts/scripts/deploy-workload.js#L31-L34)
- [RecordAuditTrail.test.js:35-46](file://contracts/test/RecordAuditTrail.test.js#L35-L46)

## Detailed Component Analysis

### Hardhat Environment Setup and Configuration
- Solidity compiler version is pinned to 0.8.24 with optimizer enabled and runs set to 200.
- Networks configured:
  - `hardhat`: In-process network used by tests and one-off scripts
  - `localhost`: Persistent local chain at http://127.0.0.1:8545 with chainId 31337

Recommended setup steps:
1. Install dependencies in `contracts/`
2. Compile contracts
3. Start the local chain
4. Seed accounts and roles
5. Deploy module contracts

```mermaid
flowchart TD
Start(["Start"]) --> Install["Install dependencies<br/>npm install"]
Install --> Compile["Compile contracts<br/>npm run compile"]
Compile --> Node["Start local chain<br/>npm run node"]
Node --> SeedAccounts["Seed labeled accounts<br/>npm run seed:accounts"]
SeedAccounts --> DeployRoles["Deploy role registry<br/>npm run deploy:local"]
DeployRoles --> SeedRoles["Seed demo roles<br/>npm run seed:local"]
SeedRoles --> DeployModules["Deploy module contracts<br/>attendance / audit-trail / workload"]
DeployModules --> End(["Ready for backend integration"])
```

**Diagram sources**
- [hardhat.config.js:8-27](file://contracts/hardhat.config.js#L8-L27)
- [package.json:10-20](file://contracts/package.json#L10-L20)
- [README.md:36-58](file://README.md#L36-L58)

**Section sources**
- [hardhat.config.js:1-30](file://contracts/hardhat.config.js#L1-L30)
- [package.json:1-32](file://contracts/package.json#L1-L32)
- [README.md:36-58](file://README.md#L36-L58)

### Testing Framework Usage
The test suite uses Mocha and Chai with Hardhat’s Ethers integration. Tests run against the in-process Hardhat network without requiring a separate local node.

Highlights:
- AttendanceLedger tests verify attendance locking, duplicate prevention, and access control
- RecordAuditTrail tests validate multi-sig proposal lifecycle, signature counting, and execution
- GovernanceRegistry tests enforce one-time root admin lock and deployer-only authorization
- WorkloadLedger tests confirm workload logging and idempotency

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant HH as "Hardhat Test Runner"
participant Net as "In-Process Hardhat Network"
participant T as "Test Suite"
participant C as "Contract Factory"
Dev->>HH : npm test
HH->>Net : Start in-process network
HH->>T : Load test files
T->>C : Deploy fresh contracts per test
T->>Net : Call functions and assert events/errors
Net-->>T : Receipts and state
T-->>HH : Pass/Fail results
HH-->>Dev : Test report
```

**Diagram sources**
- [AttendanceLedger.test.js:1-57](file://contracts/test/AttendanceLedger.test.js#L1-L57)
- [RecordAuditTrail.test.js:1-273](file://contracts/test/RecordAuditTrail.test.js#L1-L273)
- [GovernanceRegistry.test.js:1-64](file://contracts/test/GovernanceRegistry.test.js#L1-L64)
- [WorkloadLedger.test.js:1-66](file://contracts/test/WorkloadLedger.test.js#L1-L66)

**Section sources**
- [README.md:78-91](file://README.md#L78-L91)
- [AttendanceLedger.test.js:13-56](file://contracts/test/AttendanceLedger.test.js#L13-L56)
- [RecordAuditTrail.test.js:35-46](file://contracts/test/RecordAuditTrail.test.js#L35-L46)
- [GovernanceRegistry.test.js:10-22](file://contracts/test/GovernanceRegistry.test.js#L10-L22)
- [WorkloadLedger.test.js:13-25](file://contracts/test/WorkloadLedger.test.js#L13-L25)

### Account Management and Seeding
The account seeding script exports the first five default Hardhat test accounts with labels:
- Deployer
- Instructor
- HOD
- Exam Controller
- Student1

It prints private keys to the console (local test only) and writes labeled addresses to `contracts/deployed/accounts.json`.

```mermaid
flowchart TD
Start(["Run seed:accounts"]) --> Derive["Derive accounts from Hardhat config"]
Derive --> Warn{"Enough accounts available?"}
Warn --> |No| PrintWarn["Print warning about missing accounts"]
Warn --> |Yes| BuildOutput["Build labeled accounts object"]
PrintWarn --> BuildOutput
BuildOutput --> WriteFile["Write accounts.json (addresses only)"]
WriteFile --> End(["Done"])
```

**Diagram sources**
- [seed-accounts.js:45-60](file://contracts/scripts/seed-accounts.js#L45-L60)
- [seed-accounts.js:63-113](file://contracts/scripts/seed-accounts.js#L63-L113)

**Section sources**
- [seed-accounts.js:1-121](file://contracts/scripts/seed-accounts.js#L1-L121)
- [README.md:267-283](file://README.md#L267-L283)

### Deployment Procedures for Different Networks
The project supports local development networks (`hardhat` and `localhost`). The configuration defines these networks and sets chainId 31337 for both.

Deployment flow:
1. Start the local chain
2. Seed labeled accounts
3. Deploy role registry
4. Seed demo roles
5. Deploy module contracts (attendance, audit trail, workload)
6. Optionally deploy governance registry last to keep existing addresses stable

```mermaid
sequenceDiagram
participant Dev as "Developer"
participant HH as "Hardhat CLI"
participant Node as "Local Chain"
participant Roles as "EduLedgerRoles"
participant Modules as "Module Contracts"
Dev->>HH : npm run node
HH->>Node : Start JSON-RPC at 127.0.0.1 : 8545
Dev->>HH : npm run seed : accounts
Dev->>HH : npm run deploy : local
HH->>Roles : Deploy role registry
Dev->>HH : npm run seed : local
HH->>Roles : Grant demo roles
Dev->>HH : npm run deploy : attendance
HH->>Modules : Deploy AttendanceLedger + grant BACKEND_ROLE
Dev->>HH : npm run deploy : audit-trail
HH->>Modules : Deploy RecordAuditTrail + grant roles
Dev->>HH : npm run deploy : workload
HH->>Modules : Deploy WorkloadLedger + grant BACKEND_ROLE
Dev->>HH : npm run deploy : governance
HH->>Modules : Deploy GovernanceRegistry (last)
```

**Diagram sources**
- [hardhat.config.js:18-27](file://contracts/hardhat.config.js#L18-L27)
- [deploy.js:24-58](file://scripts/deploy.js#L24-L58)
- [seed.js:31-63](file://scripts/seed.js#L31-L63)
- [deploy-attendance.js:23-72](file://contracts/scripts/deploy-attendance.js#L23-L72)
- [deploy-governance.js:33-78](file://contracts/scripts/deploy-governance.js#L33-L78)
- [deploy-workload.js:23-73](file://contracts/scripts/deploy-workload.js#L23-L73)

**Section sources**
- [hardhat.config.js:18-27](file://contracts/hardhat.config.js#L18-L27)
- [README.md:36-58](file://README.md#L36-L58)
- [deploy.js:24-58](file://scripts/deploy.js#L24-L58)
- [deploy-attendance.js:23-72](file://contracts/scripts/deploy-attendance.js#L23-L72)
- [deploy-governance.js:33-78](file://contracts/scripts/deploy-governance.js#L33-L78)
- [deploy-workload.js:23-73](file://contracts/scripts/deploy-workload.js#L23-L73)

### Contract Initialization Processes
Each deployment script performs initialization tasks after deploying its target contract:
- AttendanceLedger: Grants `BACKEND_ROLE` to the deployer (trusted backend signer during local dev)
- RecordAuditTrail: Grants `INSTRUCTOR_ROLE`, `HOD_ROLE`, and `EXAM_CONTROLLER_ROLE` based on `accounts.json`
- WorkloadLedger: Grants `BACKEND_ROLE` to the deployer
- GovernanceRegistry: Deploys unlocked; root admin is set later via a bootstrap process

```mermaid
flowchart TD
Deploy["Deploy Contract"] --> InitCheck{"Initialization Required?"}
InitCheck --> |AttendanceLedger| GrantBackend["Grant BACKEND_ROLE to deployer"]
InitCheck --> |RecordAuditTrail| GrantRoles["Grant INSTRUCTOR/HOD/EXAM_CONTROLLER roles"]
InitCheck --> |WorkloadLedger| GrantBackendW["Grant BACKEND_ROLE to deployer"]
InitCheck --> |GovernanceRegistry| UnlockState["Leave unlocked for bootstrap"]
GrantBackend --> Export["Export address + ABI"]
GrantRoles --> Export
GrantBackendW --> Export
UnlockState --> Export
Export --> Done(["Artifact written"])
```

**Diagram sources**
- [deploy-attendance.js:36-48](file://contracts/scripts/deploy-attendance.js#L36-L48)
- [deploy-governance.js:46-53](file://contracts/scripts/deploy-governance.js#L46-L53)
- [deploy-workload.js:36-49](file://contracts/scripts/deploy-workload.js#L36-L49)
- [deploy.js:50-58](file://scripts/deploy.js#L50-L58)

**Section sources**
- [deploy-attendance.js:23-72](file://contracts/scripts/deploy-attendance.js#L23-L72)
- [deploy-governance.js:33-78](file://contracts/scripts/deploy-governance.js#L33-L78)
- [deploy-workload.js:23-73](file://contracts/scripts/deploy-workload.js#L23-L73)
- [deploy.js:24-58](file://scripts/deploy.js#L24-L58)

### Seeding Scripts for Initializing Contract State
The top-level seeding script binds Hardhat’s pre-funded test accounts to roles in the role registry:
- Account 1: Instructor
- Account 2: HOD
- Account 3: Exam Controller

It reads the deployment file for the current network and calls the role registry to register roles if not already present.

```mermaid
flowchart TD
Start(["Run seed:local"]) --> ReadDeploy["Read deployments/<network>.json"]
ReadDeploy --> CheckFile{"Deployment file exists?"}
CheckFile --> |No| Error["Throw error: run deploy step first"]
CheckFile --> |Yes| LoadRoles["Load EduLedgerRoles contract"]
LoadRoles --> Iterate["Iterate demo actors"]
Iterate --> CheckRole{"Role already registered?"}
CheckRole --> |Yes| Skip["Skip actor"]
CheckRole --> |No| Register["Register role for account"]
Register --> Next["Next actor"]
Skip --> Next
Next --> End(["Demo roles seeded"])
```

**Diagram sources**
- [seed.js:31-63](file://scripts/seed.js#L31-L63)

**Section sources**
- [seed.js:1-71](file://scripts/seed.js#L1-L71)

## Dependency Analysis
The following diagram shows how the NPM scripts depend on Hardhat and the deployment/seeding scripts:

```mermaid
graph TB
PKG["contracts/package.json"]
COMP["compile"]
NODE["node"]
TEST["test"]
D_LOCAL["deploy:local"]
S_LOCAL["seed:local"]
S_ACCTS["seed:accounts"]
D_AUDIT["deploy:audit-trail"]
D_ATT["deploy:attendance"]
D_WKLD["deploy:workload"]
D_GOV["deploy:governance"]
PKG --> COMP
PKG --> NODE
PKG --> TEST
PKG --> D_LOCAL
PKG --> S_LOCAL
PKG --> S_ACCTS
PKG --> D_AUDIT
PKG --> D_ATT
PKG --> D_WKLD
PKG --> D_GOV
```

**Diagram sources**
- [package.json:10-20](file://contracts/package.json#L10-L20)

**Section sources**
- [package.json:1-32](file://contracts/package.json#L1-L32)

## Performance Considerations
- Solidity compiler optimization is enabled with 200 runs, which reduces deployment and execution gas costs for frequently called functions.
- Tests run against an in-process Hardhat network, avoiding overhead of external nodes and enabling fast iteration.
- For production-like performance analysis, consider:
  - Using `hardhat coverage` to identify hot paths
  - Profiling gas usage with Hardhat’s built-in tools or external analyzers
  - Minimizing storage writes and loops in critical paths
  - Using events for off-chain indexing instead of heavy on-chain queries

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Deployment connection errors: Ensure the local Hardhat node is running before deploying or seeding.
- Port conflicts: Stop previous processes or adjust ports for backend/frontend services.
- MetaMask connection: Add a custom network pointing to http://127.0.0.1:8545 with chainId 31337 and import demo accounts.
- Missing deployment files: Run the deploy step first so seeding scripts can read the deployment metadata.

Additional tips:
- Use `npm run seed:accounts` to refresh labeled accounts when resetting the local chain.
- Verify role grants after deployment by checking exported artifacts and on-chain state.
- When deploying GovernanceRegistry last, ensure existing addresses remain stable across redeploys.

**Section sources**
- [README.md:313-322](file://README.md#L313-L322)
- [README.md:267-283](file://README.md#L267-L283)
- [deploy.js:61-65](file://scripts/deploy.js#L61-L65)
- [seed.js:35-39](file://scripts/seed.js#L35-L39)

## Conclusion
The EduLedger blockchain workflow centers around a well-configured Hardhat environment with clear separation between role management and module contracts. The provided scripts streamline local development, testing, and deployment, while the test suite ensures correctness of access control and business logic. By following the steps outlined here, developers can reliably set up local environments, run tests, manage accounts, and deploy contracts for each module.

[No sources needed since this section summarizes without analyzing specific files]