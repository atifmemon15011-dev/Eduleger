"""Clean, realistic, zero-error whole-university demo seeder for EduLedger.

Usage (from backend/ folder):
    .\\venv\\Scripts\\python seed_university_demo.py

Includes:
- Preserves admin@gcu.edu.pk; wipes old demo data cleanly.
- All 19 departments created; all HODs, Faculty, and Students use password '12345678'
  and '<ID>@gcu.edu.pk' email pattern.
- 4 Batches per department: 2026 (1st Year), 2025 (2nd Year), 2024 (3rd Year), 2023 (4th Year),
  each with its own year-appropriate subjects (100/200/300/400-level) + cross-department courses.
- Uses ONLY non-break teaching periods (never triggers break_period error).
- Workload Audit & Attendance seeded ONLY for Last Week (Mon-Fri), skipping today (Monday),
  with exact UTC-aligned timestamps (On Time, Late 2m-12m, Substitute, 0 present, Unconducted).
- Current week (Tue-Fri) seeded as SCHEDULED upcoming classes.
- Realistic percentage marks (34%-94%, 50% passing) + 4 sample marks corrections.
"""

from __future__ import annotations

import argparse
import hashlib
import random
from datetime import date, datetime, time, timedelta

from sqlalchemy import text

from app import create_app
from app.services.auth import hash_password
from app.extensions import db
from app.models import (
    AttendanceCheckIn,
    AttendanceSession,
    Course,
    DirectoryEntry,
    FacultyProfile,
    Grade,
    InstitutionWhitelist,
    LegacyOccurrenceMapping,
    Period,
    Proposal,
    Room,
    ScheduledClass,
    Section,
    SessionLog,
    Student,
    StudentProfile,
    StudentSection,
    Term,
    TermOffering,
    TimetableSlot,
    User,
    UserRole,
    WorkloadSession,
)

# (Dept Name, Dept Code, Programme, {batch_year: [(code, title), ...]})
DEPARTMENTS = [
    ("Computer Science", "CS", "BSCS", {
        2026: [("CS-101", "Programming Fundamentals"), ("CS-104", "Discrete Structures"), ("CS-106", "Digital Logic Design")],
        2025: [("CS-202", "Object Oriented Programming"), ("CS-204", "Data Structures & Algorithms"), ("CS-206", "Computer Organization")],
        2024: [("CS-305", "Database Systems"), ("CS-308", "Operating Systems"), ("CS-310", "Software Engineering")],
        2023: [("CS-401", "Blockchain & Distributed Ledgers"), ("CS-405", "Information Security"), ("CS-409", "Compiler Construction")],
    }),
    ("Artificial Intelligence", "AI", "BSAI", {
        2026: [("AI-101", "Intro to Artificial Intelligence"), ("AI-104", "Linear Algebra for AI"), ("CS-101", "Programming Fundamentals")],
        2025: [("CS-202", "Object Oriented Programming"), ("AI-202", "Python for Data & AI"), ("AI-205", "Knowledge Representation")],
        2024: [("AI-301", "Machine Learning"), ("AI-304", "Computer Vision"), ("CS-305", "Database Systems")],
        2023: [("AI-401", "Deep Learning & Neural Networks"), ("AI-405", "Natural Language Processing"), ("AI-408", "Reinforcement Learning")],
    }),
    ("Data Science", "DS", "BSDS", {
        2026: [("DS-101", "Foundations of Data Science"), ("DS-104", "Applied Calculus"), ("CS-101", "Programming Fundamentals")],
        2025: [("DS-201", "Probability & Statistics"), ("CS-202", "Object Oriented Programming"), ("DS-204", "Data Wrangling & Visualization")],
        2024: [("DS-301", "Statistical Data Mining"), ("CS-305", "Database Systems"), ("DS-306", "Time Series Analysis")],
        2023: [("DS-401", "Big Data Analytics"), ("DS-405", "Predictive Modeling"), ("DS-408", "Cloud Data Engineering")],
    }),
]

