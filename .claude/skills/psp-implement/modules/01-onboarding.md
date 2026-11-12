# Module brief 01: onboarding (ONB-01 … ONB-10)

Folder `src/features/merchants/`. Workspace Onboarding; the merchant profile is shared by every team.
Sources: spec → *Onboarding features*; identity columns as the spec names them (the identity schema is
not in the repo — ask for it when a design needs more); `psp_collection.merchant`,
`merchant_service`, `merchant_collection_account`, `merchant_service_fee_plan`, `fee_plan`;
`psp_payout.merchant`, `merchant_fee_plan`, `beneficiary`, `name_enquiry`.

**Prerequisite:** brief 00 parts 1–6.

## Status (2026-11-12)

ONB-01 to ONB-06 built on `feature/01-onboarding` (draft PR #1) against contract → *Onboarding — /merchants*.
Decided: no new identity columns (KYB = the `psp` row of `organisation_product`; who captured and
who decided come from the audit log; features are `PSP_COLLECTION`/`PSP_PAYOUT` product rows);
risk rating, check types, the sanctions rule, document hash/expiry and ownership % dropped; Kenyan
document types. Pages: `/onboarding` (table and board), `/onboarding/merchants/new`,
`/onboarding/merchants/[id]`.

ONB-07 to ONB-10 built on `feature/01-onboarding-setup` (draft PR #2, stacked on #1) against contract → *Onboarding setup and
access*: Collection, Payout, Users and API keys tabs on the profile. Decided: the collections
supervisor and payout approver hold `psp.merchant.view` for their parts; merchant roles are per
merchant (`role_assignment.organisation_id`); API clients gain `previous_secret_hash`,
`previous_secret_expires_at` and `last_used_at`; invited-by from the audit log, owner = linked as
`BENEFICIAL_OWNER`; API clients hold viewer or maker only. Browser verification of ONB-01 to 10 is
pending (`/psp-verify 01-onboarding`).

## Build order

1. **ONB-01 list and board** — table and kanban board over the *derived* stage (BFF computes it);
   filters stage, KYB status, country, risk rating, created date. Board columns = stages; cards show
   name, code, country, age in stage. No drag-and-drop: stage changes only through actions.
2. **ONB-02 profile shell** — header with the effective PSP status (BFF-computed), tabs as the spec
   lists; Balances tab only with `psp.ledger.view`; History tab (X-05).
3. **ONB-03 capture** — multi-step page: organisation → addresses (one per type) → people (directors,
   owners with %, signatories, contacts) → review. Duplicate `(country_code, registration_number)` →
   offer to open the existing merchant. Known person (ID, phone or email) → "Reuse existing person"
   with their masked details. Normalise as the spec says on the server, show the normalised value.
4. **ONB-04 documents and checks** — upload (object storage via the BFF; show hash, type, size),
   preview, accept/reject with reason; run or record checks; per-subject latest result; expired docs
   flagged; provider response opens via `response_url` in a new tab.
5. **ONB-05 KYB decision** — approve (with risk rating) / reject (reason). Show the blocking list
   before the button: unreviewed documents, failing latest checks, people missing a passed SANCTIONS
   check. Hide approve from the creator; the BFF refuses anyway.
6. **ONB-06 features** — COLLECTION / PAYOUT rows; configure, suspend, reactivate with reason; tabs
   show "Waiting for sync" until `identity_synced_at`.
7. **ONB-07 collection setup** — merchant code (`^[A-Z][A-Z0-9]{2,7}$`, unique), MCC (4 digits),
   `https://` webhook; services with limits (whole numbers, `1 ≤ min ≤ max`), one live default;
   paybill links with payment methods (prefix / generated / both, at least one); fee plan windows
   (no overlap, currency matches; `psp.fee.manage`). Identity fields read-only ("Managed in identity").
8. **ONB-08 payout setup** — approvals, threshold, limits (`per_payout_limit > 0`,
   `daily_limit ≥ per_payout_limit`), webhook + retry policy, fee plans per destination type,
   settlement account (VERIFIED only; one active per country) with name enquiry, `payouts_enabled`
   toggle (`psp.payout.enable`, only when `identity_status = 'ACTIVE'`).
9. **ONB-09 merchant users** — invite (reuse person), merchant roles only (`MERCHANT_ADMIN`, `MERCHANT_MAKER`, `MERCHANT_CHECKER`,
   `MERCHANT_VIEWER`), suspend/remove from this merchant, unlock, force password change.
10. **ONB-10 API keys** — create SANDBOX/LIVE (LIVE only with an ACTIVE feature), CIDR allow-list,
    token TTL, roles, rotate (show changeover expiry), suspend/revoke; secret shown once;
    `last_used_at` with an "unused for N days" hint.

## Decided design

| Concern | Design |
|---|---|
| Stage and effective status | Computed by the BFF; the portal maps them to labels and tones only |
| Two approvers | KYB approver ≠ `organisation.created_by`; mock seed has two approvers to test it |
| Copied identity data | Read-only text on Collection/Payout tabs, never inputs |
| Uploads | Through the BFF; never a direct-to-storage URL from the browser unless the contract issues a signed one |

## Done when

Every ONB rule in the spec has a test at the layer that enforces it in the portal, each screen has its
states, the officer/approver/other-team views are checked in the browser, and the gate is green.

## Raise these; don't decide them alone

The identity schema details the designs need; which merchant-side roles exist; document types list;
risk rating values; whether the board needs WIP limits or SLAs per stage.
