"""Authentication endpoints (Stage 0 Foundation).

- POST /api/v1/auth/register/hod     - registers an HOD against the institutional whitelist
- POST /api/v1/auth/register/faculty - registers a faculty member (domain + employee_id uniqueness)
- POST /api/v1/auth/register/student - legacy registration, explicit opt-in only
- POST /api/v1/auth/register/student/start, /verify - directory-gated registration
- GET  /api/v1/auth/register/student/dev-code/<roll> - explicit dev opt-in only
- POST /api/v1/auth/login            - logs in with email + password, issues an 8-hour JWT
- GET  /api/v1/auth/me               - returns the current user profile (requires JWT)

Every successful registration pins a non-sensitive profile document to IPFS
(Phase 1.6, decision D7) and stores its CID in ``profile_cid`` - on the role
profile for faculty and students, on the User row for an HOD (no profile
row exists). A pin failure never fails the registration: the CID stays null
and ``backfill_profile_cids.py`` fills it in later.
"""

import time

import jwt
import os
import secrets
import smtplib
from datetime import datetime, timedelta
from email.message import EmailMessage
from flask import current_app, g, jsonify, request
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from ..extensions import db
from ..models import (
    DirectoryEntry,
    FacultyProfile,
    InstitutionWhitelist,
    Section,
    StudentProfile,
    StudentSection,
    User,
    UserRole,
)
from ..services import profile_metadata, registration_code
from ..services.auth import hash_password, require_auth, verify_password
from . import api_v1
from .errors import api_error


def _validate_institution_email(email: str) -> tuple[bool, str]:
    """Validate that the email address ends with the expected institutional domain."""
    domain = current_app.config.get("INSTITUTION_EMAIL_DOMAIN", "gcu.edu.pk").strip().lower()
    if "@" not in email:
        return False, domain
    _, email_domain = email.rsplit("@", 1)
    email_domain = email_domain.lower()
    if email_domain == domain or email_domain.endswith("." + domain):
        return True, domain
    return False, domain


def _store_profile_cid(user: User, profile, document: dict) -> str | None:
    """Pin ``document`` and persist the CID; None when IPFS or the write fails.

    The account row is already committed, so neither an unreachable IPFS nor a
    failed CID write may fail the registration - both leave ``profile_cid``
    null for ``backfill_profile_cids.py`` to pick up.
    """
    cid = profile_metadata.pin(user, document)
    if cid is None:
        return None

    # Faculty / students keep the CID on their profile row; an HOD has none.
    target = profile if profile is not None else user
    target.profile_cid = cid
    try:
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        current_app.logger.warning(
            "profile CID %s could not be stored for user %s", cid, user.id
        )
        return None
    return cid


