# Development Dev Code Endpoint

<cite>
**Referenced Files in This Document**
- [auth.py](file://backend/app/api/auth.py)
- [registration_code.py](file://backend/app/services/registration_code.py)
- [config.py](file://backend/app/config.py)
- [test_timetable_v2.py](file://backend/test_timetable_v2.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Endpoint Summary](#endpoint-summary)
3. [Security and Environment Restrictions](#security-and-environment-restrictions)
4. [Parameter Requirements](#parameter-requirements)
5. [Response Format](#response-format)
6. [Processing Logic](#processing-logic)
7. [Usage Examples for Testing](#usage-examples-for-testing)
8. [Integration with Test Fixtures](#integration-with-test-fixtures)
9. [CI/CD Pipeline Guidelines](#cicd-pipeline-guidelines)
10. [Limitations Compared to Production Registration](#limitations-compared-to-production-registration)
11. [Troubleshooting Guide](#troubleshooting-guide)
12. [Conclusion](#conclusion)

## Introduction
This document explains the development-only endpoint used to retrieve a student registration code without going through the normal directory-gated registration flow. It is intended for testing, demonstration, and automated workflows where a real email delivery path should not be required.

The endpoint does not create a user account by itself. It returns a registration code that can then be used with the normal `/auth/register/student/verify` flow to complete registration.

## Endpoint Summary
- **Method:** `GET`
- **Path:** `/api/v1/auth/register/student/dev-code/<roll_number>`
- **Purpose:** Return a valid registration code for a directory entry when the development helper is enabled.
- **Authentication:** None. The endpoint is intentionally unauthenticated but protected by an explicit configuration flag.
- **Environment:** Only safe and expected in development or test environments.

```mermaid
flowchart TD
Client["Test Runner or Automated Script"] --> Request["GET /api/v1/auth/register/student/dev-code/<roll_number>"]
Request --> Guard{"ALLOW_DEV_CODE_ENDPOINT enabled?"}
Guard --> |No| Disabled["Return 404: development code endpoint disabled"]
Guard --> |Yes| Lookup["Lookup DirectoryEntry by roll_number"]
Lookup --> Claimed{"Directory row missing or already claimed?"}
Claimed --> |Yes| DirectoryError["Return directory error response"]
Claimed --> |No| GenerateCode["Ask registration service for dev code"]
GenerateCode --> CodeAvailable{"Code available in this worker?"}
CodeAvailable --> |No| Expired["Return 401: no current code in this development worker"]
CodeAvailable --> |Yes| Success["Return 200 with code"]
```

**Diagram sources**
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:171-186](file://backend/app/services/registration_code.py#L171-L186)

**Section sources**
- [auth.py:1-16](file://backend/app/api/auth.py#L1-L16)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)

## Security and Environment Restrictions
This endpoint must never be treated as production-ready. Its security model relies on configuration rather than authentication or authorization.

Key restrictions:
- The endpoint is disabled by default.
- Access requires `ALLOW_DEV_CODE_ENDPOINT` to evaluate to true.
- When disabled, the endpoint returns a `404` response with an error indicating that the development code endpoint is disabled.
- A warning log line records every access attempt, including the roll number and whether the flag is enabled.
- The endpoint does not bypass database validation: it still checks that the directory row exists and is not already claimed.
- The endpoint does not bypass Redis requirements: code generation and verification depend on Redis-backed state.

Configuration behavior:
- `ALLOW_DEV_CODE_ENDPOINT` is read from the environment variable `ALLOW_DEV_CODE_ENDPOINT`.
- Accepted values are case-insensitive strings such as `true`, `yes`, or `1`.
- Any other value disables the endpoint.

```mermaid
flowchart TD
Start["Request arrives"] --> CheckFlag["Read ALLOW_DEV_CODE_ENDPOINT"]
CheckFlag --> Enabled{"Enabled?"}
Enabled --> |No| Disable["Return 404 dev_code_endpoint_disabled"]
Enabled --> |Yes| LogAccess["Log warning with roll_number and flag state"]
LogAccess --> Continue["Continue directory lookup and code retrieval"]
```

**Diagram sources**
- [auth.py:577-581](file://backend/app/api/auth.py#L577-L581)
- [config.py:164](file://backend/app/config.py#L164)

**Section sources**
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [config.py:164](file://backend/app/config.py#L164)

## Parameter Requirements
The only parameter is the URL path segment:

| Parameter | Location | Type | Required | Validation |
|---|---|---|---|---|
| `roll_number` | URL path | String | Yes | Must match a directory entry; must not be claimed |

Important notes:
- The endpoint expects a directory entry for the given roll number.
- If the directory entry is missing, the endpoint returns a directory-related error.
- If the directory entry is already claimed, the endpoint returns a conflict error.
- Unlike the normal registration start flow, this endpoint does not perform the same strict JSON body validation for `roll_number`; it uses the URL path directly.

**Section sources**
- [auth.py:485-490](file://backend/app/api/auth.py#L485-L490)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)

## Response Format

### Successful Response
- **Status:** `200 OK`
- **Body:**
  - `code`: A six-digit registration code string.

Example structure:
```json
{
  "code": "123456"
}
```

### Error Responses

| Status | Meaning | Typical Error Structure |
|---|---|---|
| `404` | Development endpoint disabled | `{"check": "auth", "error": "dev_code_endpoint_disabled", "message": "development code endpoint is disabled"}` |
| `404` | Directory row missing | `{"check": "directory", "error": "directory_row_missing", "message": "roll number is absent from the directory"}` |
| `409` | Directory row already claimed | `{"check": "directory", "error": "directory_already_claimed", "message": "directory roll is already claimed"}` |
| `401` | No current code in this development worker | `{"check": "registration", "error": "code_expired", "message": "no current code in this development worker"}` |
| `503` | Redis store unavailable | Returned via registration service error mapping |

The exact error payload shape follows the shared API error helper used across the authentication endpoints.

**Section sources**
- [auth.py:493-494](file://backend/app/api/auth.py#L493-L494)
- [auth.py:485-490](file://backend/app/api/auth.py#L485-L490)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:39-43](file://backend/app/services/registration_code.py#L39-L43)

## Processing Logic
The endpoint performs these steps:

1. Log the request with the roll number and current `ALLOW_DEV_CODE_ENDPOINT` state.
2. Reject the request if the development flag is disabled.
3. Look up the directory entry by `roll_number`.
4. Validate that the directory entry exists and is not already claimed.
5. Ask the registration service for a development code.
6. Return the code if available; otherwise return a code-expired-style error.

```mermaid
sequenceDiagram
participant Client as "Test Client"
participant AuthAPI as "register_student_dev_code"
participant DB as "DirectoryEntry"
participant RegSvc as "registration_code.dev_code"
Client->>AuthAPI : GET /api/v1/auth/register/student/dev-code/<roll_number>
AuthAPI->>AuthAPI : Check ALLOW_DEV_CODE_ENDPOINT
AuthAPI-->>Client : 404 if disabled
AuthAPI->>DB : Find entry by roll_number
DB-->>AuthAPI : Entry or None
AuthAPI->>AuthAPI : Validate entry exists and is not claimed
AuthAPI->>RegSvc : dev_code(entry)
RegSvc-->>AuthAPI : code or None
AuthAPI-->>Client : 200 with code or 401 expired
```

**Diagram sources**
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:171-186](file://backend/app/services/registration_code.py#L171-L186)

**Section sources**
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:171-186](file://backend/app/services/registration_code.py#L171-L186)

## Usage Examples for Testing

### Basic Manual Test
Use this pattern to verify that the endpoint is reachable and returns a code when enabled:

1. Enable `ALLOW_DEV_CODE_ENDPOINT=true`.
2. Ensure a directory entry exists for the target roll number.
3. Call `GET /api/v1/auth/register/student/dev-code/<roll_number>`.
4. Expect status `200` and a JSON object containing `code`.

### Automated Test Pattern
An automated test should:

1. Set `ALLOW_DEV_CODE_ENDPOINT=true` before calling the endpoint.
2. Restore the original configuration after the test completes.
3. Assert that the response status is `200`.
4. Assert that the response contains a `code` field.
5. Use the returned code with `/auth/register/student/verify` to complete registration.

### Disabled Endpoint Test
A negative test should:

1. Set `ALLOW_DEV_CODE_ENDPOINT=false`.
2. Call the endpoint.
3. Assert status `404`.
4. Assert the error check is `auth` and the error is `dev_code_endpoint_disabled`.

**Section sources**
- [test_timetable_v2.py:1436-1448](file://backend/test_timetable_v2.py#L1436-L1448)

## Integration with Test Fixtures
The existing test suite demonstrates how to integrate this endpoint into fixture-driven workflows:

- Tests prepare directory rows with unique roll numbers.
- Tests call the registration start flow to generate a code.
- Tests use the dev-code endpoint to retrieve the same code without reading logs or Redis directly.
- Tests assert that the dev-code response matches the expected code.

Recommended fixture integration approach:
- Keep directory fixtures separate from user accounts.
- Generate codes through the normal start flow so Redis state is correct.
- Retrieve codes through the dev-code endpoint during tests that need to simulate client-side code handling.
- Clean up Redis keys and directory entries after each test run.

```mermaid
flowchart TD
Fixture["Load directory fixtures"] --> StartCode["POST /auth/register/student/start"]
StartCode --> DevCode["GET /auth/register/student/dev-code/<roll_number>"]
DevCode --> VerifyCode["POST /auth/register/student/verify"]
VerifyCode --> AccountCreated["Student account created"]
```

**Diagram sources**
- [test_timetable_v2.py:1250-1261](file://backend/test_timetable_v2.py#L1250-L1261)
- [test_timetable_v2.py:1436-1448](file://backend/test_timetable_v2.py#L1436-L1448)

**Section sources**
- [test_timetable_v2.py:1250-1261](file://backend/test_timetable_v2.py#L1250-L1261)
- [test_timetable_v2.py:1436-1448](file://backend/test_timetable_v2.py#L1436-L1448)

## CI/CD Pipeline Guidelines
When integrating this endpoint into continuous integration or deployment pipelines:

### Safe Defaults
- Do not enable `ALLOW_DEV_CODE_ENDPOINT` in production pipelines.
- Treat the endpoint as a test-only feature.
- Fail the pipeline if the endpoint is unexpectedly accessible in production-like environments.

### Recommended Steps
1. Prepare a disposable test database.
2. Seed directory fixtures with known roll numbers.
3. Enable `ALLOW_DEV_CODE_ENDPOINT=true` only for test jobs.
4. Run the registration start flow to populate Redis state.
5. Call the dev-code endpoint to retrieve the code.
6. Complete registration using the verify endpoint.
7. Assert successful login and profile creation.
8. Disable or reset `ALLOW_DEV_CODE_ENDPOINT` after the test job.
9. Clean up Redis keys and database rows.

### Configuration Example
Set the environment variable in your CI configuration:
```text
ALLOW_DEV_CODE_ENDPOINT=true
```

### Verification Checklist
- The endpoint returns `404` when disabled.
- The endpoint returns `200` with a code when enabled and a valid directory row exists.
- The endpoint returns `409` when the directory row is already claimed.
- The endpoint returns `401` when no current code is available in the development worker.
- Redis is reachable and configured.

**Section sources**
- [config.py:164](file://backend/app/config.py#L164)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [test_timetable_v2.py:1436-1448](file://backend/test_timetable_v2.py#L1436-L1448)

## Limitations Compared to Production Registration
The dev-code endpoint is intentionally narrower than the full registration flow:

| Aspect | Normal Directory Registration | Dev-Code Endpoint |
|---|---|---|
| Purpose | Full directory-gated registration workflow | Retrieve a registration code for testing |
| Authentication | Not required for start/verify, but tightly controlled by directory state | Unauthenticated behind config flag |
| Directory Validation | Validates existence and claim state | Also validates existence and claim state |
| Email Delivery | Can log or send via SMTP | Does not deliver email |
| User Creation | Verify step creates user and profile | Only returns a code |
| Security Model | Directory-bound, Redis-backed, rate-limited attempts | Config-flag gated, process-local dev cache |
| Production Use | Supported through normal flows | Not supported; disabled by default |

Important limitations:
- The endpoint does not create a user account.
- The endpoint depends on a prior successful code issuance so the process-local development cache contains the code.
- The endpoint may return `401` if the code has expired or was consumed.
- The endpoint is not a substitute for production registration validation, email delivery, or audit controls.

**Section sources**
- [auth.py:497-572](file://backend/app/api/auth.py#L497-L572)
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:1-6](file://backend/app/services/registration_code.py#L1-L6)
- [registration_code.py:113-142](file://backend/app/services/registration_code.py#L113-L142)

## Troubleshooting Guide

### Endpoint Returns 404 with `dev_code_endpoint_disabled`
**Cause:** `ALLOW_DEV_CODE_ENDPOINT` is not enabled.  
**Fix:**
- Set `ALLOW_DEV_CODE_ENDPOINT=true`.
- Restart the backend if the configuration is loaded at startup.
- Confirm the flag is enabled before calling the endpoint.

### Endpoint Returns 404 with `directory_row_missing`
**Cause:** The roll number does not exist in the directory.  
**Fix:**
- Add the directory entry before calling the endpoint.
- Verify the roll number matches the fixture data exactly.

### Endpoint Returns 409 with `directory_already_claimed`
**Cause:** The directory entry is already associated with a user.  
**Fix:**
- Use a fresh directory entry for testing.
- Clean up previously claimed directory rows between test runs.

### Endpoint Returns 401 with `code_expired`
**Cause:** No current code is available in the development worker.  
**Possible reasons:**
- The code was never issued through the normal start flow.
- The code TTL expired.
- The code was already consumed.
- The dev-code request hit a different worker than the one that issued the code.

**Fix:**
- Call `/auth/register/student/start` first.
- Wait briefly before calling the dev-code endpoint.
- Ensure Redis is reachable.
- Avoid multi-worker scenarios unless the same worker issues and retrieves the code.

### Redis Errors or 503 Responses
**Cause:** Redis is unavailable or misconfigured.  
**Fix:**
- Ensure `REDIS_URL` is set.
- Verify Redis connectivity.
- Check application logs for Redis connection errors.

### Code Retrieval Fails in Multi-Worker Environments
**Cause:** The development code cache is process-local.  
**Behavior:**
- Codes are stored in memory per worker process.
- A dev-code request must reach the same worker that issued the code.
- In containerized or multi-process deployments, this can cause intermittent failures.

**Recommendation:**
- Prefer single-process workers for tests.
- Avoid relying on the dev-code endpoint in distributed production deployments.
- Use the normal start/verify flow for production automation.

**Section sources**
- [auth.py:575-592](file://backend/app/api/auth.py#L575-L592)
- [registration_code.py:35-36](file://backend/app/services/registration_code.py#L35-L36)
- [registration_code.py:45-50](file://backend/app/services/registration_code.py#L45-L50)
- [registration_code.py:133-142](file://backend/app/services/registration_code.py#L133-L142)
- [registration_code.py:171-186](file://backend/app/services/registration_code.py#L171-L186)

## Conclusion
The `/api/v1/auth/register/student/dev-code/<roll_number>` endpoint is a controlled development helper. It allows tests and demonstrations to obtain a registration code without requiring email delivery, while still respecting directory ownership and Redis-backed code state. It must remain disabled outside development and test contexts, and it should not be confused with the full production registration flow.

For reliable automated testing:
- Enable `ALLOW_DEV_CODE_ENDPOINT` only in test environments.
- Seed directory fixtures.
- Issue codes through the normal start flow.
- Retrieve codes through the dev-code endpoint.
- Complete registration through the verify endpoint.
- Clean up database and Redis state after each run.