import { useCallback, useEffect, useMemo, useState } from "react";
import Button from "../ui/Button.jsx";
import Card from "../ui/Card.jsx";
import StatusBanner from "../ui/StatusBanner.jsx";
import { api } from "../../lib/api.js";

const INPUT = "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-2 focus:outline-primary";
const READONLY_INPUT = "mt-1 w-full rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm font-semibold text-ink-muted cursor-not-allowed";
const LABEL = "block text-xs font-bold uppercase tracking-wide text-ink-muted";
const EMAIL_DOMAIN = "@gcu.edu.pk";

function splitPrefixAndNum(fullId, fallbackPrefix) {
  const str = String(fullId || "").trim();
  const idx = str.lastIndexOf("-");
  if (idx !== -1) {
    return {
      prefix: str.slice(0, idx + 1),
      num: str.slice(idx + 1),
    };
  }
  return { prefix: fallbackPrefix, num: "001" };
}

function stripDomain(email) {
  const s = String(email || "").trim();
  const at = s.indexOf("@");
  return at !== -1 ? s.slice(0, at) : s;
}

export default function DirectoryManagementCard() {
  const [tab, setTab] = useState("hod"); // "hod" | "student"
  const [whitelist, setWhitelist] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [pendingOtps, setPendingOtps] = useState({});
  const [departments, setDepartments] = useState([
    { name: "Computer Science", code: "CS" },
    { name: "Artificial Intelligence", code: "AI" },
    { name: "Software Engineering", code: "SE" },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Add new department inline form
  const [showAddDept, setShowAddDept] = useState(false);
  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptCode, setNewDeptCode] = useState("");

  // Faculty Whitelist form (locked prefix + editable number, auto @gcu.edu.pk)
  const [empPrefix, setEmpPrefix] = useState("FAC-CS-");
  const [empNum, setEmpNum] = useState("001");
  const [hodName, setHodName] = useState("");
  const [hodDept, setHodDept] = useState("Computer Science");
  const [hodEmailUser, setHodEmailUser] = useState("");

  // Student Directory form (locked prefix + editable number, auto programme, auto @gcu.edu.pk)
  const [rollPrefix, setRollPrefix] = useState("BSCS-2023-");
  const [rollNum, setRollNum] = useState("001");
  const [stuName, setStuName] = useState("");
  const [stuEmailUser, setStuEmailUser] = useState("");
  const [programme, setProgramme] = useState("BS CS");
  const [batchYear, setBatchYear] = useState("2023");
  const [sectionLetter, setSectionLetter] = useState("A");
  const [stuDept, setStuDept] = useState("Computer Science");
  const [csvFile, setCsvFile] = useState(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [rejectionModal, setRejectionModal] = useState(null);

  // Edit modal
  const [editTarget, setEditTarget] = useState(null); // { type: "faculty" | "student", id, ... }

  // Faculty table search, filter & sort
  const [facSearch, setFacSearch] = useState("");
  const [facDeptFilter, setFacDeptFilter] = useState("ALL");
  const [facStatusFilter, setFacStatusFilter] = useState("ALL");
  const [facRoleFilter, setFacRoleFilter] = useState("ALL");
  const [facSortKey, setFacSortKey] = useState("employee_id");
  const [facSortDir, setFacSortDir] = useState("asc");

  // Student table search, filter & sort
  const [stuSearch, setStuSearch] = useState("");
  const [stuDeptFilter, setStuDeptFilter] = useState("ALL");
  const [stuYearFilter, setStuYearFilter] = useState("ALL");
  const [stuSecFilter, setStuSecFilter] = useState("ALL");
  const [stuStatusFilter, setStuStatusFilter] = useState("ALL");
  const [stuSortKey, setStuSortKey] = useState("roll_number");
  const [stuSortDir, setStuSortDir] = useState("asc");

  // Bulk activate selection + custom password
  const [selectedFacIds, setSelectedFacIds] = useState([]);
  const [facBulkPass, setFacBulkPass] = useState("");
  const [selectedStuIds, setSelectedStuIds] = useState([]);
  const [stuBulkPass, setStuBulkPass] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [wRes, dRes, deptRes, otpRes] = await Promise.all([
        api("/admin/whitelist"),
        api("/admin/directory?per_page=1000"),
        api("/admin/departments"),
        api("/admin/pending-otps").catch(() => ({ otps: {} })),
      ]);
      setPendingOtps(otpRes?.otps || {});
      setWhitelist(wRes.entries || []);
      setDirectory(dRes.entries || []);
      if (deptRes?.departments?.length) {
        setDepartments(deptRes.departments);
      }
    } catch {
      /* ignore initial background read error */
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const refreshNextFacultyId = useCallback(async (dept) => {
    if (!dept) return;
    try {
      const res = await api(`/admin/next-id?type=faculty&department=${encodeURIComponent(dept)}`);
      if (res?.next_id) {
        const { prefix, num } = splitPrefixAndNum(res.next_id, `FAC-${res.code || "CS"}-`);
        setEmpPrefix(prefix);
        setEmpNum(num);
      }
    } catch {
      /* keep current */
    }
  }, []);

  const refreshNextStudentRoll = useCallback(async (dept, year, prog) => {
    if (!dept) return;
    try {
      const res = await api(
        `/admin/next-id?type=student&department=${encodeURIComponent(dept)}&batch_year=${encodeURIComponent(year || "2023")}&programme=${encodeURIComponent(prog || "")}`
      );
      if (res?.next_id) {
        const { prefix, num } = splitPrefixAndNum(res.next_id, `BS${res.code || "CS"}-${year || "2023"}-`);
        setRollPrefix(prefix);
        setRollNum(num);
      }
    } catch {
      /* keep current */
    }
  }, []);

  useEffect(() => {
    refreshNextFacultyId(hodDept);
  }, [hodDept, whitelist.length, refreshNextFacultyId]);

  useEffect(() => {
    refreshNextStudentRoll(stuDept, batchYear, programme);
  }, [stuDept, batchYear, programme, directory.length, refreshNextStudentRoll]);

  function programmeForDept(deptName) {
    const matched = departments.find((d) => d.name === deptName);
    return matched?.code ? `BS ${matched.code}` : "BS CS";
  }

  function handleStudentDeptChange(nextDept) {
    setStuDept(nextDept);
    setProgramme(programmeForDept(nextDept));
  }

  async function handleAddDepartment(e) {
    e.preventDefault();
    if (!newDeptName.trim()) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api("/admin/departments", {
        method: "POST",
        body: { name: newDeptName.trim(), code: newDeptCode.trim() },
      });
      if (res?.departments) setDepartments(res.departments);
      const createdName = res?.department?.name || newDeptName.trim();
      const createdCode = res?.department?.code || "";
      if (tab === "hod") {
        setHodDept(createdName);
      } else {
        setStuDept(createdName);
        if (createdCode) setProgramme(`BS ${createdCode}`);
      }
      setSuccess(`Department "${createdName}" (${createdCode}) added to dropdown.`);
      setNewDeptName("");
      setNewDeptCode("");
      setShowAddDept(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDepartment(deptName) {
    if (!deptName) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api("/admin/departments/delete", {
        method: "POST",
        body: { name: deptName },
      });
      const updated = res?.departments || [];
      setDepartments(updated);
      const fallback = updated[0]?.name || "";
      const fallbackCode = updated[0]?.code || "";
      if (hodDept === deptName) setHodDept(fallback);
      if (stuDept === deptName) {
        setStuDept(fallback);
        if (fallbackCode) setProgramme(`BS ${fallbackCode}`);
      }
      setSuccess(`Deleted unused department "${deptName}".`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function addHod(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    const fullEmpId = `${empPrefix}${empNum.trim()}`;
    const fullEmail = `${stripDomain(hodEmailUser).toLowerCase()}${EMAIL_DOMAIN}`;
    try {
      const res = await api("/admin/whitelist", {
        method: "POST",
        body: {
          employee_id: fullEmpId,
          name: hodName.trim(),
          department: hodDept.trim(),
          email: fullEmail,
        },
      });
      const assignedId = res?.entry?.employee_id || fullEmpId;
      setSuccess(`Added ${hodName.trim()} (${assignedId} · ${fullEmail}) to Faculty whitelist.`);
      setHodName("");
      setHodEmailUser("");
      await loadAll();
      await refreshNextFacultyId(hodDept);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function addStudent(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    const fullRoll = `${rollPrefix}${rollNum.trim()}`;
    const fullEmail = `${stripDomain(stuEmailUser).toLowerCase()}${EMAIL_DOMAIN}`;
    try {
      const res = await api("/admin/directory/add", {
        method: "POST",
        body: {
          roll_number: fullRoll,
          full_name: stuName.trim(),
          university_email: fullEmail,
          programme: programme.trim(),
          batch_year: Number(batchYear),
          section_letter: sectionLetter.trim(),
          department: stuDept.trim(),
        },
      });
      const assignedRoll = res?.entry?.rollNumber || res?.entry?.roll_number || fullRoll;
      setSuccess(`Added ${stuName.trim()} (${assignedRoll} · ${fullEmail}) to Student Directory.`);
      setStuName("");
      setStuEmailUser("");
      await loadAll();
      await refreshNextStudentRoll(stuDept, batchYear, programme);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openDeleteWhitelist(entry) {
    setDeleteReason("");
    setDeleteTarget({
      type: "faculty",
      entry,
      label: `${entry.name} (${entry.employee_id})`,
      sublabel: `${entry.department} · ${entry.email}`,
    });
  }

  function openBulkDeleteFaculty() {
    setDeleteReason("");
    setDeleteTarget({
      type: "bulk-faculty",
      ids: [...selectedFacIds],
      label: `${selectedFacIds.length} selected faculty account(s)`,
      sublabel: "Selected entries from Faculty Whitelist",
    });
  }

  function openBulkDeleteStudents() {
    setDeleteReason("");
    setDeleteTarget({
      type: "bulk-student",
      ids: [...selectedStuIds],
      label: `${selectedStuIds.length} selected student account(s)`,
      sublabel: "Selected entries from Student Directory",
    });
  }

  function openDeleteStudent(entry) {
    const roll = entry.rollNumber || entry.roll_number;
    const name = entry.fullName || entry.full_name;
    const email = entry.universityEmail || entry.university_email;
    setDeleteReason("");
    setDeleteTarget({
      type: "student",
      entry,
      label: `${name} (${roll})`,
      sublabel: `${entry.department || ""} · ${email}`,
    });
  }

  async function confirmDeleteAccount(e) {
    e.preventDefault();
    if (!deleteTarget || deleteReason.trim().length < 3) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    const reason = deleteReason.trim();
    try {
      if ((deleteTarget.type === "faculty" || deleteTarget.type === "bulk-faculty")) {
        await api("/admin/whitelist/delete", {
          method: "POST",
          body: { id: deleteTarget.entry.id, reason },
        });
        setSuccess(`Removed ${deleteTarget.label} from Faculty Whitelist. Reason: "${reason}"`);
        await loadAll();
        await refreshNextFacultyId(hodDept);
      } else if (deleteTarget.type === "bulk-faculty") {
        const res = await api("/admin/whitelist/bulk-delete", {
          method: "POST",
          body: { ids: deleteTarget.ids, reason },
        });
        setSuccess(`Deleted ${res.deleted ?? 0} faculty account(s). Reason: "${reason}"`);
        setSelectedFacIds([]);
        await loadAll();
        await refreshNextFacultyId(hodDept);
      } else if (deleteTarget.type === "bulk-student") {
        const res = await api("/admin/directory/bulk-delete", {
          method: "POST",
          body: { ids: deleteTarget.ids, reason },
        });
        setSuccess(`Deleted ${res.deleted ?? 0} student account(s). Reason: "${reason}"`);
        setSelectedStuIds([]);
        await loadAll();
        await refreshNextStudentRoll(stuDept, batchYear, programme);
      } else {
        await api("/admin/directory/delete", {
          method: "POST",
          body: { id: deleteTarget.entry.id, reason },
        });
        setSuccess(`Removed ${deleteTarget.label} from Student Directory. Reason: "${reason}"`);
        await loadAll();
        await refreshNextStudentRoll(stuDept, batchYear, programme);
      }
      setDeleteTarget(null);
      setDeleteReason("");
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  }

  function openEditWhitelist(entry) {
    setEditTarget({
      type: "faculty",
      id: entry.id,
      employee_id: entry.employee_id,
      name: entry.name,
      department: entry.department,
      emailUser: stripDomain(entry.email),
    });
  }

  function openEditStudent(entry) {
    const roll = entry.rollNumber || entry.roll_number;
    const name = entry.fullName || entry.full_name;
    const email = entry.universityEmail || entry.university_email;
    const dept = entry.department || "Computer Science";
    setEditTarget({
      type: "student",
      id: entry.id,
      roll_number: roll,
      full_name: name,
      department: dept,
      programme: entry.programme || programmeForDept(dept),
      batch_year: String(entry.batchYear || entry.batch_year || "2023"),
      section_letter: entry.sectionLetter || entry.section_letter || "A",
      emailUser: stripDomain(email),
    });
  }

  async function saveEditEntry(e) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (editTarget.type === "faculty") {
        const email = `${stripDomain(editTarget.emailUser).toLowerCase()}${EMAIL_DOMAIN}`;
        await api("/admin/whitelist/update", {
          method: "POST",
          body: {
            id: editTarget.id,
            employee_id: editTarget.employee_id.trim(),
            name: editTarget.name.trim(),
            department: editTarget.department,
            email,
          },
        });
        setSuccess(`Updated faculty entry ${editTarget.name.trim()} (${editTarget.employee_id.trim()}).`);
      } else {
        const university_email = `${stripDomain(editTarget.emailUser).toLowerCase()}${EMAIL_DOMAIN}`;
        await api("/admin/directory/update", {
          method: "POST",
          body: {
            id: editTarget.id,
            roll_number: editTarget.roll_number.trim(),
            full_name: editTarget.full_name.trim(),
            department: editTarget.department,
            programme: editTarget.programme,
            batch_year: Number(editTarget.batch_year),
            section_letter: editTarget.section_letter.trim(),
            university_email,
          },
        });
        setSuccess(`Updated student entry ${editTarget.full_name.trim()} (${editTarget.roll_number.trim()}).`);
      }
      setEditTarget(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleFacSort(key) {
    if (facSortKey === key) {
      setFacSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setFacSortKey(key);
      setFacSortDir("asc");
    }
  }

  function toggleStuSort(key) {
    if (stuSortKey === key) {
      setStuSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setStuSortKey(key);
      setStuSortDir("asc");
    }
  }

  const filteredWhitelist = useMemo(() => {
    const q = facSearch.trim().toLowerCase();
    const list = whitelist.filter((w) => {
      const status = w.is_registered ? "Activated" : "Pending OTP";
      if (facDeptFilter !== "ALL" && String(w.department || "").toLowerCase() !== facDeptFilter.toLowerCase()) {
        return false;
      }
      if (facStatusFilter !== "ALL" && status !== facStatusFilter) {
        return false;
      }
      if (facRoleFilter === "HOD" && !w.is_hod) return false;
      if (facRoleFilter === "FACULTY" && (!w.is_registered || w.is_hod)) return false;
      if (!q) return true;
      return [w.employee_id, w.name, w.department, w.email, status, w.role_label].some((v) =>
        String(v || "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const getVal = (row) => {
        if (facSortKey === "status") return row.is_registered ? "Activated" : "Pending OTP";
        if (facSortKey === "role_label") return String(row.role_label || "Pending");
        return String(row[facSortKey] || "");
      };
      const av = getVal(a).toLowerCase();
      const bv = getVal(b).toLowerCase();
      const cmp = av.localeCompare(bv, undefined, { numeric: true });
      return facSortDir === "asc" ? cmp : -cmp;
    });
  }, [whitelist, facSearch, facDeptFilter, facStatusFilter, facRoleFilter, facSortKey, facSortDir]);

  const studentYears = useMemo(() => {
    const set = new Set();
    directory.forEach((d) => {
      const y = d.batchYear || d.batch_year;
      if (y) set.add(String(y));
    });
    return Array.from(set).sort();
  }, [directory]);

  const studentSections = useMemo(() => {
    const set = new Set();
    directory.forEach((d) => {
      const s = d.sectionLetter || d.section_letter;
      if (s) set.add(String(s).toUpperCase());
    });
    return Array.from(set).sort();
  }, [directory]);

  const filteredDirectory = useMemo(() => {
    const q = stuSearch.trim().toLowerCase();
    const list = directory.filter((d) => {
      const dept = String(d.department || "");
      const yr = String(d.batchYear || d.batch_year || "");
      const sec = String(d.sectionLetter || d.section_letter || "").toUpperCase();
      const uid = d.claimedBy ?? d.claimed_by;
      const status = uid ? "Activated" : "Pending OTP";
      if (stuDeptFilter !== "ALL" && dept.toLowerCase() !== stuDeptFilter.toLowerCase()) return false;
      if (stuYearFilter !== "ALL" && yr !== stuYearFilter) return false;
      if (stuSecFilter !== "ALL" && sec !== stuSecFilter) return false;
      if (stuStatusFilter !== "ALL" && status !== stuStatusFilter) return false;
      if (!q) return true;
      const roll = d.rollNumber || d.roll_number || "";
      const name = d.fullName || d.full_name || "";
      const email = d.universityEmail || d.university_email || "";
      const idStr = uid ? `#${uid}` : "";
      return [idStr, roll, name, dept, d.programme, yr, sec, email].some((v) =>
        String(v || "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const getVal = (row) => {
        const uid = row.claimedBy ?? row.claimed_by;
        if (stuSortKey === "student_id") return uid ? String(uid) : "";
        if (stuSortKey === "roll_number") return String(row.rollNumber || row.roll_number || "");
        if (stuSortKey === "full_name") return String(row.fullName || row.full_name || "");
        if (stuSortKey === "department") return String(row.department || "");
        if (stuSortKey === "section") return `${row.programme || ""} ${row.batchYear || row.batch_year || ""} ${row.sectionLetter || row.section_letter || ""}`;
        if (stuSortKey === "email") return String(row.universityEmail || row.university_email || "");
        if (stuSortKey === "status") return uid ? "Activated" : "Pending OTP";
        return "";
      };
      const av = getVal(a).toLowerCase();
      const bv = getVal(b).toLowerCase();
      const cmp = av.localeCompare(bv, undefined, { numeric: true });
      return stuSortDir === "asc" ? cmp : -cmp;
    });
  }, [directory, stuSearch, stuDeptFilter, stuYearFilter, stuSecFilter, stuStatusFilter, stuSortKey, stuSortDir]);

  const sortArrow = (activeKey, key, dir) =>
    activeKey === key ? (dir === "asc" ? " ▲" : " ▼") : " ↕";

  function toggleSelectFac(id) {
    setSelectedFacIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAllFac() {
    const visibleIds = filteredWhitelist.map((w) => w.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedFacIds.includes(id));
    if (allSelected) {
      setSelectedFacIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedFacIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function toggleSelectStu(id) {
    setSelectedStuIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAllStu() {
    const visibleIds = filteredDirectory.map((d) => d.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedStuIds.includes(id));
    if (allSelected) {
      setSelectedStuIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedStuIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  async function handleBulkActivateFaculty(e) {
    e.preventDefault();
    const alreadyActive = selectedFacIds
      .map((id) => whitelist.find((w) => w.id === id))
      .filter((w) => w && w.is_registered);
    if (alreadyActive.length > 0) {
      setRejectionModal({
        title: "Activation Rejected — Already Verified",
        message: "The following faculty account(s) are already verified via OTP or Admin and cannot be activated again:",
        items: alreadyActive.map((w) => `${w.name} (${w.employee_id}) — ${w.email}`),
      });
      return;
    }
    if (facBulkPass.length < 8) {
      setError("Bulk password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api("/admin/whitelist/bulk-activate", {
        method: "POST",
        body: { ids: selectedFacIds, password: facBulkPass },
      });
      setSuccess(`Activated ${res.activated ?? 0} faculty account(s)${res.skipped ? ` (${res.skipped} skipped)` : ""}.`);
      setSelectedFacIds([]);
      setFacBulkPass("");
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkActivateStudents(e) {
    e.preventDefault();
    const alreadyActive = selectedStuIds
      .map((id) => directory.find((d) => d.id === id))
      .filter((d) => d && (d.claimedBy ?? d.claimed_by));
    if (alreadyActive.length > 0) {
      setRejectionModal({
        title: "Activation Rejected — Already Verified",
        message: "The following student account(s) are already verified via OTP or Admin and cannot be activated again:",
        items: alreadyActive.map((d) => `${d.fullName || d.full_name} (${d.rollNumber || d.roll_number})`),
      });
      return;
    }
    if (stuBulkPass.length < 8) {
      setError("Bulk password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api("/admin/directory/bulk-activate", {
        method: "POST",
        body: { ids: selectedStuIds, password: stuBulkPass },
      });
      setSuccess(`Activated ${res.activated ?? 0} student account(s)${res.skipped ? ` (${res.skipped} skipped)` : ""}.`);
      setSelectedStuIds([]);
      setStuBulkPass("");
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadCsv(e) {
    e.preventDefault();
    if (!csvFile) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const body = new FormData();
      body.append("file", csvFile);
      const res = await api("/admin/directory/import", { method: "POST", body });
      setSuccess(`Directory CSV imported: ${res.rows_created ?? res.created ?? 0} created, ${res.rows_updated ?? res.updated ?? 0} updated${res.rows_unchanged ? `, ${res.rows_unchanged} unchanged` : ""}.`);
      setCsvFile(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const departmentControls = (currentDept, onChangeDept) => (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className={LABEL}>Department</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAddDept((v) => !v)}
            className="text-xs font-semibold text-primary hover:underline"
          >
            {showAddDept ? "Cancel" : "+ Add Department"}
          </button>
          {departments.length > 1 && currentDept ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDeleteDepartment(currentDept)}
              className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50"
            >
              Delete
            </button>
          ) : null}
        </div>
      </div>
      <select
        className={INPUT}
        value={currentDept}
        onChange={(e) => onChangeDept(e.target.value)}
      >
        {departments.map((d) => (
          <option key={d.name} value={d.name}>
            {d.name} ({d.code})
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <Card
      title="University directory & whitelist"
      description="Department prefixes, programmes, and @gcu.edu.pk emails are locked automatically. You can edit or safely delete any entry below."
    >
      <div className="flex flex-wrap gap-2">
        <Button variant={tab === "hod" ? "primary" : "secondary"} onClick={() => { setTab("hod"); setError(null); setSuccess(null); }}>
          Faculty Whitelist ({whitelist.length})
        </Button>
        <Button variant={tab === "student" ? "primary" : "secondary"} onClick={() => { setTab("student"); setError(null); setSuccess(null); }}>
          Student Directory ({directory.length})
        </Button>
      </div>

      {showAddDept ? (
        <form onSubmit={handleAddDepartment} className="mt-3 grid gap-2 rounded-lg border border-line bg-surface-muted p-3 sm:grid-cols-3 sm:items-end">
          <div>
            <label className={LABEL}>
              New Department Name
              <input className={INPUT} required value={newDeptName} onChange={(e) => setNewDeptName(e.target.value)} placeholder="e.g. Robotics" />
            </label>
          </div>
          <div>
            <label className={LABEL}>
              Short Code (for IDs)
              <input className={INPUT} maxLength={6} value={newDeptCode} onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())} placeholder="e.g. RB" />
            </label>
          </div>
          <div>
            <Button type="submit" loading={busy}>Save Department</Button>
          </div>
        </form>
      ) : null}

      {error ? <div className="mt-3"><StatusBanner tone="error" title="Couldn't update record">{error}</StatusBanner></div> : null}
      {success ? <div className="mt-3"><StatusBanner tone="success" title="Done">{success}</StatusBanner></div> : null}

      {tab === "hod" ? (
        <div className="mt-4 space-y-4">
          <form onSubmit={addHod} className="grid gap-3 sm:grid-cols-2">
            {departmentControls(hodDept, setHodDept)}
            <div>
              <span className={LABEL}>Employee ID (Prefix Locked)</span>
              <div className="mt-1 flex overflow-hidden rounded-lg border border-line bg-surface">
                <span className="flex shrink-0 items-center whitespace-nowrap bg-surface-muted px-3 py-2 font-mono text-sm font-semibold text-ink-muted select-none">
                  {empPrefix}
                </span>
                <input
                  className="w-full min-w-0 bg-surface px-3 py-2 font-mono text-sm text-ink focus:outline-none"
                  required
                  value={empNum}
                  onChange={(e) => setEmpNum(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="001"
                />
              </div>
            </div>
            <div><label className={LABEL}>Full Name<input className={INPUT} required value={hodName} onChange={(e) => setHodName(e.target.value)} placeholder="Dr. Sara Ahmed" /></label></div>
            <div>
              <span className={LABEL}>Official Email</span>
              <div className="mt-1 flex overflow-hidden rounded-lg border border-line bg-surface">
                <input
                  className="w-full min-w-0 bg-surface px-3 py-2 text-sm text-ink focus:outline-none"
                  required
                  value={hodEmailUser}
                  onChange={(e) => setHodEmailUser(stripDomain(e.target.value))}
                  placeholder="sara.cs"
                />
                <span className="flex shrink-0 items-center whitespace-nowrap bg-surface-muted px-3 py-2 text-sm font-semibold text-ink-muted select-none">
                  {EMAIL_DOMAIN}
                </span>
              </div>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" loading={busy}>Add Faculty to Whitelist</Button>
            </div>
          </form>

          {whitelist.length > 0 ? (
            <div className="space-y-2 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  className="flex-1 min-w-[180px] rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:outline-2 focus:outline-primary"
                  placeholder="Search faculty by ID, name, department, or email..."
                  value={facSearch}
                  onChange={(e) => setFacSearch(e.target.value)}
                />
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={facDeptFilter}
                  onChange={(e) => setFacDeptFilter(e.target.value)}
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.name} value={d.name}>{d.name}</option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={facStatusFilter}
                  onChange={(e) => setFacStatusFilter(e.target.value)}
                >
                  <option value="ALL">All Status</option>
                  <option value="Activated">Activated (Verified)</option>
                  <option value="Pending OTP">Pending OTP (Unverified)</option>
                </select>
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={facRoleFilter}
                  onChange={(e) => setFacRoleFilter(e.target.value)}
                >
                  <option value="ALL">All Roles</option>
                  <option value="HOD">HOD Only</option>
                  <option value="FACULTY">Faculty (Non-HOD)</option>
                </select>
                <span className="text-xs text-ink-muted">
                  Showing {filteredWhitelist.length} of {whitelist.length}
                </span>
              </div>

              {selectedFacIds.length > 0 ? (
                <form onSubmit={handleBulkActivateFaculty} className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
                  <span className="text-xs font-bold text-primary">{selectedFacIds.length} selected</span>
                  <input
                    type="text"
                    minLength={8}
                    className="min-w-[200px] flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
                    placeholder="Set password for selected (min 8 chars)"
                    value={facBulkPass}
                    onChange={(e) => setFacBulkPass(e.target.value)}
                  />
                  <Button type="submit" loading={busy}>Activate Selected</Button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={openBulkDeleteFaculty}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    Delete Selected
                  </button>
                  <button type="button" onClick={() => setSelectedFacIds([])} className="text-xs text-ink-muted hover:underline">Clear</button>
                </form>
              ) : null}

              <div className="max-h-96 overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-ink-muted">
                      <th className="py-2 pr-2">
                        <input
                          type="checkbox"
                          title="Select all pending faculty"
                          checked={
                            filteredWhitelist.length > 0
                            && filteredWhitelist.every((w) => selectedFacIds.includes(w.id))
                          }
                          onChange={toggleSelectAllFac}
                        />
                      </th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleFacSort("employee_id")} className="font-bold hover:text-ink">Employee ID{sortArrow(facSortKey, "employee_id", facSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleFacSort("name")} className="font-bold hover:text-ink">Name{sortArrow(facSortKey, "name", facSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleFacSort("department")} className="font-bold hover:text-ink">Department{sortArrow(facSortKey, "department", facSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleFacSort("email")} className="font-bold hover:text-ink">Email{sortArrow(facSortKey, "email", facSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleFacSort("role_label")} className="font-bold hover:text-ink">Role{sortArrow(facSortKey, "role_label", facSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleFacSort("status")} className="font-bold hover:text-ink">Status{sortArrow(facSortKey, "status", facSortDir)}</button></th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWhitelist.length === 0 ? (
                      <tr><td colSpan={8} className="py-4 text-center text-ink-muted">No matching faculty entries.</td></tr>
                    ) : filteredWhitelist.map((w) => (
                      <tr key={w.id} className="border-b border-line last:border-0">
                        <td className="py-2 pr-2">
                          <input
                            type="checkbox"
                            checked={selectedFacIds.includes(w.id)}
                            onChange={() => toggleSelectFac(w.id)}
                          />
                        </td>
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">{w.employee_id}</td>
                        <td className="py-2 pr-3 font-semibold">{w.name}</td>
                        <td className="py-2 pr-3">{w.department}</td>
                        <td className="py-2 pr-3">{w.email}{w.pending_otp ? <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-800">OTP: {w.pending_otp}</span> : null}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{w.is_hod ? <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">{w.role_label}</span> : <span className="text-ink-muted">{w.role_label || "Pending"}</span>}</td>
                        <td className="py-2 pr-3 font-semibold whitespace-nowrap">{w.is_registered ? <span className="text-emerald-700">Activated</span> : <span className="text-amber-700">Pending OTP</span>}</td>
                        <td className="py-2 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditWhitelist(w)}
                            className="font-semibold text-primary hover:underline disabled:opacity-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openDeleteWhitelist(w)}
                            className="font-semibold text-red-600 hover:underline disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <form onSubmit={addStudent} className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              {departmentControls(stuDept, handleStudentDeptChange)}
            </div>
            <div>
              <span className={LABEL}>Roll Number (Prefix Locked)</span>
              <div className="mt-1 flex overflow-hidden rounded-lg border border-line bg-surface">
                <span className="flex shrink-0 items-center whitespace-nowrap bg-surface-muted px-2.5 py-2 font-mono text-sm font-semibold text-ink-muted select-none">
                  {rollPrefix}
                </span>
                <input
                  className="w-full min-w-0 bg-surface px-2.5 py-2 font-mono text-sm text-ink focus:outline-none"
                  required
                  value={rollNum}
                  onChange={(e) => setRollNum(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="001"
                />
              </div>
            </div>
            <div><label className={LABEL}>Full Name<input className={INPUT} required value={stuName} onChange={(e) => setStuName(e.target.value)} placeholder="Zain Ali" /></label></div>
            <div>
              <span className={LABEL}>University Email</span>
              <div className="mt-1 flex overflow-hidden rounded-lg border border-line bg-surface">
                <input
                  className="w-full min-w-0 bg-surface px-2.5 py-2 text-sm text-ink focus:outline-none"
                  required
                  value={stuEmailUser}
                  onChange={(e) => setStuEmailUser(stripDomain(e.target.value))}
                  placeholder="zain.cs"
                />
                <span className="flex shrink-0 items-center whitespace-nowrap bg-surface-muted px-2.5 py-2 text-xs font-semibold text-ink-muted select-none">
                  {EMAIL_DOMAIN}
                </span>
              </div>
            </div>
            <div>
              <label className={LABEL}>
                Programme (Auto)
                <input className={READONLY_INPUT} readOnly value={programme} />
              </label>
            </div>
            <div><label className={LABEL}>Batch Year<input type="number" className={INPUT} required value={batchYear} onChange={(e) => setBatchYear(e.target.value)} /></label></div>
            <div><label className={LABEL}>Section<input className={INPUT} maxLength={1} required value={sectionLetter} onChange={(e) => setSectionLetter(e.target.value)} /></label></div>
            <div className="sm:col-span-3">
              <Button type="submit" loading={busy}>Add Student to Directory</Button>
            </div>
          </form>

          <form onSubmit={uploadCsv} className="flex flex-col gap-2 rounded-lg border border-line bg-surface-muted p-3 sm:flex-row sm:items-center">
            <input type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} className="text-xs text-ink sm:flex-1" />
            <Button type="submit" variant="secondary" loading={busy} disabled={!csvFile}>Bulk Import Directory (.csv)</Button>
          </form>

          {directory.length > 0 ? (
            <div className="space-y-2 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  className="flex-1 min-w-[180px] rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:outline-2 focus:outline-primary"
                  placeholder="Search student by roll #, name, email, or ID..."
                  value={stuSearch}
                  onChange={(e) => setStuSearch(e.target.value)}
                />
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={stuDeptFilter}
                  onChange={(e) => setStuDeptFilter(e.target.value)}
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.name} value={d.name}>{d.name}</option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={stuYearFilter}
                  onChange={(e) => setStuYearFilter(e.target.value)}
                >
                  <option value="ALL">All Years</option>
                  {studentYears.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={stuSecFilter}
                  onChange={(e) => setStuSecFilter(e.target.value)}
                >
                  <option value="ALL">All Sections</option>
                  {studentSections.map((s) => (
                    <option key={s} value={s}>Sec {s}</option>
                  ))}
                </select>
                <select
                  className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  value={stuStatusFilter}
                  onChange={(e) => setStuStatusFilter(e.target.value)}
                >
                  <option value="ALL">All Status</option>
                  <option value="Activated">Activated</option>
                  <option value="Pending OTP">Pending OTP</option>
                </select>
                <span className="text-xs text-ink-muted">
                  Showing {filteredDirectory.length} of {directory.length}
                </span>
              </div>

              {selectedStuIds.length > 0 ? (
                <form onSubmit={handleBulkActivateStudents} className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2.5">
                  <span className="text-xs font-bold text-primary">{selectedStuIds.length} selected</span>
                  <input
                    type="text"
                    minLength={8}
                    className="min-w-[200px] flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
                    placeholder="Set password for selected (min 8 chars)"
                    value={stuBulkPass}
                    onChange={(e) => setStuBulkPass(e.target.value)}
                  />
                  <Button type="submit" loading={busy}>Activate Selected</Button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={openBulkDeleteStudents}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    Delete Selected
                  </button>
                  <button type="button" onClick={() => setSelectedStuIds([])} className="text-xs text-ink-muted hover:underline">Clear</button>
                </form>
              ) : null}

              <div className="max-h-96 overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-ink-muted">
                      <th className="py-2 pr-2">
                        <input
                          type="checkbox"
                          title="Select all pending students"
                          checked={
                            filteredDirectory.length > 0
                            && filteredDirectory.every((d) => selectedStuIds.includes(d.id))
                          }
                          onChange={toggleSelectAllStu}
                        />
                      </th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleStuSort("roll_number")} className="font-bold hover:text-ink">Student ID{sortArrow(stuSortKey, "roll_number", stuSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleStuSort("full_name")} className="font-bold hover:text-ink">Name{sortArrow(stuSortKey, "full_name", stuSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleStuSort("department")} className="font-bold hover:text-ink">Department{sortArrow(stuSortKey, "department", stuSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleStuSort("section")} className="font-bold hover:text-ink">Section{sortArrow(stuSortKey, "section", stuSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleStuSort("email")} className="font-bold hover:text-ink">Email{sortArrow(stuSortKey, "email", stuSortDir)}</button></th>
                      <th className="py-2 pr-3"><button type="button" onClick={() => toggleStuSort("status")} className="font-bold hover:text-ink">Status{sortArrow(stuSortKey, "status", stuSortDir)}</button></th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDirectory.length === 0 ? (
                      <tr><td colSpan={8} className="py-4 text-center text-ink-muted">No matching student entries.</td></tr>
                    ) : filteredDirectory.map((d) => {
                      const uid = d.claimedBy ?? d.claimed_by;
                      return (
                        <tr key={d.id} className="border-b border-line last:border-0">
                          <td className="py-2 pr-2">
                            <input
                              type="checkbox"
                              checked={selectedStuIds.includes(d.id)}
                              onChange={() => toggleSelectStu(d.id)}
                            />
                          </td>
                          <td className="py-2 pr-3 font-mono font-semibold whitespace-nowrap">{d.rollNumber || d.roll_number}</td>
                          <td className="py-2 pr-3 font-semibold">{d.fullName || d.full_name}</td>
                          <td className="py-2 pr-3">{d.department || "—"}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">{d.programme} {d.batchYear || d.batch_year} {d.sectionLetter || d.section_letter}</td>
                          <td className="py-2 pr-3">{d.universityEmail || d.university_email}</td>
                          <td className="py-2 pr-3 font-semibold whitespace-nowrap">{uid ? "Activated" : (pendingOtps[String(d.universityEmail || d.university_email || "").toLowerCase()] ? `OTP: ${pendingOtps[String(d.universityEmail || d.university_email || "").toLowerCase()]}` : "Pending OTP")}</td>
                          <td className="py-2 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openEditStudent(d)}
                              className="font-semibold text-primary hover:underline disabled:opacity-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openDeleteStudent(d)}
                              className="font-semibold text-red-600 hover:underline disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
            <h3 className="text-base font-bold text-ink">Confirm Account Deletion</h3>
            <p className="mt-1 text-xs text-ink-muted">
              You are about to permanently remove <span className="font-semibold text-ink">{deleteTarget.label}</span> ({deleteTarget.sublabel}).
            </p>
            <form onSubmit={confirmDeleteAccount} className="mt-4 space-y-3">
              <div>
                <span className={LABEL}>Reason for Deletion (Required)</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(deleteTarget.type === "faculty"
                    ? ["Wrong Entry", "Retired", "Resigned", "Contract Ended"]
                    : ["Wrong Entry", "Graduated / Pass-out", "Dropped Out", "Transferred"]
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeleteReason(preset)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        deleteReason === preset
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-line bg-surface-muted text-ink-muted hover:text-ink"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  className={`${INPUT} min-h-[72px]`}
                  required
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Enter reason (e.g. Wrong entry, Retired, Graduated...)"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => { setDeleteTarget(null); setDeleteReason(""); }}
                >
                  Cancel
                </Button>
                <button
                  type="submit"
                  disabled={busy || deleteReason.trim().length < 3}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {busy ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {editTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
            <h3 className="text-base font-bold text-ink">
              {editTarget.type === "faculty" ? "Edit Faculty Entry" : "Edit Student Entry"}
            </h3>
            <form onSubmit={saveEditEntry} className="mt-4 space-y-3">
              {editTarget.type === "faculty" ? (
                <>
                  <div>
                    <label className={LABEL}>
                      Department
                      <select
                        className={INPUT}
                        value={editTarget.department}
                        onChange={(e) => setEditTarget({ ...editTarget, department: e.target.value })}
                      >
                        {departments.map((d) => (
                          <option key={d.name} value={d.name}>{d.name} ({d.code})</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div>
                    <label className={LABEL}>
                      Employee ID
                      <input
                        className={INPUT}
                        required
                        value={editTarget.employee_id}
                        onChange={(e) => setEditTarget({ ...editTarget, employee_id: e.target.value })}
                      />
                    </label>
                  </div>
                  <div>
                    <label className={LABEL}>
                      Full Name
                      <input
                        className={INPUT}
                        required
                        value={editTarget.name}
                        onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })}
                      />
                    </label>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL}>
                        Department
                        <select
                          className={INPUT}
                          value={editTarget.department}
                          onChange={(e) => setEditTarget({
                            ...editTarget,
                            department: e.target.value,
                            programme: programmeForDept(e.target.value),
                          })}
                        >
                          {departments.map((d) => (
                            <option key={d.name} value={d.name}>{d.name} ({d.code})</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div>
                      <label className={LABEL}>
                        Programme (Auto)
                        <input className={READONLY_INPUT} readOnly value={editTarget.programme} />
                      </label>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className={LABEL}>
                        Roll Number
                        <input
                          className={INPUT}
                          required
                          value={editTarget.roll_number}
                          onChange={(e) => setEditTarget({ ...editTarget, roll_number: e.target.value })}
                        />
                      </label>
                    </div>
                    <div>
                      <label className={LABEL}>
                        Section
                        <input
                          className={INPUT}
                          maxLength={1}
                          required
                          value={editTarget.section_letter}
                          onChange={(e) => setEditTarget({ ...editTarget, section_letter: e.target.value.toUpperCase() })}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL}>
                        Full Name
                        <input
                          className={INPUT}
                          required
                          value={editTarget.full_name}
                          onChange={(e) => setEditTarget({ ...editTarget, full_name: e.target.value })}
                        />
                      </label>
                    </div>
                    <div>
                      <label className={LABEL}>
                        Batch Year
                        <input
                          type="number"
                          className={INPUT}
                          required
                          value={editTarget.batch_year}
                          onChange={(e) => setEditTarget({ ...editTarget, batch_year: e.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}

              <div>
                <span className={LABEL}>Email</span>
                <div className="mt-1 flex overflow-hidden rounded-lg border border-line bg-surface">
                  <input
                    className="w-full min-w-0 bg-surface px-3 py-2 text-sm text-ink focus:outline-none"
                    required
                    value={editTarget.emailUser}
                    onChange={(e) => setEditTarget({ ...editTarget, emailUser: stripDomain(e.target.value) })}
                  />
                  <span className="flex shrink-0 items-center whitespace-nowrap bg-surface-muted px-3 py-2 text-sm font-semibold text-ink-muted select-none">
                    {EMAIL_DOMAIN}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setEditTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={busy}>
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {rejectionModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-red-300 bg-surface p-5 shadow-xl">
            <h3 className="text-base font-bold text-red-700">{rejectionModal.title}</h3>
            <p className="mt-1.5 text-xs text-ink-muted">{rejectionModal.message}</p>
            <ul className="mt-3 max-h-40 overflow-y-auto rounded-lg border border-line bg-surface-muted p-2.5 text-xs text-ink space-y-1">
              {rejectionModal.items.map((item, idx) => (
                <li key={idx} className="font-medium">• {item}</li>
              ))}
            </ul>
            <div className="mt-4 flex justify-end">
              <Button type="button" onClick={() => setRejectionModal(null)}>OK, Got It</Button>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
