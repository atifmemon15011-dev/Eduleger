# Device Credential Management

<cite>
**Referenced Files in This Document**
- [device_credential.py](file://backend/app/services/device_credential.py)
- [students.py](file://backend/app/api/students.py)
- [test_device_auth.py](file://backend/test_device_auth.py)
- [smoke_test_full.py](file://backend/smoke_test_full.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)

## Introduction
This document explains the device credential management system that provides HMAC-based identity verification for student devices. The design assumes a mobile app cannot prove a biometric match directly to the server; instead, the phone’s operating system releases a secret only after a successful biometric prompt. The backend issues a one-time enrollment secret, challenges it with a short-lived single-use nonce, and accepts an HMAC-SHA256 response to mint a short verification token usable by the attendance flow.

The three-step verification flow is:
1. Secret enrollment: the server mints and returns a 32-byte secret bound to the student’s device.
2. Challenge generation: the server issues a random, single-use challenge with a configurable TTL.
3. HMAC response validation: the client computes `HMAC_SHA256(secret, challenge + ":" + device_id)` and sends the hex-encoded result; the server verifies it and issues a verification token.

## Project Structure
The device credential feature spans two main layers:
- API layer: Flask endpoints under the student routes handle enrollment, challenge issuance, and verification.
- Service layer: cryptographic operations, challenge storage, and Redis-backed distributed state live in the device credential service.

```mermaid
graph TB
Client["Mobile App"]
API["Flask Student Routes<br/>POST /students/device/enroll<br/>GET /students/identity/challenge<br/>POST /students/verify-identity-device"]
Service["Device Credential Service<br/>Secrets, HMAC, Challenges"]
DB["Student Database Row<br/>device_id, device_secret"]
Redis["Redis (optional)<br/>Open challenges"]
Memory["Process Memory Fallback<br/>Open challenges"]
Client --> API
API --> Service
API --> DB
Service --> Redis
Service --> Memory
```

**Diagram sources**
- [students.py:182-276](file://backend/app/api/students.py#L182-L276)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)

**Section sources**
- [students.py:1-20](file://backend/app/api/students.py#L1-L20)
- [device_credential.py:1-26](file://backend/app/services/device_credential.py#L1-L26)

## Core Components
- Enrollment endpoint: binds a device ID to the authenticated student and issues a one-time device secret.
- Challenge endpoint: generates a base64url-encoded challenge with a TTL from configuration.
- Verification endpoint: spends the challenge, validates the HMAC response, and returns a short-lived verification token.
- Cryptographic helpers: generate secrets, compute HMAC-SHA256, and perform constant-time comparison.
- Challenge store: Redis-backed distributed store with process-memory fallback when Redis is unavailable.

Key responsibilities:
- Enforce that the device ID matches the enrolled device.
- Ensure challenges are single-use and protected against replay.
- Keep the HMAC computation deterministic and safe against timing attacks.
- Gracefully degrade to in-process memory if Redis is unreachable.

**Section sources**
- [students.py:182-366](file://backend/app/api/students.py#L182-L366)
- [device_credential.py:130-203](file://backend/app/services/device_credential.py#L130-L203)

## Architecture Overview
The device credential architecture separates transport, business logic, and storage:

```mermaid
sequenceDiagram
participant App as "Mobile App"
participant API as "Flask Student Routes"
participant SVC as "Device Credential Service"
participant DB as "Database"
participant R as "Redis"
participant M as "Process Memory"
App->>API : POST /students/device/enroll {device_id}
API->>DB : Bind device_id to student
API->>SVC : generate_secret()
SVC-->>API : base64url secret
API-->>App : 201 {device_secret, algorithm, note}
App->>API : GET /students/identity/challenge
API->>SVC : issue_challenge(student_id)
SVC->>R : set open challenge with TTL
alt Redis available
R-->>SVC : ok
else Redis unavailable
SVC->>M : store open challenge with expiry
end
SVC-->>API : {challenge, expires_in}
API-->>App : 200 {challenge, expires_in}
App->>API : POST /students/verify-identity-device {device_id, challenge, response}
API->>DB : load device_secret and device_id
API->>SVC : consume_challenge(student_id, challenge)
SVC->>R : delete(open_key) or fallback to M
SVC-->>API : CHALLENGE_OK | CHALLENGE_USED | CHALLENGE_EXPIRED
API->>SVC : response_matches(secret, challenge, device_id, submitted)
SVC-->>API : bool
API-->>App : 200 {verification_token, method, expires_at}
```

**Diagram sources**
- [students.py:182-366](file://backend/app/api/students.py#L182-L366)
- [device_credential.py:73-203](file://backend/app/services/device_credential.py#L73-L203)

## Detailed Component Analysis

### Enrollment Flow
The enrollment endpoint performs these checks:
- Requires authentication as a student.
- Ensures the provided device ID is either newly bound or already bound to the same student.
- Rejects attempts to enroll on a different device without admin rebinding.
- Issues a new 32-byte secret only once per student; subsequent attempts return a conflict error.
- Returns the secret only in this response and instructs the app to store it behind OS biometric access control.

```mermaid
flowchart TD
Start(["POST /students/device/enroll"]) --> Validate["Validate device_id"]
Validate --> EnsureStudent["Ensure Student row exists"]
EnsureStudent --> CheckBinding{"device_id already bound?"}
CheckBinding --> |No| BindDevice["Bind device_id to student"]
CheckBinding --> |Yes| MatchDevice{"Matches enrolled device?"}
MatchDevice --> |No| ErrorBound["Return device_already_bound"]
MatchDevice --> |Yes| CheckSecret{"device_secret already present?"}
BindDevice --> CheckSecret
CheckSecret --> |Yes| ErrorEnrolled["Return secret_already_enrolled"]
CheckSecret --> |No| MintSecret["generate_secret()"]
MintSecret --> Persist["Persist device_secret"]
Persist --> Response["Return 201 with device_secret"]
```

**Diagram sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

**Section sources**
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

### Challenge Issuance
The challenge endpoint:
- Requires authentication as a student.
- Creates a random base64url-encoded challenge.
- Stores the challenge keyed by student ID and challenge value.
- Uses Redis when reachable; otherwise falls back to process-local memory.
- Returns the challenge and its TTL.

```mermaid
flowchart TD
Start(["GET /students/identity/challenge"]) --> EnsureStudent["Ensure Student row exists"]
EnsureStudent --> Issue["issue_challenge(student_id)"]
Issue --> RedisCheck{"Redis available?"}
RedisCheck --> |Yes| SetRedis["Set open challenge with TTL"]
RedisCheck --> |No| PruneMemory["Prune expired in-memory entries"]
SetRedis --> ReturnChallenge["Return {challenge, expires_in}"]
PruneMemory --> StoreMemory["Store open challenge with expiry"]
StoreMemory --> ReturnChallenge
```

**Diagram sources**
- [students.py:264-276](file://backend/app/api/students.py#L264-L276)
- [device_credential.py:151-168](file://backend/app/services/device_credential.py#L151-L168)

**Section sources**
- [students.py:264-276](file://backend/app/api/students.py#L264-L276)
- [device_credential.py:120-168](file://backend/app/services/device_credential.py#L120-L168)

### Verification Flow
The verification endpoint:
- Requires authentication as a student.
- Validates presence of device_id, challenge, and response.
- Confirms the student has an enrolled device secret.
- Confirms the device_id matches the enrolled device.
- Spends the challenge before comparing the HMAC to prevent retrying wrong responses.
- Computes the expected HMAC and compares using constant-time comparison.
- On success, mints a short-lived verification token with method "device-biometric".

```mermaid
flowchart TD
Start(["POST /students/verify-identity-device"]) --> Parse["Parse device_id, challenge, response"]
Parse --> Missing{"All fields present?"}
Missing --> |No| ErrorMissing["Return missing_fields"]
Missing --> EnsureStudent["Ensure Student row exists"]
EnsureStudent --> HasSecret{"device_secret present?"}
HasSecret --> |No| ErrorNotEnrolled["Return not_enrolled"]
HasSecret --> DeviceMatch{"device_id matches enrolled device?"}
DeviceMatch --> |No| ErrorMismatch["Return device_mismatch"]
DeviceMatch --> Consume["consume_challenge(student_id, challenge)"]
Consume --> Outcome{"CHALLENGE_OK?"}
Outcome --> |No| ErrorOutcome["Return challenge_expired or challenge_used"]
Outcome --> |Yes| Compute["expected_response(secret, challenge, device_id)"]
Compute --> Compare["constant-time compare(response)"]
Compare --> Valid{"Response matches?"}
Valid --> |No| ErrorBad["Return bad_response"]
Valid --> Mint["mint(verification_token, method=device-biometric)"]
Mint --> Success["Return verification_token, method, expires_at"]
```

**Diagram sources**
- [students.py:279-366](file://backend/app/api/students.py#L279-L366)
- [device_credential.py:135-148](file://backend/app/services/device_credential.py#L135-L148)

**Section sources**
- [students.py:279-366](file://backend/app/api/students.py#L279-L366)
- [device_credential.py:135-203](file://backend/app/services/device_credential.py#L135-L203)

### Cryptographic Operations
- Secret generation: 32 random bytes encoded as unpadded base64url for URL and JSON safety.
- HMAC computation: `HMAC_SHA256(secret, challenge + ":" + device_id)` returned as lowercase hex.
- Comparison: uses constant-time comparison to avoid timing side channels.
- Transport encoding: base64url for secrets and challenges; hex for HMAC responses.

```mermaid
classDiagram
class DeviceCredential {
+generate_secret() str
+expected_response(secret, challenge, device_id) str
+response_matches(secret, challenge, device_id, submitted) bool
+issue_challenge(student_id) tuple
+consume_challenge(student_id, challenge) str
}
```

**Diagram sources**
- [device_credential.py:120-148](file://backend/app/services/device_credential.py#L120-L148)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

**Section sources**
- [device_credential.py:120-148](file://backend/app/services/device_credential.py#L120-L148)

### Redis-Backed Challenge Store with Memory Fallback
- Distributed storage: when `REDIS_URL` is configured and reachable, challenges are stored in Redis with TTL.
- Fallback behavior: if Redis is unreachable, the module warns once and stores challenges in process-local memory.
- Single-use semantics: consuming a challenge deletes the open key and records a spent marker with grace period.
- Replay protection: a spent challenge yields `challenge_used`; unknown or expired challenges yield `challenge_expired`.
- TTL management: challenge TTL comes from configuration; spent markers have a longer grace window to distinguish replays from expirations.

```mermaid
flowchart TD
Issue["issue_challenge(student_id)"] --> TryRedis["Try Redis.set(open_key, 'open', ex=ttl)"]
TryRedis --> RedisOK{"Success?"}
RedisOK --> |Yes| ReturnChallenge["Return (challenge, ttl)"]
RedisOK --> |No| Fallback["Fallback to process memory"]
Fallback --> Prune["Prune expired entries"]
Prune --> StoreInMem["Store open_key -> expiry"]
StoreInMem --> ReturnChallenge
Consume["consume_challenge(student_id, challenge)"] --> TryConsumeRedis["Try Redis.delete(open_key)"]
TryConsumeRedis --> ConsumeOK{"Deleted?"}
ConsumeOK --> |Yes| MarkUsed["Set used_key with grace TTL"]
MarkUsed --> ReturnOK["Return CHALLENGE_OK"]
ConsumeOK --> |No| CheckUsed{"used_key exists?"}
CheckUsed --> |Yes| ReturnUsed["Return CHALLENGE_USED"]
CheckUsed --> |No| ReturnExpired["Return CHALLENGE_EXPIRED"]
```

**Diagram sources**
- [device_credential.py:73-118](file://backend/app/services/device_credential.py#L73-L118)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

**Section sources**
- [device_credential.py:73-118](file://backend/app/services/device_credential.py#L73-L118)
- [device_credential.py:151-203](file://backend/app/services/device_credential.py#L151-L203)

### API Examples

#### Device Enrollment
- Method: `POST`
- Path: `/api/v1/students/device/enroll`
- Authentication: Bearer token with role `STUDENT`
- Request body: `{ "device_id": "<string>" }`
- Success response: `201` with fields including `student`, `device_id`, `device_secret`, `algorithm`, `response_format`, and `note`
- Errors:
  - `400`: missing_fields
  - `409`: device_taken, device_already_bound, secret_already_enrolled

Example request path reference:
- [students.py:182-261](file://backend/app/api/students.py#L182-L261)

#### Challenge Issuance
- Method: `GET`
- Path: `/api/v1/students/identity/challenge`
- Authentication: Bearer token with role `STUDENT`
- Success response: `200` with fields `challenge` and `expires_in`
- Errors: none specific beyond authentication failures

Example request path reference:
- [students.py:264-276](file://backend/app/api/students.py#L264-L276)

#### Verification Request
- Method: `POST`
- Path: `/api/v1/students/verify-identity-device`
- Authentication: Bearer token with role `STUDENT`
- Request body: `{ "device_id": "<string>", "challenge": "<base64url>", "response": "<hex>" }`
- Success response: `200` with fields `verification_token`, `method`, `expires_at`, `expires_in`
- Errors:
  - `400`: missing_fields
  - `401`: challenge_expired, challenge_used, bad_response
  - `403`: device_mismatch
  - `409`: not_enrolled

Example request path reference:
- [students.py:279-366](file://backend/app/api/students.py#L279-L366)

**Section sources**
- [students.py:182-366](file://backend/app/api/students.py#L182-L366)

## Dependency Analysis
The device credential system depends on:
- Flask request context and configuration for route handling and TTL values.
- Student database model for device binding and secret persistence.
- Redis client for distributed challenge storage.
- Process-local dictionaries for fallback challenge storage.
- Verification token service for issuing short-lived tokens consumed by attendance scanning.

```mermaid
graph LR
StudentsAPI["students.py"] --> DeviceService["device_credential.py"]
StudentsAPI --> DBModel["Student Model"]
DeviceService --> RedisClient["redis.Redis"]
DeviceService --> MemStore["_open_challenges, _used_challenges"]
StudentsAPI --> TokenService["verification_token.mint"]
```

**Diagram sources**
- [students.py:22-33](file://backend/app/api/students.py#L22-L33)
- [device_credential.py:28-37](file://backend/app/services/device_credential.py#L28-L37)

**Section sources**
- [students.py:22-33](file://backend/app/api/students.py#L22-L33)
- [device_credential.py:28-37](file://backend/app/services/device_credential.py#L28-L37)

## Performance Considerations
- HMAC-SHA256 computation is lightweight and suitable for mobile clients.
- Constant-time comparison avoids timing leaks during verification.
- Redis connection attempts use short timeouts to avoid blocking requests when Redis is down.
- In-memory fallback maintains single-use semantics within a single process but does not provide cross-process coordination.
- Challenge TTL should be short enough to limit replay windows while allowing sufficient time for user interaction.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common failure modes and their meanings:
- `not_enrolled`: The student has no device secret; enroll via the enrollment endpoint.
- `device_mismatch`: The submitted device_id does not match the enrolled device; check device binding.
- `challenge_expired`: The challenge is unknown or older than its TTL; request a new challenge.
- `challenge_used`: The challenge was already spent; replay attack protection triggered.
- `bad_response`: The HMAC does not match; verify secret, challenge, and device_id concatenation.

Operational notes:
- If Redis is unreachable, the service logs a warning and falls back to process memory; distributed replay protection across processes is limited in this mode.
- Admin rebinding clears the old device secret, forcing re-enrollment on the new device.
- Tests validate correct HMAC acceptance, wrong HMAC rejection, replay rejection, expiration handling, device mismatch, and admin rebinding behavior.

**Section sources**
- [students.py:279-366](file://backend/app/api/students.py#L279-L366)
- [device_credential.py:171-203](file://backend/app/services/device_credential.py#L171-L203)
- [test_device_auth.py:389-497](file://backend/test_device_auth.py#L389-L497)

## Conclusion
The device credential management system provides a secure, distributed-ready mechanism for verifying student devices through HMAC-based challenge-response flows. It enforces single-use challenges, protects against replays, and gracefully degrades when Redis is unavailable. The enrollment secret is issued once and must be stored securely on the device. The verification endpoint produces a short-lived token compatible with the existing attendance scanning pipeline, enabling device-bound biometric identity verification without requiring the server to trust direct biometric claims.

[No sources needed since this section summarizes without analyzing specific files]