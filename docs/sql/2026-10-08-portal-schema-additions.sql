-- =============================================================================
-- CREAW Kenya — MERL Platform
-- Migration: columns the portal already uses that the schema is missing
-- MySQL 8.0+ (InnoDB) · applies on top of merl-database-schema-mysql.sql
-- =============================================================================
--
-- WHAT THIS ADDS
-- --------------
-- 1. counselling_session.counsellor_user_id: lets a CREAW staff counsellor,
--    not only an external one, be recorded as delivering a session.
-- 2. Six case-file columns on legal_case: court name, assigned officer, next
--    court date, court file number, OB number and counsellor.
-- 3. referral.source_training_enrollment_id: the Skilling trainee record
--    whose grant recommendation created a Skilling → WEE referral.
--
-- These match docs/api-contract.md (Data models) and the portal's mock API.
-- Run it after 2026-10-08-activity-topic.sql. The two are independent, so
-- the order is only for tidiness.
--
-- RULES THE APPLICATION ENFORCES (not database rules)
-- ---------------------------------------------------
-- - counselling_session: at most one of counsellor_user_id and
--   counsellor_provider_id is set. A newly linked staff counsellor must be an
--   active user holding the Counsellor role.
-- - referral.source_training_enrollment_id is set only by the
--   grant-recommendation flow, never by API clients. Setting
--   training_enrollment.recommended_for_grant creates a NEW Skilling → WEE
--   referral that points back here. Unsetting it withdraws that referral
--   while it is still NEW.
--
-- HOW TO RUN
-- ----------
-- Run sections 1–3 once. Each statement is a single ALTER, and MySQL commits
-- DDL implicitly, so back up first. Section 4 reverses the migration.
-- =============================================================================


-- =============================================================================
-- SECTION 1 — counselling_session: staff counsellor
-- =============================================================================

ALTER TABLE counselling_session
  ADD COLUMN counsellor_user_id INT UNSIGNED NULL
    COMMENT 'set when the counsellor is CREAW staff — at most one of counsellor_user_id/counsellor_provider_id should be set (application-enforced, not a database rule)'
    AFTER counsellor_provider_id,
  ADD CONSTRAINT fk_counselling_counsellor_user FOREIGN KEY (counsellor_user_id) REFERENCES user(id) ON DELETE CASCADE,
  ADD KEY ix_counselling_counsellor_user (counsellor_user_id);


-- =============================================================================
-- SECTION 2 — legal_case: case-file details
-- =============================================================================

ALTER TABLE legal_case
  ADD COLUMN court_name        VARCHAR(160) NULL COMMENT 'court handling the case, e.g. Kibera Law Courts'                AFTER case_type_id,
  ADD COLUMN assigned_officer  VARCHAR(160) NULL COMMENT 'CREAW officer following the case, as free text'                 AFTER court_name,
  ADD COLUMN next_court_date   DATE NULL         COMMENT 'next scheduled hearing or mention'                                AFTER assigned_officer,
  ADD COLUMN court_file_number VARCHAR(80)  NULL COMMENT 'sensitive field — the court''s case file number'                AFTER next_court_date,
  ADD COLUMN ob_number         VARCHAR(80)  NULL COMMENT 'sensitive field — police Occurrence Book number for the report' AFTER court_file_number,
  ADD COLUMN counsellor        VARCHAR(160) NULL COMMENT 'counsellor supporting the survivor through the case, as free text' AFTER ob_number,
  ADD KEY ix_legal_case_next_court_date (next_court_date);


-- =============================================================================
-- SECTION 3 — referral: Skilling grant recommendation source
-- =============================================================================

ALTER TABLE referral
  ADD COLUMN source_training_enrollment_id INT UNSIGNED NULL
    COMMENT 'set by the grant-recommendation flow: the trainee record whose recommended_for_grant created this Skilling → WEE referral'
    AFTER to_partner_institution_id,
  ADD CONSTRAINT fk_referral_source_training FOREIGN KEY (source_training_enrollment_id) REFERENCES training_enrollment(id) ON DELETE CASCADE,
  ADD KEY ix_referral_source_training (source_training_enrollment_id);


-- =============================================================================
-- SECTION 4 — Rollback (run only to undo this migration)
-- =============================================================================
-- ALTER TABLE referral
--   DROP FOREIGN KEY fk_referral_source_training,
--   DROP KEY ix_referral_source_training,
--   DROP COLUMN source_training_enrollment_id;
--
-- ALTER TABLE legal_case
--   DROP KEY ix_legal_case_next_court_date,
--   DROP COLUMN counsellor,
--   DROP COLUMN ob_number,
--   DROP COLUMN court_file_number,
--   DROP COLUMN next_court_date,
--   DROP COLUMN assigned_officer,
--   DROP COLUMN court_name;
--
-- ALTER TABLE counselling_session
--   DROP FOREIGN KEY fk_counselling_counsellor_user,
--   DROP KEY ix_counselling_counsellor_user,
--   DROP COLUMN counsellor_user_id;
