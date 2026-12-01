"""One-shot, local-only Phase 2.11 browser fixture; separate from frontend work.

Prerequisites (this helper neither creates a database nor starts a server):
* An externally provisioned, unused local PostgreSQL database named
  eduledger_test_p211_ui_<unique_suffix>, accessible through an explicit DB_URL.
  Only a plain postgresql:// or postgresql+psycopg2:// loopback URL is accepted;
  URL query parameters and alternate schemas/connections are not accepted.
* SCHEDULER_ENABLED explicitly false/0/no BEFORE starting this fresh process.
* P211_UI_FACULTY_PASSWORD and P211_UI_HOD_PASSWORD supplied by the operator
  (12-128 characters each). Passwords are hashed normally, never printed.
* Existing backend dependencies and schema-creation privileges in that database.

The connected database identity and empty catalogs are checked BEFORE importing
app, constructing it, or enabling writes. A session advisory lock prevents two
copies of this helper from preparing the same database concurrently. Other
connections cause refusal; do not serve the database during preparation.
The SAME already-guarded psycopg2 connection is used by Flask-SQLAlchemy, with
no reconnect fallback. Only after a second empty-target check does the helper
use the existing model create_all/after_create guards and canonical period seed.
No external migration is needed for the current fresh-database model setup.

Schema/period initialization commits separately in the existing implementation.
On any later failure, fixture rows roll back but schema/periods may remain.
The helper never cleans up, repairs, resets, or accepts a nonempty retry target.
A successful run leaves four unstarted occurrences, not pre-applied exceptions.

IMPORTANT: this process makes no chain/IPFS requests. Python socket attempts
are refused during app initialization and seeding, with no fake responses.
This protection does NOT persist into a separately served backend. LoginPage
requests /governance/status; its backend calls Web3.is_connected and governance
views even though /auth/login and /auth/me themselves are database-only.
Before browser use, separately arrange chain-network isolation, the same exact
DB_URL, SCHEDULER_ENABLED=false, TIMETABLE_TIMEZONE=Asia/Karachi, an isolated
backend/proxy target, and separate browser authentication state. Blank contract
addresses alone do not block RPC/artifact fallback. Never use bootstrap,
registration, attendance/workload actions, or the shared chain with this fixture.
No ADMIN or students are created. Started-retention/error paths are not covered.
"""

import ipaddress
import json
import os
import re
import sys
from contextlib import ExitStack, contextmanager
from datetime import timedelta
from unittest.mock import patch


PREFIX = "eduledger_test_p211_ui_"
ZONE = "Asia/Karachi"
DEPARTMENT = "Phase 2.11 UI Computer Science"
FACULTY_EMAIL = "p211.ui.faculty@example.edu"
HOD_EMAIL = "p211.ui.hod@example.edu"
EMPLOYEE_ID = "P211-UI-FACULTY-001"
ROOM_NAMES = ("P211 UI Lecture A", "P211 UI Lecture B")
# Purpose, weekday (Monday=0), period ordinal, room index, course, title.
PATTERN = (
    ("holiday", 0, 1, 0, "P211HOL", "Phase 2.11 Holiday Target"),
    ("cancel", 1, 2, 0, "P211CAN", "Phase 2.11 Cancellation Target"),
    ("move", 2, 3, 0, "P211MOV", "Phase 2.11 Move Target"),
    ("room_visibility", 3, 1, 1, "P211ROOM", "Phase 2.11 Accessible Room"),
)
# Friday P4 is intentionally empty in BOTH the pattern and dated snapshot.
MOVE_DAY, MOVE_ORDINAL, MOVE_ROOM = 4, 4, 1
LOCK_KEY = 211011


class FixtureRefused(RuntimeError):
    """Fail closed without exposing database URLs or passwords."""


def require_configuration():
    if len(sys.argv) != 1:
        raise FixtureRefused("No command-line options are supported, including chain options.")
    if any(name == "app" or name.startswith("app.") for name in sys.modules):
        raise FixtureRefused("Use a fresh process: app was already imported before guards.")
    if os.environ.get("SCHEDULER_ENABLED", "").strip().lower() not in {"false", "0", "no"}:
        raise FixtureRefused("SCHEDULER_ENABLED must be explicitly false/0/no before startup.")
    if os.environ.get("FLASK_CONFIG", "development") != "development":
        raise FixtureRefused("Only development configuration with explicit guarded DB_URL is supported.")
    db_url = os.environ.get("DB_URL", "")
    if not db_url:
        raise FixtureRefused("An explicit process DB_URL is required; .env is not a target source.")
    passwords = {}
    for role in ("FACULTY", "HOD"):
        value = os.environ.get(f"P211_UI_{role}_PASSWORD", "")
        if not 12 <= len(value) <= 128 or not value.strip():
            raise FixtureRefused(f"P211_UI_{role}_PASSWORD must contain 12-128 characters.")
        passwords[role] = value
    # Canonicalize before config classes read their environment. No .env edits.
    os.environ["SCHEDULER_ENABLED"] = "false"
    os.environ["REDIS_URL"] = ""  # No SocketIO Redis manager in this preparation process.
    os.environ.setdefault("TIMETABLE_TIMEZONE", ZONE)
    if os.environ["TIMETABLE_TIMEZONE"] != ZONE:
        raise FixtureRefused("The current timetable UI requires TIMETABLE_TIMEZONE=Asia/Karachi.")
    return db_url, passwords


