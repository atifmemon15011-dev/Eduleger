"""Temporary local Phase 2.11 verification controller; no credentials are persisted."""
import contextlib
import io
import ipaddress
import json
import os
from pathlib import Path
import sys
import traceback
import uuid

ROOT = Path(__file__).resolve().parent
STATE = ROOT / "p211_ui_check_state_c6719b4.json"
MANIFEST = ROOT / "p211_ui_check_manifest_c6719b4.json"
PREFIX = "eduledger_test_p211_ui_"
STAGE = "startup"


def safety(condition):
    if not condition:
        raise RuntimeError("Safety guard refused")


def source_url():
    from dotenv import dotenv_values
    from sqlalchemy.engine import make_url
    value = dotenv_values(ROOT / ".env").get("DB_URL")
    safety(bool(value))
    safety(not os.environ.get("DB_URL") or os.environ["DB_URL"] == value)
    url = make_url(value)
    safety(url.drivername in {"postgresql", "postgresql+psycopg2"})
    safety(url.host in {"localhost", "127.0.0.1", "::1"})
    safety(url.database == "eduledger_db" and url.username and not url.query)
    safety(not any(os.environ.get(key) for key in ("PGSERVICE", "PGSERVICEFILE", "PGOPTIONS")))
    return url


def connect(url, *, readonly):
    import psycopg2
    connection = psycopg2.connect(dbname=url.database, user=url.username,
        password=url.password or "", host=url.host, port=url.port or 5432,
        connect_timeout=5, application_name="p211_real_ui_check",
        options="-c search_path=public" + (" -c default_transaction_read_only=on" if readonly else ""))
    connection.set_session(readonly=readonly)
    return connection


def identity(connection, expected):
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), host(inet_server_addr()), current_schema()")
        name, address, schema = cursor.fetchone()
        safety(name == expected and address and ipaddress.ip_address(address).is_loopback and schema == "public")
    connection.rollback()


def isolation():
    os.environ.update(SCHEDULER_ENABLED="false", HARDHAT_RPC_URL="http://127.0.0.1:1",
        REDIS_URL="", FLASK_CONFIG="development", TIMETABLE_TIMEZONE="Asia/Karachi")


def preflight():
    global STAGE
    isolation()
    STAGE = "numeric-config"
    from app.config import DevelopmentConfig
    print("Numeric configuration: OK")
    STAGE = "timezone"
    from zoneinfo import ZoneInfo
    ZoneInfo("Asia/Karachi")
    print("Timezone data: OK")
    STAGE = "source-url-shape"
    url = source_url()
    print("Source URL shape: loopback eduledger_db; no query/service overrides")
    STAGE = "guarded-app-factory"
    from seed_phase_2_11_ui import refuse_python_network
    from sqlalchemy.pool import StaticPool
    def no_connection():
        raise RuntimeError("Preflight cannot connect")
    DevelopmentConfig.DB_URL = url.set(database=PREFIX + "uncreated_preflight").render_as_string(hide_password=False)
    DevelopmentConfig.SQLALCHEMY_ENGINE_OPTIONS = {"creator": no_connection, "poolclass": StaticPool}
    with refuse_python_network():
        from app import create_app
        app = create_app("development", initialise_database=False)
        safety(app.config["SCHEDULER_ENABLED"] is False and "scheduler" not in app.extensions)
        from app.services import occurrences
        with app.app_context():
            occurrences.today()
    print("Guarded app factory and occurrence timezone: OK; no DB connection/schema/network")


def diagnose_identity():
    global STAGE
    STAGE = "read-only-source-address-diagnosis"
    with contextlib.closing(connect(source_url(), readonly=True)) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_database(), inet_server_addr()::text, host(inet_server_addr())")
            name, cast_address, host_address = cursor.fetchone()
            safety(name == "eduledger_db")
            try:
                ipaddress.ip_address(cast_address)
                accepts_cast = True
            except ValueError:
                accepts_cast = False
            print("Address cast has network mask:", "/" in cast_address)
            print("ip_address accepts cast:", accepts_cast)
            print("host(inet_server_addr()) is valid loopback:", ipaddress.ip_address(host_address).is_loopback)


