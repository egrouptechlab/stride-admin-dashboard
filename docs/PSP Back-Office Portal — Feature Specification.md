# PSP Back-Office Portal — Feature Specification

Nov 11, 2026 · @Gitau Mwangi

## Purpose

The back-office portal is the staff web app for running the PSP: onboarding merchants, operating collections and payouts, and controlling the books. This spec defines every feature, the data it reads and writes, who may use it, and the rules it must enforce. It is written to be the source for implementation skills and agents.

How an implementing agent should use it:

1. Find the feature by its ID (`ONB-03`, `COL-04` …). Each feature lists **Users**, **Data**, **Actions** and **Rules**.
2. Build only what the feature states. Data names are the real tables and columns in `identity`, `psp_collection`, `psp_payout` and `psp_ledger`.
3. Apply the cross-cutting features (`X-01` to `X-07`) and the implementation rules to every screen, without restating them per feature.
4. When a feature and an implementation rule disagree, the implementation rule wins.

In scope since 2026-11-11: the **merchant portal**, the same app used by merchants' own users to see and run their payments (see *Merchant portal features*, `MER-*`). Staff features and merchant features share sign-in and components but never data scope.

Out of scope: customer channels (USSD, app, WhatsApp) and the provider adapters.

## Platform context

The portal is a client of four services. It never connects to their databases for writes; every change goes through the owning service's API, which enforces the rules and writes its outbox event in the same transaction.

| Service | Database | Owns | Portal uses it for |
| --- | --- | --- | --- |
| identity | `identity` | People, organisations (merchants), KYB/KYC, user accounts, API clients, roles and permissions, audit log | Staff login, merchant onboarding, users and keys, permissions, audit |
| collection | `psp_collection` | Providers, shared paybills (`collection_account`), merchant collection settings, services, fees, payment references, payment requests, pushes, C2B messages, received payments, suspense, webhooks | Collection setup and operations |
| payout | `psp_payout` | Banks, funding accounts, routes, merchant payout settings, beneficiaries, fees, payouts, batches, approvals, screening, attempts, webhooks | Payout setup and operations |
| ledger | `psp_ledger` | Chart of accounts, entries and lines, balances, holds | Balances, statements, controls, adjustments |

&#91;embedded content: portal architecture · 4 services, 1 event bus\]

The browser never reaches a service directly: the portal backend checks permissions, records the audit row and calls the owning service, and the services keep each other in step through events.

How data flows between them:

- **Merchant master data** lives in identity. Turning on a feature (`organisation_product_feature`, COLLECTION or PAYOUT) makes identity publish the merchant over Kafka; collection and payout keep a read copy (`merchant`). Copied columns are read-only everywhere except identity.
- **Money in:** collection records a `received_payment`, then posts it to the ledger (`received_payment.ledger_entry_id`).
- **Money out:** payout places a ledger hold (`payout:<payout_id>`), then captures it on success or releases it on failure.
- **Refunds from suspense:** collection asks payout for a refund payout; the payout id is kept on `suspense_case.refund_payout_reference`.
- **Events:** each service writes `outbox_event` in the same transaction as the change; consumers record `processed_event` once. The portal shows outcomes, it never publishes events.

Identifiers across services: a merchant is `identity.organisation.id` (collection: `merchant.organisation_id`; payout and ledger: `merchant_id`). A staff member is `identity.user_account.id` (`created_by`, `resolved_by`, `approver_principal_id` …). There are no cross-database foreign keys, so the portal joins across services by these ids in its API layer.

## Users, roles and permissions

Every portal user is a staff member: `user_account.user_type = 'STAFF'`, logging in on channel `BACK_OFFICE`. What they can see and do comes only from permissions, resolved through `role_assignment` → `role` → `role_permission` → `permission`, filtered to the `psp` product. Roles are platform-defined; the portal never lets users invent roles.

| Role code | Team | Can do |
| --- | --- | --- |
| `PSP_ONBOARDING_OFFICER` | Onboarding | Capture merchants, upload and review documents, run checks, set up collection and payout, invite merchant users, issue API keys |
| `PSP_ONBOARDING_APPROVER` | Onboarding | Everything the officer can, plus approve or reject KYB and switch PSP features on or off |
| `PSP_COLLECTIONS_AGENT` | Collections | Search and view collections, work suspense cases, resend webhooks |
| `PSP_COLLECTIONS_SUPERVISOR` | Collections | Agent rights, plus resolve suspense cases, disable providers and paybills, manage fee plans |
| `PSP_PAYOUT_OPERATOR` | Payout | View payouts and batches, upload batch files, run status queries, manage beneficiaries and routes, resend one failed or dead payout webhook |
| `PSP_PAYOUT_APPROVER` | Payout | Approve or reject payouts and batches, close screening hits, enable payouts for a merchant; inherits operator rights and can bulk-resend dead payout webhooks |
| `PSP_FINANCE_ANALYST` | Finance | View balances, statements, controls, reconciliations and reports |
| `PSP_FINANCE_CONTROLLER` | Finance | Analyst rights, plus post adjustments and reversals and record float funding |
| `PSP_AUDITOR` | Any | Read-only access to every screen, including the audit log |
| `PSP_ADMIN` | Platform | Create staff accounts, assign roles, block channels, view the audit log |

Permission codes follow `psp.<area>.<action>`. The portal checks a permission on every API call, not only by hiding buttons.

| Permission | Granted to |
| --- | --- |
| `psp.merchant.view`, `psp.merchant.edit`, `psp.kyb.review` | Onboarding officer, approver |
| `psp.kyb.approve`, `psp.feature.manage` | Onboarding approver |
| `psp.collection.view`, `psp.suspense.work`, `psp.webhook.resend` | Collections agent, supervisor |
| `psp.suspense.resolve`, `psp.provider.manage`, `psp.fee.manage` | Collections supervisor |
| `psp.payout.view`, `psp.payout.upload`, `psp.payout.status_query`, `psp.beneficiary.manage`, `psp.route.manage` | Payout operator, approver |
| `psp.payout.webhook_resend` | Payout operator, approver |
| `psp.payout.webhook_bulk_resend` | Payout approver |
| `psp.payout.approve`, `psp.screening.review`, `psp.payout.enable, psp.payout.fee_manage` | Payout approver |
| `psp.ledger.view`, `psp.report.view` | Finance analyst, controller |
| `psp.ledger.adjust`, `psp.float.fund` | Finance controller |
| `psp.audit.view` | Auditor, admin |
| `psp.staff.manage` | Admin |

Separation of duties the portal enforces:

- **Payouts and batches:** the approver can never be the maker. `payout_approval` rejects it (`ck_appr_four_eyes`), and a rejection needs a comment.
- **KYB:** the user approving (`organisation.kyb_approved_by`) must not be the user who created the organisation (`organisation.created_by`).
- **Suspense:** an agent investigates (`IN_REVIEW`); only a supervisor sets the resolution (`suspense_case.resolved_by`).

## Cross-cutting features

These apply to every screen. Feature sections below assume them and do not repeat them.

### X-01 Staff login

- **Data:** `person` (email, phone), `user_account` (username, `password_hash`, `mfa_enabled`, `mfa_secret`, `failed_login_attempts`, `locked_until`, `must_change_password`, `status`), `user_channel_access`; sessions and OTPs in Redis.
- **Actions:** log in by username or email plus password, then TOTP; change password; log out.
- **Rules:** only `user_type = 'STAFF'` with `status = 'ACTIVE'`. MFA is mandatory for staff. Refuse while `locked_until` is in the future. Refuse when `user_channel_access` has an active `BLOCKED` row for `BACK_OFFICE`. Force a password change when `must_change_password` is set. Record `LOGIN_SUCCESS` or `LOGIN_FAILED` in `audit_log`.

