# Application Architecture

<cite>
**Referenced Files in This Document**
- [main.jsx](file://frontend/src/main.jsx)
- [App.jsx](file://frontend/src/App.jsx)
- [vite.config.js](file://frontend/vite.config.js)
- [package.json](file://frontend/package.json)
- [auth.js](file://frontend/src/lib/auth.js)
- [api.js](file://frontend/src/lib/api.js)
- [socket.js](file://frontend/src/lib/socket.js)
- [LoginPage.jsx](file://frontend/src/pages/LoginPage.jsx)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [PageLayout.jsx](file://frontend/src/components/PageLayout.jsx)
- [Button.jsx](file://frontend/src/components/ui/Button.jsx)
- [Card.jsx](file://frontend/src/components/ui/Card.jsx)
- [CodeEntryForm.jsx](file://frontend/src/components/student/CodeEntryForm.jsx)
- [LiveSessionCard.jsx](file://frontend/src/components/instructor/LiveSessionCard.jsx)
- [workload.js](file://frontend/src/lib/workload.js)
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
This document describes the React + Vite frontend architecture for the EduLedger application. It explains how routing, authentication, role-based access control, API integration, and live WebSocket connections are organized. It also documents component composition patterns, prop interfaces, event handling strategies, build configuration, development workflow, and deployment considerations.

The frontend is a single-page application that:
- Authenticates users with JWT tokens stored in local storage or session memory.
- Protects routes and enforces role-based access using React Router.
- Calls backend REST endpoints through a centralized fetch wrapper.
- Connects to Socket.IO for live attendance sessions.
- Uses shared UI primitives and page shells for consistent layout and behavior.

## Project Structure
The frontend follows a feature-oriented structure under `frontend/src`:
- `src/main.jsx` bootstraps React, React Router, and the root app.
- `src/App.jsx` defines public and protected routes, role guards, and navigation.
- `src/pages` contains route-level components such as login, registration, student dashboard, instructor dashboard, timetable, and attendance report pages.
- `src/components` holds reusable UI primitives and domain-specific widgets.
- `src/lib` centralizes cross-cutting concerns: HTTP client, authentication helpers, Socket.IO client, and domain utilities.
- `vite.config.js` configures plugins, dev server proxying, and WebSocket upgrades.
- `package.json` declares dependencies, scripts, and Node engine requirements.

```mermaid
graph TB
Main["main.jsx<br/>React bootstrap"] --> App["App.jsx<br/>Routes & guards"]
App --> Pages["pages/*<br/>Route components"]
App --> Layout["components/PageLayout.jsx<br/>Dashboard shell"]
Pages --> UI["components/ui/*<br/>Button, Card, Spinner, Banner"]
Pages --> Domain["components/*<br/>Domain widgets"]
Pages --> LibAuth["lib/auth.js<br/>Token & user flow"]
Pages --> LibApi["lib/api.js<br/>Fetch wrapper"]
Pages --> LibSocket["lib/socket.js<br/>Socket.IO client"]
LibApi --> Backend["Flask API /api/v1"]
LibSocket --> WS["Socket.IO /socket.io"]
```

**Diagram sources**
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

**Section sources**
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)
- [package.json:1-28](file://frontend/package.json#L1-L28)

## Core Components
- Application factory and routing: The root app composes public routes (login, register, setup) and protected routes guarded by an authentication check and role authorization.
- Protected route guard: Loads the current user from the backend when a token exists, shows loading/error states, and passes user context to nested routes.
- Role-based access control: A role route component checks the user’s role against allowed roles and redirects to the correct dashboard path.
- Authentication helper: Stores and retrieves JWT tokens, maps roles to dashboard paths, performs login, and loads the current user profile.
- API client: Adds Authorization headers, handles JSON and FormData, throws structured errors, and logs out on unauthorized responses.
- WebSocket client: Manages per-session Socket.IO connections, authenticates handshakes with the stored token, and reconnects on handshake failures.
- Page layout: Provides a consistent header, role badge, staff navigation, logout action, and content area for dashboards.

Key responsibilities:
- Routing and guards: App.jsx
- Auth state and persistence: auth.js
- HTTP requests and error normalization: api.js
- Live attendance events: socket.js
- Dashboard shell: PageLayout.jsx
- Login flow: LoginPage.jsx
- Student attendance flow: StudentPage.jsx
- Instructor session management: InstructorPage.jsx

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

## Architecture Overview
The frontend uses React Router for declarative routing, React Context via Outlet for passing authenticated user data, and a thin HTTP layer over fetch. Development uses Vite’s proxy to forward API and WebSocket traffic to the Flask backend.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Router as "React Router"
participant Guard as "ProtectedRoutes"
participant Auth as "auth.js"
participant API as "api.js"
participant Backend as "Flask API"
participant Socket as "socket.js"
Browser->>Router : Navigate to protected route
Router->>Guard : Render <ProtectedRoutes />
Guard->>Auth : getToken()
alt Token present
Guard->>Auth : loadUser()
Auth->>API : GET /auth/me
API->>Backend : Request with Bearer token
Backend-->>API : User object
API-->>Auth : User object
Auth-->>Guard : User object
Guard-->>Router : Outlet with user context
else No token
Guard->>Router : Redirect to /login
end
```

**Diagram sources**
- [App.jsx:18-72](file://frontend/src/App.jsx#L18-L72)
- [auth.js:51-70](file://frontend/src/lib/auth.js#L51-L70)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

## Detailed Component Analysis

### Application Factory and Routing
- Entry point: main.jsx renders the root app inside BrowserRouter.
- Root app: App.jsx defines public routes and a protected route group.
- Protected routes: ProtectedRoutes validates the token, loads the user, and exposes user context to child routes.
- Role route: RoleRoute compares the current user’s role with allowed roles and redirects to the mapped dashboard path.

```mermaid
flowchart TD
Start(["App entry"]) --> Public["Public routes<br/>/login, /register/*, /setup"]
Public --> Protected["Protected routes group"]
Protected --> Guard["ProtectedRoutes<br/>token + loadUser"]
Guard --> RoleCheck["RoleRoute<br/>role allowed?"]
RoleCheck --> |Yes| Page["Render page component"]
RoleCheck --> |No| Redirect["Navigate to role path"]
Guard --> |No token| Login["Redirect to /login"]
```

**Diagram sources**
- [main.jsx:8-14](file://frontend/src/main.jsx#L8-L14)
- [App.jsx:18-100](file://frontend/src/App.jsx#L18-L100)
- [auth.js:47-49](file://frontend/src/lib/auth.js#L47-L49)

**Section sources**
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [auth.js:47-49](file://frontend/src/lib/auth.js#L47-L49)

### Authentication Flow
- Login page: Validates inputs, calls login(), navigates to the role-mapped path, and displays governance status hints.
- Auth helper: Stores token, maps roles to paths, and loads the current user profile.
- API client: Attaches Authorization header and logs out on 401 unless the error indicates a substitute token issue.

```mermaid
sequenceDiagram
participant User as "User"
participant Login as "LoginPage.jsx"
participant Auth as "auth.js"
participant API as "api.js"
participant Backend as "Flask API"
User->>Login : Submit email/password
Login->>Auth : login(email, password)
Auth->>API : POST /auth/login
API->>Backend : Request with body
Backend-->>API : { token, user }
API-->>Auth : Response
Auth->>Auth : storeToken(token)
Auth-->>Login : user
Login->>Login : navigate(getRolePath(user.role))
```

**Diagram sources**
- [LoginPage.jsx:55-68](file://frontend/src/pages/LoginPage.jsx#L55-L68)
- [auth.js:51-62](file://frontend/src/lib/auth.js#L51-L62)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [LoginPage.jsx:1-135](file://frontend/src/pages/LoginPage.jsx#L1-L135)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### Protected Routes and Role-Based Access Control
- ProtectedRoutes ensures a valid token and user before rendering children.
- RoleRoute enforces allowed roles and redirects to the appropriate dashboard path.
- PageLayout provides staff navigation and conditional links based on user role.

```mermaid
classDiagram
class ProtectedRoutes {
+state token
+state user
+state error
+render()
}
class RoleRoute {
+prop role
+render()
}
class PageLayout {
+prop role
+prop title
+prop description
+prop wide
+handleLogout()
}
ProtectedRoutes --> RoleRoute : "wraps"
RoleRoute --> PageLayout : "renders pages"
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [PageLayout.jsx:15-49](file://frontend/src/components/PageLayout.jsx#L15-L49)

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

### API Integration and Error Handling
- Base URL: All requests go to `/api/v1`.
- Headers: Authorization header is added when a token exists; JSON bodies are stringified; FormData is passed directly.
- Errors: Non-2xx responses throw ApiError with structured fields; 401 triggers logout and redirect except for specific domain cases.
- Downloads: A dedicated function handles authenticated file downloads and extracts filenames.

```mermaid
flowchart TD
Call["api(path, options)"] --> Build["Build headers/body"]
Build --> Fetch["fetch(BASE + path)"]
Fetch --> Ok{"response.ok?"}
Ok --> |No| HandleErr["Parse payload<br/>Handle 401 logout<br/>Throw ApiError"]
Ok --> |Yes| Parse["Parse JSON"]
Parse --> Return["Return payload"]
```

**Diagram sources**
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [api.js:72-105](file://frontend/src/lib/api.js#L72-L105)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### WebSocket Integration for Live Attendance
- Per-session sockets: One connection per watched session, joined into a room named after the session ID.
- Handshake auth: Each connection sends `{ token }` during handshake; reconnection retries with fresh token.
- Lifecycle: connectSession creates or refreshes a socket; joinSession emits join_session; leaveSession disconnects and cleans up; disconnectSocket closes all sockets.

```mermaid
sequenceDiagram
participant Panel as "LiveAttendancePanel"
participant SocketLib as "socket.js"
participant Server as "Flask Socket.IO"
Panel->>SocketLib : joinSession(sessionId)
SocketLib->>SocketLib : connectSession(sessionId)
SocketLib->>Server : io({ path : "/socket.io", auth : { token } })
Server-->>SocketLib : connect_error if invalid/expired
SocketLib->>SocketLib : retry with fresh token
SocketLib->>Server : emit("join_session", { session_id })
Server-->>Panel : live roster updates
```

**Diagram sources**
- [socket.js:31-85](file://frontend/src/lib/socket.js#L31-L85)

**Section sources**
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

### Student Attendance Flow
- Steps: idle → camera → verifying → scanner → success.
- Identity verification: Captures face image, verifies against enrolled template, obtains a short-lived verification token.
- Attendance submission: Scans QR or enters numeric code; submits verification token plus device/session info.
- Device registration: Registers device and student identity locally and on backend; supports adopting an already-bound device.

```mermaid
flowchart TD
Idle["Idle"] --> Camera["Capture face"]
Camera --> Verify["Verify identity"]
Verify --> |Success| Scanner["Scan QR or enter code"]
Verify --> |Failure| Enroll["Enroll face (demo)"]
Enroll --> Verify
Scanner --> Submit["Submit scan"]
Submit --> Success["Attendance locked"]
Success --> Idle
```

**Diagram sources**
- [StudentPage.jsx:17-229](file://frontend/src/pages/StudentPage.jsx#L17-L229)
- [CodeEntryForm.jsx:18-68](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L68)

**Section sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [CodeEntryForm.jsx:1-68](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L68)

### Instructor Session Management
- Class polling: Periodically loads faculty classes and displays them in a selector.
- Session lifecycle: Starts a session, polls rotating QR codes, shows countdown, and ends sessions.
- Live panel: Integrates with WebSocket to display real-time attendance.

```mermaid
sequenceDiagram
participant Instructor as "InstructorPage.jsx"
participant Workload as "workload.js"
participant API as "api.js"
participant Backend as "Flask API"
Instructor->>Workload : loadFacultyClasses()
Workload->>API : GET /faculty/classes
API->>Backend : Request
Backend-->>API : Classes list
API-->>Workload : Classes list
Workload-->>Instructor : Classes list
Instructor->>API : POST /session/start
API->>Backend : Start session
Backend-->>API : Session metadata
API-->>Instructor : Session object
```

**Diagram sources**
- [InstructorPage.jsx:43-87](file://frontend/src/pages/InstructorPage.jsx#L43-L87)
- [workload.js:8-11](file://frontend/src/lib/workload.js#L8-L11)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [workload.js:1-154](file://frontend/src/lib/workload.js#L1-L154)

### Component Composition Patterns and Prop Interfaces
- Button: Supports variants, loading state, disabled state, and forwards props.
- Card: Accepts title, description, footer, className, and children.
- PageLayout: Accepts role, title, description, features array, wide flag, and children; manages staff navigation and logout.
- CodeEntryForm: Accepts busy, error, onSubmit, onCancel; formats and validates 6-digit input.
- LiveSessionCard: Accepts session object and onEnded callback; manages QR polling and session end.

Prop interface summary:
- Button: variant, loading, disabled, type, className, children, rest props.
- Card: title, description, footer, className, children.
- PageLayout: role, title, description, features, wide, children.
- CodeEntryForm: busy, error, onSubmit(code), onCancel().
- LiveSessionCard: session, onEnded(reason, error).

**Section sources**
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)
- [PageLayout.jsx:15-83](file://frontend/src/components/PageLayout.jsx#L15-L83)
- [CodeEntryForm.jsx:18-68](file://frontend/src/components/student/CodeEntryForm.jsx#L18-L68)
- [LiveSessionCard.jsx:27-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L27-L126)

## Dependency Analysis
The frontend has clear separation between UI components, page logic, and infrastructure libraries.

```mermaid
graph LR
App["App.jsx"] --> Auth["auth.js"]
App --> Pages["pages/*"]
Pages --> UI["components/ui/*"]
Pages --> Domain["components/*"]
Pages --> API["api.js"]
Pages --> Socket["socket.js"]
API --> Auth
Socket --> Auth
```

**Diagram sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

Coupling and cohesion:
- Low coupling between UI primitives and page logic.
- High cohesion within lib modules: auth, api, socket encapsulate related concerns.
- Potential circular dependency risk avoided by keeping auth independent of api and socket.

External dependencies:
- react-router-dom for routing and navigation.
- socket.io-client for live attendance.
- jsqr for QR scanning.
- Tailwind CSS for styling.

**Section sources**
- [package.json:14-26](file://frontend/package.json#L14-L26)
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)

## Performance Considerations
- Polling intervals:
  - Faculty classes polling every 5 seconds.
  - QR code polling every 2 seconds.
  - Clock tick updates every 250 milliseconds for countdown accuracy.
- Connection management:
  - One Socket.IO connection per session avoids cross-room data leakage.
  - Automatic retry on handshake errors with fresh tokens.
- State minimization:
  - Lightweight UI primitives reduce render overhead.
  - Conditional rendering keeps inactive tabs mounted but hidden to preserve live state.

Optimization opportunities:
- Debounce rapid user interactions where applicable.
- Cache immutable data like role paths and status metadata.
- Consider virtualization for large roster lists in live panels.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Cannot reach backend:
  - Ensure Flask is running on port 5000.
  - In development, verify Vite proxy settings for `/api` and `/socket.io`.
- Unauthorized responses:
  - The API client logs out and redirects to login on 401, except for specific domain errors.
- WebSocket handshake failures:
  - The client retries with a fresh token; ensure the token is still valid.
- Governance not initialized:
  - The login page may show a hint to run first-run setup.

**Section sources**
- [api.js:36-64](file://frontend/src/lib/api.js#L36-L64)
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [LoginPage.jsx:29-37](file://frontend/src/pages/LoginPage.jsx#L29-L37)
- [vite.config.js:8-24](file://frontend/vite.config.js#L8-L24)

## Conclusion
The EduLedger frontend is a well-structured React application that separates routing, authentication, API integration, and live communication concerns. It uses React Router for declarative routing, a protected route pattern for security, and role-based access control for navigation. The API client normalizes errors and handles authentication headers, while the Socket.IO client manages per-session live attendance. Shared UI components and page layouts provide consistency across dashboards. Development is streamlined with Vite proxies, and the codebase is ready for further feature expansion with minimal architectural changes.