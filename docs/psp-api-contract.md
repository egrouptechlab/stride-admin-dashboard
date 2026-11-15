# Onwards PSP Back Office — BFF API Contract

The portal (this repo) talks to one API: the **portal BFF**. The BFF checks permissions, writes the
audit row and calls the owning service (identity, collection, payout, ledger). This document is what
the portal codes against and what the mock BFF in `src/lib/mock-api` implements.

Feature behaviour is defined in `docs/PSP Back-Office Portal — Feature Specification.md` (cited as
`ONB-03`, `X-04` …). Where this contract and the spec's implementation rules disagree, the rules win;
raise it and fix this document.

## Contents

- [Conventions](#conventions)
- [Authentication](#authentication) (X-01)
- [Staff and roles](#staff-and-roles)
- [Audit log](#audit-log) (X-05)
- [Search](#search) (X-03)
- [Merchant portal (draft)](#merchant-portal-draft) (MER-*)
- [Feature routes](#feature-routes)
- [Permission codes](#permission-codes)
- [Open questions](#open-questions)

---

## Conventions

### Transport

- Base URL from config (`PORTAL_API_BASE_URL`); paths below are relative to it.
- Methods: `GET`, `POST`, `PATCH`, `DELETE`.
- Headers: `Authorization: Bearer <token>`, `x-correlation-id: <uuid>` (logged end to end),
  `Content-Type: application/json` with a body, and **`Idempotency-Key: <uuid>` on every write**.
- The client waits 10 s. Every response is JSON, errors included.

### Envelope

```json
{ "resultCode": 200, "success": true, "message": "OK", "data": {} }
```

Failures add `errorCode` and, for field problems, `errors`:

```json
{
  "resultCode": 422,
  "success": false,
  "message": "Check the highlighted fields",
  "errorCode": "VALIDATION",
  "errors": [{ "field": "username", "message": "Already in use" }],
  "data": null
}
```

`success` is `resultCode < 400`. `message` is safe to show users. `data` is always present.

| Code | Meaning |
| --- | --- |
| 200 / 201 | OK / created |
| 401 | Missing, expired or revoked access token (the portal refreshes once, then signs out) |
| 403 | Permission missing, a separation-of-duties refusal, or wrong credentials at sign-in |
| 404 | Record or route not found |
| 409 | `STALE_VERSION`: the record changed since the version the edit was based on; `data` is the fresh record |
| 410 | Expired sign-in code |
| 422 | Malformed input, unknown field, duplicate, or a broken business rule |
| 423 | Account locked after repeated failed sign-ins |

### Error codes

| `errorCode` | Status | When |
| --- | --- | --- |
| `VALIDATION` | 422 | Field rules; `errors[]` names each field |
| `DUPLICATE` | 422 | A unique key already exists; `errors[]` names the field |
| `UNKNOWN_FIELD` | 422 | A body key the route doesn't accept |
| `IDEMPOTENCY_CONFLICT` | 422 | The same `Idempotency-Key` sent with a different body |
| `STALE_VERSION` | 409 | See above |
| `FORBIDDEN` | 403 | Missing permission |
| `SELF_ACCESS` | 403 | Changing your own status, roles or channel access |
| `STAFF_ROLE_ONLY` | 422 | A merchant role (`MERCHANT_*`) offered to a staff account |
| `CHANNEL_BLOCKED` | 403 | Sign-in refused: `user_channel_access` blocks the channel |
| `MERCHANT_NOT_LIVE` | 403 | Merchant sign-in refused: none of the user's merchants has gone live (draft) |
| service codes | as returned | Passed through from the owning service, e.g. `ck_appr_four_eyes`, `uq_approval_once`; the portal shows "plain words (code)" |

### Idempotency (rule 12)

- Every `POST`, `PATCH` and `DELETE` carries an `Idempotency-Key` (UUID) generated once per
  submission. A retry of the same submission sends the same key.
- The same key with the same body within 24 h returns the **first response** again and changes
  nothing. The same key with a different body → 422 `IDEMPOTENCY_CONFLICT`.

### Versions (rule 13)

- Every edit of an existing record sends the version it was based on: `updated_at` (ISO-8601 UTC as
  read) or, for ledger accounts, `version`.
- A mismatch → 409 `STALE_VERSION` with the current record in `data`. The portal shows "Changed by
  someone else" with the fresh values and never retries automatically.

### Records

- JSON records use the **column names** of the owning table (`snake_case`), plus read-only display
  fields the BFF joins in (`merchant_name`, `user_name` …). Writing a display field → 422
  `UNKNOWN_FIELD`. The `/auth/*` bodies keep their existing camelCase names.
- Ids: `public_id` (UUIDv7) where the record has one, otherwise `id` (rule 9).
- Timestamps ISO-8601 UTC with `Z`; dates `YYYY-MM-DD`. The portal displays East Africa Time (rule 8).
- `is_deleted = 1` rows never appear (rule 10).
- Statuses and types are strings whose values come from the services (rule 7); the portal maps them
  to labels and may meet values it doesn't know.

### Money (rule 5)

- Amounts are **decimal strings of whole currency units**, never JSON numbers:
  `{ "amount": "12500", "fee_amount": "150", "currency": "KES" }`.
- Inputs reject fractions, exponents and separators (`"12,500"`, `"12500.50"`, `"1e3"` → 422).
- Fees, routes and limits are calculated by the services; the BFF returns previews, never the portal.

### Protected data (X-04, rule 11, 16)

- Phone, account and destination numbers are returned only as their `*_masked` value.
- Responses never contain `*_hash`, `*_enc`, secrets or credentials (vault paths only).
- Phone searches go in a `POST` body (see Search), never in a URL.

### Lists (X-06)

`GET` lists return:

```json
{ "items": [], "page": 1, "pageSize": 25, "totalItems": 132, "totalPages": 6 }
```

| Param | Rule |
| --- | --- |
| `page` | ≥ 1, default 1 |
| `pageSize` | 1–100, default 25 |
| `sort` | `field:asc` or `field:desc`, comma-separated; default newest first (`created_at:desc`) |
| `search` | Free text over the list's text fields |
| `from`, `to` | ISO-8601 UTC instants; `from` inclusive, `to` exclusive. The portal converts EAT days |
| column filters | `status`, `merchant_id`, `currency` … exact match on columns the list's indexes support; anything else → 422 |

Totals a screen shows for a filter come from the BFF (a `totals` object beside `items` where the
feature says so), never from summing one page.

Decided 2026-11-12 (CREAW list layout: stat tiles, toolbar, sortable columns, row menus): these
lists sort by the fields named, any other `sort` field → 422, and return the counts their stat
tiles show, over the whole list whatever the filter.

| List | `sort` fields | Counts beside `items` |
| --- | --- | --- |
| `/staff` | `name`, `status`, `updated_at` | `totals` per account status |
| `/audit-logs` | `created_at`, `action` | `totals: { all, today, last_7_days, failed_logins_7_days }` (today in EAT) |
| `/merchants` | `trading_name`, `stage`, `created_at` | `totals` per stage |
| `/collections/requests` | `created_at`, `amount`, `status`, `merchant_transaction_id` | `totals` per status |
| `/collections/payments` | `received_at`, `amount`, `status` | `totals` per status, `unposted` |
| `/collections/suspense-cases` | `created_at`, `sla_deadline_at`, `amount` | `totals` per status, `overdue_open` |
| `/collections/webhooks` | `created_at`, `attempt_count`, `next_attempt_at` | `totals` per status |
| `/collections/pushes` | `sent_at`, `amount` | `totals` per status |

#### Money cards (decided 2026-11-13)

Lists with money columns also return `money` beside `items`: named sums for the list's money cards,
each an array of `{ currency, count, amount }` (whole-unit strings; `count` is the rows summed).
Unlike `totals`, these follow the list's **filters**, so the cards add up the rows the user is
looking at; paging and sort don't change them. The BFF sums; the portal never adds up a page.

| List | `money` keys |
| --- | --- |
| `/collections/requests` | `requested` (every matching request), `paid` (matching and SUCCESS) |
| `/collections/payments` | `received` (with `fee_amount` per currency), `unposted` (matching and not yet posted) |
| `/collections/suspense-cases` | `held`: matching cases over a received payment; cases over a raw C2B message (amount may have cents) aren't summed, their number is `raw_cases` beside `money` |
| `/collections/pushes` | `pushed` (every matching attempt), `paid` (matching and SUCCESS) |
| `/payouts` | `total` (amount, with `fee_amount` per currency), `paid` (matching and SUCCESS), `in_flight` (matching and not yet ended: not SUCCESS, FAILED, CANCELLED or RETURNED) |
| `/payouts/batches` | `total` (`total_amount` of matching batches) |
| `/payouts/approvals` | `waiting` (`total_debit` of matching items in the chosen queue) |
| `/payouts/attention` | `at_stake` (`amount` of matching payouts) |
| `/payouts/screening` | `held` (`amount` of the payouts behind matching results, each payout once) |

---

## Authentication

The existing two-step sign-in is kept (decided 2026-11-11): a password, then a one-time code sent by
SMS or email. The spec's TOTP is not used. Only `/auth/otp/verify` and `/auth/refresh` issue tokens.
All `/auth/*` routes are `POST` except `GET /auth/me`; all are public except `/auth/me` and
`/auth/logout`.

| Method | Path | Body | `data` on success | Errors |
| --- | --- | --- | --- | --- |
| POST | `/auth/login` | `{ "username", "password" }` (username or email, any case) | `{ "challengeId", "maskedPhone", "maskedEmail" }` | 403 wrong credentials (message says attempts left) · 403 `CHANNEL_BLOCKED` · 423 locked |
| POST | `/auth/otp/verify` | `{ "challengeId", "code" }` | `TokenPair` | 403 wrong code · 410 expired or 5 wrong codes |
| POST | `/auth/otp/resend` | `{ "challengeId" }` | `null` | 410 expired |
| POST | `/auth/refresh` | `{ "refreshToken" }` (no `Authorization`) | `TokenPair` | 401 expired, revoked or reused |
| POST | `/auth/password-reset/request` | `{ "email" }` | `{ "maskedPhone", "expiresAt" }` | Same response whether or not the email is registered |
| POST | `/auth/password-reset/verify` | `{ "email", "code" }` | `null` | 401 invalid, expired or locked code |
| POST | `/auth/password-reset/confirm` | `{ "email", "code", "newPassword" }` | `null` | 401 · 422 `PASSWORD_TOO_WEAK`, `PASSWORD_REUSED` |
| POST | `/auth/logout` | `{ "refreshToken", "allDevices" }` + access token | `null` | Always 200 |
| GET | `/auth/me` | — | `{ "user", "grants", "roles" }` | 401 · 403 no grants |

`TokenPair` = `{ "token", "expireAt", "refreshToken", "refreshExpireAt" }` (expiry times carry no
offset; the portal reads them with `PORTAL_API_UTC_OFFSET`). Access tokens last 30 min, refresh tokens
7 days from sign-in; rotation on every refresh with a 10 s grace; reuse after that revokes every
session.

`/auth/me`:

```json
{
  "user": {
    "id": 7,
    "first_name": "Achieng",
    "middle_name": null,
    "last_name": "Odera",
    "username": "achieng.odera",
    "email": "achieng.odera@onwards.example",
    "phone_number": "••••••5521",
    "status": "ACTIVE",
    "password_change_required": false
  },
  "grants": [{ "permissionCode": "psp.payout.view" }],
  "roles": ["Payout operator"]
}
```

PSP rules (X-01):

- Only `user_type = 'STAFF'` accounts with `status = 'ACTIVE'` sign in today; anything else answers
  like a wrong password (no account existence leak). Merchant users join once the merchant portal
  ships (see *Merchant portal (draft)*).
- An active `BLOCKED` row in `user_channel_access` for `BACK_OFFICE` → 403 `CHANNEL_BLOCKED` after
  the password is checked.
- 5 wrong passwords lock sign-in for 15 min (423); unknown usernames are counted the same way.
- `password_change_required` true → the portal sends the user through the password reset flow before
  any other page (see Open questions).
- `LOGIN_SUCCESS` and `LOGIN_FAILED` are audit actions written by the BFF.
- Grants come from active `role_assignment` → `role` → `role_permission` → `permission` rows, on
  every request.

---

## Staff and roles

Administration of staff accounts (`psp.staff.manage`). Roles are platform-defined: the portal never
creates, edits or deletes a role.

### Staff — `/staff`

| Call | Body or query | Notes |
| --- | --- | --- |
| GET `/staff` | list params; filters `status`, `role_code`, `channel_status` | Staff accounts (`user_type = 'STAFF'`) |
| GET `/staff/:id` | — | One account with `roles` and `channel_access` |
| POST `/staff` | `{ first_name, middle_name?, last_name, username, email, phone_number }` | Creates (or reuses) the `person` and a STAFF `user_account` with `status = 'PENDING'`; the BFF sends a set-password code. 201 |
| PATCH `/staff/:id` | `{ first_name?, middle_name?, last_name?, email?, phone_number?, updated_at }` | Edit details; 409 on a stale `updated_at` |
| POST `/staff/:id/status` | `{ status: "ACTIVE" \| "SUSPENDED", reason, updated_at }` | Suspending revokes the account's sessions. 403 `SELF_ACCESS` on yourself |
| POST `/staff/:id/roles` | `{ role_code }` | Assign a staff role. 422 `STAFF_ROLE_ONLY`, 422 `DUPLICATE`, 403 `SELF_ACCESS` |
| DELETE `/staff/:id/roles/:roleCode` | — | Remove a role. 403 `SELF_ACCESS`; 404 if not assigned |
| POST `/staff/:id/channel-access` | `{ channel: "BACK_OFFICE", status: "BLOCKED" \| "ACTIVE", reason }` | Block or unblock sign-in on a channel; blocking revokes sessions. 403 `SELF_ACCESS` |

Staff row:

```json
{
  "id": 7,
  "username": "achieng.odera",
  "first_name": "Achieng",
  "middle_name": null,
  "last_name": "Odera",
  "email": "achieng.odera@onwards.example",
  "phone_number_masked": "••••••5521",
  "status": "ACTIVE",
  "status_description": null,
  "roles": [{ "code": "PSP_COO", "name": "COO" }],
  "channel_access": [{ "channel": "BACK_OFFICE", "status": "ACTIVE", "status_description": null }],
  "created_at": "2026-11-02T08:15:00Z",
  "updated_at": "2026-11-10T12:40:11Z"
}
```

Rules:

- `username` matches `^[a-z0-9][a-z0-9._-]{2,59}$`, stored lower-case; `email` lower-case; phone
  normalised to E.164 digits. `username`, `email` and `phone_number` are unique → 422 `DUPLICATE` on
  the field. An existing `person` with the same email or phone is reused, never duplicated.
- Reasons are required (trimmed, 3–255 characters) for suspending, reactivating and channel changes;
  they are stored in `status_description`.
- Nobody changes their own status, roles or channel access (`SELF_ACCESS`).
- Only roles whose `audience` is `STAFF` can be assigned to staff.

### Roles — `/roles`

**Status: editing approved 2026-11-12.** Decided with it: `psp.role.manage` (PSP administrators)
creates and edits roles; any role may be edited, built-in ones included, but never one the caller
holds, and built-in roles can't be deleted; no second approver. Reading roles is unchanged. Decided 2026-11-12: the
portal adopts CREAW's Roles & permissions page (Roles, Permissions catalogue, role × permission
matrix with review before save) and may create roles and change the permissions a role holds.
Permission codes stay platform-defined: the portal checks fixed codes, so it never creates one.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/roles` | — | `psp.staff.manage` or `psp.audit.view` | Every role: `{ id, code, name, description, audience: "STAFF" \| "MERCHANT", is_system, permissions: [code], member_count, updated_at }` |
| GET `/permissions` | — | as above | The catalogue: `[{ code, name, description, audience, area }]`, `area` grouping the matrix (Onboarding, Collections, Payouts, Finance, Administration, Merchant portal) |
| POST `/roles` | `{ code, name, description, audience, permissions: [code] }` | `psp.role.manage` | `code` `^[A-Z][A-Z0-9_]{2,39}$`, unique (422 `DUPLICATE`). Permissions must match the audience (422 `AUDIENCE_MISMATCH`) |
| PATCH `/roles/:id` | `{ name, description, updated_at }` | `psp.role.manage` | Code and audience never change |
| POST `/roles/permissions` | `{ changes: [{ role_id, updated_at, grant: [code], revoke: [code] }] }` | `psp.role.manage` | The matrix save: every change applies or none (one audit row per role). Refusals below |
| DELETE `/roles/:id` | `{ updated_at }` | `psp.role.manage` | Only a role with no members and `is_system = false` (422 `ROLE_IN_USE`, `SYSTEM_ROLE`) |

Refusals: 403 `SELF_ROLE` (changing a role you hold), 422 `AUDIENCE_MISMATCH` (a `merchant.*` code
on a staff role or the reverse), 422 `UNKNOWN_PERMISSION`, 409 `STALE_VERSION`. Every change writes
the audit log with the permissions before and after.

---

## Audit log

Read-only (X-05). `psp.audit.view`. Rows are never edited or deleted.

| Call | Query | Notes |
| --- | --- | --- |
| GET `/audit-logs` | list params; `user_account_id`, `organisation_id`, `action`, `entity_type`, `entity_id`, `from`, `to` | Newest first |
| GET `/audit-logs/:id` | — | One row |

Detail pages build their History tab from `GET /audit-logs?entity_type=<type>&entity_id=<id>`; that
read needs the page's own view permission instead of `psp.audit.view`.

```json
{
  "id": 9031,
  "user_account_id": 7,
  "user_name": "Achieng Odera",
  "api_client_id": null,
  "organisation_id": 12,
  "organisation_name": "Acme Traders Ltd",
  "channel": "BACK_OFFICE",
  "action": "STAFF_ROLE_ASSIGNED",
  "entity_type": "user_account",
  "entity_id": 21,
  "old_values": null,
  "new_values": { "role_code": "PSP_COO" },
  "ip_address": "10.0.4.17",
  "user_agent": "Mozilla/5.0 …",
  "created_at": "2026-11-10T12:40:11Z"
}
```

- `old_values` and `new_values` are JSON objects with ID and phone numbers masked; secrets never
  appear.
- Every portal write records exactly one row (written by the BFF), with `channel = 'BACK_OFFICE'`.

---

## Search

Global search (X-03). Any signed-in user; results are limited to what the caller may view.

`POST /search` with `{ "query": "SJK3L9XQ2P" }` (a `POST` so phone numbers never appear in a URL or
access log).

```json
{
  "detected": ["RECEIPT", "MERCHANT"],
  "results": [
    {
      "kind": "RECEIVED_PAYMENT",
      "id": "0193a2b5-2a3b-7c4d-8e5f-6a7b8c9d0e11",
      "title": "SJK3L9XQ2P",
      "subtitle": "Acme Traders Ltd · Paybill 400200",
      "status": "ALLOCATED",
      "amount": "12500",
      "currency": "KES",
      "occurred_at": "2026-11-10T09:12:44Z"
    }
  ]
}
```

| Detected | Input | Searches | `kind` of results |
| --- | --- | --- | --- |
| `REFERENCE` | 9–11 digits (spaces, dashes and NBSP removed) passing the Damm check | `payment_reference.reference_code` on every paybill | `REFERENCE` |
| `INVALID_REFERENCE` | 9–11 digits failing the Damm check and not a phone number | nothing; `results` is empty | — |
| `PHONE` | A Kenyan mobile number (`07…`, `01…`, `+254…`, `254…`) | `payer_msisdn_hmac`, `msisdn_hmac` after E.164 + HMAC in the BFF | `PAYMENT_REQUEST`, `RECEIVED_PAYMENT`, `PAYOUT` |
| `RECEIPT` | 8–20 upper-case letters and digits with at least one of each | `provider_transaction_id` on received payments, C2B messages and payout attempts | `RECEIVED_PAYMENT`, `PAYOUT` |
| `PUBLIC_ID` | A UUID | `payout.public_id`, `payment_request.public_id` | `PAYOUT`, `PAYMENT_REQUEST` |
| `LEDGER_ENTRY` | `LE-<digits>` | `ledger_entry.ledger_entry_id` | `LEDGER_ENTRY` |
| `MERCHANT` | Any text of 2+ characters | `legal_name`, `trading_name`, `registration_number`, `merchant_code` | `MERCHANT` |
| `CLIENT_REFERENCE` | Any text of 3+ characters without spaces | `payout.client_reference`, `payment_request.merchant_transaction_id` | `PAYOUT`, `PAYMENT_REQUEST` |

An input can match several (`0712345678` may be a phone and a reference); `detected` lists every kind
searched, most specific first. At most 20 results. `id` is the record's `public_id` where it has one,
as a string.

---

## Merchant portal (draft)

Added 2026-11-11 when the merchant portal came into scope (spec → *Merchant portal features*). A
draft for review with the BFF team; nothing below is built yet.

### Who signs in

- Sign-in is the same flow (`/auth/login` → `/auth/otp/verify` → `/auth/me`). It accepts `STAFF`
  accounts on channel `BACK_OFFICE` and `ORGANISATION_USER` accounts with at least one ACTIVE
  `organisation_user` link to a **live** merchant on channel `MERCHANT_PORTAL`. Links to merchants still
  in onboarding are ignored; none left → 403 `MERCHANT_NOT_LIVE` after the password check. A block on
  the account's channel → 403 `CHANNEL_BLOCKED`.
- `/auth/me` adds:

```json
{
  "account_type": "STAFF | ORGANISATION_USER",
  "organisations": [{ "id": 12, "trading_name": "Acme Traders", "merchant_code": "ACME", "status": "ACTIVE" }],
  "active_organisation_id": 12
}
```

  `organisations` and `active_organisation_id` are empty/null for staff. For a merchant user,
  `grants` are the `merchant.*` codes of their roles **in the active organisation**.

### Organisation context

| Call | Body | Notes |
| --- | --- | --- |
| POST `/auth/organisation` | `{ "organisation_id": 12 }` | Sets the session's active organisation; 404 if the user has no ACTIVE link to it. Grants are re-read from it |

Every `/merchant/*` route is scoped to the session's active organisation by the BFF. No request
names an organisation; a record of another organisation answers 404. Audit rows carry
`channel = 'MERCHANT_PORTAL'` and the active `organisation_id`.

### Route families (to be detailed per feature)

| Feature | Routes | Permission |
| --- | --- | --- |
| MER-01 | GET `/merchant/dashboard` | `merchant.dashboard.view` |
| MER-02 | GET `/merchant/payment-requests[/:publicId]`, `/merchant/received-payments[/:id]`, POST `/merchant/references/lookup` | `merchant.collection.view` |
| MER-03 | GET `/merchant/payouts[/:publicId]`; POST `/merchant/payouts/preview`, `/merchant/payouts` | view · `merchant.payout.create` |
| MER-04 | POST `/merchant/payout-batches` (file); GET `/merchant/payout-batches[/:id]`; POST `/merchant/payout-batches/:id/cancel` | `merchant.payout.upload` |
| MER-05 | GET `/merchant/approvals`; POST `/merchant/approvals/:subjectType/:id` `{ decision, comment }` | `merchant.payout.approve` |
| MER-06 | GET/POST `/merchant/beneficiaries`, POST `/merchant/beneficiaries/:id/name-enquiry`, PATCH `/merchant/beneficiaries/:id` | `merchant.beneficiary.manage` |
| MER-07 | GET `/merchant/accounts`, `/merchant/accounts/:id/statement?format=json\|csv\|pdf` | `merchant.statement.view` |
| MER-08 | GET `/merchant/webhooks`; POST `/merchant/webhooks/:id/resend`; PATCH `/merchant/settings/webhooks` | view · `merchant.webhook.manage` |
| MER-09 | GET/POST `/merchant/api-clients`; POST `/merchant/api-clients/:id/rotate`, `/status` | `merchant.apikey.manage` |
| MER-10 | GET/POST `/merchant/users`; POST `/merchant/users/:id/roles`, `/status` | `merchant.user.manage` |
| MER-11 | GET `/merchant/suspense`; POST `/merchant/suspense/:id/flag` `{ note }` | view · `merchant.suspense.flag` |

## Feature routes

Added by the feature briefs as they are built, one section per area:

- Onboarding (`ONB-*`): below (ONB-01 to ONB-10)
- Collections (`COL-*`): below (COL-01 to COL-08)
- Payouts (`PAY-*`): brief 03
- Finance (`FIN-*`): brief 04

### Onboarding — `/merchants`

Decided 2026-11-12, building on `identity.sql` as it stands (no new columns):

- **KYB status** is the status of the merchant's `psp` row in `organisation_product`
  (`product_role = 'MERCHANT'`): `PENDING` (in review), `ACTIVE` (approved) or `REJECTED`, the
  reason in `status_description`.
- **Who captured and who approved, and when,** come from the audit log (`MERCHANT_CREATED`,
  `KYB_APPROVED`); the BFF joins them in as `created_by` and `kyb_decided_by`.
- **PSP features** are `organisation_product` rows for products `PSP_COLLECTION` and `PSP_PAYOUT`,
  status `ACTIVE` or `SUSPENDED`, the reason in `status_description`.
- **Dropped from the spec for now:** risk rating, check types and the sanctions rule, document hash,
  issue and expiry dates, ownership percentage.

Every route needs `psp.merchant.view` unless the table says otherwise.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/merchants/options` | — | view | Reference lists: `countries` `[{ code, name }]`, `organisation_types`, `address_types`, `relationships`, `id_types`, `document_types` `{ organisation: [...], person: [...] }`, each `[{ code, name }]` |
| GET `/merchants` | list params; `stage`, `kyb_status`, `country_code`, `from`, `to`, `search` | view | Newest first; each item a merchant row (below) |
| GET `/merchants/board` | `search`, `country_code` | view | `{ stages: [{ stage, total, items }] }`, up to 20 merchant rows per stage, newest first |
| GET `/merchants/:id` | — | view | The profile (below) |
| POST `/merchants` | organisation fields + `addresses[]` + `people[]` | `psp.merchant.edit` | Capture (ONB-03). 201 with the profile. A known `(country_code, registration_number)` → 422 `DUPLICATE` with `data: { id }` of the existing merchant |
| PATCH `/merchants/:id` | organisation fields + `updated_at` | `psp.merchant.edit` | 409 `STALE_VERSION` on an old version |
| POST `/merchants/:id/addresses` | one address | `psp.merchant.edit` | Replaces the address of that `address_type` (one per type) |
| POST `/merchants/:id/people` | one person + `relationship`, `position_title` | `psp.merchant.edit` | A person known by ID document, phone or email is reused |
| DELETE `/merchants/:id/people/:linkId` | — | `psp.merchant.edit` | Removes the link, not the person |
| POST `/merchants/:id/documents` | `{ owner_type, person_id?, document_type, document_number?, file: { name, mime_type, size_bytes, content_base64 } }` | `psp.merchant.edit` | Stored in object storage by the BFF; status `UPLOADED`. PDF, JPEG or PNG, at most 10 MB |
| GET `/merchants/:id/documents/:docId/file` | — | view | `{ url, expires_at }`: a short-lived link to preview the file |
| POST `/merchants/:id/documents/:docId/review` | `{ decision: "ACCEPTED" \| "REJECTED", reason?, updated_at }` | `psp.kyb.review` | A rejection needs a reason (3–255) |
| POST `/merchants/:id/checks` | `{ subject_type: "ORGANISATION" \| "PERSON" \| "DOCUMENT", subject_id, mode: "RUN" \| "MANUAL", result?, note? }` | `psp.kyb.review` | `RUN` asks the provider for the subject; `MANUAL` records `provider = 'MANUAL'` with `result` and a note (3–255). Exactly one subject |
| POST `/merchants/:id/kyb` | `{ decision: "APPROVE" \| "REJECT", reason?, updated_at }` | `psp.kyb.approve` | ONB-05, rules below |
| POST `/merchants/:id/features` | `{ feature: "COLLECTION" \| "PAYOUT", action: "ENABLE" \| "SUSPEND" \| "REACTIVATE", reason? }` | `psp.feature.manage` | ONB-06, rules below |

History: `GET /audit-logs?entity_type=organisation&entity_id=:id` with `psp.merchant.view`.

Merchant row (list and board items):

```json
{
  "id": 1,
  "legal_name": "Acme Traders Limited",
  "trading_name": "Acme Traders",
  "registration_number": "PVT-2019-001234",
  "country_code": "KE",
  "merchant_code": "ACME",
  "status": "ACTIVE",
  "kyb_status": "ACTIVE",
  "stage": "LIVE",
  "effective_status": "ACTIVE",
  "features": [{ "feature": "COLLECTION", "status": "ACTIVE" }],
  "document_count": 3,
  "created_at": "2026-03-10T09:00:00Z",
  "updated_at": "2026-03-12T09:00:00Z"
}
```

Profile (`GET /merchants/:id`): every field of the merchant row, with `features` in its fuller form,
plus the following:

```json
{
  "id": 1,
  "legal_name": "Acme Traders Limited",
  "trading_name": "Acme Traders",
  "organisation_type": "PRIVATE_COMPANY",
  "registration_number": "PVT-2019-001234",
  "tax_number": "P051234567X",
  "email": "accounts@acme.example",
  "phone_number": "254720000001",
  "website": "https://acme.example",
  "country_code": "KE",
  "status": "ACTIVE",
  "status_description": null,
  "kyb_status": "ACTIVE",
  "kyb_status_description": null,
  "kyb_decided_by": { "id": 4, "name": "Achieng Odera", "at": "2026-03-12T09:00:00Z" },
  "created_by": { "id": 3, "name": "Brian Otieno", "at": "2026-03-10T09:00:00Z" },
  "stage": "LIVE",
  "effective_status": "ACTIVE",
  "merchant_code": "ACME",
  "document_count": 3,
  "addresses": [{ "address_type": "REGISTERED", "address_line1": "…", "address_line2": null, "city": "Nairobi", "region": null, "postal_code": "00100", "country_code": "KE" }],
  "people": [{ "link_id": 7, "person_id": 21, "relationship": "DIRECTOR", "position_title": "Managing director", "first_name": "…", "middle_name": null, "last_name": "…", "id_type": "NATIONAL_ID", "id_number": "12345678", "phone_number": "2547…", "email": "…" }],
  "features": [{ "feature": "COLLECTION", "status": "ACTIVE", "status_description": null, "synced": true }],
  "documents": [{ "id": 3, "owner_type": "ORGANISATION", "person_id": null, "owner_name": "Acme Traders", "document_type": "CR12", "document_number": "CR12-2026-001", "mime_type": "application/pdf", "file_size_bytes": 182334, "status": "ACCEPTED", "status_description": null, "uploaded_by": "Brian Otieno", "reviewed_by": "Achieng Odera", "reviewed_at": "…", "created_at": "…", "updated_at": "…" }],
  "checks": [{ "id": 9, "subject_type": "ORGANISATION", "subject_id": 1, "subject_name": "Acme Traders", "provider": "BUSINESS_REGISTRY", "result": "PASS", "note": null, "checked_by": null, "created_at": "…" }],
  "created_at": "2026-03-10T09:00:00Z",
  "updated_at": "2026-03-12T09:00:00Z"
}
```

Checks are newest first; `note` is the manual check's note, `checked_by` the staff member who recorded it (null for provider runs). Person details (names, ID numbers, phones) show in full to `psp.merchant.view` (spec X-04).

Rules:

- **Stage** (ONB-01), derived, never stored: `CAPTURED` (KYB `PENDING`, no documents), `KYB_IN_REVIEW`
  (`PENDING`, at least one document), `KYB_REJECTED`, `APPROVED` (`ACTIVE`, no feature yet),
  `CONFIGURING` (a feature exists, none live yet), `LIVE` (a feature is live in its service:
  collection when the merchant is `ACTIVE` in identity, the feature is ACTIVE and synced, and it has
  an ACTIVE service and an ACTIVE paybill link; payout when the merchant is `ACTIVE`, the feature is
  ACTIVE and synced, and `payouts_enabled`).
- **Effective status** (ONB-02): `CLOSED` if deleted; else the organisation status if not `ACTIVE`;
  else `KYB_PENDING` if KYB is not `ACTIVE`; else `ACTIVE`, or `SUSPENDED` when every feature is.
- **Capture** (ONB-03): `country_code` from `options`; `(country_code, registration_number)` unique;
  emails lower-case, phones E.164 digits, ID numbers upper-case without spaces; at most one address
  per type; at least one person. Writes `MERCHANT_CREATED` with the capturing user.
- **Documents** (ONB-04): owned by the organisation or one of its people; reviewing needs
  `UPLOADED`; a check has exactly one subject; results `PASS`, `FAIL`, `REVIEW`, `ERROR`.
- **KYB decision** (ONB-05): only while `PENDING`; 403 `KYB_MAKER_CHECKER` when the approver captured
  the merchant (the `MERCHANT_CREATED` audit row); approval refused with 422 `KYB_BLOCKED` while any
  document is `UPLOADED` or the latest check of any subject is `FAIL`, `REVIEW` or `ERROR` (`errors`
  list each blocker); a rejection needs a reason. Approval sets the KYB row and the organisation
  `ACTIVE` and writes `KYB_APPROVED`; rejection writes `KYB_REJECTED`.
- **Features** (ONB-06): 422 `FEATURE_NOT_ALLOWED` unless KYB is `ACTIVE` and the organisation is
  `ACTIVE`; suspending and reactivating need a reason; suspending stops new transactions, never ones
  in flight. A new feature is `synced: false` until its service has the merchant (`identity_synced_at`);
  the portal shows "Waiting for sync" until then.


### Onboarding setup and access — ONB-07 to ONB-10

Decided 2026-11-12:

- **Setup waits for sync.** The Collection and Payout routes answer `{ "synced": false }` until the
  feature is switched on and its service has the merchant (`identity_synced_at`); writes before then
  → 422 `SERVICE_NOT_SYNCED`.
- **Copied identity fields are read-only** on both tabs (`trading_name`, `country_code`,
  `identity_status`): sending one → 422 `UNKNOWN_FIELD`.
- **Merchant roles are per merchant:** identity adds `organisation_id` to `role_assignment`.
- **API clients:** identity adds `previous_secret_hash`, `previous_secret_expires_at` and
  `last_used_at` to `api_client`. Rotation keeps the old secret working for 24 hours.
- **No other new columns:** who invited a user comes from the audit log (`MERCHANT_USER_INVITED`);
  a user is the merchant's owner when their person is linked as `BENEFICIAL_OWNER`; unlocking clears
  the sign-in lockout the BFF keeps; services have no name (`merchant_service` has none), so they
  show by `service_code`.
- **API client roles:** `MERCHANT_VIEWER` and `MERCHANT_MAKER` only. Integration apps never approve
  (spec, merchant portal rules) and don't manage users or keys.
- **Token TTL:** 300 to 86 400 seconds (default 3 600).

Every route needs `psp.merchant.view`; writes need the permission in the table.

| Call | Body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/merchants/:id/collection` | — | view | Collection setup (below), or `{ synced: false }` |
| PATCH `/merchants/:id/collection` | `merchant_code`, `industry_mcc`, `collection_webhook_url`, `updated_at` | `psp.merchant.edit` | ONB-07 rules below |
| POST `/merchants/:id/collection/services` | `service_code`, `currency`, `is_default`, `notify_customer`, `allows_reversal`, `allows_partial_payment`, `allows_overpayment`, `min_amount`, `max_amount` | `psp.merchant.edit` | Status `ACTIVE` |
| PATCH `/merchants/:id/collection/services/:serviceId` | the same fields (not `service_code`) + `status` (`ACTIVE` \| `DISABLED`) + `updated_at` | `psp.merchant.edit` | |
| POST `/merchants/:id/collection/services/:serviceId/fee-plans` | `fee_plan_id`, `fee_paid_by_customer`, `effective_from`, `effective_to?` | `psp.fee.manage` | Windows don't overlap; plan currency = service currency |
| PATCH `/merchants/:id/collection/services/:serviceId/fee-plans/:assignmentId` | `effective_to`, `updated_at` | `psp.fee.manage` | Ends an open window, so a later plan can follow |
| POST `/merchants/:id/collection/paybills` | `collection_account_id`, `accept_merchant_prefix`, `accept_generated_ref` | `psp.merchant.edit` | One link per paybill; at least one method |
| PATCH `/merchants/:id/collection/paybills/:linkId` | `accept_merchant_prefix`, `accept_generated_ref`, `status` (`ACTIVE` \| `DISABLED`), `updated_at` | `psp.merchant.edit` | |
| GET `/merchants/:id/payout` | — | view | Payout setup (below), or `{ synced: false }` |
| PATCH `/merchants/:id/payout` | `approval_required`, `approval_threshold`, `per_payout_limit`, `daily_limit`, `payout_webhook_url`, `webhook_retry_policy_id`, `updated_at` | `psp.merchant.edit` | ONB-08 rules below |
| POST `/merchants/:id/payout/fee-plans` | `destination_type` (null = all), `fee_plan_id`, `effective_from`, `effective_to?` | `psp.payout.fee_manage` | No overlap per destination type |
| PATCH `/merchants/:id/payout/fee-plans/:assignmentId` | `effective_to`, `updated_at` | `psp.payout.fee_manage` | |
| POST `/merchants/:id/payout/settlement-accounts` | `destination_type` (`BANK_ACCOUNT` \| `MOBILE_MONEY`), `country_code`, `display_name`, `bank_code` + `account_number`, or `mobile_provider` + `phone_number` | `psp.merchant.edit` | A beneficiary, `UNVERIFIED`; the number comes back masked only. The same destination twice → 422 `DUPLICATE` |
| POST `/merchants/:id/payout/settlement-accounts/:beneficiaryId/name-enquiry` | — | `psp.merchant.edit` | Asks the provider; `MATCH` → `VERIFIED`, `PARTIAL_MATCH` / `NO_MATCH` → `NAME_MISMATCH`, `ACCOUNT_NOT_FOUND` / `ERROR` → `FAILED` |
| POST `/merchants/:id/payout/settlement-accounts/:beneficiaryId/designate` | `updated_at` | `psp.merchant.edit` | Makes it the settlement account; replaces the current one of the same country |
| POST `/merchants/:id/payout/enabled` | `{ enabled, reason?, updated_at }` | `psp.payout.enable` | Switches `payouts_enabled` |
| POST `/merchants/:id/payout/auto-approval` | `{ enabled, reason, updated_at }` | `psp.payout.enable` | Switches `auto_approve_staff_payouts` (decided 2026-11-12, below). Reason (3–255) both ways; audited |
| GET `/merchants/:id/users` | — | view | `{ items, roles }`: the merchant's users and the merchant roles to offer |
| POST `/merchants/:id/users` | `first_name`, `middle_name?`, `last_name`, `email`, `phone_number?`, `job_title?`, `roles[]` | `psp.merchant.edit` | Invites: `organisation_user` `INVITED`; a person with the same phone or email is reused |
| PATCH `/merchants/:id/users/:userId` | `roles[]?`, `job_title?`, `updated_at` | `psp.merchant.edit` | Replaces the user's roles at this merchant |
| POST `/merchants/:id/users/:userId/status` | `{ action: "SUSPEND" \| "REACTIVATE", reason, updated_at }` | `psp.merchant.edit` | At this merchant only |
| DELETE `/merchants/:id/users/:userId` | — | `psp.merchant.edit` | Removes the user from this merchant; other merchants untouched |
| POST `/merchants/:id/users/:userId/unlock` | — | `psp.merchant.edit` | Clears the sign-in lockout |
| POST `/merchants/:id/users/:userId/password-change` | — | `psp.merchant.edit` | Sets `password_change_required` |
| GET `/merchants/:id/api-clients` | — | view | `{ items, roles }` |
| POST `/merchants/:id/api-clients` | `name`, `environment` (`SANDBOX` \| `LIVE`), `allowed_ips[]`, `access_token_ttl_seconds`, `roles[]` | `psp.merchant.edit` | 201 `{ client, client_secret }`: the only time the secret is returned |
| PATCH `/merchants/:id/api-clients/:clientId` | `name?`, `allowed_ips?`, `access_token_ttl_seconds?`, `roles?`, `updated_at` | `psp.merchant.edit` | |
| POST `/merchants/:id/api-clients/:clientId/rotate` | `updated_at` | `psp.merchant.edit` | `{ client, client_secret }`; the old secret works until `previous_secret_expires_at` |
| POST `/merchants/:id/api-clients/:clientId/status` | `{ action: "SUSPEND" \| "REACTIVATE" \| "REVOKE", reason, updated_at }` | `psp.merchant.edit` | `REVOKED` is final |

Collection setup (`GET /merchants/:id/collection`, once synced):

```json
{
  "synced": true,
  "trading_name": "Acme Traders",
  "country_code": "KE",
  "identity_status": "ACTIVE",
  "merchant_code": "ACME",
  "industry_mcc": "5411",
  "collection_webhook_url": "https://acme.example/hooks/collection",
  "updated_at": "2026-03-13T09:00:00Z",
  "services": [{
    "id": 1, "service_code": "ACME_SHOP", "currency": "KES", "is_default": true,
    "notify_customer": true, "allows_reversal": false, "allows_partial_payment": false,
    "allows_overpayment": false, "min_amount": "10", "max_amount": "250000",
    "status": "ACTIVE", "status_description": null, "updated_at": "…",
    "fee_plans": [{ "id": 1, "fee_plan_id": 1, "fee_plan_code": "COL-STD-KES", "fee_plan_name": "Standard collection (KES)",
      "fee_paid_by_customer": false, "effective_from": "2026-03-13T00:00:00Z", "effective_to": null, "updated_at": "…" }]
  }],
  "paybills": [{
    "id": 1, "collection_account_id": 1, "shortcode": "400200", "name": "Onwards Collections",
    "provider": "M-Pesa", "accept_merchant_prefix": true, "accept_generated_ref": true,
    "status": "ACTIVE", "updated_at": "…"
  }],
  "live": true,
  "options": {
    "currencies": ["KES"],
    "paybills": [{ "id": 1, "shortcode": "400200", "name": "Onwards Collections", "provider": "M-Pesa", "currency": "KES" }],
    "fee_plans": [{ "id": 1, "code": "COL-STD-KES", "name": "Standard collection (KES)", "currency": "KES" }]
  }
}
```

Payout setup (`GET /merchants/:id/payout`, once synced):

```json
{
  "synced": true,
  "trading_name": "Acme Traders",
  "country_code": "KE",
  "identity_status": "ACTIVE",
  "currency": "KES",
  "payouts_enabled": true,
  "auto_approve_staff_payouts": false,
  "approval_required": true,
  "approval_threshold": "50000",
  "per_payout_limit": "150000",
  "daily_limit": "1000000",
  "payout_webhook_url": "https://acme.example/hooks/payout",
  "webhook_retry_policy_id": 1,
  "updated_at": "…",
  "fee_plans": [{ "id": 1, "destination_type": null, "fee_plan_id": 4, "fee_plan_code": "PAY-STD-KES",
    "fee_plan_name": "Standard payout (KES)", "effective_from": "…", "effective_to": null, "updated_at": "…" }],
  "settlement_accounts": [{
    "id": "0193…", "destination_type": "BANK_ACCOUNT", "country_code": "KE", "display_name": "Acme Traders Ltd",
    "bank_code": "01", "bank_name": "KCB Bank", "mobile_provider": null, "destination_masked": "••••••7812",
    "verified_name": "ACME TRADERS LTD", "verification_status": "VERIFIED", "verified_at": "…",
    "is_settlement_account": true, "status": "ACTIVE", "updated_at": "…",
    "last_enquiry": { "result": "MATCH", "returned_name": "ACME TRADERS LTD", "match_score": 96, "requested_at": "…" }
  }],
  "live": true,
  "options": {
    "retry_policies": [{ "id": 1, "code": "STANDARD", "max_attempts": 8 }],
    "fee_plans": [{ "id": 4, "code": "PAY-STD-KES", "name": "Standard payout (KES)", "currency": "KES" }],
    "destination_types": ["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE", "TILL", "PAYBILL"],
    "banks": [{ "code": "01", "name": "KCB Bank", "country_code": "KE" }],
    "mobile_providers": [{ "code": "SAFKE", "name": "M-Pesa", "country_code": "KE" }]
  }
}
```

A merchant user (`GET /merchants/:id/users` items):

```json
{
  "id": 3, "user_account_id": 40, "person_id": 101,
  "first_name": "Mwangi", "middle_name": null, "last_name": "Karanja",
  "email": "mwangi.karanja@mail.example", "phone_number": "254720100001",
  "job_title": "Managing director", "status": "ACTIVE", "status_description": null,
  "account_status": "ACTIVE", "locked": false, "password_change_required": false,
  "owner": true, "roles": ["MERCHANT_ADMIN", "MERCHANT_CHECKER"],
  "invited_by": { "id": 3, "name": "Brian Otieno", "at": "…" },
  "created_at": "…", "updated_at": "…"
}
```

`roles` (both lists): `[{ code, name, description }]`, merchant roles only.

An API client (`GET /merchants/:id/api-clients` items; never a hash or secret):

```json
{
  "id": 2, "name": "Acme ERP", "environment": "LIVE", "client_id": "live_acme_8f2c41",
  "allowed_ips": ["196.201.214.0/24"], "access_token_ttl_seconds": 3600,
  "roles": ["MERCHANT_MAKER"], "status": "ACTIVE", "status_description": null,
  "previous_secret_expires_at": null, "last_used_at": "2026-11-11T08:15:00Z",
  "created_at": "…", "updated_at": "…"
}
```

Rules:

- **Collection (ONB-07):** `merchant_code` matches `^[A-Z][A-Z0-9]{2,7}$` and is unique across
  merchants (422 `DUPLICATE`); `industry_mcc` is 4 digits; webhook URLs start with `https://`.
  `service_code` (`^[A-Z0-9_]{3,40}$`) is unique per merchant; at most one ACTIVE default service
  (422 on `is_default`); limits are whole numbers with `1 <= min_amount <= max_amount`. A paybill link
  needs at least one payment method and an ACTIVE paybill. A service's fee plan windows don't overlap
  (422 `FEE_PLAN_OVERLAP`); `effective_to` is after `effective_from`; the plan's currency matches the
  service's.
- **Payout (ONB-08):** `currency` is the merchant's payout currency, which the limits, the
  threshold and payout fee plans are in (the portal never derives it). Limits are whole numbers, `per_payout_limit > 0`,
  `daily_limit >= per_payout_limit`, `approval_threshold` whole or null (null = every payout needs
  approval when `approval_required`). Payout fee plan windows don't overlap for the same destination
  type. Only a `VERIFIED` beneficiary can be designated (422 `NOT_VERIFIED`); one ACTIVE settlement
  account per country. Payouts can be enabled only when `identity_status` is `ACTIVE`
  (422 `MERCHANT_NOT_ACTIVE`); disabling needs a reason.
- **Users (ONB-09):** roles are merchant roles, at least one (a staff role → 422
  `MERCHANT_ROLE_ONLY`); a person with the same phone or email is reused; inviting someone already a
  user of this merchant → 422 `DUPLICATE`; removing or suspending acts on this merchant's link and
  role assignments only. Suspending needs a reason. Writes `MERCHANT_USER_INVITED`,
  `MERCHANT_USER_ROLES_CHANGED`, `MERCHANT_USER_SUSPENDED`, `MERCHANT_USER_REACTIVATED`,
  `MERCHANT_USER_REMOVED`, `MERCHANT_USER_UNLOCKED`, `MERCHANT_USER_PASSWORD_CHANGE_REQUIRED`.
- **API keys (ONB-10):** the secret is generated by identity, returned once, stored as an argon2id
  hash; a replayed create or rotate (same `Idempotency-Key`) returns the client with
  `client_secret: null`. LIVE only while the merchant has an ACTIVE feature (422
  `LIVE_NOT_ALLOWED`). `allowed_ips` are IPv4 or IPv6 CIDR ranges; roles as decided above. A REVOKED
  client can't be rotated, reactivated or edited. Suspending and revoking need a reason.

### Collections — `/collections` (COL-01, COL-02)

**Status: approved 2026-11-12.** Built on `psp_collection` in
`docs/sql/Egroup-2026_11_11_20_32_59-dump.sql`. Read-only: no route here writes.

Decided 2026-11-12:

- **Reference codes** follow the database, not the spec's 9–11 digits:
  `ck_payment_reference_code` allows `^[1-9][0-9]{5,11}$` (6–12 digits). The portal strips spaces,
  dashes and non-breaking spaces, checks that shape and the Damm digit (but see open question 8),
  and only then calls the BFF, which checks again (422 `INVALID_REFERENCE`). Global search (X-03)
  keeps 9–11 digits, because there a 10-digit number may be a phone number.
- **Suspense SLA (COL-04, next slice):** the BFF sends each case's `sla_deadline_at`; the portal
  never computes it.
- **Bulk webhook resend (COL-05, next slice):** collections supervisor only; agents resend one
  webhook at a time.

Every route needs `psp.collection.view`. Ids are `public_id` for requests and received payments
(rule 9), `id` for everything else. Money as in *Money*; payers only as `payer_msisdn_masked`.

| Call | Query | Notes |
| --- | --- | --- |
| GET `/collections/options` | — | `paybills: [{ id, shortcode, name, account_type, provider_code, provider_name, currency, status }]` for filters and the reference lookup; `merchants: [{ id, name }]` with a collection service, by name (added 2026-11-13 for the STK pushes filter) |
| GET `/collections/requests` | list params; `status`, `merchant_id`, `collection_account_id`, `payment_mode`, `from`, `to`, `search` (`merchant_transaction_id` or reference code) | Payment requests, newest first (request row below) |
| GET `/collections/requests/:publicId` | — | Request detail (below) |
| GET `/collections/payments` | list params; `status`, `merchant_id`, `collection_account_id`, `source` (`PUSH` \| `C2B`), `posted` (`true` \| `false`), `currency` (added for COL-08 analytics), `from`, `to` (on `received_at`), `search` (receipt) | Received payments, newest `received_at` first (payment row below) |
| GET `/collections/payments/:publicId` | — | Received payment detail (below) |
| GET `/collections/paybills/:id/references/:code` | — | COL-02. `:code` already normalised. 404 when no reference has that code on that paybill; 422 `INVALID_REFERENCE` when the shape or Damm check fails |

Request row:

```json
{
  "public_id": "0190f1c2-…",
  "merchant_id": 1,
  "merchant_name": "Acme Traders",
  "merchant_service_id": 1,
  "service_code": "POS",
  "merchant_transaction_id": "ACME-POS-88201",
  "reference_code": "482913859",
  "payer_msisdn": "254722334455",
  "payer_msisdn_masked": "••••••4455",
  "amount": "2500",
  "fee_amount": "38",
  "provider_charge": "23",
  "psp_commission": "15",
  "fee_paid_by_customer": false,
  "customer_amount": "2500",
  "currency": "KES",
  "payment_mode": "STK_PUSH",
  "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards Collections 1" },
  "provider": { "code": "SAFKE", "name": "Safaricom M-Pesa" },
  "status": "SUCCESS",
  "status_description": null,
  "expires_at": "2026-11-04T09:10:00Z",
  "created_at": "2026-11-04T04:10:00Z"
}
```

Decided 2026-11-12 for payment requests (list and detail):

- **Full payer number.** `payer_msisdn` (E.164 digits) is returned beside `payer_msisdn_masked`, to
  anyone with `psp.collection.view`. This overrides *Protected data* for payment requests only, at
  the product owner's decision; received payments, provider messages and suspense cases stay
  masked. The BFF decrypts `payer_msisdn_enc` to serve it.
- **Provider and fee split.** `provider` is the paybill's `payment_provider` (`code`, `name`).
  `provider_charge` (what the provider takes) and `psp_commission` (the PSP's margin) come from the
  collection service and add up to `fee_amount`; the portal shows them and never works them out.
  Neither is a `payment_request` column today: the collection team adds them or the BFF joins them
  from the fee calculation.

Request detail: the row plus `description`, `fallback_message_ref`, `requested_by`
(`{ type: "USER" | "API_CLIENT", name }`), `reference` (the reference object below, or null),
`attempts`, `received_payment` (`{ public_id, provider_transaction_id, amount, status }` or null)
and `webhooks`:

```json
{
  "attempts": [
    {
      "attempt_no": 1,
      "amount": "2500",
      "provider_request_id": "ws_CO_04112026071001A1",
      "provider_result_code": "0",
      "sent_at": "2026-11-04T04:10:01Z",
      "next_status_check_at": null,
      "status": "SUCCESS",
      "status_description": "The service request is processed successfully.",
      "events": [
        { "from_status": "SENT", "to_status": "SUCCESS", "source": "CALLBACK",
          "provider_result_code": "0", "detail": { "MpesaReceiptNumber": "TK47A1B2C3" },
          "actor": "adapter-safke", "created_at": "2026-11-04T04:10:24Z" }
      ]
    }
  ],
  "webhooks": [
    { "id": 1, "event_type": "PAYMENT_SUCCESS", "status": "DELIVERED", "status_description": null,
      "next_attempt_at": null, "attempt_count": 1, "created_at": "2026-11-04T04:10:25Z" }
  ]
}
```

Events are oldest first; `source` is `API`, `CALLBACK`, `POLLER`, `STATUS_QUERY`, `OPS` or `SYSTEM`.

Payment row:

```json
{
  "public_id": "0190f1c3-…",
  "provider_transaction_id": "TK47A1B2C3",
  "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards Collections 1" },
  "request": { "public_id": "0190f1c2-…", "merchant_transaction_id": "ACME-POS-88201" },
  "reference_code": "482913859",
  "source": "PUSH",
  "merchant_id": 1,
  "merchant_name": "Acme Traders",
  "merchant_service_id": 1,
  "service_code": "POS",
  "allocation_method": "PUSH",
  "merchant_bill_ref": null,
  "amount": "2500",
  "fee_amount": "38",
  "net_amount": "2462",
  "currency": "KES",
  "status": "ALLOCATED",
  "status_description": null,
  "received_at": "2026-11-04T04:10:24Z",
  "allocated_at": "2026-11-04T04:10:24Z",
  "ledger_entry_id": 5001,
  "ledger_posted_at": "2026-11-04T04:10:26Z"
}
```

`request` is the payment request the payment answers (decided 2026-11-12): through its push
attempt, or through the reference a paybill message matched (a request's fallback reference);
`reference_code` is that request's or matched reference. Both null for a payment matched another
way. `merchant_*` and `service_code` are null while the payment is unallocated. `ledger_entry_id: null`
means not yet posted; the portal shows the age from `received_at`.

Received payment detail: the row plus:

- `request`: `{ public_id, merchant_transaction_id, status }` when the source is a push, else null;
- `messages`: every `provider_c2b_message` with this receipt on this paybill, from either stage,
  oldest first (`id, stage, raw_amount, currency, bill_ref_raw, payer_msisdn_masked, provider_time,
  match_method, decision, reason_code, raw_payload, created_at`), so an STK callback and a C2B
  confirmation for the same receipt both show on the one payment (`uq_received_payment_receipt`);
- `suspense_case`: `{ id, reason_code, status, resolution }` or null;
- `webhooks`: as in the request detail.

Reference (COL-02 and `reference` in the request detail):

```json
{
  "id": 1,
  "reference_code": "482913859",
  "paybill": { "id": 2, "shortcode": "400300", "name": "Onwards Collections 2" },
  "merchant_id": 4,
  "merchant_name": "Zuri Academy",
  "merchant_service_id": 6,
  "service_code": "FEES",
  "merchant_bill_ref": "ADM-2291-T3",
  "amount_rule": "EXACT",
  "expected_amount": "15030",
  "currency": "KES",
  "single_use": true,
  "status": "CONSUMED",
  "status_description": null,
  "expires_at": "2026-11-05T04:40:00Z",
  "consumed_at": "2026-11-04T04:52:31Z",
  "created_at": "2026-11-04T04:40:05Z",
  "request": { "public_id": "0190f1c2-…", "merchant_transaction_id": "ZURI-ADM-2291-T3", "status": "SUCCESS" },
  "payments": [{ "public_id": "0190f1c3-…", "provider_transaction_id": "TK47Z9Y8X7", "amount": "15030", "status": "ALLOCATED", "received_at": "2026-11-04T04:52:31Z" }]
}
```

Status values (backend enums; the portal labels these and shows any other value as-is):

| Record | Values |
| --- | --- |
| Payment request | `PENDING`, `SUCCESS`, `FAILED`, `EXPIRED`, `CANCELLED` |
| Push attempt | `CREATED`, `SENT`, `SUCCESS`, `FAILED`, `TIMED_OUT`, `CANCELLED_BY_USER` |
| Received payment | `ALLOCATED`, `SUSPENSE`, `REFUNDED` |
| Reference | `ACTIVE`, `CONSUMED`, `EXPIRED`, `CANCELLED` |
| Webhook | `PENDING`, `DELIVERED`, `FAILED`, `DEAD` |
| C2B message decision | `ACCEPTED`, `REJECTED`, `SUSPENSE` |

### STK pushes — `/collections/pushes` (COL-01)

**Status: approved 2026-11-13** (with the user, as product owner). A register of every STK push
attempt, so the collections team sees push volume, outcomes and provider codes without opening
requests one by one. Read-only, `psp.collection.view`. Built on `psp_collection.push_attempt`,
`push_attempt_event` and the request it belongs to.

Decided with it: **the payer's full number** is returned as on payment requests (`payer_msisdn`
beside `payer_msisdn_masked`), extending the 2026-11-12 decision to this list; the BFF decrypts
`payer_msisdn_enc` of the request to serve it. Phone searches still go in a POST body (*Search*),
never in this list's query.

| Call | Query | Notes |
| --- | --- | --- |
| GET `/collections/pushes` | list params; `status`, `merchant_id`, `collection_account_id`, `result_code` (exact `provider_result_code`), `from`, `to` (on `sent_at`), `search` (`merchant_transaction_id` or `provider_request_id`) | Newest `sent_at` first. `sort`: `sent_at`, `amount`. `totals` per status (whole list) and `money: { pushed, paid }` (filtered) beside `items` |

Push row:

```json
{
  "id": 1,
  "attempt_no": 1,
  "request": { "public_id": "0193a2b4-…", "merchant_transaction_id": "INV-2026-1187", "status": "SUCCESS" },
  "merchant_id": 1,
  "merchant_name": "Acme Traders",
  "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards Collections 1" },
  "provider": { "code": "SAFKE", "name": "Safaricom M-Pesa" },
  "payer_msisdn": "254722334455",
  "payer_msisdn_masked": "••••••4455",
  "amount": "12500",
  "currency": "KES",
  "status": "SUCCESS",
  "status_description": null,
  "provider_result_code": "0",
  "provider_request_id": "ws_CO_10112026071200",
  "sent_at": "2026-11-10T07:12:01Z",
  "ended_at": "2026-11-10T07:13:04Z",
  "duration_seconds": 63
}
```

- `status` is the attempt's: `CREATED`, `SENT`, `SUCCESS`, `FAILED`, `TIMED_OUT`,
  `CANCELLED_BY_USER`. `provider_result_code` and `status_description` are the provider's, verbatim.
- `ended_at` is when the attempt reached SUCCESS, FAILED, TIMED_OUT or CANCELLED_BY_USER (its last
  `push_attempt_event`); null while it is live. `duration_seconds` is `ended_at − sent_at`, null
  while live.
- A row opens its payment request (COL-01 detail), where the attempt's timeline is.

### Paybill messages — `/collections/messages` (COL-03)

**Status: approved 2026-11-12**, with the payer's full number (`payer_msisdn`, E.164 digits) beside
the masked one, as on payment requests (product owner's decision; open question 11). Read-only: `provider_c2b_message` rows are never edited or
deleted. Needs `psp.collection.view`.

| Call | Query | Notes |
| --- | --- | --- |
| GET `/collections/messages` | list params; `collection_account_id`, `stage` (`VALIDATION` \| `CONFIRMATION`), `decision`, `reason_code`, `from`, `to` (on `created_at`), `search` (receipt or what the customer typed); `sort` on `created_at`, `raw_amount` | Newest first. Beside `items`, `totals` per decision |
| GET `/collections/messages/:id` | — | The row plus `raw_payload` (read-only) and links: `received_payment` `{ public_id, status }` and `suspense_case` `{ id, status }` when they exist |

Message row:

```json
{
  "id": 6,
  "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards Collections" },
  "stage": "CONFIRMATION",
  "provider_transaction_id": "SJK4M2RT7Q",
  "raw_amount": "3000",
  "currency": "KES",
  "bill_ref_raw": "48291385",
  "payer_msisdn": "254711002233",
  "payer_msisdn_masked": "••••••2233",
  "provider_time": "2026-11-11T05:02:44Z",
  "match_method": "NONE",
  "matched_service": null,
  "matched_reference_code": null,
  "decision": "SUSPENSE",
  "reason_code": "UNKNOWN_REFERENCE",
  "created_at": "2026-11-11T05:02:44Z"
}
```

`raw_amount` is exactly as the provider sent it and may have cents (a fractional amount is why some
messages go to suspense). `bill_ref_raw` is what the customer typed, verbatim. `matched_service` is
`{ merchant_id, merchant_name, service_code }` or null. `payer_msisdn` is null when the provider
sent no number.

### Providers and paybills — `/collections/providers` (COL-06)

**Status: approved 2026-11-12**, a reason required both to disable and to re-enable. Built on `payment_provider`, `collection_account`,
`merchant_collection_account` and `sequence_counter`. Credentials, endpoints and limits are
configuration: never returned or edited here.

| Call | Body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/collections/providers` | — | `psp.collection.view` | Every provider with its paybills (the whole list, not paged) |
| POST `/collections/providers/:id/status` | `{ status: "ACTIVE" \| "DISABLED", reason, updated_at }` | `psp.provider.manage` | Reason (3–255) goes to `status_description` |
| POST `/collections/paybills/:id/status` | as above | `psp.provider.manage` | As above |

Disabling stops new pushes through the provider or paybill; payments already sent are still
received and matched. A paybill of a disabled provider takes no new pushes whatever its own status.
Refusals: 422 `NO_CHANGE` (already in that status), 409 `STALE_VERSION`. Each change writes the
audit log.

```json
[
  {
    "id": 1,
    "code": "SAFKE",
    "name": "Safaricom M-Pesa",
    "provider_type": "MOBILE_MONEY",
    "country_code": "KE",
    "status": "ACTIVE",
    "status_description": null,
    "updated_at": "2026-03-01T09:00:00Z",
    "paybills": [
      {
        "id": 1,
        "account_type": "PAYBILL",
        "shortcode": "400200",
        "name": "Onwards Collections",
        "currency": "KES",
        "status": "ACTIVE",
        "status_description": null,
        "linked_merchants": 2,
        "reference_code_length": 9,
        "updated_at": "2026-03-01T09:00:00Z"
      }
    ]
  }
]
```

`linked_merchants` counts ACTIVE `merchant_collection_account` rows; `reference_code_length` is
`sequence_counter.code_length` for `payment_reference:<provider>:<shortcode>` (null if none issued).

### Collection fee plans — `/collections/fee-plans` (COL-07)

**Status: approved 2026-11-12.** Decided with it: a plan's bands are fixed once created (to change
pricing, create a new plan and move merchants with dated windows, ONB-07), so past fees always match
their plan; and bands may not overlap (gaps are allowed: the preview says no band covers it). Built on `fee_plan`, `fee_plan_tier` (bands) and
`merchant_service_fee_plan` (usage). Fees are calculated by the collection service only; the
preview below asks it.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/collections/fee-plans` | list params; `status`, `currency`, `search` (code or name); `sort` on `code`, `created_at` | `psp.collection.view` | Each plan with its bands and `current_usage` (services on it now); `totals` per status |
| GET `/collections/fee-plans/:id` | — | `psp.collection.view` | The plan, its bands and `usage`: `[{ merchant_id, merchant_name, service_code, effective_from, effective_to, current }]` |
| POST `/collections/fee-plans` | `{ code, name, currency, bands: [band] }` | `psp.fee.manage` | `code` `^[A-Z][A-Z0-9-]{2,39}$`, unique. At least one band |
| POST `/collections/fee-plans/:id/status` | `{ status: "ACTIVE" \| "DISABLED", reason, updated_at }` | `psp.fee.manage` | Disabling is refused while a current window uses the plan: 422 `PLAN_IN_USE` with `data.windows` (which merchants and services, until when) |
| POST `/collections/fee-plans/:id/preview` | `{ amount }` | `psp.collection.view` | `{ amount, fee, band: { min_amount, max_amount }, currency }`, calculated by the collection service; 422 `NO_BAND` when no band covers the amount |

Band: `{ min_amount, max_amount | null, fixed_fee, percent_bps, min_fee, max_fee | null }`, money as
whole-unit strings. Rules, refused as 422 `VALIDATION` on the band's fields: whole money only;
`percent_bps` 0–10000 (150 = 1.50%); `max_amount ≥ min_amount`; `max_fee ≥ min_fee`; one band per
starting amount (`uq_fee_plan_tier_start`); ranges don't overlap (`max_amount` null = no upper end).

### Collections dashboard — `/collections/dashboard` (COL-08)

**Status: approved 2026-11-12.** Shown at the top of the Collections home, opening on today (EAT).
Read-only, `psp.collection.view`. Every figure is counted or
summed by the BFF for the period (`from`, `to`: ISO instants, `to` exclusive; the portal sends EAT
days); the portal never adds figures up. Each figure links to the list that shows the same count.

GET `/collections/dashboard?from=…&to=…`:

```json
{
  "requests": { "total": 15, "by_status": { "SUCCESS": 12, "PENDING": 1, "FAILED": 2 } },
  "push_success": [
    { "provider_name": "Safaricom M-Pesa", "paybill": { "id": 1, "shortcode": "400200" },
      "success": 12, "failed": 1, "timed_out": 2, "cancelled_by_user": 1, "success_rate_bps": 7500 }
  ],
  "received": [
    { "paybill": { "id": 1, "shortcode": "400200" }, "provider_name": "Safaricom M-Pesa", "currency": "KES", "count": 14, "amount": "182500" }
  ],
  "suspense": { "open": 2, "in_review": 1, "past_sla": 1 },
  "unposted": { "count": 1, "oldest": [{ "public_id": "0193…", "provider_transaction_id": "SJK6P2XY4T", "amount": "2600", "currency": "KES", "received_at": "…" }] },
  "webhooks": {
    "failed": 1,
    "dead": 2,
    "by_merchant": [{ "merchant_id": 5, "merchant_name": "Pwani Water", "failed": 1, "dead": 1 }]
  },
  "outbox": { "PENDING": 2, "FAILED": 1 }
}
```

- `requests` and `push_success` count requests and their push attempts created in the period;
  `success_rate_bps` is SUCCESS against SUCCESS + FAILED + TIMED_OUT + CANCELLED_BY_USER, in basis
  points (null with no attempts).
- `received` sums received payments with `received_at` in the period, per paybill and currency,
  with the paybill's provider (`provider_name`, added 2026-11-13 when the provider split was dropped).
- `suspense`, `unposted` (up to 5 oldest), `webhooks` (FAILED or DEAD now) and `outbox` (collection
  `outbox_event` rows PENDING or FAILED) are the state now, whatever the period.
- Each figure equals what its list shows with the same filters: requests by status → requests list
  (`status`, period); received per paybill → payments list (`collection_account_id`, period);
  `suspense.open` / `in_review` → the queue by status, `past_sla` → `overdue`; `unposted` → payments
  `posted=false`; webhooks → the webhook list by status (and `merchant_id`). The outbox has no list in
  the portal, so its figures don't link.

#### Analytics fields (approved 2026-11-12, revised 2026-11-13)

Added to the same response so the overview shows the period's business figures and charts them.
All counted, summed, ranked and rated by the BFF; the portal only draws them. Revised 2026-11-13 to
keep what the business acts on (decided with the product owner): `received_by_source`,
`received_by_provider` and the request counts per bucket are gone; the fields below replace them.

```json
{
  "collected": [{ "currency": "KES", "count": 14, "amount": "182500", "fee_amount": "2730" }],
  "auto_matched": { "matched": 13, "received": 14, "rate_bps": 9286 },
  "push_rate": { "success": 12, "ended": 16, "rate_bps": 7500 },
  "time_to_pay_seconds": { "count": 12, "p50": 18, "p95": 64 },
  "top_merchants": [
    { "merchant_id": 1, "merchant_name": "Acme Traders", "currency": "KES", "count": 9, "amount": "120000" }
  ],
  "series": {
    "unit": "day",
    "buckets": [
      { "start": "2026-11-12T21:00:00Z", "received": [{ "currency": "KES", "count": 4, "amount": "18500" }],
        "push_rate_bps": 7500 }
    ]
  },
  "previous": {
    "from": "2026-10-14T21:00:00Z",
    "to": "2026-11-12T21:00:00Z",
    "collected": [{ "currency": "KES", "count": 11, "amount": "151000", "fee_amount": "2265" }],
    "auto_matched": { "matched": 10, "received": 11, "rate_bps": 9091 },
    "push_rate": { "success": 9, "ended": 13, "rate_bps": 6923 },
    "time_to_pay_seconds": { "count": 9, "p50": 22, "p95": 71 },
    "series": { "buckets": [{ "start": "2026-10-14T21:00:00Z", "received": [] }] }
  }
}
```

- `collected`: received payments with `received_at` in the period, per currency; equals `received`
  summed over paybills. `fee_amount` is the fees charged on them.
- `auto_matched`: of those payments, the ones that never went to suspense (no `suspense_case`);
  `rate_bps` null when none was received.
- `push_rate`: every push attempt on requests created in the period, SUCCESS against SUCCESS +
  FAILED + TIMED_OUT + CANCELLED_BY_USER (the `push_success` rows together); null rate when none
  ended.
- `time_to_pay_seconds`: for payments received in the period from a push, `received_at − sent_at`
  of their push attempt, whole seconds; `p50` and `p95` by nearest rank, null when `count` is 0.
- `top_merchants`: payments received in the period and allocated to a merchant, by merchant and
  currency, the 5 largest amounts per currency.
- `series`: buckets as before (`hour`, `day`, `week`; every bucket present, oldest first).
  `received` sums payments received in the bucket per currency; `push_rate_bps` is `push_rate` for
  requests created in the bucket, null when no push ended there.
- `previous`: the same figures for the period of equal length that ends where this one starts
  (`from`, `to` given), and its `series.buckets` (same unit and count, `received` only) so the chart
  can draw it beside this period. The portal shows the change from these two values (percent for
  money, points for rates); it never sums them.
- **Running periods** (approved 2026-11-15): while the period is still running (`to` after now),
  the previous period's figures stop at the same elapsed time: at 10:40 today they cover
  yesterday 00:00–10:40, not all of yesterday. `previous.from` stays where the previous period
  starts; `previous.to` is where its figures stop. `previous.series.buckets` still cover the whole
  previous period, so the dashed line keeps its shape. A closed period is compared with the whole
  previous period (`previous.to` = this `from`). The portal labels the comparison "previous day to
  10:40".
- Links: `collected` → payments list for the period and `currency`; a top merchant → payments list
  for the period, `merchant_id` and `currency`. GET `/collections/payments` gains `currency` (exact)
  for these. Rates, time to pay and the series have no list of their own.

### Suspense queue — `/collections/suspense-cases` (COL-04)

**Status: approved 2026-11-12.** Decided with it: a supervisor may resolve a case that is OPEN or
IN_REVIEW (taking a case is how agents claim work, not a gate); allocate and refund need a `note`
(3–255) like write-off's `reason`; reason labels as in the portal's `SUSPENSE_REASONS`. Built on `psp_collection.suspense_case`. Money only moves in
the collection and payout services; these routes ask them to.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/collections/suspense-cases` | list params; `status`, `reason_code`, `collection_account_id`, `overdue` (`true`), `from`, `to`, `search` (receipt or what the customer typed) | `psp.collection.view` | Oldest first (the queue). Beside `items`, `totals: { OPEN, IN_REVIEW, REFUND_PENDING, CLOSED }` for the status tabs and `overdue_open` (open or in review past `sla_deadline_at`) |
| GET `/collections/suspense-cases/:id` | — | `psp.collection.view` | The case row plus its received payment (as in Collections) or raw C2B message, and `merchant_flags` (MER-11 notes) |
| GET `/collections/suspense-cases/:id/allocation-options` | `search` (merchant name or code) | `psp.suspense.resolve` | Up to 20 merchant services `[{ merchant_service_id, merchant_id, merchant_name, service_code, currency, eligible, reason }]`; `reason` says why an ineligible one can't be chosen ("Currency USD, payment KES", "Merchant suspended") |
| POST `/collections/suspense-cases/:id/take` | `{ note, updated_at }` | `psp.suspense.work` | OPEN → IN_REVIEW; `note` (3–255) goes to `status_description`; `taken_by` is the caller |
| POST `/collections/suspense-cases/:id/allocate` | `{ merchant_service_id, note, updated_at }` | `psp.suspense.resolve` | OPEN or IN_REVIEW. Received payment gets the service, `allocation_method = 'MANUAL'`, `allocated_at`, status ALLOCATED; collection posts the ledger move out of suspense and sends `SUSPENSE_ALLOCATED`. Case `resolution = 'ALLOCATED_TO_MERCHANT'`, CLOSED |
| POST `/collections/suspense-cases/:id/refund` | `{ note, updated_at }` | `psp.suspense.resolve` | OPEN or IN_REVIEW → REFUND_PENDING; collection asks payout for a refund (`origin_system = 'COLLECTION_REFUND'`, `origin_reference = 'suspense_case:<id>'`) and stores `refund_payout_reference`. Closes as `REFUNDED_TO_CUSTOMER` when that payout succeeds |
| POST `/collections/suspense-cases/:id/write-off` | `{ reason, updated_at }` | `psp.suspense.resolve` | OPEN or IN_REVIEW. `resolution = 'WRITTEN_OFF'`, CLOSED; `reason` (3–255) required |

Every write sends an `Idempotency-Key` and the case's `updated_at` (409 `STALE_VERSION` otherwise),
records `resolved_by`/`resolved_at` on a resolution and writes the audit log. Refusals:

| `errorCode` | Status | When |
| --- | --- | --- |
| `CASE_CLOSED` | 422 | The case is CLOSED (final) or REFUND_PENDING (only the refund payout closes it) |
| `CASE_NOT_OPEN` | 422 | Take on a case that isn't OPEN |
| `NO_RECEIVED_PAYMENT` | 422 | Allocate on a case over a raw C2B message (money that couldn't be represented, e.g. a fractional amount): refund or write off only |
| `CURRENCY_MISMATCH` | 422 | The service's currency differs from the payment's |
| `MERCHANT_NOT_ACTIVE` | 422 | The service's merchant `identity_status` isn't ACTIVE |

Case row:

```json
{
  "id": 1,
  "status": "OPEN",
  "status_description": null,
  "reason_code": "UNKNOWN_REFERENCE",
  "amount": "3000",
  "currency": "KES",
  "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards Collections" },
  "receipt": "SJK4M2RT7Q",
  "bill_ref_raw": "48291385",
  "payer_msisdn_masked": "••••••2233",
  "received_payment": { "public_id": "0193a2b7-…", "status": "SUSPENSE" },
  "c2b_message_id": null,
  "taken_by": null,
  "resolution": null,
  "resolved_by": null,
  "resolved_at": null,
  "refund_payout_reference": null,
  "created_at": "2026-11-11T05:02:45Z",
  "sla_deadline_at": "2026-11-12T05:02:45Z",
  "updated_at": "2026-11-11T05:02:45Z"
}
```

`taken_by` and `resolved_by` are `{ id, name }`. `received_payment` is null for a case over a raw
C2B message, which then carries `c2b_message_id` and that message's `raw_amount` as `amount`: the
one place an amount may have cents (`"1500.50"`), because whole-unit money couldn't represent it. `sla_deadline_at` comes from collection
configuration (decided 2026-11-12); the portal never computes it.

### Merchant webhooks — `/collections/webhooks` (COL-05)

**Status: approved 2026-11-12.** Bulk resend needs the new `psp.webhook.bulk_resend`, held by the
collections supervisor only (decided with it). Built on `merchant_webhook` and `merchant_webhook_attempt`.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/collections/webhooks` | list params; `status`, `event_type`, `merchant_id`, `from`, `to`, `search` (receipt, merchant transaction id or idempotency key) | `psp.collection.view` | Newest first. Beside `items`, `totals` per status |
| GET `/collections/webhooks/:id` | — | `psp.collection.view` | The row plus `payload` (as sent, read-only) and `attempts` `[{ attempt_no, http_status, response_ms, error_message, created_at }]`, oldest first |
| POST `/collections/webhooks/:id/resend` | `{ updated_at }` | `psp.webhook.resend` | FAILED or DEAD only → PENDING, `next_attempt_at` now. Same `idempotency_key` and `payload` |
| GET `/collections/merchants/:merchantId/webhooks/dead` | — | `psp.webhook.bulk_resend` | `{ count, webhook_url }`: what a bulk resend would send, for its confirmation |
| POST `/collections/merchants/:merchantId/webhooks/resend-dead` | `{ expected_count }` | `psp.webhook.bulk_resend` | Every DEAD webhook of the merchant → PENDING. 409 `COUNT_CHANGED` with the new count when it differs from `expected_count`, so staff confirm what they saw |

Refusals: 422 `NOT_RESENDABLE` (status isn't FAILED or DEAD), 422 `NO_WEBHOOK_URL` (the merchant has
no `collection_webhook_url`). Each resend writes the audit log.

Webhook row:

```json
{
  "id": 2,
  "merchant_id": 5,
  "merchant_name": "Pwani Water",
  "webhook_url": "https://pwani.example/hooks",
  "event_type": "PAYMENT_FAILED",
  "idempotency_key": "whk_pwani_acc5521_f",
  "subject": { "type": "PAYMENT_REQUEST", "public_id": "0193a2c6-…", "label": "PWANI-ACC-5521" },
  "status": "FAILED",
  "status_description": "HTTP 503 from merchant",
  "next_attempt_at": "2026-11-12T08:00:00Z",
  "attempt_count": 3,
  "last_attempt": { "http_status": 503, "response_ms": 1240, "error_message": "Service Unavailable", "created_at": "2026-11-12T07:30:00Z" },
  "created_at": "2026-11-11T11:00:20Z",
  "updated_at": "2026-11-12T07:30:00Z"
}
```

`subject.type` is `PAYMENT_REQUEST` or `RECEIVED_PAYMENT` (`label` is the merchant transaction id or
the receipt); `subject` is null for an event about neither, such as an expired reference. `webhook_url` is the merchant's current URL, so staff can spot a wrong one.

---

### Payouts — `/payouts` (PAY-01)

**Status: approved 2026-11-12.** Decided with it: collections (agent, supervisor) and finance
(analyst, controller) also hold `psp.payout.view`, read-only, as the spec's PAY-01 users say; the
filters list every destination type and rail in the schema. Built on `psp_payout` (`docs/sql/payout_schema.sql`)
and `psp_ledger.ledger_hold`. Read-only: no route here writes. Every route needs `psp.payout.view`.
Payouts are addressed by `public_id` (rule 9); everything else by `id`. Destinations only as
`destination_masked`; money as in *Money*.

| Call | Query | Notes |
| --- | --- | --- |
| GET `/payouts/options` | — | For filters: `merchants: [{ id, name }]` with payouts, `providers: [{ id, code, name }]`, `currencies`; for uploads (PAY-02): `upload_merchants: [{ id, name, currency }]`, the merchants whose payouts are enabled; for beneficiaries (PAY-06): `beneficiary_merchants: [{ id, name, country_code }]` (merchants with the payout feature), `banks: [{ code, name, country_code }]` (active banks enabled for PesaLink or EFT) and `mobile_providers: [{ code, name, country_code }]` (active MNO providers) |
| GET `/payouts` | list params; `status`, `merchant_id`, `rail`, `destination_type`, `origin_system`, `purpose`, `provider_id` (the attempt's provider), `batch_id`, `currency`, `failure_code` (both added for PAY-11), `from`, `to` (on `created_at`), `search` (`client_reference`, `public_id` or provider receipt) | Newest first. `sort`: `created_at`, `amount`, `status`. `totals` per status beside `items`, over the whole list |
| GET `/payouts/:publicId` | — | Payout detail (below) |

Payout row:

```json
{
  "public_id": "0193a2c0-…",
  "merchant_id": 2,
  "merchant_name": "Baraka Hardware",
  "client_reference": "PAYROLL-NOV-014",
  "purpose": "SALARY",
  "origin_system": "MERCHANT_API",
  "origin_reference": null,
  "recipient_name": "Otieno Wekesa",
  "destination_type": "MOBILE_MONEY",
  "destination_masked": "••••••4455",
  "destination_institution": "Safaricom M-Pesa",
  "rail": "MOBILE_MONEY",
  "provider": { "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa" },
  "amount": "25000",
  "fee_amount": "50",
  "total_debit": "25050",
  "currency": "KES",
  "status": "SUCCESS",
  "failure_code": null,
  "failure_detail": null,
  "batch": null,
  "created_at": "2026-11-10T13:00:00Z",
  "updated_at": "2026-11-10T13:00:41Z"
}
```

- `destination_institution` is the bank (`bank.name`) for bank accounts, otherwise the destination
  provider's name; null when neither is set.
- `rail` and `provider` come from the live or last attempt; both null before the first submission.
- `batch` is `{ id, public_id, client_batch_reference }` when the payout belongs to one.
- FAILED and RETURNED always carry `failure_code` (and `failure_detail` when the service has one).

Payout detail: the row plus:

```json
{
  "country_code": "KE",
  "narration": "November salary",
  "scheduled_for": null,
  "requested_by": { "type": "ORGANISATION_APP", "name": "Baraka payroll integration" },
  "funds_reserved_at": "2026-11-10T13:00:02Z",
  "submitted_at": "2026-11-10T13:00:03Z",
  "completed_at": "2026-11-10T13:00:41Z",
  "route": { "id": 3, "rail": "MOBILE_MONEY", "priority": 10, "min_amount": "10", "max_amount": "150000" },
  "funding_account": { "id": 1, "name": "M-Pesa B2C 600100", "account_type": "B2C_SHORTCODE", "provider_name": "Safaricom M-Pesa" },
  "hold": { "reference": "payout:501", "status": "CAPTURED", "amount": "25050", "created_at": "…", "closed_at": "…" },
  "attempts": [
    {
      "attempt_no": 1,
      "status": "SUCCESS",
      "rail": "MOBILE_MONEY",
      "provider": { "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa" },
      "amount": "25000",
      "request_id": "PO-501-1",
      "provider_transaction_id": "SJL8P3ZK1D",
      "provider_result_code": "0",
      "provider_result_desc": "The service request is processed successfully.",
      "failure_is_final": null,
      "recipient_name_returned": "OTIENO WEKESA",
      "provider_fee": "33",
      "status_check_count": 0,
      "submitted_at": "…",
      "completed_at": "…",
      "events": [
        { "from_status": "SUBMITTED", "to_status": "SUCCESS", "source": "CALLBACK",
          "provider_result_code": "0", "detail": null, "actor": "adapter-safke", "created_at": "…" }
      ],
      "messages": [
        { "id": 9, "message_type": "RESULT", "provider_message_id": "AG_2026…", "received_at": "…",
          "processed_at": "…", "raw_payload": { "Result": { "ResultCode": 0 } } }
      ]
    }
  ],
  "approvals": [
    { "decision": "APPROVED", "approver": { "type": "PLATFORM_STAFF", "name": "Joseph Mwangi" },
      "comment": null, "decided_at": "…" }
  ],
  "screening": [
    { "screening_type": "SANCTIONS", "vendor": "ComplyCheck", "vendor_reference": "CC-88123",
      "result": "CLEAR", "review_outcome": null, "reviewed_by": null, "checked_at": "…" }
  ],
  "webhooks": [
    { "id": 31, "event_type": "PAYOUT_SUCCESS", "status": "DELIVERED", "attempt_count": 1,
      "next_attempt_at": null, "delivered_at": "…", "created_at": "…" }
  ]
}
```

- `hold` is the ledger hold `payout:<payout_id>` (`ACTIVE`, `CAPTURED` or `RELEASED`), or null
  before funds are reserved. `route` and `funding_account` are null before submission.
- Attempts are oldest first, events and messages oldest first. Provider codes and descriptions are
  exactly as received.
- `raw_payload` comes back with phone and account numbers masked by the BFF (decided 2026-11-12);
  everything else as the provider sent it.
- `origin_reference` is a link the portal resolves: `suspense_case:<id>` opens that suspense case
  (COL-04); other origins show as text until their screens exist.

### Payout approval queue — `/payouts/approvals` (PAY-03)

**Status: approved 2026-11-12.** Decided with it: approval waits for open screening (below); a
rejected payout ends `CANCELLED` with its hold released; anyone with `psp.payout.view` sees the
queue read-only. Built on `payout`, `payout_batch`,
`payout_approval` (`ck_appr_four_eyes`, `uq_approval_once`, `ck_appr_reject_reason`) and the
merchant's `daily_limit`. Reading needs `psp.payout.view`; deciding needs `psp.payout.approve`.

**Whose queue.** An item in `PENDING_APPROVAL` is decided by staff (`queue: "STAFF"`) when it was
made by staff (`requested_by` / `created_by_principal_type = 'PLATFORM_STAFF'`, including
`MERCHANT_PORTAL` used by a staff user) or by a platform job (`SETTLEMENT_JOB`,
`COLLECTION_REFUND`, `REMITTANCE`). Anything a merchant user or app made (`MERCHANT_API`,
`MERCHANT_PORTAL` by `ORGANISATION_USER`, a merchant's batch) is decided by the merchant's own
checkers (`queue: "MERCHANT"`) and shows here read-only. A payout inside a batch is decided with
its batch, never on its own.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/approvals` | list params; `queue` (`STAFF` default, `MERCHANT`), `merchant_id`, `subject_type` (`PAYOUT` \| `BATCH`) | `psp.payout.view` | Oldest waiting first (no other `sort`). `totals: { STAFF, MERCHANT }` beside `items` |
| POST `/payouts/approvals/:subjectType/:publicId` | `{ decision: "APPROVED" \| "REJECTED", comment?, updated_at }` | `psp.payout.approve` | `:subjectType` is `payout` or `batch`. Idempotency-Key required |

Item:

```json
{
  "subject_type": "PAYOUT",
  "public_id": "0193a2c4-…",
  "reference": "SUPPLIER-2231",
  "queue": "STAFF",
  "merchant_id": 4,
  "merchant_name": "Mama Mboga Fresh",
  "origin_system": "MERCHANT_PORTAL",
  "maker": { "type": "PLATFORM_STAFF", "name": "Mercy Wambui" },
  "amount": "250000",
  "fee_amount": "150",
  "total_debit": "250150",
  "currency": "KES",
  "item_count": 1,
  "beneficiary": {
    "recipient_name": "Kilimo Fresh Supplies",
    "destination_masked": "••••7731",
    "destination_institution": "Equity Bank",
    "verification_status": "VERIFIED"
  },
  "screening": [{ "screening_type": "SANCTIONS", "result": "CLEAR", "review_outcome": null }],
  "merchant_today": { "debited": "120000", "daily_limit": "500000", "currency": "KES" },
  "waiting_since": "2026-11-11T08:20:02Z",
  "updated_at": "2026-11-11T08:20:02Z",
  "screening_open": false,
  "can_decide": true,
  "cannot_decide_reason": null
}
```

- A batch has `subject_type: "BATCH"`, its `client_batch_reference` as `reference`, the sums of its
  items in `amount`, `fee_amount` and `total_debit`, `item_count`, `beneficiary: null`, and
  `screening` holding only its items' HIT or REVIEW results.
- `maker` is null for a platform job. `verification_status` is the saved beneficiary's
  (`VERIFIED`, `UNVERIFIED`, `NAME_MISMATCH`, `FAILED`), or null when the payout used a one-off
  destination.
- `merchant_today.debited` is the merchant's `total_debit` today (EAT) over payouts not FAILED,
  CANCELLED or RETURNED, this item included, so it compares directly with `daily_limit`.
- `can_decide` is for the caller: false, with `cannot_decide_reason`, when the caller made it
  ("You made this payout"), already decided it, lacks `psp.payout.approve`, or it is in the
  merchant's queue. The BFF refuses those cases anyway.
- `screening_open` is true while any screening result is HIT or REVIEW with no `review_outcome`
  (for a batch, any of its items'). Approval is refused until PAY-05 closes it (decided
  2026-11-12); rejection is still allowed.

Decision effects, each with an audit row and a `payout_approval` row
(`approver_principal_type = 'PLATFORM_STAFF'`):

- **Approve** a payout: `APPROVED`; the payout service submits it. A batch: `APPROVED`, and its
  payouts with it.
- **Reject** (comment 3–255 required): a payout becomes `CANCELLED` and its hold `payout:<id>` is
  `RELEASED`; a batch becomes `REJECTED`, its payouts `CANCELLED` and their holds released.

Refusals: 403 `FOUR_EYES` (the caller made it), 403 `MERCHANT_APPROVAL` (merchant's queue), 409
`ALREADY_DECIDED` (this person already decided it), 409 `NOT_PENDING` (no longer awaiting
approval), 409 `SCREENING_OPEN` (approving with open screening), 409 `STALE_VERSION`, 422
`COMMENT_REQUIRED` on `comment`.

### Payouts needing attention — `/payouts/attention` (PAY-04)

**Status: approved 2026-11-12.** Decided with it: retryable payouts show on this screen in their
own tab; a retry asks for no reason (the confirmation restates it, the audit row records who and
when). Built on `payout`, `payout_attempt`
(`uq_pa_one_live`: one live attempt per payout), `payment_provider.max_unknown_age_seconds` and
`provider_payout_message`. Reading needs `psp.payout.view`; acting needs `psp.payout.status_query`.

A payout needs attention when its live attempt is `UNKNOWN` (reason `UNKNOWN`), or `SUBMITTED` /
`ACCEPTED` for longer than its provider's `max_unknown_age_seconds` (reason `STUCK`), or its last
attempt `FAILED` with `failure_is_final = FALSE` and the payout hasn't ended (reason `RETRYABLE`).
The BFF decides the reason; the portal never works out the threshold.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/attention` | list params; `reason`, `provider_id` | `psp.payout.view` | Oldest attempt first (no other `sort`). `totals` per reason beside `items` |
| POST `/payouts/:publicId/status-query` | `{ updated_at }` | `psp.payout.status_query` | Asks the provider about the live attempt now. Idempotency-Key required |
| POST `/payouts/:publicId/retry` | `{ updated_at }` | `psp.payout.status_query` | A new attempt, only for `RETRYABLE`. Idempotency-Key required |

Item: the payout row (contract → Payouts) plus

```json
{
  "reason": "UNKNOWN",
  "attempt": {
    "attempt_no": 1,
    "status": "UNKNOWN",
    "provider": { "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa" },
    "request_id": "PO-505-1",
    "provider_result_code": "1037",
    "provider_result_desc": "DS timeout user cannot be reached",
    "failure_is_final": null,
    "submitted_at": "2026-11-11T09:00:05Z",
    "status_check_count": 3,
    "last_status_check_at": "2026-11-11T09:31:35Z"
  },
  "max_unknown_age_seconds": 3600,
  "can_status_query": true,
  "can_retry": false
}
```

- `can_status_query` is true while there is a live attempt (`UNKNOWN`, `SUBMITTED`, `ACCEPTED`);
  `can_retry` only for `RETRYABLE`. **Never both**: while any attempt is live, a retry could pay
  twice. Provider codes and descriptions are exactly as received.
- A status query answers `{ outcome: "SETTLED" | "STILL_PENDING", status, attempt }`: SETTLED when
  the provider gave a final result (the payout becomes SUCCESS with its hold CAPTURED, or FAILED
  with the hold RELEASED), STILL_PENDING otherwise (`status_check_count` goes up). Each query adds a
  `STATUS_QUERY` event and the provider's `STATUS_RESPONSE` message.
- A retry creates attempt `n + 1` in `SUBMITTED` on the same route; the payout stays in progress.

Refusals: 409 `LIVE_ATTEMPT` on a retry while an attempt is live ("A second send could pay
twice"), 409 `FINAL_FAILURE` on a retry after a final failure, 409 `NOT_RETRYABLE` on a retry of a
payout that has ended or was never sent, 409 `NOTHING_TO_QUERY` on a status query with no live
attempt, 409 `STALE_VERSION`.

### Screening review — `/payouts/screening` (PAY-05)

**Status: approved 2026-11-12.** Decided with it: a note (3–255) is required for both outcomes and
kept on the audit row; the payout's maker never closes its results (four eyes, as approval). Built on
`payout_screening` (`ck_screen_review`:
an outcome needs its reviewer) and the payout's ledger hold. Reading needs `psp.payout.view`;
closing a result needs `psp.screening.review`. A payout with an open HIT or REVIEW is never
submitted, and its approval waits (PAY-03).

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/screening` | list params; `state` (`OPEN` default, `CLOSED`), `screening_type`, `result` | `psp.payout.view` | HIT and REVIEW results only. OPEN oldest first, CLOSED newest first. `totals: { OPEN, CLOSED }` |
| POST `/payouts/screening/:id/review` | `{ outcome: "FALSE_POSITIVE" \| "CONFIRMED_HIT", note }` | `psp.screening.review` | Idempotency-Key required |

Item:

```json
{
  "id": 14,
  "screening_type": "PEP",
  "vendor": "ComplyCheck",
  "vendor_reference": "CC-512-PEP",
  "result": "REVIEW",
  "checked_at": "2026-11-12T07:00:01Z",
  "review_outcome": null,
  "reviewed_by": null,
  "payout": {
    "public_id": "0193a2f2-…",
    "client_reference": "MM-SUP-0101",
    "merchant_id": 4,
    "merchant_name": "Mama Mboga Fresh",
    "recipient_name": "Kenya Power",
    "destination_masked": "••••0042",
    "amount": "32000",
    "currency": "KES",
    "status": "PENDING_APPROVAL",
    "maker": { "type": "PLATFORM_STAFF", "name": "Mercy Wambui" }
  },
  "other_open": 0,
  "can_review": true,
  "cannot_review_reason": null
}
```

- `other_open` counts the payout's other open HIT or REVIEW results: a false positive lets the
  payout continue only when it is 0.
- `can_review` is for the caller: false, with `cannot_review_reason`, when the result is closed, the
  payout has ended, the caller made the payout ("You made this payout"), or the caller lacks
  `psp.screening.review`.

Effects (each writes `reviewed_by_principal_id`, `review_outcome` and an audit row with the note):

- **FALSE_POSITIVE**: the result is closed; the payout continues where it was (for example its
  approval can now go ahead) once no other result is open.
- **CONFIRMED_HIT**: the result is closed; the payout becomes `CANCELLED` and its hold
  `payout:<id>` is `RELEASED`.

Refusals: 403 `FOUR_EYES` (the caller made the payout), 409 `ALREADY_REVIEWED`, 409 `PAYOUT_ENDED`
(the payout is SUCCESS, FAILED, CANCELLED or RETURNED), 422 `NOTE_REQUIRED` on `note` (3–255).

### Bulk payout files — `/payouts/batches` (PAY-02)

**Status: approved 2026-11-12.** Decided with it: payouts and batches made by staff or a platform
job wait for a second staff member (PAY-03), unless the merchant's payout setup has
`auto_approve_staff_payouts` on, in which case they go straight to `APPROVED`. The setting is on
`psp_payout.merchant` beside `payouts_enabled` (a new column for the payout team), off by default,
switched by a payout approver with a reason. It never affects payouts the merchant's own users or
apps make, which follow `approval_required`. Decided before drafting: CSV only (UTF-8, comma,
one header row); one template for every destination type; a file with any invalid row is rejected
whole; at most 5,000 rows and 5 MB. Built on `payout_batch` (`uq_batch_client_ref`,
`uq_batch_file`, `ck_batch_totals`) and `payout`. Reading needs `psp.payout.view`; uploading and
cancelling need `psp.payout.upload`. The BFF parses and validates the file; the portal never does.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/batches` | list params; `status`, `merchant_id`, `from`, `to`, `search` (batch reference or file name) | `psp.payout.view` | Newest first; `sort`: `created_at`, `total_amount`. `totals` per status |
| GET `/payouts/batches/:publicId` | — | `psp.payout.view` | Batch detail (below); its payouts are the payouts list with `batch_id` |
| POST `/payouts/batches` | `{ merchant_id, client_batch_reference, currency, file: { name, mime_type, size_bytes, content_base64 } }` | `psp.payout.upload` | `source = 'FILE_UPLOAD'`, made by the caller (`PLATFORM_STAFF`). Idempotency-Key required |
| POST `/payouts/batches/:publicId/cancel` | `{ reason, updated_at }` | `psp.payout.upload` | Before PROCESSING only. Idempotency-Key required |

The template (`/templates/bulk-payouts.csv`, served by the portal) has these columns; a row fills
the ones its destination type needs:

| Column | Rule |
| --- | --- |
| `client_reference` | Required, 3–64, unique in the file and for the merchant |
| `destination_type` | `MOBILE_MONEY`, `BANK_ACCOUNT`, `PESALINK_PHONE`, `TILL` or `PAYBILL` |
| `recipient_name` | Required, 2–120 |
| `phone_number` | Mobile money and PesaLink phone: a Kenyan mobile number |
| `bank_code`, `account_number` | Bank account: a bank in `bank` (PesaLink or EFT enabled) and its account pattern |
| `shortcode`, `account_reference` | Till: shortcode; paybill: shortcode and account reference |
| `amount` | Whole units ≥ 1, within the merchant's per-payout limit |
| `purpose` | `DISBURSEMENT`, `SALARY`, `SUPPLIER`, `REFUND` or `OTHER` |
| `narration` | Optional, up to 100 |

Batch row:

```json
{
  "public_id": "0193a2fa-…",
  "merchant_id": 2,
  "merchant_name": "Baraka Hardware",
  "client_batch_reference": "BARAKA-NOV-CASUALS",
  "source": "FILE_UPLOAD",
  "file_name": "baraka-casuals-week46.csv",
  "currency": "KES",
  "item_count": 2,
  "total_amount": "8300",
  "status": "PENDING_APPROVAL",
  "created_by": { "type": "PLATFORM_STAFF", "name": "Joseph Mwangi" },
  "summary": {
    "succeeded": { "count": 0, "amount": "0" },
    "failed": { "count": 0, "amount": "0" },
    "pending": { "count": 2, "amount": "8300" }
  },
  "created_at": "…",
  "updated_at": "…",
  "completed_at": null
}
```

Batch detail: the row plus `validation`:

```json
{
  "validation": {
    "rows": 3,
    "invalid_rows": 1,
    "errors": [{ "row": 3, "field": "phone_number", "code": "INVALID_PHONE", "message": "Not a Kenyan mobile number" }]
  },
  "rejected_by": "VALIDATION",
  "can_cancel": false
}
```

- After upload the BFF validates every row. All valid: the batch's payouts are created (funds held)
  and it goes to `PENDING_APPROVAL` in the staff queue (PAY-03; the uploader can't approve it). Any
  invalid row: the batch is `REJECTED` with `rejected_by: "VALIDATION"` and its errors, and no
  payout is created. With the merchant's `auto_approve_staff_payouts` on, a valid batch goes
  straight to `APPROVED` instead of the queue. `rejected_by` is `"APPROVER"` when a checker rejected it, else null.
- `summary` counts its payouts: succeeded (SUCCESS), failed (FAILED, CANCELLED, RETURNED) and
  pending (the rest), with their amounts. `item_count` and `total_amount` always match the rows.
- The portal builds the error download from `validation.errors`; it never re-reads the file.
- Cancel (reason 3–255): the batch becomes `CANCELLED`, its payouts `CANCELLED` and their holds
  released. `can_cancel` is true before PROCESSING.

Refusals: 409 `DUPLICATE_FILE` and 409 `DUPLICATE_REFERENCE` with `data: { existing: { public_id,
client_batch_reference } }` so the portal links to it; 422 `FILE_TOO_LARGE` (5 MB),
`TOO_MANY_ROWS` (5,000), `NOT_CSV`, `BAD_HEADER` (columns differ from the template), `EMPTY_FILE`,
`PAYOUTS_DISABLED` (the merchant can't pay out); 409 `TOO_LATE` on a cancel once processing, 409
`STALE_VERSION`.

### Beneficiaries — `/payouts/beneficiaries` (PAY-06)

**Status: approved 2026-11-13.** Decided with it: the payout team adds beneficiaries here (saved
unverified, the number sent once); the merchant's active settlement account can't be disabled until
another is designated; the screen is Payouts → Beneficiaries (every merchant, with a filter), linked
from the merchant profile's Payout tab. Built on `beneficiary` (`ck_ben_fields`: the
fields each destination type needs; `destination_fingerprint`: one row per destination per
merchant; `ck_ben_settlement_verified`), `name_enquiry`, `bank` and `payment_provider`. Reading needs
`psp.payout.view`; adding, name enquiries and status changes need `psp.beneficiary.manage`. Numbers
only ever come back masked (`destination_masked`); the full number is sent once, when adding.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/beneficiaries` | list params; `merchant_id`, `destination_type`, `verification_status`, `status`, `search` (display name or verified name) | `psp.payout.view` | Newest first; `sort`: `display_name`, `created_at`, `updated_at`. `totals` per `verification_status` beside `items`, plus `disabled` |
| GET `/payouts/beneficiaries/:publicId` | — | `psp.payout.view` | The row plus `enquiries` (newest first) and `payouts: { count, last_at }` |
| POST `/payouts/beneficiaries` | `{ merchant_id, destination_type, country_code, display_name, phone_number?, mobile_provider?, bank_code?, account_number?, business_shortcode?, business_account_ref? }` | `psp.beneficiary.manage` | Saved `UNVERIFIED`, `created_by` the caller. Idempotency-Key required |
| POST `/payouts/beneficiaries/:publicId/name-enquiry` | `{ updated_at }` | `psp.beneficiary.manage` | Asks the provider now. Idempotency-Key required |
| POST `/payouts/beneficiaries/:publicId/status` | `{ status: "ACTIVE" \| "DISABLED", reason, updated_at }` | `psp.beneficiary.manage` | Reason (3–255) both ways; audited. Idempotency-Key required |

Row:

```json
{
  "public_id": "0193a3c1-…",
  "merchant_id": 1,
  "merchant_name": "Acme Traders",
  "destination_type": "BANK_ACCOUNT",
  "country_code": "KE",
  "display_name": "Acme Traders Ltd",
  "destination_masked": "••••••7812",
  "institution": { "code": "01", "name": "KCB Bank" },
  "verified_name": "ACME TRADERS LTD",
  "verification_status": "VERIFIED",
  "verified_at": "…",
  "is_settlement_account": true,
  "status": "ACTIVE",
  "status_description": null,
  "created_by": { "type": "PLATFORM_STAFF", "name": "Brian Otieno" },
  "last_enquiry": { "result": "MATCH", "returned_name": "ACME TRADERS LTD", "match_score": 96, "requested_at": "…" },
  "created_at": "…",
  "updated_at": "…"
}
```

- `institution` is the bank for bank accounts, the mobile provider for mobile money, null for a
  PesaLink phone, till or paybill. `destination_masked` shows the last four digits of the phone or
  account number, or the shortcode (and account reference) for a till or paybill.
- Fields by type (`ck_ben_fields`), checked by the BFF: mobile money needs `phone_number` and
  `mobile_provider`; PesaLink phone needs `phone_number`; bank account needs `bank_code` (a bank with
  PesaLink or EFT enabled) and `account_number` (the bank's pattern); till needs `business_shortcode`;
  paybill needs `business_shortcode` and `business_account_ref`.
- The same destination twice for a merchant → 422 `DUPLICATE` with `data: { existing: { public_id,
  display_name } }`.
- Name enquiry: `MATCH` → `VERIFIED`, `PARTIAL_MATCH` or `NO_MATCH` → `NAME_MISMATCH`,
  `ACCOUNT_NOT_FOUND` or `ERROR` → `FAILED`; `verified_name` and `verified_at` follow a MATCH. Each
  call adds a `name_enquiry` row with `returned_name`, `match_score` and `result` as the provider
  gave them. Tills and paybills have no name enquiry (422 `NOT_SUPPORTED`).
- Disable: a disabled beneficiary can't be paid to; payouts already in flight finish. The merchant's
  active settlement account can't be disabled (422 `SETTLEMENT_ACCOUNT`): designate another first
  (ONB-08). Re-enable keeps the verification as it was.

Refusals: 409 `STALE_VERSION`, 422 `DUPLICATE`, `NOT_SUPPORTED`, `SETTLEMENT_ACCOUNT`,
`PAYOUTS_DISABLED` (the merchant has no payout feature), field errors on the destination fields.

### Float — `/payouts/funding-accounts` (PAY-07)

**Status: approved.** Reading needs `psp.payout.view` (including finance, read-only); requesting a
provider balance needs `psp.payout.status_query`; changing the low-balance threshold needs
`psp.route.manage`. The payout BFF returns only masked funding-account identifiers and safe display
names; it never returns the raw `payout_account.identifier` or credential references.

The configured stale interval is one hour. Balances remain decimal strings exactly as reported by
the provider (`payout_account_balance.available_balance` may contain cents); thresholds are
non-negative whole-unit strings. The BFF returns `below_threshold` and `stale` flags, where
`below_threshold` is null until a balance has been reported. `stale_after_seconds` is 3600.

| Call | Body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/funding-accounts` | — | `psp.payout.view` | All accounts, latest report, flags, version and any pending query |
| GET `/payouts/funding-accounts/:id/balances` | — | `psp.payout.view` | Balance history newest first; exact provider-reported decimals |
| POST `/payouts/funding-accounts/:id/balance-query` | `{}` | `psp.payout.status_query` | Idempotency-Key required; returns a pending request, not a balance |
| PATCH `/payouts/funding-accounts/:id/threshold` | `{ low_balance_threshold, version }` | `psp.route.manage` | Idempotency-Key required; `version` is an opaque BFF token and changes on successful edits |

Funding-account row:

```json
{
  "id": 1,
  "name": "M-Pesa B2C account",
  "provider": { "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa" },
  "account_type": "B2C_SHORTCODE",
  "identifier_masked": "••••••0100",
  "currency": "KES",
  "low_balance_threshold": "500000.00",
  "version": "opaque-version",
  "available_balance": "450000.25",
  "source": "BALANCE_QUERY",
  "reported_at": "2026-11-13T10:00:00.000Z",
  "below_threshold": true,
  "stale": false,
  "pending_balance_query": null
}
```

Balance history rows contain `available_balance`, `source` (`BALANCE_QUERY`, `RESULT_CALLBACK`,
`STATEMENT` or `MANUAL`) and `reported_at`. A missing report has null balance/source/time, is stale,
and does not claim to be below threshold. A balance query stays `PENDING` until a provider report
arrives; neither the portal nor the mock fabricates a report.

Refusals: 403 for a missing permission; 404 for an unknown account; 409 `STALE_VERSION` with the
current funding-account row; 409 `QUERY_PENDING` while a query is outstanding; 422 for a negative,
fractional or out-of-range threshold.

### Routes, funding accounts and banks — `/payouts/routes` (PAY-08)

**Status: approved 2026-11-13.** Reading and managing this workspace requires
`psp.route.manage`. All writes require an `Idempotency-Key`. Route, funding-account and provider
versions are opaque BFF tokens because the payout schema has no `updated_at` column for these
records. The BFF never returns a raw funding-account identifier, credential reference, endpoint or
secret.

| Call | Body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/routes` | — | `psp.route.manage` | All routes, including inactive routes |
| GET `/payouts/routes/options` | — | `psp.route.manage` | Service-supplied country codes, destination types, rails, destination providers, funding accounts and banks; bank options include `pesalink_enabled` and `eft_enabled` |
| POST `/payouts/routes` | `{ country_code, destination_type, rail, destination_provider_id, payout_account_id, min_amount, max_amount, priority, active }` | `psp.route.manage` | Idempotency-Key required; amounts are whole-unit strings |
| PATCH `/payouts/routes/:id` | Same route fields plus `version` | `psp.route.manage` | Idempotency-Key required; returns the new version |
| POST `/payouts/routes/preview` | `{ country_code, destination_type, destination_provider_id, amount }` | `psp.route.manage` | Service-calculated; no destination phone, account or other raw identifier is sent |
| PATCH `/payouts/funding-accounts/:id/status` | `{ status: "ACTIVE" \| "DISABLED", reason, version }` | `psp.route.manage` | Idempotency-Key required; reason (3–255) goes to the audit entry |
| PATCH `/payouts/providers/:id/status` | `{ status: "ACTIVE" \| "DISABLED", reason, version }` | `psp.route.manage` | Idempotency-Key required; reason (3–255) goes to the audit entry |

`GET /payouts/routes` returns `{ items }`. Each route includes its `id`, `country_code`,
`destination_type`, `rail`, nullable `destination_provider_id` and provider summary,
`payout_account_id` and a funding-account summary (`id`, `name`, provider, account type,
`identifier_masked`, currency and status), `min_amount`, `max_amount`, `priority`, `active` and
`version`. The options endpoint returns status and version for mutable providers and funding
accounts, and status for banks:

```json
{
  "countries": ["KE"],
  "destination_types": ["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE", "TILL", "PAYBILL"],
  "rails": ["MOBILE_MONEY", "PESALINK", "BANK_EFT", "RTGS", "B2B"],
  "providers": [{ "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa", "provider_type": "MNO", "country_code": "KE", "status": "ACTIVE", "version": "opaque-version" }],
  "funding_accounts": [{ "id": 1, "name": "M-Pesa B2C account", "provider": { "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa" }, "account_type": "B2C_SHORTCODE", "identifier_masked": "••••••0100", "currency": "KES", "status": "ACTIVE", "version": "opaque-version" }],
  "banks": [{ "id": 1, "code": "01", "name": "KCB Bank", "country_code": "KE", "pesalink_enabled": true, "eft_enabled": true, "status": "ACTIVE" }]
}
```

Only service-provided reference values are offered. The BFF returns all banks, including disabled
banks, so their rail capabilities remain visible.

Route preview returns `{ route, funding_account }` when matched and both values are null when no
route matches. The selected route and funding account come from the payout service; the portal does
not reproduce route selection. Amounts in route rows and previews remain whole-unit decimal strings.

The service validates the route rail/destination pairing: `MOBILE_MONEY` → `MOBILE_MONEY`,
`BANK_ACCOUNT` → `PESALINK`, `BANK_EFT` or `RTGS`, `PESALINK_PHONE` → `PESALINK`, and `TILL` or
`PAYBILL` → `B2B`. `min_amount` is at least 1, both band endpoints are whole units, and
`max_amount >= min_amount`. Creating or editing an active route requires active referenced
providers and funding accounts. A later disable leaves the route definition intact but excludes it
from matching.

Refusals: 403 for missing permission; 404 for an unknown record; 409 `STALE_VERSION` with the
current record; 422 field errors for unsupported rail/destination pairs or invalid amount bands.

**Decided with approval:**

- Match a provider-specific route before a catch-all route, then choose the lowest numeric priority;
  if specificity and priority tie, choose the lowest route id. This precedence is implemented by the
  payout service and returned by preview, never calculated by the portal.
- Disabling a provider or funding account leaves route definitions intact, but the service excludes
  routes that reference a disabled resource from preview and new payouts. Already-submitted payouts
  are unaffected.
- Require a trimmed 3–255 character reason when changing a provider or funding-account status and
  store it on the audit entry.

### Payout fee plans — `/payouts/fee-plans` (PAY-09)

**Status: approved 2026-11-13.** Reading, previewing and managing plans require
`psp.payout.fee_manage`. Plans and bands are fixed once created; to change pricing, create a new plan
and use the existing merchant-profile assignment flow. The payout service calculates fees and
returns the preview. All writes require an `Idempotency-Key`; status changes include `updated_at`.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/fee-plans` | list params; `status`, `currency`, `search` (code or name); `sort` on `code`, `created_at` | `psp.payout.fee_manage` | Each plan with bands, `rounding_mode`, `current_usage`, `scheduled_usage`; `totals` per status |
| GET `/payouts/fee-plans/:id` | — | `psp.payout.fee_manage` | The plan, bands, and assignment `usage` |
| POST `/payouts/fee-plans` | `{ code, name, currency, rounding_mode, bands: [band] }` | `psp.payout.fee_manage` | `rounding_mode`: `HALF_UP`, `UP`, or `DOWN`; unique code; at least one band |
| POST `/payouts/fee-plans/:id/status` | `{ status: "ACTIVE" \| "DISABLED", reason, updated_at }` | `psp.payout.fee_manage` | Disable refused with 422 `PLAN_IN_USE` while a current or scheduled assignment uses the plan; returns `data.windows` |
| POST `/payouts/fee-plans/:id/preview` | `{ amount }` | `psp.payout.fee_manage` | `{ amount, fee, total_debit, currency, rounding_mode, band }`, calculated by payout service; 422 `NO_BAND` when no band covers the amount |

`GET /payouts/fee-plans` returns `{ items, page, pageSize, totalItems, totals }`. Usage rows contain
`merchant_id`, `merchant_name`, `destination_type` (null = all destinations), `effective_from`,
`effective_to`, `current`, and `scheduled`. Fee plans are assigned using the existing
`POST /merchants/:id/payout/fee-plans` and
`PATCH /merchants/:id/payout/fee-plans/:assignmentId` routes documented under ONB-08; exact
destination assignments take precedence over a catch-all. Fees are charged to the merchant on top
of the payout amount: `total_debit = amount + fee`.

Bands use the COL-07 shape `{ min_amount, max_amount | null, fixed_fee, percent_bps, min_fee,
max_fee | null }`; money is whole-unit strings. The COL-07 whole-money, percentage, minimum/maximum
and non-overlap rules apply. Refusals include 403 for missing permission, 409 `STALE_VERSION`, and
422 field errors, `NO_BAND`, or `PLAN_IN_USE` with the blocking assignment windows.

### Payout webhooks — `/payouts/webhooks` (PAY-10)

**Status: approved 2026-11-13.** Reading requires `psp.payout.view`, the PAY-01 viewer permission.
Individual resends require `psp.payout.webhook_resend` (payout operator and approver); bulk resends
require `psp.payout.webhook_bulk_resend` (payout approver only). Collections and finance may read
these rows through their existing read-only PAY-01 access. Events come from
`psp_payout.merchant_webhook.event_type`: `PAYOUT_SUCCESS`, `PAYOUT_FAILED`, `PAYOUT_RETURNED`,
`BATCH_COMPLETED`, and `PAYOUT_PENDING_APPROVAL`.

| Call | Body or query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/payouts/webhooks` | list params; `status`, `event_type`, `merchant_id`, `from`, `to`, `search` (payout client reference, batch reference or idempotency key) | `psp.payout.view` | Newest first; `sort` on `created_at`, `attempt_count`, `next_attempt_at`; beside `items`, `totals` per status |
| GET `/payouts/webhooks/:id` | — | `psp.payout.view` | The row plus masked `payload` (as sent, read-only) and `attempts` `[{ attempt_no, http_status, response_ms, error_message, attempted_at }]`, oldest first |
| POST `/payouts/webhooks/:id/resend` | `{ version }` | `psp.payout.webhook_resend` | FAILED or DEAD only → PENDING, `next_attempt_at` now; keep the same `idempotency_key` and `payload` |
| GET `/payouts/merchants/:merchantId/webhooks/dead` | — | `psp.payout.webhook_bulk_resend` | `{ count, webhook_url }` from the merchant's current `payout_webhook_url` |
| POST `/payouts/merchants/:merchantId/webhooks/resend-dead` | `{ expected_count }` | `psp.payout.webhook_bulk_resend` | Every DEAD webhook for the merchant → PENDING; 409 `COUNT_CHANGED` with the new count if it differs from `expected_count` |

Webhook rows include `id`, `merchant_id`, `merchant_name`, current `webhook_url`, `event_type`,
`idempotency_key`, `subject` (`PAYOUT` or `PAYOUT_BATCH`, with public id and reference label),
`status`, nullable `status_description` (the latest attempt's service error), `next_attempt_at`,
`attempt_count`, `last_attempt`, `created_at`, and an opaque `version`.
`last_attempt` is null before the first attempt, otherwise
`{ attempt_no, http_status, response_ms, error_message, attempted_at }`.
The payout service owns and changes `version`; the portal does not derive it from `created_at` or
`attempt_count`. The BFF issues and changes the opaque token; the detail also includes `payload` and
all `attempts`. The BFF masks or omits every
phone, account, and destination number in the payload. Attempt rows use the payout schema's
`attempted_at`; the portal displays it in EAT.

All writes require an `Idempotency-Key` and are audited. Single resend requires the current opaque
`version`; a mismatch returns 409 `STALE_VERSION` with the fresh row. Both resend calls refuse with
422 `NO_WEBHOOK_URL` when the merchant has no payout webhook URL. Single resend refuses with 422
`NOT_RESENDABLE` unless status is FAILED or DEAD. Bulk resend refuses with 422 `NOTHING_TO_RESEND`
for a zero count, and returns 409 `COUNT_CHANGED` if the merchant's DEAD count changed after the
confirmation. A missing idempotency key returns 422 `IDEMPOTENCY_KEY_REQUIRED`. The list is
server-paged and filtered; dates are UTC instants corresponding to EAT calendar-day filters.

### Payouts dashboard — `/payouts/dashboard` (PAY-11)

**Status: approved 2026-11-13.** Shown at the top of the Payouts home, opening on today (EAT),
as COL-08 is on the Collections home. Read-only, `psp.payout.view` (the payout team, and collections
and finance read-only). Every figure is counted, summed or ranked by the BFF; the portal never adds
figures up. Each count links to the list that shows the same count with the same filters.

GET `/payouts/dashboard?from=…&to=…` (ISO instants, `to` exclusive; the portal sends EAT days):

```json
{
  "payouts": {
    "total": 24,
    "by_status": { "SUCCESS": 15, "FAILED": 2, "RETURNED": 1, "PENDING_APPROVAL": 3, "SUBMITTED": 2, "UNKNOWN": 1 },
    "by_rail": [{ "rail": "MOBILE_MONEY", "count": 17 }, { "rail": "PESALINK", "count": 3 }]
  },
  "provider_success": [
    { "provider": { "id": 1, "code": "SAFKE", "name": "Safaricom M-Pesa" },
      "success": 12, "failed": 1, "returned": 1, "unknown": 1, "success_rate_bps": 8571 }
  ],
  "approvals": {
    "STAFF": { "count": 4, "oldest_waiting_since": "2026-11-13T05:10:00Z" },
    "MERCHANT": { "count": 2, "oldest_waiting_since": "2026-11-13T07:00:00Z" }
  },
  "attention": { "UNKNOWN": 1, "STUCK": 1, "RETRYABLE": 1 },
  "screening": { "open": 2, "hit": 1, "review": 1, "oldest_checked_at": "2026-11-13T06:00:00Z" },
  "float": { "accounts": 5, "below_threshold": 1, "stale": 1 },
  "webhooks": {
    "failed": 1,
    "dead": 2,
    "by_merchant": [{ "merchant_id": 2, "merchant_name": "Baraka Hardware", "failed": 1, "dead": 1 }]
  }
}
```

- **Period figures** (`payouts`, `provider_success`) count payouts **created** in the period, by
  their status now, as the PAY-01 list filters `from`/`to` on `created_at`.
- `by_rail` and `provider_success` use the rail and provider of the payout's live or last attempt,
  as the PAY-01 row does; a payout with no attempt yet counts in `total` and `by_status` only.
- `success_rate_bps` is SUCCESS against SUCCESS + FAILED + RETURNED, in basis points; `unknown` is
  shown but not in the rate (not ended); null when none has ended.
- **State now**, whatever the period: `approvals` (PENDING_APPROVAL items per queue as PAY-03 lists
  them, a batch's payouts counted as their batch; `oldest_waiting_since` null when empty),
  `attention` (totals per reason as PAY-04), `screening` (OPEN HIT and REVIEW results as PAY-05, split
  by result), `float` (funding accounts as PAY-07 lists them, with its `below_threshold` and `stale` flags) and
  `webhooks` (payout webhooks FAILED or DEAD, as PAY-10).

#### Analytics fields (approved 2026-11-13, revised the same day)

Added to the same response so the dashboard shows the period's business figures and charts them.
All counted, summed, ranked and rated by the BFF; the portal only draws them. Revised to keep what
the business acts on (decided with the product owner): `paid_by_destination_type` and the payout
counts per bucket are gone (rail already shows the channel mix); `top_merchants`, the per-bucket
rate and `previous` are added.

```json
{
  "paid_out": [{ "currency": "KES", "count": 15, "amount": "412000", "fee_amount": "1450" }],
  "success_rate": { "success": 15, "ended": 18, "rate_bps": 8333 },
  "completion_seconds": { "count": 15, "p50": 41, "p95": 380 },
  "failure_codes": [{ "failure_code": "INVALID_ACCOUNT", "count": 2 }],
  "top_merchants": [
    { "merchant_id": 4, "merchant_name": "Mama Mboga Fresh", "currency": "KES", "count": 3, "amount": "633000" }
  ],
  "series": {
    "unit": "day",
    "buckets": [
      { "start": "2026-11-12T21:00:00Z", "paid": [{ "currency": "KES", "count": 3, "amount": "52000" }],
        "success_rate_bps": 7500 }
    ]
  },
  "previous": {
    "from": "2026-10-14T21:00:00Z",
    "to": "2026-11-12T21:00:00Z",
    "paid_out": [{ "currency": "KES", "count": 12, "amount": "380000", "fee_amount": "1210" }],
    "success_rate": { "success": 12, "ended": 15, "rate_bps": 8000 },
    "completion_seconds": { "count": 12, "p50": 45, "p95": 410 },
    "series": { "buckets": [{ "start": "2026-10-14T21:00:00Z", "paid": [] }] }
  }
}
```

- `paid_out`: payouts created in the period and now SUCCESS, per currency. `amount` is what
  recipients received, `fee_amount` the fees charged to merchants (whole-unit strings).
- `success_rate`: SUCCESS against SUCCESS + FAILED + RETURNED over every payout created in the
  period (CANCELLED never reached a provider). `rate_bps` null when `ended` is 0.
- `completion_seconds`: for those SUCCESS payouts, `completed_at − submitted_at` in whole seconds;
  `p50` and `p95` by nearest rank, both null when `count` is 0. The portal labels a sample under
  20 as small.
- `failure_codes`: FAILED and RETURNED payouts by `failure_code`, most first, up to 5.
- `top_merchants`: the SUCCESS payouts by merchant and currency, the 5 largest amounts per currency.
- `series`: `unit` and buckets exactly as COL-08's. `paid` sums the SUCCESS payouts created in the
  bucket per currency; `success_rate_bps` is `success_rate` for payouts created in the bucket, null
  when none ended there.
- `previous`: the same figures for the period of equal length that ends where this one starts
  (`from`, `to` given), and its `series.buckets` (same unit and count, `paid` only) so the chart can
  draw it beside this period. The portal shows the change from these two values (percent for money,
  points for rates); it never sums them.
- **Running periods** (approved 2026-11-15): while the period is still running (`to` after now),
  the previous period's figures stop at the same elapsed time: at 10:40 today they cover
  yesterday 00:00–10:40, not all of yesterday. `previous.from` stays where the previous period
  starts; `previous.to` is where its figures stop. `previous.series.buckets` still cover the whole
  previous period, so the dashed line keeps its shape. A closed period is compared with the whole
  previous period (`previous.to` = this `from`). The portal labels the comparison "previous day to
  10:40".

#### Links

| Figure | Opens |
| --- | --- |
| `payouts.total`, `by_status`, `by_rail` | PAY-01 list with the period, plus `status` or `rail` |
| A provider, and its success / failed / returned / unknown | PAY-01 list with the period and `provider_id`, plus `status` |
| `paid_out`, `success_rate.success` | PAY-01 list, period, `status=SUCCESS` (and `currency`) |
| `top_merchants` row | PAY-01 list, period, `status=SUCCESS`, `merchant_id`, `currency` |
| `failure_codes` row | PAY-01 list, period, `failure_code` |
| `approvals` per queue | PAY-03 queue (`queue`) |
| `attention` per reason | PAY-04 (`reason`) |
| `screening.open` | PAY-05, `state=OPEN` |
| `float` | PAY-07 (every account, flagged) |
| `webhooks`, per merchant | PAY-10 list by `status` (and `merchant_id`) |

`series`, `completion_seconds` and `previous` describe the periods and have no list of their own.

Decided with it: GET `/payouts` (PAY-01) gains `currency` (exact, on `currency_code`) and
`failure_code` (exact) filters, so the per-currency and failure-code figures open a list with the
same count.

### Ledger — `/ledger` (FIN-01, FIN-02, FIN-03, FIN-05)

**Status: approved 2026-11-13.** Phase 1 of brief 04: read the books, and freeze or unfreeze a
merchant's accounts. Built on `psp_ledger` (`docs/sql/ledger_schema.sql`). The ledger is the book of
record: every balance here comes from it, never from collection or payout figures.

Decided with it (2026-11-13):
- Merchant balances and holds are readable with `psp.ledger.view` **or** `psp.payout.view` (the
  spec's "payout team view").
- The controller (`psp.ledger.adjust`) freezes and unfreezes, with a reason; no second person.
- Every signed-in staff member sees the ledger light; only `psp.ledger.view` opens the controls.

Money and balances are whole-unit decimal strings. A balance is on the account's normal side and may
be negative only where `allow_negative` is true (`-?\d+`). Times are UTC; `effective_date` is a date.

| Call | Query or body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/ledger/health` | — | any signed-in staff account | `{ healthy, breaks, checked_at }` for the header light |
| GET `/ledger/controls` | — | `psp.ledger.view` | FIN-03 (below) |
| GET `/ledger/accounts` | list params; `account_type`, `owner_type`, `currency`, `status`, `search` (name or owner name) | `psp.ledger.view` | Account rows (below), by name. `sort`: `name`, `balance` |
| GET `/ledger/accounts/:id/statement` | `from`, `to` (EAT days sent as instants, `to` exclusive), `page`, `pageSize` | `psp.ledger.view` | FIN-02 statement (below); lines oldest first |
| GET `/ledger/entries/:id` | — | `psp.ledger.view` | FIN-02 entry detail (below) |
| GET `/ledger/merchant-balances` | list params; `merchant_id`, `currency`, `status`, `search` (merchant name) | `psp.ledger.view` or `psp.payout.view` | FIN-01 rows (below). `sort`: `merchant_name`, `available`, `total`. `totals` per status (whole list); `money: { available, reserved }` (filtered) |
| POST `/ledger/merchant-balances/:merchantId/:currency/status` | `{ action: "FREEZE" \| "UNFREEZE", reason, available_version, reserved_version }` | `psp.ledger.adjust` | Both accounts change together. Idempotency-Key required |
| GET `/ledger/holds` | list params; `status` (`ACTIVE` default, `CAPTURED`, `RELEASED`), `merchant_id`, `currency`, `expired` (`true`), `from`, `to` (on `created_at`) | `psp.ledger.view` or `psp.payout.view` | FIN-05 rows (below). ACTIVE oldest first, others newest first; `sort`: `created_at`, `amount`. `totals` per status; `money: { held }` (filtered) |

#### Controls (FIN-03)

```json
{
  "healthy": false,
  "checked_at": "2026-11-13T09:00:00Z",
  "trial_balance": [
    { "currency": "KES", "debit_normal": "4820150", "credit_normal": "4820150", "difference": "0" }
  ],
  "unbalanced_entries": [
    { "ledger_entry_id": 70490, "entry_type": "ADJUSTMENT", "currency": "KES", "total_debit": "1500", "total_credit": "1000", "created_at": "2026-11-12T10:00:00Z" }
  ],
  "balance_mismatches": [
    { "ledger_account_id": 31, "name": "Acme Traders available (KES)", "account_type": "MERCHANT_AVAILABLE", "currency": "KES", "stored_balance": "182500", "lines_balance": "182000", "difference": "500" }
  ]
}
```

- `trial_balance`: per currency, the sum of debit-normal account balances against the sum of
  credit-normal ones. `difference` = debit_normal − credit_normal.
- `healthy` is true when every `difference` is "0" and both lists are empty. `breaks` (health) is
  the number of non-zero differences plus the rows in both lists.

#### Account row

```json
{
  "id": 31,
  "name": "Acme Traders available (KES)",
  "account_type": "MERCHANT_AVAILABLE",
  "owner_type": "MERCHANT",
  "owner": { "id": 1, "name": "Acme Traders" },
  "currency": "KES",
  "normal_side": "CREDIT",
  "balance": "182500",
  "allow_negative": false,
  "status": "ACTIVE",
  "version": 14,
  "updated_at": "2026-11-12T10:00:00Z"
}
```

`owner` is null for PLATFORM accounts; for a paybill or funding account it names it (shortcode or
account name).

#### Statement (FIN-02)

```json
{
  "account": { "id": 31, "name": "Acme Traders available (KES)", "...": "the account row" },
  "from": "2026-10-31T21:00:00Z",
  "to": "2026-11-13T21:00:00Z",
  "opening_balance": "120000",
  "closing_balance": "182500",
  "items": [
    {
      "line_id": 9001,
      "entry_id": 70412,
      "entry_type": "PAYMENT_RECEIVED",
      "effective_date": "2026-11-10",
      "created_at": "2026-11-10T07:13:06Z",
      "source_system": "COLLECTION",
      "source_reference": "received_payment:8812",
      "source": { "kind": "RECEIVED_PAYMENT", "public_id": "0193a2b5-…" },
      "description": "Received payment SJK3L9XQ2P",
      "debit": "0",
      "credit": "12350",
      "balance_after": "132350"
    }
  ],
  "page": 1, "pageSize": 50, "totalItems": 9, "totalPages": 1
}
```

- Lines are the account's, with `created_at` in the range, oldest first (statement order).
- `opening_balance` is the `balance_after` of the last line before `from` ("0" if none);
  `closing_balance` that of the last line before `to` (the opening balance if none). Both come from
  the BFF whatever page is shown; the portal never sums lines.
- When the range ends after now, `closing_balance` equals the account's stored `balance`.
- `source` resolves `source_reference` for linking: `RECEIVED_PAYMENT` (`received_payment:<id>`) or
  `PAYOUT` (`payout:<id>`) with the record's `public_id`; null for anything else (shown as text).

#### Entry detail (FIN-02)

```json
{
  "id": 70412,
  "entry_type": "PAYMENT_RECEIVED",
  "source_system": "COLLECTION",
  "source_reference": "received_payment:8812",
  "source": { "kind": "RECEIVED_PAYMENT", "public_id": "0193a2b5-…" },
  "idempotency_key": "collection:received_payment:8812",
  "currency": "KES",
  "total_amount": "12500",
  "description": "Received payment SJK3L9XQ2P",
  "effective_date": "2026-11-10",
  "created_by": { "kind": "SERVICE", "name": "collection-service" },
  "created_at": "2026-11-10T07:13:06Z",
  "reverses_entry_id": null,
  "reversed_by_entry_id": null,
  "lines": [
    { "line_id": 9000, "account": { "id": 3, "name": "Paybill 400200 clearing (KES)", "account_type": "COLLECTION_CLEARING" }, "debit": "12500", "credit": "0", "balance_after": "512500" },
    { "line_id": 9001, "account": { "id": 31, "name": "Acme Traders available (KES)", "account_type": "MERCHANT_AVAILABLE" }, "debit": "0", "credit": "12350", "balance_after": "132350" },
    { "line_id": 9002, "account": { "id": 7, "name": "Fee revenue (KES)", "account_type": "FEE_REVENUE" }, "debit": "0", "credit": "150", "balance_after": "48150" }
  ]
}
```

`created_by` is `{ kind: "SERVICE", name }` for a service, `{ kind: "STAFF", id, name }` for an ops
user. `reverses_entry_id` and `reversed_by_entry_id` link a reversal both ways.

#### Merchant balance row (FIN-01)

```json
{
  "merchant_id": 1,
  "merchant_name": "Acme Traders",
  "currency": "KES",
  "available": "182500",
  "reserved": "25050",
  "total": "207550",
  "status": "ACTIVE",
  "available_account": { "id": 31, "version": 14 },
  "reserved_account": { "id": 32, "version": 6 },
  "active_holds": { "count": 2, "amount": "25050" },
  "updated_at": "2026-11-12T10:00:00Z"
}
```

- `total` = available + reserved, from the BFF.
- `status` is FROZEN when either account is FROZEN, CLOSED when both are, otherwise ACTIVE.

Freeze or unfreeze rules (FIN-01):
- Reason required, 3–255 characters (422 `VALIDATION` on `reason`).
- Both versions must be current (409 `STALE_VERSION` with the fresh row).
- FREEZE on a frozen row or UNFREEZE on an active one → 409 `NOTHING_TO_CHANGE`.
- A CLOSED account → 422 `ACCOUNT_CLOSED`.
- Audited as `LEDGER_ACCOUNTS_FROZEN` / `LEDGER_ACCOUNTS_UNFROZEN` with the reason.
- While frozen, the ledger refuses every new entry on those accounts: payouts stop and incoming money
  can't be credited (spec FIN-01).

#### Hold row (FIN-05)

```json
{
  "id": 12,
  "hold_reference": "payout:502",
  "merchant_id": 4,
  "merchant_name": "Mama Mboga Fresh",
  "currency": "KES",
  "amount": "250150",
  "status": "ACTIVE",
  "created_at": "2026-11-11T08:20:02Z",
  "expires_at": "2026-11-12T08:20:02Z",
  "expired": true,
  "closed_at": null,
  "payout": { "public_id": "0193a2c4-…", "client_reference": "SUPPLIER-2231", "status": "PENDING_APPROVAL" }
}
```

- `expired` is true for an ACTIVE hold past `expires_at`.
- `payout` is null when the reference isn't a payout.
- No route closes a hold: it closes only by capture or release in the payout flow (spec FIN-05).

### Reconciliation — `/ledger/reconciliation` (FIN-04)

**Status: approved 2026-11-13.** The four checks of spec FIN-04, each listing its breaks with
links to both sides. Read-only, `psp.ledger.view`: a break is fixed at its source (posting,
capture, release) or by an adjustment (FIN-06), never by changing the report. The BFF compares;
the portal only shows what it found.

Decided with it (2026-11-13):
- **Period:** the collections and payout checks cover a period of EAT days, by default the last
  7 days, today included. Suspense and float are compared as they stand now.
- **Not yet posted:** a received payment counts as a break only once it is more than 15 minutes
  old. Until then it shows as "posting".
- **Float:** compared to the cent. Any difference is a break, shown exactly.

| Call | Query | Notes |
| --- | --- | --- |
| GET `/ledger/reconciliation` | `from`, `to` (EAT days sent as instants, `to` exclusive) | The summary of the four checks (below) |
| GET `/ledger/reconciliation/:check` | `from`, `to`; list params | `:check` is `collections`, `suspense`, `payout-holds` or `float`. Its breaks, paged, oldest first; `totals` per `kind` |

Summary:

```json
{
  "checked_at": "2026-11-13T09:00:00Z",
  "from": "2026-11-06T21:00:00Z",
  "to": "2026-11-13T21:00:00Z",
  "checks": [
    { "check": "collections", "breaks": 3, "posting": 1, "compared": 118 },
    { "check": "suspense", "breaks": 1, "posting": 0, "compared": 4 },
    { "check": "payout-holds", "breaks": 2, "posting": 0, "compared": 41 },
    { "check": "float", "breaks": 1, "posting": 0, "compared": 5 }
  ]
}
```

`compared` is how many records (payments, paybills, final payouts, funding accounts) the check
looked at; `breaks` how many of its rows are breaks. A check with 0 breaks is clean.

#### Collections to ledger

Received payments with `received_at` in the period, against the ledger entries posted from them.
Break `kind`:
- `NOT_POSTED`: a payment with no `ledger_entry_id`, more than 15 minutes after `received_at`.
  Younger ones are `POSTING`, not a break.
- `NO_PAYMENT`: a collection entry in the period whose `source_reference` names no received
  payment.
- `AMOUNT_DIFFERS`: per EAT day, paybill and currency, the posted payments' amounts against the
  clearing debits of their entries. Not-posted payments and orphan entries are listed on their
  own rows and left out of this sum, so a break is never counted twice.

```json
{
  "kind": "NOT_POSTED",
  "day": "2026-11-12",
  "paybill": { "id": 1, "shortcode": "400200" },
  "currency": "KES",
  "payment": { "public_id": "0193…", "receipt": "SJK3L9XQ2P", "amount": "2600", "received_at": "2026-11-12T08:00:00Z" },
  "entry": null,
  "source_amount": "2600",
  "ledger_amount": "0",
  "difference": "2600"
}
```

`payment` is null on `NO_PAYMENT`, `entry` (`{ id, amount, created_at }`) null on `NOT_POSTED`.
Both are null on `AMOUNT_DIFFERS`, which links to the day's payments list and the clearing
account's statement instead (`clearing_account_id`).

#### Suspense

Per paybill and currency: the `SUSPENSE` account's balance against the amounts of its open cases
(OPEN, IN_REVIEW, REFUND_PENDING) over a received payment. Cases over a raw C2B message are
never posted to the ledger and are left out. Break `kind`: `TOTALS_DIFFER`.

```json
{
  "kind": "TOTALS_DIFFER",
  "paybill": { "id": 2, "shortcode": "400300" },
  "currency": "KES",
  "suspense_account_id": 6,
  "ledger_balance": "4500",
  "open_cases": { "count": 2, "amount": "3300" },
  "difference": "1200"
}
```

#### Payouts to holds

Payouts created in the period that have ended (SUCCESS, FAILED, CANCELLED, RETURNED), against
their hold `payout:<id>`. Break `kind`:
- `NOT_CAPTURED`: a SUCCESS payout without a CAPTURED hold.
- `NOT_RELEASED`: a FAILED, CANCELLED or RETURNED payout without a RELEASED hold.
- `HOLD_STILL_ACTIVE`: an ACTIVE hold on an ended payout. This kind takes precedence over the two
  above.
- A payout that never reserved funds (`funds_reserved_at` null, e.g. cancelled during screening)
  needs no hold and is never a break.

```json
{
  "kind": "HOLD_STILL_ACTIVE",
  "payout": { "public_id": "0193…", "client_reference": "PAYROLL-NOV-022", "status": "FAILED", "merchant_id": 2, "merchant_name": "Baraka Hardware", "total_debit": "12030", "currency": "KES" },
  "hold": { "id": 9, "reference": "payout:510", "status": "ACTIVE", "amount": "12030" }
}
```

`hold` is null when the payout has none.

#### Float

Per funding account: its latest provider-reported balance (may have cents) against its
`PAYOUT_FLOAT` ledger balance. The difference is exact, to the cent. Break `kind`: `DIFFERS`, for
any non-zero difference. An account never reported is `NOT_REPORTED`.

```json
{
  "kind": "DIFFERS",
  "funding_account": { "id": 1, "name": "M-Pesa B2C account", "identifier_masked": "••••••0100" },
  "currency": "KES",
  "float_account_id": 12,
  "provider_balance": "450000.25",
  "reported_at": "2026-11-13T08:55:00Z",
  "stale": false,
  "ledger_balance": "4310000",
  "difference": "-3859999.75"
}
```

`difference` = provider_balance − ledger_balance. `stale` follows PAY-07 (no report within an
hour).

### Adjustments and reversals — `/ledger/adjustments`, `/ledger/entries` (FIN-06)

**Status: approved 2026-11-14.** Corrections to the ledger: a reversal posts the mirror image of an
entry; an adjustment posts a balanced ADJUSTMENT entry. Entries are never edited or deleted. Built on
`ledger_entry` and `ledger_entry_line` (`docs/sql/ledger_schema.sql`: `post_ledger_entry`,
`reverse_ledger_entry`, `uq_le_reverses`, `ck_la_no_overdraft`) and a BFF-owned
`ledger_adjustment` table holding adjustments until they are approved.

Decided with it (2026-11-14):
- **Adjustments are maker-checker.** Finance (`psp.ledger.adjust`) prepares one; another holder of
  `psp.ledger.adjust` approves it, and only then is the entry posted. Nobody decides their own
  (403 `ck_adj_four_eyes`). An adjustment can credit a merchant's available balance, which the
  merchant can then pay out.
- **Reversals post at once**, by one holder of `psp.ledger.adjust` with a reason: a reversal only
  mirrors an entry that already exists, and an entry is reversed once.
- **Entries tied to a payout hold are not reversed here** (`PAYOUT_RESERVE`, `PAYOUT_CAPTURE`,
  `PAYOUT_RELEASE`): the hold would disagree with the books. 422 `HOLD_ENTRY`; fix it through the
  payout (PAY-04). Every other type, a reversal included, can be reversed once.

| Call | Query or body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/ledger/adjustments` | list params; `status` (`PENDING_APPROVAL` default, `POSTED`, `REJECTED`), `currency`, `from`, `to` (on `created_at`) | `psp.ledger.view` | Adjustment rows (below). Waiting oldest first, others newest first; no other `sort`. `totals` per status (whole list) |
| GET `/ledger/adjustments/:id` | — | `psp.ledger.view` | The adjustment (below) |
| POST `/ledger/adjustments` | `{ currency, description, source_reference, lines: [{ account_id, debit } \| { account_id, credit }] }` | `psp.ledger.adjust` | 201 with the adjustment, `PENDING_APPROVAL`. Nothing is posted yet. Idempotency-Key required |
| POST `/ledger/adjustments/:id/decision` | `{ decision: "APPROVED" \| "REJECTED", reason?, updated_at }` | `psp.ledger.adjust` | APPROVED posts the entry; 200 with the adjustment. Idempotency-Key required |
| GET `/ledger/entries` | list params; `entry_type` (`REVERSAL` or `ADJUSTMENT`), `from`, `to` (on `created_at`) | `psp.ledger.view` | Entry rows (below), newest first |
| POST `/ledger/entries/:id/reversal` | `{ reason }` | `psp.ledger.adjust` | Posts the mirror entry; 201 with its entry detail. Idempotency-Key required |

#### Adjustment

```json
{
  "id": 12,
  "status": "PENDING_APPROVAL",
  "currency": "KES",
  "total_amount": "500",
  "description": "Fee charged twice on SJK3L9XQ2P",
  "source_reference": "received_payment:8812",
  "lines": [
    { "account": { "id": 7, "name": "Fee revenue (KES)", "account_type": "FEE_REVENUE", "balance": "48150", "status": "ACTIVE" }, "debit": "500", "credit": "0" },
    { "account": { "id": 31, "name": "Acme Traders available (KES)", "account_type": "MERCHANT_AVAILABLE", "balance": "182500", "status": "ACTIVE" }, "debit": "0", "credit": "500" }
  ],
  "requested_by": { "id": 14, "name": "Lucy Chebet" },
  "created_at": "2026-11-14T07:30:00Z",
  "decided_by": null,
  "decided_at": null,
  "decision_reason": null,
  "ledger_entry_id": null,
  "updated_at": "2026-11-14T07:30:00Z",
  "can_decide": true,
  "cannot_decide_reason": null
}
```

- Lines keep the order they were sent in. `account.balance` and `account.status` are as they stand
  now, so the approver sees what the entry will move.
- `total_amount` is the sum of the debits (= the sum of the credits), from the BFF.
- `ledger_entry_id` is set once POSTED. `decision_reason` is the rejection reason.
- `can_decide` is for the caller: false, with `cannot_decide_reason`, when the caller prepared it
  ("You prepared this adjustment"), it is no longer waiting, or the caller lacks
  `psp.ledger.adjust`. The BFF refuses those cases anyway.
- The adjustment row in lists is the same record without `lines`, with `line_count`.

Preparing an adjustment (422 `VALIDATION`, each on its field):
- `currency` `^[A-Z]{3}$`; `description` 3–255 characters; `source_reference` 3–80 characters,
  the record it corrects (e.g. `received_payment:8812`, `ledger_entry:70412`, a bank reference).
- `lines`: 2 to 20. Each has exactly one of `debit` or `credit`, a whole number from 1 to
  9999999999999 as a string (`lines.N.debit` / `lines.N.credit`).
- Each `account_id` exists (`lines.N.account_id`), is in `currency`, is `ACTIVE`, and appears once.
- Total debits equal total credits (`lines`: "Debits and credits differ by KES 500").

Deciding:
- `updated_at` must be current (409 `STALE_VERSION` with the fresh adjustment), so two approvers
  can't both decide. A decided adjustment is never decided again.
- The preparer → 403 `ck_adj_four_eyes`.
- REJECTED needs a `reason` of 3–255 characters (422 `VALIDATION` on `reason`).
- APPROVED calls `post_ledger_entry` with `entry_type` ADJUSTMENT, `source_system` OPS, the
  `source_reference` and description, `idempotency_key` `ADJUSTMENT:<id>`, and `created_by` the
  preparer. The ledger may refuse; the adjustment then stays `PENDING_APPROVAL` and the reply
  carries the refusal: 422 `ck_la_no_overdraft` ("Would take Acme Traders available (KES) below
  zero"), or 422 `ACCOUNT_NOT_ACTIVE` (an account was frozen or closed since).
- Audited as `LEDGER_ADJUSTMENT_PREPARED`, `LEDGER_ADJUSTMENT_APPROVED` (with the entry id) and
  `LEDGER_ADJUSTMENT_REJECTED` (with the reason).

Reversing an entry:
- `reason` 3–255 characters (422 `VALIDATION`); it becomes the reversal's description.
- Already reversed → 409 `uq_le_reverses`. A hold entry → 422 `HOLD_ENTRY`. A line's account
  not active → 422 `ACCOUNT_NOT_ACTIVE`. A balance would go below zero where the account doesn't
  allow it → 422 `ck_la_no_overdraft`, naming the account.
- Posted by `reverse_ledger_entry`: `entry_type` REVERSAL, `source_system` LEDGER, the original's
  `source_reference`, `created_by` the caller. Audited as `LEDGER_ENTRY_REVERSED` with the reason.

Entry detail (FIN-02) gains three fields:

```json
{
  "can_reverse": false,
  "cannot_reverse_reason": "Reversed by LE-70501",
  "adjustment": { "id": 12, "requested_by": "Lucy Chebet", "decided_by": "Peter Omondi" }
}
```

`can_reverse` is for the caller (false without `psp.ledger.adjust`, once reversed, or for a hold
entry, with the reason). `adjustment` is set on an ADJUSTMENT entry posted from an approved
adjustment, otherwise null.

#### Entry row

```json
{
  "id": 70501,
  "entry_type": "REVERSAL",
  "currency": "KES",
  "total_amount": "12500",
  "description": "Posted to the wrong merchant",
  "source_reference": "received_payment:8812",
  "reverses_entry_id": 70412,
  "created_by": { "kind": "STAFF", "id": 9, "name": "Peter Omondi" },
  "created_at": "2026-11-14T08:00:00Z"
}
```

### Revenue and costs — `/ledger/revenue` (FIN-08)

**Status: approved 2026-11-14.** The page opens on this month to date (EAT, decided
2026-11-14). What the platform earned and what providers charged for a period, from
the records that earn or cost money, checked against the ledger's `FEE_REVENUE` and
`PROVIDER_FEE_EXPENSE` movements for the same period. Read-only, `psp.ledger.view`. The BFF
aggregates and compares; the portal only shows what it returns.

| Call | Query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/ledger/revenue` | `from`, `to` (EAT days sent as instants, `to` exclusive; at most 366 days) | `psp.ledger.view` | The report (below). 422 `VALIDATION` on a missing or reversed period |

What counts, and when:
- **Collection fees:** `received_payment.fee_amount` of payments credited to a merchant, by
  `ledger_posted_at`. Payments in suspense or not yet posted earn nothing yet (FIN-04 shows them).
- **Payout fees:** `payout.fee_amount` of payouts that ended `SUCCESS`, by `completed_at` (the
  capture). Failed, cancelled and rejected payouts release their fee back to the merchant.
- **Provider charges:** `payout_attempt.provider_fee` of successful attempts, by the attempt's
  `completed_at` (posted with the capture as `PAYOUT_PROVIDER_FEE`).
- **Ledger movements:** per currency, `FEE_REVENUE` credits minus debits and
  `PROVIDER_FEE_EXPENSE` debits minus credits, over entries created in the period. They include
  adjustments and reversals (FIN-06), which is why they can differ from the records.

```json
{
  "from": "2026-10-31T21:00:00Z",
  "to": "2026-11-14T21:00:00Z",
  "checked_at": "2026-11-14T09:00:00Z",
  "collection_fees": [
    { "merchant": { "id": 1, "name": "Acme Traders" }, "service": { "id": 3, "code": "SALES" }, "currency": "KES", "count": 412, "amount": "8240000", "fees": "61800" }
  ],
  "payout_fees": [
    { "merchant": { "id": 4, "name": "Mama Mboga Fresh" }, "destination_type": "MOBILE_MONEY", "currency": "KES", "count": 37, "amount": "2210000", "fees": "5550" }
  ],
  "provider_charges": [
    { "provider": { "id": 2, "name": "M-Pesa B2C" }, "rail": "MOBILE_MONEY", "currency": "KES", "count": 37, "charges": "1221" }
  ],
  "totals": [
    {
      "currency": "KES",
      "collection_fees": "61800",
      "payout_fees": "5550",
      "fees": "67350",
      "provider_charges": "1221",
      "net_revenue": "66129",
      "ledger_fee_revenue": "67200",
      "fee_difference": "150",
      "ledger_provider_expense": "1221",
      "charge_difference": "0"
    }
  ]
}
```

- Rows are grouped as named, largest `fees` (or `charges`) first; `count` is the number of
  records and `amount` what they moved. `service` is null for a payment with no merchant service.
- `totals` has one row per currency that appears anywhere. `fees` = collection + payout fees;
  `net_revenue` = fees − provider charges. `fee_difference` = fees − ledger fee revenue;
  `charge_difference` = provider charges − ledger provider expense. Either non-zero is a break.
- All amounts are whole-unit strings; `net_revenue` and the differences may be negative.

### Float funding and sweeps — `/ledger/float` (FIN-07)

**Status: approved 2026-11-14.** Recording money put into the payout float and moved from paybills
to it. These routes post ledger entries for transfers made outside the portal (at the bank or the
provider); they move no money themselves. Built on `post_ledger_entry` (`docs/sql/ledger_schema.sql`)
with the chart of accounts in spec → Finance features.

Decided with it (2026-11-14):
- **One person posts**, Finance (`psp.float.fund`), with no second approver: the entries record
  transfers already made, touch only platform accounts, and FIN-04's float check compares the
  result with the provider's reported balance.
- **A sweep may land short.** Completion records the amount that arrived, up to the amount sent;
  the sweep closes and the shortfall stays in `FLOAT_IN_TRANSIT`, shown with its age, until
  finance clears it with an adjustment (FIN-06).

| Call | Query or body | Permission | Notes |
| --- | --- | --- | --- |
| GET `/ledger/float` | — | `psp.ledger.view` | The float position (below) |
| POST `/ledger/float/fundings` | `{ float_account_id, amount, reference, description }` | `psp.float.fund` | Posts `FLOAT_FUNDING`: Dr that `PAYOUT_FLOAT`, Cr `FLOAT_FUNDING` (same currency). 201 with the entry detail (FIN-02). Idempotency-Key required |
| POST `/ledger/float/sweeps` | `{ clearing_account_id, amount, reference, description }` | `psp.float.fund` | Starts a sweep: `FLOAT_SWEEP`, Dr `FLOAT_IN_TRANSIT`, Cr that paybill's `COLLECTION_CLEARING`. 201 with the sweep (below). Idempotency-Key required |
| POST `/ledger/float/sweeps/:id/completion` | `{ float_account_id, amount, description }` | `psp.float.fund` | Completes it when the money lands: `FLOAT_SWEEP`, Dr that `PAYOUT_FLOAT`, Cr `FLOAT_IN_TRANSIT`, for `amount`, what arrived (1 to the amount sent). 201 with the sweep. Idempotency-Key required |

#### Float position

```json
{
  "float_accounts": [
    { "ledger_account_id": 12, "funding_account": { "id": 1, "name": "M-Pesa B2C account", "identifier_masked": "••••••0100" }, "currency": "KES", "balance": "4310000", "status": "ACTIVE" }
  ],
  "clearing_accounts": [
    { "ledger_account_id": 3, "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards collections" }, "currency": "KES", "balance": "512500", "status": "ACTIVE" }
  ],
  "in_transit": [
    { "ledger_account_id": 5, "currency": "KES", "balance": "200150", "open_amount": "200000", "oldest_open_since": "2026-11-13T07:00:00Z", "left_over": "150", "left_over_since": "2026-11-10T09:30:00Z" }
  ],
  "open_sweeps": [ { "...": "a sweep, below" } ]
}
```

- `in_transit` has one row per currency with a `FLOAT_IN_TRANSIT` account. Its `balance` should
  be "0" once every sweep has completed (spec FIN-07). `open_amount` is what open sweeps account
  for, and `oldest_open_since` is the start of the oldest (null when none is open). `left_over` =
  balance − open amount: money no open sweep explains, such as a shortfall. `left_over_since` is the
  completion time of the oldest completed sweep with a shortfall, null when `left_over` is "0" (an
  approximation once adjustments have cleared part of it).
- `open_sweeps` are the sweeps started and not completed, oldest first.

#### Sweep

```json
{
  "id": 7,
  "status": "IN_TRANSIT",
  "currency": "KES",
  "amount": "200000",
  "landed_amount": null,
  "shortfall": null,
  "reference": "FT2631700042",
  "description": "Weekly sweep to the B2C float",
  "paybill": { "id": 1, "shortcode": "400200", "name": "Onwards collections" },
  "float_account": null,
  "start_entry_id": 80412,
  "completion_entry_id": null,
  "started_by": { "id": 9, "name": "Peter Omondi" },
  "started_at": "2026-11-13T07:00:00Z",
  "completed_by": null,
  "completed_at": null
}
```

- A sweep is the pair of `FLOAT_SWEEP` entries sharing `source_reference` `float_sweep:<id>`
  (idempotency keys `float_sweep:<id>:start` and `float_sweep:<id>:complete`); the BFF numbers
  them and keeps each sweep's reference and description with its number (a BFF-owned
  `float_sweep` table). `status` is `IN_TRANSIT` until completed, then `COMPLETED`.
- `landed_amount`, `shortfall` (= amount − landed amount), `float_account`, `completion_entry_id`,
  `completed_by` and `completed_at` are set on completion.

Rules (422 `VALIDATION` on the field unless a code is named):
- `amount` a whole number from 1 (`^[1-9]\d{0,12}$`); `reference` 3–80 characters (the bank or
  provider transfer reference; it becomes the funding entry's `source_reference`); `description`
  3–255 characters.
- Each account named must be of the right type (`float_account_id` a `PAYOUT_FLOAT`,
  `clearing_account_id` a `COLLECTION_CLEARING`), and every account in the entry `ACTIVE`
  (422 `ACCOUNT_NOT_ACTIVE`).
- A sweep's float account is in the sweep's currency (422 on `float_account_id`).
- Starting a sweep for more than the paybill's clearing balance → 422 `ck_la_no_overdraft`.
- Completing with more than the sweep's amount → 422 on `amount`. Completing a completed sweep →
  409 `SWEEP_COMPLETED`.
- Audited as `FLOAT_FUNDED`, `FLOAT_SWEEP_STARTED` and `FLOAT_SWEEP_COMPLETED`.

### Finance dashboard — `/ledger/dashboard` (FIN-09)

**Status: approved 2026-11-14.** Shown at the top of the Finance home, opening on today (EAT), as
COL-08 and PAY-11 are on theirs. Read-only, `psp.ledger.view`. Every figure is counted or summed
by the BFF with the rules of the screen it opens; the portal never adds figures up.

Decided with it (2026-11-14), keeping only what finance acts on:
- **In:** the period's revenue (net revenue, fees, provider charges) against the previous period,
  one trend of net revenue, and four things waiting for finance now: reconciliation breaks,
  adjustments to approve, expired holds and money left in float in transit.
- **Out:** ledger controls (the header light shows them to every team); payout approvals, float
  thresholds and screening (on the Payouts home, and payout figures rather than the ledger's);
  frozen accounts and merchant funds held (positions, not tasks).

| Call | Query | Permission | Notes |
| --- | --- | --- | --- |
| GET `/ledger/dashboard` | `from`, `to` (EAT days sent as instants, `to` exclusive; at most 366 days) | `psp.ledger.view` | The dashboard (below). 422 `VALIDATION` on a missing, reversed or longer period |

```json
{
  "checked_at": "2026-11-14T09:00:00Z",
  "revenue": [
    { "currency": "KES", "collection_fees": "61800", "payout_fees": "5550", "fees": "67350",
      "provider_charges": "1221", "net_revenue": "66129", "matches_ledger": false }
  ],
  "series": {
    "unit": "hour",
    "buckets": [{ "start": "2026-11-13T21:00:00Z", "net_revenue": [{ "currency": "KES", "amount": "4200" }] }]
  },
  "previous": {
    "from": "2026-11-12T21:00:00Z",
    "to": "2026-11-13T21:00:00Z",
    "revenue": [{ "currency": "KES", "...": "the same fields" }],
    "series": { "buckets": [{ "start": "2026-11-12T21:00:00Z", "net_revenue": [] }] }
  },
  "reconciliation": {
    "breaks": 7,
    "checks": [
      { "check": "collections", "breaks": 3 },
      { "check": "suspense", "breaks": 1 },
      { "check": "payout-holds", "breaks": 2 },
      { "check": "float", "breaks": 1 }
    ]
  },
  "adjustments": { "waiting": 2, "oldest_prepared_at": "2026-11-13T07:00:00Z" },
  "expired_holds": {
    "count": 1,
    "held": [{ "currency": "KES", "amount": "25050" }],
    "oldest_expired_at": "2026-11-10T09:00:00Z"
  },
  "in_transit": [
    { "currency": "KES", "left_over": "2000", "left_over_since": "2026-11-12T10:00:00Z",
      "open_sweeps": 1, "open_amount": "200000", "oldest_open_since": "2026-11-14T06:00:00Z" }
  ]
}
```

Period figures:
- `revenue`: FIN-08's `totals` for the period, by its rules (what counts, and when), one row per
  currency, largest `fees` first. `matches_ledger` is false when FIN-08 shows a break for that
  currency (`fee_difference` or `charge_difference` not "0"). `net_revenue` may be negative.
- `series`: buckets as COL-08's (`hour` for one EAT day, `day` up to 92 days, `week` beyond;
  every bucket present, oldest first). `net_revenue` per currency with anything earned or charged
  in the bucket, by FIN-08's timing rules.
- `previous`: `revenue` and `series.buckets` (same unit and count) for the period of equal length
  that ends where this one starts. The portal shows the change in percent against a previous net
  revenue above zero, and no change against zero or a loss.
- **Running periods** (approved 2026-11-15): while the period is still running (`to` after now),
  the previous period's figures stop at the same elapsed time: at 10:40 today they cover
  yesterday 00:00–10:40, not all of yesterday. `previous.from` stays where the previous period
  starts; `previous.to` is where its figures stop. `previous.series.buckets` still cover the whole
  previous period, so the dashed line keeps its shape. A closed period is compared with the whole
  previous period (`previous.to` = this `from`). The portal labels the comparison "previous day to
  10:40".

State now, whatever the period:
- `reconciliation`: FIN-04's summary for the reconciliation page's default period, the last 7 EAT
  days with today, suspense and float as they stand. `breaks` is the sum over the four checks.
- `adjustments`: adjustments `PENDING_APPROVAL`, as FIN-06's waiting list counts them;
  `oldest_prepared_at` is the earliest `created_at`, null when none waits.
- `expired_holds`: ACTIVE holds past `expires_at`, as FIN-05 lists them with `expired=true`;
  `held` per currency; `oldest_expired_at` the earliest `expires_at`, null when none.
- `in_transit`: per currency, FIN-07's `left_over`, `left_over_since`, `open_amount` and
  `oldest_open_since`, with `open_sweeps`, the number of sweeps on their way.

#### Links

| Figure | Opens |
| --- | --- |
| Net revenue, fees, provider charges | FIN-08, `/finance/revenue` for the dashboard's period |
| `reconciliation` | FIN-04, `/finance/reconciliation` (its default: the same 7 days) |
| `adjustments` | FIN-06, `/finance/adjustments` (waiting for approval) |
| `expired_holds` | FIN-05, `/finance/holds?expired=true` |
| `in_transit` | FIN-07, `/finance/float` |

`series` and `previous` describe the periods and have no list of their own.

## Permission codes

Staff grants are global. Merchant roles are assigned per merchant (`role_assignment.organisation_id`,
decided 2026-11-12): a merchant user holds the codes of the roles assigned at the merchant in use.

**Staff roles, decided 2026-11-13.** Six staff roles replace the ten team roles (onboarding officer
and approver, collections agent and supervisor, payout operator and approver, finance analyst and
controller, auditor, PSP administrator). Every role but the Admin reads every area: the view codes
`psp.merchant.view`, `psp.collection.view`, `psp.payout.view`, `psp.ledger.view` and
`psp.report.view` (written "views" below). Decided with it:
- payouts stay maker-checker across roles: the COO (or the merchant) prepares, Finance approves, and
  nobody approves their own work (`ck_appr_four_eyes`);
- the COO both works and resolves suspense cases, and resends webhooks one at a time or in bulk;
  the old agent/supervisor split is gone;
- Finance prepares and approves adjustments (never their own, FIN-06), reverses entries and funds
  float; the old analyst/controller split is gone;
- the CEO replaces the auditor as the read-only role;
- the Admin manages staff and roles but never their own access (`SELF_ACCESS`) or a role they hold
  (`SELF_ROLE`), as before.

The identity service creates these role codes and moves existing staff onto them: onboarding roles →
`PSP_CBO`; collections roles and the payout operator → `PSP_COO`; the payout approver and finance
roles → `PSP_FINANCE`; the auditor → `PSP_CEO`; `PSP_ADMIN` keeps its code.

| Role | Audience | Permissions |
| --- | --- | --- |
| `PSP_CEO` | STAFF | views + `psp.audit.view` |
| `PSP_COO` | STAFF | views + `psp.suspense.work`, `psp.suspense.resolve`, `psp.webhook.resend`, `psp.webhook.bulk_resend`, `psp.provider.manage`, `psp.route.manage`, `psp.payout.upload`, `psp.payout.status_query`, `psp.beneficiary.manage`, `psp.payout.webhook_resend`, `psp.payout.webhook_bulk_resend` |
| `PSP_CBO` | STAFF | views + `psp.merchant.edit`, `psp.kyb.review`, `psp.kyb.approve`, `psp.feature.manage`, `psp.fee.manage`, `psp.payout.fee_manage`, `psp.payout.enable` |
| `PSP_FINANCE` | STAFF | views + `psp.payout.approve`, `psp.screening.review`, `psp.ledger.adjust`, `psp.float.fund` |
| `PSP_SUPER_ADMIN` | STAFF | every staff code |
| `PSP_ADMIN` | STAFF | `psp.staff.manage`, `psp.role.manage`, `psp.audit.view` |
| `MERCHANT_VIEWER` | MERCHANT | `merchant.dashboard.view`, `merchant.collection.view`, `merchant.payout.view`, `merchant.statement.view` |
| `MERCHANT_MAKER` | MERCHANT | viewer + `merchant.payout.create`, `merchant.payout.upload`, `merchant.beneficiary.manage`, `merchant.suspense.flag` |
| `MERCHANT_CHECKER` | MERCHANT | viewer + `merchant.payout.approve` |
| `MERCHANT_ADMIN` | MERCHANT | viewer + `merchant.user.manage`, `merchant.webhook.manage`, `merchant.apikey.manage`, `merchant.suspense.flag` |

An account holds only the codes of roles of its own audience: staff accounts staff codes, merchant
users `merchant.*` codes (per active organisation once the merchant portal ships).

---

## Open questions

Merchant portal questions are listed in the spec → *Open points for the merchant portal*.


1. **Forced password change.** `identity.user_account.password_change_required` exists, but there is
   no change-password route for a signed-in user. Until the BFF adds one, the portal sends such a
   user to the password reset flow (`/login?change=required`) before any page or action, and the
   BFF clears the flag when the reset completes.
2. **Lockout storage.** `identity.sql` has no `failed_login_attempts` / `locked_until`; the spec
   lists them. Assumed: the BFF keeps lockout in Redis, as today.
3. **Role audience.** `identity.role` has no column saying whether a role is for staff or merchants;
   the BFF derives `audience`. Confirm how.
4. **Ledger entry search syntax.** `LE-<digits>` is assumed; the spec doesn't define one.
5. **Auditor's view codes.** Resolved 2026-11-13: there is no auditor role; the CEO holds every view
   code and `psp.audit.view`.
6. **KYB columns.** Resolved 2026-11-12: no new columns; see *Onboarding — `/merchants`*. The spec's ONB-05 uses `organisation.kyb_status`, `kyb_approved_by`,
   `kyb_approved_at`, `risk_rating` and `created_by`; `identity.sql` has none of them on
   `organisation` (or `organisation_product`). Needed before brief 01.
7. **Read-only access across teams.** Partly resolved 2026-11-12: the collections supervisor and
   payout approver hold `psp.merchant.view` (see Permission codes). Several features are "read-only for other teams" (ONB-01,
   COL-01, PAY-01, FIN-01), but the role table gives, for example, a collections agent no
   `psp.merchant.view`. The portal follows the role table; each feature brief lists the extra view
   codes it accepts once this is decided.
8. **Damm check on reference codes (COL-02).** The spec requires a Damm check digit, but both sample
   codes in the collection dump (`4829131`, `7301583`) fail it. If the collection service does not
   issue Damm-valid codes, the portal's check would refuse real ones. Confirm with the collection
   team that every issued code carries a Damm check digit, and that the dump rows are only
   hand-written samples.
9. **Status values (COL-01).** Resolved 2026-11-12: statuses are enums in the backend, which sends
   only their values. The table in *Collections* is the portal's label map; any value it doesn't
   know is shown as-is.
10. **Suspense reason codes (COL-04).** The spec names UNKNOWN_REFERENCE, INVALID_CHECK_DIGIT and
    FRACTIONAL_AMOUNT "…"; the dump adds UNKNOWN_MERCHANT. Resolved 2026-11-12: backend enums like
    the statuses; the portal labels these four ("Unknown reference", "Reference fails check digit",
    "Amount has cents", "No merchant matched") and shows any other code in title case.
11. **Fee split and full payer numbers (COL-01).** `provider_charge` and `psp_commission` aren't in
    `psp_collection` yet, and serving `payer_msisdn` means the BFF decrypting `payer_msisdn_enc` for
    lists. Both decided by the product owner 2026-11-12; confirm the source of the split with the
    collection team, and the data-protection sign-off for full numbers.
12. **Automatic payouts for staff-made payouts (PAY-02, decided 2026-11-12).** The portal needs a
    boolean `auto_approve_staff_payouts` on `psp_payout.merchant` (default false), served on the
    payout setup and switched by `POST /merchants/:id/payout/auto-approval`. When true, payouts and
    batches made by staff or a platform job for that merchant skip `PENDING_APPROVAL`. The payout
    team adds the column and applies it where those payouts are created.
