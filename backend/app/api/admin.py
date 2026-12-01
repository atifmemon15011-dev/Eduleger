"""Admin endpoints (Module 1)."""

import re
from flask import g, jsonify, request
from sqlalchemy import text

from ..extensions import db
from ..models import Course, DirectoryEntry, FacultyProfile, InstitutionWhitelist, Room, Section, Student, StudentProfile, StudentSection, User, UserRole
from ..services.auth import hash_password, require_auth
from .errors import api_error
from . import api_v1

_DEFAULT_DEPARTMENTS = [
    ("Computer Science", "CS"),
    ("Artificial Intelligence", "AI"),
    ("Software Engineering", "SE"),
    ("Data Science", "DS"),
    ("Information Technology", "IT"),
    ("Cyber Security", "CY"),
]


def _derive_dept_code(name: str) -> str:
    words = [w for w in re.split(r"[^A-Za-z0-9]+", name.strip()) if w]
    if not words:
        return "GEN"
    if len(words) == 1:
        return words[0][:3].upper()
    return "".join(w[0].upper() for w in words[:4])


def _ensure_departments_table():
    db.session.execute(
        text(
            "CREATE TABLE IF NOT EXISTS departments ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "name TEXT UNIQUE NOT NULL, "
            "code TEXT NOT NULL)"
        )
    )
    count = db.session.execute(text("SELECT COUNT(*) FROM departments")).scalar() or 0
    if count == 0:
        for name, code in _DEFAULT_DEPARTMENTS:
            db.session.execute(
                text("INSERT OR IGNORE INTO departments (name, code) VALUES (:name, :code)"),
                {"name": name, "code": code},
            )
    db.session.commit()


def _list_departments_rows():
    _ensure_departments_table()
    rows = db.session.execute(text("SELECT name, code FROM departments ORDER BY id ASC")).fetchall()
    depts = [{"name": r[0], "code": r[1]} for r in rows]
    known = {d["name"].lower() for d in depts}
    # Include any existing departments from whitelist/directory/users
    for model_col in [
        db.session.query(InstitutionWhitelist.department).distinct().all(),
        db.session.query(DirectoryEntry.department).distinct().all(),
        db.session.query(User.department).distinct().all(),
    ]:
        for (val,) in model_col:
            v = str(val or "").strip()
            if v and v.lower() not in known:
                known.add(v.lower())
                depts.append({"name": v, "code": _derive_dept_code(v)})
    return depts


def _dept_code_for(name: str) -> str:
    target = str(name or "").strip().lower()
    for d in _list_departments_rows():
        if d["name"].lower() == target:
            return d["code"]
    return _derive_dept_code(name)


def _next_faculty_id(department: str) -> str:
    code = _dept_code_for(department)
    prefix = f"FAC-{code}-"
    pattern = re.compile(rf"^(?:EMP-)?FAC-{re.escape(code)}-(\d+)$", re.IGNORECASE)
    max_num = 0
    for (emp_id,) in db.session.query(InstitutionWhitelist.employee_id).all():
        m = pattern.match(str(emp_id or "").strip())
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"{prefix}{max_num + 1:03d}"


def _next_student_roll(department: str, batch_year: int, programme: str = "") -> str:
    code = _dept_code_for(department)
    prog_clean = re.sub(r"[^A-Za-z0-9]", "", str(programme or "").upper())
    prefix = prog_clean if prog_clean else f"BS{code}"
    full_prefix = f"{prefix}-{batch_year}-"
    pattern = re.compile(rf"^{re.escape(prefix)}-{batch_year}-(\d+)$", re.IGNORECASE)
    alt_pattern = re.compile(rf"^{re.escape(code)}-{batch_year}-(\d+)$", re.IGNORECASE)
    max_num = 0
    for (roll,) in db.session.query(DirectoryEntry.roll_number).all():
        r_str = str(roll or "").strip()
        m = pattern.match(r_str) or alt_pattern.match(r_str)
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"{full_prefix}{max_num + 1:03d}"


@api_v1.get("/admin/departments")
@require_auth(roles=["ADMIN", "HOD"])
def list_departments():
    return jsonify({"departments": _list_departments_rows()})