@api_v1.post("/auth/register/hod")
def register_hod():
    """Register an HOD user after auto-verifying against InstitutionWhitelist.

    Accepts:
        employee_id (str): Official employee ID
        department (str): Academic department name
        full_name (str): Full name of the HOD
        email (str): Institutional email address
        password (str): Plain text password to hash

    Returns:
        201: {"message": str, "user": dict, "verified": bool, "profile_cid": str | None}
        400: Missing or invalid request fields
        403: Not on institutional whitelist ({check: "whitelist", error: "not_whitelisted"})
        409: User already registered
    """
    body = request.get_json(silent=True) or {}
    employee_id = str(body.get("employee_id") or "").strip()
    department = str(body.get("department") or "").strip()
    full_name = str(body.get("full_name") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")

    if not employee_id or not department or not full_name or not email or not password:
        return api_error(
            "request",
            "missing_fields",
            "employee_id, department, full_name, email, and password are required",
            status=400,
        )

    # 1. Lookup against InstitutionWhitelist
    whitelist_entry = InstitutionWhitelist.query.filter_by(
        employee_id=employee_id, email=email
    ).first()
    if not whitelist_entry:
        return api_error(
            "whitelist",
            "not_whitelisted",
            "employee_id and email do not match any institutional whitelist record",
            status=403,
        )

    # 2. Check if user with this email is already registered
    if User.query.filter_by(email=email).first():
        return api_error(
            "user",
            "email_already_registered",
            f"A user with email '{email}' is already registered",
            status=409,
        )

    # 3. Hash password with Argon2id and create User(role=HOD)
    user = User(
        role=UserRole.HOD,
        email=email,
        password_hash=hash_password(password),
        full_name=full_name,
        department=department,
        is_active=True,
    )
    db.session.add(user)
    db.session.commit()

    # 4. Pin the non-sensitive profile metadata (D7); an HOD has no profile row.
    profile_cid = _store_profile_cid(
        user, None, profile_metadata.build_document(user, employee_id=employee_id)
    )

    return (
        jsonify(
            {
                "message": "HOD registered and auto-verified successfully",
                "user": user.to_dict(),
                "verified": True,
                "profile_cid": profile_cid,
            }
        ),
        201,
    )


@api_v1.post("/auth/register/faculty")
def register_faculty():
    """Register a faculty member with institutional domain and employee ID checks.

    Accepts:
        employee_id (str): Unique employee ID
        full_name (str): Full name of the faculty member
        department (str): Academic department name
        email (str): Institutional email address
        password (str): Plain text password to hash

    Returns:
        201: {"message": str, "user": dict, "profile": dict, "profile_cid": str | None}
        400: Missing fields or invalid institutional email domain
        409: Email or employee_id already registered
    """
    body = request.get_json(silent=True) or {}
    employee_id = str(body.get("employee_id") or "").strip()
    full_name = str(body.get("full_name") or "").strip()
    department = str(body.get("department") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")

    if not employee_id or not full_name or not department or not email or not password:
        return api_error(
            "request",
            "missing_fields",
            "employee_id, full_name, department, email, and password are required",
            status=400,
        )

    # 1. Validate email domain against INSTITUTION_EMAIL_DOMAIN
    valid_domain, expected_domain = _validate_institution_email(email)
    if not valid_domain:
        return api_error(
            "email",
            "invalid_email_domain",
            f"Email must belong to institutional domain '@{expected_domain}'",
            status=400,
        )

    # 2. Check uniqueness of employee_id
    if FacultyProfile.query.filter_by(employee_id=employee_id).first():
        return api_error(
            "faculty",
            "employee_id_already_registered",
            f"Faculty member with employee ID '{employee_id}' is already registered",
            status=409,
        )

    # 3. Check uniqueness of email
    if User.query.filter_by(email=email).first():
        return api_error(
            "user",
            "email_already_registered",
            f"A user with email '{email}' is already registered",
            status=409,
        )

    # 4. Hash password and create User + FacultyProfile
    user = User(
        role=UserRole.FACULTY,
        email=email,
        password_hash=hash_password(password),
        full_name=full_name,
        department=department,
        is_active=True,
    )
    db.session.add(user)
    db.session.flush()

    faculty_profile = FacultyProfile(
        user_id=user.id,
        employee_id=employee_id,
    )
    db.session.add(faculty_profile)
    db.session.commit()

    # 5. Pin the non-sensitive profile metadata (D7).
    profile_cid = _store_profile_cid(
        user, faculty_profile, profile_metadata.build_document(user, employee_id=employee_id)
    )

    return (
        jsonify(
            {
                "message": "Faculty registered successfully",
                "user": user.to_dict(),
                "profile": faculty_profile.to_dict(),
                "profile_cid": profile_cid,
            }
        ),
        201,
    )


@api_v1.post("/auth/register/student")
def register_student():
    """Register a student with institutional domain and roll number checks.

    Accepts:
        full_name (str): Full name of the student
        roll_number (str): Unique roll number
        batch (str): Academic batch (e.g., '2022-2026')
        department (str): Academic department name
        email (str): Institutional email address
        password (str): Plain text password to hash

    Returns:
        201: {"message": str, "user": dict, "profile": dict, "profile_cid": str | None}
        400: Missing fields or invalid institutional email domain
        409: Email or roll_number already registered
    """
    if not current_app.config.get("GRANDFATHER_OPEN_REGISTRATION", False):
        return api_error("directory", "open_registration_disabled", "use directory registration start and verify", 403)
    current_app.logger.warning("Legacy open student registration used (GRANDFATHER_OPEN_REGISTRATION)")
    body = request.get_json(silent=True) or {}
    full_name = str(body.get("full_name") or "").strip()
    roll_number = str(body.get("roll_number") or "").strip()
    batch = str(body.get("batch") or "").strip()
    department = str(body.get("department") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")

    if not full_name or not roll_number or not batch or not department or not email or not password:
        return api_error(
            "request",
            "missing_fields",
            "full_name, roll_number, batch, department, email, and password are required",
            status=400,
        )

    # 1. Validate email domain against INSTITUTION_EMAIL_DOMAIN
    valid_domain, expected_domain = _validate_institution_email(email)
    if not valid_domain:
        return api_error(
            "email",
            "invalid_email_domain",
            f"Email must belong to institutional domain '@{expected_domain}'",
            status=400,
        )

    # 2. Check uniqueness of roll_number
    if StudentProfile.query.filter_by(roll_number=roll_number).first():
        return api_error(
            "student",
            "roll_number_already_registered",
            f"Student with roll number '{roll_number}' is already registered",
            status=409,
        )

    # 3. Check uniqueness of email
    if User.query.filter_by(email=email).first():
        return api_error(
            "user",
            "email_already_registered",
            f"A user with email '{email}' is already registered",
            status=409,
        )

    # 4. Hash password and create User + StudentProfile
    user = User(
        role=UserRole.STUDENT,
        email=email,
        password_hash=hash_password(password),
        full_name=full_name,
        department=department,
        is_active=True,
    )
    db.session.add(user)
    db.session.flush()

    student_profile = StudentProfile(
        user_id=user.id,
        roll_number=roll_number,
        batch=batch,
    )
    db.session.add(student_profile)
    db.session.commit()

    # 5. Pin the non-sensitive profile metadata (D7).
    profile_cid = _store_profile_cid(
        user,
        student_profile,
        profile_metadata.build_document(user, roll_number=roll_number, batch=batch),
    )

    return (
        jsonify(
            {
                "message": "Student registered successfully",
                "user": user.to_dict(),
                "profile": student_profile.to_dict(),
                "profile_cid": profile_cid,
            }
        ),
        201,
    )


LOGIN_TOKEN_EXPIRY_HOURS = 8


def _student_section(user):
    if user.role != UserRole.STUDENT:
        return None
    membership = db.session.get(StudentSection, user.id)
    if membership is None:
        return None
    section = membership.section
    return {"id": section.id, "programme": section.programme,
            "batchYear": section.batch_year, "letter": section.letter}


def _login_payload(user, message="Login successful"):
    now = int(time.time())
    claims = {
        "sub": str(user.id), "user_id": user.id,
        "role": user.role.value if hasattr(user.role, "value") else str(user.role),
        "iat": now, "exp": now + LOGIN_TOKEN_EXPIRY_HOURS * 3600,
    }
    result = {"message": message,
              "token": jwt.encode(claims, current_app.config["JWT_SECRET"], algorithm="HS256"),
              "user": user.to_dict(), "expiresIn": LOGIN_TOKEN_EXPIRY_HOURS * 3600}
    if user.role == UserRole.STUDENT:
        result["section"] = _student_section(user)
    return result


@api_v1.post("/auth/login")
def login():
    """Authenticate with email and password, returning an 8-hour JWT.

    Accepts:
        email (str): Registered institutional email
        password (str): Account password

    Returns:
        200: {"message": str, "token": str, "user": dict, "expiresIn": int}
        400: Missing email or password
        401: Invalid credentials (generic for nonexistent email or wrong password)
        403: Account deactivated
    """
    body = request.get_json(silent=True) or {}
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")

    if not email or not password:
        return api_error(
            "request",
            "missing_fields",
            "email and password are required",
            status=400,
        )

    user = User.query.filter_by(email=email).first()
    if not user or not verify_password(password, user.password_hash):
        return api_error(
            "auth",
            "invalid_credentials",
            "Invalid email or password",
            status=401,
        )

    if not user.is_active:
        return api_error(
            "auth",
            "account_disabled",
            "Account is deactivated",
            status=403,
        )

    return jsonify(_login_payload(user)), 200


@api_v1.get("/auth/me")
@require_auth()
def get_current_user():
    """Return profile information of the currently authenticated user.

    Requires:
        Authorization: Bearer <token>

    Returns:
        200: {"user": dict, "profile": dict | None, "profile_cid": str | None}
        401: Missing, invalid, or expired token
        404: User not found in database
    """
    user = db.session.get(User, g.user_id)
    if not user:
        return api_error("auth", "user_not_found", "User account not found", status=404)

    profile_data = None
    if user.role == UserRole.FACULTY and user.faculty_profile:
        profile_data = user.faculty_profile.to_dict()
    elif user.role == UserRole.STUDENT and user.student_profile:
        profile_data = user.student_profile.to_dict()

    # The role profile owns the CID when there is one; otherwise the User row.
    profile_cid = profile_data["profileCid"] if profile_data else user.profile_cid

    return (
        jsonify(
            {
                "user": user.to_dict(),
                "profile": profile_data,
                "profile_cid": profile_cid,
                **({"section": _student_section(user)} if user.role == UserRole.STUDENT else {}),
            }
        ),
        200,
    )


def _directory_request():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValueError("a JSON object is required")
    roll = body.get("roll_number")
    if not isinstance(roll, str) or not roll.strip() or len(roll.strip()) > 64:
        raise ValueError("roll_number must be nonempty text of at most 64 characters")
    return body, roll.strip()


def _directory_claim_error(entry):
    if entry is None:
        return api_error("directory", "directory_row_missing", "roll number is absent from the directory", 404)
    if entry.claimed_by is not None:
        return api_error("directory", "directory_already_claimed", "directory roll is already claimed", 409)
    return None


def _registration_error(exc):
    return api_error(exc.check, exc.code, exc.message, exc.status)


@api_v1.post("/auth/register/student/start")
def register_student_start():
    try:
        _, roll = _directory_request()
    except ValueError as exc:
        return api_error("request", "missing_fields", str(exc), 400)
    try:
        entry = DirectoryEntry.query.filter_by(roll_number=roll).with_for_update().first()
        error = _directory_claim_error(entry)
        if error is not None:
            db.session.rollback()
            return error
        ttl = registration_code.issue(entry)
        db.session.commit()
    except registration_code.RegistrationCodeError as exc:
        db.session.rollback()
        return _registration_error(exc)
    except SQLAlchemyError:
        db.session.rollback()
        return api_error("directory", "database_error", "registration could not be started", 500)
    return jsonify({"message": "Registration code sent to the directory address", "expiresIn": ttl}), 200


@api_v1.post("/auth/register/student/verify")
def register_student_verify():
    try:
        body, roll = _directory_request()
        password = body.get("password")
        if not isinstance(password, str) or not password or len(password) > 1024:
            raise ValueError("password is required and must be at most 1024 characters")
        if "code" not in body:
            raise ValueError("code is required")
    except ValueError as exc:
        return api_error("request", "missing_fields", str(exc), 400)
    try:
        # Serialize claims with imports and other verifiers. Redis consume is
        # atomic too; only one request can create/claim this identity.
        entry = DirectoryEntry.query.filter_by(roll_number=roll).with_for_update().first()
        error = _directory_claim_error(entry)
        if error is not None:
            db.session.rollback()
            return error
        section = Section.query.filter_by(programme=entry.programme, batch_year=entry.batch_year,
                                          letter=entry.section_letter).with_for_update().first()
        if section is None or section.department != entry.department:
            db.session.rollback()
            return api_error("directory", "section_not_found", "directory section is missing or inconsistent", 409)
        if StudentProfile.query.filter_by(roll_number=roll).first():
            db.session.rollback()
            return api_error("student", "roll_number_already_registered", "roll number is already registered", 409)
        if User.query.filter(db.func.lower(User.email) == entry.university_email.lower()).first():
            db.session.rollback()
            return api_error("user", "email_already_registered", "directory email is already registered", 409)
        registration_code.consume(entry, body["code"])
        user = User(role=UserRole.STUDENT, email=entry.university_email.lower(),
                    password_hash=hash_password(password), full_name=entry.full_name,
                    department=entry.department, is_active=True)
        db.session.add(user)
        db.session.flush()
        profile = StudentProfile(user_id=user.id, roll_number=roll,
                                 batch=str(entry.batch_year), programme=entry.programme)
        db.session.add(profile)
        db.session.add(StudentSection(user_id=user.id, section_id=section.id))
        entry.claimed_by = user.id
        db.session.commit()
    except registration_code.RegistrationCodeError as exc:
        db.session.rollback()
        return _registration_error(exc)
    except IntegrityError:
        db.session.rollback()
        return api_error("directory", "master_data_conflict", "registration identity already exists; request a new code if needed", 409)
    except SQLAlchemyError:
        db.session.rollback()
        return api_error("directory", "database_error", "registration failed; request a new code", 500)
    _store_profile_cid(user, profile, profile_metadata.build_document(user, roll_number=roll, batch=profile.batch))
    return jsonify(_login_payload(user, "Student registered successfully")), 201


@api_v1.get("/auth/register/student/dev-code/<roll_number>")
def register_student_dev_code(roll_number):
    # Intentionally public only behind this explicit DEVELOPMENT opt-in.
    current_app.logger.warning("Student dev-code endpoint used roll=%s enabled=%s",
                               roll_number, current_app.config.get("ALLOW_DEV_CODE_ENDPOINT", False))
    if not current_app.config.get("ALLOW_DEV_CODE_ENDPOINT", False):
        return api_error("auth", "dev_code_endpoint_disabled", "development code endpoint is disabled", 404)
    entry = DirectoryEntry.query.filter_by(roll_number=roll_number).first()
    error = _directory_claim_error(entry)
    if error is not None:
        return error
    try:
        code = registration_code.dev_code(entry)
    except registration_code.RegistrationCodeError as exc:
        return _registration_error(exc)
    if code is None:
        return api_error("registration", "code_expired", "no current code in this development worker", 401)
    return jsonify({"code": code})


def _ensure_otp_table():
    db.session.execute(
        text(
            "CREATE TABLE IF NOT EXISTS registration_otps ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            "role TEXT NOT NULL, "
            "identifier TEXT NOT NULL, "
            "email TEXT NOT NULL, "
            "otp_code TEXT NOT NULL, "
            "expires_at DATETIME NOT NULL, "
            "last_sent_at DATETIME NOT NULL, "
            "used INTEGER NOT NULL DEFAULT 0)"
        )
    )
    db.session.commit()


def _send_otp_email(to_email: str, full_name: str, otp_code: str) -> bool:
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASS", "").strip()
    if not smtp_user or not smtp_pass:
        return False
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    msg = EmailMessage()
    msg["Subject"] = "EduLedger Account Activation OTP"
    msg["From"] = smtp_user
    msg["To"] = to_email
    msg.set_content(
        f"Hello {full_name},\n\n"
        f"Your EduLedger verification OTP is: {otp_code}\n\n"
        "This code will expire in 10 minutes and can only be used once.\n"
        "If you did not request this, please ignore this email.\n"
    )
    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.send_message(msg)
    return True


@api_v1.post("/auth/otp/request")
def request_registration_otp():
    """Step 1: Verify Email + Employee/Student ID against Admin records and issue a 10-min OTP."""
    _ensure_otp_table()
    body = request.get_json(silent=True) or {}
    role = str(body.get("role") or "").strip().lower()
    identifier = str(body.get("identifier") or "").strip()
    email = str(body.get("email") or "").strip().lower()

    if role not in ("hod", "faculty", "student") or not identifier or not email:
        return api_error("otp", "missing_fields", "role, ID, and official email are required", status=400)

    if User.query.filter(db.func.lower(User.email) == email).first():
        return api_error("otp", "already_registered", "This email is already registered. Please sign in.", status=409)

    record_info = None
    if role in ("hod", "faculty"):
        wl = InstitutionWhitelist.query.filter(
            db.func.lower(InstitutionWhitelist.employee_id) == identifier.lower(),
            db.func.lower(InstitutionWhitelist.email) == email,
        ).first()
        if not wl:
            return api_error(
                "otp",
                "not_found",
                "Employee ID and email do not match any Faculty Whitelist record.",
                status=403,
            )
        record_info = {
            "identifier": wl.employee_id,
            "full_name": wl.name,
            "department": wl.department,
            "email": wl.email,
        }
    else:
        de = DirectoryEntry.query.filter(
            db.func.lower(DirectoryEntry.roll_number) == identifier.lower(),
            db.func.lower(DirectoryEntry.university_email) == email,
        ).first()
        if not de:
            return api_error(
                "otp",
                "not_found",
                "Student ID and email do not match any Student Directory record.",
                status=403,
            )
        if de.claimed_by:
            return api_error("otp", "already_registered", "This student account is already activated. Please sign in.", status=409)
        record_info = {
            "identifier": de.roll_number,
            "full_name": de.full_name,
            "department": de.department,
            "programme": de.programme,
            "batch_year": de.batch_year,
            "section_letter": de.section_letter,
            "email": de.university_email,
        }

    now = datetime.utcnow()
    recent = db.session.execute(
        text(
            "SELECT last_sent_at FROM registration_otps "
            "WHERE lower(email) = :e AND used = 0 ORDER BY id DESC LIMIT 1"
        ),
        {"e": email},
    ).fetchone()
    if recent and recent[0]:
        try:
            last_dt = datetime.fromisoformat(str(recent[0]))
            if (now - last_dt).total_seconds() < 60:
                wait_sec = int(60 - (now - last_dt).total_seconds())
                return api_error(
                    "otp",
                    "rate_limited",
                    f"Please wait {max(1, wait_sec)} seconds before requesting another OTP.",
                    status=429,
                )
        except ValueError:
            pass

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = (now + timedelta(minutes=10)).isoformat()
    db.session.execute(
        text(
            "INSERT INTO registration_otps (role, identifier, email, otp_code, expires_at, last_sent_at, used) "
            "VALUES (:r, :i, :e, :c, :exp, :sent, 0)"
        ),
        {
            "r": role,
            "i": record_info["identifier"],
            "e": email,
            "c": otp_code,
            "exp": expires_at,
            "sent": now.isoformat(),
        },
    )
    db.session.commit()

    email_sent = False
    try:
        email_sent = _send_otp_email(email, record_info["full_name"], otp_code)
    except Exception:
        email_sent = False

    return jsonify({
        "message": (
            f"A 6-digit OTP has been sent to {email}."
            if email_sent
            else "OTP generated! (Email SMTP not configured — ask Admin to check Pending OTP in Admin Panel)."
        ),
        "email_sent": email_sent,
        "expires_in_minutes": 10,
        "record": record_info,
    })


@api_v1.post("/auth/otp/verify-register")
def verify_otp_and_register():
    """Step 2: Verify 6-digit OTP and activate User from Admin Whitelist/Directory."""
    _ensure_otp_table()
    body = request.get_json(silent=True) or {}
    role = str(body.get("role") or "").strip().lower()
    identifier = str(body.get("identifier") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    otp = str(body.get("otp") or "").strip()
    password = str(body.get("password") or "")

    if role not in ("hod", "faculty", "student") or not identifier or not email or not otp or not password:
        return api_error("otp", "missing_fields", "All fields including OTP and password are required", status=400)
    if len(password) < 8:
        return api_error("otp", "weak_password", "Password must be at least 8 characters", status=400)

    row = db.session.execute(
        text(
            "SELECT id, otp_code, expires_at FROM registration_otps "
            "WHERE lower(email) = :e AND lower(identifier) = :i AND role = :r AND used = 0 "
            "ORDER BY id DESC LIMIT 1"
        ),
        {"e": email, "i": identifier.lower(), "r": role},
    ).fetchone()
    if not row:
        return api_error("otp", "no_active_otp", "No active OTP found. Please request a new OTP.", status=400)

    otp_id, expected_code, expires_raw = row
    try:
        if datetime.utcnow() > datetime.fromisoformat(str(expires_raw)):
            return api_error("otp", "otp_expired", "OTP has expired. Please request a new OTP.", status=400)
    except ValueError:
        pass

    if otp != str(expected_code):
        return api_error("otp", "invalid_otp", "Incorrect OTP. Please check and try again.", status=400)

    if User.query.filter(db.func.lower(User.email) == email).first():
        return api_error("otp", "already_registered", "Account is already registered. Please sign in.", status=409)

    if role in ("hod", "faculty"):
        wl = InstitutionWhitelist.query.filter(
            db.func.lower(InstitutionWhitelist.employee_id) == identifier.lower(),
            db.func.lower(InstitutionWhitelist.email) == email,
        ).first()
        if not wl:
            return api_error("otp", "not_found", "Whitelist record no longer exists.", status=403)
        user_role = UserRole.HOD if role == "hod" else UserRole.FACULTY
        if user_role == UserRole.HOD and wl.department:
            dept_lower = str(wl.department).strip().lower()
            existing_hod = User.query.filter(
                db.func.lower(User.department) == dept_lower,
                db.or_(User.role == UserRole.HOD, User.is_hod.is_(True)),
            ).first()
            if existing_hod is not None:
                return api_error(
                    "otp",
                    "hod_already_exists",
                    f"{wl.department} already has an active HOD ({existing_hod.full_name}).",
                    status=409,
                )
        user = User(
            role=user_role,
            email=email,
            password_hash=hash_password(password),
            full_name=wl.name,
            department=wl.department,
            is_active=True,
        )
        db.session.add(user)
        db.session.flush()
        profile = None
        if user_role == UserRole.FACULTY:
            profile = FacultyProfile(user_id=user.id, employee_id=wl.employee_id)
            db.session.add(profile)
        db.session.execute(text("UPDATE registration_otps SET used = 1 WHERE id = :id"), {"id": otp_id})
        db.session.commit()
        profile_cid = _store_profile_cid(user, profile, profile_metadata.build_document(user, employee_id=wl.employee_id))
        return jsonify({
            "message": f"{user_role.value} account activated successfully",
            "user": user.to_dict(),
            "profile_cid": profile_cid,
        }), 201
    else:
        de = DirectoryEntry.query.filter(
            db.func.lower(DirectoryEntry.roll_number) == identifier.lower(),
            db.func.lower(DirectoryEntry.university_email) == email,
        ).first()
        if not de:
            return api_error("otp", "not_found", "Student directory record no longer exists.", status=403)
        user = User(
            role=UserRole.STUDENT,
            email=email,
            password_hash=hash_password(password),
            full_name=de.full_name,
            department=de.department,
            is_active=True,
        )
        db.session.add(user)
        db.session.flush()
        sp = StudentProfile(
            user_id=user.id,
            roll_number=de.roll_number,
            batch=str(de.batch_year),
        )
        db.session.add(sp)
        de.claimed_by = user.id
        db.session.execute(text("UPDATE registration_otps SET used = 1 WHERE id = :id"), {"id": otp_id})
        db.session.commit()
        profile_cid = _store_profile_cid(user, sp, profile_metadata.build_document(user, roll_number=de.roll_number))
        return jsonify({
            "message": "Student account activated successfully",
            "user": user.to_dict(),
            "profile_cid": profile_cid,
        }), 201