### X-02 Permission-aware navigation

- **Rules:** the menu shows a module only when the user holds at least one of its permissions. Buttons for actions the user lacks are hidden, and the API refuses them anyway (403).

### X-03 Global search

One search box, available on every page. The portal detects what was typed and searches the matching source:

| Input | Searches | Opens |
| --- | --- | --- |
| Merchant name, merchant code or registration number | `organisation.legal_name`, `trading_name`, `registration_number`; `psp_collection.merchant.merchant_code` | Merchant profile (ONB-02) |
| Reference code (9–11 digits) | `payment_reference` by paybill and `reference_code`, after the Damm check | Reference detail (COL-02) |
| Provider receipt, e.g. an M-Pesa TransID | `received_payment.provider_transaction_id`, `provider_c2b_message.provider_transaction_id`, `payout_attempt.provider_transaction_id` | Payment (COL-01) or payout (PAY-01) |
| Phone number | `payment_request.payer_msisdn_hmac`, `provider_c2b_message.payer_msisdn_hmac`, `beneficiary.msisdn_hmac` | Matching payments and payouts |
| Payout or request id | `payout.public_id`, `payout.client_reference`, `payment_request.public_id`, `merchant_transaction_id` | Payout or request detail |
| Ledger entry id | `ledger_entry.ledger_entry_id` | Ledger entry (FIN-02) |

- **Rules:** a phone number is normalised to E.164 and hashed server-side with the HMAC pepper; the raw number is never logged or sent to the browser in results. A reference that fails the Damm check returns "invalid reference" without searching.

### X-04 Protected data on screen

- **Rules:** payer and beneficiary numbers show only their mask (`payer_msisdn_masked`, `msisdn_masked`, `account_number_masked`, `destination_masked`). No portal screen decrypts `*_enc` columns. Secrets never appear: credentials are shown as their vault path only, client secrets only once at creation (ONB-10). Person details from identity (names, ID numbers) show in full to users with `psp.merchant.view`.

### X-05 Audit trail

- **Data:** `identity.audit_log`.
- **Actions:** every portal write records one row: `user_account_id`, `product_id` (psp), `organisation_id` when a merchant is involved, `channel = 'BACK_OFFICE'`, `action`, `entity_type`, `entity_id`, `old_values`, `new_values`, `ip_address`, `user_agent`.
- **Screen:** audit viewer filtered by user, merchant, action, entity and date (`psp.audit.view`); each merchant, payout and case page has a History tab built from the same rows.
- **Rules:** ID and phone numbers are masked inside `old_values` and `new_values`. Rows are never edited or deleted.

### X-06 Lists and detail pages

- **Rules:** every list is paginated and filtered server-side, sorted newest first by default, and filterable by status, merchant, currency and date range. List filters use existing indexes (for example `ix_payment_request_status`, `ix_payout_merchant`). Every detail page shows the record's `status` and `status_description`, its timestamps and a link to its History tab.

### X-07 Status timelines

- **Data:** `push_attempt_event`, `payout_attempt_event`, `merchant_webhook_attempt` (collection and payout).
- **Rules:** a transaction's detail page shows its attempts and their events as one ordered timeline: from status, to status, source (`API`, `CALLBACK`, `POLLER`/`STATUS_QUERY`, `OPS`, `SYSTEM`), provider result code and time. Raw provider payloads open in a read-only JSON viewer.

## Onboarding features

Onboarding takes a merchant from first capture to live on collection and payout. Identity is the source of truth for who the merchant is; collection and payout hold only their own settings.

### ONB-01 Merchant list and onboarding board

- **Users:** onboarding officer, approver; read-only for every other team.
- **Data:** `organisation`, `organisation_product` (product `psp`), `organisation_product_feature`, `kyc_document`, `psp_collection.merchant`, `psp_payout.merchant`.
- **Actions:** list merchants; switch between a table and a board; filter by stage, KYB status, country, risk rating and creation date.
- **Rules:** a merchant's stage is derived, never stored:

| Stage | Condition |
| --- | --- |
| Captured | `organisation_product` exists, `kyb_status = 'PENDING'`, no documents uploaded |
| KYB in review | `kyb_status = 'PENDING'` and at least one `kyc_document` |
| KYB rejected | `kyb_status = 'REJECTED'` |
| Approved | `kyb_status = 'APPROVED'`, no feature row yet |
| Configuring | a COLLECTION or PAYOUT feature exists but is not yet usable (below) |
| Live | collection: `psp_collection.merchant.identity_status = 'ACTIVE'` with an active service and paybill link; payout: `psp_payout.merchant.identity_status = 'ACTIVE'` and `payouts_enabled` |

### ONB-02 Merchant profile

- **Users:** all teams (view); onboarding (edit).
- **Data:** everything about one organisation, across services.
- **Screen:** tabs for Overview (names, type, registration, KRA PIN, contacts, country, statuses, risk rating), Addresses, People, Documents and checks, Products and features, Collection (ONB-07), Payout (ONB-08), Users (ONB-09), API keys (ONB-10), Balances (FIN-01, finance only) and History (X-05).
- **Rules:** the Overview header shows the effective PSP status the way identity computes it: CLOSED if deleted, else the organisation status if not ACTIVE, else KYB\_PENDING if KYB is not approved, else the product status, else the feature status.

### ONB-03 Capture a merchant

- **Users:** onboarding officer.
- **Data written (identity):** `organisation` (legal and trading name, `organisation_type`, `registration_number`, `tax_number`, email, phone, website, `country_code`), `organisation_address` (REGISTERED, OPERATING, POSTAL), `organisation_person` with `person` (DIRECTOR, BENEFICIAL\_OWNER, SIGNATORY, CONTACT, `ownership_percentage`, `position_title`), `organisation_product` (product `psp`, `product_role = 'MERCHANT'`, status PENDING).
- **Rules:** `(country_code, registration_number)` is unique; a duplicate opens the existing merchant instead. A director already known by ID document, phone or email reuses that `person` row (`uq_person_id_document`, `uq_person_phone`, `uq_person_email`). Phone numbers are stored as E.164 digits, emails lower-case, ID numbers upper-case without spaces. One address per type. Country codes must be in the reference data list.

### ONB-04 Documents and checks

- **Users:** onboarding officer.
- **Data:** `kyc_document` (owned by the organisation or one of its people), `kyc_check`.
- **Actions:** upload a document (stored in object storage; the portal saves `file_url`, SHA-256 `file_hash`, `mime_type`, `file_size_bytes`, `document_number`, `issued_on`, `expires_on`, `uploaded_by`, `uploaded_via_product_id`); preview it; accept or reject it with a reason (`reviewed_by`, `reviewed_at`, `status_description`); run a check (`BUSINESS_REGISTRY` or `SANCTIONS` on the organisation; `ID_REGISTRY`, `SANCTIONS` or `LIVENESS` on a person or document); record a manual check (`provider = 'MANUAL'`, `checked_by`).
- **Rules:** a check has exactly one subject: a document, a person or the organisation. Check results are PASS, FAIL, REVIEW or ERROR; the full provider response opens from `response_url`. A document past `expires_on` shows as expired.

### ONB-05 KYB decision

