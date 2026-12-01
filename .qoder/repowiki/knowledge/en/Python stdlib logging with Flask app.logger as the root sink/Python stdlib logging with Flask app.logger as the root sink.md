---
kind: logging_system
name: Python stdlib logging with Flask app.logger as the root sink
category: logging_system
scope:
    - '**'
source_files:
    - backend/app/scheduler.py
    - backend/app/sockets.py
    - backend/app/services/attendance_code.py
    - backend/app/services/device_credential.py
    - backend/app/api/auth.py
    - backend/app/api/timetable.py
    - backend/app/api/attendance.py
---

## What system/approach is used

The backend uses **Python's standard-library `logging` module** exclusively. There is no third-party logger (no loguru, structlog, python-json-logger, Sentry SDK, etc.). Log output is routed through **Flask's built-in application logger** (`current_app.logger`) in request handlers and through per-module `logging.getLogger(__name__)` instances in services/background jobs.

No custom formatter, handler, or level configuration file exists under `backend/`. The root logger is configured implicitly by Flask/Werkzeug at process start; there is no explicit `logging.basicConfig()` call anywhere in the codebase that I can see. This means the effective log level and destination are inherited from the Flask/Werkzeug default (typically `WARNING` to stderr) unless overridden externally via environment variables or a WSGI server's own logging setup.

## Key files and packages

- `backend/app/scheduler.py` — background APScheduler jobs; defines its own `logger = logging.getLogger(__name__)` and uses all four levels (`debug`, `info`, `warning`, `exception`).
- `backend/app/sockets.py` — Socket.IO live-attendance channel; defines its own module logger and logs connection refusals and emit failures.
- `backend/app/services/attendance_code.py` — rolling attendance-code service; defines its own module logger and logs Redis fallbacks.
- `backend/app/services/device_credential.py` — device credential service; uses its own module logger for Redis fallback warnings.
- `backend/app/api/*.py` — API blueprints use `current_app.logger` directly rather than a module-level logger (e.g. `auth.py`, `timetable.py`, `attendance.py`).

## Architecture and conventions

1. **Two logger access patterns coexist:**
   - Services and background jobs create a module-scoped logger: `import logging; logger = logging.getLogger(__name__)` and then call `logger.info/warning/debug/exception(...)`.
   - Request handlers in `app/api/` bypass the module logger and call `current_app.logger.<level>(...)`, which routes through Flask's application logger.

2. **Log levels observed:**
   - `debug`: operational counters (e.g. "Rotated nonces for N session(s)").
   - `info`: lifecycle milestones (scheduler startup, auto-flag counts, occurrence generation results, socket refused).
   - `warning`: recoverable degradation paths (Redis unreachable, legacy open registration used, dev-code endpoint used, on-chain write skipped).
   - `exception`: caught top-level exceptions in job functions and database failures, always accompanied by a stack trace.

3. **No structured fields.** All messages are plain positional-format strings using `%`-style interpolation (e.g. `"Auto-flagged %d un-conducted class(es) on-chain", flagged`). No JSON payloads, no correlation IDs, no request IDs attached to log records.

4. **No centralized logging configuration.** There is no `logging.config.dictConfig` call, no `configure_logging()` helper, and no `LOG_LEVEL` / `LOG_FORMAT` environment variable read in `config.py`. The only logging-related configuration is implicit via Flask's defaults.

5. **Error-path convention:** Exceptions caught inside long-running jobs (`rotate_expired_nonces`, `flag_unconducted_classes`, `generate_occurrences`) follow a uniform pattern: `db.session.rollback()`, then `logger.exception("... failed")`, then return a safe sentinel (0 or None). This ensures transient DB errors never crash the scheduler thread.

6. **External dependency resilience logging:** When Redis is unreachable in `attendance_code._redis_client()`, a one-time `logger.warning` is emitted and subsequent calls silently fall back to in-memory counters without re-logging. A similar `_safe_emit` wrapper in `sockets.py` swallows every Socket.IO emit failure while still logging it via `logger.exception`, so a broken transport does not break the check-in path.

## Conventions and constraints

- **Observed convention (not enforced by code):** Modules define their own `logger = logging.getLogger(__name__)` and use it for internal/service-level events; API route handlers reach `current_app.logger` instead.
- **Observed convention:** Recoverable external-failure paths (Redis, chain writes, Socket.IO emits) log at `warning`/`exception` and continue execution rather than raising.
- **Constraint from implementation:** Because no `basicConfig` or dict-config is called, the effective log level is whatever Flask/Werkzeug sets by default (typically `WARNING`), so `debug` and most `info` messages will be suppressed unless the deployment overrides the root logger externally.
- **Constraint from implementation:** There is no request-correlation field injected into log records; each log line is independent and contains no request ID, user ID, or session ID unless explicitly interpolated into the message string.