-- =============================================================================
--  PSP PAYOUT — one model for every money-out rail (B2C)
--  MySQL 8.0.16+                                   database: psp_payout
-- =============================================================================
--  Rails: mobile money (M-Pesa, Airtel Money, ...), PesaLink, bank EFT/RTGS,
--  M-Pesa till/paybill (B2B). Uses: merchant disbursements (single or bulk),
--  merchant settlements, customer refunds, remittance payouts.
--
--  Lifecycle of a payout
--    RECEIVED -> VALIDATED -> FUNDS_RESERVED -> [PENDING_APPROVAL -> APPROVED]
--             -> SUBMITTED -> SUCCESS | FAILED | UNKNOWN (resolved by status query)
--  Money: funds are held in psp_ledger at FUNDS_RESERVED (ledger_hold
--  'payout:<payout_id>'), captured on SUCCESS, released on FAILED.
--
--  Double-payment guards enforced here
--   * merchant + client_reference is unique (API retries can't create a 2nd payout)
--   * at most ONE live attempt per payout; a new attempt is only possible after
--     the previous one is definitively FAILED. UNKNOWN blocks retries until a
--     status query settles it.
--   * provider transaction ids are unique per provider.
--  Same conventions as collection: whole-number money, vault references for
--  secrets, HMAC + ciphertext + mask for phone/account numbers, outbox events.
--  Countries and currencies are ISO codes; the list is reference-data.json on the
--  config server (format checked here, membership checked by the application).
-- =============================================================================

CREATE DATABASE IF NOT EXISTS psp_payout
  DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_0900_ai_ci;
USE psp_payout;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE bank (
  bank_id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  country_code      CHAR(2)      NOT NULL,
  bank_code         VARCHAR(11)  NOT NULL,                 -- central-bank code, e.g. 01 = KCB (KE)
  name              VARCHAR(120) NOT NULL,
  swift_bic         VARCHAR(11)  NULL,
  pesalink_enabled  BOOLEAN      NOT NULL DEFAULT FALSE,
  eft_enabled       BOOLEAN      NOT NULL DEFAULT TRUE,
  account_number_pattern VARCHAR(100) NULL,                -- validation regex for this bank
  status            ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  PRIMARY KEY (bank_id),
  UNIQUE KEY uq_bank_code (country_code, bank_code),
  CONSTRAINT ck_bank_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c'))
) ENGINE=InnoDB;

CREATE TABLE credential_reference (
  credential_reference_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  vault_path        VARCHAR(255) NOT NULL,
  secret_type       ENUM('API_KEY','BASIC_AUTH','OAUTH_CLIENT','PASSKEY','HMAC_KEY','CERTIFICATE',
                         'INITIATOR_CREDENTIAL') NOT NULL,  -- M-Pesa B2C initiator + security credential
  description       VARCHAR(255) NULL,
  rotated_at        DATETIME     NULL,
  expires_at        DATETIME     NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (credential_reference_id),
  UNIQUE KEY uq_vault_path (vault_path),
  CONSTRAINT ck_vault_path CHECK (REGEXP_LIKE(vault_path, '^[a-z]+://.+'))
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 2. PROVIDERS, FUNDING ACCOUNTS & ROUTING
-- -----------------------------------------------------------------------------
CREATE TABLE payment_provider (
  payment_provider_id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_code     VARCHAR(30)  NOT NULL,                 -- SAFKE, AIRTELKE, PESALINK, KCB_EFT
  name              VARCHAR(100) NOT NULL,
  provider_type     ENUM('MNO','BANK','SWITCH','AGGREGATOR') NOT NULL,
  country_code      CHAR(2)      NOT NULL,
  processor_class   VARCHAR(120) NOT NULL,                 -- adapter, e.g. ke.safaricom.B2CAdapter
  submit_queue      VARCHAR(120) NULL,
  status_queue      VARCHAR(120) NULL,
  status_check_interval_seconds INT UNSIGNED NOT NULL DEFAULT 60,
  max_unknown_age_seconds INT UNSIGNED NOT NULL DEFAULT 86400, -- escalate UNKNOWN to ops after this
  status            ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payment_provider_id),
  UNIQUE KEY uq_provider_code (provider_code),
  CONSTRAINT ck_provider_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c'))
) ENGINE=InnoDB;

CREATE TABLE payment_provider_endpoint (
  payment_provider_endpoint_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_provider_id SMALLINT UNSIGNED NOT NULL,
  purpose           ENUM('AUTH','PAYOUT','STATUS_QUERY','BALANCE_QUERY','NAME_ENQUIRY','REVERSAL') NOT NULL,
  url               VARCHAR(500) NOT NULL,
  http_method       ENUM('GET','POST','PUT') NOT NULL DEFAULT 'POST',
  timeout_ms        INT UNSIGNED NOT NULL DEFAULT 30000,
  credential_reference_id INT UNSIGNED NULL,
  active            BOOLEAN      NOT NULL DEFAULT TRUE,
  PRIMARY KEY (payment_provider_endpoint_id),
  UNIQUE KEY uq_provider_purpose (payment_provider_id, purpose),
  CONSTRAINT fk_endpoint_provider   FOREIGN KEY (payment_provider_id)     REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT fk_endpoint_credential FOREIGN KEY (credential_reference_id) REFERENCES credential_reference (credential_reference_id),
  CONSTRAINT ck_endpoint_url CHECK (REGEXP_LIKE(url, '^https?://'))
) ENGINE=InnoDB;

-- The gateway's own funded accounts that money is sent FROM
CREATE TABLE payout_account (
  payout_account_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_provider_id SMALLINT UNSIGNED NOT NULL,
  account_type      ENUM('B2C_SHORTCODE','BANK_ACCOUNT','AGGREGATOR_WALLET') NOT NULL,
  identifier        VARCHAR(40)  NOT NULL,                 -- shortcode / bank account number
  name              VARCHAR(100) NOT NULL,
  currency_code     CHAR(3)      NOT NULL,
  api_credential_id INT UNSIGNED NULL,
  initiator_credential_id INT UNSIGNED NULL,               -- M-Pesa B2C initiator / security credential
  low_balance_threshold DECIMAL(15,2) NOT NULL DEFAULT 0,  -- alert ops to top up float
  status            ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payout_account_id),
  UNIQUE KEY uq_payout_account (payment_provider_id, identifier),
  CONSTRAINT fk_pacct_provider  FOREIGN KEY (payment_provider_id)     REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT ck_pacct_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c')),
  CONSTRAINT fk_pacct_api_cred  FOREIGN KEY (api_credential_id)       REFERENCES credential_reference (credential_reference_id),
  CONSTRAINT fk_pacct_init_cred FOREIGN KEY (initiator_credential_id) REFERENCES credential_reference (credential_reference_id),
  CONSTRAINT ck_pacct_whole CHECK (low_balance_threshold >= 0 AND low_balance_threshold = TRUNCATE(low_balance_threshold, 0))
) ENGINE=InnoDB;

