# API Integration & Client Layer

<cite>
**Referenced Files in This Document**
- [api.js](file://frontend/src/lib/api.js)
- [auth.js](file://frontend/src/lib/auth.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [attendanceMessages.js](file://frontend/src/lib/attendanceMessages.js)
- [gradesMessages.js](file://frontend/src/lib/gradesMessages.js)
- [api.js](file://mobile/lib/api.js)
- [auth.js](file://mobile/lib/auth.js)
- [messages.js](file://mobile/lib/messages.js)
- [attendance.js](file://mobile/lib/attendance.js)
- [auth.py](file://backend/app/api/auth.py)
- [attendance.py](file://backend/app/api/attendance.py)
- [grades.py](file://backend/app/api/grades.py)
- [sockets.py](file://backend/app/sockets.py)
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
This document explains the API integration and client-side communication layer across the web frontend, mobile app, and Flask backend. It covers:
- REST API client implementation for both browser and Expo mobile environments
- Request/response handling, structured error propagation, and retry strategies
- Authentication flow, JWT token management, session persistence, and logout behavior
- Message formatting for attendance and grades operations
- WebSocket integration for live attendance updates
- Security considerations, request interception patterns, and performance optimizations

The goal is to help developers understand how clients call the backend, how errors are represented and displayed, and how real-time features integrate with authentication and sessions.

## Project Structure
The API integration spans three layers:
- Frontend (React/Vite): HTTP client, auth helpers, Socket.IO client, and user-facing error messages
- Mobile (Expo/React Native): HTTP client, secure storage-backed auth, biometric-driven attendance flow, and localized messages
- Backend (Flask): REST endpoints for authentication, attendance, grades, and a Socket.IO server for live attendance

```mermaid
graph TB
subgraph "Frontend"
F_API["lib/api.js"]
F_AUTH["lib/auth.js"]
F_SOCKET["lib/socket.js"]
F_ATT_MSG["lib/attendanceMessages.js"]
F_GRADES_MSG["lib/gradesMessages.js"]
end
subgraph "Mobile"
M_API["lib/api.js"]
M_AUTH["lib/auth.js"]
M_ATT["lib/attendance.js"]
M_MSG["lib/messages.js"]
end
subgraph "Backend"
B_AUTH["app/api/auth.py"]
B_ATT["app/api/attendance.py"]
B_GRADES["app/api/grades.py"]
B_WS["app/sockets.py"]
end
F_API --> B_AUTH
F_API --> B_ATT
F_API --> B_GRADES
F_SOCKET --> B_WS
M_API --> B_AUTH
M_API --> B_ATT
M_API --> B_GRADES
M_ATT --> M_API
M_AUTH --> M_API
```

**Diagram sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [gradesMessages.js:1-30](file://frontend/src/lib/gradesMessages.js#L1-L30)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)
- [messages.js:1-253](file://mobile/lib/messages.js#L1-L253)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)
- [messages.js:1-253](file://mobile/lib/messages.js#L1-L253)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

## Core Components
- Frontend REST client: A small fetch wrapper that attaches bearer tokens, serializes JSON or FormData, throws a structured `ApiError`, handles 401 redirects, and supports authenticated file downloads.
- Mobile REST client: An environment-aware fetch wrapper with configurable base URL, timeout, structured error mapping, and an injected unauthorized handler for logout coordination.
- Auth modules: Store and retrieve JWTs; validate roles; refresh user profile; handle logout and session restoration; map roles to dashboard routes.
- WebSocket client: Per-session Socket.IO connections with handshake authentication, retry on refused handshakes, room-based scoping, and cleanup on logout/unmount.
- Backend auth endpoints: Registration, login, and current-user profile; issue 8-hour HS256 JWTs; protect routes via decorator-based middleware.
- Attendance endpoints: Identity verification, QR/code check-in, device binding checks, rotating nonce validation, rate limiting, and on-chain locking.
- Grades endpoints: Post-deadline correction proposals, HOD approval/rejection, row locking, IPFS evidence pinning, and audit-trail mirroring.
- Live attendance WebSocket server: Authenticates sockets via JWT handshake, enforces conductor/observer roles per session, emits check-in events, and safely swallows emit failures.

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

## Architecture Overview
The system uses a layered architecture:
- Clients send REST requests to `/api/v1` endpoints. The frontend proxies same-origin in development; the mobile app uses an environment variable for the API URL.
- Authentication is JWT-based. Clients attach `Authorization: Bearer <token>` to protected requests.
- Attendance flows combine short-lived identity tokens, rotating nonces, device binding, and on-chain locking.
- Real-time attendance updates use Socket.IO rooms named after session IDs.
- Grade corrections involve IPFS evidence, on-chain audit trail, and local database mirrors with row locks.

```mermaid
sequenceDiagram
participant UI as "Client UI"
participant FE_API as "Frontend api.js"
participant MOBILE_API as "Mobile api.js"
participant AUTH as "Backend /auth"
participant ATT as "Backend /attendance"
participant GRADES as "Backend /grades"
participant WS as "Backend sockets.py"
UI->>FE_API : GET /auth/me
FE_API->>AUTH : Bearer token
AUTH-->>FE_API : {user, profile}
UI->>MOBILE_API : POST /students/identity/challenge
MOBILE_API->>AUTH : No auth required
AUTH-->>MOBILE_API : {challenge, expires_in}
UI->>MOBILE_API : POST /attendance/scan
MOBILE_API->>ATT : {verification_token, device_id, session_id, nonce|numeric_code}
ATT-->>MOBILE_API : {status, transaction_hash, checked_in_at}
UI->>WS : connect({auth : {token}})
WS-->>UI : joined + count
WS-->>UI : student_checked_in
```

**Diagram sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [auth.py:390-472](file://backend/app/api/auth.py#L390-L472)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sockets.py:74-143](file://backend/app/sockets.py#L74-L143)

## Detailed Component Analysis

### REST API Client: Frontend
Responsibilities:
- Base path `/api/v1`
- Attach bearer token from `getToken()`
- Serialize JSON body or pass FormData unchanged
- Throw `ApiError(status, payload)` with fields like `error`, `check`, `message`, and raw details
- On 401 (except substitute-token domain), clear session and redirect to `/login`
- Provide `apiDownload(path, fallbackName)` for authenticated blob downloads

Error handling:
- Network errors become `ApiError(0, {error: "network_error"})`
- Non-JSON responses are tolerated but logged implicitly by callers
- Structured backend errors propagate through `payload`

Security:
- Authorization header only when token exists
- Logout clears token and disconnects live sockets

```mermaid
flowchart TD
Start(["Call api(path, options)"]) --> BuildHeaders["Attach Authorization if token exists"]
BuildHeaders --> SerializeBody{"FormData?"}
SerializeBody --> |Yes| UseFormData["Use FormData as-is"]
SerializeBody --> |No| JsonBody["Set Content-Type JSON and stringify"]
UseFormData --> Fetch["fetch(BASE + path, options)"]
JsonBody --> Fetch
Fetch --> TryParse["Try response.json()"]
TryParse --> Ok{"response.ok?"}
Ok --> |No| Handle401{"Status 401 and not substitute_token?"}
Handle401 --> |Yes| Logout["logout() and redirect to /login"]
Handle401 --> |No| ThrowErr["throw ApiError(status, payload)"]
Ok --> |Yes| ReturnPayload["return payload"]
```

**Diagram sources**
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### REST API Client: Mobile
Responsibilities:
- Resolve base URL from environment variable
- Injected auth callbacks (`getToken`, `onUnauthorized`) avoid circular imports
- Timeout via `AbortController` (20 seconds)
- Parse text response into JSON; reject invalid JSON
- Map 401 with `check === "auth"` to `onUnauthorized` for logout coordination
- Preserve backend error shape in `ApiError`

Security:
- Only add `Authorization` when `auth=true`
- Unauthorized handler ensures consistent logout even if native storage fails

```mermaid
flowchart TD
StartM(["Call api(path, options)"]) --> CheckEnv{"API_URL set?"}
CheckEnv --> |No| ThrowConfig["throw ApiError(configuration/missing_api_url)"]
CheckEnv --> |Yes| BuildReq["Build headers + optional Bearer token"]
BuildReq --> FetchM["fetch(API_URL + path, {signal})"]
FetchM --> Timeout{"AbortError?"}
Timeout --> |Yes| ThrowTimeout["throw ApiError(network/request_timeout)"]
Timeout --> |No| Parse["Parse text -> JSON"]
Parse --> OkM{"response.ok?"}
OkM --> |No| Handle401M{"Status 401 and payload.check === 'auth'?"}
Handle401M --> |Yes| CallLogout["onUnauthorized(error, requestToken)"]
CallLogout --> ThrowErrM["throw ApiError(status, payload)"]
Handle401M --> |No| ThrowErrM
OkM --> |Yes| ValidateJson{"payload null?"}
ValidateJson --> |Yes| ThrowInvalid["throw ApiError(response/invalid_json)"]
ValidateJson --> |No| ReturnM["return payload"]
```

**Diagram sources**
- [api.js:23-86](file://mobile/lib/api.js#L23-L86)

**Section sources**
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)

### Authentication Flow and Token Management
Frontend:
- Login calls `/auth/login`, validates returned token and role path, stores token in localStorage (with fallback to in-memory if storage blocked)
- `loadUser` calls `/auth/me` to refresh profile and validate supported role
- Logout clears token, removes storage item, and disconnects all live sockets

Mobile:
- Uses `expo-secure-store` for persistent token storage
- `restoreSession` loads saved session, requires student role, then validates via `/auth/me`
- `login` calls `/auth/login` without auth header, validates token presence, then calls `loadUser`
- `logout` clears in-memory state and deletes secure store entry
- Unauthorized handler coordinates logout when backend returns 401 with `check === "auth"`

Backend:
- `/auth/login` issues HS256 JWT with 8-hour expiry and includes user info
- `/auth/me` requires valid JWT and returns user/profile data

```mermaid
sequenceDiagram
participant FE as "Frontend auth.js"
participant MO as "Mobile auth.js"
participant API as "REST client"
participant AUTH as "Backend /auth"
FE->>API : POST /auth/login {email, password}
API->>AUTH : POST /auth/login
AUTH-->>API : {token, user, expiresIn}
API-->>FE : {token, user}
FE->>FE : storeToken(token)
MO->>API : POST /auth/login {email, password}
API->>AUTH : POST /auth/login
AUTH-->>API : {token, user}
API-->>MO : {token, user}
MO->>MO : requireStudent(user)
MO->>API : GET /auth/me
API->>AUTH : GET /auth/me (Bearer)
AUTH-->>API : {user, profile}
API-->>MO : {user, profile}
MO->>MO : SecureStore.setItemAsync(session)
```

**Diagram sources**
- [auth.js:51-70](file://frontend/src/lib/auth.js#L51-L70)
- [auth.js:94-114](file://mobile/lib/auth.js#L94-L114)
- [auth.js:116-146](file://mobile/lib/auth.js#L116-L146)
- [auth.py:390-472](file://backend/app/api/auth.py#L390-L472)

**Section sources**
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [auth.py:390-472](file://backend/app/api/auth.py#L390-L472)

### Attendance Operations: Message Formatting and Request Flow
Message formatting:
- Frontend maps backend `{check, error}` pairs to human-readable strings via `attendanceMessages.js`
- Mobile maps similar keys via `messages.js.errors` and provides localized UX copy

Request flow:
- Step 1: Device identity verification produces a short-lived verification token
- Step 2: Attendance scan accepts either QR-derived `{session_id, nonce}` or typed `numeric_code`; resolves ambiguous codes; enforces device binding; performs on-chain lock; mirrors locally and emits live event

```mermaid
sequenceDiagram
participant UI as "Attendance UI"
participant ATT_JS as "mobile/attendance.js"
participant API as "mobile/lib/api.js"
participant ATT as "Backend /attendance"
participant WS as "Backend sockets.py"
UI->>ATT_JS : verifyDeviceIdentity()
ATT_JS->>API : GET /students/identity/challenge
API->>ATT : GET /students/identity/challenge
ATT-->>API : {challenge, expires_in}
API-->>ATT_JS : {challenge, expires_in}
ATT_JS->>ATT_JS : HMAC-SHA256(secret, challenge : deviceId)
ATT_JS->>API : POST /students/verify-identity-device {device_id, challenge, response}
API->>ATT : POST /students/verify-identity-device
ATT-->>API : {verification_token, expires_in}
API-->>ATT_JS : {verification_token, deviceId, expiresAt}
UI->>ATT_JS : submitAttendanceScan({token, deviceId, sessionId?, nonce?|numericCode?})
ATT_JS->>API : POST /attendance/scan
API->>ATT : POST /attendance/scan
ATT-->>API : {status, transaction_hash, checked_in_at}
API-->>ATT_JS : {status, ...}
ATT-->>WS : emit_checked_in(session_id, payload)
WS-->>UI : student_checked_in
```

**Diagram sources**
- [attendance.js:126-183](file://mobile/lib/attendance.js#L126-L183)
- [attendance.py:70-164](file://backend/app/api/attendance.py#L70-L164)
- [attendance.py:167-390](file://backend/app/api/attendance.py#L167-L390)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

**Section sources**
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [messages.js:119-243](file://mobile/lib/messages.js#L119-L243)
- [attendance.js:126-183](file://mobile/lib/attendance.js#L126-L183)
- [attendance.py:70-390](file://backend/app/api/attendance.py#L70-L390)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

### Grades Operations: Correction Proposals and Approvals
Key behaviors:
- Faculty propose grade corrections with justification; proposal is pinned to IPFS and recorded on the audit trail
- Row-level locking prevents concurrent modifications; stale values are rejected
- HOD approves (on-chain execution) or rejects (off-chain); approve updates the grade and unlocks the row
- Errors include detailed `check/error` codes for UI mapping

```mermaid
flowchart TD
StartG(["Propose correction"]) --> Validate["Validate student_id, course_code, new_grade, justification"]
Validate --> LockGrade["SELECT FOR UPDATE on Grade"]
LockGrade --> Exists{"Grade exists?"}
Exists --> |No| NotFound["Return grade_not_found"]
Exists --> |Yes| LockedCheck{"Already locked?"}
LockedCheck --> |Yes| Locked["Return grade_locked"]
LockedCheck --> |No| SameGrade{"new_grade == old_grade?"}
SameGrade --> |Yes| Unchanged["Return grade_unchanged"]
SameGrade --> |No| PinIPFS["Pin evidence to IPFS"]
PinIPFS --> AuditTrail["Propose change on RecordAuditTrail"]
AuditTrail --> MirrorDB["Create Proposal mirror + lock Grade"]
MirrorDB --> Success["Return status, correction, ipfs_cid, tx hash"]
```

**Diagram sources**
- [grades.py:112-254](file://backend/app/api/grades.py#L112-L254)

**Section sources**
- [gradesMessages.js:1-30](file://frontend/src/lib/gradesMessages.js#L1-L30)
- [grades.py:112-457](file://backend/app/api/grades.py#L112-L457)

### WebSocket Integration for Live Attendance
Client behavior:
- One socket per watched session; connection keyed by session ID
- Handshake includes `{token}`; refreshed before each attempt
- Refused handshake triggers retry after 3 seconds; transport hiccups rely on Socket.IO’s own retries
- Joining a session subscribes to its room; leaving cleans up listeners and timers

Server behavior:
- Connect requires valid JWT; otherwise connection is refused
- Join allows conductors and observer roles; others receive `join_error`
- Emission helpers never raise; failures are logged so check-ins remain unaffected

```mermaid
sequenceDiagram
participant FE as "Frontend socket.js"
participant WS as "Backend sockets.py"
FE->>WS : io.connect({path : "/socket.io", auth : {token}})
WS->>WS : decode JWT
alt Valid token
WS-->>FE : connected
FE->>WS : emit("join_session", {session_id})
WS->>WS : authorize role/conductor
WS-->>FE : "joined" + count + is_active
WS-->>FE : "student_checked_in"
else Invalid token
WS-->>FE : connect_error
FE->>FE : retry after 3s with fresh token
end
```

**Diagram sources**
- [socket.js:31-61](file://frontend/src/lib/socket.js#L31-L61)
- [sockets.py:74-143](file://backend/app/sockets.py#L74-L143)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [sockets.py:1-167](file://backend/app/sockets.py#L1-L167)

### Retry Mechanisms and Error Management Strategies
- Frontend REST: Throws `ApiError` with structured payload; 401 triggers logout and redirect; network errors are surfaced consistently
- Mobile REST: 20-second timeout; invalid JSON handled; 401 with `check === "auth"` triggers configured logout callback
- WebSocket: Refused handshake retried every 3 seconds with fresh token; transport errors rely on Socket.IO defaults
- Attendance: Rate limits for wrong numeric codes; session lifecycle checks; device binding checks; on-chain lock idempotency
- Grades: Row locking prevents race conditions; IPFS and audit-trail failures return actionable errors

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [socket.js:18-61](file://frontend/src/lib/socket.js#L18-L61)
- [attendance.py:37-67](file://backend/app/api/attendance.py#L37-L67)
- [attendance.py:278-311](file://backend/app/api/attendance.py#L278-L311)
- [grades.py:153-236](file://backend/app/api/grades.py#L153-L236)

## Dependency Analysis
```mermaid
graph LR
FE_API["frontend/lib/api.js"] --> FE_AUTH["frontend/lib/auth.js"]
FE_SOCKET["frontend/lib/socket.js"] --> FE_AUTH
FE_ATT_MSG["frontend/lib/attendanceMessages.js"] --> FE_API
FE_GRADES_MSG["frontend/lib/gradesMessages.js"] --> FE_API
MO_API["mobile/lib/api.js"] --> MO_AUTH["mobile/lib/auth.js"]
MO_ATT["mobile/lib/attendance.js"] --> MO_API
MO_MSG["mobile/lib/messages.js"] --> MO_ATT
B_AUTH["backend/app/api/auth.py"] --> B_EXT["extensions + models + services.auth"]
B_ATT["backend/app/api/attendance.py"] --> B_SOCK["backend/app/sockets.py"]
B_GRADES["backend/app/api/grades.py"] --> B_REC["backend/app/api/records.py"]
```

**Diagram sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [attendanceMessages.js:1-111](file://frontend/src/lib/attendanceMessages.js#L1-L111)
- [gradesMessages.js:1-30](file://frontend/src/lib/gradesMessages.js#L1-L30)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)
- [messages.js:1-253](file://mobile/lib/messages.js#L1-L253)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [api.js:1-87](file://mobile/lib/api.js#L1-L87)
- [auth.js:1-161](file://mobile/lib/auth.js#L1-L161)
- [attendance.js:1-184](file://mobile/lib/attendance.js#L1-L184)
- [messages.js:1-253](file://mobile/lib/messages.js#L1-L253)
- [auth.py:1-595](file://backend/app/api/auth.py#L1-L595)
- [attendance.py:1-390](file://backend/app/api/attendance.py#L1-L390)
- [grades.py:1-457](file://backend/app/api/grades.py#L1-L457)

## Performance Considerations
- Minimize unnecessary re-authentication: reuse stored tokens and refresh only when needed
- Prefer room-scoped WebSocket subscriptions to reduce broadcast overhead
- Batch UI updates around socket events to avoid excessive re-renders
- Use timeouts on mobile to prevent hanging requests under poor connectivity
- Avoid heavy synchronous work in hot paths (e.g., face embedding should be offloaded where possible)
- Cache read-only data (timetable, grades list) with explicit refresh controls

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Network unreachable:
  - Frontend: Ensure Flask is running and Vite proxy is configured
  - Mobile: Verify `EXPO_PUBLIC_API_URL`, Wi-Fi, and firewall settings
- 401 Unauthorized:
  - Frontend: Session cleared and redirected to login
  - Mobile: Unauthorized handler logs out and surfaces message
- WebSocket refused handshake:
  - Ensure a valid JWT is present; client retries with fresh token
- Attendance code mismatch:
  - Rescan QR or wait for rotation; avoid typing wrong codes repeatedly due to rate limits
- Grade correction conflicts:
  - Refresh the list; ensure no pending correction locks the grade
- Blockchain unavailability:
  - Hardhat node must be running; retry after restoring connectivity

**Section sources**
- [api.js:36-64](file://frontend/src/lib/api.js#L36-L64)
- [api.js:67-105](file://frontend/src/lib/api.js#L67-L105)
- [api.js:23-86](file://mobile/lib/api.js#L23-L86)
- [socket.js:47-61](file://frontend/src/lib/socket.js#L47-L61)
- [attendance.py:278-311](file://backend/app/api/attendance.py#L278-L311)
- [grades.py:153-236](file://backend/app/api/grades.py#L153-L236)

## Conclusion
The API integration layer provides consistent, secure, and user-friendly communication between clients and the backend. The frontend and mobile clients share common patterns for token handling, structured error reporting, and role-based access. Attendance and grades workflows combine short-lived tokens, rotating nonces, device binding, and on-chain anchoring for integrity. Real-time updates are delivered via Socket.IO with robust authentication and safe emission handling. By following the documented flows and error mappings, developers can build reliable integrations and deliver clear feedback to users.

[No sources needed since this section summarizes without analyzing specific files]