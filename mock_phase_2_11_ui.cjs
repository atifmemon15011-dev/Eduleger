'use strict';

/**
 * TEMPORARY Phase 2.11 browser mock; not product/backend integration evidence.
 * Node >=18, built-ins only. No files, DB, outbound HTTP, chain, or IPFS access.
 * Fixed listener: 127.0.0.1:5000. Never forward an unimplemented request.
 * All mutations/auth tokens disappear when this process exits.
 * Mock-only logins: p211.mock.faculty@example.edu / p211.mock.hod@example.edu.
 * Mock-only password for both: Phase211Mock! (never printed in request logs).
 * Start this file with node; start the existing Vite CLI from frontend with
 * --dns-result-order=ipv4first so its localhost:5000 proxy uses this listener.
 * P211START/P211PAST deliberately look scheduled in reads, then refuse both
 * cancel/move with the requested error: UI stale-state simulations, not real
 * attendance evidence or actual historical dates. All six dates are future.
 * Restart to reset; use a private browser window and only these fake logins.
 */
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { URL } = require('node:url');

const HOST = '127.0.0.1';
const PORT = 5000;
const API = '/api/v1';
const ZONE = 'Asia/Karachi';
const DEPARTMENT = 'Phase 2.11 Mock Computer Science';
const PASSWORD = 'Phase211Mock!';
const EXPIRES_IN = 8 * 60 * 60;
const MAX_BODY = 16 * 1024;
const startedAt = new Date().toISOString();