- **Users:** onboarding approver.
- **Actions:** approve: `kyb_status = 'APPROVED'`, `kyb_approved_by`, `kyb_approved_at`, `risk_rating`, organisation `status = 'ACTIVE'`, `organisation_product.status = 'ACTIVE'` and `onboarded_at`. Reject: `kyb_status = 'REJECTED'` with the reason in `status_description`.
- **Rules:** the approver is not the user who created the organisation. Approval is blocked while any document is UPLOADED (not yet reviewed) or any latest check per type and subject is FAIL, REVIEW or ERROR. Every director and beneficial owner has a passed SANCTIONS check.

### ONB-06 PSP features

- **Users:** onboarding approver.
- **Data:** `organisation_product_feature` (`COLLECTION`, `PAYOUT`).
- **Actions:** configure for collection or payout (creates the row, ACTIVE); suspend or reactivate a feature with a reason.
- **Rules:** only for a KYB-approved merchant whose psp product is ACTIVE. Creating or changing a feature makes identity publish the merchant; the Collection and Payout tabs stay read-only, showing "waiting for sync", until the merchant row exists in that service (`identity_synced_at`). Suspending a feature stops new transactions; it never cancels ones already in flight.

### ONB-07 Collection setup

- **Users:** onboarding officer; fee plans need `psp.fee.manage`.
- **Data written (collection):** `merchant` (`merchant_code`, `industry_mcc`, `collection_webhook_url` only), `merchant_service`, `merchant_collection_account`, `merchant_service_fee_plan`.
- **Actions:**
  1. Set the merchant code, MCC and collection webhook URL.
  2. Add services: `service_code`, name, currency, default flag, `notify_customer`, `allows_reversal`, `allows_partial_payment`, `allows_overpayment`, `min_amount`, `max_amount`.
  3. Link paybills (`collection_account`) and choose how customers may pay on each: merchant prefix (`ACME#INV45`), generated reference, or both.
  4. Assign a fee plan to each service with `effective_from`, optional `effective_to`, and who pays the fee (`fee_paid_by_customer`).
- **Rules:** the merchant code matches `^[A-Z][A-Z0-9]{2,7}$` and is unique across merchants. MCC is 4 digits. Webhook URLs start with `https://`. `service_code` is unique per merchant; at most one live default service. Amount limits are whole numbers with `1 <= min_amount <= max_amount`. At least one payment method per paybill link. A service's fee plan windows do not overlap, and the plan's currency matches the service's. Names, contacts, country and status shown on this tab come from identity and are not editable here.

### ONB-08 Payout setup

- **Users:** onboarding officer; enabling payouts needs `psp.payout.enable`.
- **Data written (payout):** `merchant` (payout-owned columns), `merchant_fee_plan`, `beneficiary` (settlement account), `name_enquiry`.
- **Actions:** set `approval_required`, `approval_threshold`, `per_payout_limit`, `daily_limit`, `payout_webhook_url`, `webhook_retry_policy_id`; assign fee plans, optionally per destination type, with effective dates; add the settlement account and run a name enquiry on it; switch `payouts_enabled` on or off.
- **Rules:** limits are whole numbers, `per_payout_limit > 0` and `daily_limit >= per_payout_limit`. Only a `VERIFIED` beneficiary can be the settlement account, and a merchant has at most one active settlement account per country. Payouts can be enabled only when `identity_status = 'ACTIVE'`.

### ONB-09 Merchant users

- **Users:** onboarding officer.
- **Data:** `person`, `user_account` (`ORGANISATION_USER`), `organisation_user`, `role_assignment` scoped by `organisation_id`.
- **Actions:** invite a user (status INVITED, `invited_by`, `job_title`, owner flag); assign merchant roles (`MERCHANT_ADMIN`, `MERCHANT_MAKER`, `MERCHANT_CHECKER`, `MERCHANT_VIEWER`; MER roles below); suspend or remove a user from this merchant; unlock an account or force a password change.
- **Rules:** an existing person with the same phone or email is reused, never duplicated. Removing a user from one merchant leaves their other organisations untouched. Staff roles can never be assigned to a merchant user.

### ONB-10 API keys

- **Users:** onboarding officer.
- **Data:** `api_client` (`client_type = 'THIRD_PARTY'`), `role_assignment` for the client.
- **Actions:** create a SANDBOX or LIVE client; set allowed IP ranges (CIDR) and token TTL; assign roles; rotate the secret; suspend or revoke.
- **Rules:** the secret is generated server-side, shown once, and stored only as an argon2id hash. Rotation moves the current hash to `previous_secret_hash` with an expiry so both work during the changeover. LIVE clients only for merchants with an ACTIVE feature. `last_used_at` is shown so unused keys can be revoked.

## Collections features

Collections is where staff follow money coming in: pushes sent, payments received on shared paybills, money that could not be matched, and notifications to merchants.

### COL-01 Payments

- **Users:** collections agent, supervisor; read-only for onboarding, payout and finance.
- **Data:** `payment_request`, `push_attempt`, `push_attempt_event`, `payment_reference`, `received_payment`, `provider_c2b_message`, `merchant_webhook`.
- **Screens:**
  - **Requests list:** merchant, service, `merchant_transaction_id`, reference code, masked payer, `amount`, `fee_amount`, `customer_amount`, `payment_mode`, status, created time.
  - **Received payments list:** receipt (`provider_transaction_id`), paybill, source (push or C2B), merchant service, `allocation_method`, `amount`, `fee_amount`, `net_amount`, status, `received_at`, posted or not.
  - **Request detail:** the request, its reference, every push attempt with its timeline (X-07), the fallback SMS id (`fallback_message_ref`), the payment received, the merchant webhooks and the ledger entry.
  - **Received payment detail:** its source (the push attempt or the raw C2B message), current allocation, suspense case if any, ledger entry (`ledger_entry_id`, `ledger_posted_at`) and webhooks.
- **Rules:** read-only. Amounts show as whole numbers with the currency code. A received payment with no `ledger_entry_id` shows "not yet posted" with its age. When both an STK callback and a C2B confirmation report the same receipt, there is still exactly one received payment (`uq_received_payment_receipt`); the screen shows both sources' messages.

### COL-02 Reference lookup

- **Users:** collections agent, supervisor.
- **Data:** `payment_reference`, `collection_account`, `payment_request`, `received_payment`.
- **Actions:** enter a code, as the customer typed it, and pick the paybill.
- **Rules:** strip spaces, dashes and non-breaking spaces; the code must be 9–11 digits and pass the Damm check before any search. Show the reference grouped for reading (`482 913 859`), its status (ACTIVE, CONSUMED, EXPIRED, CANCELLED), service and merchant, `merchant_bill_ref`, `amount_rule` and `expected_amount`, `expires_at`, `consumed_at`, its payment request and payments. A code is unique only within its paybill, so lookups always include the paybill.

### COL-03 Paybill messages

- **Users:** collections agent, supervisor.
- **Data:** `provider_c2b_message`.
- **Screen:** messages per paybill: stage (VALIDATION, CONFIRMATION), receipt, `raw_amount`, currency, `bill_ref_raw` (what the customer typed), masked payer, provider time, `match_method`, matched service and reference, `decision` (ACCEPTED, REJECTED, SUSPENSE) and `reason_code`. The raw payload opens in the JSON viewer.
- **Rules:** read-only; messages are never edited or deleted. Filter by paybill, stage, decision, reason and time.

### COL-04 Suspense queue