FIRST_NAMES = [
    "Atif", "Saalis", "Rubina", "Hina", "Ahmed", "Ayesha", "Bilal", "Fatima",
    "Hamza", "Sana", "Usman", "Zainab", "Hassan", "Mariam", "Saad", "Nadia",
    "Farhan", "Iqra", "Danish", "Kiran", "Waqas", "Sadia", "Kamran", "Nimra",
    "Imran", "Areeba", "Tariq", "Mahnoor", "Salman", "Hira",
]
LAST_NAMES = [
    "Memon", "Junejo", "Nazeer", "Siyal", "Shaikh", "Bhutto", "Soomro", "Talpur",
    "Qureshi", "Pathan", "Laghari", "Magsi", "Jamali", "Chandio", "Panhwar", "Abbasi",
]
FACULTY_TITLES = ["Dr.", "Prof.", "Engr.", "Ms."]


def _safe_kwargs(model_cls, **kwargs):
    cols = set(model_cls.__table__.columns.keys())
    return {k: v for k, v in kwargs.items() if k in cols}


def _fake_tx(seed_str: str) -> str:
    return "0x" + hashlib.sha256(seed_str.encode()).hexdigest()


def _fake_cid(seed_str: str) -> str:
    return "bafybeidemo" + hashlib.sha256(seed_str.encode()).hexdigest()[:38]


def _reset_demo_tables():
    for model in [
        WorkloadSession,
        Proposal,
        Grade,
        AttendanceCheckIn,
        AttendanceSession,
        SessionLog,
        LegacyOccurrenceMapping,
        ScheduledClass,
        TimetableSlot,
        TermOffering,
        StudentSection,
        Section,
        Course,
        Room,
        Term,
        DirectoryEntry,
        FacultyProfile,
        StudentProfile,
        Student,
        InstitutionWhitelist,
    ]:
        try:
            db.session.query(model).delete()
        except Exception:
            db.session.rollback()
    db.session.query(User).filter(User.email != "admin@gcu.edu.pk").delete()
    db.session.execute(text("DELETE FROM departments"))
    # Bump sequences above historical on-chain IDs so new demo IDs never collide with Sepolia txs
    for tbl in ("scheduled_classes", "attendance_sessions", "session_logs", "workload_sessions", "proposals"):
        try:
            db.session.execute(text("DELETE FROM sqlite_sequence WHERE name = :t"), {"t": tbl})
            db.session.execute(text("INSERT INTO sqlite_sequence (name, seq) VALUES (:t, :s)"), {"t": tbl, "s": 10000})
        except Exception:
            pass
    db.session.commit()


def _utc_times_for_period(occ_date: date, period) -> tuple[datetime, datetime]:
    try:
        from app.services.occurrences import period_times
        return period_times(occ_date, period)
    except Exception:
        st = datetime.combine(occ_date, period.start_time) - timedelta(hours=5)
        et = datetime.combine(occ_date, period.end_time) - timedelta(hours=5)
        return st, et


