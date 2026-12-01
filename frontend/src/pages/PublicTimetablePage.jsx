import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../components/ui/Button.jsx";
import Card from "../components/ui/Card.jsx";
import Spinner from "../components/ui/Spinner.jsx";
import StatusBanner from "../components/ui/StatusBanner.jsx";
import { api } from "../lib/api.js";

const DAYS = [
  { idx: 0, name: "Monday" },
  { idx: 1, name: "Tuesday" },
  { idx: 2, name: "Wednesday" },
  { idx: 3, name: "Thursday" },
  { idx: 4, name: "Friday" },
  { idx: 5, name: "Saturday" },
];

const PALETTE = [
  { bg: "bg-sky-50", border: "border-sky-300", dot: "bg-sky-500", text: "text-sky-900" },
  { bg: "bg-emerald-50", border: "border-emerald-300", dot: "bg-emerald-500", text: "text-emerald-900" },
  { bg: "bg-amber-50", border: "border-amber-300", dot: "bg-amber-500", text: "text-amber-900" },
  { bg: "bg-violet-50", border: "border-violet-300", dot: "bg-violet-500", text: "text-violet-900" },
  { bg: "bg-rose-50", border: "border-rose-300", dot: "bg-rose-500", text: "text-rose-900" },
  { bg: "bg-teal-50", border: "border-teal-300", dot: "bg-teal-500", text: "text-teal-900" },
  { bg: "bg-indigo-50", border: "border-indigo-300", dot: "bg-indigo-500", text: "text-indigo-900" },
  { bg: "bg-orange-50", border: "border-orange-300", dot: "bg-orange-500", text: "text-orange-900" },
];