def provision():
    global STAGE
    safety(not STATE.exists())
    STAGE = "verify-source-identity"
    url = source_url()
    with contextlib.closing(connect(url, readonly=True)) as connection:
        identity(connection, "eduledger_db")
        with connection.cursor() as cursor:
            cursor.execute("SHOW transaction_read_only")
            safety(cursor.fetchone()[0] == "on")
    print("Source identity: loopback eduledger_db, read-only; no application data read or copied")
    STAGE = "provision-new-target"
    name = PREFIX + uuid.uuid4().hex[:16]
    record = {"database": name, "created": False, "seed_attempted": False}
    STATE.write_text(json.dumps(record, indent=2), encoding="utf-8")
    from psycopg2 import sql
    with contextlib.closing(connect(url.set(database="postgres"), readonly=False)) as connection:
        identity(connection, "postgres")
        connection.autocommit = True
        with connection.cursor() as cursor:
            cursor.execute("SELECT rolcreatedb OR rolsuper FROM pg_roles WHERE rolname=current_user")
            safety(cursor.fetchone()[0])
            cursor.execute("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=%s)", (name,))
            safety(not cursor.fetchone()[0])
            cursor.execute(sql.SQL("CREATE DATABASE {} TEMPLATE template0").format(sql.Identifier(name)))
    record["created"] = True
    STATE.write_text(json.dumps(record, indent=2), encoding="utf-8")
    print("Created database:", name)
    STAGE = "verify-new-empty-target"
    from seed_phase_2_11_ui import open_guard_connection, verify_empty_target
    target = url.set(database=name).render_as_string(hide_password=False)
    connection, requested = open_guard_connection(target)
    with contextlib.closing(connection):
        verify_empty_target(connection, requested)
    print("New target identity/emptiness/public CREATE/exclusive-use guards: OK")


def target_url():
    record = json.loads(STATE.read_text(encoding="utf-8"))
    safety(record["created"] and record["database"].startswith(PREFIX))
    return record, source_url().set(database=record["database"])


def seed():
    global STAGE
    isolation()
    record, url = target_url()
    safety(not record["seed_attempted"])
    for role in ("FACULTY", "HOD"):
        value = os.environ.get(f"P211_UI_{role}_PASSWORD", "")
        safety(12 <= len(value) <= 128 and value.strip() and value != "Process")
    record["seed_attempted"] = True
    STATE.write_text(json.dumps(record, indent=2), encoding="utf-8")
    os.environ["DB_URL"] = url.render_as_string(hide_password=False)
    sys.argv = [str(ROOT / "seed_phase_2_11_ui.py")]
    from seed_phase_2_11_ui import main
    frames = []
    def trace(frame, event, arg):
        if event == "exception" and frame.f_code.co_name == "main" and Path(frame.f_code.co_filename).name == "seed_phase_2_11_ui.py":
            kind, exc, tb = arg
            frames[:] = [(Path(item.filename).name, item.name, item.lineno)
                         for item in traceback.extract_tb(tb)]
        return trace
    STAGE = "fixture-one-shot"
    stdout, stderr = io.StringIO(), io.StringIO()
    sys.settrace(trace)
    try:
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            result = main()
    finally:
        sys.settrace(None)
    if result:
        print("Fixture failed; schema warning present:", "Schema/periods may remain" in stderr.getvalue())
        print("Safe failure frames:", frames)
        raise RuntimeError("Fixture failure; retained without retry")
    manifest = json.loads(stdout.getvalue().split("\n[OK]", 1)[0])
    MANIFEST.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("Fixture: OK; database:", manifest["database"])
    print("Fixture counts:", json.dumps(manifest["counts"], sort_keys=True))
    print("Fixture week:", manifest["term"]["startDate"], "to", manifest["term"]["endDate"])
    print("All other model tables: 0; no chain/IPFS requests; database retained")