def open_guard_connection(db_url):
    # These dependencies do not import app, load its .env, or create a schema.
    import psycopg2
    from sqlalchemy.engine import make_url

    try:
        url = make_url(db_url)
    except Exception:
        raise FixtureRefused("DB_URL is not a valid PostgreSQL SQLAlchemy URL.") from None
    if url.drivername not in {"postgresql", "postgresql+psycopg2"}:
        raise FixtureRefused("DB_URL must use PostgreSQL with the existing psycopg2 driver.")
    if url.host not in {"127.0.0.1", "localhost", "::1"} or not url.username:
        raise FixtureRefused("DB_URL must specify a loopback host and database user.")
    if url.query:
        raise FixtureRefused("DB_URL query parameters are refused (no target/search_path overrides).")
    name = url.database or ""
    if len(name) > 63 or re.fullmatch(re.escape(PREFIX) + r"[a-z0-9][a-z0-9_]*", name) is None:
        raise FixtureRefused(f"Database name must be {PREFIX}<nonempty_lowercase_suffix>.")
    # Do not inherit libpq service settings that could select a different target.
    if any(os.environ.get(key) for key in ("PGSERVICE", "PGSERVICEFILE", "PGOPTIONS")):
        raise FixtureRefused("PGSERVICE, PGSERVICEFILE and PGOPTIONS overrides are not supported.")
    connection = psycopg2.connect(
        dbname=name, user=url.username, password=url.password or "",
        host=url.host, port=url.port or 5432, connect_timeout=5,
        application_name="seed_phase_2_11_ui",
        options="-c search_path=public -c default_transaction_read_only=on",
    )
    connection.set_session(readonly=True, autocommit=False)
    return connection, name


