-- =============================================================================
--  PSP LEDGER — double-entry book of record for every merchant balance
--  MySQL 8.0.16+                                   database: psp_ledger
-- =============================================================================
--  Credited by COLLECTION (payments received), debited by PAYOUT (disbursements,
--  settlements, refunds). Neither service writes balances itself; both call the
--  ledger service, which only uses the procedures below.
--
--  Guarantees enforced in the database
--   * Every entry balances (sum debits = sum credits) and is single-currency.
--   * Balances can't go negative unless the account allows it (merchant
--     available balance, payout float), so a payout can't overspend.
--   * Idempotent: the same idempotency_key always returns the same entry.
--   * Immutable: corrections are reversing entries, never UPDATE/DELETE.
--     Grant the app EXECUTE on procedures + SELECT only.
--   * Whole-number money (DECIMAL with .00 enforced), as in collection.
-- =============================================================================
--  Currencies are ISO codes; the list is reference-data.json on the config server.

CREATE DATABASE IF NOT EXISTS psp_ledger
  DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_0900_ai_ci;
USE psp_ledger;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- -----------------------------------------------------------------------------
-- Chart of accounts
--   DEBIT-normal (assets/expenses):  COLLECTION_CLEARING  money sitting at a shared paybill
--                                    PAYOUT_FLOAT         prefunded B2C / bank disbursement float
--                                    FLOAT_IN_TRANSIT     sweeps between clearing and float
--                                    PROVIDER_FEE_EXPENSE what MNOs/banks charge us
--   CREDIT-normal (liabilities/income): MERCHANT_AVAILABLE  what a merchant can pay out
--                                    MERCHANT_RESERVED    held for payouts in flight
--                                    SUSPENSE             received, not yet attributed
--                                    REFUND_PAYABLE       owed back to customers
--                                    FEE_REVENUE          our fee income
--                                    FLOAT_FUNDING        capital injected to prefund float
-- -----------------------------------------------------------------------------
CREATE TABLE ledger_account (
  ledger_account_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_type      ENUM('COLLECTION_CLEARING','PAYOUT_FLOAT','FLOAT_IN_TRANSIT','PROVIDER_FEE_EXPENSE',
                         'MERCHANT_AVAILABLE','MERCHANT_RESERVED','SUSPENSE','REFUND_PAYABLE',
                         'FEE_REVENUE','FLOAT_FUNDING') NOT NULL,
  owner_type        ENUM('MERCHANT','COLLECTION_ACCOUNT','PAYOUT_ACCOUNT','PLATFORM') NOT NULL,
  owner_id          BIGINT UNSIGNED NULL,      -- merchant_id / collection_account_id / payout_account_id in their service
  currency_code     CHAR(3)      NOT NULL,
  name              VARCHAR(120) NOT NULL,
  normal_side       ENUM('DEBIT','CREDIT') GENERATED ALWAYS AS
                    (IF(account_type IN ('COLLECTION_CLEARING','PAYOUT_FLOAT','FLOAT_IN_TRANSIT','PROVIDER_FEE_EXPENSE'),
                        'DEBIT','CREDIT')) STORED,
  balance           DECIMAL(17,2) NOT NULL DEFAULT 0,      -- on the normal side; maintained by the procedures
  allow_negative    BOOLEAN      NOT NULL DEFAULT FALSE,
  version           INT UNSIGNED NOT NULL DEFAULT 0,
  status            ENUM('ACTIVE','FROZEN','CLOSED') NOT NULL DEFAULT 'ACTIVE',
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  owner_key         BIGINT UNSIGNED GENERATED ALWAYS AS (IFNULL(owner_id, 0)) STORED,
  PRIMARY KEY (ledger_account_id),
  UNIQUE KEY uq_ledger_account (account_type, owner_type, owner_key, currency_code),
  KEY ix_la_owner (owner_type, owner_id),
  CONSTRAINT ck_la_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c')),
  CONSTRAINT ck_la_owner CHECK (
       (account_type IN ('MERCHANT_AVAILABLE','MERCHANT_RESERVED') AND owner_type = 'MERCHANT' AND owner_id IS NOT NULL)
    OR (account_type IN ('COLLECTION_CLEARING','SUSPENSE') AND owner_type = 'COLLECTION_ACCOUNT' AND owner_id IS NOT NULL)
    OR (account_type = 'PAYOUT_FLOAT' AND owner_type = 'PAYOUT_ACCOUNT' AND owner_id IS NOT NULL)
    OR (account_type IN ('FLOAT_IN_TRANSIT','PROVIDER_FEE_EXPENSE','REFUND_PAYABLE','FEE_REVENUE','FLOAT_FUNDING')
        AND owner_type = 'PLATFORM' AND owner_id IS NULL)),
  CONSTRAINT ck_la_whole   CHECK (balance = TRUNCATE(balance, 0)),
  CONSTRAINT ck_la_no_overdraft CHECK (allow_negative OR balance >= 0)
) ENGINE=InnoDB;

