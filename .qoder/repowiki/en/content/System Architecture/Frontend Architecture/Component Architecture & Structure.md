# Component Architecture & Structure

<cite>
**Referenced Files in This Document**
- [App.jsx](file://frontend/src/App.jsx)
- [PageLayout.jsx](file://frontend/src/components/PageLayout.jsx)
- [Button.jsx](file://frontend/src/components/ui/Button.jsx)
- [Card.jsx](file://frontend/src/components/ui/Card.jsx)
- [Spinner.jsx](file://frontend/src/components/ui/Spinner.jsx)
- [StatusBanner.jsx](file://frontend/src/components/ui/StatusBanner.jsx)
- [StudentPage.jsx](file://frontend/src/pages/StudentPage.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [HodPage.jsx](file://frontend/src/pages/HodPage.jsx)
- [AdminPage.jsx](file://frontend/src/pages/AdminPage.jsx)
- [CodeEntryForm.jsx](file://frontend/src/components/student/CodeEntryForm.jsx)
- [LiveSessionCard.jsx](file://frontend/src/components/instructor/LiveSessionCard.jsx)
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
This document explains the React component architecture and structure used in the frontend application. It covers how components are organized, how role-based dashboards are composed, which reusable UI primitives exist, and how state, routing, and data flows work together to build complex user interfaces.

The application follows a clear separation between:
- Shared UI primitives under `components/ui`.
- Role-specific feature components under `components/student`, `components/instructor`, `components/hod`, and `components/admin`.
- Page-level route components under `pages`.
- A shared layout shell under `components/PageLayout.jsx`.
- Routing and protected access logic at the top-level `App.jsx`.

## Project Structure
The frontend is organized by feature and responsibility rather than by file type:

```mermaid
graph TB
App["App.jsx<br/>Routing, protection, role guards"] --> Pages["Pages<br/>StudentPage / InstructorPage / HodPage / AdminPage"]
Pages --> Layout["PageLayout.jsx<br/>Shell, header, nav, role badge"]
Pages --> FeatureComponents["Feature Components<br/>student / instructor / hod / admin"]
FeatureComponents --> UIPrimitives["UI Primitives<br/>Button / Card / Spinner / StatusBanner"]
```

**Diagram sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)

Key organizational patterns:
- **Role-based pages**: Each dashboard page is a separate route and receives its own layout shell.
- **Feature folders per role**: Student, instructor, HOD, and admin features live under their respective folders.
- **Shared UI primitives**: Small, focused components with explicit props for styling and behavior.
- **Composition over inheritance**: Complex screens are built by composing smaller cards, forms, banners, and panels.

**Section sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

## Core Components
The shared UI foundation consists of four small components that are reused across all dashboards.

### Button
A design-system button supporting variants, loading state, disabled state, and accessible attributes.

Props interface:
- `variant`: Visual style variant.
- `loading`: Shows an inline spinner and disables interaction.
- `disabled`: Disables the button without showing a spinner.
- `type`: HTML button type.
- `className`: Additional Tailwind classes.
- `children`: Button label or content.
- `...rest`: Spread to underlying `<button>` element.

Behavior highlights:
- Loading state overrides disabled state.
- Variants map to consistent color tokens.
- Focus and accessibility styles are included.

**Section sources**
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)

### Card
A content container with optional title, description, footer, and children.

Props interface:
- `title`: Section heading.
- `description`: Supporting text.
- `footer`: Footer area.
- `className`: Additional classes.
- `children`: Main content.

Behavior highlights:
- Header spacing adapts when only children are present.
- Footer is visually separated by a border.
- Consistent padding, rounded corners, and shadow.

**Section sources**
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)

### Spinner
An accessible inline loading indicator.

Props interface:
- `className`: Additional classes for size or placement.

Behavior highlights:
- Uses semantic `role="status"` and `aria-label="Loading"`.
- Designed to be small and inline-friendly.

**Section sources**
- [Spinner.jsx:1-11](file://frontend/src/components/ui/Spinner.jsx#L1-L11)

### StatusBanner
A message banner for success, error, warning, and info states.

Props interface:
- `tone`: Message tone.
- `title`: Optional bold title.
- `detail`: Optional raw server message for debugging.
- `className`: Additional classes.
- `children`: Human-readable message body.

Behavior highlights:
- Error banners use `role="alert"`.
- Detail text is visually subdued but readable.
- Tone maps to consistent background, border, and text colors.

**Section sources**
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

## Architecture Overview
At the top level, `App.jsx` defines routes, public endpoints, protected routes, and role-based access control. Protected routes load the current user and pass it through React Router context. Role guards redirect users to the correct dashboard if they lack permission.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Router as "React Router"
participant App as "App.jsx"
participant Guard as "ProtectedRoutes"
participant Auth as "loadUser()"
participant Outlet as "Outlet"
participant Page as "Role Page"
Browser->>Router : Navigate to protected route
Router->>App : Render App
App->>Guard : Render ProtectedRoutes
Guard->>Auth : Load current user
Auth-->>Guard : User object or error
alt Success
Guard->>Outlet : Provide user via context
Outlet->>Page : Render allowed page
else Error
Guard-->>Browser : Show error card with retry/logout
end
```

**Diagram sources**
- [App.jsx:18-79](file://frontend/src/App.jsx#L18-L79)

Routing and role rules:
- Public routes include login, registration, and setup.
- Protected routes require a valid token and loaded user.
- Role guards allow single roles or arrays of allowed roles.
- Timetable and attendance routes have specific role allowances.

**Section sources**
- [App.jsx:18-105](file://frontend/src/App.jsx#L18-L105)

## Detailed Component Analysis

### PageLayout
`PageLayout` is the shared dashboard shell. It renders:
- Brand link.
- Role badge.
- Logout action.
- Staff navigation links.
- Title and description.
- Feature list placeholder when no children are provided.
- Content area for child components.

It also supports a wide mode for projector-style views such as live QR sessions.

```mermaid
flowchart TD
Start(["Render PageLayout"]) --> ReadProps["Read role, title, description, features, wide, children"]
ReadProps --> DetermineNav{"Is staff role?"}
DetermineNav --> |Yes| ShowStaffNav["Show Dashboard, Timetable, Attendance links"]
DetermineNav --> |No| SkipNav["Skip staff nav"]
ShowStaffNav --> RenderContent["Render title, description, children"]
SkipNav --> RenderContent
RenderContent --> HasChildren{"Has children?"}
HasChildren --> |Yes| FullContent["Full dashboard content"]
HasChildren --> |No| Scaffold["Scaffold card with planned features"]
FullContent --> End(["Exit"])
Scaffold --> End
```

**Diagram sources**
- [PageLayout.jsx:15-83](file://frontend/src/components/PageLayout.jsx#L15-L83)

Usage pattern:
- Each dashboard page wraps its feature components inside `PageLayout`.
- The page passes `role`, `title`, and `description`.
- Child components compose the actual module UI.

**Section sources**
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)

### StudentPage
`StudentPage` implements the student attendance flow using a step machine:
- Idle
- Camera capture
- Identity verification
- Scanner or code entry
- Success

State management approach:
- Local `useState` for step, captured image, token, result, errors, and enrollment state.
- Local storage for device and student identity persistence.
- Callbacks wrapped in `useCallback` for stable handlers.
- Errors are normalized through `describeApiError`.

Composition pattern:
- Composes `DeviceRegistrationCard`, `FaceCaptureCard`, `QrScannerCard`, and `CodeEntryForm`.
- Uses `Card`, `Button`, `Spinner`, and `StatusBanner` for presentation.
- Delegates API calls to a shared `api` helper.

```mermaid
flowchart TD
Start(["StudentPage Entry"]) --> CheckRegistered{"Device registered?"}
CheckRegistered --> |No| DeviceReg["DeviceRegistrationCard"]
CheckRegistered --> |Yes| StepIdle["Step: IDLE"]
StepIdle --> Camera["Step: CAMERA"]
Camera --> Verify["Step: VERIFYING"]
Verify --> Scanner["Step: SCANNER"]
Scanner --> CodeMode{"Code mode?"}
CodeMode --> |Yes| CodeForm["CodeEntryForm"]
CodeMode --> |No| QrScan["QrScannerCard"]
Scanner --> Success["Step: SUCCESS"]
DeviceReg --> StepIdle
Success --> Reset["Reset flow"]
```

**Diagram sources**
- [StudentPage.jsx:17-229](file://frontend/src/pages/StudentPage.jsx#L17-L229)
- [StudentPage.jsx:242-450](file://frontend/src/pages/StudentPage.jsx#L242-L450)

**Section sources**
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [CodeEntryForm.jsx:1-68](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L68)

### InstructorPage
`InstructorPage` provides three tabs:
- Attendance Session
- My Classes · Substitute
- Grade corrections

Key behaviors:
- Polls scheduled classes periodically.
- Starts a live session and manages session state.
- Renders `LiveSessionCard` for the active session.
- Reuses `ExportReportCard`, `WorkloadTab`, and `GradeCorrectionRequestCard`.

State management approach:
- Tab state controls visibility of sections.
- Class selection drives session start.
- Session lifecycle is managed locally with callbacks to parent handlers.

```mermaid
sequenceDiagram
participant Page as "InstructorPage"
participant Api as "api() / workload helpers"
participant Card as "LiveSessionCard"
participant Panel as "LiveAttendancePanel"
Page->>Api : Load faculty classes
Api-->>Page : Classes list
Page->>Api : Start session
Api-->>Page : Session data
Page->>Card : Render LiveSessionCard
Card->>Api : Poll QR feed
Card->>Panel : Pass sessionId and onSessionEnded
Panel-->>Card : Notify session ended
Card-->>Page : Call onEnded(reason, error)
```

**Diagram sources**
- [InstructorPage.jsx:29-193](file://frontend/src/pages/InstructorPage.jsx#L29-L193)
- [LiveSessionCard.jsx:27-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L27-L269)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)

### HodPage
`HodPage` composes:
- Timetable upload card.
- Institution export card.
- Grade corrections review card.
- Workload audit log card.

The timetable upload card demonstrates form handling, file validation, error display, and result rendering using shared UI primitives.

**Section sources**
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)

### AdminPage
`AdminPage` composes:
- Governance status card.
- Institution export card.
- Grade corrections oversight card.
- Workload audit log card.

The governance status card shows read-only system state, refresh behavior, loading indicators, and error banners.

**Section sources**
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)

### LiveSessionCard
`LiveSessionCard` is the projector view for a live attendance session. It:
- Polls the rotating QR endpoint.
- Displays the QR image and numeric code.
- Shows rotation countdown and nonce.
- Manages session ending.
- Integrates with `LiveAttendancePanel` for real-time roster updates.

State management approach:
- Local state for QR data, clock time, session end state, and errors.
- Refs for cleanup-safe polling and callback references.
- Interval timers for QR polling and clock ticks.

```mermaid
flowchart TD
Start(["LiveSessionCard Mount"]) --> PollQR["Poll /session/:id/qr"]
PollQR --> QRData{"QR data received?"}
QRData --> |Yes| DisplayQR["Display QR + numeric code"]
QRData --> |No| ShowError["Show QR error banner"]
DisplayQR --> Countdown["Update countdown timer"]
Countdown --> PollQR
ShowError --> PollQR
DisplayQR --> EndAction{"End session?"}
EndAction --> |Yes| EndCall["POST /session/:id/end"]
EndCall --> SetEnded["Set ended state"]
SetEnded --> NotifyParent["Call onEnded"]
EndAction --> |No| PollQR
```

**Diagram sources**
- [LiveSessionCard.jsx:27-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L27-L126)
- [LiveSessionCard.jsx:128-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L128-L269)

**Section sources**
- [LiveSessionCard.jsx:1-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L1-L269)

## Dependency Analysis
The component dependency graph shows how pages depend on layout and feature components, while feature components depend on shared UI primitives.

```mermaid
graph LR
App["App.jsx"] --> StudentPage["StudentPage.jsx"]
App --> InstructorPage["InstructorPage.jsx"]
App --> HodPage["HodPage.jsx"]
App --> AdminPage["AdminPage.jsx"]
StudentPage --> PageLayout["PageLayout.jsx"]
StudentPage --> CodeEntryForm["CodeEntryForm.jsx"]
InstructorPage --> PageLayout
InstructorPage --> LiveSessionCard["LiveSessionCard.jsx"]
HodPage --> PageLayout
AdminPage --> PageLayout
StudentPage --> Button["Button.jsx"]
StudentPage --> Card["Card.jsx"]
StudentPage --> Spinner["Spinner.jsx"]
StudentPage --> StatusBanner["StatusBanner.jsx"]
InstructorPage --> Button
InstructorPage --> Card
InstructorPage --> StatusBanner
LiveSessionCard --> Button
LiveSessionCard --> Card
LiveSessionCard --> StatusBanner
LiveSessionCard --> Spinner
CodeEntryForm --> Button
CodeEntryForm --> StatusBanner
```

**Diagram sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)
- [PageLayout.jsx:1-83](file://frontend/src/components/PageLayout.jsx#L1-L83)
- [CodeEntryForm.jsx:1-68](file://frontend/src/components/student/CodeEntryForm.jsx#L1-L68)
- [LiveSessionCard.jsx:1-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L1-L269)
- [Button.jsx:1-36](file://frontend/src/components/ui/Button.jsx#L1-L36)
- [Card.jsx:1-20](file://frontend/src/components/ui/Card.jsx#L1-L20)
- [Spinner.jsx:1-11](file://frontend/src/components/ui/Spinner.jsx#L1-L11)
- [StatusBanner.jsx:1-25](file://frontend/src/components/ui/StatusBanner.jsx#L1-L25)

Coupling and cohesion:
- UI primitives are low-coupling and high-cohesion.
- Pages are moderately coupled to feature components and layout.
- Feature components encapsulate domain workflows and keep page files focused on orchestration.

Potential circular dependencies:
- No direct circular imports are visible in the analyzed files.
- Dependencies flow from pages to layout and feature components, then to UI primitives.

External integration points:
- API calls go through a shared `api` helper.
- Authentication and role utilities are imported from `lib/auth.js`.
- Error descriptions come from message modules such as `attendanceMessages.js` and `workload.js`.

**Section sources**
- [App.jsx:1-105](file://frontend/src/App.jsx#L1-L105)
- [StudentPage.jsx:1-489](file://frontend/src/pages/StudentPage.jsx#L1-L489)
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [HodPage.jsx:1-149](file://frontend/src/pages/HodPage.jsx#L1-L149)
- [AdminPage.jsx:1-85](file://frontend/src/pages/AdminPage.jsx#L1-L85)

## Performance Considerations
- **Polling intervals**: Instructor class polling and QR polling use fixed intervals. Ensure intervals are cleared on unmount to avoid memory leaks.
- **Local state vs global state**: Most dashboards use local state, which keeps components isolated and reduces unnecessary re-renders.
- **Memoization**: Use `useCallback` and `useMemo` where handlers or derived values are passed down frequently.
- **Image rendering**: QR images use pixelated rendering for clarity; consider lazy loading if many QRs appear.
- **List rendering**: When rendering large rosters or logs, ensure stable keys and consider virtualization if lists grow significantly.
- **Network requests**: Debounce rapid actions like refresh buttons and guard against concurrent requests during loading states.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and how the components handle them:

- **Authentication failures**: Protected routes show an error card with retry and logout options.
- **Identity verification failures**: Student flow displays a descriptive banner and offers retry or demo enrollment.
- **QR feed loss**: Live session shows a warning banner and retries automatically until the backend closes the session.
- **Session end conflicts**: Ending a session handles both successful closure and already-closed backend states.
- **Timetable upload errors**: HOD upload card validates file type, shows upload errors, and presents created/rejected rows.

Recommended debugging steps:
- Check browser network tab for API responses.
- Inspect `StatusBanner` detail messages for raw server errors.
- Verify role permissions in routing and navigation.
- Confirm local storage contains expected device and student identifiers for student flows.

**Section sources**
- [App.jsx:52-69](file://frontend/src/App.jsx#L52-L69)
- [StudentPage.jsx:267-338](file://frontend/src/pages/StudentPage.jsx#L267-L338)
- [LiveSessionCard.jsx:43-78](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L78)
- [LiveSessionCard.jsx:98-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L98-L126)
- [HodPage.jsx:12-132](file://frontend/src/pages/HodPage.jsx#L12-L132)

## Conclusion
The frontend uses a clean, role-oriented component architecture. Shared UI primitives provide consistent visuals and behavior, while page-level components orchestrate workflows and compose feature components. State is primarily local, with routing context passing user information safely. The design favors composition, clear prop interfaces, and accessible UI elements, making the codebase maintainable and extensible as new modules are added.

[No sources needed since this section summarizes without analyzing specific files]