def serve():
    global STAGE
    isolation()
    record, url = target_url()
    safety(record["seed_attempted"] and MANIFEST.exists())
    os.environ["DB_URL"] = url.render_as_string(hide_password=False)
    os.environ["CORS_ORIGINS"] = "http://127.0.0.1:5174"
    from app.config import DevelopmentConfig
    def guarded_connection():
        connection = connect(url, readonly=False)
        identity(connection, record["database"])
        return connection
    DevelopmentConfig.SQLALCHEMY_ENGINE_OPTIONS = {"creator": guarded_connection}
    STAGE = "isolated-serving"
    from app import create_app
    from app.extensions import db, socketio
    from flask import request, jsonify
    app = create_app("development", initialise_database=False)
    app.config["DEBUG"] = False
    safety(app.config["SCHEDULER_ENABLED"] is False and "scheduler" not in app.extensions)
    safety(app.config["HARDHAT_RPC_URL"] == "http://127.0.0.1:1" and not app.config["REDIS_URL"])
    with app.app_context():
        safety(db.session.execute(db.text("SELECT current_database()")).scalar_one() == record["database"])
        db.session.rollback()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    allowed_reads = {"/auth/me", "/governance/status", "/periods", "/rooms", "/timetable",
                     "/timetable/offerings", "/timetable/classes", "/faculty/classes", "/faculty/sessions"}
    allowed_writes = {"/auth/login", "/closures"}
    for purpose in ("cancel", "move"):
        value = manifest["occurrences"][purpose]["id"]
        allowed_writes.add(f"/faculty/occurrences/{value}/{purpose}")
    @app.before_request
    def scope_guard():
        relative = request.path.removeprefix("/api/v1")
        if (request.method == "GET" and relative in allowed_reads or
                request.method == "POST" and relative in allowed_writes):
            return None
        return jsonify(check="p211_scope", error="outside_verification_scope"), 403
    @app.after_request
    def safe_log(response):
        print("HTTP", request.method, request.path, response.status_code, flush=True)
        return response
    @app.errorhandler(Exception)
    def safe_error(exc):
        print("HTTP failure class:", type(exc).__name__, flush=True)
        return jsonify(check="p211", error="unexpected_exception"), 500
    # Defense in depth: Python HTTP connections can only reach the intentionally
    # closed governance loopback port. PostgreSQL uses guarded native libpq above.
    import socket
    from unittest.mock import patch
    original_connect = socket.socket.connect
    def local_rpc_only(sock, address):
        safety(isinstance(address, tuple) and address[0] in {"127.0.0.1", "::1"} and address[1] == 1)
        return original_connect(sock, address)
    with patch("socket.socket.connect", local_rpc_only):
        print("Serving verified database:", record["database"], flush=True)
        print("Isolation: scheduler OFF; schema init OFF; Redis OFF; RPC loopback closed port; scoped HTTP routes", flush=True)
        socketio.run(app, host="127.0.0.1", port=5011, debug=False, use_reloader=False, allow_unsafe_werkzeug=True)


