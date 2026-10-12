-- =============================================================================
-- CREAW Kenya — MERL Platform
-- Migration: VAWG mediation and court sessions as separate, fully recorded tracks
-- MySQL 8.0+ (InnoDB) · applies on top of merl-database-schema-mysql.sql
-- =============================================================================
--
-- WHAT THIS ADDS
-- --------------
-- VAWG now tracks three things separately: mediation, court cases and counselling
-- (counselling_session is unchanged).
--
-- 1. `mediation_case`: a dispute taken into mediation for a survivor, opened like a
--    legal case. It ends resolved (with the agreement), unresolved, withdrawn, or
--    escalated into a legal case.
-- 2. `mediation_session`: one mediation sitting, numbered within its mediation.
-- 3. `court_session`: one court sitting of a legal case (plea, mention, hearing,
--    judgment), numbered within its case.
-- 4. Two permission codes, MEDIATION_VIEW and MEDIATION_EDIT, granted to every role
--    that already holds CASE_VIEW / CASE_EDIT.
-- 5. The `legal_case.court_status` comment now lists the values the portal uses.
--
-- legal_case gets no new columns. These existing columns become summaries the
-- server keeps up to date; clients no longer write them:
--   court_status        from the latest court session (plea → plea_taken,
--                       mention → mention, hearing → in_hearing, a delivered
--                       judgment → judgment_delivered, an undelivered judgment →
--                       in_hearing); `closed` is set only by closing the case
--   next_court_date     the latest court session's next_session_date
--   ruling_date         the date of the session that delivered judgment
--   mediation_attempted / mediation_outcome
--                       TRUE / 'unresolved' when a mediation escalated into the case
-- "Latest" means the newest session_date, then the highest session_no.
--
-- RULES THE APPLICATION ENFORCES (not database rules)
-- ---------------------------------------------------
-- - session_no is assigned by the server: the next number in its mediation or
--   case, counting removed sessions, so numbers are never reused.
-- - An adjourned session needs an adjournment_reason; others must not have one.
--   next_session_date is on or after session_date.
-- - judgment_delivered only on a judgment session; no new court session after a
--   delivered judgment. Nothing is logged on a closed mediation or legal case.
-- - mediation_case: outcome and closed_date are set together; `resolved` needs
--   agreement_terms and only `resolved` may have them; `escalated` is set only by
--   opening a legal case from the mediation, which also sets
--   escalated_to_legal_case_id and closed_date (= the case's opened_date). The
--   case must be for the same enrollment and open on or after the mediation.
-- - Escalating needs MEDIATION_EDIT and CASE_EDIT. Closing a legal case needs
--   CASE_CLOSE.
-- - Sensitive fields: mediation_case.respondent_name and agreement_terms, and
--   every session's notes.
--
-- HOW TO RUN
-- ----------
-- Run sections 1–3 once, in order. MySQL commits DDL implicitly, so back up first.
-- Section 3 can be re-run safely. Existing legal cases are left as they are: no
-- mediation cases or sessions are invented from their summary columns. Section 4
-- reverses the migration.
-- =============================================================================


-- =============================================================================
-- SECTION 1 — New tables
-- =============================================================================

-- WHAT IT IS: one dispute taken into mediation for a VAWG survivor — for example
-- custody and maintenance, or an IPV case routed to mediation first. Mediation can
-- happen with or without a legal case; when it fails, the officer opens a legal
-- case from it and the mediation closes as escalated.
CREATE TABLE mediation_case (
  id                         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at                 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status                     VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description         VARCHAR(255) NULL,
  is_deleted                 BOOLEAN NOT NULL DEFAULT FALSE,
  enrollment_id              INT UNSIGNED NOT NULL COMMENT 'the survivor''s VAWG enrollment',
  case_type_id               INT UNSIGNED NOT NULL COMMENT 'the dispute, using the same categories as legal cases',
  opened_date                DATE NOT NULL,
  mediator                   VARCHAR(160) NULL COMMENT 'the usual mediator: CREAW staff, a chief or a community elder',
  respondent_name            VARCHAR(160) NULL COMMENT 'sensitive field — the other party',
  outcome                    VARCHAR(20) NULL COMMENT 'resolved · unresolved · escalated · withdrawn; NULL while the mediation is open',
  agreement_terms            TEXT NULL COMMENT 'sensitive field — what the parties agreed; required when outcome = resolved (application-enforced)',
  escalated_to_legal_case_id INT UNSIGNED NULL COMMENT 'the legal case opened when mediation failed; set only when outcome = escalated',
  closed_date                DATE NULL COMMENT 'set together with outcome',
  CONSTRAINT fk_mediation_case_enrollment FOREIGN KEY (enrollment_id) REFERENCES enrollment(id) ON DELETE CASCADE,
  CONSTRAINT fk_mediation_case_type       FOREIGN KEY (case_type_id) REFERENCES case_type(id) ON DELETE CASCADE,
  CONSTRAINT fk_mediation_case_escalated  FOREIGN KEY (escalated_to_legal_case_id) REFERENCES legal_case(id) ON DELETE CASCADE,
  CONSTRAINT ck_mediation_case_outcome    CHECK (outcome IS NULL OR outcome IN ('resolved', 'unresolved', 'escalated', 'withdrawn')),
  KEY ix_mediation_case_enrollment (enrollment_id),
  KEY ix_mediation_case_type (case_type_id),
  KEY ix_mediation_case_escalated (escalated_to_legal_case_id),
  KEY ix_mediation_case_open (closed_date, opened_date)
) ENGINE=InnoDB COMMENT='One VAWG dispute in mediation, from opening to agreement, failure, withdrawal or escalation to a legal case.';

-- WHAT IT IS: one mediation sitting — when it happened, whether it went ahead or
-- was adjourned (and why), the next date set, where, and who was there.
CREATE TABLE mediation_session (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  mediation_case_id  INT UNSIGNED NOT NULL,
  session_no         INT NOT NULL COMMENT 'this mediation''s 1st, 2nd, 3rd... session; assigned by the server',
  session_date       DATE NOT NULL,
  outcome            VARCHAR(20) NOT NULL COMMENT 'held · adjourned',
  adjournment_reason VARCHAR(255) NULL COMMENT 'required when adjourned, e.g. respondent did not attend',
  next_session_date  DATE NULL COMMENT 'the next sitting the mediator set',
  venue              VARCHAR(160) NULL COMMENT 'e.g. CREAW office, chief''s office, police gender desk',
  mediator           VARCHAR(160) NULL,
  attended_by        VARCHAR(160) NULL COMMENT 'CREAW officer present',
  respondent_present BOOLEAN NULL,
  notes              TEXT NULL COMMENT 'sensitive field',
  CONSTRAINT fk_mediation_session_case FOREIGN KEY (mediation_case_id) REFERENCES mediation_case(id) ON DELETE CASCADE,
  CONSTRAINT ck_mediation_session_outcome CHECK (outcome IN ('held', 'adjourned')),
  UNIQUE KEY ux_mediation_session_no (mediation_case_id, session_no),
  KEY ix_mediation_session_date (mediation_case_id, session_date)
) ENGINE=InnoDB COMMENT='One mediation sitting of a mediation_case, numbered within it.';

-- WHAT IT IS: one court sitting of a legal case — plea, mention, hearing or
-- judgment — with what happened, any adjournment and its reason, and the next
-- date the court set. The case's court status follows the latest one.
CREATE TABLE court_session (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  legal_case_id      INT UNSIGNED NOT NULL,
  session_no         INT NOT NULL COMMENT 'this case''s 1st, 2nd, 3rd... sitting; assigned by the server',
  session_type       VARCHAR(20) NOT NULL COMMENT 'plea · mention · hearing · judgment',
  session_date       DATE NOT NULL,
  outcome            VARCHAR(30) NOT NULL COMMENT 'held · adjourned · judgment_delivered (judgment sessions only)',
  adjournment_reason VARCHAR(255) NULL COMMENT 'required when adjourned, e.g. accused absent, witness unavailable',
  next_session_date  DATE NULL COMMENT 'the next sitting the court set',
  court_name         VARCHAR(160) NULL,
  presiding_officer  VARCHAR(160) NULL COMMENT 'magistrate or judge',
  attended_by        VARCHAR(160) NULL COMMENT 'CREAW officer or advocate present',
  accused_present    BOOLEAN NULL,
  notes              TEXT NULL COMMENT 'sensitive field',
  CONSTRAINT fk_court_session_case FOREIGN KEY (legal_case_id) REFERENCES legal_case(id) ON DELETE CASCADE,
  CONSTRAINT ck_court_session_type CHECK (session_type IN ('plea', 'mention', 'hearing', 'judgment')),
  CONSTRAINT ck_court_session_outcome CHECK (
    outcome IN ('held', 'adjourned')
    OR (outcome = 'judgment_delivered' AND session_type = 'judgment')
  ),
  UNIQUE KEY ux_court_session_no (legal_case_id, session_no),
  KEY ix_court_session_date (legal_case_id, session_date)
) ENGINE=InnoDB COMMENT='One court sitting of a legal_case, numbered within it; the case''s court status follows the latest.';


-- =============================================================================
-- SECTION 2 — legal_case.court_status comment
-- =============================================================================
-- The column is unchanged (VARCHAR(20) NULL); only its documented values change.

ALTER TABLE legal_case
  MODIFY COLUMN court_status VARCHAR(20) NULL
    COMMENT 'police_investigation · mediation (older cases only) · plea_taken · mention · in_hearing · judgment_delivered · closed — maintained by the server from court_session; only police_investigation (on opening) and closed (on closing) are set directly';


-- =============================================================================
-- SECTION 3 — Mediation permissions (safe to re-run)
-- =============================================================================

INSERT INTO permission (code, module, name, description)
SELECT p.code, 'VAWG', p.name, p.description
FROM (
            SELECT 'MEDIATION_VIEW' AS code, 'View mediation' AS name,
                   'View VAWG mediation cases and their sessions.' AS description
  UNION ALL SELECT 'MEDIATION_EDIT', 'Manage mediation',
                   'Open, edit and close VAWG mediation cases, and log, correct and remove their sessions.'
) AS p
WHERE NOT EXISTS (SELECT 1 FROM permission existing WHERE existing.code = p.code);

-- Starting grants: whoever can view or edit legal cases can view or edit mediation,
-- in the same scope. Administrators adjust this in Admin → Permissions.
INSERT INTO role_permission (role_id, permission_id)
SELECT DISTINCT rp.role_id, mediation.id
FROM role_permission rp
JOIN permission existing ON existing.id = rp.permission_id AND existing.is_deleted = FALSE
JOIN permission mediation
  ON mediation.code = CASE existing.code
                        WHEN 'CASE_VIEW' THEN 'MEDIATION_VIEW'
                        WHEN 'CASE_EDIT' THEN 'MEDIATION_EDIT'
                      END
WHERE rp.is_deleted = FALSE
  AND existing.code IN ('CASE_VIEW', 'CASE_EDIT')
  AND NOT EXISTS (
    SELECT 1 FROM role_permission already
    WHERE already.role_id = rp.role_id AND already.permission_id = mediation.id
  );


-- =============================================================================
-- SECTION 4 — Rollback (run only to undo this migration)
-- =============================================================================
-- DELETE rp FROM role_permission rp
-- JOIN permission p ON p.id = rp.permission_id
-- WHERE p.code IN ('MEDIATION_VIEW', 'MEDIATION_EDIT');
--
-- DELETE FROM permission WHERE code IN ('MEDIATION_VIEW', 'MEDIATION_EDIT');
--
-- ALTER TABLE legal_case
--   MODIFY COLUMN court_status VARCHAR(20) NULL
--     COMMENT 'not_filed · awaiting_hearing · in_hearing · ruled · closed';
--
-- DROP TABLE court_session;
-- DROP TABLE mediation_session;
-- DROP TABLE mediation_case;