@api_v1.post("/admin/departments")
@require_auth(roles=["ADMIN"])
def add_department():
    _ensure_departments_table()
    body = request.get_json(silent=True) or {}
    name = str(body.get("name") or "").strip()
    raw_code = str(body.get("code") or "").strip().upper()
    code = re.sub(r"[^A-Z0-9]", "", raw_code) or _derive_dept_code(name)
    if not name:
        return api_error("departments", "missing_name", "Department name is required")
    existing = db.session.execute(
        text("SELECT name FROM departments WHERE lower(name) = :n"),
        {"n": name.lower()},
    ).fetchone()
    if existing:
        return api_error("departments", "already_exists", f"Department '{name}' already exists", 409)
    db.session.execute(
        text("INSERT INTO departments (name, code) VALUES (:name, :code)"),
        {"name": name, "code": code},
    )
    db.session.commit()
    return jsonify({"department": {"name": name, "code": code}, "departments": _list_departments_rows()}), 201


@api_v1.post("/admin/departments/delete")
@require_auth(roles=["ADMIN"])
def delete_department():
    """Safe delete: only remove a department if zero records are linked to it."""
    _ensure_departments_table()
    body = request.get_json(silent=True) or {}
    name = str(body.get("name") or "").strip()
    if not name:
        return api_error("departments", "missing_name", "Department name is required")

    target = name.lower()
    faculty_cnt = (
        InstitutionWhitelist.query.filter(db.func.lower(InstitutionWhitelist.department) == target).count()
        + User.query.filter(db.func.lower(User.department) == target).count()
    )
    student_cnt = DirectoryEntry.query.filter(db.func.lower(DirectoryEntry.department) == target).count()
    timetable_cnt = (
        Section.query.filter(db.func.lower(Section.department) == target).count()
        + Course.query.filter(db.func.lower(Course.department) == target).count()
        + Room.query.filter(db.func.lower(Room.department) == target).count()
    )

    reasons = []
    if faculty_cnt:
        reasons.append(f"{faculty_cnt} faculty/whitelist record(s)")
    if student_cnt:
        reasons.append(f"{student_cnt} student(s)")
    if timetable_cnt:
        reasons.append(f"{timetable_cnt} timetable/course/section record(s)")

    if reasons:
        return api_error(
            "departments",
            "department_in_use",
            f"Cannot delete '{name}' because it still has {', '.join(reasons)} linked to it.",
            409,
        )

    res = db.session.execute(
        text("DELETE FROM departments WHERE lower(name) = :n"),
        {"n": target},
    )
    if res.rowcount == 0:
        return api_error("departments", "not_found", f"Department '{name}' was not found", 404)
    db.session.commit()
    return jsonify({"deleted": name, "departments": _list_departments_rows()})


@api_v1.get("/admin/next-id")
@require_auth(roles=["ADMIN"])
def get_next_generated_id():
    kind = str(request.args.get("type") or "faculty").strip().lower()
    department = str(request.args.get("department") or "Computer Science").strip()
    code = _dept_code_for(department)
    if kind == "student":
        try:
            batch_year = int(request.args.get("batch_year") or 2023)
        except (TypeError, ValueError):
            batch_year = 2023
        programme = str(request.args.get("programme") or f"BS {code}").strip()
        next_id = _next_student_roll(department, batch_year, programme)
    else:
        next_id = _next_faculty_id(department)
    return jsonify({"next_id": next_id, "code": code})


