import { useEffect, useMemo, useState } from "react";
import Button from "./ui/Button.jsx";
import Card from "./ui/Card.jsx";
import StatusBanner from "./ui/StatusBanner.jsx";
import { api } from "../lib/api.js";

function parseCsvLines(text) {
  const rows = [];
  let row = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      row.push(cur.trim());
      cur = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  row.push(cur.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

const INPUT = "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink";
const LABEL = "block text-xs font-bold uppercase tracking-wide text-ink-muted";
const DAYS = [
  { idx: 0, name: "Monday" },
  { idx: 1, name: "Tuesday" },
  { idx: 2, name: "Wednesday" },
  { idx: 3, name: "Thursday" },
  { idx: 4, name: "Friday" },
];

export default function AutoTimetableGeneratorCard({ onApplied }) {
  const [meta, setMeta] = useState(null);
  const [department, setDepartment] = useState("Computer Science");
  const [deptScope, setDeptScope] = useState("SINGLE"); // "SINGLE" | "MULTI" | "ALL"
  const [selectedDepts, setSelectedDepts] = useState(["Computer Science"]);
  const [numClasses, setNumClasses] = useState(1);
  const [classNames, setClassNames] = useState(["BS CS 2023 A"]);
  const [numRooms, setNumRooms] = useState(3);
  const [roomNames, setRoomNames] = useState(["Room 1", "Room 2", "Room 3"]);
  const [numLabs, setNumLabs] = useState(2);
  const [labNames, setLabNames] = useState(["Lab 1", "Lab 2"]);

  const [assignments, setAssignments] = useState([
    { faculty_id: "", subject: "Blockchain", class_name: "BS CS 2023 A", has_lab: false },
  ]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [appliedMsg, setAppliedMsg] = useState(null);

  const [periods, setPeriods] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [editMode, setEditMode] = useState(false);
  const [csvMsg, setCsvMsg] = useState(null);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);

  // View Mode & Filters for Preview
  const [viewMode, setViewMode] = useState("class_grid"); // "class_grid" | "teacher_grid" | "list"
  const [filterClass, setFilterClass] = useState("ALL");
  const [filterTeacher, setFilterTeacher] = useState("ALL");
  const [filterRoom, setFilterRoom] = useState("ALL");
  const [listSearch, setListSearch] = useState("");

  useEffect(() => {
    api("/timetable/generator-meta")
      .then((res) => {
        setMeta(res);
        setDepartment(res.user_department || "Computer Science");
        if (res.faculty?.length) {
          setAssignments((prev) =>
            prev.map((a) => (a.faculty_id ? a : { ...a, faculty_id: String(res.faculty[0].id) }))
          );
        }
      })
      .catch(() => {});
  }, []);

  function handleClassCountChange(val) {
    const n = Math.max(1, Math.min(12, Number(val) || 1));
    setNumClasses(n);
    setClassNames((prev) => Array.from({ length: n }, (_, i) => prev[i] || `Class ${i + 1}`));
  }

  function handleRoomCountChange(val) {
    const n = Math.max(0, Math.min(20, Number(val) || 0));
    setNumRooms(n);
    setRoomNames((prev) => Array.from({ length: n }, (_, i) => prev[i] || `Room ${i + 1}`));
  }

  function handleLabCountChange(val) {
    const n = Math.max(0, Math.min(20, Number(val) || 0));
    setNumLabs(n);
    setLabNames((prev) => Array.from({ length: n }, (_, i) => prev[i] || `Lab ${i + 1}`));
  }

  async function handleCsvAutoFill(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCsvMsg(null);
    try {
      const text = await file.text();
      const rows = parseCsvLines(text);
      if (rows.length < 2) {
        setError("CSV file must have a header row and at least one data row.");
        return;
      }
      const header = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, "_"));
      const idxClass = header.findIndex((h) => ["class_name", "class", "section"].includes(h));
      const idxSubj = header.findIndex((h) => ["subject", "course", "course_title"].includes(h));
      const idxTeacher = header.findIndex((h) => ["teacher", "faculty", "faculty_name", "email"].includes(h));
      const idxLab = header.findIndex((h) => ["has_lab", "lab", "includes_lab"].includes(h));

      if (idxClass === -1 || idxSubj === -1) {
        setError("CSV header must include 'class_name' and 'subject' (optional: 'teacher', 'has_lab').");
        return;
      }

      const facList = meta?.faculty || [];
      const parsedAssignments = [];
      const uniqueClasses = [];
      let anyLab = false;

      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const cls = (r[idxClass] || "").trim();
        const subj = (r[idxSubj] || "").trim();
        if (!cls || !subj) continue;
        if (!uniqueClasses.includes(cls)) uniqueClasses.push(cls);

        const rawTeacher = idxTeacher !== -1 ? (r[idxTeacher] || "").trim().toLowerCase() : "";
        let matchedFacId = "";
        if (rawTeacher && facList.length > 0) {
          const match = facList.find((f) => {
            const name = String(f.fullName || f.full_name || "").toLowerCase();
            const email = String(f.email || "").toLowerCase();
            return name === rawTeacher || email === rawTeacher || name.includes(rawTeacher) || rawTeacher.includes(name);
          });
          if (match) matchedFacId = String(match.id);
        }
        if (!matchedFacId && facList.length > 0) {
          matchedFacId = String(facList[parsedAssignments.length % facList.length].id);
        }

        const labRaw = idxLab !== -1 ? (r[idxLab] || "").trim().toLowerCase() : "";
        const hasLab = ["yes", "true", "1", "y", "lab"].includes(labRaw) || subj.toLowerCase().includes("lab");
        if (hasLab) anyLab = true;

        parsedAssignments.push({
          faculty_id: matchedFacId,
          subject: subj,
          class_name: cls,
          has_lab: hasLab,
        });
      }

      if (parsedAssignments.length === 0) {
        setError("No valid subject rows found in CSV.");
        return;
      }

      setNumClasses(uniqueClasses.length);
      setClassNames(uniqueClasses);
      if (uniqueClasses.length > numRooms) {
        handleRoomCountChange(Math.min(20, uniqueClasses.length));
      }
      if (anyLab && numLabs < 2) {
        handleLabCountChange(3);
      }
      setAssignments(parsedAssignments);
      setCsvMsg(`Auto-filled ${parsedAssignments.length} subject row(s) across ${uniqueClasses.length} class(es) from ${file.name}.`);
    } catch (err) {
      setError(`Could not read CSV: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  }

  function downloadSampleCsv() {
    const sample = [
      "class_name,subject,teacher,has_lab",
      "BS CS 2023 A,Object Oriented Programming,,yes",
      "BS CS 2023 A,Database Systems,,yes",
      "BS CS 2023 A,Software Engineering,,no",
      "BS CS 2023 B,Object Oriented Programming,,yes",
      "BS CS 2023 B,Discrete Structures,,no",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "timetable_generator_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function addAssignment() {
    const firstFac = meta?.faculty?.[0]?.id ? String(meta.faculty[0].id) : "";
    setAssignments((prev) => [
      ...prev,
      { faculty_id: firstFac, subject: "", class_name: classNames[0] || "BS CS 2023 A", has_lab: false },
    ]);
  }

  function updateAssignment(idx, key, val) {
    setAssignments((prev) => prev.map((a, i) => (i === idx ? { ...a, [key]: val } : a)));
  }

  function removeAssignment(idx) {
    setAssignments((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleGenerate(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setAppliedMsg(null);
    try {
      const res = await api("/timetable/auto-generate", {
        method: "POST",
        body: {
          department: meta?.can_choose_department
            ? (deptScope === "ALL" ? "All Departments" : deptScope === "MULTI" ? (selectedDepts.join(", ") || department) : department)
            : department,
          room_names: roomNames,
          lab_names: labNames,
          items: assignments,
          replace_existing: replaceExisting,
        },
      });
      const nextTemplates = res.templates?.length
        ? res.templates
        : res.slots?.length
          ? [{
              id: "default",
              name: "Template 1: Generated Timetable",
              description: "Generated clash-free timetable.",
              slots: res.slots,
              clashes: res.clashes || [],
            }]
          : [];
      if (nextTemplates.length === 0) {
        setError("No timetable slots could be generated. Check that rooms, labs, and teachers are selected.");
      }
      setPeriods(res.periods || []);
      setTemplates(nextTemplates);
      setActiveIdx(0);
      setEditMode(false);
      setFilterClass("ALL");
      setFilterTeacher("ALL");
      setFilterRoom("ALL");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startCustomBlank() {
    setError(null);
    setAppliedMsg(null);
    const firstFac = meta?.faculty?.[0];
    const defaultPeriod = periods[0] || { id: 1, label: "P1", time: "08:30 - 09:30" };
    setTemplates([
      {
        id: "custom",
        name: "Custom Timetable",
        description: "Build or edit every slot manually with live clash checking.",
        clashes: [],
        slots: [
          {
            day_of_week: 0,
            day: "Monday",
            period_id: defaultPeriod.id,
            period: defaultPeriod.label,
            time: defaultPeriod.time,
            class_name: classNames[0] || "BS CS 2023 A",
            subject: assignments[0]?.subject || "Subject 1",
            faculty_id: firstFac ? Number(firstFac.id) : Number(assignments[0]?.faculty_id || 0),
            teacher: firstFac ? (firstFac.fullName || firstFac.full_name) : "Select Teacher",
            room: roomNames[0] || labNames[0] || "Room 1",
            type: "LECTURE",
          },
        ],
      },
    ]);
    setActiveIdx(0);
    setEditMode(true);
    setViewMode("list");
  }

  const activeTemplate = templates[activeIdx] || null;

  function updateSlot(slotIdx, patch) {
    setTemplates((prev) =>
      prev.map((tpl, tIdx) => {
        if (tIdx !== activeIdx) return tpl;
        const nextSlots = tpl.slots.map((s, sIdx) => {
          if (sIdx !== slotIdx) return s;
          const updated = { ...s, ...patch };
          if (patch.day_of_week !== undefined) {
            const dObj = DAYS.find((d) => d.idx === Number(patch.day_of_week));
            if (dObj) updated.day = dObj.name;
          }
          if (patch.period_id !== undefined && periods.length) {
            const pObj = periods.find((p) => Number(p.id) === Number(patch.period_id));
            if (pObj) {
              updated.period = pObj.label;
              updated.time = pObj.time;
            }
          }
          if (patch.faculty_id !== undefined && meta?.faculty) {
            const fObj = meta.faculty.find((f) => Number(f.id) === Number(patch.faculty_id));
            if (fObj) updated.teacher = fObj.fullName || fObj.full_name;
          }
          return updated;
        });
        return { ...tpl, slots: nextSlots };
      })
    );
  }

  function addCustomSlot() {
    if (!activeTemplate) return;
    const firstFac = meta?.faculty?.[0];
    const defaultPeriod = periods[0] || { id: 1, label: "P1", time: "08:30 - 09:30" };
    const nextSlot = {
      day_of_week: 0,
      day: "Monday",
      period_id: defaultPeriod.id,
      period: defaultPeriod.label,
      time: defaultPeriod.time,
      class_name: classNames[0] || "BS CS 2023 A",
      subject: "",
      faculty_id: firstFac ? Number(firstFac.id) : 0,
      teacher: firstFac ? (firstFac.fullName || firstFac.full_name) : "",
      room: roomNames[0] || labNames[0] || "Room 1",
      type: "LECTURE",
    };
    setTemplates((prev) =>
      prev.map((tpl, i) => (i === activeIdx ? { ...tpl, slots: [...tpl.slots, nextSlot] } : tpl))
    );
  }

  function removeSlot(slotIdx) {
    setTemplates((prev) =>
      prev.map((tpl, i) =>
        i === activeIdx ? { ...tpl, slots: tpl.slots.filter((_, idx) => idx !== slotIdx) } : tpl
      )
    );
  }

  // Derive grid rows (periods) even if periods array wasn't returned
  const gridPeriods = useMemo(() => {
    if (periods.length > 0) return periods;
    if (!activeTemplate?.slots?.length) return [];
    const map = new Map();
    activeTemplate.slots.forEach((s) => {
      const k = s.time || s.period;
      if (k && !map.has(k)) {
        map.set(k, { id: s.period_id || k, label: s.period || "", time: s.time || "" });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.time.localeCompare(b.time));
  }, [periods, activeTemplate]);

  const templateClasses = useMemo(() => {
    if (!activeTemplate?.slots?.length) return [];
    return Array.from(new Set(activeTemplate.slots.map((s) => s.class_name))).sort();
  }, [activeTemplate]);

  const templateTeachers = useMemo(() => {
    if (!activeTemplate?.slots?.length) return [];
    return Array.from(new Set(activeTemplate.slots.map((s) => s.teacher))).sort();
  }, [activeTemplate]);

  const templateRooms = useMemo(() => {
    if (!activeTemplate?.slots?.length) return [];
    return Array.from(new Set(activeTemplate.slots.map((s) => s.room))).sort();
  }, [activeTemplate]);

  const filteredListIndices = useMemo(() => {
    if (!activeTemplate?.slots) return [];
    const q = listSearch.trim().toLowerCase();
    return activeTemplate.slots
      .map((s, idx) => ({ s, idx }))
      .filter(({ s }) => {
        if (!q) return true;
        return [s.day, s.time, s.class_name, s.subject, s.teacher, s.room, s.type].some((v) =>
          String(v || "").toLowerCase().includes(q)
        );
      });
  }, [activeTemplate, listSearch]);

  // Live clash detector with exact slot index for 1-click Auto-Solve
  const liveClashes = useMemo(() => {
    if (!activeTemplate) return [];
    const seenTeacher = new Map();
    const seenRoom = new Map();
    const seenClass = new Map();
    const issues = (activeTemplate.clashes || []).map((msg, i) => ({
      id: `gen-${i}`,
      message: msg,
      slotIdx: null,
      kind: "GEN",
    }));

    activeTemplate.slots.forEach((s, idx) => {
      const tKey = `${s.faculty_id}-${s.day_of_week}-${s.period_id}`;
      const rKey = `${String(s.room || "").toLowerCase()}-${s.day_of_week}-${s.period_id}`;
      const cKey = `${String(s.class_name || "").toLowerCase()}-${s.day_of_week}-${s.period_id}`;
      if (seenTeacher.has(tKey)) {
        issues.push({
          id: `t-${idx}`,
          message: `Teacher Clash: ${s.teacher} has 2 classes on ${s.day} (${s.time})`,
          slotIdx: idx,
          kind: "TEACHER",
        });
      } else {
        seenTeacher.set(tKey, idx);
      }
      if (seenRoom.has(rKey)) {
        issues.push({
          id: `r-${idx}`,
          message: `Room Clash: ${s.room} double-booked on ${s.day} (${s.time})`,
          slotIdx: idx,
          kind: "ROOM",
        });
      } else {
        seenRoom.set(rKey, idx);
      }
      if (seenClass.has(cKey)) {
        issues.push({
          id: `c-${idx}`,
          message: `Class Clash: ${s.class_name} has 2 subjects on ${s.day} (${s.time})`,
          slotIdx: idx,
          kind: "CLASS",
        });
      } else {
        seenClass.set(cKey, idx);
      }
    });
    return issues;
  }, [activeTemplate]);

  function autoSolveClash(targetIdx = null) {
    if (!activeTemplate) return;
    setError(null);
    const pList = gridPeriods.length > 0 ? gridPeriods : [{ id: 1, label: "P1", time: "08:30 - 09:30" }];
    const slotsCopy = activeTemplate.slots.map((s) => ({ ...s }));

    const indicesToFix = targetIdx !== null
      ? [targetIdx]
      : liveClashes.filter((c) => c.slotIdx !== null).map((c) => c.slotIdx);

    let unsolved = 0;
    for (const idx of indicesToFix) {
      const s = slotsCopy[idx];
      if (!s) continue;
      const isFree = (dayIdx, pid, rName) =>
        !slotsCopy.some((other, oIdx) => {
          if (oIdx === idx) return false;
          if (other.day_of_week !== dayIdx || Number(other.period_id) !== Number(pid)) return false;
          return (
            Number(other.faculty_id) === Number(s.faculty_id)
            || String(other.room || "").toLowerCase() === String(rName || "").toLowerCase()
            || String(other.class_name || "").toLowerCase() === String(s.class_name || "").toLowerCase()
          );
        });

      const pool = s.type === "LAB" && labNames.length > 0 ? labNames : (roomNames.length > 0 ? roomNames : allRooms);
      let solved = false;

      // First try: keep same Day & Time, just pick a free Room/Lab
      for (const rName of pool) {
        if (isFree(s.day_of_week, s.period_id, rName)) {
          s.room = rName;
          solved = true;
          break;
        }
      }

      // Second try: find nearest free (Day, Period, Room)
      if (!solved) {
        for (const d of DAYS) {
          if (solved) break;
          for (const p of pList) {
            if (solved) break;
            for (const rName of pool) {
              if (isFree(d.idx, p.id, rName)) {
                s.day_of_week = d.idx;
                s.day = d.name;
                s.period_id = p.id;
                s.period = p.label;
                s.time = p.time;
                s.room = rName;
                solved = true;
                break;
              }
            }
          }
        }
      }
      if (!solved) unsolved++;
    }

    setTemplates((prev) =>
      prev.map((tpl, i) => (i === activeIdx ? { ...tpl, slots: slotsCopy } : tpl))
    );
    if (unsolved > 0) {
      setError(`Could not auto-solve ${unsolved} clash(es) — try adding 1 more Room/Lab or changing the Teacher.`);
    }
  }

  async function handleClearLive() {
    setBusy(true);
    setError(null);
    setAppliedMsg(null);
    const targetDept = meta?.can_choose_department
      ? (deptScope === "ALL" ? "All Departments" : deptScope === "MULTI" ? (selectedDepts.join(", ") || department) : department)
      : department;
    try {
      const res = await api("/timetable/clear-live", {
        method: "POST",
        body: { department: targetDept },
      });
      setAppliedMsg(`Cleared ${res.cleared_slots ?? 0} live timetable slot(s) for ${res.department}. You can now generate a fresh timetable.`);
      setConfirmClear(false);
      if (onApplied) onApplied();
    } catch (err) {
      setError(err.message);
      setConfirmClear(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyLive() {
    if (!activeTemplate?.slots?.length) return;
    if (liveClashes.length > 0) {
      setError("Please resolve the clashes listed below before applying to the live timetable.");
      return;
    }
    setBusy(true);
    setError(null);
    setAppliedMsg(null);
    try {
      const res = await api("/timetable/auto-apply", {
        method: "POST",
        body: { department, slots: activeTemplate.slots },
      });
      setAppliedMsg(`Applied ${res.applied} slots to the live ${department} timetable!`);
      if (onApplied) onApplied();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadPdf() {
    if (!activeTemplate?.slots?.length) return;

    const buildGridHtml = (title, groupSlots, isTeacherView) => {
      const rows = gridPeriods
        .map((p) => {
          const cells = DAYS.map((d) => {
            const matches = groupSlots.filter(
              (s) => s.day_of_week === d.idx && (s.time === p.time || s.period_id === p.id)
            );
            if (matches.length === 0) return `<td style="color:#94a3b8;text-align:center;">${isTeacherView ? "Free" : "—"}</td>`;
            return `<td>${matches
              .map(
                (m) =>
                  `<div style="margin-bottom:4px;"><strong>${m.subject}</strong><br/><span style="color:#1d4ed8;font-size:11px;">${isTeacherView === "room" ? `${m.class_name} · ${m.teacher}` : isTeacherView ? m.class_name : m.teacher}</span><br/><span style="color:#475569;font-size:10px;">${m.room}</span></div>`
              )
              .join("")}</td>`;
          }).join("");
          return `<tr><td style="background:#f8fafc;font-weight:bold;white-space:nowrap;">${p.label}<br/><span style="font-weight:normal;font-size:10px;">${p.time}</span></td>${cells}</tr>`;
        })
        .join("");

      return `
        <div style="page-break-after:always;margin-bottom:28px;">
          <h2 style="text-align:center;margin:0 0 4px;font-size:18px;">GC University Hyderabad — Department of ${department}</h2>
          <h3 style="text-align:center;margin:0 0 12px;font-size:14px;color:#334155;">Time Table: ${title}</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#e2e8f0;">
                <th style="border:1px solid #94a3b8;padding:8px;width:110px;">Period / Time</th>
                ${DAYS.map((d) => `<th style="border:1px solid #94a3b8;padding:8px;">${d.name}</th>`).join("")}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    };

    let bodyHtml = "";
    if (viewMode === "teacher_grid") {
      const list = filterTeacher === "ALL" ? templateTeachers : [filterTeacher];
      bodyHtml = list
        .map((t) => buildGridHtml(`Teacher: ${t}`, activeTemplate.slots.filter((s) => s.teacher === t), true))
        .join("");
    } else if (viewMode === "room_grid") {
      const list = filterRoom === "ALL" ? templateRooms : [filterRoom];
      bodyHtml = list
        .map((r) => buildGridHtml(`Room / Lab: ${r}`, activeTemplate.slots.filter((s) => s.room === r), "room"))
        .join("");
    } else if (viewMode === "list") {
      const rowsHtml = activeTemplate.slots
        .map(
          (s) =>
            `<tr><td>${s.day}</td><td>${s.time}</td><td>${s.class_name}</td><td>${s.subject}</td><td>${s.teacher}</td><td>${s.room}</td><td>${s.type}</td></tr>`
        )
        .join("");
      bodyHtml = `<h2>${department} — ${activeTemplate.name}</h2><table><thead><tr><th>Day</th><th>Time</th><th>Class</th><th>Subject</th><th>Teacher</th><th>Room / Lab</th><th>Type</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
    } else {
      const list = filterClass === "ALL" ? templateClasses : [filterClass];
      bodyHtml = list
        .map((c) => buildGridHtml(c, activeTemplate.slots.filter((s) => s.class_name === c), false))
        .join("");
    }

    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(
      `<html><head><title>${department} Timetable</title><style>body{font-family:Arial,sans-serif;padding:20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #94a3b8;padding:6px 8px;vertical-align:top}</style></head><body>${bodyHtml}</body></html>`
    );
    win.document.close();
    win.print();
  }

  const allRooms = [...roomNames, ...labNames].filter(Boolean);

  const renderMatrixGrid = (title, groupSlots, isTeacherView) => (
    <div key={title} className="rounded-xl border border-line bg-surface p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
        <div>
          <h4 className="text-sm font-bold text-ink">{title}</h4>
          <p className="text-[11px] text-ink-muted">Department of {department} · {groupSlots.length} class(es)/week</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line bg-surface-muted text-ink-muted">
              <th className="p-2 font-bold w-28">Period</th>
              {DAYS.map((d) => (
                <th key={d.idx} className="p-2 font-bold min-w-[140px]">{d.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gridPeriods.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0 align-top">
                <td className="p-2 bg-surface-muted/50 whitespace-nowrap">
                  <div className="font-bold text-ink">{p.label}</div>
                  <div className="font-mono text-[11px] text-ink-muted">{p.time}</div>
                </td>
                {DAYS.map((d) => {
                  const matches = groupSlots.filter(
                    (s) => s.day_of_week === d.idx && (s.time === p.time || s.period_id === p.id)
                  );
                  return (
                    <td key={d.idx} className="p-1.5 border-l border-line">
                      {matches.length === 0 ? (
                        <span className="text-[11px] text-ink-muted/70">
                          {isTeacherView ? "Free" : "—"}
                        </span>
                      ) : (
                        <div className="space-y-1">
                          {matches.map((m, idx) => (
                            <div key={idx} className="rounded-md border border-line bg-surface-muted p-1.5">
                              <div className="font-bold text-ink leading-tight">{m.subject}</div>
                              <div className="text-[11px] font-semibold text-primary">
                                {isTeacherView === "room" ? `${m.class_name} · ${m.teacher}` : isTeacherView ? m.class_name : m.teacher}
                              </div>
                              <div className="text-[10px] text-ink-muted">
                                {m.room} · {m.type}
                              </div>
                            </div>
                          ))}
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
    </div>
  );

  return (
    <Card
      title="Timetable Generator"
      description="Upload a CSV or enter your classes, rooms, labs, and teachers. Preview multiple clash-free Matrix Grids (Class-wise or Teacher-wise), customize, download PDF, or publish."
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-muted p-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wide text-ink">Auto-Fill from CSV (.csv)</div>
          <p className="text-xs text-ink-muted">Upload a CSV (class_name, subject, teacher, has_lab) to fill all fields automatically.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={downloadSampleCsv}>
            Download Sample CSV
          </Button>
          <label className="cursor-pointer rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:opacity-90">
            Upload CSV to Auto-Fill
            <input type="file" accept=".csv" className="hidden" onChange={handleCsvAutoFill} />
          </label>
        </div>
      </div>
      {csvMsg ? <div className="mb-4"><StatusBanner tone="success" title="CSV Loaded">{csvMsg}</StatusBanner></div> : null}

      <form onSubmit={handleGenerate} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className={LABEL}>
              Department Scope
              {meta?.can_choose_department ? (
                <select className={INPUT} value={deptScope} onChange={(e) => setDeptScope(e.target.value)}>
                  <option value="SINGLE">Single Department</option>
                  <option value="MULTI">Multiple Departments</option>
                  <option value="ALL">Entire University (All)</option>
                </select>
              ) : (
                <input className={`${INPUT} bg-surface-muted`} value={department} readOnly />
              )}
            </label>
            {meta?.can_choose_department && deptScope === "SINGLE" ? (
              <select className={`${INPUT} mt-1.5`} value={department} onChange={(e) => setDepartment(e.target.value)}>
                {(meta.departments || ["Computer Science"]).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            ) : null}
            {meta?.can_choose_department && deptScope === "MULTI" ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-lg border border-line bg-surface p-2 text-xs">
                {(meta.departments || ["Computer Science"]).map((d) => (
                  <label key={d} className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedDepts.includes(d)}
                      onChange={() =>
                        setSelectedDepts((prev) =>
                          prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                        )
                      }
                    />
                    <span>{d}</span>
                  </label>
                ))}
              </div>
            ) : null}
          </div>
          <div>
            <label className={LABEL}>
              Number of Classes
              <input type="number" min={1} max={12} className={INPUT} value={numClasses} onChange={(e) => handleClassCountChange(e.target.value)} />
            </label>
          </div>
          <div>
            <label className={LABEL}>
              Available Rooms
              <input type="number" min={0} max={20} className={INPUT} value={numRooms} onChange={(e) => handleRoomCountChange(e.target.value)} />
            </label>
          </div>
          <div>
            <label className={LABEL}>
              Available Labs
              <input type="number" min={0} max={20} className={INPUT} value={numLabs} onChange={(e) => handleLabCountChange(e.target.value)} />
            </label>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <span className={LABEL}>Class Names</span>
            {classNames.map((cn, idx) => (
              <input
                key={idx}
                className={INPUT}
                value={cn}
                onChange={(e) => setClassNames((p) => p.map((v, i) => (i === idx ? e.target.value : v)))}
              />
            ))}
          </div>
          <div className="space-y-1.5">
            <span className={LABEL}>Room Names</span>
            {roomNames.map((rn, idx) => (
              <input
                key={idx}
                className={INPUT}
                value={rn}
                onChange={(e) => setRoomNames((p) => p.map((v, i) => (i === idx ? e.target.value : v)))}
              />
            ))}
          </div>
          <div className="space-y-1.5">
            <span className={LABEL}>Lab Names</span>
            {labNames.map((ln, idx) => (
              <input
                key={idx}
                className={INPUT}
                value={ln}
                onChange={(e) => setLabNames((p) => p.map((v, i) => (i === idx ? e.target.value : v)))}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-line pt-4">
          <div className="flex items-center justify-between">
            <span className={LABEL}>Available Teachers & Their Subjects</span>
            <Button type="button" variant="secondary" onClick={addAssignment}>+ Add Teacher & Subject</Button>
          </div>

          {!meta?.faculty?.length ? (
            <StatusBanner tone="warning" title="No registered faculty found">
              Register at least one Faculty account first so you can assign teachers here.
            </StatusBanner>
          ) : null}

          {assignments.map((row, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border border-line bg-surface-muted p-2.5 sm:grid-cols-12 sm:items-center">
              <div className="sm:col-span-3">
                <select
                  className={INPUT}
                  required
                  value={row.faculty_id}
                  onChange={(e) => updateAssignment(idx, "faculty_id", e.target.value)}
                >
                  <option value="">Select Teacher</option>
                  {(meta?.faculty || []).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fullName || f.full_name} ({f.department || "General"})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <input
                  className={INPUT}
                  required
                  placeholder="Subject name (e.g. Blockchain)"
                  value={row.subject}
                  onChange={(e) => updateAssignment(idx, "subject", e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  className={INPUT}
                  value={row.class_name}
                  onChange={(e) => updateAssignment(idx, "class_name", e.target.value)}
                >
                  {classNames.map((cn) => (
                    <option key={cn} value={cn}>{cn}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex items-center gap-1.5 px-1 pt-1 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  id={`has-lab-${idx}`}
                  checked={Boolean(row.has_lab)}
                  onChange={(e) => updateAssignment(idx, "has_lab", e.target.checked)}
                />
                <label htmlFor={`has-lab-${idx}`}>Includes Lab</label>
              </div>
              <div className="sm:col-span-1 text-right">
                <button
                  type="button"
                  onClick={() => removeAssignment(idx)}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-muted px-3 py-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
            />
            <span>Replace existing timetable for this department (avoids self-clashes when regenerating)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={busy}>Generate Timetable Templates</Button>
          <Button type="button" variant="secondary" onClick={startCustomBlank}>
            Build Custom Timetable
          </Button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmClear(true)}
            className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            Clear Live Timetable
          </button>
        </div>
      </form>

      {error ? <div className="mt-4"><StatusBanner tone="error" title="Error">{error}</StatusBanner></div> : null}
      {appliedMsg ? <div className="mt-4"><StatusBanner tone="success" title="Published">{appliedMsg}</StatusBanner></div> : null}

      {templates.length > 0 && activeTemplate ? (
        <div className="mt-5 space-y-4 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {templates.map((tpl, idx) => (
                <Button
                  key={tpl.id}
                  type="button"
                  variant={idx === activeIdx ? "primary" : "secondary"}
                  onClick={() => { setActiveIdx(idx); setEditMode(false); }}
                >
                  {tpl.name}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const next = !editMode;
                  setEditMode(next);
                  if (next) setViewMode("list");
                  else setViewMode("class_grid");
                }}
              >
                {editMode ? "Back to Matrix Grid" : "Edit / Customize"}
              </Button>
              <Button type="button" variant="secondary" onClick={handleDownloadPdf}>
                Download / Print PDF
              </Button>
              <Button type="button" loading={busy} onClick={handleApplyLive}>
                Apply to Live Timetable
              </Button>
            </div>
          </div>

          <p className="text-xs text-ink-muted">{activeTemplate.description}</p>

          {liveClashes.length > 0 ? (
            <StatusBanner tone="warning" title={`Clashes Detected (${liveClashes.length})`}>
              <div className="space-y-1.5 text-xs">
                {liveClashes.some((c) => c.slotIdx !== null) ? (
                  <div className="flex justify-end">
                    <Button type="button" onClick={() => autoSolveClash(null)}>
                      Auto-Solve All Clashes
                    </Button>
                  </div>
                ) : null}
                <ul className="space-y-1.5">
                  {liveClashes.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300/60 bg-amber-50/70 px-2.5 py-1.5">
                      <span>• {c.message}</span>
                      {c.slotIdx !== null ? (
                        <button
                          type="button"
                          onClick={() => autoSolveClash(c.slotIdx)}
                          className="rounded bg-primary px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                        >
                          Solve
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            </StatusBanner>
          ) : (
            <StatusBanner tone="success" title="Zero Clashes">
              No teacher, room, class, or cross-department clashes found in this template.
            </StatusBanner>
          )}

          {/* View Mode & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted p-2.5">
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant={viewMode === "class_grid" ? "primary" : "secondary"}
                onClick={() => { setViewMode("class_grid"); setEditMode(false); }}
              >
                Class-Wise Matrix Grid
              </Button>
              <Button
                type="button"
                variant={viewMode === "teacher_grid" ? "primary" : "secondary"}
                onClick={() => { setViewMode("teacher_grid"); setEditMode(false); }}
              >
                Teacher-Wise Matrix Grid
              </Button>
              <Button
                type="button"
                variant={viewMode === "room_grid" ? "primary" : "secondary"}
                onClick={() => { setViewMode("room_grid"); setEditMode(false); }}
              >
                Room / Lab-Wise Grid
              </Button>
              <Button
                type="button"
                variant={viewMode === "list" ? "primary" : "secondary"}
                onClick={() => setViewMode("list")}
              >
                List View
              </Button>
            </div>

            {viewMode === "class_grid" ? (
              <select
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
              >
                <option value="ALL">All Classes ({templateClasses.length})</option>
                {templateClasses.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : null}

            {viewMode === "teacher_grid" ? (
              <select
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                value={filterTeacher}
                onChange={(e) => setFilterTeacher(e.target.value)}
              >
                <option value="ALL">All Teachers ({templateTeachers.length})</option>
                {templateTeachers.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            ) : null}

            {viewMode === "room_grid" ? (
              <select
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                value={filterRoom}
                onChange={(e) => setFilterRoom(e.target.value)}
              >
                <option value="ALL">All Rooms & Labs ({templateRooms.length})</option>
                {templateRooms.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            ) : null}

            {editMode ? (
              <Button type="button" variant="secondary" onClick={addCustomSlot}>+ Add Custom Slot</Button>
            ) : null}
          </div>

          {viewMode === "class_grid" ? (
            <div className="space-y-4">
              {(filterClass === "ALL" ? templateClasses : [filterClass]).map((clsName) =>
                renderMatrixGrid(
                  clsName,
                  activeTemplate.slots.filter((s) => s.class_name === clsName),
                  false
                )
              )}
            </div>
          ) : viewMode === "teacher_grid" ? (
            <div className="space-y-4">
              {(filterTeacher === "ALL" ? templateTeachers : [filterTeacher]).map((tName) =>
                renderMatrixGrid(
                  `Teacher: ${tName}`,
                  activeTemplate.slots.filter((s) => s.teacher === tName),
                  true
                )
              )}
            </div>
          ) : viewMode === "room_grid" ? (
            <div className="space-y-4">
              {(filterRoom === "ALL" ? templateRooms : [filterRoom]).map((rName) =>
                renderMatrixGrid(
                  `Room / Lab: ${rName}`,
                  activeTemplate.slots.filter((s) => s.room === rName),
                  "room"
                )
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="search"
                  className="w-full sm:max-w-sm rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:outline-2 focus:outline-primary"
                  placeholder="Search list by subject, teacher, class, room, or day..."
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                />
                <span className="text-xs text-ink-muted">
                  Showing {filteredListIndices.length} of {activeTemplate.slots.length} slot(s)
                </span>
              </div>
              <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th className="py-2 pr-3">Day</th>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 pr-3">Subject</th>
                    <th className="py-2 pr-3">Teacher</th>
                    <th className="py-2 pr-3">Room / Lab</th>
                    <th className="py-2 pr-3">Type</th>
                    {editMode ? <th className="py-2 text-right">Action</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {filteredListIndices.map(({ s, idx: i }) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td className="py-2 pr-3">
                        {editMode ? (
                          <select className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.day_of_week} onChange={(e) => updateSlot(i, { day_of_week: Number(e.target.value) })}>
                            {DAYS.map((d) => <option key={d.idx} value={d.idx}>{d.name}</option>)}
                          </select>
                        ) : s.day}
                      </td>
                      <td className="py-2 pr-3 font-mono whitespace-nowrap">
                        {editMode && periods.length > 0 ? (
                          <select className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.period_id} onChange={(e) => updateSlot(i, { period_id: Number(e.target.value) })}>
                            {periods.map((p) => <option key={p.id} value={p.id}>{p.time}</option>)}
                          </select>
                        ) : s.time}
                      </td>
                      <td className="py-2 pr-3">
                        {editMode ? (
                          <select className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.class_name} onChange={(e) => updateSlot(i, { class_name: e.target.value })}>
                            {classNames.map((cn) => <option key={cn} value={cn}>{cn}</option>)}
                          </select>
                        ) : s.class_name}
                      </td>
                      <td className="py-2 pr-3 font-semibold">
                        {editMode ? (
                          <input className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.subject} onChange={(e) => updateSlot(i, { subject: e.target.value })} />
                        ) : s.subject}
                      </td>
                      <td className="py-2 pr-3">
                        {editMode ? (
                          <select className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.faculty_id} onChange={(e) => updateSlot(i, { faculty_id: Number(e.target.value) })}>
                            {(meta?.faculty || []).map((f) => <option key={f.id} value={f.id}>{f.fullName || f.full_name}</option>)}
                          </select>
                        ) : s.teacher}
                      </td>
                      <td className="py-2 pr-3">
                        {editMode ? (
                          <select className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.room} onChange={(e) => updateSlot(i, { room: e.target.value })}>
                            {allRooms.map((r) => <option key={r} value={r}>{r}</option>)}
                          </select>
                        ) : s.room}
                      </td>
                      <td className="py-2 pr-3">
                        {editMode ? (
                          <select className="rounded border border-line bg-surface px-1.5 py-1 text-xs" value={s.type} onChange={(e) => updateSlot(i, { type: e.target.value })}>
                            <option value="LECTURE">LECTURE</option>
                            <option value="LAB">LAB</option>
                          </select>
                        ) : s.type}
                      </td>
                      {editMode ? (
                        <td className="py-2 text-right">
                          <button type="button" onClick={() => removeSlot(i)} className="font-semibold text-red-600 hover:underline">
                            Remove
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {confirmClear ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
            <h3 className="text-base font-bold text-ink">Clear Live Timetable?</h3>
            <p className="mt-1.5 text-xs text-ink-muted">
              This will remove all live timetable slots for <span className="font-semibold text-ink">
                {meta?.can_choose_department ? (deptScope === "ALL" ? "All Departments" : deptScope === "MULTI" ? selectedDepts.join(", ") : department) : department}
              </span> so you can generate a fresh schedule. Existing completed attendance records will remain untouched.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirmClear(false)}>
                Cancel
              </Button>
              <button
                type="button"
                disabled={busy}
                onClick={handleClearLive}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? "Clearing..." : "Confirm Clear"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
