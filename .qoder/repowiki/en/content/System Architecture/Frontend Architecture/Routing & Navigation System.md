# Routing & Navigation System

<cite>
**Referenced Files in This Document**
- [App.jsx](file://frontend/src/App.jsx)
- [auth.js](file://frontend/src/lib/auth.js)
- [LoginPage.jsx](file://frontend/src/pages/LoginPage.jsx)
- [RegisterPage.jsx](file://frontend/src/pages/RegisterPage.jsx)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [HodPage.jsx](file://frontend/src/pages/HodPage.jsx)
- [AdminPage.jsx](file://frontend/src/pages/AdminPage.jsx)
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
This document explains the routing and navigation system for the EduLedger frontend. It covers route configuration, protected routes, role-based access control, authentication guards, navigation flows between login, registration, and role-specific dashboards, programmatic navigation, error handling for unauthorized access, and fallback navigation patterns.

The implementation uses React Router v6 with a top-level `Routes` tree, a token-based protected route wrapper, and a role-checking wrapper that redirects users to their correct dashboard based on their authenticated role.

## Project Structure
The routing layer lives in the frontend application:

- Route definitions and guards are centralized in the application root component.
- Public pages include login, registration, and setup.
- Protected pages include role-specific dashboards and shared feature pages such as timetable and attendance.
- Authentication state and role-to-path mapping live in a dedicated utility module.

```mermaid
graph TB
App["App.jsx<br/>Route tree + guards"] --> Login["LoginPage.jsx<br/>Public login"]
App --> Register["RegisterPage.jsx<br/>Role-scoped registration"]
App --> Setup["SetupPage.jsx<br/>First-run setup"]
App --> Protected["ProtectedRoutes()<br/>Token check + user load"]
Protected --> Student["StudentPage.jsx<br/>STUDENT"]
Protected --> Instructor["InstructorPage.jsx<br/>FACULTY"]
Protected --> Hod["HodPage.jsx<br/>HOD"]
Protected --> Admin["AdminPage.jsx<br/>ADMIN"]
App --> Timetable["Timetable.jsx<br/>Shared timetable"]
App --> Attendance["Attendance.jsx<br/>Shared attendance"]
Auth["auth.js<br/>token, role path, loadUser"] --> App
```

**Diagram sources**
- [App.jsx:18-100](file://frontend/src/App.jsx#L18-L100)
- [auth.js:5-10](file://frontend/src/lib/auth.js#L5-L10)

**Section sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [auth.js:1-71](file://frontend/src/lib/auth.js#L1-L71)

## Core Components
The routing system is built around three core pieces:

1. **Top-level route tree**: Defines public routes, protected route groups, and wildcard fallbacks.
2. **Protected route guard**: Ensures a valid token exists and loads the current user before rendering child routes.
3. **Role-based route wrapper**: Checks the authenticated user’s role against allowed roles and redirects to the appropriate dashboard when unauthorized.

Key responsibilities:

| Component | Responsibility |
|---|---|
| `App.jsx` | Declares all routes, applies protection, and maps roles to page components. |
| `ProtectedRoutes()` | Validates tokens, shows loading or error states, and passes user context to children. |
| `RoleRoute` | Enforces role-based access by comparing the user’s role to allowed roles. |
| `auth.js` | Stores and retrieves tokens, maps roles to dashboard paths, and loads the current user profile. |

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:16-49](file://frontend/src/lib/auth.js#L16-L49)

## Architecture Overview
The navigation architecture follows a layered approach:

- Public routes do not require authentication.
- Protected routes require a valid token and a successfully loaded user.
- Role routes enforce per-page authorization.
- Unauthorized or invalid access triggers redirection to either the login page or the user’s default dashboard.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Router as "React Router"
participant App as "App.jsx"
participant Guard as "ProtectedRoutes()"
participant Auth as "auth.js"
participant Page as "Role Page"
Browser->>Router : Navigate to "/student"
Router->>App : Render route tree
App->>Guard : Wrap protected routes
Guard->>Auth : getToken()
alt No token
Guard-->>Router : Redirect to "/login"
else Token exists
Guard->>Auth : loadUser()
alt User load fails
Guard-->>Browser : Show error with Retry / Logout
else User load succeeds
Guard->>Page : Render with user context
Page->>Page : RoleRoute checks allowed roles
alt Role allowed
Page-->>Browser : Render dashboard
else Role not allowed
Page-->>Router : Redirect to getRolePath(user.role)
end
end
end
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:51-70](file://frontend/src/lib/auth.js#L51-L70)

## Detailed Component Analysis

### Route Configuration
The application defines:

- A root redirect to `/login`.
- Public routes for login, registration, and setup.
- A protected route group containing role-specific dashboards and shared pages.
- A wildcard route that redirects unknown paths back to login.

| Route | Access | Description |
|---|---|---|
| `/` | Public | Redirects to login. |
| `/login` | Public | Sign-in form. |
| `/register/hod` | Public | HOD registration. |
| `/register/faculty` | Public | Faculty registration. |
| `/register/student` | Public | Student registration (development client). |
| `/setup` | Public | First-run governance setup. |
| `/student` | Protected, `STUDENT` | Student dashboard. |
| `/instructor` | Protected, `FACULTY` | Instructor dashboard. |
| `/hod` | Protected, `HOD` | Head-of-Department dashboard. |
| `/admin` | Protected, `ADMIN` | Administrator dashboard. |
| `/timetable` | Protected, `HOD`, `ADMIN`, `FACULTY` | Shared timetable view. |
| `/attendance` | Protected, `FACULTY`, `HOD` | Shared attendance reporting view. |
| `*` | Fallback | Redirects to login. |

```mermaid
flowchart TD
Root["/"] --> Login["/login"]
RegisterHod["/register/hod"] --> Public["Public"]
RegisterFaculty["/register/faculty"] --> Public
RegisterStudent["/register/student"] --> Public
Setup["/setup"] --> Public
Student["/student"] --> Protected["Protected + ROLE=STUDENT"]
Instructor["/instructor"] --> Protected
Hod["/hod"] --> Protected
Admin["/admin"] --> Protected
Timetable["/timetable"] --> Protected
Attendance["/attendance"] --> Protected
Wildcard["*"] --> Login
```

**Diagram sources**
- [App.jsx:81-100](file://frontend/src/App.jsx#L81-L100)

**Section sources**
- [App.jsx:81-100](file://frontend/src/App.jsx#L81-L100)

### Protected Routes and Authentication Guards
The protected route guard performs three main tasks:

1. Checks whether a token exists.
2. Loads the current user if a token is present.
3. Renders an error state with retry and logout options when user loading fails.

If no token is found, the guard redirects to `/login`. If the token exists but user loading fails, the user can retry or log out. On success, the user object is passed through React Router’s outlet context to child routes.

```mermaid
flowchart TD
Start["Enter Protected Route"] --> HasToken{"Has token?"}
HasToken --> |No| ToLogin["Navigate to /login"]
HasToken --> |Yes| LoadUser["Load current user"]
LoadUser --> UserOk{"User loaded?"}
UserOk --> |No| ErrorState["Show error banner<br/>Retry / Logout"]
UserOk --> |Yes| Outlet["Render child routes with user context"]
```

**Diagram sources**
- [App.jsx:18-72](file://frontend/src/App.jsx#L18-L72)

**Section sources**
- [App.jsx:18-72](file://frontend/src/App.jsx#L18-L72)

### Role-Based Access Control
Each protected route wraps its page component with a role checker:

- Single-role routes accept one exact role.
- Multi-role routes accept an array of allowed roles.
- If the user’s role is not allowed, they are redirected to the dashboard path mapped from their actual role.

Role-to-dashboard mapping:

| Role | Dashboard Path |
|---|---|
| `ADMIN` | `/admin` |
| `HOD` | `/hod` |
| `FACULTY` | `/instructor` |
| `STUDENT` | `/student` |

```mermaid
flowchart TD
Enter["RoleRoute renders"] --> GetUser["Read user from outlet context"]
GetUser --> CheckAllowed{"Is user.role allowed?"}
CheckAllowed --> |Yes| Render["Render page component"]
CheckAllowed --> |No| Redirect["Navigate to getRolePath(user.role)"]
```

**Diagram sources**
- [App.jsx:74-79](file://frontend/src/App.jsx#L74-L79)
- [auth.js:5-10](file://frontend/src/lib/auth.js#L5-L10)

**Section sources**
- [App.jsx:74-79](file://frontend/src/App.jsx#L74-L79)
- [auth.js:5-10](file://frontend/src/lib/auth.js#L5-L10)

### Navigation Flow Between Login, Registration, and Dashboards

#### Login Flow
When a user submits credentials:

1. The login page calls the authentication API.
2. On success, it navigates to the role-mapped dashboard path.
3. If a token already exists, the login page attempts to load the user and automatically redirects to the correct dashboard.

```mermaid
sequenceDiagram
participant User as "User"
participant Login as "LoginPage.jsx"
participant Auth as "auth.js"
participant Router as "React Router"
User->>Login : Submit email and password
Login->>Auth : login(email, password)
Auth-->>Login : Return user object
Login->>Router : Navigate(getRolePath(user.role))
Router-->>User : Render role dashboard
```

**Diagram sources**
- [LoginPage.jsx:55-67](file://frontend/src/pages/LoginPage.jsx#L55-L67)
- [auth.js:51-61](file://frontend/src/lib/auth.js#L51-L61)
- [auth.js:47-49](file://frontend/src/lib/auth.js#L47-L49)

**Section sources**
- [LoginPage.jsx:55-67](file://frontend/src/pages/LoginPage.jsx#L55-L67)
- [auth.js:51-61](file://frontend/src/lib/auth.js#L51-L61)

#### Registration Flow
Registration routes are public and role-scoped:

- `/register/hod`
- `/register/faculty`
- `/register/student`

After successful registration, the user is shown a success message and directed to `/login`.

```mermaid
flowchart TD
OpenReg["Open /register/{role}"] --> FillForm["Fill role-specific fields"]
FillForm --> Submit["POST registration endpoint"]
Submit --> Success{"Registration successful?"}
Success --> |Yes| ShowSuccess["Show success banner"]
ShowSuccess --> GoLogin["Navigate to /login"]
Success --> |No| ShowError["Show API failure"]
```

**Diagram sources**
- [RegisterPage.jsx:89-117](file://frontend/src/pages/RegisterPage.jsx#L89-L117)
- [RegisterPage.jsx:120-133](file://frontend/src/pages/RegisterPage.jsx#L120-L133)

**Section sources**
- [RegisterPage.jsx:89-133](file://frontend/src/pages/RegisterPage.jsx#L89-L133)

#### Role-Specific Dashboards
Dashboards are rendered only after passing both the token guard and the role guard:

- Student dashboard: `/student`
- Instructor dashboard: `/instructor`
- HOD dashboard: `/hod`
- Admin dashboard: `/admin`

Each dashboard receives the authenticated user through the protected route context.

**Section sources**
- [App.jsx:91-98](file://frontend/src/App.jsx#L91-L98)
- [StudentPage.jsx:64-84](file://frontend/src/pages/StudentPage.jsx#L64-L84)
- [InstructorPage.jsx:29-40](file://frontend/src/pages/InstructorPage.jsx#L29-L40)
- [HodPage.jsx:134-148](file://frontend/src/pages/HodPage.jsx#L134-L148)
- [AdminPage.jsx:71-83](file://frontend/src/pages/AdminPage.jsx#L71-L83)

### Programmatic Navigation Examples
Programmatic navigation is used in several places:

| Use Case | Location | Behavior |
|---|---|---|
| Redirect after login | `LoginPage.jsx` | Navigates to the role-mapped dashboard. |
| Auto-redirect existing session | `LoginPage.jsx` | Loads user and navigates to the correct dashboard. |
| Logout from protected error state | `App.jsx` | Logs out and replaces the current route with `/login`. |
| Redirect after registration | `RegisterPage.jsx` | Navigates to `/login`. |
| Fallback navigation | `App.jsx` | Unknown routes redirect to `/login`. |

**Section sources**
- [LoginPage.jsx:39-53](file://frontend/src/pages/LoginPage.jsx#L39-L53)
- [LoginPage.jsx:55-67](file://frontend/src/pages/LoginPage.jsx#L55-L67)
- [RegisterPage.jsx:120-133](file://frontend/src/pages/RegisterPage.jsx#L120-L133)
- [App.jsx:61-64](file://frontend/src/App.jsx#L61-L64)
- [App.jsx:84-100](file://frontend/src/App.jsx#L84-L100)

### Route Parameters Handling
The current routing implementation does not use dynamic URL parameters. Instead, it uses:

- Static route paths for dashboards.
- Query-like behavior through component state and API payloads.
- Role-scoped registration routes using static segments.

For example, student identity and device information are stored locally rather than encoded in URLs.

**Section sources**
- [StudentPage.jsx:24-33](file://frontend/src/pages/StudentPage.jsx#L24-L33)
- [App.jsx:87-98](file://frontend/src/App.jsx#L87-L98)

### Navigation State Management
Navigation state is managed through:

- React Router’s `useNavigate` hook for imperative navigation.
- React state for local UI flow state, especially in student attendance workflows.
- Outlet context for passing the authenticated user into role-specific pages.

```mermaid
classDiagram
class App {
+Routes
+ProtectedRoutes()
+RoleRoute(role, children)
}
class ProtectedRoutes {
+token
+user
+error
+renderOutlet()
}
class RoleRoute {
+role
+children
+checkAccess()
}
class AuthModule {
+getToken()
+loadUser()
+getRolePath(role)
+login(email, password)
+logout()
}
App --> ProtectedRoutes : "wraps"
App --> RoleRoute : "wraps"
ProtectedRoutes --> AuthModule : "uses"
RoleRoute --> AuthModule : "uses"
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:16-70](file://frontend/src/lib/auth.js#L16-L70)

**Section sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)
- [auth.js:16-70](file://frontend/src/lib/auth.js#L16-L70)

## Dependency Analysis
The routing layer depends on:

- React Router for route matching, navigation, and outlet context.
- The authentication utility for token storage, role mapping, and user loading.
- Page components for role-specific UI.

```mermaid
graph LR
App["App.jsx"] --> Router["react-router-dom"]
App --> Auth["auth.js"]
App --> Pages["Dashboard Pages"]
Auth --> Api["api.js"]
Auth --> Socket["socket.js"]
LoginPage["LoginPage.jsx"] --> Auth
RegisterPage["RegisterPage.jsx"] --> Api
StudentPage["StudentPage.jsx"] --> Api
InstructorPage["InstructorPage.jsx"] --> Api
HodPage["HodPage.jsx"] --> Api
AdminPage["AdminPage.jsx"] --> Api
```

**Diagram sources**
- [App.jsx:1-16](file://frontend/src/App.jsx#L1-L16)
- [auth.js:1-2](file://frontend/src/lib/auth.js#L1-L2)
- [LoginPage.jsx:1-7](file://frontend/src/pages/LoginPage.jsx#L1-L7)
- [RegisterPage.jsx:1-7](file://frontend/src/pages/RegisterPage.jsx#L1-L7)
- [StudentPage.jsx:1-11](file://frontend/src/pages/StudentPage.jsx#L1-L11)
- [InstructorPage.jsx:1-14](file://frontend/src/pages/InstructorPage.jsx#L1-L14)
- [HodPage.jsx:1-10](file://frontend/src/pages/HodPage.jsx#L1-L10)
- [AdminPage.jsx:1-10](file://frontend/src/pages/AdminPage.jsx#L1-L10)

**Section sources**
- [App.jsx:1-16](file://frontend/src/App.jsx#L1-L16)
- [auth.js:1-2](file://frontend/src/lib/auth.js#L1-L2)

## Performance Considerations
- The protected route guard loads the user once per token change, avoiding unnecessary re-authentication.
- Role checks are simple comparisons and arrays, so they have minimal runtime cost.
- The wildcard fallback prevents expensive rendering of undefined routes by immediately redirecting to login.
- For large applications, consider lazy-loading dashboard pages to reduce initial bundle size.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Unauthorized Access
Symptoms:

- Redirected to `/login` when accessing protected routes without a token.
- Redirected to the user’s default dashboard when accessing a page outside their role.

Likely causes:

- Missing or expired token.
- Invalid or unsupported role returned by the backend.
- Attempting to access a page not allowed for the current role.

Resolution steps:

1. Verify that the token exists in browser storage or session memory.
2. Confirm that the backend returns a supported role.
3. Ensure the user is navigating to the correct role-specific dashboard.

**Section sources**
- [App.jsx:38-78](file://frontend/src/App.jsx#L38-L78)
- [auth.js:56-69](file://frontend/src/lib/auth.js#L56-L69)

### Login Errors
Symptoms:

- Error banner on the login page.
- Automatic redirect attempt fails.

Likely causes:

- Invalid credentials.
- Backend unavailable.
- Unsupported account role.

Resolution steps:

1. Clear credentials and retry.
2. Check network connectivity.
3. Verify that the account has a supported role.

**Section sources**
- [LoginPage.jsx:55-67](file://frontend/src/pages/LoginPage.jsx#L55-L67)
- [LoginPage.jsx:39-53](file://frontend/src/pages/LoginPage.jsx#L39-L53)

### Registration Errors
Symptoms:

- Form validation errors.
- API failure displayed after submission.

Likely causes:

- Weak or mismatched passwords.
- Backend validation failures.
- Institutional whitelist or domain restrictions.

Resolution steps:

1. Fix client-side validation errors.
2. Review the API failure message.
3. Confirm institutional eligibility.

**Section sources**
- [RegisterPage.jsx:89-117](file://frontend/src/pages/RegisterPage.jsx#L89-L117)
- [RegisterPage.jsx:192-201](file://frontend/src/pages/RegisterPage.jsx#L192-L201)

### Fallback Navigation
Unknown routes redirect to `/login`. This ensures users cannot reach undefined pages and are always sent to the authentication entry point.

**Section sources**
- [App.jsx:100-100](file://frontend/src/App.jsx#L100-L100)

## Conclusion
The EduLedger routing and navigation system combines React Router’s route tree with a token-based protected route guard and a role-based access wrapper. Public routes handle authentication entry points, while protected routes ensure only authenticated users can access dashboards. Role-based guards enforce per-page authorization and redirect unauthorized users to their correct dashboard. The design keeps navigation logic centralized, supports programmatic navigation, and provides clear error handling and fallback behavior.

[No sources needed since this section summarizes without analyzing specific files]