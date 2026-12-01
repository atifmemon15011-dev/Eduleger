---
kind: error_handling
name: Structured API Error Handling with Domain-Specific Exceptions and Check-Tagged Responses
category: error_handling
scope:
    - '**'
source_files:
    - backend/app/api/errors.py
    - backend/app/api/attendance.py
    - backend/app/api/admin.py
    - backend/app/services/face_embedding.py
    - backend/app/services/webauthn.py
    - backend/app/services/verification_token.py
    - backend/app/services/blockchain.py
    - backend/app/services/ipfs.py
    - backend/app/services/registration_code.py
    - backend/app/services/substitute_token.py
    - backend/app/services/audit_trail.py
    - backend/app/services/occurrences.py
    - backend/app/services/pattern.py
    - backend/app/services/legacy_mapping.py
    - backend/app/services/workload.py
    - backend/app/services/attendance_portal.py
    - frontend/src/lib/api.js
    - contracts/scripts/deploy.js
---

## Overview

EduLedger uses a layered error-handling strategy across its four subprojects:

1. **Backend (Flask)** — domain-specific exception classes in `app/services/` bubble up to route handlers, which translate them into a uniform JSON envelope via `api_error()`.
2. **Frontend (React/Vite)** — a thin `ApiError` wrapper around the backend's structured response; network failures get a synthetic `network_error` code.
3. **Mobile (Expo/React Native)** — per-component `try/catch` blocks that surface errors to UI state.
4. **Contracts (Hardhat)** — deployment scripts throw `Error` and catch at the top of `main()`.

There is no global Flask error handler or middleware; each blueprint module imports and calls `api_error` directly.

## Backend: Shared Response Envelope + Domain Exceptions

### Central helper

`backend/app/api/errors.py` defines a single function used by every API blueprint:

```python
def api_error(check: str, code: str, message: str, status: int = 400, **details):
    return jsonify({"error": code, "check": check, "message": message, **details}), status
```

The docstring states the contract explicitly: every error response carries `error` (machine code), `check` (the validation step / endpoint stage that failed), and `message` (human-readable). The comment says verbose messages are for developers, not end users in production.

### Domain exception hierarchy

Each service module defines one or more exception classes carrying a stable `code` (and sometimes `status`) so routes can re-emit them through `api_error` without duplicating strings:

| Module | Exception(s) | Purpose |
|---|---|---|
| `services/face_embedding.py` | `FaceImageError(ValueError)`, `NoFaceDetected`, `EmbeddingMismatchError(ValueError)` | Image decode / provider mismatch |
| `services/webauthn.py` | `WebAuthnError(Exception)` with `code`, `message`, `status` attributes | Fingerprint assertion failures |
| `services/verification_token.py` | `VerificationTokenError(Exception)`, `VerificationTokenExpired` | JWT mint/verify failures |
| `services/blockchain.py` | `BlockchainError` | On-chain call failures |
| `services/ipfs.py` | `IPFSUploadError` | IPFS upload failures |
| `services/registration_code.py` | `RegistrationCodeError` |
| `services/substitute_token.py` | `SubstituteTokenError` |
| `services/audit_trail.py` | `AuditTrailError` |
| `services/occurrences.py` | `OccurrenceError` |
| `services/pattern.py` | `PatternError` |
| `services/legacy_mapping.py` | `MappingError` |
| `services/workload.py` | `WorkloadError` |
| `services/attendance_portal.py` | `ReportError` |

### Route-level translation

`backend/app/api/attendance.py` is the canonical example. It imports the relevant exceptions and wraps them in `api_error` calls, e.g.:

```python
except FaceImageError as exc:
    return api_error("identity", "invalid_face_image", str(exc))
except EmbeddingMismatchError as exc:
    return api_error("identity", "embedding_provider_mismatch", str(exc))
except WebAuthnError as exc:
    return api_error("identity", exc.code, exc.message, exc.status)
```

The `/attendance/scan` endpoint documents a fixed validation order `(a) verification_token → (b) session_nonce → (c) device_match → (d) onchain_lock`; every failure returns the failing `check` name so demo debugging is straightforward.

Other blueprints (`admin.py`, etc.) follow the same pattern: import `from .errors import api_error` and return `api_error(...)` tuples from handlers.

## Frontend: ApiError Wrapper

`frontend/src/lib/api.js` defines:

```javascript
export class ApiError extends Error {
  constructor(status, payload) {
    const message = (payload && (payload.message || payload.error)) || `Request failed (HTTP ${status})`;
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = (payload && payload.error) || null;
    this.check = (payload && payload.check) || null;
    this.details = payload || {};
  }
}
```

The `api()` function:
- Wraps all fetch calls in try/catch and throws `new ApiError(0, { error: "network_error", ... })` when the network is unreachable.
- For non-2xx responses, parses the JSON body (gracefully handling non-JSON bodies) and throws `ApiError(response.status, payload)`, preserving the backend's `{ error, check, message }` shape.
- Special-cases HTTP 401: if `payload.check !== "substitute_token"`, it calls `logout()` and redirects to `/login`. A 401 whose `check` is `substitute_token` is treated as a domain error rather than an auth failure, so the card can show the key error.

Component code catches `ApiError` and surfaces it to React state (e.g. `setError(error)`).

## Mobile Client

The Expo client uses per-component `try/catch` blocks around async operations (login, attendance submission, timetable fetches). Errors are caught locally and rendered in the component UI; there is no centralized error interceptor analogous to the frontend's `ApiError`.

## Contracts (Solidity/Hardhat)

Deployment scripts under `contracts/scripts/` use Node-style error handling:
- Configuration/validation failures `throw new Error(...)`.
- Each script's `main().catch((error) => { console.error(error); process.exit(1); })` is the top-level error sink.
- Solidity contracts themselves do not define custom error types in the files visible here; they rely on Hardhat's default revert behavior.

## Conventions Observed

- Every backend API error goes through `api_error(check, code, message, status, **details)` — no direct `jsonify` error responses in route handlers.
- The `check` field names the validation stage (e.g. `identity`, `session_nonce`, `rate_limit`, `verification_token`, `device_match`, `onchain_lock`), enabling clients to branch on the exact failure point.
- Domain services raise typed exceptions (`FaceImageError`, `WebAuthnError`, `VerificationTokenError`, …) rather than bare strings; routes catch and translate them.
- `WebAuthnError` and similar service exceptions carry `code`/`message`/`status` attributes so routes can forward them verbatim.
- Frontend `ApiError` preserves the backend's `error`, `check`, `message`, and `details` fields, giving components access to the same machine-readable codes.
- Network failures on the frontend are normalized to `ApiError` with `code === "network_error"` and `status === 0`, so callers can distinguish connectivity issues from server-side domain errors.
- HTTP 401 is treated specially in the frontend: it triggers logout and redirect unless the error's `check` is `substitute_token`.
- There is no global Flask error handler or middleware intercepting uncaught exceptions; error propagation is explicit per-route.