CREATE TABLE ledger_entry (
  ledger_entry_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  entry_type        ENUM('PAYMENT_RECEIVED','SUSPENSE_IN','SUSPENSE_ALLOCATE','SUSPENSE_REFUND',
                         'PAYOUT_RESERVE','PAYOUT_CAPTURE','PAYOUT_RELEASE','PAYOUT_PROVIDER_FEE',
                         'PAYOUT_RETURNED','FLOAT_SWEEP','FLOAT_FUNDING','REVERSAL','ADJUSTMENT') NOT NULL,
  source_system     ENUM('COLLECTION','PAYOUT','LEDGER','OPS') NOT NULL,
  source_reference  VARCHAR(80)  NOT NULL,   -- e.g. received_payment:123, payout:456
  idempotency_key   VARCHAR(100) NOT NULL,
  currency_code     CHAR(3)      NOT NULL,
  total_amount      DECIMAL(15,2) NOT NULL,  -- sum of debits (= sum of credits)
  reverses_entry_id BIGINT UNSIGNED NULL,
  description       VARCHAR(255) NULL,
  effective_date    DATE         NOT NULL,
  created_by        VARCHAR(64)  NOT NULL,   -- service name or ops user id
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (ledger_entry_id),
  UNIQUE KEY uq_le_idempotency (idempotency_key),
  UNIQUE KEY uq_le_reverses (reverses_entry_id),          -- an entry can be reversed only once
  KEY ix_le_source (source_system, source_reference),
  KEY ix_le_date (effective_date),
  CONSTRAINT ck_le_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c')),
  CONSTRAINT fk_le_reverses FOREIGN KEY (reverses_entry_id) REFERENCES ledger_entry (ledger_entry_id),
  CONSTRAINT ck_le_amount CHECK (total_amount > 0 AND total_amount = TRUNCATE(total_amount, 0)),
  CONSTRAINT ck_le_reversal CHECK ((entry_type = 'REVERSAL') = (reverses_entry_id IS NOT NULL))
) ENGINE=InnoDB;

CREATE TABLE ledger_entry_line (
  ledger_entry_line_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ledger_entry_id   BIGINT UNSIGNED NOT NULL,
  ledger_account_id INT UNSIGNED NOT NULL,
  debit             DECIMAL(15,2) NOT NULL DEFAULT 0,
  credit            DECIMAL(15,2) NOT NULL DEFAULT 0,
  balance_after     DECIMAL(17,2) NOT NULL,   -- account balance right after this entry (statements)
  PRIMARY KEY (ledger_entry_line_id),
  KEY ix_lel_entry (ledger_entry_id),
  KEY ix_lel_account (ledger_account_id, ledger_entry_line_id),
  CONSTRAINT fk_lel_entry   FOREIGN KEY (ledger_entry_id)   REFERENCES ledger_entry (ledger_entry_id),
  CONSTRAINT fk_lel_account FOREIGN KEY (ledger_account_id) REFERENCES ledger_account (ledger_account_id),
  CONSTRAINT ck_lel_side  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)),
  CONSTRAINT ck_lel_whole CHECK (debit = TRUNCATE(debit, 0) AND credit = TRUNCATE(credit, 0))
) ENGINE=InnoDB;

