import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import PageLayout from "../components/PageLayout.jsx";
import Button from "../components/ui/Button.jsx";
import Card from "../components/ui/Card.jsx";
import StatusBanner from "../components/ui/StatusBanner.jsx";
import LiveSessionCard from "../components/instructor/LiveSessionCard.jsx";
import ExportReportCard from "../components/ExportReportCard.jsx";
import GradeCorrectionRequestCard from "../components/instructor/GradeCorrectionRequestCard.jsx";
import AwardListUploadCard from "../components/AwardListUploadCard.jsx";
import WorkloadTab from "../components/instructor/WorkloadTab.jsx";
import { api } from "../lib/api.js";
import { describeApiError } from "../lib/attendanceMessages.js";

import { describeWorkloadError, formatDateTime, loadFacultyClasses } from "../lib/workload.js";

const CLASSES_POLL_MS = 5000;

// Dashboard sections as tabs on this route (no new routes — see App.jsx),
// the same pattern as the HOD dashboard. Unlike HodPage, sections stay
// mounted and are hidden with CSS instead of unmounted, so a live
// attendance QR keeps polling while the instructor checks another tab
// mid-session.
const TABS = [
  { id: "attendance", label: "Attendance Session" },
  { id: "workload", label: "My Classes · Substitute" },
  { id: "grades", label: "Grade corrections" },
];