class MockError extends Error {
  constructor(error, message, status = 400, check = 'timetable') {
    super(message);
    this.code = error;
    this.status = status;
    this.check = check;
  }
}
function refuse(code, message, status = 400, check = 'timetable') {
  throw new MockError(code, message, status, check);
}
function today() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function shift(day, offset) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
function mondayOf(day) {
  return shift(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function instant(day, clock) {
  return new Date(`${day}T${clock}:00+05:00`).toISOString();
}
const first = shift(mondayOf(today()), 7);
const term = Object.freeze({ id: 211, name: 'Phase 2.11 MOCK Future Week',
  startDate: first, endDate: shift(first, 4), isActive: true });
const section = Object.freeze({ id: 212, programme: 'BS CS MOCK',
  batchYear: Number(first.slice(0, 4)), letter: 'A', department: DEPARTMENT,
  label: `BS CS MOCK \u00b7 ${first.slice(0, 4)} \u00b7 A` });
const offering = Object.freeze({ id: 213, termId: term.id, sectionId: section.id,
  section, sectionLabel: section.label });
const users = ['FACULTY', 'HOD'].map((role, index) => Object.freeze({
  id: 101 + index, role, email: `p211.mock.${role.toLowerCase()}@example.edu`,
  fullName: `Phase 2.11 Mock ${role === 'HOD' ? 'HOD' : 'Faculty'}`,
  department: DEPARTMENT, createdAt: startedAt, isActive: true,
}));
const faculty = users[0];
const rooms = ['A', 'B'].map((letter, index) => Object.freeze({
  id: 401 + index, name: `P211 Mock Lecture ${letter}`, type: 'LECTURE',
  block: 'MOCK', capacity: 30, department: DEPARTMENT,
}));
const teaching = [
  ['08:40', '09:30'], ['09:30', '10:20'], ['10:20', '11:10'],
  ['11:30', '12:20'], ['12:20', '13:10'], ['13:10', '14:00'],
].map(([startTime, endTime], index) => Object.freeze({
  id: index + 1, ordinal: index + 1, label: `P${index + 1}`,
  startTime, endTime, isBreak: false,
}));
const breakPeriod = Object.freeze({ id: 7, ordinal: null, label: 'Break',
  startTime: '11:10', endTime: '11:30', isBreak: true });
const periods = [...teaching, breakPeriod].sort((a, b) => a.startTime.localeCompare(b.startTime));
const definitions = [
  ['P211HOL', 'MOCK Holiday Target', 0, 1, 401, null],
  ['P211CAN', 'MOCK Cancellation Target', 1, 2, 401, null],
  ['P211MOV', 'MOCK Move Target', 2, 3, 401, null],
  ['P211ROOM', 'MOCK Room B Visibility', 3, 1, 402, null],
  ['P211START', 'MOCK session_already_started', 3, 2, 401, 'session_already_started'],
  ['P211PAST', 'MOCK occurrence_in_past', 4, 1, 401, 'occurrence_in_past'],
];
const colours = ['sky', 'emerald', 'amber', 'violet', 'teal', 'orange'];
const courses = definitions.map(([code, title], index) => Object.freeze({
  id: 301 + index, code, title, department: DEPARTMENT, isLab: false,
}));
const slots = definitions.map(([, , dayOfWeek, periodId, roomId], index) => Object.freeze({
  id: 501 + index, offeringId: offering.id, courseId: courses[index].id,
  facultyId: faculty.id, roomId, dayOfWeek, periodId, sessionGroupId: null,
}));
const records = new Map(slots.map((slot, index) => {
  const period = teaching.find((entry) => entry.id === slot.periodId);
  const date = shift(first, slot.dayOfWeek);
  const row = { id: 601 + index, professorId: faculty.id,
    courseCode: courses[index].code, room: rooms.find((room) => room.id === slot.roomId).name,
    startTime: instant(date, period.startTime), endTime: instant(date, period.endTime),
    date, dayOfWeek: slot.dayOfWeek, slotId: slot.id, termId: term.id,
    sessionGroupId: null, periodId: period.id, offeringId: offering.id,
    cancelled: false, mockError: definitions[index][5], cancelSnapshot: null };
  return [row.id, row];
}));
const closures = [];
const removed = [];
const consumed = new Set();
const tokens = new Map();
const states = ['ALL', 'SCHEDULED', 'HOLIDAY', 'CANCELLED', 'CONDUCTED',
  'CONDUCTED_ZERO', 'CONDUCTED_LATE', 'UNCONDUCTED'];

function serialize(row, state) {
  return { id: row.id, professorId: row.professorId, room: row.room,
    startTime: row.startTime, endTime: row.endTime, courseId: row.courseCode,
    courseCode: row.courseCode, dayOfWeek: row.dayOfWeek, slotId: row.slotId,
    termId: row.termId, sessionGroupId: row.sessionGroupId,
    state: state || (row.cancelled ? 'CANCELLED' :
      row.endTime < new Date().toISOString() && !row.mockError ? 'UNCONDUCTED' : 'SCHEDULED'),
    late: false, lateMinutes: null, date: row.date, holidayDeclaredAfterFact: false };
}
function isClosed(day) {
  return closures.some((closure) => closure.dateFrom <= day && closure.dateTo >= day);
}
function exceptions() {
  return removed.flatMap((row) => {
    if (!row.cancelled && !isClosed(row.date)) return [];
    const snapshot = row.cancelled ? row.cancelSnapshot : row;
    const entry = { ...serialize(snapshot, row.cancelled ? 'CANCELLED' : 'HOLIDAY'),
      id: null, originalOccurrenceId: row.id };
    if (!row.cancelled) entry.closureIds = closures
      .filter((closure) => closure.dateFrom <= row.date && closure.dateTo >= row.date)
      .map((closure) => closure.id);
    return [entry];
  });
}
function checkTerm(params) {
  if (params.has('term') && params.get('term') !== String(term.id)) {
    refuse('term_not_found', 'The mock contains only its printed future term.', 404);
  }
}
function dateRange(params) {
  const from = params.get('date_from') || term.startDate;
  const to = params.get('date_to') || term.endDate;
  if (!validDate(from) || !validDate(to) || to < from ||
      (new Date(to) - new Date(from)) / 86400000 > 366) {
    refuse('invalid_fields', 'Date range must be ordered ISO dates, at most 366 days.');
  }
  return { from, to };
}
function requireRole(actor, roles) {
  if (!roles.includes(actor.role)) refuse('forbidden', 'This mock role cannot use that endpoint.', 403);
}
function authenticate(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = tokens.get(token);
  if (!session || session.expires <= Date.now()) {
    tokens.delete(token);
    refuse('invalid_token', 'Use a fresh mock login; real backend tokens are not accepted.', 401, 'auth');
  }
  return session.user;
}
function reason(body) {
  if (typeof body.reason !== 'string' || body.reason.trim().length < 3) {
    refuse('invalid_fields', 'Reason must contain at least 3 non-whitespace characters.');
  }
  return body.reason.trim();
}
function editable(id, actor) {
  const row = records.get(id);
  if (!row) refuse('occurrence_not_found', 'Mock occurrence not found.', 404);
  if ((actor.role === 'FACULTY' && row.professorId !== actor.id) ||
      (actor.role === 'HOD' && actor.department !== DEPARTMENT)) {
    refuse('out_of_department', 'Occurrence is outside your scope.', 403);
  }
  if (row.mockError === 'session_already_started') {
    refuse('session_already_started', 'MOCK: an attendance session already exists. The panel should remain open.', 409);
  }
  if (row.mockError === 'occurrence_in_past' || row.date < today()) {
    refuse('occurrence_in_past', 'MOCK: a past occurrence cannot be changed. The panel should remain open.', 409);
  }
  return row;
}
function patternWeek(view, id, actor) {
  if (!['class', 'teacher', 'room'].includes(view)) refuse('invalid_fields', 'Unknown timetable view.');
  if (actor.role === 'FACULTY' && (view === 'room' ||
      (view === 'teacher' && id !== actor.id) || (view === 'class' && id !== offering.id))) {
    refuse('out_of_scope', 'Faculty can read only their own teacher/class patterns.', 403);
  }
  const target = view === 'class' && id === offering.id ? offering :
    view === 'teacher' && id === faculty.id ?
      { id: faculty.id, fullName: faculty.fullName, department: DEPARTMENT } :
    view === 'room' ? rooms.find((room) => room.id === id) : null;
  if (!target) refuse('out_of_scope', 'Unknown mock timetable target.', 403);
  const selected = slots.filter((slot) => view === 'class' ? slot.offeringId === id :
    view === 'teacher' ? slot.facultyId === id : slot.roomId === id);
  const days = Array.from({ length: 5 }, (_, dayOfWeek) => ({
    dayOfWeek, label: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][dayOfWeek],
    cells: teaching.map((period) => {
      const slot = selected.find((entry) => entry.dayOfWeek === dayOfWeek && entry.periodId === period.id);
      const base = { dayOfWeek, period: period.ordinal, periodId: period.id, span: 1 };
      if (!slot) return { ...base, kind: 'EMPTY' };
      const course = courses.find((entry) => entry.id === slot.courseId);
      const room = rooms.find((entry) => entry.id === slot.roomId);
      const cell = { ...base, kind: 'SLOT', slotId: slot.id, slotIds: [slot.id],
        periods: [period.ordinal], overlaps: [], offeringId: offering.id,
        sectionId: section.id, courseId: course.id, facultyId: faculty.id,
        roomId: room.id, courseCode: course.code, courseTitle: course.title,
        isLab: false, facultyName: faculty.fullName, roomName: room.name,
        sectionLabel: section.label, sessionGroupId: null, colour: colours[courses.indexOf(course)] };
      delete cell[{ class: 'sectionLabel', teacher: 'facultyName', room: 'roomName' }[view]];
      return cell;
    }),
  }));
  const courseIds = new Set(selected.map((slot) => slot.courseId));
  const roomIds = new Set(selected.map((slot) => slot.roomId));
  return { view, term, target, periods: teaching, break: breakPeriod, days, warnings: [],
    legend: {
      courses: courses.filter((course) => courseIds.has(course.id)).map((course) => ({
        id: course.id, code: course.code, title: course.title, isLab: false,
        colour: colours[courses.indexOf(course)],
      })),
      sections: selected.length ? [{ id: section.id, label: section.label, colour: 'sky' }] : [],
      rooms: rooms.filter((room) => roomIds.has(room.id)).map((room) => ({
        id: room.id, name: room.name, type: room.type, colour: room.id === 401 ? 'sky' : 'emerald',
      })),
    } };
}
function sessionsReport(actor, params) {
  checkTerm(params);
  const { from, to } = dateRange(params);
  const status = (params.get('status') || 'ALL').toUpperCase();
  if (!states.includes(status)) refuse('invalid_filters', 'Unknown occurrence status.', 400, 'attendance');
  const sectionId = params.has('section') ? Number(params.get('section')) : null;
  if (sectionId !== null && sectionId !== section.id) refuse('out_of_scope', 'Unknown section.', 403, 'attendance');
  const rawCourse = params.get('course') || 'all';
  const courseCode = courses.find((course) => String(course.id) === rawCourse)?.code || rawCourse;
  const q = (params.get('q') || '').trim();
  const all = [...records.values()].map((row) => serialize(row)).concat(exceptions());
  const rows = all.filter((row) => row.date >= from && row.date <= to &&
    (actor.role !== 'FACULTY' || row.professorId === actor.id) &&
    (courseCode.toLowerCase() === 'all' || row.courseCode.toLowerCase() === courseCode.toLowerCase()) &&
    (status === 'ALL' || row.state === status) && !q).map((row) => ({
      occurrenceId: row.id, ...(row.originalOccurrenceId != null ? { originalOccurrenceId: row.originalOccurrenceId } : {}),
      key: row.id === null ? `${row.state.toLowerCase()}:${row.slotId}:${row.date}` : `occurrence:${row.id}`,
      slotId: row.slotId, sectionId: section.id, section: section.label,
      facultyId: row.professorId, courseCode: row.courseCode, date: row.date,
      startTime: row.startTime, endTime: row.endTime,
      period: `P${teaching.find((period) => instant(row.date, period.startTime) === row.startTime).ordinal}`,
      status: row.state, lateMinutes: null, holidayDeclaredAfterFact: false, total: 0, present: 0,
    })).sort((a, b) => a.startTime.localeCompare(b.startTime) || a.key.localeCompare(b.key));
  return { term, timezone: ZONE, generatedAt: new Date().toISOString(),
    requestedBy: { id: actor.id, name: actor.fullName },
    filters: { term: term.id, section: sectionId, course: rawCourse, status,
      date_from: from, date_to: to, q }, rows, total: rows.length };
}
function moveOccurrence(row, body) {
  reason(body);
  if ('start_time' in body || 'end_time' in body) refuse('legacy_format', 'Use fixed-grid destination fields.');
  if (row.cancelled) refuse('occurrence_cancelled', 'A cancelled occurrence cannot be moved.', 409);
  if (!['day_of_week', 'period_id', 'room_id'].every((key) => Number.isInteger(body[key])) ||
      body.day_of_week < 0 || body.day_of_week > 4) {
    refuse('invalid_fields', 'Destination weekday, period and room must be valid integers.');
  }
  const period = periods.find((entry) => entry.id === body.period_id);
  const room = rooms.find((entry) => entry.id === body.room_id);
  if (!period) refuse('period_not_found', 'Unknown teaching period.');
  if (period.isBreak) refuse('break_period', 'The break is not a teaching period.');
  if (!room) refuse('room_unknown', 'Unknown room.');
  const date = shift(mondayOf(row.date), body.day_of_week);
  if (date < today()) refuse('occurrence_in_past', 'Destination is in the past.', 409);
  if (date < term.startDate || date > term.endDate) refuse('outside_term', 'Destination is outside the term.');
  if (isClosed(date)) refuse('calendar_closed', 'Destination is inside a declared holiday.', 409);
  const startTime = instant(date, period.startTime);
  const endTime = instant(date, period.endTime);
  const others = [...records.values()].filter((other) => other.id !== row.id && !other.cancelled && other.date === date);
  // Complete the fixture's dated snapshot from unchanged pattern cells, as the API does.
  for (const slot of slots.filter((entry) => entry.dayOfWeek === body.day_of_week && entry.id !== row.slotId)) {
    const represented = [...records.values()].some((other) => other.slotId === slot.id && other.date === date) ||
      consumed.has(`${slot.id}:${date}`);
    if (represented) continue;
    const otherPeriod = teaching.find((entry) => entry.id === slot.periodId);
    others.push({ id: null, slotId: slot.id, offeringId: slot.offeringId,
      professorId: slot.facultyId, room: rooms.find((entry) => entry.id === slot.roomId).name,
      startTime: instant(date, otherPeriod.startTime), endTime: instant(date, otherPeriod.endTime) });
  }
  const warnings = [];
  for (const other of others) {
    if (startTime >= other.endTime || endTime <= other.startTime) continue;
    // Same-offering collisions are warnings in the actual move API.
    if (other.offeringId === row.offeringId) warnings.push({ error: 'section_clash', occurrence_id: other.id });
    else if (other.professorId === row.professorId) refuse('teacher_clash', 'Faculty is already assigned.', 409);
    else if (other.room === room.name) refuse('room_clash', 'Room is already assigned.', 409);
    if (other.slotId === row.slotId) refuse('section_clash', 'Slot already occupies this destination.', 409);
  }
  consumed.add(`${row.slotId}:${row.date}`);
  Object.assign(row, { date, dayOfWeek: body.day_of_week, periodId: period.id,
    startTime, endTime, room: room.name });
  return { occurrence: serialize(row), warnings };
}
function markClosure(actor, body) {
  requireRole(actor, ['HOD']);
  const text = reason(body);
  if (!validDate(body.date_from) || !validDate(body.date_to) || body.date_to < body.date_from) {
    refuse('invalid_fields', 'Holiday dates must be ordered ISO dates.');
  }
  const scope = body.scope == null ? 'DEPARTMENT' : body.scope;
  if (typeof scope !== 'string' || scope.toUpperCase() !== 'DEPARTMENT' ||
      (body.department != null && body.department !== actor.department)) {
    refuse('out_of_department', 'HOD may close only their own department.', 403);
  }
  const closure = { id: closures.length + 1, dateFrom: body.date_from, dateTo: body.date_to,
    scope: 'DEPARTMENT', department: actor.department, reason: text,
    createdBy: actor.id, createdAt: new Date().toISOString() };
  let removedCount = 0;
  let keptStarted = 0;
  for (const row of records.values()) {
    if (row.date <= today() || row.date < closure.dateFrom || row.date > closure.dateTo) continue;
    if (row.mockError === 'session_already_started') { keptStarted += 1; continue; }
    removed.push({ ...row });
    records.delete(row.id);
    removedCount += 1;
  }
  closures.push(closure);
  return { closure, removed: removedCount, kept_started: keptStarted, kept_logged: 0 };
}
function mockInfo() {
  return { mock: 'EduLedger Phase 2.11; no real backend', timezone: ZONE, term,
    users, passwordNote: 'Use only the fake password documented in this source/report.',
    paths: {
      faculty: `http://127.0.0.1:5173/timetable?view=teacher&id=101&term=211&mode=dated&week=${first}`,
      hod: `http://127.0.0.1:5173/timetable?view=class&id=213&term=211&mode=dated&week=${first}`,
    },
    fixtures: definitions.map(([courseCode, purpose, day, period, roomId, error], index) => ({
      occurrenceId: 601 + index, courseCode, purpose, date: shift(first, day),
      period: `P${period}`, room: rooms.find((room) => room.id === roomId).name,
      simulatedErrorOnCancelOrMove: error,
    })),
    holiday: { date_from: first, date_to: first, scope: 'DEPARTMENT', expectedRemoved: 1 },
    move: { occurrenceId: 603, date: shift(first, 4), day_of_week: 4, period_id: 4,
      room_id: 402, room: rooms[1].name },
    limitations: ['UI simulations only; not Flask/DB/chain validation.',
      'P211START/P211PAST simulate stale server guards despite future scheduled read data.',
      'Use Monday only for the holiday to preserve independent cancel/move/error targets.',
      'No ADMIN, attendance sessions, Socket.IO, students, uploads, or persistent state.',
      'Restart resets state and invalidates mock tokens; no automatic occurrence regeneration.'] };
}

// These routes are logged verbatim only because their paths cannot contain secrets.
const exactPaths = new Set(['/', `${API}/mock/info`, `${API}/governance/status`,
  `${API}/auth/login`, `${API}/auth/me`, `${API}/periods`, `${API}/rooms`,
  `${API}/timetable`, `${API}/timetable/offerings`, `${API}/timetable/classes`,
  `${API}/faculty/classes`, `${API}/faculty/sessions`, `${API}/faculty/colleagues`,
  `${API}/faculty/logs`, `${API}/grades/corrections`, `${API}/closures`]);
const mutationPath = /^\/api\/v1\/faculty\/occurrences\/(\d{1,10})\/(cancel|move)$/;
function safeLog(method, url, body, status) {
  const path = exactPaths.has(url.pathname) || mutationPath.test(url.pathname) ? url.pathname : '/[unsupported]';
  const fields = {};
  const combined = { ...Object.fromEntries(url.searchParams), ...(body || {}) };
  for (const key of ['id', 'term', 'section', 'professor_id', 'day_of_week', 'period_id', 'room_id']) {
    const value = combined[key];
    if ((typeof value === 'string' && /^\d{1,10}$/.test(value)) ||
        (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647)) {
      fields[key] = Number(value);
    }
  }
  for (const key of ['date_from', 'date_to']) if (validDate(combined[key])) fields[key] = combined[key];
  if (['class', 'teacher', 'room'].includes(combined.view)) fields.view = combined.view;
  if (states.includes(combined.status)) fields.status = combined.status;
  if (combined.course === 'all' || courses.some((course) => course.code === combined.course)) fields.course = combined.course;
  if (combined.scope === 'DEPARTMENT' || combined.scope === 'UNIVERSITY') fields.scope = combined.scope;
  if (combined.department === DEPARTMENT) fields.department = DEPARTMENT;
  if (typeof body?.reason === 'string') fields.reasonLength = body.reason.trim().length;
  if (body?.email != null) fields.email = users.some((user) => user.email === body.email) ? body.email : '[unrecognized]';
  // No raw query/body, headers, reasons, unknown email values, passwords, tokens, or exceptions.
  console.log(JSON.stringify({ method: ['GET', 'POST', 'OPTIONS'].includes(method) ? method : '[OTHER]', path, status, fields }));
}
function reply(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  const text = payload === undefined ? '' : JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store',
    'X-EduLedger-Mock': 'phase-2.11', 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
}
function readBody(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return Promise.reject(new MockError('invalid_json', 'JSON request body required.', 400, 'request'));
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    let rejected = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (rejected) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        rejected = true;
        reject(new MockError('body_too_large', 'Mock body limit is 16 KiB.', 413, 'request'));
      } else chunks.push(chunk);
    });
    req.on('end', () => {
      if (rejected) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error();
        resolve(body);
      } catch { reject(new MockError('invalid_json', 'A JSON object is required.', 400, 'request')); }
    });
    req.on('error', () => reject(new MockError('invalid_request', 'Request body interrupted.', 400, 'request')));
    req.on('aborted', () => reject(new MockError('invalid_request', 'Request body interrupted.', 400, 'request')));
  });
}
function dispatch(req, url, body, actor) {
  const { pathname: path, searchParams: params } = url;
  if (req.method === 'GET') {
    if (path === `${API}/auth/me`) return { user: actor,
      profile: actor.role === 'FACULTY' ? { id: 111, userId: actor.id, employeeId: 'MOCK-P211-001', profileCid: null } : null,
      profile_cid: null };
    if (path === `${API}/periods`) return { periods, count: periods.length };
    if (path === `${API}/rooms`) { requireRole(actor, ['HOD']); return { rooms, count: rooms.length }; }
    if (path === `${API}/timetable/offerings`) { checkTerm(params); return { term, offerings: [offering], count: 1 }; }
    if (path === `${API}/timetable`) { checkTerm(params); return patternWeek(params.get('view'), Number(params.get('id')), actor); }
    if (path === `${API}/faculty/classes`) {
      requireRole(actor, ['FACULTY']);
      const classes = [...records.values()].filter((row) => row.professorId === actor.id)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)).map((row) => ({ id: row.id,
          courseCode: row.courseCode, room: row.room, dayOfWeek: row.dayOfWeek,
          startTime: row.startTime, endTime: row.endTime, outcome: null }));
      return { classes, count: classes.length };
    }
    if (path === `${API}/faculty/sessions`) return sessionsReport(actor, params);
    if (path === `${API}/timetable/classes`) {
      requireRole(actor, ['HOD']);
      const { from, to } = dateRange(params);
      const professor = params.has('professor_id') ? Number(params.get('professor_id')) : faculty.id;
      const classes = [...records.values()].filter((row) => row.professorId === professor)
        .sort((a, b) => b.startTime.localeCompare(a.startTime)).map((row) => {
          const { courseId, ...entry } = serialize(row);
          return { ...entry, professorName: faculty.fullName };
        });
      const virtual = exceptions().filter((row) => row.professorId === professor && row.date >= from && row.date <= to);
      return { classes, count: classes.length, limit: 500,
        holidays: virtual.filter((row) => row.state === 'HOLIDAY'),
        cancelled: virtual.filter((row) => row.state === 'CANCELLED') };
    }
    // Empty, shape-correct ancillary lists avoid errors on the normal login landing pages.
    if (path === `${API}/faculty/colleagues`) { requireRole(actor, ['FACULTY']); return { colleagues: [], count: 0 }; }
    if (path === `${API}/faculty/logs`) { requireRole(actor, ['HOD']); return { logs: [], count: 0 }; }
    if (path === `${API}/grades/corrections`) return { corrections: [], count: 0 };
  }
  if (req.method === 'POST') {
    if (path === `${API}/closures`) return markClosure(actor, body);
    const match = mutationPath.exec(path);
    if (match) {
      requireRole(actor, ['FACULTY', 'HOD']);
      const row = editable(Number(match[1]), actor);
      if (match[2] === 'move') return moveOccurrence(row, body);
      reason(body);
      if (!row.cancelled) {
        row.cancelSnapshot = { ...row };
        row.cancelled = true;
        consumed.add(`${row.slotId}:${row.date}`);
      }
      return { occurrence: serialize(row) };
    }
  }
  refuse('mock_not_implemented', 'This temporary server implements only Phase 2.11 and login landing reads. No forwarding occurs.', 501, 'mock');
}

