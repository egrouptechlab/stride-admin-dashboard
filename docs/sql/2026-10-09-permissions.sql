-- =============================================================================
-- CREAW Kenya — MERL Platform
-- Migration: permission codes the portal checks that the catalogue is missing
-- MySQL 8.0+ (InnoDB) · applies on top of merl-database-schema-mysql.sql
-- =============================================================================
--
-- WHAT THIS CHANGES
-- -----------------
-- 1. Adds six rows to `permission`. The portal already checks these codes, but
--    the catalogue doesn't contain them, so today nobody, System
--    Administrator included, can:
--      PROVIDER_MANAGE            open Admin → External providers
--      LOOKUP_MANAGE              edit lookup tables (Admin → Lookups, donors)
--      PARTICIPANT_RECORD_MANAGE  correct a participant's identity details
--      SENSITIVE_REVEAL           reveal masked fields (ID numbers, notes…)
--      FIELD_SUBMISSION_VIEW      open the field-submission queue
--      FIELD_SUBMISSION_REVIEW    approve or flag field submissions
-- 2. Grants them through `role_permission` to the roles below, matching
--    roles and permissions by code, not id.
-- 3. Makes "one grant per user, role and pillar" hold for platform-wide
--    grants too. MySQL treats NULLs as distinct in a UNIQUE key, so today
--    the same all-pillars role can be given to a user twice. (This is the
--    "All-pillar role duplicates" open question in docs/api-contract.md.)
--
-- No table structure changes in sections 1 and 2; they are data only.
--
-- WHO GETS WHAT (section 2)
-- -------------------------
--   SYSTEM_ADMIN  all six. Its rows in role_permission are explicit, so new
--                 permissions are not inherited automatically.
--   PILLAR_LEAD   SENSITIVE_REVEAL, FIELD_SUBMISSION_VIEW, FIELD_SUBMISSION_REVIEW
--   M_E_OFFICER   FIELD_SUBMISSION_VIEW, FIELD_SUBMISSION_REVIEW
--   COUNSELLOR    SENSITIVE_REVEAL
-- The admin-only codes (providers, lookups, identity corrections) stay with
-- System Administrator. Adjust later in Admin → Permissions; these are a
-- starting point, matching the portal's demo data.
--
-- HOW TO RUN
-- ----------
-- Section 0 creates the four access-control tables if they don't exist yet.
-- They are copied from merl-database-schema-mysql.sql, so on a database built
-- from that file it changes nothing. It needs the `user` and `pillar` tables.
-- Sections 0–2 can be re-run safely: existing tables and rows are skipped.
-- Before section 3, run the duplicate check; it must return no rows. Section 4
-- reverses sections 1–3 (it leaves the tables in place).
-- =============================================================================


-- =============================================================================
-- SECTION 0 — Access-control tables
-- =============================================================================
-- A user's rights are worked out by following
--   user → user_role → role → role_permission → permission,
-- where user_role.pillar_id limits a role to one pillar (NULL means all
-- pillars).

-- WHAT IT IS: the catalogue of job-function roles, such as "Case Officer" or
-- "Grants & Finance Officer". Kept as data, so a new role needs no code change.
CREATE TABLE IF NOT EXISTS role (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  code               VARCHAR(40) NOT NULL UNIQUE,
  name               VARCHAR(120) NOT NULL,
  description        TEXT,
  is_system_role     BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'TRUE for built-in roles like SYSTEM_ADMIN that should not be editable or deletable through the portal'
) ENGINE=InnoDB COMMENT='Catalogue of job-function roles (Case Officer, Counsellor, Grants Officer...) — data, not a fixed list, so new ones can be added without a code change.';