- **Users:** collections agent works cases; collections supervisor resolves them.
- **Data:** `suspense_case`, `received_payment`, `provider_c2b_message`; refunds through payout.
- **Screen:** cases by status (OPEN, IN\_REVIEW, REFUND\_PENDING, CLOSED), `reason_code` (UNKNOWN\_REFERENCE, INVALID\_CHECK\_DIGIT, FRACTIONAL\_AMOUNT …), amount, paybill, what the customer typed, age and time left before the SLA deadline (`created_at` plus the SLA from collection configuration). Cases past the deadline are flagged.
- **Actions:**
  1. **Take the case** (agent): status IN\_REVIEW, notes in `status_description`.
  2. **Allocate to a merchant** (supervisor): pick the merchant service; the received payment gets that service, `allocation_method = 'MANUAL'`, `allocated_at`, status ALLOCATED; collection posts the ledger move out of suspense and sends the merchant a `SUSPENSE_ALLOCATED` webhook. Case: `resolution = 'ALLOCATED_TO_MERCHANT'`, CLOSED.
  3. **Refund the customer** (supervisor): case REFUND\_PENDING; collection asks payout for a refund payout (`origin_system = 'COLLECTION_REFUND'`, `origin_reference = 'suspense_case:<id>'`) and stores its id in `refund_payout_reference`. The case closes with `REFUNDED_TO_CUSTOMER` when that payout succeeds.
  4. **Write off** (supervisor): `resolution = 'WRITTEN_OFF'`, CLOSED, reason required.
- **Rules:** every resolution records `resolved_by` and `resolved_at`. Allocation needs a received payment, so a case on a raw C2B message (money that could not be represented, such as a fractional amount) can only be refunded or written off. The chosen service's currency matches the payment's, and its merchant's `identity_status` is ACTIVE. A closed case cannot be reopened.

### COL-05 Merchant webhooks

- **Users:** collections agent, supervisor.
- **Data:** `merchant_webhook`, `merchant_webhook_attempt`.
- **Screen:** webhooks by status (PENDING, DELIVERED, FAILED, DEAD), event type, merchant, the payment or request it is about, next attempt time; each attempt's HTTP status, response time and error.
- **Actions:** resend a FAILED or DEAD webhook (status PENDING, `next_attempt_at` now); resend all DEAD webhooks for one merchant after they fix their endpoint.
- **Rules:** a resend keeps the same `idempotency_key` and payload, so the merchant can de-duplicate. The merchant's current webhook URL is shown so staff can spot a wrong one.

### COL-06 Providers and paybills

- **Users:** collections supervisor (change); everyone else view.
- **Data:** `payment_provider`, `collection_account`, `merchant_collection_account`, `sequence_counter`.
- **Screen:** providers and their paybills: type, shortcode, currency, status, number of linked merchants, and the reference code length in use (`sequence_counter.code_length` for `payment_reference:<provider>:<shortcode>`).
- **Actions:** disable or re-enable a provider or a paybill, with a reason in `status_description`.
- **Rules:** disabling stops new pushes through it; payments already sent are still received and matched. Credentials, endpoints and limits are configuration and are not shown or edited here.

### COL-07 Collection fee plans

- **Users:** collections supervisor (`psp.fee.manage`).
- **Data:** `fee_plan`, `fee_plan_tier`, `merchant_service_fee_plan`.
- **Actions:** create a plan (code, name, currency) with amount bands: `min_amount`, `max_amount`, `fixed_fee`, `percent_bps`, `min_fee`, `max_fee`; disable a plan; see which services use it; preview the fee for an amount (the collection service calculates it).
- **Rules:** all money is whole numbers; `percent_bps <= 10000` (150 = 1.50%); `max_amount >= min_amount`; `max_fee >= min_fee`; one band per starting amount. A plan used by a current `merchant_service_fee_plan` window cannot be disabled until that window ends.

### COL-08 Collections dashboard

- **Users:** collections team; read-only for others.
- **Shows, for a chosen period:**
  - requests by status, and push success rate per provider and paybill (SUCCESS against FAILED, TIMED\_OUT, CANCELLED\_BY\_USER);
  - money received per paybill and currency;
  - open suspense cases, and how many are past their SLA;
  - received payments not yet posted to the ledger, oldest first;
  - webhooks FAILED or DEAD per merchant;
  - collection `outbox_event` rows still PENDING or FAILED.
- **Rules:** every figure links to the filtered list behind it.

## Payout features

Payout is where staff follow money going out on every rail (mobile money, PesaLink, bank EFT/RTGS, till and paybill) and keep the float funded.

A payout moves through: RECEIVED → VALIDATED → FUNDS\_RESERVED → (PENDING\_APPROVAL → APPROVED) → SUBMITTED → SUCCESS, FAILED or UNKNOWN. UNKNOWN is settled only by a status query. It may also end CANCELLED or RETURNED.

### PAY-01 Payouts

- **Users:** payout operator, approver; read-only for collections and finance.
- **Data:** `payout`, `payout_attempt`, `payout_attempt_event`, `provider_payout_message`, `payout_approval`, `payout_screening`, `psp_ledger.ledger_hold`, `merchant_webhook`.
- **Screens:**
  - **List:** merchant, `client_reference`, purpose, `origin_system`, recipient name, `destination_masked`, rail, `amount`, `fee_amount`, `total_debit`, status, `failure_code`, created time.
  - **Detail:** the destination snapshot (what was actually paid, even if the beneficiary changed later), the route and funding account, every attempt with its timeline (X-07) and provider messages, approvals, screening results, the ledger hold (`payout:<payout_id>`: ACTIVE, CAPTURED or RELEASED), the batch it belongs to and the merchant webhooks.
- **Rules:** `origin_reference` links back to its source, for example `suspense_case:42` opens COL-04. A FAILED or RETURNED payout always shows `failure_code` and `failure_detail`.

### PAY-02 Bulk payout files

- **Users:** payout operator (`psp.payout.upload`).
- **Data:** `payout_batch`, `payout`.
- **Actions:** upload a file for a merchant (`source = 'FILE_UPLOAD'`, `created_by_principal_type = 'PLATFORM_STAFF'`); see each row's validation result; follow the batch (RECEIVED → VALIDATING → VALIDATED → PENDING\_APPROVAL → APPROVED → PROCESSING → COMPLETED, PARTIALLY\_COMPLETED, REJECTED or CANCELLED); cancel a batch before processing.
- **Rules:** the same file (`file_sha256`) and the same `client_batch_reference` are refused for the same merchant. One currency per batch. `item_count` and `total_amount` must match the rows. The batch summary shows success, failure and pending counts and amounts.

### PAY-03 Approval queue

- **Users:** payout approver (`psp.payout.approve`).
- **Data:** `payout`, `payout_batch`, `payout_approval`, `merchant`.
- **Screen:** payouts and batches in PENDING\_APPROVAL that staff approve: those made by staff or by platform jobs (`MERCHANT_PORTAL` by a staff user, `SETTLEMENT_JOB`, `COLLECTION_REFUND`). Merchant-originated approvals are made by the merchant's own checkers and show here read-only. Each item shows who made it, amount and fee, beneficiary and its verification status, screening results, and the merchant's payouts today against `daily_limit`.
- **Actions:** approve; reject with a comment.
- **Rules:** `approver_principal_type = 'PLATFORM_STAFF'`. The approver can never be the maker, and one person approves a subject once (`uq_approval_once`). A rejection needs a comment and releases the funds hold.

### PAY-04 Payouts needing attention