def verify():
    global STAGE
    record, url = target_url()
    STAGE = "read-only-fixture-verification"
    from psycopg2.extras import RealDictCursor
    with contextlib.closing(connect(url, readonly=True)) as connection:
        identity(connection, record["database"])
        with connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute("SELECT id, action, occurrence_id, closure_id, reason, removed_count FROM occurrence_audits ORDER BY id")
            audits = [dict(row) for row in cursor.fetchall()]
            cursor.execute("SELECT id, date_from, date_to, scope, department, reason FROM calendar_closures ORDER BY id")
            closures = [dict(row) for row in cursor.fetchall()]
            cursor.execute("SELECT id, slot_id, day_of_week, room, start_time, end_time FROM scheduled_classes ORDER BY id")
            rows = [dict(row) for row in cursor.fetchall()]
            cursor.execute("SELECT id, offering_id, course_id, faculty_id, room_id, day_of_week, period_id FROM timetable_slots ORDER BY id")
            slots = [dict(row) for row in cursor.fetchall()]
            for table in ("attendance_sessions", "attendance_check_ins", "session_logs", "workload_sessions", "substitute_tokens"):
                from psycopg2 import sql
                cursor.execute(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table)))
                safety(cursor.fetchone()["count"] == 0)
    result = {"audits": audits, "closures": closures, "occurrences": rows, "pattern": slots}
    baseline_path = ROOT / "p211_ui_check_baseline_c6719b4.json"
    if not baseline_path.exists():
        safety(not audits and not closures and len(rows) == len(slots) == 4)
        baseline_path.write_text(json.dumps(result, default=str, indent=2), encoding="utf-8")
        print("Baseline saved: four future occurrences/four pattern slots; no audits or closures")
    else:
        baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
        safety(slots == baseline["pattern"])
        print("Pattern matches pre-browser baseline: OK")
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        safety([(entry["action"], entry["reason"]) for entry in audits] ==
               [("CLOSURE_CREATE", ""), ("CANCEL", "ab c"), ("MOVE", "ab c")])
        safety(len(closures) == 1 and closures[0]["reason"] == "" and closures[0]["scope"] == "DEPARTMENT")
        safety(str(closures[0]["date_from"]) == str(closures[0]["date_to"]) == manifest["holiday_test"]["date_from"])
        safety(closures[0]["department"] == manifest["section"]["department"])
        safety(audits[0]["removed_count"] == 1 and audits[1]["occurrence_id"] == 2 and audits[2]["occurrence_id"] == 3)
        rendered_rows = json.loads(json.dumps(rows, default=str))
        safety(len(rows) == 3 and {row["id"] for row in rows} == {2, 3, 4})
        for value in (2, 4):
            safety(next(row for row in rendered_rows if row["id"] == value) ==
                   next(row for row in baseline["occurrences"] if row["id"] == value))
        moved = next(row for row in rows if row["id"] == 3)
        safety(moved["day_of_week"] == 4 and moved["room"] == manifest["move_destination"]["room"])
        from datetime import datetime, timezone
        destination = manifest["move_destination"]["date"]
        period = next(row for row in manifest["periods"] if row["id"] == manifest["move_destination"]["period_id"])
        for column, key in (("start_time", "startTime"), ("end_time", "endTime")):
            expected = datetime.fromisoformat(destination + "T" + period[key] + ":00+05:00").astimezone(timezone.utc).replace(tzinfo=None)
            safety(moved[column] == expected)
        (ROOT / "p211_ui_check_result_c6719b4.json").write_text(json.dumps(result, default=str, indent=2), encoding="utf-8")
        print("Final assertions: closure blank/count/scope, trimmed CANCEL+MOVE audits, unchanged other targets, Fri P4/B move: OK")
        print("Rejected requests left exactly three audits and one closure: OK")
    print("Read-only fixture state:", json.dumps(result, default=str, sort_keys=True))
    print("Attendance sessions/check-ins, workload sessions/logs, substitute tokens: 0")


if __name__ == "__main__":
    try:
        safety(len(sys.argv) == 2 and sys.argv[1] in {"preflight", "diagnose_identity", "provision", "seed", "serve", "verify"})
        globals()[sys.argv[1]]()
    except Exception as exc:
        print("FAILED stage:", STAGE, "class:", type(exc).__name__, file=sys.stderr)
        for frame in traceback.extract_tb(exc.__traceback__):
            print("FRAME", Path(frame.filename).name, frame.name, frame.lineno, file=sys.stderr)
        sys.exit(1)