-- Balances reported by the provider (balance query / result callbacks) — float monitoring
-- and reconciliation against psp_ledger PAYOUT_FLOAT.
CREATE TABLE payout_account_balance (
  payout_account_balance_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payout_account_id INT UNSIGNED NOT NULL,
  available_balance DECIMAL(17,2) NOT NULL,                -- as the provider reports it (may have cents)
  source            ENUM('BALANCE_QUERY','RESULT_CALLBACK','STATEMENT','MANUAL') NOT NULL,
  reported_at       DATETIME(3)  NOT NULL,
  PRIMARY KEY (payout_account_balance_id),
  KEY ix_pab_latest (payout_account_id, reported_at),
  CONSTRAINT fk_pab_account FOREIGN KEY (payout_account_id) REFERENCES payout_account (payout_account_id)
) ENGINE=InnoDB;

-- Which funding account and rail serve a destination type / amount band (lowest priority wins)
CREATE TABLE payout_route (
  payout_route_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  country_code      CHAR(2)      NOT NULL,
  destination_type  ENUM('MOBILE_MONEY','BANK_ACCOUNT','PESALINK_PHONE','TILL','PAYBILL') NOT NULL,
  rail              ENUM('MOBILE_MONEY','PESALINK','BANK_EFT','RTGS','B2B') NOT NULL,
  destination_provider_id SMALLINT UNSIGNED NULL,          -- e.g. only M-Pesa numbers; NULL = any
  payout_account_id INT UNSIGNED NOT NULL,
  min_amount        DECIMAL(15,2) NOT NULL DEFAULT 1,
  max_amount        DECIMAL(15,2) NOT NULL,
  priority          SMALLINT UNSIGNED NOT NULL DEFAULT 100,
  active            BOOLEAN      NOT NULL DEFAULT TRUE,
  PRIMARY KEY (payout_route_id),
  KEY ix_route_lookup (country_code, destination_type, active, priority),
  CONSTRAINT ck_route_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c')),
  CONSTRAINT fk_route_dest_prv FOREIGN KEY (destination_provider_id) REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT fk_route_account  FOREIGN KEY (payout_account_id)       REFERENCES payout_account (payout_account_id),
  CONSTRAINT ck_route_band  CHECK (min_amount >= 1 AND max_amount >= min_amount),
  CONSTRAINT ck_route_whole CHECK (min_amount = TRUNCATE(min_amount, 0) AND max_amount = TRUNCATE(max_amount, 0)),
  CONSTRAINT ck_route_rail  CHECK (
       (destination_type = 'MOBILE_MONEY'   AND rail = 'MOBILE_MONEY')
    OR (destination_type = 'BANK_ACCOUNT'   AND rail IN ('PESALINK','BANK_EFT','RTGS'))
    OR (destination_type = 'PESALINK_PHONE' AND rail = 'PESALINK')
    OR (destination_type IN ('TILL','PAYBILL') AND rail = 'B2B'))
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 3. MERCHANTS (read copy of identity.organisation (organisation_product role MERCHANT on 'psp') + payout settings)
-- -----------------------------------------------------------------------------
CREATE TABLE webhook_retry_policy (
  webhook_retry_policy_id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  policy_code       VARCHAR(40)  NOT NULL,
  max_attempts      TINYINT UNSIGNED NOT NULL,
  status            ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  PRIMARY KEY (webhook_retry_policy_id),
  UNIQUE KEY uq_policy_code (policy_code),
  CONSTRAINT ck_policy_attempts CHECK (max_attempts BETWEEN 1 AND 50)
) ENGINE=InnoDB;

CREATE TABLE webhook_retry_step (
  webhook_retry_policy_id SMALLINT UNSIGNED NOT NULL,
  attempt_from      TINYINT UNSIGNED NOT NULL,
  attempt_to        TINYINT UNSIGNED NOT NULL,
  delay_ms          INT UNSIGNED NOT NULL,
  PRIMARY KEY (webhook_retry_policy_id, attempt_from),
  CONSTRAINT fk_step_policy FOREIGN KEY (webhook_retry_policy_id) REFERENCES webhook_retry_policy (webhook_retry_policy_id),
  CONSTRAINT ck_step_range CHECK (attempt_from >= 1 AND attempt_to >= attempt_from)
) ENGINE=InnoDB;

-- Read copy of identity (identity is the source of truth for these columns):
--   trading_name, country_code, identity_status, identity_version, identity_synced_at
-- are written ONLY by the organisation.psp_merchant.changed consumer, never by this
-- service's own code. Every other column is owned here.
-- Apply an event (newer version wins; late or duplicate events change nothing):
--   INSERT INTO merchant (merchant_id, trading_name, country_code, identity_status, identity_version, webhook_retry_policy_id)
--   VALUES (?, ?, ?, ?, ?, <default policy>) AS e
--   ON DUPLICATE KEY UPDATE
--     trading_name       = IF(e.identity_version > merchant.identity_version, e.trading_name,    merchant.trading_name),
--     country_code       = IF(e.identity_version > merchant.identity_version, e.country_code,    merchant.country_code),
--     identity_status    = IF(e.identity_version > merchant.identity_version, e.identity_status, merchant.identity_status),
--     identity_synced_at = IF(e.identity_version > merchant.identity_version, CURRENT_TIMESTAMP(3), merchant.identity_synced_at),
--     identity_version   = GREATEST(merchant.identity_version, e.identity_version);   -- must stay last
-- A merchant can pay out only when identity_status = 'ACTIVE' AND payouts_enabled.
CREATE TABLE merchant (
  merchant_id       INT UNSIGNED NOT NULL,                 -- = identity.organisation.id (no AUTO_INCREMENT)
  -- copied from identity
  trading_name      VARCHAR(150) NOT NULL,
  country_code      CHAR(2)      NOT NULL,
  identity_status   VARCHAR(30)  NOT NULL,                 -- effective PSP status computed by identity
  identity_version  BIGINT UNSIGNED NOT NULL,              -- identity.outbox_event.id of the last applied event
  identity_synced_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  -- owned by payout
  payouts_enabled   BOOLEAN      NOT NULL DEFAULT FALSE,   -- payout switched on for this merchant (payout ops decision)
  approval_required BOOLEAN      NOT NULL DEFAULT TRUE,    -- maker-checker on the merchant side
  approval_threshold DECIMAL(15,2) NULL,                   -- approval only above this amount; NULL = always
  per_payout_limit  DECIMAL(15,2) NOT NULL DEFAULT 150000,
  daily_limit       DECIMAL(15,2) NOT NULL DEFAULT 1000000,
  payout_webhook_url VARCHAR(500) NULL,
  webhook_signing_credential_id INT UNSIGNED NULL,
  webhook_retry_policy_id SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (merchant_id),
  CONSTRAINT ck_merchant_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c')),
  CONSTRAINT fk_merchant_webhook_cred FOREIGN KEY (webhook_signing_credential_id) REFERENCES credential_reference (credential_reference_id),
  CONSTRAINT fk_merchant_policy     FOREIGN KEY (webhook_retry_policy_id)       REFERENCES webhook_retry_policy (webhook_retry_policy_id),
  CONSTRAINT ck_merchant_limits CHECK (per_payout_limit > 0 AND daily_limit >= per_payout_limit),
  CONSTRAINT ck_merchant_whole  CHECK (per_payout_limit = TRUNCATE(per_payout_limit, 0) AND daily_limit = TRUNCATE(daily_limit, 0)
                                   AND (approval_threshold IS NULL OR approval_threshold = TRUNCATE(approval_threshold, 0))),
  CONSTRAINT ck_merchant_webhook_url CHECK (payout_webhook_url IS NULL OR REGEXP_LIKE(payout_webhook_url, '^https://'))
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 4. BENEFICIARIES (one uniform "where the money goes" record)
-- -----------------------------------------------------------------------------
CREATE TABLE beneficiary (
  beneficiary_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id         BINARY(16)   NOT NULL,
  merchant_id       INT UNSIGNED NOT NULL,
  destination_type  ENUM('MOBILE_MONEY','BANK_ACCOUNT','PESALINK_PHONE','TILL','PAYBILL') NOT NULL,
  country_code      CHAR(2)      NOT NULL,
  display_name      VARCHAR(120) NOT NULL,                 -- name the merchant gave
  -- mobile money / PesaLink-to-phone
  msisdn_hmac       BINARY(32)   NULL,
  msisdn_enc        VARBINARY(256) NULL,
  msisdn_masked     VARCHAR(16)  NULL,
  mobile_provider_id SMALLINT UNSIGNED NULL,               -- SAFKE / AIRTELKE ...
  -- bank account
  bank_id           INT UNSIGNED NULL,
  branch_code       VARCHAR(20)  NULL,
  account_number_hmac BINARY(32) NULL,
  account_number_enc  VARBINARY(256) NULL,
  account_number_masked VARCHAR(20) NULL,
  -- till / paybill (B2B)
  business_shortcode VARCHAR(20) NULL,
  business_account_ref VARCHAR(40) NULL,                   -- paybill account number
  pii_key_version   SMALLINT UNSIGNED NULL,
  destination_fingerprint BINARY(32) NOT NULL,             -- HMAC of the normalised destination
  verified_name     VARCHAR(120) NULL,                     -- from name enquiry
  verification_status ENUM('UNVERIFIED','VERIFIED','NAME_MISMATCH','FAILED') NOT NULL DEFAULT 'UNVERIFIED',
  verified_at       DATETIME     NULL,
  is_settlement_account BOOLEAN  NOT NULL DEFAULT FALSE,   -- where this merchant's own settlements go
  status            ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_by_principal_id BIGINT UNSIGNED NULL,            -- identity.user_account.id / identity.api_client.id
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  settlement_marker VARCHAR(20)  GENERATED ALWAYS AS
                    (IF(is_settlement_account AND status = 'ACTIVE', CONCAT(merchant_id, ':', country_code), NULL)) STORED,
  PRIMARY KEY (beneficiary_id),
  UNIQUE KEY uq_beneficiary_public (public_id),
  UNIQUE KEY uq_beneficiary_destination (merchant_id, destination_fingerprint),
  UNIQUE KEY uq_one_settlement_account (settlement_marker),
  CONSTRAINT fk_ben_merchant FOREIGN KEY (merchant_id)        REFERENCES merchant (merchant_id),
  CONSTRAINT ck_ben_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c')),
  CONSTRAINT fk_ben_mobile   FOREIGN KEY (mobile_provider_id) REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT fk_ben_bank     FOREIGN KEY (bank_id)            REFERENCES bank (bank_id),
  CONSTRAINT ck_ben_fields CHECK (
       (destination_type IN ('MOBILE_MONEY','PESALINK_PHONE')
        AND msisdn_hmac IS NOT NULL AND msisdn_enc IS NOT NULL AND bank_id IS NULL AND business_shortcode IS NULL
        AND (destination_type = 'PESALINK_PHONE' OR mobile_provider_id IS NOT NULL))
    OR (destination_type = 'BANK_ACCOUNT'
        AND bank_id IS NOT NULL AND account_number_hmac IS NOT NULL AND account_number_enc IS NOT NULL
        AND msisdn_hmac IS NULL AND business_shortcode IS NULL)
    OR (destination_type = 'TILL'    AND business_shortcode IS NOT NULL AND business_account_ref IS NULL)
    OR (destination_type = 'PAYBILL' AND business_shortcode IS NOT NULL AND business_account_ref IS NOT NULL)),
  CONSTRAINT ck_ben_pii_key CHECK ((msisdn_enc IS NULL AND account_number_enc IS NULL) OR pii_key_version IS NOT NULL),
  CONSTRAINT ck_ben_settlement_verified CHECK (NOT is_settlement_account OR verification_status = 'VERIFIED')
) ENGINE=InnoDB;

-- Name enquiry / account validation before paying (PesaLink lookup, M-Pesa name check ...)
CREATE TABLE name_enquiry (
  name_enquiry_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  beneficiary_id    BIGINT UNSIGNED NOT NULL,
  payment_provider_id SMALLINT UNSIGNED NOT NULL,
  provider_reference VARCHAR(100) NULL,
  returned_name     VARCHAR(120) NULL,
  match_score       TINYINT UNSIGNED NULL,                 -- 0-100 against display_name
  result            ENUM('MATCH','PARTIAL_MATCH','NO_MATCH','ACCOUNT_NOT_FOUND','ERROR') NOT NULL,
  requested_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (name_enquiry_id),
  KEY ix_ne_beneficiary (beneficiary_id, requested_at),
  CONSTRAINT fk_ne_beneficiary FOREIGN KEY (beneficiary_id)      REFERENCES beneficiary (beneficiary_id),
  CONSTRAINT fk_ne_provider    FOREIGN KEY (payment_provider_id) REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT ck_ne_score CHECK (match_score IS NULL OR match_score <= 100)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 5. FEES (same whole-number model as collection)
-- -----------------------------------------------------------------------------
CREATE TABLE fee_plan (
  fee_plan_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  plan_code         VARCHAR(40)  NOT NULL,
  name              VARCHAR(120) NOT NULL,
  currency_code     CHAR(3)      NOT NULL,
  rounding_mode     ENUM('HALF_UP','UP','DOWN') NOT NULL DEFAULT 'HALF_UP',
  status            ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  PRIMARY KEY (fee_plan_id),
  UNIQUE KEY uq_plan_code (plan_code),
  CONSTRAINT ck_plan_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c'))
) ENGINE=InnoDB;

CREATE TABLE fee_plan_tier (
  fee_plan_tier_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  fee_plan_id       INT UNSIGNED NOT NULL,
  min_amount        DECIMAL(15,2) NOT NULL,
  max_amount        DECIMAL(15,2) NULL,
  fixed_fee         DECIMAL(15,2) NOT NULL DEFAULT 0,
  percent_bps       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  min_fee           DECIMAL(15,2) NOT NULL DEFAULT 0,
  max_fee           DECIMAL(15,2) NULL,
  PRIMARY KEY (fee_plan_tier_id),
  UNIQUE KEY uq_tier_start (fee_plan_id, min_amount),
  CONSTRAINT fk_tier_plan FOREIGN KEY (fee_plan_id) REFERENCES fee_plan (fee_plan_id),
  CONSTRAINT ck_tier_range CHECK (max_amount IS NULL OR max_amount >= min_amount),
  CONSTRAINT ck_tier_bps   CHECK (percent_bps <= 10000),
  CONSTRAINT ck_tier_whole CHECK (min_amount = TRUNCATE(min_amount,0) AND fixed_fee = TRUNCATE(fixed_fee,0)
                              AND min_fee = TRUNCATE(min_fee,0)
                              AND (max_amount IS NULL OR max_amount = TRUNCATE(max_amount,0))
                              AND (max_fee IS NULL OR max_fee = TRUNCATE(max_fee,0)))
) ENGINE=InnoDB;

-- Fee plan per merchant, optionally per destination type (bank payouts usually cost more)
CREATE TABLE merchant_fee_plan (
  merchant_fee_plan_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  merchant_id       INT UNSIGNED NOT NULL,
  destination_type  ENUM('MOBILE_MONEY','BANK_ACCOUNT','PESALINK_PHONE','TILL','PAYBILL') NULL, -- NULL = all
  fee_plan_id       INT UNSIGNED NOT NULL,
  effective_from    DATETIME     NOT NULL,
  effective_to      DATETIME     NULL,
  PRIMARY KEY (merchant_fee_plan_id),
  KEY ix_mfp_lookup (merchant_id, destination_type, effective_from),
  CONSTRAINT fk_mfp_merchant FOREIGN KEY (merchant_id) REFERENCES merchant (merchant_id),
  CONSTRAINT fk_mfp_plan     FOREIGN KEY (fee_plan_id) REFERENCES fee_plan (fee_plan_id),
  CONSTRAINT ck_mfp_window CHECK (effective_to IS NULL OR effective_to > effective_from)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 6. PAYOUTS
-- -----------------------------------------------------------------------------
CREATE TABLE payout_batch (
  payout_batch_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id         BINARY(16)   NOT NULL,
  merchant_id       INT UNSIGNED NOT NULL,
  client_batch_reference VARCHAR(64) NOT NULL,
  source            ENUM('FILE_UPLOAD','API') NOT NULL,
  file_name         VARCHAR(200) NULL,
  file_sha256       BINARY(32)   NULL,                     -- same file can't be processed twice
  currency_code     CHAR(3)      NOT NULL,
  item_count        INT UNSIGNED NOT NULL,
  total_amount      DECIMAL(17,2) NOT NULL,
  status            ENUM('RECEIVED','VALIDATING','VALIDATED','PENDING_APPROVAL','APPROVED','PROCESSING',
                         'COMPLETED','PARTIALLY_COMPLETED','REJECTED','CANCELLED') NOT NULL DEFAULT 'RECEIVED',
  created_by_principal_id BIGINT UNSIGNED NOT NULL,        -- identity.user_account.id / identity.api_client.id
  created_by_principal_type ENUM('ORGANISATION_USER','ORGANISATION_APP','PLATFORM_STAFF') NOT NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  completed_at      DATETIME(3)  NULL,
  PRIMARY KEY (payout_batch_id),
  UNIQUE KEY uq_batch_public (public_id),
  UNIQUE KEY uq_batch_client_ref (merchant_id, client_batch_reference),
  UNIQUE KEY uq_batch_file (merchant_id, file_sha256),
  CONSTRAINT fk_batch_merchant FOREIGN KEY (merchant_id)   REFERENCES merchant (merchant_id),
  CONSTRAINT ck_batch_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c')),
  CONSTRAINT ck_batch_totals CHECK (item_count > 0 AND total_amount > 0 AND total_amount = TRUNCATE(total_amount, 0)),
  CONSTRAINT ck_batch_creator CHECK (source <> 'API' OR created_by_principal_type = 'ORGANISATION_APP'),
  CONSTRAINT ck_batch_file CHECK (source <> 'FILE_UPLOAD' OR (file_name IS NOT NULL AND file_sha256 IS NOT NULL))
) ENGINE=InnoDB;

CREATE TABLE payout (
  payout_id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_id         BINARY(16)   NOT NULL,
  merchant_id       INT UNSIGNED NOT NULL,
  client_reference  VARCHAR(64)  NOT NULL,                 -- merchant's idempotency key
  payout_batch_id   BIGINT UNSIGNED NULL,
  purpose           ENUM('DISBURSEMENT','SALARY','SUPPLIER','SETTLEMENT','REFUND','REMITTANCE','OTHER') NOT NULL,
  origin_system     ENUM('MERCHANT_API','MERCHANT_PORTAL','BATCH','SETTLEMENT_JOB','COLLECTION_REFUND','REMITTANCE') NOT NULL,
  origin_reference  VARCHAR(80)  NULL,                     -- e.g. suspense_case:42, remittance:9 (no cross-DB FK)
  beneficiary_id    BIGINT UNSIGNED NULL,                  -- saved beneficiary, if used
  -- destination snapshot: what was actually paid, even if the beneficiary changes later
  destination_type  ENUM('MOBILE_MONEY','BANK_ACCOUNT','PESALINK_PHONE','TILL','PAYBILL') NOT NULL,
  country_code      CHAR(2)      NOT NULL,
  recipient_name    VARCHAR(120) NOT NULL,
  destination_masked VARCHAR(40) NOT NULL,                 -- 2547****5678 / ****4321 @ KCB
  destination_enc   VARBINARY(512) NOT NULL,               -- full destination JSON, encrypted in the app
  destination_fingerprint BINARY(32) NOT NULL,
  pii_key_version   SMALLINT UNSIGNED NOT NULL,
  destination_provider_id SMALLINT UNSIGNED NULL,
  bank_id           INT UNSIGNED NULL,
  currency_code     CHAR(3)      NOT NULL,
  amount            DECIMAL(15,2) NOT NULL,                -- what the recipient receives
  fee_amount        DECIMAL(15,2) NOT NULL DEFAULT 0,      -- charged to the merchant
  total_debit       DECIMAL(15,2) GENERATED ALWAYS AS (amount + fee_amount) STORED, -- = ledger hold amount
  narration         VARCHAR(100) NULL,                     -- shown on recipient's statement
  -- ledger hold reference is always 'payout:<payout_id>' (see psp_ledger.ledger_hold)
  payout_route_id   INT UNSIGNED NULL,                     -- chosen at submission
  status            ENUM('RECEIVED','VALIDATED','FUNDS_RESERVED','PENDING_APPROVAL','APPROVED',
                         'SUBMITTED','SUCCESS','FAILED','UNKNOWN','CANCELLED','RETURNED') NOT NULL DEFAULT 'RECEIVED',
  failure_code      VARCHAR(40)  NULL,                     -- INSUFFICIENT_FUNDS, INVALID_ACCOUNT, LIMIT_EXCEEDED ...
  failure_detail    VARCHAR(255) NULL,
  requested_by_principal_id BIGINT UNSIGNED NULL,          -- identity.user_account.id, or identity.api_client.id when type = ORGANISATION_APP
  requested_by_principal_type ENUM('ORGANISATION_USER','ORGANISATION_APP','PLATFORM_STAFF') NULL,
  scheduled_for     DATETIME     NULL,
  funds_reserved_at DATETIME(3)  NULL,
  submitted_at      DATETIME(3)  NULL,
  completed_at      DATETIME(3)  NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (payout_id),
  UNIQUE KEY uq_payout_public (public_id),
  UNIQUE KEY uq_payout_client_ref (merchant_id, client_reference),
  KEY ix_payout_status (status, created_at),
  KEY ix_payout_merchant (merchant_id, created_at),
  KEY ix_payout_batch (payout_batch_id),
  KEY ix_payout_destination (destination_fingerprint, created_at),  -- velocity / duplicate-payee checks
  CONSTRAINT fk_payout_merchant FOREIGN KEY (merchant_id)             REFERENCES merchant (merchant_id),
  CONSTRAINT fk_payout_batch    FOREIGN KEY (payout_batch_id)         REFERENCES payout_batch (payout_batch_id),
  CONSTRAINT fk_payout_ben      FOREIGN KEY (beneficiary_id)          REFERENCES beneficiary (beneficiary_id),
  CONSTRAINT ck_payout_country CHECK (REGEXP_LIKE(country_code, '^[A-Z]{2}$', 'c')),
  CONSTRAINT fk_payout_dest_prv FOREIGN KEY (destination_provider_id) REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT fk_payout_bank     FOREIGN KEY (bank_id)                 REFERENCES bank (bank_id),
  CONSTRAINT ck_payout_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c')),
  CONSTRAINT fk_payout_route    FOREIGN KEY (payout_route_id)         REFERENCES payout_route (payout_route_id),
  CONSTRAINT ck_payout_amount CHECK (amount > 0 AND fee_amount >= 0),
  CONSTRAINT ck_payout_whole  CHECK (amount = TRUNCATE(amount, 0) AND fee_amount = TRUNCATE(fee_amount, 0)),
  CONSTRAINT ck_payout_bank   CHECK (destination_type <> 'BANK_ACCOUNT' OR bank_id IS NOT NULL),
  CONSTRAINT ck_payout_requester CHECK ((requested_by_principal_id IS NULL) = (requested_by_principal_type IS NULL)
                                        AND (requested_by_principal_id IS NOT NULL
                                             OR origin_system IN ('SETTLEMENT_JOB','COLLECTION_REFUND','REMITTANCE'))),
  -- the channel must match who used it: API = integration app, portal = a person
  CONSTRAINT ck_payout_origin CHECK (
       (origin_system <> 'MERCHANT_API'    OR requested_by_principal_type = 'ORGANISATION_APP')
   AND (origin_system <> 'MERCHANT_PORTAL' OR requested_by_principal_type IN ('ORGANISATION_USER','PLATFORM_STAFF'))),
  CONSTRAINT ck_payout_failed CHECK (status NOT IN ('FAILED','RETURNED') OR failure_code IS NOT NULL),
  CONSTRAINT ck_payout_submitted CHECK (status NOT IN ('SUBMITTED','SUCCESS','UNKNOWN') OR
                                        (payout_route_id IS NOT NULL AND funds_reserved_at IS NOT NULL))
) ENGINE=InnoDB;

-- Maker-checker: the person approving can never be the person who created the payout/batch
CREATE TABLE payout_approval (
  payout_approval_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payout_id         BIGINT UNSIGNED NULL,
  payout_batch_id   BIGINT UNSIGNED NULL,
  maker_principal_id BIGINT UNSIGNED NULL,                 -- copied from payout/batch for the check below
  approver_principal_id BIGINT UNSIGNED NOT NULL,          -- identity.user_account.id (apps can never approve)
  approver_principal_type ENUM('ORGANISATION_USER','PLATFORM_STAFF') NOT NULL,  -- integration apps can never approve
  decision          ENUM('APPROVED','REJECTED') NOT NULL,
  comment           VARCHAR(255) NULL,
  decided_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  subject_key       VARCHAR(30)  GENERATED ALWAYS AS
                    (IF(payout_id IS NOT NULL, CONCAT('P', payout_id), CONCAT('B', payout_batch_id))) STORED,
  PRIMARY KEY (payout_approval_id),
  UNIQUE KEY uq_approval_once (subject_key, approver_principal_id),
  CONSTRAINT fk_appr_payout FOREIGN KEY (payout_id)       REFERENCES payout (payout_id),
  CONSTRAINT fk_appr_batch  FOREIGN KEY (payout_batch_id) REFERENCES payout_batch (payout_batch_id),
  CONSTRAINT ck_appr_subject CHECK ((payout_id IS NULL) <> (payout_batch_id IS NULL)),
  CONSTRAINT ck_appr_four_eyes CHECK (maker_principal_id IS NULL OR approver_principal_id <> maker_principal_id),
  CONSTRAINT ck_appr_reject_reason CHECK (decision <> 'REJECTED' OR comment IS NOT NULL)
) ENGINE=InnoDB;

-- Sanctions / fraud screening (via bought compliance tooling)
CREATE TABLE payout_screening (
  payout_screening_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payout_id         BIGINT UNSIGNED NOT NULL,
  screening_type    ENUM('SANCTIONS','PEP','FRAUD_RULES','VELOCITY') NOT NULL,
  vendor            VARCHAR(40)  NOT NULL,
  vendor_reference  VARCHAR(100) NULL,
  result            ENUM('CLEAR','HIT','REVIEW','ERROR') NOT NULL,
  reviewed_by_principal_id BIGINT UNSIGNED NULL,
  review_outcome    ENUM('FALSE_POSITIVE','CONFIRMED_HIT') NULL,
  checked_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (payout_screening_id),
  UNIQUE KEY uq_screening (payout_id, screening_type),
  CONSTRAINT fk_screen_payout FOREIGN KEY (payout_id) REFERENCES payout (payout_id),
  CONSTRAINT ck_screen_review CHECK (review_outcome IS NULL OR reviewed_by_principal_id IS NOT NULL)
) ENGINE=InnoDB;

-- Each submission to a provider
CREATE TABLE payout_attempt (
  payout_attempt_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payout_id         BIGINT UNSIGNED NOT NULL,
  attempt_no        TINYINT UNSIGNED NOT NULL,
  payout_route_id   INT UNSIGNED NOT NULL,
  payout_account_id INT UNSIGNED NOT NULL,
  payment_provider_id SMALLINT UNSIGNED NOT NULL,
  rail              ENUM('MOBILE_MONEY','PESALINK','BANK_EFT','RTGS','B2B') NOT NULL,
  amount            DECIMAL(15,2) NOT NULL,
  status            ENUM('CREATED','SUBMITTED','ACCEPTED','SUCCESS','FAILED','UNKNOWN') NOT NULL DEFAULT 'CREATED',
  request_id        VARCHAR(64)  NOT NULL,                 -- OUR id sent to the provider (OriginatorConversationID)
  provider_conversation_id VARCHAR(100) NULL,
  provider_transaction_id  VARCHAR(64)  NULL,              -- M-Pesa receipt / PesaLink reference
  provider_result_code VARCHAR(20) NULL,
  provider_result_desc VARCHAR(255) NULL,
  failure_is_final  BOOLEAN      NULL,                     -- FALSE = safe to retry (e.g. provider down before acceptance)
  recipient_name_returned VARCHAR(120) NULL,
  provider_fee      DECIMAL(15,2) NULL,                    -- what the provider charged us
  status_check_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  next_status_check_at DATETIME(3) NULL,
  submitted_at      DATETIME(3)  NULL,
  completed_at      DATETIME(3)  NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  -- only one attempt per payout may be anything other than FAILED
  live_marker       BIGINT UNSIGNED GENERATED ALWAYS AS (IF(status = 'FAILED', NULL, payout_id)) STORED,
  PRIMARY KEY (payout_attempt_id),
  UNIQUE KEY uq_pa_attempt (payout_id, attempt_no),
  UNIQUE KEY uq_pa_one_live (live_marker),
  UNIQUE KEY uq_pa_request (payment_provider_id, request_id),
  UNIQUE KEY uq_pa_provider_txn (payment_provider_id, provider_transaction_id),
  KEY ix_pa_status_check (status, next_status_check_at),
  CONSTRAINT fk_pa_payout   FOREIGN KEY (payout_id)           REFERENCES payout (payout_id),
  CONSTRAINT fk_pa_route    FOREIGN KEY (payout_route_id)     REFERENCES payout_route (payout_route_id),
  CONSTRAINT fk_pa_account  FOREIGN KEY (payout_account_id)   REFERENCES payout_account (payout_account_id),
  CONSTRAINT fk_pa_provider FOREIGN KEY (payment_provider_id) REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT ck_pa_amount   CHECK (amount > 0 AND amount = TRUNCATE(amount, 0)),
  CONSTRAINT ck_pa_fee      CHECK (provider_fee IS NULL OR (provider_fee >= 0 AND provider_fee = TRUNCATE(provider_fee, 0))),
  CONSTRAINT ck_pa_success  CHECK (status <> 'SUCCESS' OR provider_transaction_id IS NOT NULL),
  CONSTRAINT ck_pa_failed   CHECK (status <> 'FAILED' OR failure_is_final IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE payout_attempt_event (
  payout_attempt_event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payout_attempt_id BIGINT UNSIGNED NOT NULL,
  from_status       VARCHAR(20)  NULL,
  to_status         VARCHAR(20)  NOT NULL,
  source            ENUM('API','CALLBACK','STATUS_QUERY','OPS','SYSTEM') NOT NULL,
  provider_result_code VARCHAR(20) NULL,
  detail            JSON         NULL,
  actor             VARCHAR(64)  NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (payout_attempt_event_id),
  KEY ix_pae_attempt (payout_attempt_id, created_at),
  CONSTRAINT fk_pae_attempt FOREIGN KEY (payout_attempt_id) REFERENCES payout_attempt (payout_attempt_id)
) ENGINE=InnoDB;

-- Raw result messages from providers (B2C result/timeout callbacks, PesaLink notifications)
CREATE TABLE provider_payout_message (
  provider_payout_message_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payment_provider_id SMALLINT UNSIGNED NOT NULL,
  message_type      ENUM('RESULT','TIMEOUT','STATUS_RESPONSE','REVERSAL_NOTICE') NOT NULL,
  request_id        VARCHAR(64)  NULL,                     -- matches payout_attempt.request_id
  provider_message_id VARCHAR(100) NOT NULL,               -- provider's id for this message (dedupe)
  raw_payload       JSON         NOT NULL,
  payout_attempt_id BIGINT UNSIGNED NULL,                  -- set once matched
  received_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at      DATETIME(3)  NULL,
  PRIMARY KEY (provider_payout_message_id),
  UNIQUE KEY uq_ppm_dedupe (payment_provider_id, message_type, provider_message_id),
  KEY ix_ppm_request (payment_provider_id, request_id),
  CONSTRAINT fk_ppm_provider FOREIGN KEY (payment_provider_id) REFERENCES payment_provider (payment_provider_id),
  CONSTRAINT fk_ppm_attempt  FOREIGN KEY (payout_attempt_id)   REFERENCES payout_attempt (payout_attempt_id)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 7. MERCHANT WEBHOOKS & EVENTS
-- -----------------------------------------------------------------------------
CREATE TABLE merchant_webhook (
  webhook_id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  merchant_id       INT UNSIGNED NOT NULL,
  event_type        ENUM('PAYOUT_SUCCESS','PAYOUT_FAILED','PAYOUT_RETURNED','BATCH_COMPLETED','PAYOUT_PENDING_APPROVAL') NOT NULL,
  idempotency_key   VARCHAR(80)  NOT NULL,
  payout_id         BIGINT UNSIGNED NULL,
  payout_batch_id   BIGINT UNSIGNED NULL,
  payload           JSON         NOT NULL,
  status            ENUM('PENDING','DELIVERED','FAILED','DEAD') NOT NULL DEFAULT 'PENDING',
  attempt_count     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at   DATETIME(3)  NULL,
  delivered_at      DATETIME(3)  NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (webhook_id),
  UNIQUE KEY uq_mw_idem (idempotency_key),
  KEY ix_mw_due (status, next_attempt_at),
  CONSTRAINT fk_mw_merchant FOREIGN KEY (merchant_id)     REFERENCES merchant (merchant_id),
  CONSTRAINT fk_mw_payout   FOREIGN KEY (payout_id)       REFERENCES payout (payout_id),
  CONSTRAINT fk_mw_batch    FOREIGN KEY (payout_batch_id) REFERENCES payout_batch (payout_batch_id),
  CONSTRAINT ck_mw_subject CHECK (payout_id IS NOT NULL OR payout_batch_id IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE merchant_webhook_attempt (
  webhook_attempt_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  webhook_id        BIGINT UNSIGNED NOT NULL,
  attempt_no        TINYINT UNSIGNED NOT NULL,
  http_status       SMALLINT UNSIGNED NULL,
  response_ms       INT UNSIGNED NULL,
  error_message     VARCHAR(255) NULL,
  attempted_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (webhook_attempt_id),
  UNIQUE KEY uq_mwa_attempt (webhook_id, attempt_no),
  CONSTRAINT fk_mwa_webhook FOREIGN KEY (webhook_id) REFERENCES merchant_webhook (webhook_id)
) ENGINE=InnoDB;

CREATE TABLE outbox_event (
  outbox_event_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id          BINARY(16)   NOT NULL,
  aggregate_type    VARCHAR(40)  NOT NULL,
  aggregate_id      VARCHAR(40)  NOT NULL,
  event_type        VARCHAR(60)  NOT NULL,                 -- payout.succeeded, payout.failed ...
  payload           JSON         NOT NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  published_at      DATETIME(3)  NULL,
  PRIMARY KEY (outbox_event_id),
  UNIQUE KEY uq_outbox_event (event_id),
  KEY ix_outbox_unpublished (published_at, outbox_event_id)
) ENGINE=InnoDB;

-- Inbox: events consumed from other services (merchant.updated, refund.requested ...), applied once
CREATE TABLE processed_event (
  event_id          BINARY(16)   NOT NULL,
  event_type        VARCHAR(60)  NOT NULL,
  processed_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (event_id)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- 8. ROUTINES & VIEWS
-- -----------------------------------------------------------------------------
DELIMITER $$

CREATE FUNCTION calculate_fee(p_merchant_id INT UNSIGNED, p_destination_type VARCHAR(20),
                              p_amount DECIMAL(15,2), p_at DATETIME)
RETURNS DECIMAL(15,2)
READS SQL DATA
BEGIN
  DECLARE v_fixed, v_min, v_max DECIMAL(15,2);
  DECLARE v_bps SMALLINT UNSIGNED;
  DECLARE v_round VARCHAR(10);
  DECLARE v_pct DECIMAL(24,4);
  DECLARE v_fee DECIMAL(15,2);
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_fixed = NULL;

  -- a plan for this exact destination type beats a catch-all plan
  SELECT t.fixed_fee, t.percent_bps, t.min_fee, t.max_fee, p.rounding_mode
    INTO v_fixed, v_bps, v_min, v_max, v_round
    FROM merchant_fee_plan f
    JOIN fee_plan p      ON p.fee_plan_id = f.fee_plan_id AND p.status = 'ACTIVE'
    JOIN fee_plan_tier t ON t.fee_plan_id = p.fee_plan_id
   WHERE f.merchant_id = p_merchant_id
     AND (f.destination_type = p_destination_type OR f.destination_type IS NULL)
     AND p_at >= f.effective_from AND (f.effective_to IS NULL OR p_at < f.effective_to)
     AND p_amount >= t.min_amount AND (t.max_amount IS NULL OR p_amount <= t.max_amount)
   ORDER BY f.destination_type IS NULL, f.effective_from DESC
   LIMIT 1;

  IF v_fixed IS NULL THEN RETURN 0; END IF;
  SET v_pct = p_amount * v_bps / 10000;
  SET v_pct = CASE v_round WHEN 'UP' THEN CEILING(v_pct) WHEN 'DOWN' THEN FLOOR(v_pct) ELSE ROUND(v_pct, 0) END;
  SET v_fee = v_fixed + v_pct;
  IF v_fee < v_min THEN SET v_fee = v_min; END IF;
  IF v_max IS NOT NULL AND v_fee > v_max THEN SET v_fee = v_max; END IF;
  RETURN v_fee;
END$$

-- Pick the route for a payout: active, right destination type / provider, amount in band, lowest priority.
CREATE FUNCTION select_payout_route(p_country CHAR(2), p_destination_type VARCHAR(20),
                                    p_destination_provider_id SMALLINT UNSIGNED, p_amount DECIMAL(15,2))
RETURNS INT UNSIGNED
READS SQL DATA
BEGIN
  RETURN (SELECT r.payout_route_id
            FROM payout_route r
            JOIN payout_account a ON a.payout_account_id = r.payout_account_id AND a.status = 'ACTIVE'
           WHERE r.active AND r.country_code = p_country AND r.destination_type = p_destination_type
             AND (r.destination_provider_id IS NULL OR r.destination_provider_id = p_destination_provider_id)
             AND p_amount BETWEEN r.min_amount AND r.max_amount
           ORDER BY r.destination_provider_id IS NULL, r.priority
           LIMIT 1);
END$$

DELIMITER ;

-- Amount paid out today per merchant, for the daily limit check
CREATE VIEW v_merchant_daily_payout AS
SELECT merchant_id, currency_code, DATE(created_at) AS payout_date,
       SUM(total_debit) AS total_debit, COUNT(*) AS payouts
  FROM payout
 WHERE status NOT IN ('FAILED','CANCELLED')
 GROUP BY merchant_id, currency_code, DATE(created_at);

-- Payouts needing ops attention: UNKNOWN, or SUBMITTED too long
CREATE VIEW v_payout_needs_attention AS
SELECT p.payout_id, p.merchant_id, p.status, p.total_debit, a.payout_attempt_id, a.status AS attempt_status,
       a.request_id, a.submitted_at, pp.provider_code
  FROM payout p
  JOIN payout_attempt a    ON a.payout_id = p.payout_id AND a.live_marker IS NOT NULL
  JOIN payment_provider pp ON pp.payment_provider_id = a.payment_provider_id
 WHERE a.status = 'UNKNOWN'
    OR (a.status IN ('SUBMITTED','ACCEPTED') AND a.submitted_at < NOW(3) - INTERVAL pp.max_unknown_age_seconds SECOND);

-- Latest reported float per funding account vs its alert threshold
CREATE VIEW v_payout_float AS
SELECT a.payout_account_id, a.name, a.currency_code, b.available_balance, b.reported_at,
       a.low_balance_threshold, (b.available_balance < a.low_balance_threshold) AS below_threshold
  FROM payout_account a
  LEFT JOIN payout_account_balance b
    ON b.payout_account_balance_id = (SELECT MAX(b2.payout_account_balance_id) FROM payout_account_balance b2
                                       WHERE b2.payout_account_id = a.payout_account_id);
