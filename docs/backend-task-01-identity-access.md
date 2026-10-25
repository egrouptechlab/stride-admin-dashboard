# Backend Task 01 — Authentication and Access Administration

**Audience:** Backend team\
**Priority:** Foundational / implement before protected portal features\
**Source contract:** [`api-contract.md`](./api-contract.md), especially Authentication, Admin, Audit log and Data models\
**Database context:** MySQL 8; `user`, `role`, `user_role`, `permission`, `role_permission`, `pillar`, and `audit_logs`

## 1. Objective

Implement the backend identity and access-management capabilities needed by the CREAW MERL portal:

1. Password sign-in, OTP verification and resend.
2. Access/refresh token lifecycle, current-user profile and logout.
3. Forgot-password and one-time password reset.
4. User listing, creation, editing, activation/deactivation and role assignment.
5. Role and permission catalogue management and role-permission assignment.
6. Authorization, validation, audit logging and security controls for these operations.

The backend must implement the existing portal API contract. It must not return placeholder password hashes, preview reset tokens, raw OTPs, or secrets in API responses or logs.

## 2. Scope and non-goals

### In scope

- All `/auth/*` endpoints listed in §4.
- User, role, permission and their assignment endpoints listed in §5.
- Effective permission resolution, pillar scope, access enforcement, token revocation and audit logging.
- Delivery integration for sign-in and password-reset verification codes.
- Persistence/expiry of OTP challenges, password resets, account lockouts, access tokens and refresh-token rotation state. These may be stored in dedicated tables or another durable server-side store; they are not columns in the current `user` table.

### Out of scope for this task

- Other portal resources (participants, grants, cases, reporting, etc.).
- A new UI or changes to the portal's route/payload contract.
- Document storage, mobile synchronization, or new identity-provider/SSO integration.
- Production data migration beyond the identity/access tables and permission catalogue required to deploy this feature.

## 3. Shared API requirements

- Use the response envelope on every response:

  ```json
  { "resultCode": 200, "success": true, "message": "OK", "data": {} }
  ```

- Preserve the contract's status meanings: `401` unauthenticated/invalid token or reset code, `403` authenticated but unauthorized or invalid credentials, `404` missing/out-of-scope resource, `410` expired/used sign-in challenge, `422` invalid input/business rule, `423` locked account, and `429` rate limit.
- Protected endpoints require `Authorization: Bearer <access-token>`. Public auth endpoints do not, except `GET /auth/me` (and logout additionally requires the access token in the header).
- Accept JSON request bodies and reject unknown fields with `422`. Validate required fields, lengths, formats, allowed values and positive integer IDs.
- Return ISO-8601 timestamps with an explicit offset or `Z` for token expiry values. Do not return timezone-less expiry timestamps.
- Return only fields defined by the contract and permitted to the caller. Never return `password_hash`, OTP values, reset tokens, raw access/refresh tokens except in the defined token responses, or internal lockout/security metadata.
- All writes must be audited. Audit records use route templates, not concrete resource IDs in the endpoint, and must redact passwords, tokens, OTPs, contact details and other sensitive values.
- Lists must support the shared paging, search, sort, filter and `include` conventions in `api-contract.md`; validate invalid query fields with `422`.

## 4. Authentication requirements

### 4.1 Password sign-in and OTP

| Method and path | Contract |
| --- | --- |
| `POST /auth/login` | Request `{ "username": "...", "password": "..." }`; `username` may be username or email and lookup is case-insensitive. A correct password creates a short-lived challenge and returns `{ "challengeId", "maskedPhone", "maskedEmail" }`. It must not issue tokens. |
| `POST /auth/otp/verify` | Request `{ "challengeId": "...", "code": "123456" }`; successful verification consumes the challenge and returns a `TokenPair`. |
| `POST /auth/otp/resend` | Request `{ "challengeId": "..." }`; sends a new code for the active challenge and restarts its expiry and wrong-code counter. Success data is `null`. |

