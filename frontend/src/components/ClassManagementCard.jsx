import { useCallback, useEffect, useState } from "react";
import Button from "./ui/Button.jsx";
import Card from "./ui/Card.jsx";
import Spinner from "./ui/Spinner.jsx";
import StatusBanner from "./ui/StatusBanner.jsx";
import { api } from "../lib/api.js";
import { formatDateTime } from "../lib/workload.js";

const DAYS = [
  { value: 0, label: "Monday" },
  { value: 1, label: "Tuesday" },
  { value: 2, label: "Wednesday" },
  { value: 3, label: "Thursday" },
  { value: 4, label: "Friday" },
];

export default function ClassManagementCard() {
  const [classes, setClasses] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  const [activeId, setActiveId] = useState(null);
  const [mode, setMode] = useState(null); // "cancel" | "move"
  const [reason, setReason] = useState("");
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [periodId, setPeriodId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [clsRes, roomRes, perRes] = await Promise.all([
        api("/timetable/classes"),
        api("/rooms"),
        api("/periods"),
      ]);
      const upcoming = (clsRes.classes || []).filter((c) => !c.outcome);
      setClasses(upcoming);
      const rList = roomRes.rooms || [];
      setRooms(rList);
      const pList = (perRes.periods || []).filter((p) => !p.isBreak && p.ordinal != null);
      setPeriods(pList);
      if (rList.length && !roomId) setRoomId(String(rList[0].id));
      if (pList.length && !periodId) setPeriodId(String(pList[0].id));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [roomId, periodId]);

  useEffect(() => {
    load();
  }, [load]);

  function openAction(cls, nextMode) {
    setActiveId(cls.id);
    setMode(nextMode);
    setReason("");
    setActionError(null);
    setActionSuccess(null);
    if (rooms.length) setRoomId(String(rooms[0].id));
    if (periods.length) setPeriodId(String(periods[0].id));
  }

  async function handleCancel(e) {
    e.preventDefault();
    if (reason.trim().length < 3) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/faculty/occurrences/${activeId}/cancel`, {
        method: "POST",
        body: { reason: reason.trim() },
      });
      setActionSuccess(`Class #${activeId} cancelled.`);
      setActiveId(null);
      setMode(null);
      await load();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(e) {
    e.preventDefault();
    if (reason.trim().length < 3 || !periodId || !roomId) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/faculty/occurrences/${activeId}/move`, {
        method: "POST",
        body: {
          day_of_week: Number(dayOfWeek),
          period_id: Number(periodId),
          room_id: Number(roomId),
          reason: reason.trim(),
        },
      });
      setActionSuccess(`Class #${activeId} rescheduled.`);
      setActiveId(null);
      setMode(null);
      await load();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  }

  const q = search.trim().toLowerCase();
  const filtered = (classes || []).filter((c) => {
    if (!q) return true;
    return (
      (c.courseCode || "").toLowerCase().includes(q) ||
      (c.room || "").toLowerCase().includes(q) ||
      (c.professorName || "").toLowerCase().includes(q)
    );
  });

  return (
    <Card
      title="Manage classes (Cancel & Reschedule)"
      description="Cancel or reschedule upcoming classes directly from the dashboard."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search course, room, or teacher…"
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-2 focus:outline-primary sm:max-w-xs"
        />
        <Button variant="secondary" onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>

      {actionSuccess ? (
        <div className="mt-3">
          <StatusBanner tone="success" title="Updated">{actionSuccess}</StatusBanner>
        </div>
      ) : null}

      {actionError ? (
        <div className="mt-3">
          <StatusBanner tone="error" title="Action failed">{actionError.message}</StatusBanner>
        </div>
      ) : null}

      <div className="mt-4">
        {loading && classes === null ? (
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            <Spinner /> Loading scheduled classes…
          </div>
        ) : error ? (
          <StatusBanner tone="error" title="Couldn't load classes">{error.message}</StatusBanner>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-ink-muted">No upcoming editable classes found.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.slice(0, 12).map((cls) => (
              <div key={cls.id} className="rounded-lg border border-line bg-surface px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">
                      {cls.courseCode} · Room {cls.room}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {cls.professorName || `Faculty #${cls.professorId}`} · {formatDateTime(cls.startTime)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => openAction(cls, "move")}>
                      Reschedule
                    </Button>
                    <Button variant="danger" onClick={() => openAction(cls, "cancel")}>
                      Cancel Class
                    </Button>
                  </div>
                </div>

                {activeId === cls.id && mode === "cancel" ? (
                  <form onSubmit={handleCancel} className="mt-3 rounded-lg border border-line bg-surface-muted p-3">
                    <label className="block text-xs font-bold uppercase tracking-wide text-ink-muted">
                      Cancellation reason (min 3 chars)
                    </label>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Faculty unavailable"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                      />
                      <Button type="submit" variant="danger" loading={busy} disabled={reason.trim().length < 3}>
                        Confirm Cancel
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setActiveId(null)}>
                        Close
                      </Button>
                    </div>
                  </form>
                ) : null}

                {activeId === cls.id && mode === "move" ? (
                  <form onSubmit={handleMove} className="mt-3 rounded-lg border border-line bg-surface-muted p-3 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <select
                        value={dayOfWeek}
                        onChange={(e) => setDayOfWeek(e.target.value)}
                        className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                      >
                        {DAYS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                      <select
                        value={periodId}
                        onChange={(e) => setPeriodId(e.target.value)}
                        className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                      >
                        {periods.map((p) => (
                          <option key={p.id} value={p.id}>P{p.ordinal} ({p.startTime}–{p.endTime})</option>
                        ))}
                      </select>
                      <select
                        value={roomId}
                        onChange={(e) => setRoomId(e.target.value)}
                        className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                      >
                        {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reschedule reason (min 3 chars)"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                      />
                      <Button type="submit" loading={busy} disabled={reason.trim().length < 3}>
                        Confirm Reschedule
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setActiveId(null)}>
                        Close
                      </Button>
                    </div>
                  </form>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