def verify_empty_target(connection, requested_name, *, acquire_lock=False, expected_identity=None):
    """Read catalogs, not app tables; return the actual database name/OID pair."""
    with connection.cursor() as cursor:
        cursor.execute("SHOW transaction_read_only")
        if cursor.fetchone()[0] != "on":
            raise FixtureRefused("Preflight must use a read-only database transaction.")
        cursor.execute(
            "SELECT current_database(), (SELECT oid FROM pg_database "
            "WHERE datname = current_database()), host(inet_server_addr()), current_schema()"
        )
        name, oid, address, schema = cursor.fetchone()
        if name != requested_name or not name.startswith(PREFIX):
            raise FixtureRefused("Connected database identity differs from the explicitly allowed target.")
        if address is None or not ipaddress.ip_address(address).is_loopback or schema != "public":
            raise FixtureRefused("The connected database must be local and use the public schema.")
        identity = (name, oid)
        if expected_identity is not None and identity != expected_identity:
            raise FixtureRefused("Connected database identity changed after the initial guard.")
        if acquire_lock:
            cursor.execute("SELECT pg_try_advisory_lock(%s)", (LOCK_KEY,))
            if not cursor.fetchone()[0]:
                raise FixtureRefused("Another fixture preparation holds the target lock.")
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity "
            "WHERE datname = current_database() AND pid <> pg_backend_pid()"
        )
        if cursor.fetchone()[0]:
            raise FixtureRefused("Target has other connected processes; exclusive preparation is required.")
        # Empty means no user objects, not merely zero rows in familiar tables.
        # Reject tables/views/sequences, enum/domain types, functions, extensions,
        # extra schemas (even empty), large objects and database-level hooks.
        cursor.execute("""
            SELECT kind, name FROM (
                SELECT 'relation' AS kind, n.nspname || '.' || c.relname AS name
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname <> 'information_schema' AND left(n.nspname, 3) <> 'pg_'
                UNION ALL
                SELECT 'type', n.nspname || '.' || t.typname
                FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE n.nspname <> 'information_schema' AND left(n.nspname, 3) <> 'pg_'
                UNION ALL
                SELECT 'function', n.nspname || '.' || p.proname
                FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname <> 'information_schema' AND left(n.nspname, 3) <> 'pg_'
                UNION ALL
                SELECT 'schema', nspname FROM pg_namespace
                WHERE nspname NOT IN ('public', 'information_schema') AND left(nspname, 3) <> 'pg_'
                UNION ALL
                SELECT 'extension', extname FROM pg_extension WHERE extname <> 'plpgsql'
                UNION ALL
                SELECT 'large object', oid::text FROM pg_largeobject_metadata
                UNION ALL
                SELECT 'event trigger', evtname FROM pg_event_trigger
                UNION ALL
                SELECT 'foreign server', srvname FROM pg_foreign_server
                UNION ALL
                SELECT 'foreign data wrapper', fdwname FROM pg_foreign_data_wrapper
                UNION ALL
                SELECT 'publication', pubname FROM pg_publication
                UNION ALL
                SELECT 'subscription', subname FROM pg_subscription
                WHERE subdbid = (SELECT oid FROM pg_database WHERE datname = current_database())
                UNION ALL
                -- Includes less common public-schema objects (operators,
                -- collations, conversions and text-search definitions).
                SELECT 'schema dependency', d.objid::text
                FROM pg_depend d JOIN pg_namespace n ON n.oid = d.refobjid
                WHERE d.refclassid = 'pg_namespace'::regclass
                  AND n.nspname <> 'information_schema' AND left(n.nspname, 3) <> 'pg_'
            ) AS existing_objects LIMIT 1
        """)
        if cursor.fetchone() is not None:
            raise FixtureRefused("Target is not empty; no objects or rows will be removed or reused.")
        cursor.execute("SELECT EXISTS (SELECT 1 FROM pg_language WHERE lanname = 'plpgsql')")
        if not cursor.fetchone()[0]:
            raise FixtureRefused("Fresh-schema prerequisite missing: PostgreSQL plpgsql language must exist.")
        cursor.execute("SELECT has_schema_privilege(current_user, 'public', 'CREATE')")
        if not cursor.fetchone()[0]:
            raise FixtureRefused("The target database user needs CREATE privilege in public.")
    connection.rollback()  # The session-level advisory lock survives rollback.
    return identity


@contextmanager
def refuse_python_network():
    """Fail on unexpected HTTP/IPFS/Redis attempts; do not mock successful data."""
    def refused(*args, **kwargs):
        raise FixtureRefused("Unexpected Python network access during local fixture preparation.")

    with ExitStack() as stack:
        for name in ("socket.socket.connect", "socket.socket.connect_ex",
                     "socket.create_connection", "socket.getaddrinfo"):
            stack.enter_context(patch(name, refused))
        yield