Rules:

- Only users with `status = 'ACTIVE'` and `is_deleted = false` can start sign-in.
- A valid password opens an OTP challenge; only successful OTP verification issues tokens.
- Send the code through the configured SMS/email provider. Do not include the raw destination in the response; mask phone and email as in the contract.
- A challenge expires after 10 minutes. Five wrong codes invalidate it and return `410`; a wrong code before the limit returns `403`.
- A resend invalidates the previous code, issues a new one and resets the challenge's 10-minute validity and wrong-code count. Resend must be rate-limited.
- Five failed password attempts lock the account for 15 minutes. Count unknown usernames as well, using a non-reversible identifier or equivalent strategy so responses do not reveal account existence.
- Wrong password returns `403`; locked account returns `423`. Never disclose whether a username/email exists, whether the account is inactive, or which factor failed beyond what the contract allows.
- Apply rate limits to password attempts, OTP verification, resend and reset requests. Return `429` for rate limits.

### 4.2 Token lifecycle and profile

| Method and path | Contract |
| --- | --- |
| `POST /auth/refresh` | Request `{ "refreshToken": "..." }`; no Authorization header required. Returns a new `TokenPair`. |
| `POST /auth/logout` | Request `{ "refreshToken": "...", "allDevices": false }` and access token in Authorization header. Returns `null`; always responds successfully for a syntactically valid request, including already-revoked/unknown tokens. `allDevices: true` revokes every session belonging to the access-token user. |
| `GET /auth/me` | Requires access token; returns `{ "user", "grants", "roles" }`. The signed-in user's own email is not masked. |

`TokenPair` shape:

```json
{
  "token": "<access token>",
  "expireAt": "2026-10-25T08:00:00Z",
  "refreshToken": "<refresh token>",
  "refreshExpireAt": "2026-11-01T07:30:00Z"
}
```

Rules:

- Access token lifetime: 30 minutes. Refresh-token lifetime: 7 days from original sign-in unless the product owner approves a different policy.
- Rotate the refresh token on every successful refresh. Persist only a hash of each refresh token.
- For 10 seconds after rotation, reuse of the old token returns the same successor pair to support concurrent portal requests. Reuse after that grace period revokes every session for the user and returns `401`.
- Missing, expired, revoked or invalid access token returns `401`, never `403`. `/auth/refresh` returns `401` only for an invalid/revoked/expired refresh token; outages and throttling use `5xx`/`429`.
- Logout revokes the supplied refresh-token family and the current access token, or every access/refresh session for the authenticated user when `allDevices` is `true`. It must work even if `/auth/me` has not yet succeeded after OTP verification.
- Password reset and user deactivation revoke all sessions and open sign-in challenges for the user.
- `GET /auth/me` resolves active roles and effective permission grants from current database state. Role/permission changes must take effect on the next request, without waiting for token expiry or refresh.
- Grant response item shape: `{ "permissionCode": "PARTICIPANT_VIEW", "pillarId": 2 }`; `pillarId: null` means all pillars. `roles` is the list of active role names.
- A successfully verified OTP may issue tokens before the profile call. If the user has no active grants, `/auth/me` returns `403`; the client will log out those tokens.

### 4.3 Forgot password and reset

| Method and path | Contract |
| --- | --- |
| `POST /auth/password-reset/request` | Request `{ "email": "..." }`; returns `{ "maskedPhone", "expiresAt" }` and sends a reset code. The response shape and generic phone mask must be the same whether or not the email is registered. |
| `POST /auth/password-reset/verify` | Request `{ "email": "...", "code": "123456" }`; returns `null` on success and `401` for an invalid, expired, unrecognized or locked-after-five-attempts code. |
| `POST /auth/password-reset/confirm` | Request `{ "email": "...", "code": "123456", "newPassword": "..." }`; returns `null` on success. The code must already be verified and must be revalidated and consumed atomically. |

Rules:

