import { useEffect, useMemo, useRef, useState } from "react";
import Button from "../ui/Button.jsx";
import Card from "../ui/Card.jsx";
import Spinner from "../ui/Spinner.jsx";
import StatusBanner from "../ui/StatusBanner.jsx";
import GradeCorrectionsCard from "../GradeCorrectionsCard.jsx";
import { api } from "../../lib/api.js";
import { describeGradesError } from "../../lib/gradesMessages.js";
import { ipfsGatewayUrl } from "../../lib/records.js";

const INPUT_CLASS =
  "mt-1.5 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:outline-2 focus:outline-primary disabled:opacity-60";
const LABEL_CLASS = "text-xs font-bold uppercase tracking-wide text-ink-muted";

function SearchableCombobox({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  emptyText = "No matching items",
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options.slice(0, 40);
    return options
      .filter(
        (opt) =>
          opt.value.toLowerCase().includes(q) ||
          (opt.label || "").toLowerCase().includes(q) ||
          (opt.sub || "").toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [options, value]);

  return (
    <div ref={wrapRef} className="relative">
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        required
        className={INPUT_CLASS}
      />
      {open && !disabled && (
        <div className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-surface shadow-lg">
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-ink-muted">{emptyText}</div>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-left text-sm hover:bg-surface-muted last:border-b-0"
              >
                <span className="font-semibold text-ink">{opt.label || opt.value}</span>
                {opt.sub ? <span className="truncate text-xs text-ink-muted">{opt.sub}</span> : null}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function GradeCorrectionRequestCard() {
  const [studentRef, setStudentRef] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [newGrade, setNewGrade] = useState("");
  const [justification, setJustification] = useState("");
  const [version, setVersion] = useState(0);
  const [lookup, setLookup] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [result, setResult] = useState(null);
  const [studentOptions, setStudentOptions] = useState([]);
  const [courseOptions, setCourseOptions] = useState([]);
  const busy = useRef(false);
  const mounted = useRef(false);

  const normalizedStudent = studentRef.trim();
  const normalizedCourse = courseCode.trim();
  const validStudent = normalizedStudent.length > 0 && Array.from(normalizedStudent).length <= 64;
  const validCourse = normalizedCourse.length > 0 && Array.from(normalizedCourse).length <= 64;
  const selectionKey = validStudent && validCourse ? `${normalizedStudent.toLowerCase()}:${normalizedCourse.toLowerCase()}` : null;
  const characterCount = Array.from(justification.trim()).length;
  const currentLookup =
    selectionKey && lookup?.key === selectionKey && lookup.version === version ? lookup : null;
  const currentGrade = currentLookup?.grade;
  const loadingGrade = Boolean(selectionKey && (!currentLookup || currentLookup.loading));

  useEffect(() => {
    mounted.current = true;
    (async () => {
      try {
        const opts = await api("/grades/options");
        if (!mounted.current) return;
        setStudentOptions(
          (opts.students || []).map((s) => ({
            value: s.rollNumber,
            label: `${s.rollNumber} · ${s.fullName}`,
            sub: [s.department, s.section ? `Sec ${s.section}` : null].filter(Boolean).join(" · "),
          }))
        );
        setCourseOptions(
          (opts.courses || []).map((c) => ({
            value: c.code,
            label: `${c.code} · ${c.title || c.code}`,
            sub: c.department || "",
          }))
        );
      } catch {
        // Fallback to manual entry if options endpoint is unavailable
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!selectionKey) {
      setLookup(null);
      return;
    }
    let active = true;
    setLookup({ key: selectionKey, version, loading: true });
    const timer = setTimeout(async () => {
      try {
        const data = await api(`/grades/${encodeURIComponent(normalizedStudent)}`);
        const grade = (data.grades || []).find(
          (row) => (row.courseCode || "").toLowerCase() === normalizedCourse.toLowerCase()
        );
        if (active) {
          setLookup({
            key: selectionKey,
            version,
            loading: false,
            grade,
            studentName: data.studentName,
            error: grade ? null : { check: "grade", code: "grade_not_found" },
          });
        }
      } catch (error) {
        if (active) setLookup({ key: selectionKey, version, loading: false, error });
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selectionKey, normalizedStudent, normalizedCourse, version]);

  function refresh() {
    setVersion((value) => value + 1);
  }

  function edit(setter, value) {
    setter(value);
    setSubmitError(null);
    setResult(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy.current) return;
    let message;
    if (!validStudent) message = "Select or enter a valid Student Roll Number (e.g. BSCS-2023-001).";
    else if (!validCourse) message = "Select or enter a course code of no more than 64 characters.";
    else if (!currentGrade || loadingGrade) message = "Load the current marks before requesting a correction.";
    else if (currentGrade.locked) message = "A correction is already pending for these marks.";
    else if (
      !/^\d+(?:\.\d+)?$/.test(newGrade.trim()) ||
      Number(newGrade.trim()) < 0 ||
      Number(newGrade.trim()) > 100
    ) {
      message = "Enter valid percentage marks between 0 and 100.";
    } else if (newGrade.trim() === String(currentGrade.gradeValue)) {
      message = "The new marks must differ from the current marks.";
    } else if (characterCount < 10) {
      message = "Explain the correction in at least 10 characters, excluding leading and trailing spaces.";
    }
    if (message) {
      setSubmitError({ message });
      return;
    }

    busy.current = true;
    setSubmitting(true);
    setSubmitError(null);
    setResult(null);
    try {
      const data = await api("/grades/corrections", {
        method: "POST",
        body: {
          student_id: normalizedStudent,
          course_code: currentGrade.courseCode || normalizedCourse,
          new_grade: newGrade.trim(),
          justification: justification.trim(),
        },
      });
      if (!mounted.current) return;
      setResult(data);
      setNewGrade("");
      setJustification("");
    } catch (error) {
      if (mounted.current) setSubmitError(error);
    } finally {
      busy.current = false;
      if (mounted.current) {
        setSubmitting(false);
        refresh();
      }
    }
  }

  const canSubmit =
    currentGrade &&
    !currentGrade.locked &&
    !loadingGrade &&
    newGrade.trim() &&
    Array.from(newGrade.trim()).length <= 16 &&
    newGrade.trim() !== String(currentGrade.gradeValue) &&
    characterCount >= 10;

  return (
    <div className="flex flex-col gap-5">
      <Card
        title="Marks correction request"
        description="Search a student by Roll Number and select a course to propose a percentage marks correction. Justification is pinned to IPFS and locked until HOD approval."
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SearchableCombobox
              id="grade-student"
              label="Student Roll Number"
              value={studentRef}
              onChange={(val) => edit(setStudentRef, val)}
              options={studentOptions}
              disabled={submitting}
              placeholder="Search Roll No. or Name (e.g. BSCS-2023-001)"
              emptyText="No matching student found — you can still type Roll Number directly"
            />
            <SearchableCombobox
              id="grade-course"
              label="Course code"
              value={courseCode}
              onChange={(val) => edit(setCourseCode, val)}
              options={courseOptions}
              disabled={submitting}
              placeholder="Search Course Code or Title (e.g. CS-301)"
              emptyText="No matching course found — you can still type Code directly"
            />
            <div>
              <label htmlFor="grade-current" className={LABEL_CLASS}>
                Current marks (%) (read-only)
              </label>
              <input
                id="grade-current"
                value={currentGrade?.gradeValue != null ? `${currentGrade.gradeValue}%` : ""}
                readOnly
                aria-busy={loadingGrade}
                placeholder={loadingGrade ? "Loading…" : "Select Roll Number & Course"}
                className={`${INPUT_CLASS} bg-surface-muted`}
              />
            </div>
            <div>
              <label htmlFor="grade-new" className={LABEL_CLASS}>
                New marks (0–100%)
              </label>
              <input
                id="grade-new"
                value={newGrade}
                onChange={(event) => edit(setNewGrade, event.target.value)}
                disabled={submitting}
                type="number"
                min="0"
                max="100"
                step="any"
                placeholder="e.g. 75"
                required
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={refresh} disabled={submitting || loadingGrade || !selectionKey}>
              Refresh current marks
            </Button>
            {loadingGrade ? (
              <span className="flex items-center gap-2 text-sm text-ink-muted" role="status">
                <Spinner /> Loading current marks…
              </span>
            ) : null}
          </div>
          {currentLookup?.error ? (
            <StatusBanner tone="error" title="Couldn't load the current marks">
              {describeGradesError(currentLookup.error)}
            </StatusBanner>
          ) : null}
          {currentGrade?.locked ? (
            <StatusBanner tone="warning" title="Locked">
              A correction is already pending for these marks.
            </StatusBanner>
          ) : null}
          <div>
            <label htmlFor="grade-justification" className={LABEL_CLASS}>
              Justification
            </label>
            <textarea
              id="grade-justification"
              rows={4}
              value={justification}
              required
              onChange={(event) => edit(setJustification, event.target.value)}
              disabled={submitting}
              aria-describedby="grade-justification-count"
              className={INPUT_CLASS}
              placeholder="Explain why these marks should be corrected."
            />
            <p
              id="grade-justification-count"
              className={`mt-1 text-xs ${characterCount >= 10 ? "text-success" : "text-ink-muted"}`}
            >
              {characterCount} characters · minimum 10 (excluding leading and trailing spaces)
            </p>
          </div>
          {submitError ? (
            <StatusBanner tone="error" title="Couldn't submit the marks correction">
              {describeGradesError(submitError)}
            </StatusBanner>
          ) : null}
          {result ? (
            <StatusBanner tone="success" title={`Marks correction #${result.correction.onchainProposalId} submitted`}>
              Pending HOD review. The current marks remain unchanged and locked.
              <p className="mt-2 break-all font-mono text-xs">Transaction: {result.transaction_hash}</p>
              <a
                href={ipfsGatewayUrl(result.correction.ipfsCid)}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block font-semibold underline"
              >
                View IPFS evidence ↗
              </a>
            </StatusBanner>
          ) : null}
          <div>
            <Button type="submit" loading={submitting} disabled={!canSubmit}>
              {submitting ? "Submitting marks correction…" : "Submit marks correction"}
            </Button>
            {submitting ? (
              <p className="mt-2 text-xs text-ink-muted" role="status">
                Pinning justification evidence and recording the marks correction on-chain…
              </p>
            ) : null}
          </div>
        </form>
      </Card>
      <GradeCorrectionsCard title="My requests" refreshKey={version} onRefresh={refresh} />
    </div>
  );
}