export default function InstructorPage() {
  const user = useOutletContext();
  const [tab, setTab] = useState("attendance");
  const [classes, setClasses] = useState(null);
  const [classesError, setClassesError] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [classId, setClassId] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);
  const [session, setSession] = useState(null);
  const [endedNote, setEndedNote] = useState(null);

  const refreshClasses = useCallback(() => setRefreshVersion((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    async function poll() {
      if (inFlight) return;
      inFlight = true;
      try {
        const rows = await loadFacultyClasses();
        if (active) {
          setClasses(rows);
          setClassesError(null);
        }
      } catch (error) {
        if (active) setClassesError(error);
      } finally {
        inFlight = false;
      }
    }
    poll();
    const timer = setInterval(poll, CLASSES_POLL_MS);
    return () => { active = false; clearInterval(timer); };
  }, [user.id, refreshVersion]);

  const [dateScope, setDateScope] = useState("TODAY"); // "TODAY" | "WEEK" | "ALL"
  const [classSearch, setClassSearch] = useState("");
  const [roomFilter, setRoomFilter] = useState("ALL");
  const [startingId, setStartingId] = useState(null);

  const selectedClass = classes?.find((entry) => String(entry.id) === classId) || classes?.[0];

  const formatRoom = (r) => {
    const s = String(r || "").trim();
    if (!s) return "Room TBD";
    return /^(room|lab)\b/i.test(s) ? s : `Room ${s}`;
  };

  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

  const { todayCount, weekCount, roomsList, filteredClasses } = useMemo(() => {
    const list = classes || [];
    const nowMs = Date.now();
    const weekEndMs = nowMs + 7 * 24 * 60 * 60 * 1000;
    const rooms = new Set();
    let tCnt = 0;
    let wCnt = 0;

    list.forEach((c) => {
      if (c.room) rooms.add(formatRoom(c.room));
      const dKey = new Date(c.startTime).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
      const ms = new Date(c.startTime).getTime();
      if (dKey === todayKey) tCnt++;
      if (ms >= nowMs - 24 * 60 * 60 * 1000 && ms <= weekEndMs) wCnt++;
    });

    const effectiveScope = dateScope === "TODAY" && tCnt === 0 && wCnt > 0 ? "WEEK" : dateScope;
    const q = classSearch.trim().toLowerCase();

    const filtered = list.filter((c) => {
      const dKey = new Date(c.startTime).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
      const ms = new Date(c.startTime).getTime();
      if (effectiveScope === "TODAY" && dKey !== todayKey) return false;
      if (effectiveScope === "WEEK" && (ms < nowMs - 24 * 60 * 60 * 1000 || ms > weekEndMs)) return false;
      if (roomFilter !== "ALL" && formatRoom(c.room) !== roomFilter) return false;
      if (!q) return true;
      return [c.courseCode, c.courseTitle, c.room, formatDateTime(c.startTime), c.outcome].some((v) =>
        String(v || "").toLowerCase().includes(q)
      );
    });

    return {
      todayCount: tCnt,
      weekCount: wCnt,
      roomsList: Array.from(rooms).sort(),
      filteredClasses: filtered,
    };
  }, [classes, dateScope, classSearch, roomFilter, todayKey]);

  async function startSession(targetClass = selectedClass) {
    if (starting || !targetClass) return;
    setStarting(true);
    setStartingId(targetClass.id);
    setStartError(null);
    setEndedNote(null);
    try {
      const data = await api("/session/start", {
        method: "POST", body: { class_id: targetClass.id },
      });
      setSession({
        ...data.session,
        class_id: [
          targetClass.courseCode + (targetClass.courseTitle ? ` — ${targetClass.courseTitle}` : ""),
          targetClass.sectionLabel,
          targetClass.professorName,
          formatRoom(targetClass.room),
        ].filter(Boolean).join(" · "),
        rotation_seconds: data.rotation_seconds,
      });
    } catch (error) {
      setStartError(error);
    } finally {
      setStarting(false);
      setStartingId(null);
    }
  }

  const handleEnded = useCallback((reason, error) => {
    setSession(null);
    setEndedNote({ reason, message: error ? error.message : null });
  }, []);

  return (
    <PageLayout
      role="Instructor"
      title="Instructor Dashboard"
      wide
      description="Manage live attendance, delegate classes to colleagues or cover a class with a substitute key. Primary professors keep the workload credit. Request grade corrections with IPFS justification evidence; only the HOD can approve or reject them."
    >
      <div role="tablist" aria-label="Instructor dashboard sections" className="flex flex-wrap gap-2">
        {TABS.map((entry) => (
          <Button
            key={entry.id}
            variant={tab === entry.id ? "primary" : "secondary"}
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </Button>
        ))}
      </div>

      {classes === null && !classesError ? (
        <p className="text-sm text-ink-muted" role="status">Loading your scheduled classes…</p>
      ) : null}
      {classesError ? (
        <StatusBanner tone={classes === null ? "error" : "warning"} title="Couldn't refresh your classes">
          {describeWorkloadError(classesError)}
          {classes !== null ? " Showing the last loaded classes; retrying automatically." : null}
        </StatusBanner>
      ) : null}

      <div role="tabpanel" hidden={tab !== "attendance"}>
        {endedNote ? (
          <StatusBanner tone={endedNote.reason === "closed" ? "warning" : "info"} title="Session ended">
            {endedNote.reason === "closed"
              ? "This session was closed or replaced on the backend — the QR feed stopped. Start a new session to project a fresh code."
              : "This session is closed on the backend — rotation stopped and later scans are rejected. Attendance already locked on-chain is unaffected. Start a new session to project a fresh code."}
          </StatusBanner>
        ) : null}

        {session ? (
          <LiveSessionCard key={session.id} session={session} onEnded={handleEnded} />
        ) : (
          <Card
            title="Start a session"
            description="Find your current or upcoming class below and click Start Session. Times are shown in Asia/Karachi."
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant={dateScope === "TODAY" ? "primary" : "secondary"}
                    onClick={() => setDateScope("TODAY")}
                  >
                    Today ({todayCount})
                  </Button>
                  <Button
                    type="button"
                    variant={dateScope === "WEEK" ? "primary" : "secondary"}
                    onClick={() => setDateScope("WEEK")}
                  >
                    This Week ({weekCount})
                  </Button>
                  <Button
                    type="button"
                    variant={dateScope === "ALL" ? "primary" : "secondary"}
                    onClick={() => setDateScope("ALL")}
                  >
                    All Upcoming ({(classes || []).length})
                  </Button>
                </div>
                <span className="text-xs text-ink-muted">
                  Showing {filteredClasses.length} class(es)
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  className="min-w-[200px] flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:outline-2 focus:outline-primary"
                  placeholder="Search by subject, room, or time..."
                  value={classSearch}
                  onChange={(e) => setClassSearch(e.target.value)}
                />
                <select
                  className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
                  value={roomFilter}
                  onChange={(e) => setRoomFilter(e.target.value)}
                >
                  <option value="ALL">All Rooms & Labs</option>
                  {roomsList.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              {!classes?.length ? (
                <p className="text-sm text-ink-muted py-2">No scheduled classes available yet.</p>
              ) : filteredClasses.length === 0 ? (
                <p className="text-sm text-ink-muted py-2">No classes match your current filter. Try "This Week" or "All Upcoming".</p>
              ) : (
                <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                  {filteredClasses.map((entry) => {
                    const nowMs = Date.now();
                    const startMs = new Date(entry.startTime).getTime();
                    const endMs = entry.endTime ? new Date(entry.endTime).getTime() : startMs + 60 * 60000;
                    const isActiveWindow = nowMs >= startMs - 15 * 60000 && nowMs <= endMs;
                    const isEnded = nowMs > endMs;
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${
                          isActiveWindow
                            ? "border-primary/40 bg-primary/5"
                            : "border-line bg-surface-muted/50 opacity-80"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-ink">
                              {entry.courseCode}
                              {entry.courseTitle ? ` — ${entry.courseTitle}` : ""}
                            </span>
                            {entry.sectionLabel ? (
                              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 border border-indigo-200">
                                {entry.sectionLabel}
                              </span>
                            ) : null}
                            {isActiveWindow ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                Active Now
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                {isEnded ? "Ended" : "Not in class time"}
                              </span>
                            )}
                            {entry.outcome ? (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                {entry.outcome}
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {entry.professorName ? <><span className="font-semibold text-ink">{entry.professorName}</span> · </> : null}
                            <span className="font-semibold text-primary">{formatRoom(entry.room)}</span> · {formatDateTime(entry.startTime)}
                          </div>
                        </div>
                        <Button
                          type="button"
                          loading={starting && startingId === entry.id}
                          disabled={!isActiveWindow || starting}
                          onClick={() => startSession(entry)}
                        >
                          {isActiveWindow ? "Start Session" : isEnded ? "Ended" : "Locked"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {startError ? (
              <div className="mt-4">
                <StatusBanner tone="error" title="Couldn't start the session">
                  {describeApiError(startError)}
                </StatusBanner>
              </div>
            ) : null}
          </Card>
        )}

      </div>

      {/* Module 3 — faculty workload ledger: today's classes, live QR
          sessions, substitute keys, zero-attendance declarations. */}
      <div role="tabpanel" hidden={tab !== "workload"}>
        <WorkloadTab user={user} classes={classes} onRefresh={refreshClasses} />
      </div>

      {/* Grade corrections and this instructor's requests. */}
      <div role="tabpanel" hidden={tab !== "grades"}>
        <div className="space-y-6">
          <AwardListUploadCard />
          <GradeCorrectionRequestCard />
        </div>
      </div>
    </PageLayout>
  );
}