- **Users:** payout operator (`psp.payout.status_query`).
- **Data:** `payout`, `payout_attempt`, `payment_provider` (`max_unknown_age_seconds`), `provider_payout_message`.
- **Screen:** payouts whose live attempt is UNKNOWN, or SUBMITTED or ACCEPTED for longer than the provider's `max_unknown_age_seconds`; oldest first, with amount and provider.
- **Actions:** run a status query now; retry a payout whose last attempt FAILED with `failure_is_final = FALSE`.
- **Rules:** never retry while an attempt is UNKNOWN, SUBMITTED or ACCEPTED: only one live attempt per payout exists (`uq_pa_one_live`), and a second send risks paying twice. The portal shows provider result codes and messages exactly as received.

### PAY-05 Screening review

- **Users:** payout approver (`psp.screening.review`).
- **Data:** `payout_screening`.
- **Screen:** SANCTIONS, PEP, FRAUD\_RULES and VELOCITY results of HIT or REVIEW, with vendor and vendor reference.
- **Actions:** close as `FALSE_POSITIVE` (the payout continues) or `CONFIRMED_HIT` (the payout is cancelled and its hold released).
- **Rules:** `reviewed_by_principal_id` is recorded with the outcome. A payout with an open HIT or REVIEW is never submitted.

### PAY-06 Beneficiaries

- **Users:** payout operator (`psp.beneficiary.manage`).
- **Data:** `beneficiary`, `name_enquiry`, `bank`.
- **Screen:** a merchant's beneficiaries: destination type, display name, masked destination, bank or provider, `verified_name`, `verification_status`, settlement flag, status; name enquiry history with `returned_name`, `match_score` and result.
- **Actions:** run a name enquiry; disable or re-enable a beneficiary.
- **Rules:** destination fields required by type: mobile money and PesaLink phone need a number; bank needs bank and account; till needs a shortcode; paybill needs shortcode and account reference. The same destination is saved once per merchant (`destination_fingerprint`).

### PAY-07 Float

- **Users:** payout team; finance view.
- **Data:** `payout_account`, `payout_account_balance`.
- **Screen:** each funding account with its latest reported balance, report time and source, `low_balance_threshold`, a below-threshold flag, and balance history.
- **Actions:** request a balance query; change the low-balance threshold (whole number).
- **Rules:** a stale balance (no report in the configured interval) is flagged. Finance compares these balances with the ledger's PAYOUT\_FLOAT in FIN-04.

### PAY-08 Routes, funding accounts and banks

- **Users:** payout operator (`psp.route.manage`).
- **Data:** `payout_route`, `payout_account`, `payment_provider`, `bank`.
- **Actions:** add or edit a route (country, destination type, rail, destination provider, funding account, amount band, priority, active); disable or re-enable a funding account or provider; view banks and whether they support PesaLink and EFT.
- **Rules:** rail must fit the destination type: mobile money → MOBILE\_MONEY; bank account → PESALINK, BANK\_EFT or RTGS; PesaLink phone → PESALINK; till or paybill → B2B. Bands are whole numbers with `min_amount >= 1`. The lowest priority number wins, and a provider-specific route beats a catch-all. The screen previews which route a given country, destination, provider and amount would take.

### PAY-09 Payout fee plans

- **Users:** payout approver (`psp.payout.fee_manage`).
- **Data:** `fee_plan` (with `rounding_mode`), `fee_plan_tier`, `merchant_fee_plan`.
- **Actions:** create plans and bands as in COL-07; assign a plan to a merchant for all destinations or one destination type, with effective dates.
- **Rules:** a plan for an exact destination type beats a catch-all plan. Fees are charged to the merchant on top of the amount (`total_debit = amount + fee_amount`).

### PAY-10 Payout webhooks

- **Users:** payout operator; payout approver may also bulk-resend. Read-only PAY-01 viewers can inspect them.
- **Data:** `psp_payout.merchant_webhook`, `merchant_webhook_attempt`.
- **Actions:** view and inspect attempts for `PAYOUT_SUCCESS`, `PAYOUT_FAILED`, `PAYOUT_RETURNED`, `BATCH_COMPLETED` and `PAYOUT_PENDING_APPROVAL`; payout operators and approvers can resend one FAILED or DEAD webhook; only approvers can bulk-resend DEAD webhooks for one merchant.
- **Rules:** as COL-05: keep the original payload and idempotency key, show the merchant's current payout webhook URL, and queue resends as PENDING. Individual resend requires an opaque service version; bulk resend confirms the expected count. Payout-specific permissions are `psp.payout.webhook_resend` and `psp.payout.webhook_bulk_resend`.

### PAY-11 Payout dashboard

- **Users:** payout team; read-only for others.
- **Shows, for a chosen period:** payouts by status and rail; success rate per provider; items in the approval queue and their age; payouts needing attention; open screening hits; funding accounts below threshold; webhooks FAILED or DEAD.
- **Rules:** every figure links to the filtered list behind it.

## Finance features

Finance works from the ledger, the book of record. Every balance shown here comes from `psp_ledger`; collection and payout figures appear only to reconcile against it.

Chart of accounts the screens use:

| Account type | Owner | Normal side | Holds |
| --- | --- | --- | --- |
| `COLLECTION_CLEARING` | paybill | debit | Money sitting at a shared paybill |
| `PAYOUT_FLOAT` | funding account | debit | Prefunded disbursement float |
| `FLOAT_IN_TRANSIT` | platform | debit | Sweeps between clearing and float |
| `PROVIDER_FEE_EXPENSE` | platform | debit | What providers charge us |
| `MERCHANT_AVAILABLE` | merchant | credit | What a merchant can pay out |
| `MERCHANT_RESERVED` | merchant | credit | Held for payouts in flight |
| `SUSPENSE` | paybill | credit | Received, not yet attributed |
| `REFUND_PAYABLE` | platform | credit | Owed back to customers |
| `FEE_REVENUE` | platform | credit | Our fee income |
| `FLOAT_FUNDING` | platform | credit | Capital put in to prefund float |

### FIN-01 Merchant balances

- **Users:** finance analyst, controller; payout team view.
- **Data:** `ledger_account` (`MERCHANT_AVAILABLE`, `MERCHANT_RESERVED`), `ledger_hold`.
- **Screen:** per merchant and currency: available, reserved, total, account status (ACTIVE, FROZEN, CLOSED) and active holds.
- **Actions:** freeze or unfreeze a merchant's ledger accounts (controller, reason recorded in the audit log).
- **Rules:** a frozen account refuses every new entry, so payouts stop and incoming money cannot be credited until it is unfrozen. Balances are never edited; only entries change them.

### FIN-02 Statements and entries

- **Users:** finance analyst, controller.
- **Data:** `ledger_entry`, `ledger_entry_line`, `ledger_account`.
- **Screens:**
  - **Account statement:** for any ledger account and date range: opening balance, each line (date, entry type, source reference, description, debit, credit, `balance_after`), closing balance.
  - **Entry detail:** all lines, `entry_type`, `source_system`, `source_reference`, `idempotency_key`, `effective_date`, `created_by`, and the reversal link either way (`reverses_entry_id`).
- **Rules:** `source_reference` links to its origin: `received_payment:<id>` opens COL-01, `payout:<id>` opens PAY-01. The closing balance equals the account's stored balance when the range ends today.

### FIN-03 Ledger controls

- **Users:** finance; visible to every logged-in team as a status light.
- **Data:** the ledger control queries.
- **Shows:** trial balance per currency (debit-normal balances against credit-normal balances); entries whose debits and credits differ; accounts whose stored balance differs from the sum of their lines.
- **Rules:** healthy means equal trial balance totals and zero rows in the other two. Anything else turns the control red and lists the offending entries or accounts. These checks are read-only; corrections go through FIN-06.

### FIN-04 Reconciliation

- **Users:** finance analyst, controller.
- **Checks, each listing its breaks:**