export default function PublicTimetablePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [teacher, setTeacher] = useState("ALL");
  const [department, setDepartment] = useState("ALL");
  const [section, setSection] = useState("ALL");
  const [room, setRoom] = useState("ALL");
  const [day, setDay] = useState("ALL");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
  const [colourBy, setColourBy] = useState("course"); // "course" | "teacher" | "room" | "department"

  useEffect(() => {
    let active = true;
    setLoading(true);
    api("/public/timetable")
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filteredSlots = useMemo(() => {
    const slots = data?.slots || [];
    const q = search.trim().toLowerCase();
    return slots.filter((s) => {
      if (teacher !== "ALL" && s.faculty_name !== teacher) return false;
      if (department !== "ALL" && s.department !== department) return false;
      if (section !== "ALL" && s.section_name !== section) return false;
      if (room !== "ALL" && s.room_name !== room) return false;
      if (day !== "ALL" && String(s.day_of_week) !== day) return false;
      if (!q) return true;
      return [s.faculty_name, s.course_code, s.course_title, s.section_name, s.room_name, s.department, s.day_name]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [data, teacher, department, section, room, day, search]);

  const colourKeyForSlot = (s) => {
    if (colourBy === "teacher") return s.faculty_name || "Unknown";
    if (colourBy === "room") return s.room_name || "Unknown";
    if (colourBy === "department") return s.department || "General";
    return s.course_title || s.course_code || "Course";
  };

  const colourLegend = useMemo(() => {
    const map = new Map();
    filteredSlots.forEach((s) => {
      const k = colourKeyForSlot(s);
      if (!map.has(k)) {
        map.set(k, PALETTE[map.size % PALETTE.length]);
      }
    });
    return map;
  }, [filteredSlots, colourBy]);

  const visibleDays = useMemo(() => {
    if (day !== "ALL") return DAYS.filter((d) => String(d.idx) === day);
    return DAYS;
  }, [day]);

  const periods = data?.periods || [];

  const freeSlotsSummary = useMemo(() => {
    if (teacher === "ALL" || periods.length === 0) return null;
    const busyKeys = new Set(
      (data?.slots || [])
        .filter((s) => s.faculty_name === teacher)
        .map((s) => `${s.day_of_week}-${s.period_id}`)
    );
    const total = DAYS.length * periods.length;
    const busy = busyKeys.size;
    return { busy, free: Math.max(0, total - busy) };
  }, [teacher, data, periods]);

  function resetFilters() {
    setTeacher("ALL");
    setDepartment("ALL");
    setSection("ALL");
    setRoom("ALL");
    setDay("ALL");
    setSearch("");
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary">EduLedger · University Portal</p>
          <h1 className="text-2xl font-bold text-ink">
            Public University Timetable {data?.term?.name ? `— ${data.term.name}` : ""}
          </h1>
          <p className="text-sm text-ink-muted">
            Check live class schedules, rooms, and faculty availability without signing in.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => window.print()}>
            Print / Save PDF
          </Button>
          <Link
            to="/login"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            University Sign In
          </Link>
        </div>
      </div>

      {loading ? (
        <Card>
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            <Spinner /> Loading live university timetable...
          </div>
        </Card>
      ) : error ? (
        <StatusBanner tone="error" title="Could not load public timetable">{error}</StatusBanner>
      ) : (
        <>
          <Card title="Filter & Color Options" description="Select a teacher, department, class section, or room, and choose how cards are color-coded.">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Teacher
                  <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" value={teacher} onChange={(e) => setTeacher(e.target.value)}>
                    <option value="ALL">All Teachers</option>
                    {(data?.filters?.teachers || []).map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Department
                  <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" value={department} onChange={(e) => setDepartment(e.target.value)}>
                    <option value="ALL">All Departments</option>
                    {(data?.filters?.departments || []).map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Class / Section
                  <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" value={section} onChange={(e) => setSection(e.target.value)}>
                    <option value="ALL">All Sections</option>
                    {(data?.filters?.sections || []).map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Room / Lab
                  <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" value={room} onChange={(e) => setRoom(e.target.value)}>
                    <option value="ALL">All Rooms</option>
                    {(data?.filters?.rooms || []).map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Day
                  <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" value={day} onChange={(e) => setDay(e.target.value)}>
                    <option value="ALL">All Days (Mon–Sat)</option>
                    {DAYS.map((d) => <option key={d.idx} value={String(d.idx)}>{d.name}</option>)}
                  </select>
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Colour By
                  <select className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink" value={colourBy} onChange={(e) => setColourBy(e.target.value)}>
                    <option value="course">Course</option>
                    <option value="teacher">Teacher</option>
                    <option value="room">Room / Lab</option>
                    <option value="department">Department</option>
                  </select>
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-ink-muted">
                  Search
                  <input
                    type="search"
                    className="mt-1 w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-xs text-ink"
                    placeholder="Subject, teacher..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-muted">
                Showing <span className="font-semibold text-ink">{filteredSlots.length}</span> scheduled class(es)
              </span>
              <button type="button" onClick={resetFilters} className="text-xs font-semibold text-primary hover:underline">
                Reset All Filters
              </button>
            </div>

            {colourLegend.size > 0 ? (
              <div className="mt-3 rounded-lg border border-line bg-surface-muted p-2.5">
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  Color Key ({colourBy})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(colourLegend.entries()).slice(0, 24).map(([label, style]) => (
                    <span
                      key={label}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.bg} ${style.border} ${style.text}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {freeSlotsSummary ? (
              <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-ink">
                <span className="font-bold">{teacher}</span> has <span className="font-bold">{freeSlotsSummary.busy}</span> scheduled class(es) this week. Empty cells below show when they are <span className="font-bold text-emerald-700">Free / Available</span>.
              </div>
            ) : null}
          </Card>

          {(data?.slots || []).length === 0 ? (
            <StatusBanner tone="info" title="No classes published yet">
              The live timetable is currently empty. Once the HOD publishes a timetable, it will appear here automatically.
            </StatusBanner>
          ) : periods.length > 0 ? (
            <Card
              title={viewMode === "grid" ? "Weekly Schedule Grid" : "Weekly Schedule List"}
              actions={
                <div className="flex gap-1.5">
                  <Button variant={viewMode === "grid" ? "primary" : "secondary"} onClick={() => setViewMode("grid")}>
                    Matrix Grid
                  </Button>
                  <Button variant={viewMode === "list" ? "primary" : "secondary"} onClick={() => setViewMode("list")}>
                    List View
                  </Button>
                </div>
              }
            >
              {viewMode === "list" ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-line bg-surface-muted text-ink-muted">
                        <th className="p-2 font-bold">Day</th>
                        <th className="p-2 font-bold">Time</th>
                        <th className="p-2 font-bold">Class / Section</th>
                        <th className="p-2 font-bold">Subject</th>
                        <th className="p-2 font-bold">Teacher</th>
                        <th className="p-2 font-bold">Room</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSlots.map((s) => {
                        const style = colourLegend.get(colourKeyForSlot(s)) || PALETTE[0];
                        return (
                          <tr key={s.id} className="border-b border-line last:border-0">
                            <td className="p-2">{s.day_name}</td>
                            <td className="p-2 font-mono whitespace-nowrap">{s.start_time} – {s.end_time}</td>
                            <td className="p-2">{s.section_name}</td>
                            <td className="p-2">
                              <span className={`inline-block rounded border px-2 py-0.5 font-semibold ${style.bg} ${style.border} ${style.text}`}>
                                {s.course_title}
                              </span>
                            </td>
                            <td className="p-2 text-primary font-medium">{s.faculty_name}</td>
                            <td className="p-2">{s.room_name}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-line bg-surface-muted text-ink-muted">
                        <th className="p-2.5 font-bold">Time Slot</th>
                        {visibleDays.map((d) => (
                          <th key={d.idx} className="p-2.5 font-bold min-w-[155px]">{d.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {periods.map((p) => (
                        <tr key={p.id} className="border-b border-line align-top">
                          <td className="p-2.5 font-mono font-semibold text-ink whitespace-nowrap bg-surface-muted/40">
                            <div>{p.start_time} – {p.end_time}</div>
                            {p.label ? <div className="text-[11px] text-ink-muted">{p.label}</div> : null}
                          </td>
                          {visibleDays.map((d) => {
                            const cellSlots = filteredSlots.filter(
                              (s) => s.day_of_week === d.idx && s.period_id === p.id
                            );
                            return (
                              <td key={d.idx} className="p-2 border-l border-line">
                                {cellSlots.length === 0 ? (
                                  <span className="text-[11px] text-emerald-700/80 font-medium">
                                    {teacher !== "ALL" ? "Free" : "—"}
                                  </span>
                                ) : (
                                  <div className="space-y-1.5">
                                    {cellSlots.map((s) => {
                                      const style = colourLegend.get(colourKeyForSlot(s)) || PALETTE[0];
                                      return (
                                        <div key={s.id} className={`rounded-md border p-2 ${style.bg} ${style.border}`}>
                                          <div className={`font-bold leading-tight ${style.text}`}>{s.course_title}</div>
                                          <div className="text-[11px] text-primary font-semibold">{s.faculty_name}</div>
                                          <div className="text-[11px] text-ink-muted">{s.section_name} · {s.room_name}</div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ) : null}
        </>
      )}
    </main>
  );
}
