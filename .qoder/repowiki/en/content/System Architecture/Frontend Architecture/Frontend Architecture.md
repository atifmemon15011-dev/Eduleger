# Frontend Architecture

<cite>
**Referenced Files in This Document**
- [main.jsx](file://frontend/src/main.jsx)
- [App.jsx](file://frontend/src/App.jsx)
- [LoginPage.jsx](file://frontend/src/pages/LoginPage.jsx)
- [RegisterPage.jsx](file://frontend/src/pages/RegisterPage.jsx)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [HodPage.jsx](file://frontend/src/pages/HodPage.jsx)
- [AdminPage.jsx](file://frontend/src/pages/AdminPage.jsx)
- [auth.js](file://frontend/src/lib/auth.js)
- [api.js](file://frontend/src/lib/api.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [PageLayout.jsx](file://frontend/src/components/PageLayout.jsx)
- [Button.jsx](file://frontend/src/components/ui/Button.jsx)
- [Card.jsx](file://frontend/src/components/ui/Card.jsx)
- [vite.config.js](file://frontend/vite.config.js)
- [package.json](file://frontend/package.json)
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
This document describes the React frontend architecture for EduLedger. It explains how routing, authentication, role-based access control, and real-time communication are organized; how functional dashboards for students, instructors, HODs, and admins are composed; and how the API client abstraction integrates with the backend and Socket.IO server. It also covers build configuration, development workflow, responsive design patterns, and reusable UI components.

## Project Structure
The frontend is a Vite + React application using Tailwind CSS and React Router. The entry point mounts the router and root app. Routing defines public pages (login, registration, setup), protected routes guarded by an authentication wrapper, and role-scoped dashboards. Functional areas are implemented as page-level components that compose shared layout and UI primitives.

```mermaid
graph TB
Main["main.jsx<br/>React entry"] --> App["App.jsx<br/>Routes + guards"]
App --> LoginPage["LoginPage.jsx"]
App --> RegisterPage["RegisterPage.jsx"]
App --> Protected["ProtectedRoutes()"]
Protected --> StudentPage["StudentPage.jsx"]
Protected --> InstructorPage["InstructorPage.jsx"]
Protected --> HodPage["HodPage.jsx"]
Protected --> AdminPage["AdminPage.jsx"]
App --> Timetable["Timetable.jsx"]
App --> Attendance["Attendance.jsx"]
App --> PageLayout["PageLayout.jsx"]
StudentPage --> Api["lib/api.js"]
InstructorPage --> Api
HodPage --> Api
AdminPage --> Api
LoginPage --> Api
RegisterPage --> Api
InstructorPage --> Socket["lib/socket.js"]
```

**Diagram sources**
- [main.jsx:8-14](file://frontend/src/main.jsx#L8-L14)
- [App.jsx:18-105](file://frontend/src/App.jsx#L18-L105)
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [RegisterPage.jsx:1-216](file://frontend/src/pages/RegisterPage.jsx#L1-L216)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

**Section sources**
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [package.json:1-28](file://frontend/package.json#L1-L28)

## Core Components
- Application shell and routing:
  - Root app defines public routes, protected route guard, and role-scoped routes.
  - Protected routes load user profile from the backend and pass it to child routes via context.
  - RoleRoute enforces allowed roles per route.
- Authentication utilities:
  - Token storage with fallback to in-memory session when localStorage is unavailable.
  - Login flow stores token and returns user object.
  - LoadUser validates supported roles and maps them to dashboard paths.
- API client:
  - Centralized fetch wrapper with Bearer token injection, JSON and FormData support, structured error class, and automatic logout on unauthorized responses.
  - File download helper for authenticated exports.
- Real-time communication:
  - Socket.IO client manages one connection per watched session, authenticates handshake with stored token, retries refused handshakes, and provides join/leave lifecycle helpers.
- Layout and UI primitives:
  - PageLayout renders consistent header, role badge, staff navigation, and content area.
  - Button and Card provide consistent styling and behavior across dashboards.

**Section sources**
- [App.jsx:18-105](file://frontend/src/App.jsx#L18-L105)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)

## Architecture Overview
The frontend follows a layered approach:
- Presentation layer: Pages and UI components render role-specific dashboards and flows.
- State and orchestration: Local component state drives flows; shared state is minimal and scoped to pages.
- Integration layer: api.js handles HTTP requests; socket.js manages WebSocket connections.
- Security layer: auth.js persists tokens and maps roles to routes; ProtectedRoutes and RoleRoute enforce access.

```mermaid
sequenceDiagram
participant User as "User"
participant Router as "React Router"
participant Guard as "ProtectedRoutes"
participant Auth as "auth.js"
participant API as "api.js"
participant Backend as "Flask /api/v1/*"
participant Socket as "socket.js"
User->>Router : Navigate to protected route
Router->>Guard : Render <ProtectedRoutes />
Guard->>Auth : getToken()
alt No token
Guard-->>Router : Redirect to /login
else Token present
Guard->>API : GET /auth/me
API->>Backend : Request with Authorization header
Backend-->>API : { user }
API-->>Guard : user
Guard-->>Router : Render child route with user context
Note over Guard,Router : RoleRoute checks user.role against allowed roles
end
User->>Socket : connectSession(sessionId)
Socket->>Auth : getToken()
Socket->>Backend : WebSocket handshake with auth.token
Backend-->>Socket : Connected or connect_error
Socket->>Socket : Retry on refused handshake
```

**Diagram sources**
- [App.jsx:18-105](file://frontend/src/App.jsx#L18-L105)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Detailed Component Analysis

### Routing and Role-Based Access Control
- Public routes: login, registration (by role), and system setup.
- Protected routes: student, instructor, HOD, admin dashboards; timetable and attendance reports.
- Protection strategy:
  - ProtectedRoutes loads user profile if a token exists and shows loading/error states.
  - RoleRoute compares the current user’s role against allowed roles (single role or array).
  - Unauthorized users are redirected to their default role path.

```mermaid
flowchart TD
Start(["Route match"]) --> CheckToken["Check token"]
CheckToken --> |No| ToLogin["Navigate to /login"]
CheckToken --> |Yes| LoadUser["Load user profile"]
LoadUser --> Error{"Load error?"}
Error --> |Yes| ShowError["Show error + retry/logout"]
Error --> |No| CheckRole["RoleRoute check"]
CheckRole --> Allowed{"Allowed?"}
Allowed --> |No| Redirect["Redirect to getRolePath(user.role)"]
Allowed --> |Yes| RenderChild["Render child route with user context"]
```

**Diagram sources**
- [App.jsx:18-105](file://frontend/src/App.jsx#L18-L105)
- [auth.js:47-70](file://frontend/src/lib/auth.js#L47-L70)

**Section sources**
- [App.jsx:18-105](file://frontend/src/App.jsx#L18-L105)
- [auth.js:47-70](file://frontend/src/lib/auth.js#L47-L70)

### Authentication Flow
- Login page:
  - Checks governance status to hint first-run setup.
  - Submits credentials to /auth/login via api.js.
  - On success, navigates to role path.
  - Handles errors and redirects automatically on 401.
- Registration pages:
  - Role-specific forms defined declaratively.
  - Client-side validation (e.g., password length).
  - POST to role-specific registration endpoints.
- Token management:
  - Stored in localStorage with in-memory fallback.
  - Logout clears token and disconnects sockets.

```mermaid
sequenceDiagram
participant User as "User"
participant Login as "LoginPage.jsx"
participant API as "api.js"
participant Auth as "auth.js"
participant Router as "React Router"
User->>Login : Submit email/password
Login->>API : POST /auth/login
API->>API : Attach Authorization header
API-->>Login : { token, user }
Login->>Auth : storeToken(token)
Login->>Router : navigate(getRolePath(user.role))
```

**Diagram sources**
- [LoginPage.jsx:55-68](file://frontend/src/pages/LoginPage.jsx#L55-L68)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [auth.js:51-62](file://frontend/src/lib/auth.js#L51-L62)

**Section sources**
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [RegisterPage.jsx:1-216](file://frontend/src/pages/RegisterPage.jsx#L1-L216)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### Student Dashboard and Attendance Flow
- Device registration:
  - Generates device ID and binds to student account.
  - Persists device and student IDs locally.
- Identity verification:
  - Captures face image and calls /attendance/verify-identity.
  - Receives verification token with expiry; computes local deadline.
- QR scan or code entry:
  - Scans live QR or enters numeric code.
  - Submits scan payload with verification token and device ID.
  - Handles already-locked attendance gracefully.
- Enrollment fallback:
  - If no usable face template, offers demo enrollment with captured photo.

```mermaid
flowchart TD
A["Start Mark Attendance"] --> B["Capture Face Image"]
B --> C["Verify Identity (/attendance/verify-identity)"]
C --> D{"Verification OK?"}
D --> |No| E["Offer Demo Enrollment"]
E --> F["Enroll Face (/student/enroll-face)"]
F --> C
D --> |Yes| G["Get Verification Token"]
G --> H["Scan QR or Enter Code"]
H --> I["Submit Scan (/attendance/scan)"]
I --> J{"Already Locked?"}
J --> |Yes| K["Show Success (already locked)"]
J --> |No| L["Show Success (new lock)"]
```

**Diagram sources**
- [StudentPage.jsx:126-218](file://frontend/src/pages/StudentPage.jsx#L126-L218)
- [StudentPage.jsx:144-184](file://frontend/src/pages/StudentPage.jsx#L144-L184)

**Section sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)

### Instructor Dashboard and Live Sessions
- Tabs:
  - Attendance Session: start sessions, project live QR, monitor roster.
  - Workload: view classes, substitute keys, zero-attendance actions.
  - Grade corrections: submit requests with IPFS evidence.
- Class polling:
  - Polls faculty classes periodically and displays last loaded data on error.
- Session lifecycle:
  - Starts session via /session/start.
  - Displays rotation seconds and session metadata.
  - Handles ended sessions and errors.

```mermaid
sequenceDiagram
participant UI as "InstructorPage.jsx"
participant API as "api.js"
participant Backend as "Flask"
participant Socket as "socket.js"
UI->>API : GET faculty classes (poll)
API-->>UI : Classes list
UI->>API : POST /session/start
API-->>UI : { session, rotation_seconds }
UI->>Socket : connectSession(session.id)
Socket->>Backend : Join room session : <id>
Backend-->>Socket : Roster updates
Socket-->>UI : Live events
```

**Diagram sources**
- [InstructorPage.jsx:43-87](file://frontend/src/pages/InstructorPage.jsx#L43-L87)
- [socket.js:31-70](file://frontend/src/lib/socket.js#L31-L70)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)

### HOD and Admin Dashboards
- HOD:
  - Timetable upload (CSV/XLSX) with validation and result summary.
  - Institution export and grade correction review.
  - Workload audit log.
- Admin:
  - Governance status readout.
  - Institution export, grade correction oversight, workload audit log.

```mermaid
classDiagram
class HodPage {
+TimetableUploadCard()
+InstitutionExportCard()
+GradeCorrectionsCard(canReview)
+WorkloadAuditLogCard()
}
class AdminPage {
+GovernanceStatusCard()
+InstitutionExportCard()
+GradeCorrectionsCard()
+WorkloadAuditLogCard()
}
HodPage --> PageLayout : "wraps"
AdminPage --> PageLayout : "wraps"
```

**Diagram sources**
- [HodPage.jsx:12-149](file://frontend/src/pages/HodPage.jsx#L12-L149)
- [AdminPage.jsx:12-85](file://frontend/src/pages/AdminPage.jsx#L12-L85)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

**Section sources**
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)

### API Client Abstraction Layer
- Base URL: /api/v1.
- Headers:
  - Adds Authorization: Bearer token when available.
  - Sets Content-Type: application/json for JSON payloads.
  - Leaves multipart boundary to browser for FormData.
- Error handling:
  - Throws ApiError with status, code, check, and details.
  - Auto-logout on 401 unless specific domain error (e.g., substitute token).
- File downloads:
  - Extracts filename from Content-Disposition and returns blob.

```mermaid
flowchart TD
Call["api(path, options)"] --> BuildHeaders["Build headers<br/>Authorization + Content-Type"]
BuildHeaders --> Fetch["fetch(BASE + path)"]
Fetch --> Parse["Parse JSON payload"]
Parse --> Ok{"response.ok?"}
Ok --> |No| HandleErr["Logout on 401 (except substitute_token)<br/>Throw ApiError"]
Ok --> |Yes| Return["Return payload"]
```

**Diagram sources**
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [api.js:72-105](file://frontend/src/lib/api.js#L72-L105)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### Real-Time Communication via Socket.IO
- Connection model:
  - One socket per session id to avoid cross-session bleed.
  - Handshake includes auth.token; refreshes token before reconnect.
- Lifecycle:
  - connectSession creates or reuses socket.
  - joinSession emits join_session event.
  - leaveSession removes listeners and disconnects.
  - disconnectSocket closes all active sockets on logout.
- Resilience:
  - Retries refused handshakes after delay.
  - Ignores transport hiccups handled by Socket.IO.

```mermaid
sequenceDiagram
participant UI as "InstructorPage.jsx"
participant Socket as "socket.js"
participant Auth as "auth.js"
participant Server as "Socket.IO Server"
UI->>Socket : connectSession(sessionId)
Socket->>Auth : getToken()
alt No token
Socket-->>UI : null
else Token present
Socket->>Server : io({ path : "/socket.io", auth : { token } })
Server-->>Socket : connect_error (if invalid/expired)
Socket->>Socket : Retry after RETRY_MS
UI->>Socket : joinSession(sessionId)
Socket->>Server : emit("join_session", { session_id })
Server-->>Socket : "student_checked_in" events
Socket-->>UI : Update roster
end
```

**Diagram sources**
- [socket.js:31-86](file://frontend/src/lib/socket.js#L31-L86)
- [InstructorPage.jsx:125-173](file://frontend/src/pages/InstructorPage.jsx#L125-L173)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

### Component Composition Patterns and Reusable UI
- Composition:
  - Pages wrap content in PageLayout for consistent header, role badge, and staff navigation.
  - Feature cards (e.g., ExportReportCard, GradeCorrectionsCard, WorkloadTab) are composed within dashboards.
- UI primitives:
  - Button supports variants, loading state, and accessibility attributes.
  - Card standardizes padding, borders, and optional footer.
- Responsive design:
  - Uses Tailwind utility classes for spacing, typography, and grid layouts.
  - Wide mode for projector-friendly views (e.g., live QR + roster).

**Section sources**
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)

## Dependency Analysis
The frontend depends on:
- React and React DOM for rendering.
- React Router for navigation and route guards.
- Socket.IO client for live attendance updates.
- Tailwind CSS for styling.
- jsQR for QR scanning.

```mermaid
graph LR
App["App.jsx"] --> Router["react-router-dom"]
App --> Auth["lib/auth.js"]
App --> Pages["pages/*"]
Pages --> API["lib/api.js"]
Pages --> Socket["lib/socket.js"]
Pages --> UI["components/ui/*"]
UI --> Tailwind["Tailwind CSS"]
```

**Diagram sources**
- [package.json:14-26](file://frontend/package.json#L14-L26)
- [App.jsx:1-17](file://frontend/src/App.jsx#L1-L17)
- [api.js:1-10](file://frontend/src/lib/api.js#L1-L10)
- [socket.js:15-16](file://frontend/src/lib/socket.js#L15-L16)

**Section sources**
- [package.json:1-28](file://frontend/package.json#L1-L28)

## Performance Considerations
- Minimize re-renders:
  - Use memoization where appropriate for expensive computations (e.g., formatted timestamps).
- Polling intervals:
  - Instructor classes poll every 5 seconds; tune based on expected update frequency.
- Socket connections:
  - Keep one socket per session to avoid unnecessary overhead and ensure clean separation of rosters.
- Network resilience:
  - Leverage Socket.IO’s built-in reconnection for transport issues; handle handshake failures explicitly.
- Storage fallback:
  - Gracefully degrade to in-memory token when localStorage is blocked.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
- Cannot reach backend:
  - Ensure Flask runs on port 5000 and Vite dev proxy forwards /api and /socket.io.
- Unauthorized redirects:
  - 401 responses trigger automatic logout and redirect to /login, except for specific domain errors like substitute token.
- Socket.IO handshake failures:
  - Verify token presence and validity; the client retries refused handshakes after a short delay.
- Timetable upload errors:
  - Validate file type (.csv/.xlsx) and required columns; inspect rejected rows and reasons.
- Governance status not initialized:
  - Follow the setup link from the login page when the system root is unlocked.

**Section sources**
- [api.js:53-64](file://frontend/src/lib/api.js#L53-L64)
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [HodPage.jsx:19-42](file://frontend/src/pages/HodPage.jsx#L19-L42)
- [LoginPage.jsx:29-37](file://frontend/src/pages/LoginPage.jsx#L29-L37)

## Conclusion
The EduLedger frontend is a modular React application with clear separation between presentation, integration, and security layers. Routing and role-based guards protect dashboards, while the API client abstracts HTTP interactions and the Socket.IO client manages live attendance updates. Shared layout and UI components ensure consistency across student, instructor, HOD, and admin experiences. The build configuration and development workflow streamline local development with same-origin proxies for both REST and WebSocket traffic.