| Check | Compares | A break is |
| --- | --- | --- |
| Collections to ledger | `received_payment` per day, paybill and currency against ledger entries from collection | A received payment with no `ledger_entry_id`, or a ledger entry whose `source_reference` has no received payment, or totals that differ |
| Suspense | `SUSPENSE` balance per paybill against open `suspense_case` amounts | The two totals differ |
| Payouts to holds | final payouts against `ledger_hold` | SUCCESS without a CAPTURED hold; FAILED, CANCELLED or rejected without a RELEASED hold; an ACTIVE hold on a final payout |
| Float | latest `payout_account_balance` against the `PAYOUT_FLOAT` balance | The difference, per funding account |

- **Rules:** each break links to the records on both sides. A break is fixed at its source (posting, capture, release) or by an adjustment (FIN-06), never by changing the report.

### FIN-05 Holds

- **Users:** finance; payout team view.
- **Data:** `ledger_hold`, `payout`.
- **Screen:** ACTIVE holds by age, amount, merchant and payout status; holds past `expires_at` flagged.
- **Rules:** a hold closes only by capture (payout succeeded) or release (payout failed). An old hold is chased through its payout (PAY-04), not closed from this screen.

### FIN-06 Adjustments and reversals

- **Users:** finance controller (`psp.ledger.adjust`).
- **Actions:** reverse an entry, with a reason (posts its mirror image as a REVERSAL); post an ADJUSTMENT entry: pick accounts, enter debit and credit lines, a description and the source reference it corrects.
- **Rules:** an entry balances (total debits = total credits), has at least two lines, uses one currency, whole numbers only, and only ACTIVE accounts. Each line is a debit or a credit, never both. An entry can be reversed once. A balance may not go negative unless the account allows it. The form sends one idempotency key per submission, so a double click posts once. `created_by` is the staff user id. Entries are never edited or deleted.

### FIN-07 Float funding and sweeps

- **Users:** finance controller (`psp.float.fund`).
- **Actions:**
  1. **Fund the float:** `FLOAT_FUNDING` entry, debit `PAYOUT_FLOAT` of the funding account, credit `FLOAT_FUNDING`.
  2. **Start a sweep** from a paybill: `FLOAT_SWEEP` entry, debit `FLOAT_IN_TRANSIT`, credit that paybill's `COLLECTION_CLEARING`.
  3. **Complete a sweep** when the money lands: `FLOAT_SWEEP` entry, debit `PAYOUT_FLOAT`, credit `FLOAT_IN_TRANSIT`.
- **Rules:** `FLOAT_IN_TRANSIT` should return to zero once every sweep completes; a balance left there is shown with its age.

### FIN-08 Revenue and costs

- **Users:** finance analyst, controller.
- **Data:** `FEE_REVENUE` and `PROVIDER_FEE_EXPENSE` lines; `received_payment.fee_amount`; `payout.fee_amount`; `payout_attempt.provider_fee`.
- **Screen:** for a period: collection fees by merchant and service; payout fees by merchant and destination type; provider charges by provider and rail; net revenue.
- **Rules:** totals here equal the ledger's `FEE_REVENUE` and `PROVIDER_FEE_EXPENSE` movements for the same period; a difference is shown as a break.

## Merchant portal features

> **Draft (2026-11-11).** Added when the merchant portal came into scope. Feature lists, roles and permission codes below are proposals for review; open points are listed at the end of the section.

Merchants' own users sign in to the same portal to follow their money: what came in, what went out, what is waiting for their approval, and what they hold. Everything they see is limited to their own organisation. The data model already supports this: payouts made here carry `origin_system = 'MERCHANT_PORTAL'` and `requested_by_principal_type = 'ORGANISATION_USER'`, and merchant checkers approve as `approver_principal_type = 'ORGANISATION_USER'`.

### Merchant users, roles and permissions

A merchant user is a `user_account` with `user_type = 'ORGANISATION_USER'`, linked to one or more merchants through `organisation_user` (status ACTIVE). Onboarding staff invite the first users (ONB-09); a merchant administrator invites the rest (MER-10). Roles are platform-defined with audience MERCHANT and assigned per organisation (`role_assignment` scoped by `organisation_id`); staff roles can never be given to a merchant user, and merchant roles never to staff.

| Role code | For | Can do |
| --- | --- | --- |
| `MERCHANT_VIEWER` | Accountants, support, auditors | View the dashboard, collections, payouts, statements and suspense that may be theirs |
| `MERCHANT_MAKER` | Whoever prepares payments | Viewer rights, plus create payouts, upload bulk files, manage beneficiaries, flag suspense cases |
| `MERCHANT_CHECKER` | Whoever signs off money leaving | Viewer rights, plus approve or reject payouts and batches made by someone else |
| `MERCHANT_ADMIN` | The business owner or IT lead | Viewer rights, plus manage the merchant's users, webhooks and API keys |

Money and access are kept apart: an admin manages users and keys but can't move money; a person who needs both holds Admin and Checker. One person may hold Maker and Checker, and still never approves their own payout. The `owner_flag` on `organisation_user` (ONB-09) labels the person; it grants nothing.

| Permission | Granted to |
| --- | --- |
| `merchant.dashboard.view`, `merchant.collection.view`, `merchant.payout.view`, `merchant.statement.view` | All merchant roles |
| `merchant.payout.create`, `merchant.payout.upload`, `merchant.beneficiary.manage` | Maker |
| `merchant.suspense.flag` | Maker, admin |
| `merchant.payout.approve` | Checker |
| `merchant.user.manage`, `merchant.webhook.manage`, `merchant.apikey.manage` | Admin |

Rules the portal enforces for every merchant screen:

- **Organisation scope.** The active organisation comes from the session (MER-00), never from a value the browser sends. A record of another organisation answers 404, never 403.
- **Maker-checker.** A checker never approves a payout or batch they made (`ck_appr_four_eyes`), approves a subject once (`uq_approval_once`), and a rejection needs a comment. Integration apps never approve.
- **No staff data.** Suspense cases other than those in MER-11, providers and paybill internals, fee plans, ledger internals other than the merchant's own accounts, other merchants and the audit log of staff actions are never shown.
- **Everything else in X-01 to X-07 and the implementation rules applies** (masking, whole-unit money, EAT times, idempotency, versions, audit with `channel = 'MERCHANT_PORTAL'`).

### MER-00 Merchant sign-in and organisation context

- **Users:** every merchant user.
- **Rules:** sign-in is the same password-then-code flow as staff (X-01), allowed for `ORGANISATION_USER` accounts with at least one ACTIVE `organisation_user` link, and refused when `user_channel_access` blocks `MERCHANT_PORTAL`. After sign-in a staff account goes to the workspace picker and a merchant user to their merchant dashboard; a user linked to several merchants picks one first and can switch later. Switching changes the session's active organisation; every later request is scoped to it. Only merchants that have gone live can be used: a link to a merchant still in onboarding (Captured to Configuring, ONB-01) is ignored, and a user with no live merchant is refused after the password check with `MERCHANT_NOT_LIVE` (decided 2026-11-11). A merchant suspended after going live stays viewable, but every write is refused with the status shown.

### MER-01 Merchant dashboard

- **Shows, for a chosen period:** available and reserved balance per currency (`MERCHANT_AVAILABLE`, `MERCHANT_RESERVED`); money received; payouts by status; items waiting for this user's approval; payouts that failed or were returned; webhooks FAILED or DEAD.
- **Also shows (added 2026-11-13, as COL-08 and PAY-11):** money collected and its push success rate as line reports per hour, day or week, each against the previous period of equal length.
- **Rules:** every figure links to the filtered list behind it. Balances come from the ledger, as in FIN-01. Figures are counted and summed by the BFF for the merchant's own organisation only.

