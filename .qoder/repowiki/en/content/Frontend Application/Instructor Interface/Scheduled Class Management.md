# Scheduled Class Management

<cite>
**Referenced Files in This Document**   
- [ScheduledClassCard.jsx](file://frontend/src/components/instructor/ScheduledClassCard.jsx)
- [LiveSessionCard.jsx](file://frontend/src/components/instructor/LiveSessionCard.jsx)
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [socket.js](file://frontend/src/lib/socket.js)
- [workload.js](file://frontend/src/lib/workload.js)
- [sessions.py](file://backend/app/api/sessions.py)
- [session.py](file://backend/app/models/session.py)
- [timetable.py](file://backend/app/services/timetable.py)
- [occurrences.py](file://backend/app/services/occurrences.py)
- [Timetable.jsx](file://frontend/src/pages/Timetable.jsx)
- [timetable.py](file://backend/app/api/timetable.py)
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
This document explains the Scheduled Class Management interface used by instructors to view, control, and reconcile their scheduled classes. It covers:

- The class card that shows course code, room, start time, status badge, and session controls.
- The live attendance session flow with rotating QR codes, numeric codes, countdown timers, and session end controls.
- Integration with the backend scheduling system, including timetable validation, session start gates, cancellation handling, and holiday closures.
- Conflict resolution displays for teacher, room, and section clashes.
- Calendar synchronization through term-based occurrence generation and holiday declarations.

The goal is to help both technical and non-technical readers understand how the frontend components, backend APIs, models, and services work together to manage a class lifecycle from scheduled occurrence to on-chain workload outcome.

## Project Structure
The relevant implementation spans three layers:

- Frontend instructor UI:
  - `InstructorPage.jsx` orchestrates tabs for attendance sessions, workload classes, and grade corrections.
  - `LiveSessionCard.jsx` renders the projector-facing live session with QR polling, rotation countdown, and end controls.
  - `ScheduledClassCard.jsx` renders one scheduled class row with status, room, start time, and workload actions.
  - `Timetable.jsx` provides staff-wide timetable views, conflict warnings, and holiday tools.
  - `socket.js` manages per-session Socket.IO connections for live roster updates.
  - `workload.js` provides faculty helpers, status metadata, error descriptions, and date formatting.

- Backend API and services:
  - `sessions.py` exposes attendance session endpoints: start, QR, end, and attendees.
  - `session.py` defines the attendance session model and check-in mirror model.
  - `timetable.py` (services) validates rows, enforces the session start gate, computes lateness, seeds periods, and activates terms.
  - `occurrences.py` materializes future occurrences, handles cancellations, moves, calendar closures, and derived display state.
  - `timetable.py` (API) exposes timetable CRUD, pattern import, week views, holidays, and master data.

```mermaid
graph TB
subgraph "Frontend"
IP["InstructorPage.jsx"]
LSC["LiveSessionCard.jsx"]
SCC["ScheduledClassCard.jsx"]
TT["Timetable.jsx"]
SOCK["socket.js"]
WL["workload.js"]
end
subgraph "Backend"
SESS_API["sessions.py"]
SESS_MODEL["session.py"]
TIM_SERV["timetable.py (services)"]
OCC["occurrences.py"]
TIM_API["timetable.py (API)"]
end
IP --> LSC
IP --> SCC
IP --> TT
LSC --> SOCK
SCC --> WL
IP --> SESS_API
LSC --> SESS_API
SCC --> TIM_API
TT --> TIM_API
TIM_API --> TIM_SERV
TIM_API --> OCC
SESS_API --> TIM_SERV
SESS_API --> OCC
SESS_API --> SESS_MODEL
```

**Diagram sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveSessionCard.jsx:1-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L1-L269)
- [ScheduledClassCard.jsx:1-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L1-L136)
- [Timetable.jsx:1-441](file://frontend/src/pages/Timetable.jsx#L1-L441)
- [socket.js:1-86](file://frontend/src/lib/socket.js#L1-L86)
- [workload.js:1-154](file://frontend/src/lib/workload.js#L1-L154)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)
- [timetable.py:145-290](file://backend/app/services/timetable.py#L145-L290)
- [occurrences.py:1-468](file://backend/app/services/occurrences.py#L1-L468)
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [timetable.py:145-290](file://backend/app/services/timetable.py#L145-L290)
- [occurrences.py:1-468](file://backend/app/services/occurrences.py#L1-L468)

## Core Components
This section summarizes the primary user-facing components and their responsibilities.

### Instructor Dashboard (`InstructorPage.jsx`)
- Provides tabbed sections: Attendance Session, My Classes · Substitute, and Grade corrections.
- Polls `/faculty/classes` every five seconds to keep scheduled classes fresh.
- Starts an attendance session via `/session/start`, then renders `LiveSessionCard`.
- Shows session-ended banners when the backend closes or replaces a session.
- Delegates today’s workload cards to `WorkloadTab`, which uses `ScheduledClassCard`.

Key behaviors:
- Class selection dropdown includes course code, room, formatted start time, and optional outcome.
- Error banners use `describeWorkloadError` and `describeApiError` for human-readable messages.
- The attendance tab remains mounted so live QR polling continues even if another tab is selected.

**Section sources**
- [InstructorPage.jsx:16-41](file://frontend/src/pages/InstructorPage.jsx#L16-L41)
- [InstructorPage.jsx:43-64](file://frontend/src/pages/InstructorPage.jsx#L43-L64)
- [InstructorPage.jsx:68-87](file://frontend/src/pages/InstructorPage.jsx#L68-L87)
- [InstructorPage.jsx:125-189](file://frontend/src/pages/InstructorPage.jsx#L125-L189)

### Live Session Card (`LiveSessionCard.jsx`)
- Projects the live QR code and numeric code for students to scan or enter.
- Polls `/session/{id}/qr` every two seconds.
- Displays a rotation countdown based on `nonce_expires_at` and server time.
- Lets the conductor end the session; ending stops rotation and rejects later scans.
- Integrates with `LiveAttendancePanel` and socket events to show real-time attendees.

Key behaviors:
- Handles 404/409 responses as backend closure or replacement.
- Uses a confirmation dialog before ending.
- Shows final attendance count after ending.

**Section sources**
- [LiveSessionCard.jsx:10-38](file://frontend/src/components/instructor/LiveSessionCard.jsx#L10-L38)
- [LiveSessionCard.jsx:43-78](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L78)
- [LiveSessionCard.jsx:98-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L98-L126)
- [LiveSessionCard.jsx:128-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L128-L269)

### Scheduled Class Card (`ScheduledClassCard.jsx`)
- Renders one scheduled class with course code, room, formatted start time, and professor label.
- Shows a status badge: Awaiting session, Session live, or an on-chain outcome such as Conducted or Unconducted.
- Allows starting a session or declaring zero attendance when appropriate.
- Displays workload ledger outcome details once anchored on-chain.

Key behaviors:
- Uses `statusMeta` to map on-chain status to badge labels and chips.
- Disables zero-attendance action when no live session exists or when a substitute is conducting.
- Uses `describeWorkloadError` for session-start errors.

**Section sources**
- [ScheduledClassCard.jsx:15-51](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L15-L51)
- [ScheduledClassCard.jsx:52-66](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L52-L66)
- [ScheduledClassCard.jsx:68-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L68-L136)

### Timetable View (`Timetable.jsx`)
- Provides By class, By teacher, and By classroom views.
- Supports repeating pattern and dated week modes.
- Displays clash warnings: teacher clash, room clash, section clash, and lab-room mismatch.
- Includes holiday tools for calendar closures and cancellations.

Key behaviors:
- Loads periods, offerings, teachers, rooms, and weekly grid data.
- Shares URL parameters for view, target, term, colour, and dated week.
- Highlights affected blocks when warnings exist.

**Section sources**
- [Timetable.jsx:11-27](file://frontend/src/pages/Timetable.jsx#L11-L27)
- [Timetable.jsx:109-131](file://frontend/src/pages/Timetable.jsx#L109-L131)
- [Timetable.jsx:211-333](file://frontend/src/pages/Timetable.jsx#L211-L333)
- [Timetable.jsx:331-441](file://frontend/src/pages/Timetable.jsx#L331-L441)

### Socket Client (`socket.js`)
- Creates one Socket.IO connection per watched session.
- Subscribes each socket to a `session:<id>` room.
- Retries refused handshakes with refreshed tokens.
- Disconnects sockets on logout or component unmount.

**Section sources**
- [socket.js:1-14](file://frontend/src/lib/socket.js#L1-L14)
- [socket.js:18-62](file://frontend/src/lib/socket.js#L18-L62)
- [socket.js:64-86](file://frontend/src/lib/socket.js#L64-L86)

### Workload Helpers (`workload.js`)
- Loads faculty classes, colleagues, and timetable classes.
- Maps on-chain statuses to readable badges.
- Formats dates in Asia/Karachi.
- Describes workload-related API errors with human-friendly text.

**Section sources**
- [workload.js:8-24](file://frontend/src/lib/workload.js#L8-L24)
- [workload.js:31-72](file://frontend/src/lib/workload.js#L31-L72)
- [workload.js:74-154](file://frontend/src/lib/workload.js#L74-L154)

## Architecture Overview
The scheduled class management architecture connects instructor UI actions to backend scheduling and attendance logic.

```mermaid
sequenceDiagram
participant UI as "InstructorPage.jsx"
participant Card as "ScheduledClassCard.jsx"
participant API as "sessions.py"
participant Gate as "timetable.py (services)"
participant Model as "session.py"
participant Occ as "occurrences.py"
UI->>UI : Poll "/faculty/classes"
Card->>API : POST "/session/start" {class_id}
API->>Gate : start_gate(scheduled_class)
Gate-->>API : Allow or error
API->>Model : Create AttendanceSession<br/>rotate_nonce()
API-->>UI : {session, qr_poll_url, rotation_seconds}
UI->>UI : Render LiveSessionCard
Card->>API : GET "/session/{id}/qr"
API->>Model : Refresh nonce if expired
API-->>Card : QR image + numeric_code + expiry
Card->>API : POST "/session/{id}/end"
API->>Occ : resolve_ended_session(session)
Occ-->>API : On-chain workload outcome
API-->>Card : Ended session + count
```

**Diagram sources**
- [InstructorPage.jsx:43-87](file://frontend/src/pages/InstructorPage.jsx#L43-L87)
- [ScheduledClassCard.jsx:52-66](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L52-L66)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)

## Detailed Component Analysis

### Session Lifecycle Management
The session lifecycle has four main phases:

1. **Scheduling**: Occurrences are generated from timetable patterns or uploaded dated rows.
2. **Start**: The instructor starts a session only within the allowed grace window before the scheduled start.
3. **Live**: The QR rotates periodically; students scan or enter the numeric code.
4. **End**: The conductor ends the session; the backend resolves the workload outcome.

```mermaid
flowchart TD
Start(["Scheduled Class"]) --> CheckGate["start_gate checks schedule,<br/>cancellation, grace window,<br/>and end_time"]
CheckGate --> |Allowed| CreateSession["Create AttendanceSession<br/>rotate_nonce()"]
CheckGate --> |Denied| ShowError["Return API error"]
CreateSession --> LiveQR["Poll /session/{id}/qr<br/>rotate nonce"]
LiveQR --> EndCall["POST /session/{id}/end"]
EndCall --> ResolveOutcome["Resolve workload outcome<br/>CONDUCTED or CONDUCTED_ZERO_STUDENTS"]
ResolveOutcome --> Done(["On-chain result"])
ShowError --> Done
```

**Diagram sources**
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)

### Class Card Components
The class card presents scheduled class information and controls:

- **Display fields**: course code, room, formatted start time, professor label, and status badge.
- **Status badge mapping**:
  - Awaiting session
  - Session live
  - Conducted
  - Conducted — Zero Attendance
  - Unconducted
- **Controls**:
  - Start Session or Restart Session
  - Declare zero attendance (only when live and the viewer is the conductor)
- **Outcome display**: Final on-chain outcome, timestamp, credited professor, conductor, and transaction hash.

```mermaid
classDiagram
class ScheduledClassCard {
+scheduledClass
+facultyId
+log
+liveHere
+viewerIsConductor
+onSessionStarted()
+onWorkloadRecorded()
+startSession()
}
class StatusBadge {
+label
+chip
}
class ZeroAttendanceAction {
+classId
+disabled
+disabledHint
+onDeclared()
}
ScheduledClassCard --> StatusBadge : "renders"
ScheduledClassCard --> ZeroAttendanceAction : "uses"
```

**Diagram sources**
- [ScheduledClassCard.jsx:15-51](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L15-L51)
- [ScheduledClassCard.jsx:68-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L68-L136)
- [workload.js:31-41](file://frontend/src/lib/workload.js#L31-L41)

**Section sources**
- [ScheduledClassCard.jsx:15-51](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L15-L51)
- [ScheduledClassCard.jsx:68-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L68-L136)
- [workload.js:31-72](file://frontend/src/lib/workload.js#L31-L72)

### Session Control Operations
Instructors can perform these operations:

- **Start session**:
  - Validates ownership and schedule gate.
  - Closes any previous active session for the same class.
  - Creates a new session with a rotated nonce.
- **View QR and numeric code**:
  - Returns base64 PNG QR and six-digit numeric code.
  - Sets `Cache-Control: no-store` to prevent caching stale codes.
- **End session**:
  - Only the conductor may end their own session.
  - Stops nonce rotation and rejects later scans.
  - Emits a session-ended event and resolves workload outcome.

```mermaid
sequenceDiagram
participant UI as "InstructorPage.jsx"
participant Card as "LiveSessionCard.jsx"
participant API as "sessions.py"
participant Model as "session.py"
UI->>API : POST "/session/start"
API->>Model : Create AttendanceSession
API-->>UI : {session, qr_poll_url, rotation_seconds}
Card->>API : GET "/session/{id}/qr"
API->>Model : rotate_nonce if expired
API-->>Card : qr_image, numeric_code, nonce_expires_at
Card->>API : POST "/session/{id}/end"
API->>Model : end()
API-->>Card : ended session + count
```

**Diagram sources**
- [InstructorPage.jsx:68-87](file://frontend/src/pages/InstructorPage.jsx#L68-L87)
- [LiveSessionCard.jsx:43-78](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L78)
- [LiveSessionCard.jsx:98-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L98-L126)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [session.py:33-81](file://backend/app/models/session.py#L33-L81)

**Section sources**
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

### Room Information Display
Room information appears in multiple places:

- **Class card**: Shows `Room {room}` alongside course code and start time.
- **Live session header**: Shows session ID and start time; room context comes from the selected class.
- **Timetable view**: Shows room name per cell and supports classroom view filtering.
- **Conflict warnings**: Room clashes are detected during move operations and displayed as double-bordered blocks.

**Section sources**
- [ScheduledClassCard.jsx:70-85](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L70-L85)
- [LiveSessionCard.jsx:128-147](file://frontend/src/components/instructor/LiveSessionCard.jsx#L128-L147)
- [Timetable.jsx:109-131](file://frontend/src/pages/Timetable.jsx#L109-L131)
- [occurrences.py:333-351](file://backend/app/services/occurrences.py#L333-L351)

### Timetable Integration
Timetable integration ensures scheduled classes are valid, visible, and synchronized with calendar rules.

Key aspects:

- **Row validation**: Course code, faculty employee ID, room, day of week, start time, and end time are validated.
- **Timezone handling**: Local wall times are converted safely using `TIMETABLE_TIMEZONE`.
- **Session start gate**: Prevents starting too early, too late, or on the wrong weekday.
- **Occurrence generation**: Generates future occurrences from weekly patterns while respecting calendar closures.
- **Cancellation and moves**: Audited changes with conflict detection and warnings.

```mermaid
flowchart TD
Upload["Upload or pattern import"] --> Validate["validate_row()"]
Validate --> Generate["generate_for_term()"]
Generate --> Closures["matching_closures()"]
Closures --> Materialize["Create ScheduledClass rows"]
Materialize --> StartGate["start_gate()"]
StartGate --> Allowed{"Within grace window<br/>and not cancelled?"}
Allowed --> |Yes| SessionStart["Allow session start"]
Allowed --> |No| Block["Block with API error"]
```

**Diagram sources**
- [timetable.py:89-142](file://backend/app/services/timetable.py#L89-L142)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:86-89](file://backend/app/services/occurrences.py#L86-L89)

**Section sources**
- [timetable.py:89-142](file://backend/app/services/timetable.py#L89-L142)
- [timetable.py:145-178](file://backend/app/services/timetable.py#L145-L178)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:86-89](file://backend/app/services/occurrences.py#L86-L89)

### Conflict Resolution Displays
Conflict resolution is primarily handled in the timetable layer:

- **Teacher clash**: Faculty already assigned at the destination.
- **Room clash**: Room already assigned at the destination.
- **Section clash**: Another date of the same slot occupies the destination or collision within the same offering.
- **Lab-room mismatch**: Lab course assigned to a non-lab room or vice versa.
- **UI representation**: Affected cells get double borders; warnings are listed above the grid.

```mermaid
flowchart TD
MoveRequest["Move occurrence request"] --> ValidateFields["Validate day_of_week, period_id, room_id"]
ValidateFields --> LoadOthers["Load other occurrences and virtual slots"]
LoadOthers --> CheckClashes{"Check teacher,<br/>room, section,<br/>lab-room"}
CheckClashes --> |Clash| RaiseError["Raise OccurrenceError"]
CheckClashes --> |Warning| AddWarning["Add warning"]
RaiseError --> ReturnError["Return conflict response"]
AddWarning --> Commit["Commit move with warnings"]
Commit --> ReturnWarnings["Return occurrence + warnings"]
```

**Diagram sources**
- [occurrences.py:277-361](file://backend/app/services/occurrences.py#L277-L361)
- [Timetable.jsx:23-26](file://frontend/src/pages/Timetable.jsx#L23-L26)
- [Timetable.jsx:109-131](file://frontend/src/pages/Timetable.jsx#L109-L131)

**Section sources**
- [occurrences.py:277-361](file://backend/app/services/occurrences.py#L277-L361)
- [Timetable.jsx:23-26](file://frontend/src/pages/Timetable.jsx#L23-L26)
- [Timetable.jsx:109-131](file://frontend/src/pages/Timetable.jsx#L109-L131)

### Calendar Synchronization Features
Calendar synchronization combines term activation, pattern-based occurrence generation, and holiday closures:

- **Term activation**: Makes one term active and creates blank `TermOffering` rows per section.
- **Period seeding**: Seeds the fixed teaching period grid plus break.
- **Occurrence generation**: Creates dated occurrences for weekdays within the term, skipping closed days.
- **Holiday closures**: HOD/Admin can declare university or department closures; existing occurrences without sessions may be removed.
- **Cancellation visibility**: Cancellations remain visible even if a subsequent closure removes the original row.

```mermaid
sequenceDiagram
participant Admin as "Admin/HOD"
participant API as "timetable.py (API)"
participant Serv as "timetable.py (services)"
participant Occ as "occurrences.py"
Admin->>API : Activate term
API->>Serv : activate_term(term)
Serv-->>API : Offerings created
Admin->>API : Seed periods
API->>Serv : seed_periods()
Serv-->>API : Periods added
Admin->>API : Mark closure
API->>Occ : mark_closure(body, actor)
Occ-->>API : Closure + removed counts
API->>Occ : generate_for_term(term_id)
Occ-->>API : ScheduledClass rows
```

**Diagram sources**
- [timetable.py:232-290](file://backend/app/services/timetable.py#L232-L290)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:167-223](file://backend/app/services/occurrences.py#L167-L223)
- [timetable.py:368-379](file://backend/app/api/timetable.py#L368-L379)
- [timetable.py:614-633](file://backend/app/api/timetable.py#L614-L633)

**Section sources**
- [timetable.py:232-290](file://backend/app/services/timetable.py#L232-L290)
- [occurrences.py:99-142](file://backend/app/services/occurrences.py#L99-L142)
- [occurrences.py:167-223](file://backend/app/services/occurrences.py#L167-L223)
- [timetable.py:368-379](file://backend/app/api/timetable.py#L368-L379)
- [timetable.py:614-633](file://backend/app/api/timetable.py#L614-L633)

## Dependency Analysis
The following diagram maps key dependencies between frontend components and backend modules.

```mermaid
graph LR
IP["InstructorPage.jsx"] --> SESS_API["sessions.py"]
LSC["LiveSessionCard.jsx"] --> SESS_API
SCC["ScheduledClassCard.jsx"] --> TIM_API["timetable.py (API)"]
TT["Timetable.jsx"] --> TIM_API
TIM_API --> TIM_SERV["timetable.py (services)"]
TIM_API --> OCC["occurrences.py"]
SESS_API --> TIM_SERV
SESS_API --> OCC
SESS_API --> SESS_MODEL["session.py"]
```

**Diagram sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [LiveSessionCard.jsx:1-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L1-L269)
- [ScheduledClassCard.jsx:1-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L1-L136)
- [Timetable.jsx:1-441](file://frontend/src/pages/Timetable.jsx#L1-L441)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)
- [session.py:1-134](file://backend/app/models/session.py#L1-L134)

**Section sources**
- [InstructorPage.jsx:1-193](file://frontend/src/pages/InstructorPage.jsx#L1-L193)
- [sessions.py:1-236](file://backend/app/api/sessions.py#L1-L236)
- [timetable.py:1-815](file://backend/app/api/timetable.py#L1-L815)

## Performance Considerations
- **Class polling**: The instructor dashboard polls `/faculty/classes` every five seconds; this keeps the UI responsive but should be tuned for large datasets.
- **QR polling**: The live session polls `/session/{id}/qr` every two seconds; the backend sets `Cache-Control: no-store` to ensure fresh codes.
- **Nonce rotation**: Nonces rotate either by background scheduler or lazily on QR poll; this avoids stale QR replay while minimizing lock contention.
- **Socket connections**: One socket per session prevents roster bleed between multiple live panels.
- **Timetable loading**: Weekly views load full weeks without paging; concurrent worker requests are limited to four parallel calls for class weeks.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and their likely causes:

- **Cannot start session too early**:
  - Cause: Before the configured grace window before the scheduled start.
  - Resolution: Wait until the allowed start window.
- **Cannot start session too late**:
  - Cause: Past the scheduled end time.
  - Resolution: Start a new occurrence or adjust the schedule.
- **Session inactive or ended**:
  - Cause: Previous session was replaced or explicitly ended.
  - Resolution: Start a new session for the class.
- **Not the session conductor**:
  - Cause: A substitute is covering the class.
  - Resolution: Use the substitute’s live view or ask the primary professor.
- **Blockchain unavailable**:
  - Cause: Hardhat node or contract configuration issue.
  - Resolution: Ensure the blockchain node is running and the workload contract is configured.
- **Network error**:
  - Cause: Backend unreachable.
  - Resolution: Verify Flask is running on the expected port.

**Section sources**
- [workload.js:74-154](file://frontend/src/lib/workload.js#L74-L154)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

## Conclusion
The Scheduled Class Management interface integrates instructor-facing controls with robust backend scheduling and attendance logic. Instructors can view scheduled classes with room and timing details, start and end live attendance sessions, and see on-chain workload outcomes. The timetable layer ensures validity, handles conflicts, and synchronizes calendar rules such as holidays and term activations. Together, these components provide a reliable workflow from scheduled occurrence to verified class outcome.

[No sources needed since this section summarizes without analyzing specific files]