@api_v1.post("/admin/rebind-device")
@require_auth(roles=["HOD", "ADMIN"])
def rebind_device():
    """Force-bind a device to a student (lost/replaced phone, admin override)."""
    body = request.get_json(silent=True) or {}
    student_id = body.get("student_id")
    device_id = str(body.get("device_id") or "").strip()

    if not isinstance(student_id, int) or not device_id:
        return api_error(
            "admin_rebind", "missing_fields", "student_id (int) and device_id are required"
        )

    student = db.session.get(Student, student_id)
    if student is None:
        return api_error(
            "admin_rebind", "student_not_found", f"student {student_id} does not exist", 404
        )

    taken_by = Student.query.filter(
        Student.device_id == device_id, Student.id != student.id
    ).first()
    if taken_by is not None:
        return api_error(
            "admin_rebind",
            "device_taken",
            f"device {device_id} is already bound to student {taken_by.id}",
            409,
        )

    previous_device_id = student.device_id
    secret_cleared = student.device_secret is not None
    student.device_id = device_id
    student.device_secret = None
    db.session.commit()

    return jsonify(
        {
            "student": student.to_dict(),
            "previous_device_id": previous_device_id,
            "device_secret_cleared": secret_cleared,
            "note": "admin rebind stub - authentication not enforced yet",
        }
    )


def _pending_otp_map():
    try:
        rows = db.session.execute(
            text(
                "SELECT lower(email), otp_code, expires_at FROM registration_otps "
                "WHERE used = 0 ORDER BY id ASC"
            )
        ).fetchall()
        out = {}
        from datetime import datetime
        now = datetime.utcnow()
        for em, code, exp in rows:
            try:
                if now <= datetime.fromisoformat(str(exp)):
                    out[em] = code
            except ValueError:
                pass
        return out
    except Exception:
        return {}


@api_v1.get("/admin/whitelist")
@require_auth(roles=["ADMIN"])
def list_whitelist():
    otps = _pending_otp_map()
    users_by_email = {
        str(u.email or "").strip().lower(): u
        for u in User.query.all()
    }
    rows = InstitutionWhitelist.query.order_by(InstitutionWhitelist.id.desc()).all()
    entries = []
    for r in rows:
        em = str(r.email or "").strip().lower()
        u = users_by_email.get(em)
        if u is None:
            role_label = "Pending"
        elif u.role == UserRole.HOD:
            role_label = "HOD"
        elif u.role == UserRole.FACULTY and bool(getattr(u, "is_hod", False)):
            role_label = "Faculty + HOD"
        else:
            role_label = "Faculty"
        entries.append({
            "id": r.id,
            "employee_id": r.employee_id,
            "department": r.department,
            "name": r.name,
            "email": r.email,
            "is_registered": u is not None,
            "role_label": role_label,
            "is_hod": bool(u and (u.role == UserRole.HOD or getattr(u, "is_hod", False))),
            "pending_otp": otps.get(em),
        })
    return jsonify({"entries": entries})