### MER-02 Collections

- **Data:** the merchant's own `payment_request`, `received_payment`, `payment_reference`, `merchant_webhook` rows.
- **Screens:** requests and received payments as in COL-01, limited to the merchant's services; their STK pushes as in the staff *STK pushes* register (added 2026-11-13), without provider request ids; reference lookup within the merchant's own references (COL-02 rules: Damm check, paybill). Each list shows money cards for its filters (contract → Lists → Money cards).
- **Export (added 2026-11-13):** each list downloads as CSV for its current filters (see MER-15).
- **Rules:** read-only. Payments still in suspense are not the merchant's until allocated and never show. Payer numbers show masked unless the decision below says otherwise.

### MER-03 Payouts

- **Data:** the merchant's own `payout`, `payout_attempt`, `payout_approval`, `beneficiary`.
- **Screens:** list and detail as in PAY-01, without provider internals (route, funding account, raw provider messages).
- **Actions (maker):** create a payout to a saved or new beneficiary; the fee, route and limits shown are the payout service's preview. The payout is `origin_system = 'MERCHANT_PORTAL'`, `requested_by_principal_type = 'ORGANISATION_USER'`.
- **Rules:** amounts are whole numbers within `per_payout_limit` and the remaining `daily_limit`; the confirmation restates amount, fee, total debit and destination. When `approval_required` (or the amount is over `approval_threshold`) the payout waits in MER-05.

### MER-04 Bulk payout files

- **Actions (maker):** upload a file (`source = 'FILE_UPLOAD'`, `created_by_principal_type = 'ORGANISATION_USER'`), see each row's validation result, follow the batch, cancel it before processing.
- **Rules:** as PAY-02.

### MER-05 Approvals

- **Users:** checker (`merchant.payout.approve`).
- **Screen:** the merchant's payouts and batches in PENDING\_APPROVAL made by its users or API clients; each shows the maker, amount, fee, beneficiary and its verification, and today's total against `daily_limit`.
- **Actions:** approve; reject with a comment (releases the hold).
- **Rules:** as PAY-03, with `approver_principal_type = 'ORGANISATION_USER'`. The maker sees their own items read-only.

### MER-06 Beneficiaries

- **Actions (maker):** add a beneficiary (destination fields by type, as PAY-06), run a name enquiry, disable or re-enable one.
- **Rules:** the same destination is saved once per merchant (`destination_fingerprint`); the settlement account is managed by onboarding (ONB-08) and is read-only here.

### MER-07 Statements

- **Screen:** the statement of each of the merchant's own ledger accounts for a date range, as FIN-02 (opening, lines, closing); download as CSV or PDF (decided 2026-11-11). The PDF is produced by the BFF, carries the merchant's name, account, range, opening and closing balances, and is identical in figures to the CSV.
- **Rules:** `source_reference` links open the merchant's own payment or payout; other references show as text.

### MER-08 Webhooks

- **Screen:** the merchant's webhook deliveries (collection and payout) with attempts, as COL-05 and PAY-10.
- **Actions (admin):** resend FAILED or DEAD deliveries; change the collection and payout webhook URLs themselves (`https://` only; decided 2026-11-11). The change is audited and shown to onboarding on the merchant profile (ONB-02).

### MER-09 API keys

- **Actions (admin):** see the merchant's API clients with `last_used_at`; create SANDBOX clients themselves (decided 2026-11-11); rotate a secret (shown once); suspend or revoke.
- **Rules:** as ONB-10. LIVE clients are created by onboarding staff only.

### MER-11 Suspense that may be ours

- **Users:** every merchant role (view); `merchant.suspense.flag` (maker, admin) to flag.
- **Data:** `suspense_case` with its `received_payment` or `provider_c2b_message`, read through the BFF.
- **Screen:** open suspense cases that may belong to this merchant (decided 2026-11-11): the customer typed the merchant's prefix (`ACME#…`) or one of the merchant's references that is expired, cancelled or fails the check digit by one typo, on a paybill the merchant is linked to. Each shows amount, paybill, what the customer typed, received time, masked payer and status.
- **Actions:** flag a case as ours, with a note (for example the invoice it pays). The flag and note show to collections staff in COL-04.
- **Rules:** read-only otherwise: only a collections supervisor allocates, refunds or writes off (COL-04). Cases matching several merchants show to each without revealing the others. A case leaves the list once CLOSED or allocated elsewhere.

### MER-10 Team

- **Actions (admin):** invite users (an existing person is reused), assign merchant roles, suspend or remove a user from this merchant.
- **Rules:** as ONB-09. Nobody changes their own roles or status; at least one active merchant admin always remains.

### MER-12 Settlements (proposed 2026-11-13)

- **Users:** every merchant role (`merchant.statement.view`).
- **Data:** the merchant's payouts with `origin_system = 'SETTLEMENT_JOB'` to its settlement account, and the ledger entries behind them.
- **Screen:** settlement history, newest first: date, amount, fee, settlement account (masked, bank or mobile provider), status, failure code if any; money cards for the filters; each row opens its statement lines (MER-07).
- **Rules:** read-only. The settlement account itself stays managed by onboarding (ONB-08). On-demand withdrawal of the available balance is a later feature: it needs the payout service to accept a merchant-started settlement and a schedule to show.

### MER-13 Fees, limits and business profile (proposed 2026-11-13)

- **Users:** every merchant role (`merchant.dashboard.view`).
- **Screen:** read-only.
  - Business profile: legal and trading name, registration number, country, KYB status, enabled features and when they went live; documents on file by type and status (no file download).
  - Fees: the collection and payout fee plans in force, their bands and who pays the fee, with effective dates (as the service holds them; never worked out in the portal).
  - Limits: per-payout and daily limits, approval threshold and whether approval is required (ONB-08); today's use against the daily limit.
- **Rules:** changes go through onboarding; the page says so and names how to ask.

### MER-14 Request a payment (proposed 2026-11-13)

- **Users:** maker (`merchant.collection.request`, proposed).
- **Actions:** send an STK push to a customer's phone for an amount on one of the merchant's services, with an optional description and the merchant's own transaction id; or create a reference code to share with the customer (single use, optional expected amount and expiry, COL-02 rules).
- **Rules:** creates a `payment_request` with `requested_by.type = 'USER'`; whole-unit amount within the service's minimum and maximum; the fee preview and who pays it come from the collection service; the phone number goes in the request body, never a URL; one idempotency key per submission. After sending, the screen shows the push as Sent and refreshes until it is paid, fails, times out or the customer cancels (rule 4).

### MER-15 Exports (proposed 2026-11-13)

- **Users:** anyone who can view the list.
- **Actions:** download a list (requests, received payments, STK pushes, payouts, settlements) as CSV for its current filters.
- **Rules:** produced by the BFF, never assembled from pages in the browser; a range of at most 92 days and 50,000 rows (larger asks are refused with the limit in plain words); money as whole-unit strings, times in EAT with the zone; payer and destination numbers as the screen shows them. Each export is audited.

### MER-16 Activity log (proposed 2026-11-13)

- **Users:** merchant admin (`merchant.activity.view`, proposed).
- **Screen:** what the merchant's own users and API clients did, newest first: who, action (payout created, approved, rejected, beneficiary added, user invited, role changed, webhook URL changed, key rotated, refund requested), the record it touched, when, and the channel. Filters: person, action, period.
- **Rules:** read-only; built from `identity.audit_log` rows of this organisation made by its own users or API clients. Staff actions are not shown (no staff data); a change staff made to the merchant (e.g. a limit) shows only as its effect on MER-13.