-- Funds reserved for a payout until it succeeds (capture) or fails (release)
CREATE TABLE ledger_hold (
  ledger_hold_id    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  hold_reference    VARCHAR(80)  NOT NULL,   -- payout:<payout_id>
  merchant_id       INT UNSIGNED NOT NULL,
  available_account_id INT UNSIGNED NOT NULL,
  reserved_account_id  INT UNSIGNED NOT NULL,
  currency_code     CHAR(3)      NOT NULL,
  amount            DECIMAL(15,2) NOT NULL,  -- payout amount + merchant fee
  status            ENUM('ACTIVE','CAPTURED','RELEASED') NOT NULL DEFAULT 'ACTIVE',
  reserve_entry_id  BIGINT UNSIGNED NOT NULL,
  closing_entry_id  BIGINT UNSIGNED NULL,
  expires_at        DATETIME     NULL,       -- ops alert if a hold outlives this
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  closed_at         DATETIME(3)  NULL,
  PRIMARY KEY (ledger_hold_id),
  UNIQUE KEY uq_hold_reference (hold_reference),
  KEY ix_hold_active (status, expires_at),
  CONSTRAINT fk_hold_available FOREIGN KEY (available_account_id) REFERENCES ledger_account (ledger_account_id),
  CONSTRAINT fk_hold_reserved  FOREIGN KEY (reserved_account_id)  REFERENCES ledger_account (ledger_account_id),
  CONSTRAINT ck_hold_currency CHECK (REGEXP_LIKE(currency_code, '^[A-Z]{3}$', 'c')),
  CONSTRAINT fk_hold_reserve   FOREIGN KEY (reserve_entry_id)     REFERENCES ledger_entry (ledger_entry_id),
  CONSTRAINT fk_hold_closing   FOREIGN KEY (closing_entry_id)     REFERENCES ledger_entry (ledger_entry_id),
  CONSTRAINT ck_hold_amount CHECK (amount > 0 AND amount = TRUNCATE(amount, 0)),
  CONSTRAINT ck_hold_closed CHECK ((status = 'ACTIVE') = (closing_entry_id IS NULL))
) ENGINE=InnoDB;