- Reset codes are random, single-use, expire after 30 minutes, and must be stored securely.
- Five incorrect reset-code verification attempts invalidate the challenge; rate-limit verification as well as reset requests.
- A successful reset consumes the verified code atomically, stores a secure password hash, clears failed-login lockout, and revokes all access/refresh sessions and outstanding OTP challenges for that user.
- Password policy: at least 10 characters, with uppercase, lowercase, digit and symbol. Invalid passwords return `422` with `PASSWORD_TOO_WEAK`; a previously used password returns `422` with `PASSWORD_REUSED`.
- Invalid, expired, unrecognized or unverified reset codes return `401`.
- The reset request response must not identify whether an account exists. Use an identical generic phone mask/body, rate-limit requests, and avoid materially different response timing for existing and non-existing accounts.
- Never return reset codes, reset credentials or delivery-provider details to either client.
- User creation must not assign a shared/default password. Send a one-time set-password code through the password-reset confirmation flow; it must be single-use and expire after 30 minutes. If delivery fails, surface an operational error to monitoring and do not expose the code to the caller.

## 5. User and access administration requirements

Every endpoint below requires authentication and the permission stated. Apply permission checks on every request, not only in the UI.

### 5.1 Users and role assignments

| Method and path | Required permission | Contract |
| --- | --- | --- |
| `GET /admin/users` | `USER_MANAGE` | Paged user list; `include=roles` adds role/scope details. Never return password data. Derived fields: `role_names`, `scope_names`, `active_role_count`. |
| `GET /admin/users?catalog=access` | `ROLE_MANAGE` | Returns `{ pillars, roles, permission_count, multi_role_users }`. |
| `GET /admin/users?catalog=pillars` | `ROLE_MANAGE` | Returns pillar choices `{ id, name, code }`. |
| `POST /admin/users` | `USER_MANAGE` | Accepts `first_name`, `middle_name?`, `last_name`, `username`, `phone_number?`, `email?`; creates the account and initiates a one-time set-password invitation. |
| `PATCH /admin/users/:id` | `USER_MANAGE` | Updates the same profile fields and `status`, `status_description`, `is_deleted`. |
| `GET /admin/users?table=user_role&includeDeleted=true` | `ROLE_MANAGE` | Lists role assignments, including retired assignments. |
| `POST /admin/users?table=user_role` | `ROLE_MANAGE` | Accepts `{ user_id, role_id, pillar_id }`; `pillar_id: null` grants across all pillars. |
| `PATCH /admin/users/:linkId?table=user_role` | `ROLE_MANAGE` | Accepts `{ is_deleted, status }`, with status `ACTIVE` or `INACTIVE`, to deactivate/reactivate an assignment. |

Rules:

- `username` is required and unique, case-insensitively. A non-null `email` is also unique, case-insensitively. Retired users still reserve their unique identifiers.
- Validate field lengths against the MySQL model: names 80 characters, username 60, phone 12, email 160.
- Only `ACTIVE`, non-deleted users may authenticate. Disabling or soft-deleting a user revokes their sessions and open challenges immediately.
- Do not allow a caller to disable themselves or revoke their own role assignment.
- Do not allow reactivation of an account whose effective grants exceed the caller's own authority.
- Role assignments must reference an active user, active role and (when non-null) active pillar. A caller may not grant a permission/scope combination greater than their own effective authority.
- `pillar_id = null` means global/all-pillar scope; non-null scope restricts the role's permissions to that pillar.
- Enforce uniqueness of `(user_id, role_id, pillar scope)` including global (`NULL`) scope. MySQL's ordinary nullable unique key does not prevent duplicate global assignments; use the `pillar_scope = COALESCE(pillar_id, 0)` generated-key approach in the permissions migration or enforce equivalent transactional validation.
- Role assignments are soft-deactivated, not hard-deleted. `includeDeleted=true` is only available on the specified assignment list.

### 5.2 Roles, permissions and role-permission assignments