-- WHAT IT IS: one user holding one role, either in a single pillar or, with
-- pillar_id left blank, across the whole platform.
CREATE TABLE IF NOT EXISTS user_role (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  user_id            INT UNSIGNED NOT NULL,
  role_id            INT UNSIGNED NOT NULL,
  pillar_id          INT UNSIGNED NULL COMMENT 'leave blank for a platform-wide grant; set it to limit this role to one pillar',
  CONSTRAINT fk_user_role_user   FOREIGN KEY (user_id) REFERENCES user(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_role_role   FOREIGN KEY (role_id) REFERENCES role(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_role_pillar FOREIGN KEY (pillar_id) REFERENCES pillar(id) ON DELETE CASCADE,
  UNIQUE KEY ux_user_role_grant (user_id, role_id, pillar_id),
  KEY ix_user_role_role (role_id),
  KEY ix_user_role_pillar (pillar_id),
  KEY ix_user_role_active_lookup (user_id, pillar_id) COMMENT 'speeds up the single most common permission check: "does this user have any role covering this pillar?"'
) ENGINE=InnoDB COMMENT='The actual access-control grant: one user, one role, optionally scoped to one pillar. This table decides who can see or do what — not the user table itself.';

-- WHAT IT IS: the catalogue of fine-grained actions the portal and mobile app
-- check, such as CASE_EDIT or GRANT_APPLICATION_APPROVE.
CREATE TABLE IF NOT EXISTS permission (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  code               VARCHAR(60) NOT NULL UNIQUE COMMENT 'a short machine-friendly code the application checks against, e.g. CASE_EDIT, GRANT_APPLICATION_APPROVE',
  module             VARCHAR(40) NOT NULL COMMENT 'which area of the platform this permission belongs to — groups the catalogue for display in the Admin Console, e.g. VAWG, GRANTS, ADMIN, REPORTING',
  name               VARCHAR(160) NOT NULL COMMENT 'human-readable name shown in the Admin Console, e.g. "Approve grant application"',
  description        TEXT
) ENGINE=InnoDB COMMENT='Catalogue of individual, fine-grained actions the portal/mobile app can gate — data, not a fixed list, so a new permission can be added without a code change. role_permission below is what actually grants one of these to a role.';

-- WHAT IT IS: one permission granted to one role.
CREATE TABLE IF NOT EXISTS role_permission (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  status             VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  status_description VARCHAR(255) NULL,
  is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
  role_id            INT UNSIGNED NOT NULL,
  permission_id      INT UNSIGNED NOT NULL,
  CONSTRAINT fk_role_permission_role       FOREIGN KEY (role_id) REFERENCES role(id) ON DELETE CASCADE,
  CONSTRAINT fk_role_permission_permission FOREIGN KEY (permission_id) REFERENCES permission(id) ON DELETE CASCADE,
  UNIQUE KEY ux_role_permission (role_id, permission_id),
  KEY ix_role_permission_permission (permission_id)
) ENGINE=InnoDB COMMENT='One permission granted to one role. A user''s actual rights = every permission attached (via this table) to every role that user''s user_role rows give them.';


-- =============================================================================
-- SECTION 1 — New permission codes
-- =============================================================================

INSERT INTO permission (code, module, name, description)
SELECT p.code, p.module, p.name, p.description
FROM (
            SELECT 'PROVIDER_MANAGE' AS code, 'ADMIN' AS module, 'Manage external providers' AS name,
                   'Create, edit and deactivate external providers (counsellors, nurses, trainers, advocates, facilitators) and reveal their contact details.' AS description
  UNION ALL SELECT 'LOOKUP_MANAGE', 'ADMIN', 'Manage lookup tables',
                   'Add, edit and retire reference data: pillars, counties, wards, donors, case types, activity types and topics, and similar lists.'
  UNION ALL SELECT 'PARTICIPANT_RECORD_MANAGE', 'PARTICIPANT', 'Correct participant identity details',
                   'Edit identity fields set at registration: ID, date of birth, gender, ward, disability and refugee status.'
  UNION ALL SELECT 'SENSITIVE_REVEAL', 'GLOBAL', 'Reveal sensitive fields',
                   'Unmask sensitive fields (ID numbers, contact details, case and counselling notes). Every reveal is written to audit_logs.'
  UNION ALL SELECT 'FIELD_SUBMISSION_VIEW', 'GLOBAL', 'View field submissions',
                   'See stage events and records synced from the mobile app, with their review status, for the pillars the user holds this on.'
  UNION ALL SELECT 'FIELD_SUBMISSION_REVIEW', 'GLOBAL', 'Review field submissions',
                   'Approve (verify) or flag (dispute) a field submission from the mobile app.'
) AS p
WHERE NOT EXISTS (SELECT 1 FROM permission existing WHERE existing.code = p.code);


-- =============================================================================
-- SECTION 2 — Grant them to roles
-- =============================================================================

INSERT INTO role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM (
            SELECT 'SYSTEM_ADMIN' AS role_code, 'PROVIDER_MANAGE'         AS permission_code
  UNION ALL SELECT 'SYSTEM_ADMIN',            'LOOKUP_MANAGE'
  UNION ALL SELECT 'SYSTEM_ADMIN',            'PARTICIPANT_RECORD_MANAGE'
  UNION ALL SELECT 'SYSTEM_ADMIN',            'SENSITIVE_REVEAL'
  UNION ALL SELECT 'SYSTEM_ADMIN',            'FIELD_SUBMISSION_VIEW'
  UNION ALL SELECT 'SYSTEM_ADMIN',            'FIELD_SUBMISSION_REVIEW'
  UNION ALL SELECT 'PILLAR_LEAD',             'SENSITIVE_REVEAL'
  UNION ALL SELECT 'PILLAR_LEAD',             'FIELD_SUBMISSION_VIEW'
  UNION ALL SELECT 'PILLAR_LEAD',             'FIELD_SUBMISSION_REVIEW'
  UNION ALL SELECT 'M_E_OFFICER',             'FIELD_SUBMISSION_VIEW'
  UNION ALL SELECT 'M_E_OFFICER',             'FIELD_SUBMISSION_REVIEW'
  UNION ALL SELECT 'COUNSELLOR',              'SENSITIVE_REVEAL'
) AS g
JOIN role r       ON r.code = g.role_code       AND r.is_deleted = FALSE
JOIN permission p ON p.code = g.permission_code AND p.is_deleted = FALSE
WHERE NOT EXISTS (
  SELECT 1 FROM role_permission rp WHERE rp.role_id = r.id AND rp.permission_id = p.id
);


-- =============================================================================
-- SECTION 3 — One platform-wide grant per user and role
-- =============================================================================

-- Duplicate check: must return no rows before the ALTER below. If it does,
-- soft-delete or remove the extra user_role rows first.
SELECT user_id, role_id, COALESCE(pillar_id, 0) AS pillar_scope, COUNT(*) AS grants
FROM user_role
GROUP BY user_id, role_id, COALESCE(pillar_id, 0)
HAVING COUNT(*) > 1;

-- `pillar_scope` is pillar_id with NULL (all pillars) read as 0, so the
-- unique key compares platform-wide grants too. The application never writes
-- it; MySQL computes it from pillar_id. It must be VIRTUAL: MySQL rejects a
-- STORED generated column on pillar_id because pillar_id's foreign key uses
-- ON DELETE CASCADE.
ALTER TABLE user_role
  ADD COLUMN pillar_scope INT UNSIGNED
    AS (COALESCE(pillar_id, 0)) VIRTUAL
    COMMENT 'pillar_id with NULL (all pillars) as 0, so ux_user_role_grant also blocks duplicate platform-wide grants — generated, never written'
    AFTER pillar_id,
  DROP KEY ux_user_role_grant,
  ADD UNIQUE KEY ux_user_role_grant (user_id, role_id, pillar_scope);


-- =============================================================================
-- SECTION 4 — Rollback (run only to undo this migration)
-- =============================================================================
-- ALTER TABLE user_role
--   DROP KEY ux_user_role_grant,
--   ADD UNIQUE KEY ux_user_role_grant (user_id, role_id, pillar_id),
--   DROP COLUMN pillar_scope;
--
-- DELETE rp FROM role_permission rp
-- JOIN permission p ON p.id = rp.permission_id
-- WHERE p.code IN ('PROVIDER_MANAGE', 'LOOKUP_MANAGE', 'PARTICIPANT_RECORD_MANAGE',
--                  'SENSITIVE_REVEAL', 'FIELD_SUBMISSION_VIEW', 'FIELD_SUBMISSION_REVIEW');
--
-- DELETE FROM permission
-- WHERE code IN ('PROVIDER_MANAGE', 'LOOKUP_MANAGE', 'PARTICIPANT_RECORD_MANAGE',
--                'SENSITIVE_REVEAL', 'FIELD_SUBMISSION_VIEW', 'FIELD_SUBMISSION_REVIEW');