### MER-17 Refunds (proposed 2026-11-13; needs the collection and payout services)

- **Users:** maker requests (`merchant.refund.create`, proposed); checker approves (`merchant.payout.approve`), as MER-05.
- **Data:** a refund is a payout to the payer of a received payment, made from the merchant's available balance, linked to that payment.
- **Actions (maker):** on a received payment of the merchant's, request a full or partial refund with a reason (3–255). The confirmation restates the amount, the fee, the total debit and the payer's masked number.
- **Rules:**
  - The refund goes to the number that paid, never one typed in.
  - The amount is a whole number, at most the payment's amount minus earlier refunds of it.
  - Refunds follow the merchant's payout limits and approval rule (MER-05; maker ≠ checker, comment on reject).
  - The fee comes from the payout service's preview.
  - The payment shows its refunds and their statuses; a payment fully refunded can't be refunded again.
  - The payout carries the link to its payment (`origin_reference = received_payment:<id>`).
- **Depends on:**
  - the collection service exposing refundable amounts per payment;
  - the payout service accepting a merchant-requested refund payout. Today `COLLECTION_REFUND` is used for suspense refunds by staff, so whether merchant refunds reuse it or get a new origin is open below.

### Decisions and open points for the merchant portal

Decided 2026-11-11: the roles and codes above; the name "Onwards for merchants"; merchant admins change webhook URLs and create sandbox keys themselves; users of
merchants not yet live can't sign in; statements download as CSV and PDF; merchants see suspense
cases that may be theirs (MER-11).

Open: none. Also decided: the four `MERCHANT_*` roles and `merchant.*` codes above (replacing
`PSP_MAKER` and `PSP_CHECKER`), and the product name on merchant pages, **Onwards for merchants**.

Added 2026-11-13 (brainstorm against other PSPs' merchant dashboards).

**First slice** to build: MER-00 sign-in, MER-01 dashboard and MER-02 collections, with their STK pushes and CSV export. Then payouts and approvals (MER-03 to MER-06), statements and settlements (MER-07, MER-12), and the rest.

Open points for MER-12 to MER-17:

1. **Permissions.** Proposed new codes:
   - `merchant.collection.request` (maker), for MER-14;
   - `merchant.refund.create` (maker), for MER-17;
   - `merchant.activity.view` (admin; viewer too?), for MER-16.

   Confirm who holds each.
2. **Payer numbers on MER-02.** Staff see the full payer number on requests and STK pushes; should a merchant see their own customers' full numbers, or masked only?
3. **Refunds (MER-17).**
   - Should merchant refunds reuse `origin_system = 'COLLECTION_REFUND'` or get a new value?
   - Does every refund need checker approval, or only above the approval threshold?
   - Who pays the refund fee?
   - Can a payment be refunded after its money was settled to the bank?
4. **Settlements (MER-12).** Is there a settlement schedule to show (daily, weekly, on threshold), and which service owns it? When does on-demand withdrawal come?
5. **Exports (MER-15).** Are the 92-day and 50,000-row limits right, and should large exports be emailed instead?
6. **Not adopted, for now:**
   - payment links and invoices (need collection-service support);
   - alerts by email or SMS (need the notification service);
   - branches, sub-accounts and tills (data-model change);
   - disputes and chargebacks (cards only).

## Implementation rules

These hold for every feature. Where a feature seems to say otherwise, these win.

**Architecture**

1. The portal has its own backend (a backend-for-frontend). The browser talks only to it; it talks to identity, collection, payout and ledger through their APIs.
2. All writes go through the owning service's API. The portal holds no write grants on any service database. Read-heavy screens (dashboards, reconciliation, statements) may read replicas with SELECT-only grants.
3. The portal never writes `outbox_event`, `processed_event`, balances or columns copied from identity. Copied columns (`legal_name`, `trading_name`, `country_code`, `identity_status` … in collection and payout) change only in identity.
4. Cross-service actions complete through events, so they are not instant. After such an action the screen shows the in-between state ("waiting for sync", REFUND\_PENDING) and refreshes when the result arrives.

**Money**

5. Money is whole units of the currency, held as DECIMAL in the services and as integers or decimal strings in the portal, never floating point. Inputs refuse fractions; amounts display with the currency code and thousands separators, no decimals (`KES 12,500`).
6. Fees, routes and limits are calculated by the services. The portal shows previews the service returns and never computes a fee itself.

**Data and display**

7. Statuses and types are strings whose allowed values come from the services; the portal maps them to labels and colours but does not invent values. Countries and currencies come from the config server's reference data (ISO codes).
8. Times are stored in UTC. Display them in East Africa Time with the zone shown, and convert date filters to UTC before querying.
9. URLs and APIs use `public_id` (UUIDv7) wherever the record has one; otherwise its id.
10. Rows with `is_deleted = 1` are hidden. Re-adding something deleted restores the existing row rather than creating a new one.
11. Phone and account numbers appear only masked (X-04). Phone searches go in a POST body, never in a URL or a log line.

**Writes**

12. Every write sends an idempotency key, so a retried or double-clicked request has one effect.
13. Every edit sends the version it was based on (`updated_at`, or `version` on ledger accounts); a stale edit is refused with "changed by someone else" and the fresh record.
14. Every write needs its permission (section 3) checked in the backend, and records an audit row (X-05).
15. Service refusals are shown in plain words with the service's error code, for example "Approver cannot be the maker (ck\_appr\_four\_eyes)".

**Security**

16. Sessions expire after inactivity and are revocable from Redis. All forms are protected against cross-site request forgery. Responses never include `*_hash`, `*_enc` or secret values.

## Glossary

| Term | Meaning |
| --- | --- |
| Paybill / till | A provider shortcode customers pay into. The PSP's paybills are shared by many merchants (`collection_account`). |
| STK push | A payment prompt sent to the customer's phone for a payment request (`push_attempt`). |
| C2B | Customer-to-business: the customer pays the paybill directly; the provider sends validation and confirmation messages (`provider_c2b_message`). |
| B2C / B2B | Business-to-customer and business-to-business payouts from the PSP's funding accounts. |
| Reference code | 9–11 digit number, unique per paybill until archived, used as the account number of every push and in the fallback SMS. The last digit is a Damm check digit. |
| Damm check digit | A check digit that catches every single wrong digit and every swap of neighbouring digits, so most typos are rejected before lookup. |
| Merchant prefix | Paying as `MERCHANTCODE#ACCOUNT` (for example `ACME#INV45`) using the merchant's own account numbers. |
| Service | What a merchant collects for, with its currency, limits and rules (`merchant_service`). |
| Suspense | Money received that could not be matched to a merchant, held until staff resolve it. |
| Float | Money prefunded in a funding account so payouts can be sent. |
| Hold | Merchant money reserved for a payout in flight; captured on success, released on failure. |
| Sweep | Moving collected money from a paybill's clearing to the payout float. |
| Maker-checker | The person who approves an action is never the person who made it. |
| Name enquiry | Asking the provider or bank for the account holder's name before paying. |
| KYB / KYC | Know your business / customer: identity and registration checks on merchants and their people. |
| MCC | ISO 18245 merchant category code, 4 digits. |
| Identity status | The merchant's effective PSP status as identity computes it; only ACTIVE may transact. |
| Outbox / inbox | How services exchange events over Kafka: written in the same transaction as the change, applied once by the consumer. |
