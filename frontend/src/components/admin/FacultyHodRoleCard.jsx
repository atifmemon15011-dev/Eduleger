import { useCallback, useEffect, useMemo, useState } from "react";
import Button from "../ui/Button.jsx";
import Card from "../ui/Card.jsx";
import StatusBanner from "../ui/StatusBanner.jsx";
import { api } from "../../lib/api.js";

const CONTROL_CLASS =
  "rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:outline-2 focus:outline-primary";

export default function FacultyHodRoleCard() {
  const [faculty, setFaculty] = useState([]);
  const [primaryHods, setPrimaryHods] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");

  const load = useCallback(async () => {
    try {
      const res = await api("/admin/faculty");
      setFaculty(res.faculty || []);
      setPrimaryHods(res.primary_hods || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleHod(userId) {
    setBusyId(userId);
    setError(null);
    setFeedback(null);
    try {
      const res = await api(`/admin/users/${userId}/toggle-hod`, { method: "POST" });
      await load();
      const updated = res.user;
      setFeedback(
        updated?.isHod
          ? `${updated.fullName} (${updated.department || "General"}) now has active HOD access.`
          : `Removed HOD access from ${updated?.fullName || "user"}.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  // Merge primary HODs + faculty into one unified list (deduped by id)
  const allMembers = useMemo(() => {
    const map = new Map();
    primaryHods.forEach((h) => {
      map.set(h.id, { ...h, isHod: true, hodBadge: "Primary HOD" });
    });
    faculty.forEach((f) => {
      if (!map.has(f.id)) {
        map.set(f.id, { ...f, hodBadge: f.isHod ? "Faculty + HOD" : null });
      }
    });
    return Array.from(map.values()).sort((a, b) => {
      const d = String(a.department || "").localeCompare(String(b.department || ""));
      if (d !== 0) return d;
      if (Boolean(a.isHod) !== Boolean(b.isHod)) return a.isHod ? -1 : 1;
      return String(a.fullName || "").localeCompare(String(b.fullName || ""));
    });
  }, [primaryHods, faculty]);

  const activeHods = useMemo(
    () => allMembers.filter((m) => m.isHod),
    [allMembers]
  );

  const hodByDept = useMemo(() => {
    const out = {};
    activeHods.forEach((h) => {
      const key = String(h.department || "").trim().toLowerCase();
      if (key && !out[key]) out[key] = h;
    });
    return out;
  }, [activeHods]);

  const departments = useMemo(() => {
    const set = new Set();
    allMembers.forEach((m) => {
      if (m.department) set.add(m.department);
    });
    return Array.from(set).sort();
  }, [allMembers]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allMembers.filter((m) => {
      if (deptFilter !== "ALL" && m.department !== deptFilter) return false;
      if (roleFilter === "HOD" && !m.isHod) return false;
      if (roleFilter === "FACULTY" && m.isHod) return false;
      if (q) {
        const hay = `${m.employeeId || ""} ${m.fullName || ""} ${m.email || ""} ${m.department || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allMembers, search, deptFilter, roleFilter]);

  return (
    <Card
      title="Faculty HOD assignment (Dual Role)"
      description="Only one active HOD is allowed per department. Search or filter below to view active HODs, remove HOD access, or assign a new HOD."
    >
      {error ? (
        <div className="mb-3">
          <StatusBanner tone="error" title="Cannot update HOD">{error}</StatusBanner>
        </div>
      ) : null}
      {feedback ? (
        <div className="mb-3">
          <StatusBanner tone="success" title="HOD Role Updated">{feedback}</StatusBanner>
        </div>
      ) : null}

      <div className="mb-4 rounded-lg border border-line bg-surface-muted p-3">
        <div className="text-xs font-bold uppercase tracking-wide text-ink-muted">
          Current Active HODs ({activeHods.length})
        </div>
        {activeHods.length === 0 ? (
          <p className="mt-1 text-xs text-ink-muted">No active HOD assigned yet.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            {activeHods.map((h) => (
              <span
                key={`hod-${h.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-900"
              >
                <span>{h.fullName}</span>
                <span className="text-indigo-600">· {h.department || "—"}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Search & Filter Bar */}
      <div className="mb-3 grid gap-2 sm:grid-cols-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search employee ID, name, email, or department..."
          className={`${CONTROL_CLASS} sm:col-span-2`}
        />
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className={CONTROL_CLASS}
        >
          <option value="ALL">All Departments ({departments.length})</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className={CONTROL_CLASS}
        >
          <option value="ALL">All Faculty & HODs ({allMembers.length})</option>
          <option value="HOD">Active HODs Only ({activeHods.length})</option>
          <option value="FACULTY">Faculty Only ({allMembers.length - activeHods.length})</option>
        </select>
      </div>

      {filteredMembers.length === 0 ? (
        <p className="text-sm text-ink-muted">No matching faculty or HOD accounts found.</p>
      ) : (
        <div className="max-h-[420px] overflow-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-surface-muted">
              <tr className="border-b border-line text-ink-muted">
                <th className="px-3 py-2.5">Employee ID</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Department</th>
                <th className="px-3 py-2.5">HOD Access</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredMembers.map((f) => {
                const deptKey = String(f.department || "").trim().toLowerCase();
                const deptHod = deptKey ? hodByDept[deptKey] : null;
                const anotherHodExists = !f.isHod && deptHod && deptHod.id !== f.id;
                return (
                  <tr key={f.id} className="border-b border-line last:border-0 hover:bg-surface-muted/40">
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{f.employeeId || "—"}</td>
                    <td className="px-3 py-2 font-semibold text-ink">{f.fullName}</td>
                    <td className="px-3 py-2">{f.email}</td>
                    <td className="px-3 py-2">{f.department || "—"}</td>
                    <td className="px-3 py-2 font-bold">
                      {f.isHod ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800">
                          Active HOD
                        </span>
                      ) : anotherHodExists ? (
                        <span className="text-ink-muted">Dept HOD: {deptHod.fullName}</span>
                      ) : (
                        <span className="text-ink-muted">Faculty only</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Button
                        variant={f.isHod ? "danger" : "secondary"}
                        loading={busyId === f.id}
                        disabled={anotherHodExists}
                        onClick={() => toggleHod(f.id)}
                      >
                        {f.isHod ? "Remove HOD" : "Make HOD"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