| Method and path | Required permission | Contract |
| --- | --- | --- |
| `GET /admin/roles` | `ROLE_MANAGE` | Paged role list. |
| `GET /admin/roles/:id?include=permissions` | `ROLE_MANAGE` | Role details and its permission grants. |
| `POST /admin/roles` | `ROLE_MANAGE` | Accepts `{ code, name, description? }`; role code is unique. |
| `PATCH /admin/roles/:id` | `ROLE_MANAGE` | Accepts `name`, `description`, `status`, `status_description`, `is_deleted`. |
| `GET /admin/permissions` | `PERMISSION_MANAGE` | Paged permission catalogue. |
| `GET /admin/permissions?catalog=matrix` | `ROLE_MANAGE` or `PERMISSION_MANAGE` | Returns `{ roles, permissions, grants }`. Without `PERMISSION_MANAGE`, return empty `permissions` and `grants` arrays. |
| `POST /admin/permissions` | `PERMISSION_MANAGE` | Accepts `{ code, module, name, description? }`; code is unique. |
| `POST /admin/permissions?table=role_permission` | `PERMISSION_MANAGE` | Accepts `{ role_id, permission_id }`. |
| `PATCH /admin/permissions/:linkId?table=role_permission` | `PERMISSION_MANAGE` | Accepts `{ is_deleted, status }` to deactivate/reactivate a grant. |

Rules:

- Role code is immutable after creation; role code and permission code are unique, case-insensitively. Soft-deleted rows continue to reserve their codes.
- `SYSTEM_ADMIN` is a system role. System roles cannot be edited, disabled, deleted, or changed through role-permission assignment APIs.
- Permission code and module are immutable after creation. Permission `name` and `description` may be edited; permissions are retired rather than hard-deleted.
- A role-permission grant must refer to an active role and active permission. A caller may grant only permissions they currently hold and may not give a role more authority/scope than they possess.
- Reject duplicate role-permission pairs and duplicate user-role grants with `422`.
- Protect the caller from removing their own last effective `PERMISSION_MANAGE` grant or disabling the role that supplies their only platform-wide permission-management access.
- Permissions are effective through active, non-deleted `user_role → role → role_permission → permission` rows. Inactive/deleted links, roles and permissions do not grant access.
- Return `403` for attempted mutations of system roles or changes exceeding the caller's authority; return `404` when an identifier does not exist or is outside the caller's permitted scope.

## 6. Database and persistence requirements