def insert_fixture(app, db, passwords, monday):
    from app.models import Course, FacultyProfile, Period, Room, ScheduledClass
    from app.models import Section, Term, TermOffering, TimetableSlot, User, UserRole
    from app.services import occurrences, pattern
    from app.services.auth import hash_password
    from app.services.timetable import PERIOD_GRID
    from app.util import utcnow

    periods = Period.query.all()
    if {(p.ordinal, p.start_time, p.end_time, p.is_break) for p in periods} != set(PERIOD_GRID) or len(periods) != 7:
        raise FixtureRefused("Canonical six teaching periods plus the break were not initialized exactly.")
    teaching = {p.ordinal: p for p in periods if not p.is_break}
    faculty = User(role=UserRole.FACULTY, email=FACULTY_EMAIL,
                   password_hash=hash_password(passwords["FACULTY"]),
                   full_name="Phase 2.11 UI Faculty", department=DEPARTMENT, is_active=True)
    hod = User(role=UserRole.HOD, email=HOD_EMAIL,
               password_hash=hash_password(passwords["HOD"]),
               full_name="Phase 2.11 UI HOD", department=DEPARTMENT, is_active=True)
    section = Section(programme="BS CS P211 UI", batch_year=monday.year,
                      letter="A", department=DEPARTMENT)
    friday = monday + timedelta(days=4)
    term = Term(name="Phase 2.11 UI Future Week", start_date=monday,
                end_date=friday, is_active=True)
    rooms = [Room(name=name, type="LECTURE", block="P211 UI", capacity=30,
                  department=DEPARTMENT) for name in ROOM_NAMES]
    db.session.add_all([faculty, hod, section, term, *rooms])
    db.session.flush()
    db.session.add(FacultyProfile(user_id=faculty.id, employee_id=EMPLOYEE_ID))
    offering = TermOffering(term_id=term.id, section_id=section.id)
    db.session.add(offering)
    db.session.flush()
    slots = {}
    for purpose, day, ordinal, room_index, code, title in PATTERN:
        course = Course(code=code, title=title, department=DEPARTMENT, is_lab=False)
        db.session.add(course)
        db.session.flush()
        slot = TimetableSlot(offering_id=offering.id, course_id=course.id,
                             faculty_id=faculty.id, room_id=rooms[room_index].id,
                             day_of_week=day, period_id=teaching[ordinal].id)
        db.session.add(slot)
        slots[purpose] = slot
    db.session.flush()
    if pattern.term_warnings(term.id):
        raise FixtureRefused("Fixture pattern contains unexpected clashes or type warnings.")
    if not monday > occurrences.today():
        raise FixtureRefused("Fixture week is no longer wholly future; preparation crossed a date boundary.")
    counts = occurrences.generate_for_term(term.id, window_days=21)
    if counts != {"created": 4, "skipped_existing": 0, "skipped_closed": 0}:
        raise FixtureRefused("Generator did not produce exactly four fresh, unclosed occurrences.")
    rows = ScheduledClass.query.order_by(ScheduledClass.start_time).all()
    by_slot = {row.slot_id: row for row in rows}
    targets = {}
    for purpose, slot in slots.items():
        row = by_slot.get(slot.id)
        expected_day = monday + timedelta(days=slot.day_of_week)
        expected_times = occurrences.period_times(expected_day, slot.period)
        if (row is None or row.professor_id != faculty.id or row.term_id != term.id
                or row.room != slot.room.name or row.course_code != slot.course.code
                or (row.start_time, row.end_time) != expected_times
                or row.start_time <= utcnow() or row.session_group_id is not None):
            raise FixtureRefused("Generated occurrence does not match its future fixture pattern.")
        if occurrences.has_session(row) or occurrences.derived_fields(row)["state"] != "SCHEDULED":
            raise FixtureRefused("An occurrence unexpectedly has evidence or is not SCHEDULED.")
        targets[purpose] = dict(row.to_dict(), date=expected_day.isoformat(),
                               period=f"P{slot.period.ordinal}")
    destination_date = monday + timedelta(days=MOVE_DAY)
    destination_period = teaching[MOVE_ORDINAL]
    destination_room = rooms[MOVE_ROOM]
    start, end = occurrences.period_times(destination_date, destination_period)
    if any(row.start_time < end and row.end_time > start for row in rows):
        raise FixtureRefused("Intended same-week move destination is occupied.")
    if any(slot.day_of_week == MOVE_DAY and slot.period_id == destination_period.id for slot in slots.values()):
        raise FixtureRefused("Intended same-week move destination has a pattern conflict.")
    teacher_week = pattern.week_view("teacher", list(slots.values()))
    if {room["id"] for room in teacher_week["legend"]["rooms"]} != {room.id for room in rooms}:
        raise FixtureRefused("Both rooms must be visible through the faculty teacher-pattern legend.")
    # Check ALL model tables, including students, evidence, logs, audits, mappings,
    # proposals and grades. No table outside this exact allowlist may gain rows.
    expected_counts = {
        "users": 2, "faculty_profiles": 1, "sections": 1, "terms": 1,
        "term_offerings": 1, "courses": 4, "rooms": 2, "periods": 7,
        "timetable_slots": 4, "scheduled_classes": 4,
    }
    for table in db.metadata.sorted_tables:
        count = db.session.execute(db.select(db.func.count()).select_from(table)).scalar_one()
        if count != expected_counts.get(table.name, 0):
            raise FixtureRefused(f"Unexpected fixture row count in {table.name}.")
    if not monday > occurrences.today() or any(row.start_time <= utcnow() for row in rows):
        raise FixtureRefused("Fixture is no longer wholly future before commit.")
    query = f"term={term.id}&mode=dated&week={monday.isoformat()}"
    manifest = {
        "database": app.config["P211_UI_DATABASE_NAME"], "timezone": ZONE,
        "accounts": [faculty.to_dict(), hod.to_dict()],
        "password_sources": ["P211_UI_FACULTY_PASSWORD", "P211_UI_HOD_PASSWORD"],
        "faculty_employee_id": EMPLOYEE_ID,
        "term": term.to_dict(), "section": section.to_dict(), "offering": offering.to_dict(),
        "rooms": [room.to_dict() for room in rooms],
        "periods": [p.to_dict() for p in sorted(periods, key=lambda p: p.start_time)],
        "counts": expected_counts, "all_other_model_tables": 0,
        "occurrences": targets,
        "browser_paths": {
            "faculty": f"/timetable?view=teacher&id={faculty.id}&{query}",
            "hod": f"/timetable?view=class&id={offering.id}&{query}",
        },
        "holiday_test": {
            "date_from": targets["holiday"]["date"], "date_to": targets["holiday"]["date"],
            "scope": "DEPARTMENT", "reason": "Phase 2.11 UI holiday validation",
            "expected_counts": {"removed": 1, "kept_started": 0, "kept_logged": 0},
        },
        "move_destination": {
            "date": destination_date.isoformat(), "day_of_week": MOVE_DAY,
            "period": f"P{MOVE_ORDINAL}", "period_id": destination_period.id,
            "room": destination_room.name, "room_id": destination_room.id,
            "reason": "Phase 2.11 UI move validation",
        },
        "limitations": [
            "No ADMIN, student, started-retention, session_already_started or past-occurrence fixture.",
            "Closure reason is optional (omitted/blank is stored as \"\"); a supplied reason, like a cancel/move "
            "reason, needs at least 3 non-whitespace characters. This fixture exercises only a supplied closure reason.",
            "Move choices are advisory; the existing API makes the final validation.",
            "The isolated serving process needs independent chain isolation and scheduler configuration.",
            "Do not extend the holiday across cancellation, move or destination dates.",
        ],
    }
    # One fixture transaction. No exception actions are executed during preparation.
    db.session.commit()
    return manifest