const allowedOrigins = new Set(['http://127.0.0.1:5173', 'http://localhost:5173',
  'http://127.0.0.1:5000', 'http://localhost:5000']);
const server = http.createServer(async (req, res) => {
  let url = new URL('/', `http://${HOST}:${PORT}`);
  let body;
  res.once('finish', () => safeLog(req.method, url, body, res.statusCode));
  try {
    if (!req.url.startsWith('/')) refuse('invalid_request', 'Relative request paths only.', 400, 'request');
    url = new URL(req.url, `http://${HOST}:${PORT}`);
    if (!['127.0.0.1:5000', 'localhost:5000'].includes(req.headers.host) ||
        (req.headers.origin && !allowedOrigins.has(req.headers.origin))) {
      refuse('forbidden_origin', 'Only the local mock/Vite origin is accepted.', 403, 'mock');
    }
    if (req.method === 'OPTIONS') return reply(res, 204);
    if (req.method === 'GET' && ['/', `${API}/mock/info`].includes(url.pathname)) return reply(res, 200, mockInfo());
    if (req.method === 'GET' && url.pathname === `${API}/governance/status`) {
      return reply(res, 200, { locked: true, rootAdmin: '0x0000000000000000000000000000000000000211', adminUserExists: false });
    }
    if (req.method === 'POST' && url.pathname === `${API}/auth/login`) {
      body = await readBody(req);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const user = users.find((entry) => entry.email === email);
      if (!user || body.password !== PASSWORD) refuse('invalid_credentials', 'Use the documented fake mock credentials.', 401, 'auth');
      for (const [key, session] of tokens) if (session.expires <= Date.now()) tokens.delete(key);
      if (tokens.size >= 1024) refuse('mock_session_limit', 'Restart the mock to reset sessions.', 429, 'mock');
      const token = `p211-mock-${randomBytes(32).toString('base64url')}`;
      tokens.set(token, { user, expires: Date.now() + EXPIRES_IN * 1000 });
      return reply(res, 200, { message: 'MOCK login successful', token, user, expiresIn: EXPIRES_IN });
    }
    const actor = authenticate(req);
    if (req.method === 'POST') body = await readBody(req);
    const result = dispatch(req, url, body, actor);
    reply(res, req.method === 'POST' && url.pathname === `${API}/closures` ? 201 : 200, result);
  } catch (error) {
    const known = error instanceof MockError;
    reply(res, known ? error.status : 500, { check: known ? error.check : 'mock',
      error: known ? error.code : 'mock_internal_error',
      message: known ? error.message : 'Unexpected mock failure; no external backend was contacted.' });
  }
});
server.requestTimeout = 10000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 1000;
server.on('clientError', (_error, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
});
server.on('upgrade', (_request, socket) => {
  socket.end('HTTP/1.1 501 Not Implemented\r\nConnection: close\r\n\r\n');
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ?
    'Mock refused startup: 127.0.0.1:5000 is occupied. Do not launch Vite against another backend.' :
    'Mock could not start its fixed loopback listener. No fallback or outbound requests.');
  process.exitCode = 1;
});
server.listen({ host: HOST, port: PORT, exclusive: true }, () => {
  console.log(`TEMPORARY MOCK ONLY: http://${HOST}:${PORT}; no DB, chain, IPFS, or outbound calls.`);
  console.log(`Future week: ${term.startDate} through ${term.endDate} (${ZONE}).`);
  console.log(`Mock login emails: ${users.map((user) => user.email).join(', ')}. Never use real credentials.`);
  console.log(`Faculty dated URL: ${mockInfo().paths.faculty}`);
  console.log(`HOD dated URL: ${mockInfo().paths.hod}`);
  console.log('Inspect /api/v1/mock/info for fixture IDs; Friday P4, Room B starts free. Restart resets memory.');
});
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close(() => { tokens.clear(); });
  server.closeIdleConnections?.();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