@api_v1.post("/admin/whitelist")
@require_auth(roles=["ADMIN"])
def add_whitelist():
    body = request.get_json(silent=True) or {}
    department = str(body.get("department") or "").strip()
    employee_id = str(body.get("employee_id") or "").strip()
    if not employee_id and department:
        employee_id = _next_faculty_id(department)
    name = str(body.get("name") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    if not employee_id or not department or not name or not email:
        return api_error("whitelist", "missing_fields", "employee_id, department, name, and email are required")
    existing = InstitutionWhitelist.query.filter(
        (InstitutionWhitelist.employee_id == employee_id) | (InstitutionWhitelist.email == email)
    ).first()
    if existing is not None:
        return api_error("whitelist", "already_exists", "This employee_id or email is already in the whitelist", 409)
    row = InstitutionWhitelist(employee_id=employee_id, department=department, name=name, email=email)
    db.session.add(row)
    db.session.commit()
    return jsonify({
        "entry": {
            "id": row.id,
            "employee_id": row.employee_id,
            "department": row.department,
            "name": row.name,
            "email": row.email,
        }
    }), 201


@api_v1.post("/admin/directory/add")
@require_auth(roles=["ADMIN"])
def add_directory_entry():
    body = request.get_json(silent=True) or {}
    department = str(body.get("department") or "").strip()
    programme = str(body.get("programme") or "").strip()
    full_name = str(body.get("full_name") or "").strip()
    university_email = str(body.get("university_email") or "").strip().lower()
    section_letter = str(body.get("section_letter") or "").strip().upper()
    try:
        batch_year = int(body.get("batch_year"))
    except (TypeError, ValueError):
        return api_error("directory", "invalid_batch_year", "batch_year must be a 4-digit year")
    roll_number = str(body.get("roll_number") or "").strip()
    if not roll_number and department:
        roll_number = _next_student_roll(department, batch_year, programme)
    if not all([roll_number, full_name, university_email, programme, department]) or len(section_letter) != 1:
        return api_error("directory", "missing_fields", "All student directory fields are required")
    existing = DirectoryEntry.query.filter(
        (DirectoryEntry.roll_number == roll_number) | (db.func.lower(DirectoryEntry.university_email) == university_email)
    ).first()
    if existing is not None:
        return api_error("directory", "already_exists", "This roll number or email is already in the directory", 409)
    row = DirectoryEntry(
        roll_number=roll_number,
        full_name=full_name,
        university_email=university_email,
        programme=programme,
        batch_year=batch_year,
        section_letter=section_letter,
        department=department,
    )
    db.session.add(row)
    db.session.commit()
    return jsonify({"entry": row.to_dict()}), 201


@api_v1.get("/admin/faculty")
@require_auth(roles=["ADMIN"])
def list_faculty_for_hod_toggle():
    rows = User.query.filter_by(role=UserRole.FACULTY).order_by(User.id.asc()).all()
    hods = User.query.filter_by(role=UserRole.HOD).order_by(User.id.asc()).all()
    emp_by_uid = {
        fp.user_id: fp.employee_id
        for fp in FacultyProfile.query.all()
    }

    def _serialize(u):
        data = u.to_dict()
        data["employeeId"] = emp_by_uid.get(u.id)
        return data

    return jsonify({
        "faculty": [_serialize(r) for r in rows],
        "primary_hods": [_serialize(h) for h in hods],
    })


@api_v1.post("/admin/users/<int:user_id>/toggle-hod")
@require_auth(roles=["ADMIN"])
def toggle_faculty_hod(user_id):
    user = db.session.get(User, user_id)
    if user is None or user.role not in (UserRole.FACULTY, UserRole.HOD):
        return api_error("admin_hod", "faculty_not_found", "Active faculty user not found", 404)

    currently_hod = (user.role == UserRole.HOD) or bool(getattr(user, "is_hod", False))
    turning_on = not currently_hod
    if turning_on and user.department:
        dept_lower = str(user.department).strip().lower()
        existing_hod = User.query.filter(
            User.id != user.id,
            db.func.lower(User.department) == dept_lower,
            db.or_(User.role == UserRole.HOD, User.is_hod.is_(True)),
        ).first()
        if existing_hod is not None:
            return api_error(
                "admin_hod",
                "hod_already_exists",
                f"{user.department} already has an active HOD ({existing_hod.full_name}). Remove their HOD role first.",
                409,
            )

    if not turning_on and user.role == UserRole.HOD:
        user.role = UserRole.FACULTY
    user.is_hod = turning_on
    db.session.commit()
    return jsonify({"user": user.to_dict()})


def _log_account_deletion(target_type: str, identifier: str, name: str, reason: str):
    db.session.execute(
        text(
            "CREATE TABLE IF NOT EXISTS deletion_audit_logs ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "target_type TEXT NOT NULL, "
            "identifier TEXT NOT NULL, "
            "name TEXT NOT NULL, "
            "reason TEXT NOT NULL, "
            "deleted_by INTEGER, "
            "deleted_at DATETIME DEFAULT CURRENT_TIMESTAMP)"
        )
    )
    db.session.execute(
        text(
            "INSERT INTO deletion_audit_logs (target_type, identifier, name, reason, deleted_by) "
            "VALUES (:t, :i, :n, :r, :u)"
        ),
        {
            "t": target_type,
            "i": identifier,
            "n": name,
            "r": reason,
            "u": getattr(g, "user_id", None),
        },
    )


@api_v1.post("/admin/whitelist/delete")
@require_auth(roles=["ADMIN"])
def delete_whitelist_entry():
    body = request.get_json(silent=True) or {}
    entry_id = body.get("id")
    reason = str(body.get("reason") or "").strip()
    if not entry_id:
        return api_error("whitelist", "missing_id", "Whitelist entry id is required")
    if len(reason) < 3:
        return api_error("whitelist", "missing_reason", "Please provide a reason for deleting this account")
    row = db.session.get(InstitutionWhitelist, int(entry_id))
    if row is None:
        return api_error("whitelist", "not_found", "Whitelist entry not found", 404)

    email_lower = str(row.email or "").strip().lower()
    user = User.query.filter(db.func.lower(User.email) == email_lower).first()
    if user is not None:
        FacultyProfile.query.filter_by(user_id=user.id).delete()
        db.session.delete(user)

    _log_account_deletion("FACULTY", row.employee_id, row.name, reason)
    db.session.delete(row)
    db.session.commit()
    return jsonify({"deleted_id": entry_id, "email": row.email, "reason": reason})


@api_v1.post("/admin/directory/delete")
@require_auth(roles=["ADMIN"])
def delete_directory_entry():
    body = request.get_json(silent=True) or {}
    entry_id = body.get("id")
    reason = str(body.get("reason") or "").strip()
    if not entry_id:
        return api_error("directory", "missing_id", "Directory entry id is required")
    if len(reason) < 3:
        return api_error("directory", "missing_reason", "Please provide a reason for deleting this account")
    row = db.session.get(DirectoryEntry, int(entry_id))
    if row is None:
        return api_error("directory", "not_found", "Student directory entry not found", 404)

    email_lower = str(row.university_email or "").strip().lower()
    user = None
    if row.claimed_by:
        user = db.session.get(User, row.claimed_by)
    if user is None and email_lower:
        user = User.query.filter(db.func.lower(User.email) == email_lower).first()

    if user is not None:
        StudentProfile.query.filter_by(user_id=user.id).delete()
        db.session.delete(user)

    _log_account_deletion("STUDENT", row.roll_number, row.full_name, reason)
    db.session.delete(row)
    db.session.commit()
    return jsonify({"deleted_id": entry_id, "roll_number": row.roll_number, "reason": reason})


@api_v1.post("/admin/whitelist/update")
@require_auth(roles=["ADMIN"])
def update_whitelist_entry():
    body = request.get_json(silent=True) or {}
    entry_id = body.get("id")
    if not entry_id:
        return api_error("whitelist", "missing_id", "Whitelist entry id is required")
    row = db.session.get(InstitutionWhitelist, int(entry_id))
    if row is None:
        return api_error("whitelist", "not_found", "Whitelist entry not found", 404)

    employee_id = str(body.get("employee_id") or row.employee_id).strip()
    department = str(body.get("department") or row.department).strip()
    name = str(body.get("name") or row.name).strip()
    email = str(body.get("email") or row.email).strip().lower()
    if not all([employee_id, department, name, email]):
        return api_error("whitelist", "missing_fields", "All fields are required")

    dup = InstitutionWhitelist.query.filter(
        InstitutionWhitelist.id != row.id,
        (InstitutionWhitelist.employee_id == employee_id) | (db.func.lower(InstitutionWhitelist.email) == email),
    ).first()
    if dup is not None:
        return api_error("whitelist", "already_exists", "Another whitelist entry already uses that Employee ID or Email", 409)

    old_email = str(row.email or "").strip().lower()
    row.employee_id = employee_id
    row.department = department
    row.name = name
    row.email = email

    user = User.query.filter(db.func.lower(User.email) == old_email).first()
    if user is not None:
        user.full_name = name
        user.department = department
        user.email = email
        fp = FacultyProfile.query.filter_by(user_id=user.id).first()
        if fp is not None:
            fp.employee_id = employee_id

    db.session.commit()
    return jsonify({
        "entry": {
            "id": row.id,
            "employee_id": row.employee_id,
            "department": row.department,
            "name": row.name,
            "email": row.email,
        }
    })


@api_v1.post("/admin/directory/update")
@require_auth(roles=["ADMIN"])
def update_directory_entry():
    body = request.get_json(silent=True) or {}
    entry_id = body.get("id")
    if not entry_id:
        return api_error("directory", "missing_id", "Directory entry id is required")
    row = db.session.get(DirectoryEntry, int(entry_id))
    if row is None:
        return api_error("directory", "not_found", "Student directory entry not found", 404)

    roll_number = str(body.get("roll_number") or row.roll_number).strip()
    full_name = str(body.get("full_name") or row.full_name).strip()
    university_email = str(body.get("university_email") or row.university_email).strip().lower()
    programme = str(body.get("programme") or row.programme).strip()
    department = str(body.get("department") or row.department).strip()
    section_letter = str(body.get("section_letter") or row.section_letter).strip().upper()
    try:
        batch_year = int(body.get("batch_year") if body.get("batch_year") is not None else row.batch_year)
    except (TypeError, ValueError):
        return api_error("directory", "invalid_batch_year", "batch_year must be a 4-digit year")

    if not all([roll_number, full_name, university_email, programme, department]) or len(section_letter) != 1:
        return api_error("directory", "missing_fields", "All student directory fields are required")

    dup = DirectoryEntry.query.filter(
        DirectoryEntry.id != row.id,
        (DirectoryEntry.roll_number == roll_number) | (db.func.lower(DirectoryEntry.university_email) == university_email),
    ).first()
    if dup is not None:
        return api_error("directory", "already_exists", "Another student already uses that Roll Number or Email", 409)

    old_email = str(row.university_email or "").strip().lower()
    row.roll_number = roll_number
    row.full_name = full_name
    row.university_email = university_email
    row.programme = programme
    row.department = department
    row.batch_year = batch_year
    row.section_letter = section_letter

    user = db.session.get(User, row.claimed_by) if row.claimed_by else User.query.filter(db.func.lower(User.email) == old_email).first()
    if user is not None:
        user.full_name = full_name
        user.department = department
        user.email = university_email
        sp = StudentProfile.query.filter_by(user_id=user.id).first()
        if sp is not None:
            sp.roll_number = roll_number
            sp.programme = programme
            sp.batch_year = batch_year
            sp.section_letter = section_letter

    db.session.commit()
    return jsonify({"entry": row.to_dict()})


@api_v1.get("/admin/pending-otps")
@require_auth(roles=["ADMIN"])
def list_pending_otps():
    return jsonify({"otps": _pending_otp_map()})


@api_v1.post("/admin/whitelist/bulk-activate")
@require_auth(roles=["ADMIN"])
def bulk_activate_whitelist():
    body = request.get_json(silent=True) or {}
    ids = body.get("ids") or []
    password = str(body.get("password") or "")
    if not isinstance(ids, list) or not ids:
        return api_error("whitelist", "missing_ids", "Select at least one pending faculty entry")
    if len(password) < 8:
        return api_error("whitelist", "weak_password", "Password must be at least 8 characters")

    already = []
    targets = []
    for raw_id in ids:
        wl = db.session.get(InstitutionWhitelist, int(raw_id))
        if wl is None:
            continue
        email = str(wl.email or "").strip().lower()
        if User.query.filter(db.func.lower(User.email) == email).first():
            already.append(f"{wl.name} ({wl.employee_id})")
        else:
            targets.append((wl, email))
    if already:
        return api_error(
            "whitelist",
            "already_activated",
            f"Already verified/activated: {', '.join(already)}. Uncheck them before activating.",
            409,
        )

    pw_hash = hash_password(password)
    activated = 0
    skipped = 0
    for wl, email in targets:
        user = User(
            role=UserRole.FACULTY,
            email=email,
            password_hash=pw_hash,
            full_name=wl.name,
            department=wl.department,
            is_active=True,
        )
        db.session.add(user)
        db.session.flush()
        db.session.add(FacultyProfile(user_id=user.id, employee_id=wl.employee_id))
        activated += 1

    db.session.commit()
    return jsonify({"activated": activated, "skipped": skipped})


@api_v1.post("/admin/directory/bulk-activate")
@require_auth(roles=["ADMIN"])
def bulk_activate_directory():
    body = request.get_json(silent=True) or {}
    ids = body.get("ids") or []
    password = str(body.get("password") or "")
    if not isinstance(ids, list) or not ids:
        return api_error("directory", "missing_ids", "Select at least one pending student")
    if len(password) < 8:
        return api_error("directory", "weak_password", "Password must be at least 8 characters")

    already = []
    targets = []
    for raw_id in ids:
        de = db.session.get(DirectoryEntry, int(raw_id))
        if de is None:
            continue
        email = str(de.university_email or "").strip().lower()
        if de.claimed_by or User.query.filter(db.func.lower(User.email) == email).first():
            already.append(f"{de.full_name} ({de.roll_number})")
        else:
            targets.append((de, email))
    if already:
        return api_error(
            "directory",
            "already_activated",
            f"Already verified/activated: {', '.join(already)}. Uncheck them before activating.",
            409,
        )

    pw_hash = hash_password(password)
    activated = 0
    skipped = 0
    for de, email in targets:
        user = User(
            role=UserRole.STUDENT,
            email=email,
            password_hash=pw_hash,
            full_name=de.full_name,
            department=de.department,
            is_active=True,
        )
        db.session.add(user)
        db.session.flush()
        db.session.add(
            StudentProfile(
                user_id=user.id,
                roll_number=de.roll_number,
                batch=str(de.batch_year),
            )
        )
        de.claimed_by = user.id
        sec = Section.query.filter_by(programme=de.programme, batch_year=de.batch_year, letter=de.section_letter).first()
        if sec is None:
            sec = Section(programme=de.programme, batch_year=de.batch_year, letter=de.section_letter, department=de.department)
            db.session.add(sec)
            db.session.flush()
        if db.session.get(StudentSection, user.id) is None:
            db.session.add(StudentSection(user_id=user.id, section_id=sec.id))
        activated += 1

    db.session.commit()
    return jsonify({"activated": activated, "skipped": skipped})


@api_v1.post("/admin/whitelist/bulk-delete")
@require_auth(roles=["ADMIN"])
def bulk_delete_whitelist():
    body = request.get_json(silent=True) or {}
    ids = body.get("ids") or []
    reason = str(body.get("reason") or "").strip()
    if not isinstance(ids, list) or not ids:
        return api_error("whitelist", "missing_ids", "Select at least one faculty entry to delete")
    if len(reason) < 3:
        return api_error("whitelist", "missing_reason", "Please provide a reason for deleting these accounts")

    deleted = 0
    for raw_id in ids:
        row = db.session.get(InstitutionWhitelist, int(raw_id))
        if row is None:
            continue
        email_lower = str(row.email or "").strip().lower()
        user = User.query.filter(db.func.lower(User.email) == email_lower).first()
        if user is not None:
            FacultyProfile.query.filter_by(user_id=user.id).delete()
            db.session.delete(user)
        _log_account_deletion("FACULTY", row.employee_id, row.name, reason)
        db.session.delete(row)
        deleted += 1

    db.session.commit()
    return jsonify({"deleted": deleted, "reason": reason})


@api_v1.post("/admin/directory/bulk-delete")
@require_auth(roles=["ADMIN"])
def bulk_delete_directory():
    body = request.get_json(silent=True) or {}
    ids = body.get("ids") or []
    reason = str(body.get("reason") or "").strip()
    if not isinstance(ids, list) or not ids:
        return api_error("directory", "missing_ids", "Select at least one student entry to delete")
    if len(reason) < 3:
        return api_error("directory", "missing_reason", "Please provide a reason for deleting these accounts")

    deleted = 0
    for raw_id in ids:
        row = db.session.get(DirectoryEntry, int(raw_id))
        if row is None:
            continue
        email_lower = str(row.university_email or "").strip().lower()
        user = db.session.get(User, row.claimed_by) if row.claimed_by else User.query.filter(db.func.lower(User.email) == email_lower).first()
        if user is not None:
            StudentProfile.query.filter_by(user_id=user.id).delete()
            db.session.delete(user)
        _log_account_deletion("STUDENT", row.roll_number, row.full_name, reason)
        db.session.delete(row)
        deleted += 1

    db.session.commit()
    return jsonify({"deleted": deleted, "reason": reason})