def main():
    connection, engine = None, None
    schema_attempted = False
    try:
        db_url, passwords = require_configuration()
        connection, requested_name = open_guard_connection(db_url)
        identity = verify_empty_target(connection, requested_name, acquire_lock=True)
        with refuse_python_network():
            # Every app import is below the successful connected-target/empty guards.
            from app import create_app
            from app.config import CONFIG_BY_NAME
            from app.extensions import db
            from app.services import occurrences
            from app.services.timetable import seed_periods
            from sqlalchemy.pool import StaticPool

            config = CONFIG_BY_NAME["development"]
            if config.DB_URL != db_url or config.SCHEDULER_ENABLED is not False:
                raise FixtureRefused("Imported app configuration differs from guarded DB/scheduler settings.")
            if config.TIMETABLE_TIMEZONE != ZONE or config.REDIS_URL:
                raise FixtureRefused("Imported timezone/Redis configuration is not preparation-safe.")

            def guarded_creator():
                if connection.closed:
                    raise FixtureRefused("Guard connection closed; automatic reconnection is refused.")
                return connection

            # In-memory configuration only: one guarded physical connection, no pool
            # reconnect to another database, no TestingConfig SQLite substitution.
            config.SQLALCHEMY_ENGINE_OPTIONS = {"creator": guarded_creator, "poolclass": StaticPool}
            app = create_app("development", initialise_database=False)
            if app.config["SCHEDULER_ENABLED"] or "scheduler" in app.extensions:
                raise FixtureRefused("App creation unexpectedly enabled a scheduler.")
            with app.app_context():
                engine = db.engine
                if engine.dialect.name != "postgresql" or engine.url.database != requested_name:
                    raise FixtureRefused("App engine does not match the guarded PostgreSQL target.")
                # No initialization happened in the factory. Still read-only here.
                verify_empty_target(connection, requested_name, expected_identity=identity)
                current = occurrences.today()
                monday = current + timedelta(days=(7 - current.weekday()) % 7 or 7)
                app.config["P211_UI_DATABASE_NAME"] = requested_name
                connection.set_session(readonly=False)
                schema_attempted = True
                db.create_all()  # Existing fresh-schema DDL/listeners, after both guards.
                seed_periods()  # Existing insert-only canonical grid initialization.
                try:
                    manifest = insert_fixture(app, db, passwords, monday)
                except Exception:
                    db.session.rollback()
                    raise
        print(json.dumps(manifest, indent=2, ensure_ascii=True))
        print("[OK] Local fixture retained. No chain/IPFS requests or exception actions were performed.")
        print("Browser prerequisite: isolated backend/chain access, scheduler off, exact DB_URL and proxy target.")
        return 0
    except Exception as exc:
        # Do not leak DB_URL, libpq diagnostics, passwords or SQL parameter values.
        message = str(exc) if isinstance(exc, FixtureRefused) else type(exc).__name__
        print(f"[REFUSED/FAILED] {message}", file=sys.stderr)
        if schema_attempted:
            print("Schema/periods may remain. No cleanup attempted; a nonempty retry will be refused.", file=sys.stderr)
        return 1
    finally:
        if engine is not None:
            engine.dispose()
        if connection is not None and not connection.closed:
            connection.close()  # Releases the helper's session advisory lock.


if __name__ == "__main__":
    sys.exit(main())
