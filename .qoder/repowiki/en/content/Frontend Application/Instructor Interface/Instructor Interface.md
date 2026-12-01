# Instructor Interface

<cite>
**Referenced Files in This Document**
- [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx)
- [LiveSessionCard.jsx](file://frontend/src/components/instructor/LiveSessionCard.jsx)
- [LiveAttendancePanel.jsx](file://frontend/src/components/instructor/LiveAttendancePanel.jsx)
- [ScheduledClassCard.jsx](file://frontend/src/components/instructor/ScheduledClassCard.jsx)
- [WorkloadTab.jsx](file://frontend/src/components/instructor/WorkloadTab.jsx)
- [RedeemSubstituteCard.jsx](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx)
- [ZeroAttendanceAction.jsx](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx)
- [ProposeChangeCard.jsx](file://frontend/src/components/instructor/ProposeChangeCard.jsx)
- [socket.js](file://frontend/src/lib/socket.js)
- [attendance.py](file://backend/app/api/attendance.py)
- [sessions.py](file://backend/app/api/sessions.py)
- [live_attendance.py](file://backend/app/services/live_attendance.py)
- [sockets.py](file://backend/app/sockets.py)
- [substitute_token.py](file://backend/app/services/substitute_token.py)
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
This document explains the instructor-facing interface for managing live attendance, scheduled classes, workload credits, substitute coverage, and academic record change proposals. It covers:

- The **Attendance Session** tab for starting a session, projecting a rotating QR code and numeric code, and watching real-time check-ins.
- The **My Classes · Substitute** tab for workload tracking, zero-attendance declarations, and redeeming substitute keys.
- The **Grade corrections** tab for proposing on-chain changes to student records with IPFS evidence.
- The WebSocket integration that delivers live attendance updates and session control events.
- The backend services that enforce session ownership, conductor identity, and on-chain anchoring.

The design keeps the attendance projector view and the workload view consistent: both use the same live session model, but workload sessions may be conducted by a substitute while crediting the primary professor.

## Project Structure
The instructor dashboard is a React page composed of three tabs. Each tab mounts persistent components so live QR polling and WebSocket connections survive tab switches.

```mermaid
graph TB
IP["InstructorPage.jsx"] --> TAB_ATT["Attendance Tab<br/>Start session + LiveSessionCard"]
IP --> TAB_WL["Workload Tab<br/>WorkloadTab.jsx"]
IP --> TAB_GC["Grades Tab<br/>GradeCorrectionRequestCard"]
TAB_ATT --> LSC["LiveSessionCard.jsx"]
LSC --> LAP["LiveAttendancePanel.jsx"]
LAP --> SOCK["lib/socket.js"]
TAB_WL --> WLT["WorkloadTab.jsx"]
WLT --> SCC["ScheduledClassCard.jsx"]
WLT --> RSC["RedeemSubstituteCard.jsx"]
WLT --> ZAA["ZeroAttendanceAction.jsx"]
LAP --> API_ATT["Backend /session/* APIs"]
SOCK --> WS["Flask-SocketIO rooms"]
```

**Diagram sources**
- [InstructorPage.jsx:18-27](file://frontend/src/pages/InstructorPage.jsx#L18-L27)
- [InstructorPage.jsx:125-189](file://frontend/src/pages/InstructorPage.jsx#L125-L189)
- [LiveSessionCard.jsx:21-26](file://frontend/src/components/instructor/LiveSessionCard.jsx#L21-L26)
- [LiveAttendancePanel.jsx:51-59](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L51-L59)
- [WorkloadTab.jsx:17-32](file://frontend/src/components/instructor/WorkloadTab.jsx#L17-L32)

**Section sources**
- [InstructorPage.jsx:18-27](file://frontend/src/pages/InstructorPage.jsx#L18-L27)
- [InstructorPage.jsx:94-189](file://frontend/src/pages/InstructorPage.jsx#L94-L189)

## Core Components
| Area | Responsibility | Key Frontend File | Key Backend File |
|---|---|---|---|
| Dashboard shell | Tabs, class polling, session start, error banners | [InstructorPage.jsx](file://frontend/src/pages/InstructorPage.jsx) | [sessions.py](file://backend/app/api/sessions.py) |
| Live projector | Rotating QR, numeric code, countdown, end session | [LiveSessionCard.jsx](file://frontend/src/components/instructor/LiveSessionCard.jsx) | [sessions.py](file://backend/app/api/sessions.py) |
| Live roster | Real-time attendee list, connection status, merge logic | [LiveAttendancePanel.jsx](file://frontend/src/components/instructor/LiveAttendancePanel.jsx) | [sockets.py](file://backend/app/sockets.py), [live_attendance.py](file://backend/app/services/live_attendance.py) |
| Workload tab | Today’s classes, substitute redemption, outcome cards | [WorkloadTab.jsx](file://frontend/src/components/instructor/WorkloadTab.jsx) | [substitute_token.py](file://backend/app/services/substitute_token.py) |
| Scheduled class card | Start session, zero-attendance, outcome badge | [ScheduledClassCard.jsx](file://frontend/src/components/instructor/ScheduledClassCard.jsx) | [attendance.py](file://backend/app/api/attendance.py) |
| Zero-attendance action | Irreversible on-chain declaration with confirmation | [ZeroAttendanceAction.jsx](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx) | [sessions.py](file://backend/app/api/sessions.py) |
| Substitute flow | Issue one-time key; colleague redeems as conductor | [RedeemSubstituteCard.jsx](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx) | [substitute_token.py](file://backend/app/services/substitute_token.py) |
| Record change proposal | IPFS evidence upload + on-chain proposal | [ProposeChangeCard.jsx](file://frontend/src/components/instructor/ProposeChangeCard.jsx) | [attendance.py](file://backend/app/api/attendance.py) |

**Section sources**
- [InstructorPage.jsx:29-189](file://frontend/src/pages/InstructorPage.jsx#L29-L189)
- [LiveSessionCard.jsx:21-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L21-L269)
- [LiveAttendancePanel.jsx:33-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L33-L273)
- [WorkloadTab.jsx:17-230](file://frontend/src/components/instructor/WorkloadTab.jsx#L17-L230)
- [ScheduledClassCard.jsx:15-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L15-L136)
- [ZeroAttendanceAction.jsx:7-104](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L7-L104)
- [RedeemSubstituteCard.jsx:12-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L12-L284)
- [ProposeChangeCard.jsx:37-346](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L37-L346)

## Architecture Overview
The instructor interface combines REST endpoints for session lifecycle and workload actions with Socket.IO for live attendance updates.

```mermaid
sequenceDiagram
participant Prof as "Instructor Browser"
participant UI as "InstructorPage.jsx"
participant Card as "LiveSessionCard.jsx"
participant Panel as "LiveAttendancePanel.jsx"
participant Sock as "lib/socket.js"
participant WS as "Flask-SocketIO"
participant SessAPI as "sessions.py"
participant AttAPI as "attendance.py"
participant LiveSvc as "live_attendance.py"
Prof->>UI : Select class → Start Session
UI->>SessAPI : POST /api/v1/session/start
SessAPI-->>UI : { session, rotation_seconds }
UI->>Card : Render projector view
Card->>SessAPI : GET /api/v1/session/ : id/qr (every 2s)
Card->>Panel : Pass sessionId
Panel->>Sock : connectSession(sessionId)
Sock->>WS : handshake with JWT
WS-->>Sock : joined + count
Panel->>SessAPI : GET /api/v1/session/ : id/attendees
SessAPI-->>Panel : attendees[]
Note over Panel,Sock : Live roster merges REST rows and socket events
AttAPI->>AttAPI : Student scan succeeds
AttAPI->>LiveSvc : record_check_in()
AttAPI->>WS : emit_checked_in(payload)
WS-->>Panel : student_checked_in
Panel->>Panel : mergeRows() + flash row
```

**Diagram sources**
- [InstructorPage.jsx:68-87](file://frontend/src/pages/InstructorPage.jsx#L68-L87)
- [LiveSessionCard.jsx:43-78](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L78)
- [LiveAttendancePanel.jsx:73-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L73-L161)
- [socket.js:31-80](file://frontend/src/lib/socket.js#L31-L80)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [attendance.py:167-389](file://backend/app/api/attendance.py#L167-L389)
- [live_attendance.py:58-124](file://backend/app/services/live_attendance.py#L58-L124)
- [sockets.py:98-167](file://backend/app/sockets.py#L98-L167)

## Detailed Component Analysis

### Attendance Session Tab
The attendance tab lets an instructor choose a scheduled occurrence, start a live session, project a rotating QR code, and watch students check in.

Key behaviors:
- Polls the faculty class list every five seconds.
- Starts a session only for a class owned by the authenticated instructor and within the timetable gate.
- Replaces any previous active session for the same class.
- Shows a “Session ended” banner when the backend closes or replaces the session.
- Delegates the projector UI to `LiveSessionCard` and the live roster to `LiveAttendancePanel`.

```mermaid
flowchart TD
Start(["Open Instructor Dashboard"]) --> LoadClasses["Poll /faculty/classes"]
LoadClasses --> ChooseClass{"Class selected?"}
ChooseClass --> |No| ShowEmpty["Show no scheduled classes message"]
ChooseClass --> |Yes| StartSession["POST /api/v1/session/start"]
StartSession --> SessionCreated{"Session created?"}
SessionCreated --> |No| ShowError["Show start error banner"]
SessionCreated --> |Yes| RenderCard["Render LiveSessionCard"]
RenderCard --> ProjectQR["Poll /session/:id/qr every 2s"]
ProjectQR --> WatchRoster["Join WebSocket room"]
WatchRoster --> LiveUpdates["Merge student_checked_in events"]
LiveUpdates --> EndChoice{"End session?"}
EndChoice --> |No| Continue["Continue monitoring"]
EndChoice --> |Yes| EndAPI["POST /session/:id/end"]
EndAPI --> Finalize["Show final count and close projector"]
```

**Diagram sources**
- [InstructorPage.jsx:43-87](file://frontend/src/pages/InstructorPage.jsx#L43-L87)
- [InstructorPage.jsx:125-178](file://frontend/src/pages/InstructorPage.jsx#L125-L178)
- [LiveSessionCard.jsx:43-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L126)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

**Section sources**
- [InstructorPage.jsx:43-87](file://frontend/src/pages/InstructorPage.jsx#L43-L87)
- [InstructorPage.jsx:125-178](file://frontend/src/pages/InstructorPage.jsx#L125-L178)

#### Live Session Projector
`LiveSessionCard` is the projector view. It polls the QR endpoint, computes a server-synced countdown, displays the numeric code, and provides the “End Session” control.

Important details:
- QR polling runs every two seconds.
- A 404 or 409 from the QR endpoint means the backend closed or replaced the session; the component stops polling and notifies its parent.
- The countdown uses the server time returned by the QR endpoint to avoid drift.
- Ending a session calls `/session/:id/end`, which broadcasts `session_ended` to watchers.

```mermaid
sequenceDiagram
participant Card as "LiveSessionCard.jsx"
participant API as "sessions.py"
participant WS as "sockets.py"
participant Panel as "LiveAttendancePanel.jsx"
Card->>API : GET /session/ : id/qr
API-->>Card : qr_image, numeric_code, nonce_expires_at, server_time
Card->>Card : Compute secondsLeft and progress bar
Card->>Panel : Pass sessionId
Panel->>WS : join_session(session_id)
WS-->>Panel : joined + count
Card->>API : POST /session/ : id/end
API->>WS : emit_session_ended(count)
WS-->>Panel : session_ended
Panel-->>Card : onSessionEnded(reason, error)
```

**Diagram sources**
- [LiveSessionCard.jsx:43-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L126)
- [LiveSessionCard.jsx:174-233](file://frontend/src/components/instructor/LiveSessionCard.jsx#L174-L233)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)
- [sockets.py:146-167](file://backend/app/sockets.py#L146-L167)

**Section sources**
- [LiveSessionCard.jsx:21-269](file://frontend/src/components/instructor/LiveSessionCard.jsx#L21-L269)

#### Live Attendance Panel
`LiveAttendancePanel` shows who has checked in during the current session. It connects via Socket.IO, joins the session room, loads the initial roster through REST, and merges incoming events.

Design highlights:
- One socket per watched session, preventing two live panels from mixing rosters.
- Connection states: connecting, live, reconnecting, refused.
- Attendee rows are merged by `student_id`; newest first; duplicate events are ignored.
- New check-ins flash green for a short duration.
- If the socket handshake is refused, it falls back to loading the REST roster.

```mermaid
flowchart TD
Join["connectSession(sessionId)"] --> AuthCheck{"JWT valid?"}
AuthCheck --> |No| Refused["Status = refused<br/>Load REST attendees"]
AuthCheck --> |Yes| JoinRoom["join_session(session_id)"]
JoinRoom --> Joined{"joined event?"}
Joined --> |No| JoinError["show join_error"]
Joined --> |Yes| StatusLive["Status = live"]
StatusLive --> LoadAttendees["GET /session/:id/attendees"]
LoadAttendees --> Merge["mergeRows(previous, attendees)"]
Merge --> Events["Listen for student_checked_in"]
Events --> UpdateRow["Add row + flash highlight"]
Events --> SessionEnded["session_ended → load final roster"]
```

**Diagram sources**
- [LiveAttendancePanel.jsx:33-49](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L33-L49)
- [LiveAttendancePanel.jsx:69-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L69-L161)
- [socket.js:31-80](file://frontend/src/lib/socket.js#L31-L80)
- [sockets.py:74-143](file://backend/app/sockets.py#L74-L143)

**Section sources**
- [LiveAttendancePanel.jsx:33-273](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L33-L273)

### Workload Tracking Interface
The workload tab manages today’s classes, live QR sessions, substitute coverage, and workload outcomes.

Primary responsibilities:
- Redeem a substitute key to conduct another professor’s class.
- Start a live session for an owned class.
- Declare zero attendance when no students scanned.
- Show the final outcome once anchored on the workload ledger.
- Keep the live projector view synchronized with the class list.

```mermaid
classDiagram
class WorkloadTab {
+recordedLogs
+liveSession
+endedNote
+handleRecorded(data)
+handleSessionStarted(data, scheduledClass)
+handleRedeemed(data)
+handleEnded(reason, error)
}
class ScheduledClassCard {
+scheduledClass
+log
+liveHere
+viewerIsConductor
+startSession()
}
class RedeemSubstituteCard {
+token
+handleSubmit()
+issueSubstituteForm()
}
class ZeroAttendanceAction {
+classId
+declare()
}
WorkloadTab --> ScheduledClassCard : "renders"
WorkloadTab --> RedeemSubstituteCard : "renders"
WorkloadTab --> ZeroAttendanceAction : "uses for outcomes"
```

**Diagram sources**
- [WorkloadTab.jsx:33-86](file://frontend/src/components/instructor/WorkloadTab.jsx#L33-L86)
- [WorkloadTab.jsx:145-167](file://frontend/src/components/instructor/WorkloadTab.jsx#L145-L167)
- [ScheduledClassCard.jsx:25-66](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L25-L66)
- [RedeemSubstituteCard.jsx:21-52](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L21-L52)
- [ZeroAttendanceAction.jsx:17-42](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L17-L42)

**Section sources**
- [WorkloadTab.jsx:17-230](file://frontend/src/components/instructor/WorkloadTab.jsx#L17-L230)

#### Scheduled Class Cards
Each scheduled class card shows:
- Course code, room, start time, and assigned professor.
- An outcome badge mirroring the on-chain result.
- Actions available before an outcome is recorded: start session and declare zero attendance.
- A read-only outcome card after anchoring, including transaction hash and conductor information.

```mermaid
flowchart TD
Card["ScheduledClassCard"] --> Badge["Compute outcome badge"]
Badge --> HasOutcome{"Outcome recorded?"}
HasOutcome --> |Yes| OutcomeView["Show on-chain outcome card"]
HasOutcome --> |No| Actions["Start Session + Zero Attendance"]
Actions --> Started{"Session started?"}
Started --> |Yes| LiveBadge["Show 'Session live' chip"]
Actions --> Declared{"Zero attendance declared?"}
Declared --> |Yes| OutcomeView
```

**Diagram sources**
- [ScheduledClassCard.jsx:25-66](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L25-L66)
- [ScheduledClassCard.jsx:68-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L68-L136)

**Section sources**
- [ScheduledClassCard.jsx:15-136](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L15-L136)

#### Zero-Attendance Declaration
Declaring zero attendance is irreversible and anchors `CONDUCTED_ZERO_STUDENTS` on-chain. The UI requires a confirmation dialog before submitting.

Behavior:
- Disabled unless a live session is running and the viewer is the conductor.
- Substitutes can declare zero attendance for covered classes.
- On success, the workload tab refreshes and records the session log.

```mermaid
flowchart TD
Click["Click 'Declare Zero Attendance'"] --> Confirm["Show confirmation dialog"]
Confirm --> Cancel{"Cancel?"}
Cancel --> |Yes| Back["Return to card"]
Cancel --> |No| Submit["POST /faculty/session/zero-attendance"]
Submit --> Success{"Success?"}
Success --> |No| Error["Show workload error banner"]
Success --> |Yes| Record["Update recordedLogs + refresh classes"]
```

**Diagram sources**
- [ZeroAttendanceAction.jsx:17-42](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L17-L42)
- [ZeroAttendanceAction.jsx:44-104](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L44-L104)

**Section sources**
- [ZeroAttendanceAction.jsx:7-104](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L7-L104)

### Substitute Teacher Credits and Coverage
The substitute flow separates issuing and redeeming:

- **Issuing:** The scheduled professor selects a class and a colleague, receives a one-time token, and shares it.
- **Redeeming:** The covering colleague logs in as themselves, pastes the token, and starts the class’s live session as conductor.
- **Credit rule:** Workload credit stays with the primary professor; the substitute is recorded as conductor.

```mermaid
sequenceDiagram
participant Prof as "Scheduled Professor"
participant Colleague as "Covering Colleague"
participant IssueAPI as "/faculty/substitute/issue"
participant RedeemAPI as "/faculty/substitute/redeem"
participant TokenSvc as "substitute_token.py"
participant WL as "WorkloadTab.jsx"
Prof->>IssueAPI : { class_id, substitute_id }
IssueAPI->>TokenSvc : mint(issued_by, substitute_id, class_id)
TokenSvc-->>Prof : substitute_token + expires_at
Colleague->>RedeemAPI : { token }
RedeemAPI->>TokenSvc : verify(token)
TokenSvc-->>Colleague : claims
RedeemAPI-->>WL : { session, conductorId, class_id }
WL->>WL : Start live session as substitute
```

**Diagram sources**
- [RedeemSubstituteCard.jsx:124-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L124-L284)
- [RedeemSubstituteCard.jsx:27-52](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L27-L52)
- [substitute_token.py:38-83](file://backend/app/services/substitute_token.py#L38-L83)
- [WorkloadTab.jsx:67-81](file://frontend/src/components/instructor/WorkloadTab.jsx#L67-L81)

**Section sources**
- [RedeemSubstituteCard.jsx:12-284](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L12-L284)
- [substitute_token.py:1-83](file://backend/app/services/substitute_token.py#L1-L83)
- [WorkloadTab.jsx:67-81](file://frontend/src/components/instructor/WorkloadTab.jsx#L67-L81)

### Grade Proposal Workflow
The grade corrections tab supports proposing changes to student records. In this MVP, instructors can propose changes to the `grade` or `attendance` field.

Workflow:
1. Validate student ID, new value, and evidence file.
2. Upload evidence to IPFS.
3. Anchor the proposal on-chain with the IPFS content identifier.
4. Display proposal metadata, block number, transaction hash, and evidence link.
5. Require a second signature from HOD or Exam Controller to execute.

```mermaid
flowchart TD
Form["ProposeChangeCard form"] --> Validate["Client validation"]
Validate --> Valid{"Valid?"}
Valid --> |No| ShowValidation["Show validation error"]
Valid --> |Yes| Upload["POST /ipfs/upload"]
Upload --> Pinned{"Evidence pinned?"}
Pinned --> |No| UploadError["Show upload error"]
Pinned --> |Yes| Propose["POST /records/propose with ipfsCid"]
Propose --> Anchored{"Proposal anchored?"}
Anchored --> |No| ProposeError["Show propose error"]
Anchored --> |Yes| Success["Show proposal id, block, tx hash, CID"]
```

**Diagram sources**
- [ProposeChangeCard.jsx:61-77](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L61-L77)
- [ProposeChangeCard.jsx:79-123](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L79-L123)
- [ProposeChangeCard.jsx:139-211](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L139-L211)

**Section sources**
- [ProposeChangeCard.jsx:37-346](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L37-L346)

## Dependency Analysis
The instructor interface depends on several backend modules:

```mermaid
graph LR
Front["Frontend Instructor Components"] --> SessionsAPI["sessions.py"]
Front --> AttendanceAPI["attendance.py"]
Front --> SocketLib["lib/socket.js"]
SessionsAPI --> LiveSvc["live_attendance.py"]
SessionsAPI --> Workload["workload service"]
AttendanceAPI --> LiveSvc
AttendanceAPI --> Blockchain["blockchain service"]
AttendanceAPI --> Sockets["sockets.py"]
SocketLib --> Sockets
Sockets --> LiveSvc
```

**Diagram sources**
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [socket.js:1-14](file://frontend/src/lib/socket.js#L1-L14)

**Section sources**
- [sessions.py:1-35](file://backend/app/api/sessions.py#L1-L35)
- [attendance.py:1-29](file://backend/app/api/attendance.py#L1-L29)
- [live_attendance.py:1-17](file://backend/app/services/live_attendance.py#L1-L17)
- [sockets.py:1-22](file://backend/app/sockets.py#L1-L22)
- [socket.js:1-14](file://frontend/src/lib/socket.js#L1-L14)

## Performance Considerations
- **QR polling interval:** Two seconds balances freshness with network load.
- **Socket reconnection:** The client retries failed handshakes and reconnects automatically.
- **Roster merging:** The frontend merges REST and socket data to avoid dropping events during transport gaps.
- **Connection-per-session sockets:** Prevents cross-talk between multiple live panels.
- **Server-side emit resilience:** WebSocket emits swallow errors so a failing message queue does not slow down on-chain locking.
- **Class polling:** Five-second polling avoids excessive requests while keeping class badges current.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide

### Live Attendance Panel Shows Offline or Reconnecting
Symptoms:
- Connection badge shows “Offline” or “Reconnecting.”
- The panel still loads the last known roster from REST.

Likely causes:
- Missing or expired JWT in the socket handshake.
- Network interruption or backend restart.
- Join permission denied because the user is not the session conductor or observer role.

Resolution steps:
- Sign out and sign in again to refresh the stored JWT.
- Check whether the session is still active and conducted by the current user.
- Allow automatic reconnection; the client retries after three seconds.

**Section sources**
- [LiveAttendancePanel.jsx:84-161](file://frontend/src/components/instructor/LiveAttendancePanel.jsx#L84-L161)
- [socket.js:47-59](file://frontend/src/lib/socket.js#L47-L59)
- [sockets.py:74-143](file://backend/app/sockets.py#L74-L143)

### QR Code Stops Rotating or Shows “Session Ended”
Symptoms:
- The projector view stops updating.
- A banner says the session was closed or ended.

Likely causes:
- The instructor ended the session.
- Another device ended or replaced the session.
- A substitute redeemed a key for the same class.
- The backend returned 404 or 409 from the QR endpoint.

Resolution steps:
- Start a new session for the same class if the outcome has not been recorded.
- Verify whether a substitute is conducting the class.
- Check the workload tab for the final outcome.

**Section sources**
- [LiveSessionCard.jsx:43-78](file://frontend/src/components/instructor/LiveSessionCard.jsx#L43-L78)
- [LiveSessionCard.jsx:98-126](file://frontend/src/components/instructor/LiveSessionCard.jsx#L98-L126)
- [sessions.py:111-152](file://backend/app/api/sessions.py#L111-L152)
- [sessions.py:155-204](file://backend/app/api/sessions.py#L155-L204)

### Cannot Start a Session
Symptoms:
- Starting a session fails with an error banner.

Likely causes:
- No class selected.
- The class is not owned by the authenticated instructor.
- The timetable gate denies the start time.
- A previous active session exists and is being replaced.

Resolution steps:
- Refresh the class list.
- Confirm the selected class belongs to the logged-in instructor.
- Retry after the scheduled window opens.

**Section sources**
- [InstructorPage.jsx:68-87](file://frontend/src/pages/InstructorPage.jsx#L68-L87)
- [sessions.py:60-108](file://backend/app/api/sessions.py#L60-L108)

### Substitute Key Redemption Fails
Symptoms:
- Redeeming a key returns an error.

Likely causes:
- Empty or malformed token.
- Expired substitute token.
- Wrong purpose claim.
- Token already redeemed.

Resolution steps:
- Ask the original professor to issue a fresh key.
- Paste the full token exactly as issued.
- Redeem within the configured expiration window.

**Section sources**
- [RedeemSubstituteCard.jsx:27-52](file://frontend/src/components/instructor/RedeemSubstituteCard.jsx#L27-L52)
- [substitute_token.py:62-83](file://backend/app/services/substitute_token.py#L62-L83)

### Zero-Attendance Declaration Is Disabled
Symptoms:
- The “Declare Zero Attendance” button is disabled.

Likely causes:
- No live session is running for the class.
- The viewer is not the conductor.
- A substitute is conducting the class, so only their live view can declare zero attendance.

Resolution steps:
- Start the session first.
- Ensure you are the conductor or the substitute conducting the class.

**Section sources**
- [ScheduledClassCard.jsx:98-115](file://frontend/src/components/instructor/ScheduledClassCard.jsx#L98-L115)
- [ZeroAttendanceAction.jsx:17-42](file://frontend/src/components/instructor/ZeroAttendanceAction.jsx#L17-L42)

### Record Change Proposal Fails
Symptoms:
- Evidence upload or proposal submission fails.

Likely causes:
- Invalid student ID or missing new value.
- Unsupported or oversized evidence file.
- IPFS upload failure.
- On-chain proposal submission failure.

Resolution steps:
- Fix the form validation messages.
- Use PDF, PNG, or JPG under the size limit.
- Retry the upload and then resubmit the proposal.

**Section sources**
- [ProposeChangeCard.jsx:61-77](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L61-L77)
- [ProposeChangeCard.jsx:79-123](file://frontend/src/components/instructor/ProposeChangeCard.jsx#L79-L123)

## Conclusion
The instructor interface provides a cohesive workspace for running live attendance, managing workload outcomes, delegating classes to substitutes, and proposing auditable academic record changes. Its architecture separates concerns cleanly:

- The dashboard shell coordinates tabs and class state.
- The projector view handles QR rotation and session control.
- The live attendance panel merges REST and WebSocket data for robust real-time updates.
- The workload tab unifies owned classes, substitute coverage, and on-chain outcomes.
- The proposal workflow ties IPFS evidence to on-chain governance.

For reliable operation, ensure the instructor’s JWT remains valid, the QR feed is polled regularly, and the WebSocket connection is allowed to reconnect automatically. When outcomes are missing, check whether a session is still live, whether a substitute is conducting, or whether the workload ledger needs a zero-attendance declaration.

[No sources needed since this section summarizes without analyzing specific files]