CREATE TABLE outbox_event (
  outbox_event_id   BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id          BINARY(16)   NOT NULL,
  aggregate_type    VARCHAR(40)  NOT NULL,
  aggregate_id      VARCHAR(40)  NOT NULL,
  event_type        VARCHAR(60)  NOT NULL,   -- ledger.entry_posted, ledger.float_low ...
  payload           JSON         NOT NULL,
  created_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  published_at      DATETIME(3)  NULL,
  PRIMARY KEY (outbox_event_id),
  UNIQUE KEY uq_outbox_event (event_id),
  KEY ix_outbox_unpublished (published_at, outbox_event_id)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
-- Procedures
-- -----------------------------------------------------------------------------
DELIMITER $$

-- Internal: write an entry + lines and move balances. Caller owns the transaction.
-- p_lines: [{"account_id":1,"debit":1000},{"account_id":3,"credit":985},{"account_id":4,"credit":15}]
CREATE PROCEDURE _post_lines(
  IN p_entry_type VARCHAR(30), IN p_source_system VARCHAR(12), IN p_source_reference VARCHAR(80),
  IN p_idempotency_key VARCHAR(100), IN p_description VARCHAR(255), IN p_created_by VARCHAR(64),
  IN p_reverses_entry_id BIGINT UNSIGNED, IN p_lines JSON, OUT o_entry_id BIGINT UNSIGNED)
MODIFIES SQL DATA
BEGIN
  DECLARE v_debit, v_credit DECIMAL(17,2);
  DECLARE v_lines, v_accounts, v_currencies, v_inactive, v_bad INT;
  DECLARE v_currency CHAR(3);

  SET o_entry_id = (SELECT ledger_entry_id FROM ledger_entry WHERE idempotency_key = p_idempotency_key);
  IF o_entry_id IS NULL THEN
    DROP TEMPORARY TABLE IF EXISTS tmp_lines;
    CREATE TEMPORARY TABLE tmp_lines (
      seq INT NOT NULL, account_id INT UNSIGNED NOT NULL,
      debit DECIMAL(15,2) NOT NULL, credit DECIMAL(15,2) NOT NULL) ENGINE=MEMORY;
    INSERT INTO tmp_lines
    SELECT seq, account_id, IFNULL(debit, 0), IFNULL(credit, 0)
      FROM JSON_TABLE(p_lines, '$[*]' COLUMNS (
             seq FOR ORDINALITY,
             account_id INT UNSIGNED PATH '$.account_id' ERROR ON EMPTY,
             debit  DECIMAL(15,2) PATH '$.debit'  NULL ON EMPTY,
             credit DECIMAL(15,2) PATH '$.credit' NULL ON EMPTY)) jt;

    SELECT COUNT(*), SUM(debit), SUM(credit),
           SUM((debit > 0) = (credit > 0)) + SUM(debit <> TRUNCATE(debit,0) OR credit <> TRUNCATE(credit,0))
      INTO v_lines, v_debit, v_credit, v_bad FROM tmp_lines;
    IF v_lines < 2 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: an entry needs at least two lines';
    END IF;
    IF v_bad > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: each line must be one whole-number debit OR credit';
    END IF;
    IF v_debit <> v_credit OR v_debit <= 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: entry does not balance';
    END IF;

    SELECT COUNT(DISTINCT t.account_id), COUNT(DISTINCT a.currency_code), SUM(a.status <> 'ACTIVE'), MIN(a.currency_code)
      INTO v_accounts, v_currencies, v_inactive, v_currency
      FROM tmp_lines t LEFT JOIN ledger_account a ON a.ledger_account_id = t.account_id;
    IF v_accounts <> (SELECT COUNT(*) FROM ledger_account WHERE ledger_account_id IN (SELECT account_id FROM tmp_lines)) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: unknown ledger account';
    END IF;
    IF v_currencies <> 1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: all lines must be in one currency';
    END IF;
    IF v_inactive > 0 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: account is frozen or closed';
    END IF;

    INSERT INTO ledger_entry (entry_type, source_system, source_reference, idempotency_key, currency_code,
                              total_amount, reverses_entry_id, description, effective_date, created_by)
    VALUES (p_entry_type, p_source_system, p_source_reference, p_idempotency_key, v_currency,
            v_debit, p_reverses_entry_id, p_description, UTC_DATE(), p_created_by);
    SET o_entry_id = LAST_INSERT_ID();

    -- Lock accounts in id order first (no deadlocks between concurrent entries),
    -- then move balances. The no-overdraft CHECK fires here if a balance would go negative.
    SELECT COUNT(*) INTO v_lines FROM (
      SELECT ledger_account_id FROM ledger_account
       WHERE ledger_account_id IN (SELECT account_id FROM tmp_lines)
       ORDER BY ledger_account_id FOR UPDATE) locked;
    UPDATE ledger_account a
      JOIN (SELECT account_id, SUM(debit) d, SUM(credit) c FROM tmp_lines GROUP BY account_id) x
        ON x.account_id = a.ledger_account_id
       SET a.balance = a.balance + IF(a.normal_side = 'DEBIT', x.d - x.c, x.c - x.d),
           a.version = a.version + 1;

    INSERT INTO ledger_entry_line (ledger_entry_id, ledger_account_id, debit, credit, balance_after)
    SELECT o_entry_id, t.account_id, t.debit, t.credit, a.balance
      FROM tmp_lines t JOIN ledger_account a ON a.ledger_account_id = t.account_id
     ORDER BY t.seq;

    INSERT INTO outbox_event (event_id, aggregate_type, aggregate_id, event_type, payload)
    VALUES (UUID_TO_BIN(UUID(), 1), 'ledger_entry', o_entry_id, 'ledger.entry_posted',
            JSON_OBJECT('ledger_entry_id', o_entry_id, 'entry_type', p_entry_type,
                        'source_reference', p_source_reference, 'amount', v_debit, 'currency', v_currency));
    DROP TEMPORARY TABLE IF EXISTS tmp_lines;
  END IF;
END$$

-- Public: post a balanced entry atomically.
CREATE PROCEDURE post_ledger_entry(
  IN p_entry_type VARCHAR(30), IN p_source_system VARCHAR(12), IN p_source_reference VARCHAR(80),
  IN p_idempotency_key VARCHAR(100), IN p_description VARCHAR(255), IN p_created_by VARCHAR(64),
  IN p_lines JSON, OUT o_entry_id BIGINT UNSIGNED)
MODIFIES SQL DATA
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; DROP TEMPORARY TABLE IF EXISTS tmp_lines; RESIGNAL; END;
  START TRANSACTION;
  CALL _post_lines(p_entry_type, p_source_system, p_source_reference, p_idempotency_key,
                   p_description, p_created_by, NULL, p_lines, o_entry_id);
  COMMIT;
END$$

-- Public: reverse an entry by posting its mirror image.
CREATE PROCEDURE reverse_ledger_entry(
  IN p_entry_id BIGINT UNSIGNED, IN p_reason VARCHAR(255), IN p_created_by VARCHAR(64), OUT o_entry_id BIGINT UNSIGNED)
MODIFIES SQL DATA
BEGIN
  DECLARE v_lines JSON;
  DECLARE v_ref VARCHAR(80);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; DROP TEMPORARY TABLE IF EXISTS tmp_lines; RESIGNAL; END;
  START TRANSACTION;
  SELECT source_reference INTO v_ref FROM ledger_entry WHERE ledger_entry_id = p_entry_id;
  IF v_ref IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: entry not found'; END IF;
  SELECT JSON_ARRAYAGG(JSON_OBJECT('account_id', ledger_account_id,
                                   IF(debit > 0, 'credit', 'debit'), IF(debit > 0, debit, credit)))
    INTO v_lines FROM ledger_entry_line WHERE ledger_entry_id = p_entry_id;
  CALL _post_lines('REVERSAL', 'LEDGER', v_ref, CONCAT('REVERSAL:', p_entry_id), p_reason, p_created_by,
                   p_entry_id, v_lines, o_entry_id);
  COMMIT;
END$$

-- Reserve merchant funds for a payout: Dr MERCHANT_AVAILABLE, Cr MERCHANT_RESERVED.
-- Fails with the no-overdraft check if the merchant can't cover it.
CREATE PROCEDURE place_hold(
  IN p_hold_reference VARCHAR(80), IN p_merchant_id INT UNSIGNED, IN p_currency CHAR(3),
  IN p_amount DECIMAL(15,2), IN p_expires_at DATETIME, IN p_created_by VARCHAR(64), OUT o_hold_id BIGINT UNSIGNED)
MODIFIES SQL DATA
BEGIN
  DECLARE v_avail, v_resv INT UNSIGNED;
  DECLARE v_entry BIGINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; DROP TEMPORARY TABLE IF EXISTS tmp_lines; RESIGNAL; END;
  START TRANSACTION;
  SET o_hold_id = (SELECT ledger_hold_id FROM ledger_hold WHERE hold_reference = p_hold_reference);
  IF o_hold_id IS NULL THEN
    SELECT MAX(IF(account_type = 'MERCHANT_AVAILABLE', ledger_account_id, NULL)),
           MAX(IF(account_type = 'MERCHANT_RESERVED',  ledger_account_id, NULL))
      INTO v_avail, v_resv
      FROM ledger_account WHERE owner_type = 'MERCHANT' AND owner_id = p_merchant_id AND currency_code = p_currency;
    IF v_avail IS NULL OR v_resv IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: merchant has no ledger accounts in this currency';
    END IF;
    CALL _post_lines('PAYOUT_RESERVE', 'PAYOUT', p_hold_reference, CONCAT('RESERVE:', p_hold_reference),
                     'Reserve funds for payout', p_created_by, NULL,
                     JSON_ARRAY(JSON_OBJECT('account_id', v_avail, 'debit', p_amount),
                                JSON_OBJECT('account_id', v_resv,  'credit', p_amount)), v_entry);
    INSERT INTO ledger_hold (hold_reference, merchant_id, available_account_id, reserved_account_id,
                             currency_code, amount, reserve_entry_id, expires_at)
    VALUES (p_hold_reference, p_merchant_id, v_avail, v_resv, p_currency, p_amount, v_entry, p_expires_at);
    SET o_hold_id = LAST_INSERT_ID();
  END IF;
  COMMIT;
END$$

-- Payout succeeded: money leaves the float, our fee is recognised.
--   Dr MERCHANT_RESERVED (hold amount) / Cr PAYOUT_FLOAT (amount sent) / Cr FEE_REVENUE (merchant fee)
--   plus, if the provider charged us: Dr PROVIDER_FEE_EXPENSE / Cr PAYOUT_FLOAT
CREATE PROCEDURE capture_hold(
  IN p_hold_reference VARCHAR(80), IN p_float_account_id INT UNSIGNED,
  IN p_amount_sent DECIMAL(15,2), IN p_provider_fee DECIMAL(15,2), IN p_created_by VARCHAR(64),
  OUT o_entry_id BIGINT UNSIGNED)
MODIFIES SQL DATA
BEGIN
  DECLARE v_hold_id BIGINT UNSIGNED;
  DECLARE v_status VARCHAR(10);
  DECLARE v_amount DECIMAL(15,2);
  DECLARE v_resv INT UNSIGNED;
  DECLARE v_currency CHAR(3);
  DECLARE v_fee_acct, v_exp_acct INT UNSIGNED;
  DECLARE v_lines JSON;
  DECLARE v_fee_entry BIGINT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; DROP TEMPORARY TABLE IF EXISTS tmp_lines; RESIGNAL; END;
  START TRANSACTION;
  SELECT ledger_hold_id, status, amount, reserved_account_id, currency_code
    INTO v_hold_id, v_status, v_amount, v_resv, v_currency
    FROM ledger_hold WHERE hold_reference = p_hold_reference FOR UPDATE;
  IF v_hold_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: hold not found'; END IF;

  IF v_status = 'CAPTURED' THEN
    SELECT closing_entry_id INTO o_entry_id FROM ledger_hold WHERE ledger_hold_id = v_hold_id;   -- idempotent replay
  ELSEIF v_status = 'RELEASED' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: hold already released';
  ELSE
    IF p_amount_sent <= 0 OR p_amount_sent > v_amount THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: amount sent must be > 0 and <= hold amount';
    END IF;
    SET v_fee_acct = (SELECT ledger_account_id FROM ledger_account
                       WHERE account_type = 'FEE_REVENUE' AND owner_type = 'PLATFORM' AND currency_code = v_currency);
    SET v_lines = JSON_ARRAY(JSON_OBJECT('account_id', v_resv, 'debit', v_amount),
                             JSON_OBJECT('account_id', p_float_account_id, 'credit', p_amount_sent));
    IF v_amount > p_amount_sent THEN
      SET v_lines = JSON_ARRAY_APPEND(v_lines, '$', JSON_OBJECT('account_id', v_fee_acct, 'credit', v_amount - p_amount_sent));
    END IF;
    CALL _post_lines('PAYOUT_CAPTURE', 'PAYOUT', p_hold_reference, CONCAT('CAPTURE:', p_hold_reference),
                     'Payout completed', p_created_by, NULL, v_lines, o_entry_id);
    IF IFNULL(p_provider_fee, 0) > 0 THEN
      SET v_exp_acct = (SELECT ledger_account_id FROM ledger_account
                         WHERE account_type = 'PROVIDER_FEE_EXPENSE' AND owner_type = 'PLATFORM' AND currency_code = v_currency);
      CALL _post_lines('PAYOUT_PROVIDER_FEE', 'PAYOUT', p_hold_reference, CONCAT('PROVIDER_FEE:', p_hold_reference),
                       'Provider charge on payout', p_created_by, NULL,
                       JSON_ARRAY(JSON_OBJECT('account_id', v_exp_acct, 'debit', p_provider_fee),
                                  JSON_OBJECT('account_id', p_float_account_id, 'credit', p_provider_fee)), v_fee_entry);
    END IF;
    UPDATE ledger_hold SET status = 'CAPTURED', closing_entry_id = o_entry_id, closed_at = NOW(3)
     WHERE ledger_hold_id = v_hold_id;
  END IF;
  COMMIT;
END$$

-- Payout failed definitively: give the funds back. Dr MERCHANT_RESERVED / Cr MERCHANT_AVAILABLE
CREATE PROCEDURE release_hold(
  IN p_hold_reference VARCHAR(80), IN p_created_by VARCHAR(64), OUT o_entry_id BIGINT UNSIGNED)
MODIFIES SQL DATA
BEGIN
  DECLARE v_hold_id BIGINT UNSIGNED;
  DECLARE v_status VARCHAR(10);
  DECLARE v_amount DECIMAL(15,2);
  DECLARE v_avail, v_resv INT UNSIGNED;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; DROP TEMPORARY TABLE IF EXISTS tmp_lines; RESIGNAL; END;
  START TRANSACTION;
  SELECT ledger_hold_id, status, amount, available_account_id, reserved_account_id
    INTO v_hold_id, v_status, v_amount, v_avail, v_resv
    FROM ledger_hold WHERE hold_reference = p_hold_reference FOR UPDATE;
  IF v_hold_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: hold not found'; END IF;
  IF v_status = 'RELEASED' THEN
    SELECT closing_entry_id INTO o_entry_id FROM ledger_hold WHERE ledger_hold_id = v_hold_id;
  ELSEIF v_status = 'CAPTURED' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER: hold already captured; use a PAYOUT_RETURNED entry';
  ELSE
    CALL _post_lines('PAYOUT_RELEASE', 'PAYOUT', p_hold_reference, CONCAT('RELEASE:', p_hold_reference),
                     'Payout failed, funds released', p_created_by, NULL,
                     JSON_ARRAY(JSON_OBJECT('account_id', v_resv,  'debit', v_amount),
                                JSON_OBJECT('account_id', v_avail, 'credit', v_amount)), o_entry_id);
    UPDATE ledger_hold SET status = 'RELEASED', closing_entry_id = o_entry_id, closed_at = NOW(3)
     WHERE ledger_hold_id = v_hold_id;
  END IF;
  COMMIT;
END$$

DELIMITER ;

-- -----------------------------------------------------------------------------
-- Control views (each should return zero rows / equal totals)
-- -----------------------------------------------------------------------------
CREATE VIEW v_unbalanced_ledger_entry AS
SELECT ledger_entry_id, SUM(debit) AS total_debit, SUM(credit) AS total_credit
  FROM ledger_entry_line GROUP BY ledger_entry_id HAVING SUM(debit) <> SUM(credit);

-- Stored balance vs balance recomputed from lines
CREATE VIEW v_balance_drift AS
SELECT a.ledger_account_id, a.account_type, a.balance AS stored_balance,
       IFNULL(SUM(IF(a.normal_side = 'DEBIT', l.debit - l.credit, l.credit - l.debit)), 0) AS computed_balance
  FROM ledger_account a LEFT JOIN ledger_entry_line l ON l.ledger_account_id = a.ledger_account_id
 GROUP BY a.ledger_account_id, a.account_type, a.balance, a.normal_side
HAVING stored_balance <> computed_balance;

-- Per currency: debit-normal balances must equal credit-normal balances
CREATE VIEW v_trial_balance AS
SELECT currency_code,
       SUM(IF(normal_side = 'DEBIT',  balance, 0)) AS debit_balances,
       SUM(IF(normal_side = 'CREDIT', balance, 0)) AS credit_balances
  FROM ledger_account GROUP BY currency_code;

CREATE VIEW v_merchant_balance AS
SELECT owner_id AS merchant_id, currency_code,
       SUM(IF(account_type = 'MERCHANT_AVAILABLE', balance, 0)) AS available,
       SUM(IF(account_type = 'MERCHANT_RESERVED',  balance, 0)) AS reserved
  FROM ledger_account WHERE owner_type = 'MERCHANT'
 GROUP BY owner_id, currency_code;
