# External Integrations

<cite>
**Referenced Files in This Document**
- [blockchain.py](file://backend/app/services/blockchain.py)
- [ipfs.py](file://backend/app/services/ipfs.py)
- [ipfs_api.py](file://backend/app/api/ipfs.py)
- [sockets.py](file://backend/app/sockets.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [config.py](file://backend/app/config.py)
- [AttendanceLedger.sol](file://contracts/contracts/AttendanceLedger.sol)
- [socket_client.js](file://frontend/src/lib/socket.js)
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
This document explains the external system integrations used by EduLedger:
- Blockchain integration with Web3.py for Ethereum interactions, smart contract communication, and transaction management.
- IPFS storage integration for decentralized evidence storage, CID-based content addressing, and gateway configuration.
- WebSocket server implementation for real-time live attendance broadcasting using Socket.IO.
- Error handling strategies, retry mechanisms, and monitoring approaches for these external dependencies.

The goal is to make these integrations understandable for both developers and non-technical stakeholders while preserving precise technical details.

## Project Structure
External integrations are implemented primarily in backend services, a Solidity smart contract, and a frontend Socket.IO client:
- Backend blockchain client: `backend/app/services/blockchain.py`
- Backend IPFS client: `backend/app/services/ipfs.py`
- IPFS API endpoint: `backend/app/api/ipfs.py`
- Live attendance WebSocket handlers: `backend/app/sockets.py`
- Live attendance shared logic: `backend/app/services/live_attendance.py`
- Configuration: `backend/app/config.py`
- Smart contract: `contracts/contracts/AttendanceLedger.sol`
- Frontend Socket.IO client: `frontend/src/lib/socket.js`

```mermaid
graph TB
subgraph "Frontend"
FE_Socket["Live Attendance Client<br/>frontend/src/lib/socket.js"]
end
subgraph "Backend"
API_IPFS["IPFS Upload Endpoint<br/>backend/app/api/ipfs.py"]
Sockets["WebSocket Handlers<br/>backend/app/sockets.py"]
LiveAttendance["Live Attendance Logic<br/>backend/app/services/live_attendance.py"]
IPFS_Client["IPFS Client<br/>backend/app/services/ipfs.py"]
Blockchain_Client["Blockchain Client<br/>backend/app/services/blockchain.py"]
Config["Configuration<br/>backend/app/config.py"]
end
subgraph "External Systems"
Ethereum["Ethereum Node<br/>Hardhat RPC"]
IPFS_Local["Local IPFS Daemon<br/>Kubo"]
Web3Storage["Web3.Storage Fallback"]
Contract["AttendanceLedger.sol"]
end
FE_Socket --> Sockets
API_IPFS --> IPFS_Client
Sockets --> LiveAttendance
Blockchain_Client --> Ethereum
IPFS_Client --> IPFS_Local
IPFS_Client --> Web3Storage
Blockchain_Client --> Contract
Config --> Blockchain_Client
Config --> IPFS_Client
Config --> Sockets
```

**Diagram sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [ipfs.py:13-25](file://backend/app/services/ipfs.py#L13-L25)
- [ipfs_api.py:10-17](file://backend/app/api/ipfs.py#L10-L17)
- [sockets.py:24-35](file://backend/app/sockets.py#L24-L35)
- [live_attendance.py:19-33](file://backend/app/services/live_attendance.py#L19-L33)
- [config.py:84-153](file://backend/app/config.py#L84-L153)
- [AttendanceLedger.sol:22-84](file://contracts/contracts/AttendanceLedger.sol#L22-L84)
- [socket_client.js:15-18](file://frontend/src/lib/socket.js#L15-L18)

**Section sources**
- [blockchain.py:1-140](file://backend/app/services/blockchain.py#L1-L140)
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [ipfs_api.py:1-84](file://backend/app/api/ipfs.py#L1-L84)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)
- [config.py:1-195](file://backend/app/config.py#L1-L195)
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)
- [socket_client.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Core Components
This section summarizes each integration component and its responsibilities.

### Blockchain Integration (Web3.py)
- Connects to an Ethereum node via HTTP provider configured through environment variables.
- Loads the AttendanceLedger ABI and address from deployment artifacts or explicit configuration.
- Provides read-only checks (`isLocked`) and write transactions (`lockAttendance`) signed by a backend signer account.
- Wraps failures into structured errors with machine-readable codes.

**Section sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [config.py:84-105](file://backend/app/config.py#L84-L105)

### IPFS Storage Integration
- Pins evidence files to a local Kubo IPFS daemon first; falls back to Web3.Storage if the local daemon is unreachable.
- Returns a content identifier (CID) and constructs a public gateway URL.
- Enforces file type and size limits at the API layer before attempting upload.
- Raises structured errors with codes such as `ipfs_daemon_unreachable`, `web3_storage_unauthorized`, and `ipfs_upload_failed`.

**Section sources**
- [ipfs.py:1-25](file://backend/app/services/ipfs.py#L1-L25)
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)
- [ipfs.py:122-147](file://backend/app/services/ipfs.py#L122-L147)
- [ipfs_api.py:19-83](file://backend/app/api/ipfs.py#L19-L83)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

### WebSocket Server (Socket.IO)
- Authenticates connections using JWT provided in the handshake payload.
- Manages per-session rooms named `session:<id>` for live attendance broadcasting.
- Authorizes who can join sessions based on roles and conductor identity.
- Emits events like `student_checked_in` and `session_ended` without failing the core check-in flow when transport fails.

**Section sources**
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [sockets.py:44-67](file://backend/app/sockets.py#L44-L67)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

### Live Attendance Shared Logic
- Determines session conductor identity across regular attendance sessions and workload sessions.
- Records check-ins idempotently and builds payloads for live event emission.
- Provides attendee lists and counts consumed by both REST endpoints and WebSocket handlers.

**Section sources**
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [live_attendance.py:86-124](file://backend/app/services/live_attendance.py#L86-L124)

### Frontend Socket.IO Client
- Creates one socket per watched session and authenticates via JWT in the handshake.
- Subscribes to the appropriate room and handles connection retries when tokens expire or transport fails.
- Cleans up sockets when panels unmount or users log out.

**Section sources**
- [socket_client.js:1-14](file://frontend/src/lib/socket.js#L1-L14)
- [socket_client.js:31-61](file://frontend/src/lib/socket.js#L31-L61)
- [socket_client.js:64-85](file://frontend/src/lib/socket.js#L64-L85)

## Architecture Overview
The external integration architecture connects frontend clients, backend services, and decentralized systems.

```mermaid
sequenceDiagram
participant Student as "Student Device"
participant BackendAPI as "Backend API"
participant BlockchainClient as "Blockchain Client"
participant EthereumNode as "Ethereum Node"
participant Contract as "AttendanceLedger.sol"
participant LiveService as "Live Attendance Service"
participant WS as "WebSocket Server"
participant InstructorUI as "Instructor UI"
Student->>BackendAPI : Submit attendance
BackendAPI->>BlockchainClient : lockAttendance(student_id, session_id)
BlockchainClient->>EthereumNode : Send signed transaction
EthereumNode-->>Contract : Execute lockAttendance()
Contract-->>EthereumNode : Emit AttendanceLocked
EthereumNode-->>BlockchainClient : Transaction receipt
BlockchainClient-->>BackendAPI : {transaction_hash, block_number, locked_at}
BackendAPI->>LiveService : record_check_in(...)
LiveService-->>WS : emit_checked_in(payload)
WS-->>InstructorUI : student_checked_in event
```

**Diagram sources**
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)
- [AttendanceLedger.sol:67-84](file://contracts/contracts/AttendanceLedger.sol#L67-L84)
- [live_attendance.py:58-83](file://backend/app/services/live_attendance.py#L58-L83)
- [sockets.py:146-153](file://backend/app/sockets.py#L146-L153)

## Detailed Component Analysis

### Blockchain Integration Using Web3.py
The blockchain client encapsulates Ethereum connectivity, artifact loading, contract interaction, and transaction signing. It uses Web3.py’s HTTP provider with a short timeout for initial connectivity checks, loads the ABI and address from deployment artifacts or explicit configuration, and raises structured errors for network and configuration issues.

Key behaviors:
- Connectivity validation against `HARDHAT_RPC_URL`.
- Artifact resolution from `ATTENDANCE_LEDGER_ARTIFACT` or default path.
- Address resolution from `CONTRACT_ADDRESSES.attendance_engine` or artifact.
- Read-only view call `isLocked` for pre-checks.
- Write transaction `lockAttendance` with gas estimation, nonce management, chain ID, and raw transaction signing.
- Receipt status verification and block timestamp retrieval.

```mermaid
flowchart TD
Start(["lockAttendance Entry"]) --> LoadLedger["Load W3 + Contract"]
LoadLedger --> Signer["Create Signer from Private Key"]
Signer --> EstimateGas["Estimate Gas"]
EstimateGas --> BuildTx["Build Transaction<br/>from, nonce, chainId, gas, gasPrice"]
BuildTx --> SignTx["Sign Transaction"]
SignTx --> SendTx["Send Raw Transaction"]
SendTx --> WaitReceipt["Wait for Receipt"]
WaitReceipt --> StatusCheck{"Receipt Status OK?"}
StatusCheck --> |No| RaiseError["Raise BlockchainError"]
StatusCheck --> |Yes| GetBlock["Get Block Timestamp"]
GetBlock --> ReturnResult["Return tx hash, block number, locked_at, signer"]
```

**Diagram sources**
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

**Section sources**
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [blockchain.py:74-139](file://backend/app/services/blockchain.py#L74-L139)
- [config.py:84-105](file://backend/app/config.py#L84-L105)

### Smart Contract Communication Patterns
The AttendanceLedger contract enforces immutability and no-resubmission semantics:
- Role-based access control restricts attendance anchoring to the backend role.
- A mapping tracks whether a student+session pair is already locked.
- The `lockAttendance` function reverts with a custom error if resubmission is attempted.
- The `isLocked` view allows off-chain checks before sending transactions.

```mermaid
classDiagram
class AttendanceLedger {
+bytes32 BACKEND_ROLE
-mapping~uint256,uint256,bool~ _locked
+constructor(admin)
+lockAttendance(studentId, sessionId)
+isLocked(studentId, sessionId) bool
<<event>> AttendanceLocked(studentId, sessionId, timestamp)
<<error>> AttendanceAlreadyLocked(studentId, sessionId)
}
```

**Diagram sources**
- [AttendanceLedger.sol:22-101](file://contracts/contracts/AttendanceLedger.sol#L22-L101)

**Section sources**
- [AttendanceLedger.sol:1-103](file://contracts/contracts/AttendanceLedger.sol#L1-L103)

### Transaction Management
Transaction management includes:
- Gas estimation with a safety margin.
- Nonce derivation from the signer’s current transaction count.
- Chain ID enforcement.
- Raw transaction signing and submission.
- Receipt waiting with timeout.
- Structured error mapping for known revert reasons.

```mermaid
flowchart TD
Entry(["Transaction Entry"]) --> Estimate["Estimate Gas"]
Estimate --> Build["Build Transaction"]
Build --> Sign["Sign Transaction"]
Sign --> Send["Send Raw Transaction"]
Send --> Wait["Wait for Receipt"]
Wait --> CheckStatus{"Status == 1?"}
CheckStatus --> |No| MapRevert["Map Revert to Code"]
CheckStatus --> |Yes| ExtractMeta["Extract tx hash, block number, timestamp"]
MapRevert --> Exit(["Exit with Error"])
ExtractMeta --> ExitOK(["Exit with Result"])
```

**Diagram sources**
- [blockchain.py:96-139](file://backend/app/services/blockchain.py#L96-L139)

**Section sources**
- [blockchain.py:85-139](file://backend/app/services/blockchain.py#L85-L139)

### IPFS Storage Integration
The IPFS client supports two backends:
- Local Kubo daemon via `/api/v0/add`.
- Web3.Storage free-tier fallback via `/upload`.

Upload strategy:
- Try local daemon first.
- If connection-level failure occurs, fall back to Web3.Storage.
- If both fail, raise a combined error code `ipfs_upload_failed`.

```mermaid
flowchart TD
Start(["upload_to_ipfs Entry"]) --> TryLocal["Try Local Kubo Daemon"]
TryLocal --> LocalSuccess{"Local Success?"}
LocalSuccess --> |Yes| ReturnCID["Return CID"]
LocalSuccess --> |No| CheckCode{"Error Code = ipfs_daemon_unreachable?"}
CheckCode --> |No| RaiseLocalError["Raise IPFSUploadError"]
CheckCode --> |Yes| TryFallback["Try Web3.Storage"]
TryFallback --> FallbackSuccess{"Fallback Success?"}
FallbackSuccess --> |Yes| ReturnCID
FallbackSuccess --> |No| CombineErrors["Raise ipfs_upload_failed with both messages"]
```

**Diagram sources**
- [ipfs.py:122-147](file://backend/app/services/ipfs.py#L122-L147)
- [ipfs.py:37-70](file://backend/app/services/ipfs.py#L37-L70)
- [ipfs.py:73-119](file://backend/app/services/ipfs.py#L73-L119)

**Section sources**
- [ipfs.py:1-147](file://backend/app/services/ipfs.py#L1-L147)
- [ipfs_api.py:19-83](file://backend/app/api/ipfs.py#L19-L83)
- [config.py:148-153](file://backend/app/config.py#L148-L153)

### Gateway Configuration
Gateway URLs are configurable:
- `IPFS_API_URL`: Local Kubo daemon API endpoint.
- `IPFS_GATEWAY_URL`: Public gateway base URL.
- `WEB3_STORAGE_TOKEN`: Optional bearer token for Web3.Storage fallback.

These values are loaded from environment variables and used by the IPFS client and API layer.

**Section sources**
- [config.py:148-153](file://backend/app/config.py#L148-L153)

### WebSocket Server Implementation
The WebSocket server provides real-time attendance updates:
- Connection authentication via JWT in the handshake payload.
- Room-per-session model using `session:<id>`.
- Authorization rules allowing faculty conductors and observers (HOD/ADMIN).
- Safe emit helpers that log failures without breaking the core check-in flow.

```mermaid
sequenceDiagram
participant Client as "Frontend Client"
participant WS as "WebSocket Server"
participant Auth as "JWT Decoder"
participant DB as "Database"
participant Live as "Live Attendance Service"
Client->>WS : connect(auth={token})
WS->>Auth : decode(token)
Auth-->>WS : claims or None
alt Valid Token
WS->>DB : get session
DB-->>WS : session or None
alt Session Exists
WS->>Live : check conductor / observer
Live-->>WS : authorized
WS-->>Client : joined event
else Session Missing
WS-->>Client : join_error
end
else Invalid Token
WS-->>Client : refuse connection
end
```

**Diagram sources**
- [sockets.py:49-88](file://backend/app/sockets.py#L49-L88)
- [sockets.py:98-143](file://backend/app/sockets.py#L98-L143)
- [live_attendance.py:36-55](file://backend/app/services/live_attendance.py#L36-L55)

**Section sources**
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)
- [live_attendance.py:1-124](file://backend/app/services/live_attendance.py#L1-L124)

### Socket.IO Integration Patterns
Frontend patterns:
- One socket per session to avoid cross-room event leakage.
- JWT refreshed before reconnect attempts.
- Retry timer for refused handshakes due to expired tokens.
- Cleanup on panel unmount and logout.

```mermaid
flowchart TD
Init(["connectSession(sessionId)"]) --> GetToken["Get Stored JWT"]
GetToken --> HasToken{"Token Present?"}
HasToken --> |No| ReturnNull["Return null"]
HasToken --> |Yes| Existing{"Existing Socket?"}
Existing --> |Yes| UpdateAuth["Update auth.token"]
UpdateAuth --> ConnectIfNot["Connect if not connected"]
Existing --> |No| CreateSocket["Create io({path, auth})"]
CreateSocket --> OnError["On connect_error: schedule retry"]
ConnectIfNot --> ReturnSocket["Return socket"]
OnError --> ReturnSocket
```

**Diagram sources**
- [socket_client.js:31-61](file://frontend/src/lib/socket.js#L31-L61)

**Section sources**
- [socket_client.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Dependency Analysis
External dependencies and their relationships:
- Backend depends on Ethereum node via Web3.py.
- Backend depends on IPFS local daemon and optionally Web3.Storage.
- Frontend depends on Socket.IO client and backend WebSocket server.
- Configuration centralizes all external service settings.

```mermaid
graph LR
Config["Config"] --> Blockchain["Blockchain Client"]
Config --> IPFS["IPFS Client"]
Config --> Sockets["WebSocket Server"]
Blockchain --> Ethereum["Ethereum Node"]
IPFS --> Kubo["Local IPFS Daemon"]
IPFS --> Web3Storage["Web3.Storage"]
Sockets --> Frontend["Frontend Socket.IO Client"]
```

**Diagram sources**
- [config.py:84-153](file://backend/app/config.py#L84-L153)
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [ipfs.py:13-25](file://backend/app/services/ipfs.py#L13-L25)
- [sockets.py:24-35](file://backend/app/sockets.py#L24-L35)
- [socket_client.js:15-18](file://frontend/src/lib/socket.js#L15-L18)

**Section sources**
- [config.py:84-153](file://backend/app/config.py#L84-L153)
- [blockchain.py:10-71](file://backend/app/services/blockchain.py#L10-L71)
- [ipfs.py:13-25](file://backend/app/services/ipfs.py#L13-L25)
- [sockets.py:24-35](file://backend/app/sockets.py#L24-L35)
- [socket_client.js:15-18](file://frontend/src/lib/socket.js#L15-L18)

## Performance Considerations
- Blockchain connectivity checks use a short timeout to fail fast when nodes are unreachable.
- Transaction gas estimation includes a safety margin to reduce reversion risk.
- IPFS uploads use separate timeouts for local daemon and Web3.Storage to balance responsiveness and reliability.
- WebSocket emits are wrapped in safe handlers to prevent transport failures from impacting core business logic.
- Frontend socket connections are scoped per session to minimize event overlap and improve scalability.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Blockchain unavailable: Ensure the Ethereum node is running and reachable at `HARDHAT_RPC_URL`; verify contract address and ABI configuration.
- Attendance already locked: Indicates duplicate submission; handle gracefully on the client side.
- IPFS daemon unreachable: Start the local IPFS daemon or configure `WEB3_STORAGE_TOKEN` for fallback.
- Web3.Storage unauthorized: Verify the bearer token and permissions.
- WebSocket connection refused: Ensure JWT is valid and present in the handshake; refresh tokens as needed.

**Section sources**
- [blockchain.py:35-71](file://backend/app/services/blockchain.py#L35-L71)
- [blockchain.py:112-139](file://backend/app/services/blockchain.py#L112-L139)
- [ipfs.py:46-70](file://backend/app/services/ipfs.py#L46-L70)
- [ipfs.py:89-119](file://backend/app/services/ipfs.py#L89-L119)
- [sockets.py:74-88](file://backend/app/sockets.py#L74-L88)
- [socket_client.js:47-59](file://frontend/src/lib/socket.js#L47-L59)

## Conclusion
EduLedger’s external integrations combine Web3.py for Ethereum interactions, IPFS for decentralized evidence storage, and Socket.IO for real-time attendance broadcasting. Each integration follows consistent error-handling patterns, uses configurable endpoints, and includes retry and fallback mechanisms to improve resilience. The architecture separates concerns between backend services, smart contracts, and frontend clients, making it maintainable and observable.

[No sources needed since this section summarizes without analyzing specific files]