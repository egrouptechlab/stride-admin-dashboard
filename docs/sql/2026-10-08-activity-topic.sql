-- =============================================================================
-- CREAW Kenya — MERL Platform
-- Migration: planned curriculum topics for group activities (SRHR & Skilling)
-- MySQL 8.0+ (InnoDB) · applies on top of merl-database-schema-mysql.sql
-- =============================================================================
--
-- WHAT THIS ADDS
-- --------------
-- 1. A new lookup table, `activity_topic`: the planned curriculum for each
--    activity type, in order. For example, Skilling's "Life Skills Session" covers
--    Workplace conduct, then Budgeting, then Communication.
-- 2. A new nullable column, `activity_session.activity_topic_id`, which links
--    a session to the planned topic it delivered.
--
-- RULES THE APPLICATION ENFORCES (not database rules)
-- ---------------------------------------------------
-- - A session's topic must belong to the session's own activity type:
--   activity_topic.activity_type_id = activity_session.activity_type_id.
-- - The free-text `activity_session.topic` column stays. Older sessions and
--   sessions that don't fit the plan ("Other") use it, with
--   activity_topic_id left NULL.
-- - A session counts towards curriculum coverage only when activity_topic_id
--   is set.
-- - The topic shown for a session is the planned topic's name, falling back
--   to the free-text `topic`, then to "Session #<id>".
-- - Topics are retired with status/is_deleted like every other lookup, never
--   hard-deleted, so past sessions keep showing their topic's name.
--
-- HOW TO RUN
-- ----------
-- Run sections 1 and 2 once, in order. MySQL commits DDL implicitly, so
-- back up first. Section 3 is sample data for development and staging
-- databases loaded from the seed in merl-database-schema-mysql.sql. Do not
-- run it in production unless the programme team has confirmed the topics.
-- Section 4 reverses the migration.
-- =============================================================================


-- =============================================================================
-- SECTION 1 — New table: activity_topic
-- =============================================================================

-- WHAT IT IS: the planned curriculum for one activity type, as an ordered
-- list of topics. M&E staff use it to see which topics a pillar has
-- covered in a period, and how many sessions and people each one reached.
-- It is managed under Admin → Lookups → Activity topics.
CREATE TABLE activity_topic (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  activity_type_id   INT UNSIGNED NOT NULL,
  name               VARCHAR(160) NOT NULL COMMENT 'e.g. Savings cycle, Menstrual health, Workplace conduct',
  description        TEXT,
  sequence_no        INT NOT NULL COMMENT 'position in the planned curriculum order, starting at 1',
  CONSTRAINT fk_activity_topic_type FOREIGN KEY (activity_type_id) REFERENCES activity_type_definition(id) ON DELETE CASCADE,
  CONSTRAINT ck_activity_topic_sequence CHECK (sequence_no >= 1),
  UNIQUE KEY ux_activity_topic_type_name (activity_type_id, name),
  KEY ix_activity_topic_type (activity_type_id)
) ENGINE=InnoDB COMMENT='Planned curriculum topics for one activity type, in delivery order.';


-- =============================================================================
-- SECTION 2 — New column: activity_session.activity_topic_id
-- =============================================================================

ALTER TABLE activity_session
  ADD COLUMN activity_topic_id INT UNSIGNED NULL
    COMMENT 'the planned topic this session delivered; NULL for older or off-plan sessions, which use the free-text topic column — must belong to this session''s activity type (application-enforced)'
    AFTER activity_type_id,
  ADD CONSTRAINT fk_group_session_topic FOREIGN KEY (activity_topic_id) REFERENCES activity_topic(id) ON DELETE CASCADE,
  ADD KEY ix_group_session_topic (activity_topic_id);


-- =============================================================================
-- SECTION 3 — Sample data (development and staging only)
-- =============================================================================
-- Topics are matched to activity types by name, not id, so they load into any
-- database that has the seeded activity types.

INSERT INTO activity_topic (activity_type_id, name, sequence_no)
SELECT t.id, topic.name, topic.sequence_no
FROM activity_type_definition t
JOIN (
            SELECT 'YSLA'                AS type_name, 'Savings cycle'          AS name, 1 AS sequence_no
  UNION ALL SELECT 'YSLA',                'Loan rules & repayment',          2
  UNION ALL SELECT 'YSLA',                'Group governance',                3
  UNION ALL SELECT 'YSLA',                'Share-out',                       4
  UNION ALL SELECT 'Mentorship',          'Goal setting',                    1
  UNION ALL SELECT 'Mentorship',          'Self-esteem',                     2
  UNION ALL SELECT 'Mentorship',          'Healthy relationships',           3
  UNION ALL SELECT 'Male Engagement',     'Positive masculinity',            1
  UNION ALL SELECT 'Male Engagement',     'GBV prevention',                  2
  UNION ALL SELECT 'Male Engagement',     'Consent',                         3
  UNION ALL SELECT 'Health Talk',         'Menstrual health',                1
  UNION ALL SELECT 'Health Talk',         'Contraception',                   2
  UNION ALL SELECT 'Health Talk',         'HIV & STIs',                      3
  UNION ALL SELECT 'Health Talk',         'Consent & GBV',                   4
  UNION ALL SELECT 'Life Skills Session', 'Workplace conduct',               1
  UNION ALL SELECT 'Life Skills Session', 'Budgeting',                       2
  UNION ALL SELECT 'Life Skills Session', 'Communication',                   3
) AS topic ON topic.type_name = t.name
WHERE t.is_deleted = FALSE;

-- Link the two seeded sessions to their planned topics. Their free-text
-- topics stay as they are.
UPDATE activity_session s
JOIN activity_topic tp
  ON tp.activity_type_id = s.activity_type_id
 AND tp.name = 'Savings cycle'
SET s.activity_topic_id = tp.id
WHERE s.id = 1;

UPDATE activity_session s
JOIN activity_topic tp
  ON tp.activity_type_id = s.activity_type_id
 AND tp.name = 'Workplace conduct'
SET s.activity_topic_id = tp.id
WHERE s.id = 2;


-- =============================================================================
-- SECTION 4 — Rollback (run only to undo this migration)
-- =============================================================================
-- ALTER TABLE activity_session
--   DROP FOREIGN KEY fk_group_session_topic,
--   DROP KEY ix_group_session_topic,
--   DROP COLUMN activity_topic_id;
--
-- DROP TABLE activity_topic;