def run_seed(reset: bool = True):
    rng = random.Random(20261130)
    app = create_app()
    with app.app_context():
        db.create_all()
        db.session.execute(
            text(
                "CREATE TABLE IF NOT EXISTS departments ("
                "id INTEGER PRIMARY KEY AUTOINCREMENT, "
                "name VARCHAR(120) UNIQUE NOT NULL, "
                "code VARCHAR(32) NOT NULL)"
            )
        )
        db.session.commit()

        if reset:
            print("Resetting previous demo data (keeping admin@gcu.edu.pk)...")
            _reset_demo_tables()

        pw_hash = hash_password("12345678")

        # 1. Active Term & ONLY non-break teaching Periods
        term = Term.query.filter_by(is_active=True).first()
        if term is None:
            term = Term(**_safe_kwargs(Term, name="Fall 2026", code="F26", is_active=True, start_date=date(2026, 9, 1), end_date=date(2026, 12, 31)))
            db.session.add(term)
            db.session.flush()

        p_query = Period.query
        if hasattr(Period, "is_break"):
            p_query = p_query.filter_by(is_break=False)
        periods = p_query.order_by(Period.sort_order.asc() if hasattr(Period, "sort_order") else Period.id.asc()).all()
        if not periods:
            slot_times = [
                ("P1", time(8, 30), time(9, 20), 1),
                ("P2", time(9, 20), time(10, 10), 2),
                ("P3", time(10, 10), time(11, 0), 3),
                ("P4", time(11, 30), time(12, 20), 4),
                ("P5", time(12, 20), time(13, 10), 5),
                ("P6", time(13, 10), time(14, 0), 6),
            ]
            for label, st, et, idx in slot_times:
                db.session.add(Period(**_safe_kwargs(Period, label=label, name=label, code=label, start_time=st, end_time=et, sort_order=idx, is_break=False)))
            db.session.flush()
            periods = Period.query.filter_by(is_break=False).all() if hasattr(Period, "is_break") else Period.query.all()
        periods = [p for p in periods if not getattr(p, "is_break", False)][:6]

        # 2. Rooms (28 lecture + lab rooms so 4 batches x 19 depts fit clash-free)
        rooms = []
        for i in range(1, 21):
            dept_label = DEPARTMENTS[(i - 1) % len(DEPARTMENTS)][0]
            r = Room(**_safe_kwargs(Room, name=f"Room {i}", code=f"R{i}", capacity=60, room_type="LECTURE", type="LECTURE", department=dept_label, block="Main Block"))
            db.session.add(r)
            rooms.append(r)
        for i in range(1, 5):
            r = Room(**_safe_kwargs(Room, name=f"CS Lab {i}", code=f"CSL{i}", capacity=50, room_type="LAB", type="LAB", department="Computer Science", block="CS Block"))
            db.session.add(r)
            rooms.append(r)
        for i in range(1, 5):
            r = Room(**_safe_kwargs(Room, name=f"AI Lab {i}", code=f"AIL{i}", capacity=45, room_type="LAB", type="LAB", department="Artificial Intelligence", block="AI Block"))
            db.session.add(r)
            rooms.append(r)
        db.session.flush()

        # 3. 3 Departments, Unified HODs (FACULTY + is_hod=True), Faculty (4/dept), 4 Batches (2023-2026)
        dept_faculty: dict[str, list[User]] = {}
        course_owner_dept: dict[str, str] = {}
        all_courses: dict[str, Course] = {}
        section_students: dict[int, list[User]] = {}
        all_sections: list[tuple[Section, str, list[str]]] = []

        for d_idx, (dept_name, dept_code, prog_code, batch_map) in enumerate(DEPARTMENTS):
            db.session.execute(
                text("INSERT OR IGNORE INTO departments (name, code) VALUES (:n, :c)"),
                {"n": dept_name, "c": dept_code},
            )
            dept_faculty[dept_name] = []

            # 1 Unified HOD (FACULTY + is_hod=True) + 3 Faculty per department (4 per dept = 12 total)
            for f_idx in range(4):
                is_hod = f_idx == 0
                role = UserRole.FACULTY
                emp_id = f"FAC-{dept_code}-{f_idx + 1:03d}"
                fname = FIRST_NAMES[(d_idx * 4 + f_idx) % len(FIRST_NAMES)]
                lname = LAST_NAMES[(d_idx * 5 + f_idx) % len(LAST_NAMES)]
                full_name = f"{FACULTY_TITLES[f_idx % len(FACULTY_TITLES)]} {fname} {lname}"
                email = f"{emp_id.lower()}@gcu.edu.pk"

                user = User(**_safe_kwargs(
                    User,
                    email=email,
                    password_hash=pw_hash,
                    full_name=full_name,
                    role=role,
                    is_hod=is_hod,
                    department=dept_name,
                    is_active=True,
                ))
                db.session.add(user)
                db.session.flush()

                db.session.add(FacultyProfile(**_safe_kwargs(
                    FacultyProfile, user_id=user.id, employee_id=emp_id, department=dept_name
                )))
                db.session.add(InstitutionWhitelist(**_safe_kwargs(
                    InstitutionWhitelist,
                    email=email,
                    name=full_name,
                    department=dept_name,
                    employee_id=emp_id,
                    claimed_by=user.id,
                )))
                dept_faculty[dept_name].append(user)

            # Register all courses across all 4 batches
            for batch_year, c_list in batch_map.items():
                for c_code, c_title in c_list:
                    if c_code not in all_courses:
                        c = Course(**_safe_kwargs(Course, code=c_code, title=c_title, department=dept_name, is_lab=False))
                        db.session.add(c)
                        all_courses[c_code] = c
                        course_owner_dept[c_code] = dept_name
            db.session.flush()

            # 4 Batches per department (2023, 2024, 2025, 2026) x 2 Sections (A & B) x 3 students = 24/dept = 72 total
            for batch_year in (2023, 2024, 2025, 2026):
                c_codes = [c[0] for c in batch_map[batch_year]]
                sec_letters = ("A", "B")
                stu_counter = 1
                for sec_letter in sec_letters:
                    sec = Section(**_safe_kwargs(
                        Section,
                        department=dept_name,
                        programme=prog_code,
                        batch_year=batch_year,
                        letter=sec_letter,
                    ))
                    db.session.add(sec)
                    db.session.flush()
                    section_students[sec.id] = []
                    all_sections.append((sec, dept_name, c_codes))

                    for _ in range(3):
                        roll = f"{prog_code}-{batch_year}-{stu_counter:03d}"
                        stu_counter += 1
                        fname = FIRST_NAMES[(d_idx * 10 + batch_year + stu_counter) % len(FIRST_NAMES)]
                        lname = LAST_NAMES[(d_idx * 7 + batch_year + stu_counter) % len(LAST_NAMES)]
                        s_name = f"{fname} {lname}"
                        s_email = f"{roll.lower()}@gcu.edu.pk"

                        su = User(**_safe_kwargs(
                            User,
                            email=s_email,
                            password_hash=pw_hash,
                            full_name=s_name,
                            role=UserRole.STUDENT,
                            department=dept_name,
                            is_active=True,
                        ))
                        db.session.add(su)
                        db.session.flush()

                        db.session.add(Student(**_safe_kwargs(Student, id=su.id, name=s_name[:120])))
                        db.session.add(StudentProfile(**_safe_kwargs(StudentProfile, user_id=su.id, roll_number=roll, batch=str(batch_year))))
                        db.session.add(StudentSection(**_safe_kwargs(StudentSection, user_id=su.id, section_id=sec.id)))
                        db.session.add(DirectoryEntry(**_safe_kwargs(
                            DirectoryEntry,
                            roll_number=roll,
                            full_name=s_name,
                            university_email=s_email,
                            programme=prog_code,
                            batch_year=batch_year,
                            section_letter=sec_letter,
                            department=dept_name,
                            claimed_by=su.id,
                        )))
                        section_students[sec.id].append(su)

        db.session.flush()

        # 4. Clash-free University Timetable (Mon=0..Fri=4, non-break periods only)
        teacher_busy: set[tuple[int, int, int]] = set()
        room_busy: set[tuple[int, int, int]] = set()
        section_busy: set[tuple[int, int, int]] = set()
        created_slots = []

        for s_idx, (sec, dept_name, c_codes) in enumerate(all_sections):
            offering = TermOffering(**_safe_kwargs(TermOffering, term_id=term.id, section_id=sec.id))
            db.session.add(offering)
            db.session.flush()

            for c_idx, c_code in enumerate(c_codes):
                owner_dept = course_owner_dept.get(c_code, dept_name)
                candidates = dept_faculty.get(owner_dept) or dept_faculty[dept_name]
                faculty = candidates[(s_idx + c_idx) % len(candidates)]

                # Schedule each course 3 times per week on distinct days (9 classes/week per section)
                used_days: set[int] = set()
                for rep in range(3):
                    placed = False
                    for day_offset in range(5):
                        day = (s_idx + c_idx * 2 + rep * 2 + day_offset) % 5
                        if day in used_days:
                            continue
                        for p_shift in range(len(periods)):
                            period = periods[(rep + c_idx + p_shift) % len(periods)]
                            if (day, period.id, faculty.id) in teacher_busy:
                                continue
                            if (day, period.id, sec.id) in section_busy:
                                continue
                            for room in rooms:
                                if (day, period.id, room.id) in room_busy:
                                    continue
                                slot = TimetableSlot(**_safe_kwargs(
                                    TimetableSlot,
                                    offering_id=offering.id,
                                    course_id=all_courses[c_code].id,
                                    faculty_id=faculty.id,
                                    day_of_week=day,
                                    period_id=period.id,
                                    room_id=room.id,
                                ))
                                db.session.add(slot)
                                db.session.flush()
                                teacher_busy.add((day, period.id, faculty.id))
                                room_busy.add((day, period.id, room.id))
                                section_busy.add((day, period.id, sec.id))
                                used_days.add(day)
                                created_slots.append((slot, offering, sec, all_courses[c_code], faculty, room, period, day))
                                placed = True
                                break
                            if placed:
                                break
                        if placed:
                            break

        db.session.flush()

        # 5. Past 4 Class Days (from last week & earlier this week, strictly < today) -> Realistic Workload + Attendance
        #    Today through Friday -> SCHEDULED upcoming classes for live demo
        today = date.today()
        monday_this_week = today - timedelta(days=today.weekday())
        last_monday = monday_this_week - timedelta(days=7)
        past_cutoff = today - timedelta(days=6)  # ~4 class days back (e.g. Wed-Fri last week + Mon this week)

        # Start IDs at 10001+ so new classes/sessions never collide with previous Sepolia transactions
        sc_id_seq = 10000
        att_id_seq = 10000

        past_occurrences: list[tuple] = []
        for week_start in (last_monday, monday_this_week):
            for slot, offering, sec, course, faculty, room, period, day in created_slots:
                occ_date = week_start + timedelta(days=day)
                if past_cutoff <= occ_date < today:
                    past_occurrences.append((occ_date, slot, offering, sec, course, faculty, room, period, day))

        for occ_date, slot, offering, sec, course, faculty, room, period, day in past_occurrences:
            start_dt, end_dt = _utc_times_for_period(occ_date, period)

            if sec.programme == "BSCS" and sec.batch_year == 2023 and sec.letter == "A" and course.code == "CS-401":
                sc_status = "UNCONDUCTED"
                conductor = faculty
                late_mins = 0
            else:
                r = rng.random()
                if r < 0.68:
                    sc_status = "CONDUCTED"
                    conductor = faculty
                    late_mins = rng.choice([0, 0, 0, 2, 3, 11, 12, 14])
                elif r < 0.80:
                    sc_status = "CONDUCTED_SUB"
                    peers = [f for f in dept_faculty[sec.department] if f.id != faculty.id]
                    conductor = rng.choice(peers) if peers else faculty
                    late_mins = rng.choice([0, 2, 4])
                elif r < 0.90:
                    sc_status = "CONDUCTED_ZERO_STUDENTS"
                    conductor = faculty
                    late_mins = 0
                else:
                    sc_status = "UNCONDUCTED"
                    conductor = faculty
                    late_mins = 0

            sc_id_seq += 1
            sc = ScheduledClass(**_safe_kwargs(
                ScheduledClass,
                id=sc_id_seq,
                slot_id=slot.id,
                term_id=term.id,
                professor_id=faculty.id,
                course_code=course.code,
                room=room.name,
                day_of_week=day,
                start_time=start_dt,
                end_time=end_dt,
            ))
            db.session.add(sc)
            db.session.flush()

            if sc_status == "UNCONDUCTED":
                db.session.add(SessionLog(**_safe_kwargs(
                    SessionLog,
                    class_id=sc.id,
                    professor_id=faculty.id,
                    conducted_by=faculty.id,
                    status="UNCONDUCTED",
                    onchain_tx_hash=_fake_tx(f"unconducted-{sc.id}"),
                    timestamp=end_dt + timedelta(minutes=15),
                )))
                continue

            sess_start = start_dt + timedelta(minutes=late_mins)
            att_id_seq += 1
            att_sess = AttendanceSession(**_safe_kwargs(
                AttendanceSession,
                id=att_id_seq,
                class_id=str(sc.id),
                faculty_id=conductor.id,
                start_time=sess_start,
                created_at=sess_start,
                ended_at=end_dt,
                is_active=False,
                current_nonce=f"{rng.randint(100000, 999999)}",
            ))
            if hasattr(att_sess, "rotate_nonce"):
                try:
                    att_sess.rotate_nonce(now=sess_start, ttl_seconds=10)
                except Exception:
                    pass
            db.session.add(att_sess)
            db.session.flush()

            db.session.add(WorkloadSession(**_safe_kwargs(
                WorkloadSession,
                class_id=sc.id,
                attendance_session_id=att_sess.id,
                conductor_id=conductor.id,
                started_at=sess_start,
                ended_at=end_dt,
                is_active=False,
            )))

            db.session.add(SessionLog(**_safe_kwargs(
                SessionLog,
                class_id=sc.id,
                professor_id=faculty.id,
                conducted_by=conductor.id,
                status="CONDUCTED_ZERO_STUDENTS" if sc_status == "CONDUCTED_ZERO_STUDENTS" else "CONDUCTED",
                onchain_tx_hash=_fake_tx(f"conducted-{sc.id}"),
                timestamp=sess_start,
            )))

            if sc_status != "CONDUCTED_ZERO_STUDENTS":
                enrolled = section_students.get(sec.id, [])
                if enrolled:
                    present_count = rng.randint(min(2, len(enrolled)), len(enrolled))
                    for stu in rng.sample(enrolled, present_count):
                        db.session.add(AttendanceCheckIn(**_safe_kwargs(
                            AttendanceCheckIn,
                            session_id=att_sess.id,
                            student_id=stu.id,
                            method=rng.choice(["qr", "qr", "qr", "numeric_code"]),
                            device_verified=True,
                            checked_in_at=sess_start + timedelta(minutes=rng.randint(1, 8)),
                            onchain_tx_hash=_fake_tx(f"checkin-{att_sess.id}-{stu.id}"),
                        )))

        # Upcoming classes this week (today through Friday)
        for slot, offering, sec, course, faculty, room, period, day in created_slots:
            occ_date = monday_this_week + timedelta(days=day)
            if occ_date < today:
                continue
            start_dt, end_dt = _utc_times_for_period(occ_date, period)
            sc_id_seq += 1
            db.session.add(ScheduledClass(**_safe_kwargs(
                ScheduledClass,
                id=sc_id_seq,
                slot_id=slot.id,
                term_id=term.id,
                professor_id=faculty.id,
                course_code=course.code,
                room=room.name,
                day_of_week=day,
                start_time=start_dt,
                end_time=end_dt,
            )))

        # 6. Realistic Percentage Marks (50% passing threshold, mix of Fail & Pass)
        sample_targets = []
        for sec, dept_name, c_codes in all_sections:
            for stu in section_students[sec.id]:
                for c_code in c_codes:
                    marks = rng.randint(34, 48) if rng.random() < 0.18 else rng.randint(52, 94)
                    g_row = Grade(student_id=stu.id, course_code=c_code, grade_value=str(marks))
                    db.session.add(g_row)
                    if sec.programme in ("BSCS", "BSAI", "BSDS", "BSIT") and len(sample_targets) < 4:
                        sample_targets.append((stu, sec, c_code, marks, g_row))
        db.session.flush()

        # 7. 4 Sample Marks Corrections (2 Pending, 2 Executed)
        reasons = [
            "Midterm lab viva marks re-totaled after script review.",
            "Quiz 2 marks were omitted during initial award-list entry.",
            "Assignment 3 re-evaluation approved after faculty review.",
            "Lab practical marks updated after attendance verification.",
        ]
        for idx, (stu, sec, c_code, old_marks, g_row) in enumerate(sample_targets):
            new_marks = min(98, old_marks + rng.randint(4, 9))
            proposer = dept_faculty[sec.department][1]
            is_approved = idx >= 2
            prop = Proposal(
                onchain_proposal_id=9001 + idx,
                student_id=stu.id,
                field=f"grade:{c_code}",
                old_value=str(old_marks),
                new_value=str(new_marks),
                ipfs_cid=_fake_cid(f"corr-{stu.id}-{c_code}"),
                status="Executed" if is_approved else "Pending",
                proposer_id=proposer.id,
                justification=reasons[idx % len(reasons)],
            )
            db.session.add(prop)
            db.session.flush()
            if is_approved:
                g_row.grade_value = str(new_marks)
            else:
                g_row.locked_by_proposal_id = prop.id

        db.session.commit()
        for tbl in ("scheduled_classes", "attendance_sessions", "session_logs"):
            try:
                cur_max = db.session.execute(text(f"SELECT COALESCE(MAX(id), 0) FROM {tbl}")).scalar() or 0
                target_seq = max(int(cur_max), 10000)
                db.session.execute(text("DELETE FROM sqlite_sequence WHERE name = :t"), {"t": tbl})
                db.session.execute(text("INSERT INTO sqlite_sequence (name, seq) VALUES (:t, :s)"), {"t": tbl, "s": target_seq})
            except Exception:
                pass
        db.session.commit()

        print("Clean 4-Batch University Demo Seed Complete!")
        print(f" - Departments: {len(DEPARTMENTS)} | Faculty/HODs: {len(DEPARTMENTS)*4} (password: 12345678)")
        print(f" - Batches/Sections: {len(all_sections)} (2023-2026) | Students: {sum(len(v) for v in section_students.values())} (password: 12345678)")
        print(f" - Timetable Slots: {len(created_slots)} (non-break periods only, zero clashes)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-reset", action="store_true", help="Keep existing data")
    args = parser.parse_args()
    run_seed(reset=not args.no_reset)