- Match the existing MySQL 8 schema and naming in `api-contract.md` and the checked-in SQL migrations. Use InnoDB, unsigned integer IDs and foreign keys consistent with the existing tables.
- The five primary domain tables are `user`, `role`, `user_role`, `permission`, and `role_permission`. `pillar` is needed to enforce scoped assignments.
- Preserve the common fields `created_at`, `updated_at`, `status`, `status_description`, and `is_deleted` on these domain/link tables.
- Use transactions for multi-row changes (for example, creating a user plus invitation, changing a role's status plus invalidating sessions, or permission assignment).
- Add indexes for sign-in lookup (`username`, `email`), role/grant joins, status/deletion filtering and token/challenge expiry/lookup.
- Persist OTP challenges, failed-login state, reset-code hashes, access/refresh session state and rotation grace data securely with expiry and cleanup. Do not store plaintext OTP/reset codes or refresh tokens.
- Do not place password, OTP, reset-token, access-token or refresh-token values in `audit_logs`.
- This task does not seed real staff credentials. Bootstrap the initial production administrator through an approved one-time setup procedure; never rely on demo fixture password hashes.
- Provide an idempotent migration/seed for the canonical permission catalogue and built-in role codes needed by the portal. Source permission codes from `api-contract.md` and the checked-in permissions/VAWG migrations; match and upsert by stable `code`, not numeric IDs. `SYSTEM_ADMIN` is the locked system role. Do not seed demo users or copy the mock role-permission matrix into production without an approved initial grant matrix.

## 7. Audit and observability

- Record every successful user, assignment, role, permission and role-permission mutation in `audit_logs`, including actor, action, entity type/id, route template, timestamp and redacted before/after state.
- Record security events needed for operations (failed login, lockout, OTP failure/rate limit, reset request/completion, refresh reuse, account deactivation) in security monitoring. Do not create noisy audit entries that reveal whether a particular email exists.
- Use a correlation ID across request, delivery-provider call and logs.
- Logs must not contain credentials, tokens, OTPs, raw email/phone, participant identifiers or other sensitive fields. Apply the redaction rules in `api-contract.md`.
- Delivery-provider failures, storage failures and unexpected errors must be observable and return appropriate `5xx`/`429` responses; never return a fake successful delivery.

## 8. Acceptance criteria

The task is complete when all of the following pass in automated API/integration tests against MySQL 8 (or an equivalent production database test environment):

1. **Sign-in:** valid active user/password returns masked destination and challenge only; no token is issued until a valid OTP is verified.
2. **OTP controls:** correct OTP succeeds once; expired challenge returns `410`; five incorrect codes consume the challenge; resend invalidates the old code, resets expiry/counter, and is rate-limited.
3. **Credential controls:** five wrong password attempts (including attempts against unknown usernames) lock sign-in for 15 minutes; responses do not disclose account existence; a successful password reset clears lockout.
4. **Password reset:** registered and unregistered addresses receive indistinguishable public responses; an unverified code cannot change a password; five incorrect attempts invalidate the code; a valid code can be confirmed once within 30 minutes; expired/invalid codes return `401`; weak/reused passwords return `422`; reset invalidates every previous session and challenge.
5. **Token lifecycle:** access token expires after 30 minutes; refresh token is rotated and stored hashed; same successor is returned for old-token reuse within 10 seconds; reuse after grace revokes all user sessions and returns `401`; logout revokes tokens and is idempotent.
6. **Current profile:** `GET /auth/me` returns only the current user's permitted profile, current effective roles and correctly scoped grants; no password or token data appears.
7. **User administration:** authorized user can list/create/update/disable users and manage role assignments; unauthorized caller receives `403`; self-disable and self-revocation are rejected; inactive users cannot sign in; identifiers are unique case-insensitively.
8. **Role/permission administration:** authorized callers can manage permitted roles and permission catalogue entries; system-role mutation is rejected; duplicate grants are rejected; no caller can grant authority they do not hold; last-admin/last-`PERMISSION_MANAGE` safeguards work.
9. **Scope and freshness:** a pillar-scoped role grants no permissions in another pillar; a global role grants across pillars; changing or deactivating a grant affects the next request without requiring re-login.
10. **API compatibility:** endpoint methods, paths, request fields, response envelope/shapes and status codes match `api-contract.md`; malformed input and unknown fields return `422`.
11. **Audit:** all successful mutations produce redacted audit records with the correct actor and route template; automated checks confirm secrets are absent from database audit rows and application logs.
12. **Operations:** provider and persistence failures are surfaced, correlated and observable; no mock preview tokens, placeholder password hashes, OTP values or fake delivery successes are returned in production mode.

## 9. Delivery checklist

- [ ] Confirm SMS/email provider, sender identity, delivery templates and retry policy.
- [ ] Confirm approved bootstrap procedure for the first production administrator.
- [ ] Confirm the preferred OTP delivery channel when a user has both phone and email, and the invitation/set-password delivery channel when one contact method is missing.
- [ ] Approve the initial role-permission grant matrix for built-in roles; the demo fixture is not production authorization policy.
- [ ] Implement schema migration(s) for any session/challenge/token tables or required indexes.
- [ ] Implement the endpoints and authorization rules in §§4–5.
- [ ] Add unit and MySQL integration tests for §§8.
- [ ] Provide deployment/configuration notes, migration and rollback steps, and endpoint examples.
- [ ] Demonstrate the portal login, refresh, logout, password reset and user/role/permission administration flows end to end.
