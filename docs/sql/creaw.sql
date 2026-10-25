-- CREAW MERL demo database rebuild
-- Reconstructed from src/types/db.ts, src/lib/mock-api/schema.ts,
-- src/lib/mock-api/seed.ts and the checked-in docs/sql migrations.
-- This is a DEMO fixture, not a production recovery or original schema dump.
-- The mock users contain password_hash="mock-only:no-real-password-hash";
-- replace credentials and implement real OTP delivery before any live use.
-- All files use mock:// URLs; no document binaries are included.
-- MySQL 8.0+; intended for a new, empty database. It does not drop databases.
-- Run: mysql -u <user> -p < docs/sql/creaw.sql
-- Pillar-exclusive physical tables are prefixed vawg_, wee_, wros_ or
-- skilling_. Cross-pillar tables such as participant, enrollment, project,
-- programme activity records and document remain shared.
-- WRO assessment proposals use proposed_recommendation separately from
-- overall_recommendation; this fresh-build schema includes that migration.
--
-- 2026-10-25: extended for field app workflows: groups,
-- structured VAWG risk assessments and service paths, WEE
-- BDS visits and graduation, Skilling attendance and document requirements.
-- Field pipelines are version 2 of each pillar's pipeline.
-- Not stored here: OTPs and sign-in sessions (Redis/cache) and settings
-- (backend properties files). Sensitive-value reveals go to audit_logs.
-- Retries and /sync replays are deduplicated by the unique client_id columns
-- (sync_ref / local_ref on older tables).
-- Activity attendance is a batch: source_client_id records the submitted
-- attendance-sheet UUID and intentionally repeats across the attendee rows.
-- document.participant_id carries subject ownership across polymorphic records
-- so deleting a participant cascades to their document metadata.
-- Code conventions: columns that predate the field app keep their lowercase
-- values (gender 'female', document_type 'consent_form'); the API upper-cases
-- them. New columns store the API's UPPER_SNAKE codes from GET /reference.

CREATE DATABASE IF NOT EXISTS `creaw_merl_platform`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `creaw_merl_platform`;
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- Schema: 53 tables covering auth/RBAC, geography, people, programmes,
-- referrals, VAWG, grants, assessments, reporting, documents, field app
-- records and audit history.
-- -----------------------------------------------------------------------------

CREATE TABLE `user` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `first_name` VARCHAR(80) NOT NULL,
  `middle_name` VARCHAR(80) NULL,
  `last_name` VARCHAR(80) NOT NULL,
  `username` VARCHAR(60) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `phone_number` VARCHAR(12) NULL,
  `email` VARCHAR(160) NULL,
  `title` VARCHAR(120) NULL,
  `offline_saving_allowed` BOOLEAN NOT NULL DEFAULT FALSE,
  `password_change_required` BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY `ux_user_username` (`username`),
  UNIQUE KEY `ux_user_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `pillar` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `focus_description` TEXT NULL,
  `lead_user_id` INT UNSIGNED NULL,
  `stage_display` VARCHAR(20) NOT NULL DEFAULT 'COMPACT',
  `service_path_list` VARCHAR(60) NULL,
  CONSTRAINT `ck_pillar_stage_display_values` CHECK (`stage_display` IN ('PIPELINE', 'COMPACT')),
  UNIQUE KEY `ux_pillar_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `county` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `name` VARCHAR(60) NOT NULL,
  UNIQUE KEY `ux_county_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `sub_county` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `county_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  UNIQUE KEY `ux_sub_county_county_id_name` (`county_id`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `ward` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `sub_county_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  UNIQUE KEY `ux_ward_sub_county_id_name` (`sub_county_id`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `donor` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `name` VARCHAR(160) NOT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY `ux_donor_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `business_sector` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `name` VARCHAR(80) NOT NULL,
  `code` VARCHAR(60) NULL,
  UNIQUE KEY `ux_business_sector_name` (`name`),
  UNIQUE KEY `ux_business_sector_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `case_type` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NULL,
  `name` VARCHAR(120) NOT NULL,
  `requires_p3_prc_forms` BOOLEAN NOT NULL DEFAULT FALSE,
  `default_route` VARCHAR(30) NOT NULL,
  `code` VARCHAR(60) NULL,
  UNIQUE KEY `ux_case_type_name` (`name`),
  UNIQUE KEY `ux_case_type_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `partner_institution` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `name` VARCHAR(160) NOT NULL,
  `institution_type` VARCHAR(30) NOT NULL,
  `county_id` INT UNSIGNED NULL,
  `contact_details` VARCHAR(255) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `programme_activities` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NULL,
  `code` VARCHAR(60) NULL,
  UNIQUE KEY `ux_programme_activities_pillar_id_name` (`pillar_id`, `name`),
  UNIQUE KEY `ux_programme_activities_pillar_id_code` (`pillar_id`, `code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `programme_activity_contents` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `programme_activity_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `sequence_no` INT UNSIGNED NOT NULL,
  `code` VARCHAR(60) NULL,
  CONSTRAINT `ck_programme_activity_content_sequence` CHECK (`sequence_no` >= 1),
  UNIQUE KEY `ux_programme_activity_contents_programme_activity_id_name` (`programme_activity_id`, `name`),
  UNIQUE KEY `ux_programme_activity_contents_programme_activity_id_code` (`programme_activity_id`, `code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `role` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `code` VARCHAR(40) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NULL,
  `is_system_role` BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY `ux_role_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `user_role` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `user_id` INT UNSIGNED NOT NULL,
  `role_id` INT UNSIGNED NOT NULL,
  `pillar_id` INT UNSIGNED NULL,
  `pillar_scope` INT UNSIGNED GENERATED ALWAYS AS (COALESCE(`pillar_id`, 0)) VIRTUAL,
  UNIQUE KEY `ux_user_role_user_id_role_id_pillar_scope` (`user_id`, `role_id`, `pillar_scope`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `permission` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `code` VARCHAR(60) NOT NULL,
  `module` VARCHAR(40) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  UNIQUE KEY `ux_permission_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `role_permission` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `role_id` INT UNSIGNED NOT NULL,
  `permission_id` INT UNSIGNED NOT NULL,
  UNIQUE KEY `ux_role_permission_role_id_permission_id` (`role_id`, `permission_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `participant` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  -- The app's clientId (UUID) for the registration; replays return this row.
  `sync_ref` VARCHAR(80) NULL,
  -- Organisation-wide CREAW ID shown to staff and used as the API id ('C-' + 11011400 + id).
  `creaw_id` VARCHAR(20) NULL,
  `first_name` VARCHAR(80) NOT NULL,
  `middle_name` VARCHAR(80) NULL,
  `last_name` VARCHAR(80) NOT NULL,
  `id_number` VARCHAR(40) NULL,
  `id_number_type` VARCHAR(30) NULL,
  `date_of_birth` DATE NULL,
  `gender` VARCHAR(20) NULL,
  `phone_number` VARCHAR(30) NULL,
  `ward_id` INT UNSIGNED NULL,
  `is_person_with_disability` BOOLEAN NOT NULL DEFAULT FALSE,
  `is_refugee` BOOLEAN NOT NULL DEFAULT FALSE,
  `is_consent_given` BOOLEAN NOT NULL DEFAULT FALSE,
  `remarks` TEXT NULL,
  `age_bracket` VARCHAR(30) NULL,
  `consent_captured_at` DATETIME NULL,
  `registered_at` DATETIME NULL,
  `registered_by` INT UNSIGNED NULL,
  UNIQUE KEY `ux_participant_sync_ref` (`sync_ref`),
  UNIQUE KEY `ux_participant_creaw_id` (`creaw_id`),
  KEY `ix_participant_id_number` (`id_number`),
  KEY `ix_participant_phone_number` (`phone_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `organisation` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `name` VARCHAR(200) NOT NULL,
  `legal_form` VARCHAR(30) NOT NULL,
  `registration_number` VARCHAR(80) NULL,
  `ward_id` INT UNSIGNED NULL,
  `address` VARCHAR(255) NULL,
  `board_size` INT UNSIGNED NULL,
  `board_women_count` INT UNSIGNED NULL,
  `board_youth_count` INT UNSIGNED NULL,
  `has_bank_account` BOOLEAN NULL,
  `financial_mgmt_notes` TEXT NULL,
  `safeguarding_policies` JSON NULL,
  `due_diligence_status` VARCHAR(20) NOT NULL DEFAULT 'not_started',
  `due_diligence_date` DATE NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `external_provider` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `first_name` VARCHAR(80) NOT NULL,
  `middle_name` VARCHAR(80) NULL,
  `last_name` VARCHAR(80) NOT NULL,
  `provider_type` VARCHAR(40) NOT NULL,
  `service_description` VARCHAR(255) NULL,
  `affiliated_institution_id` INT UNSIGNED NULL,
  `phone_number` VARCHAR(30) NULL,
  `email` VARCHAR(160) NULL,
  `notes` TEXT NULL,
  `organisation_name` VARCHAR(160) NULL,
  `title` VARCHAR(120) NULL,
  `county_id` INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `enrollment` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `participant_id` INT UNSIGNED NULL,
  `organisation_id` INT UNSIGNED NULL,
  CONSTRAINT `ck_enrollment_exactly_one_owner` CHECK (
    (`participant_id` IS NOT NULL AND `organisation_id` IS NULL)
    OR (`participant_id` IS NULL AND `organisation_id` IS NOT NULL)
  ),
  `pillar_id` INT UNSIGNED NOT NULL,
  `entry_category` VARCHAR(120) NOT NULL,
  `client_id` CHAR(36) NULL,
  -- ENROLMENT_STATUS code for the pillar (OPEN, PENDING, IN_TRAINING...).
  `enrollment_status` VARCHAR(30) NULL,
  -- Cached current stage; participant_stage_event is the history.
  `current_stage_id` INT UNSIGNED NULL,
  -- The pillar's enrolment form answers, keyed by field code (see Answers in the API).
  `answers` JSON NULL,
  `enrolled_at` DATETIME NULL,
  `enrolled_by` INT UNSIGNED NULL,
  `last_activity_at` DATETIME NULL,
  UNIQUE KEY `ux_enrollment_client_id` (`client_id`),
  UNIQUE KEY `ux_enrollment_participant_id_pillar_id` (`participant_id`, `pillar_id`),
  KEY `ix_enrollment_pillar_last_activity` (`pillar_id`, `last_activity_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `document` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `owner_type` VARCHAR(40) NOT NULL,
  `owner_id` INT UNSIGNED NOT NULL,
  `participant_id` INT UNSIGNED NULL,
  `document_type` VARCHAR(60) NOT NULL,
  -- NULL until the file is uploaded; captured on the device or deferred to the portal.
  `file_url` VARCHAR(500) NULL,
  `page_count` INT UNSIGNED NULL,
  `is_deferred` BOOLEAN NOT NULL DEFAULT FALSE,
  `verification_status` VARCHAR(20) NOT NULL DEFAULT 'UPLOADED',
  `captured_by` INT UNSIGNED NULL,
  `verified_by` INT UNSIGNED NULL,
  `verified_at` DATETIME NULL,
  KEY `ix_document_participant_id` (`participant_id`),
  CONSTRAINT `ck_document_verification_status_values` CHECK (`verification_status` IN ('PENDING_UPLOAD', 'UPLOADED', 'VERIFIED', 'REJECTED')),
  CONSTRAINT `ck_document_file_url_uploaded` CHECK (`verification_status` = 'PENDING_UPLOAD' OR `file_url` IS NOT NULL),
  KEY `ix_document_owner` (`owner_type`, `owner_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wros_assessment_instruments` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `code` VARCHAR(30) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `notes` VARCHAR(160) NOT NULL,
  `scoring_scale` VARCHAR(20) NULL,
  UNIQUE KEY `ux_assessment_instrument_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wros_assessment_criteria` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `instrument_id` INT UNSIGNED NOT NULL,
  `section` VARCHAR(120) NOT NULL,
  `label` VARCHAR(200) NOT NULL,
  `max_score` INT UNSIGNED NULL,
  `sort_order` INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wros_assessments` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `organisation_id` INT UNSIGNED NOT NULL,
  `instrument_id` INT UNSIGNED NOT NULL,
  `donor_id` INT UNSIGNED NULL,
  `respondent_names` JSON NULL,
  `section_comments` JSON NULL,
  `proposed_recommendation` VARCHAR(60) NULL,
  `overall_recommendation` VARCHAR(60) NULL,
  `recorded_by` INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wros_assessment_scores` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `assessment_id` INT UNSIGNED NOT NULL,
  `criterion_id` INT UNSIGNED NOT NULL,
  `score` INT NULL,
  `notes` TEXT NULL,
  UNIQUE KEY `ux_organisation_assessment_score_assessment_id_criterion_id` (`assessment_id`, `criterion_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wros_assessment_document_checks` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `assessment_id` INT UNSIGNED NOT NULL,
  `document_name` VARCHAR(160) NOT NULL,
  `document_check_status` VARCHAR(20) NOT NULL DEFAULT 'not_obtained',
  `document_id` INT UNSIGNED NULL,
  `notes` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `pipeline_definition` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  UNIQUE KEY `ux_pipeline_definition_pillar_id_version` (`pillar_id`, `version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `stage_definition` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pipeline_id` INT UNSIGNED NOT NULL,
  `step_no` INT NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `trigger_description` TEXT NULL,
  `key_activities` TEXT NULL,
  `documents_needed` TEXT NULL,
  `system_tool` VARCHAR(120) NULL,
  `typical_duration` VARCHAR(80) NULL,
  `completion_criteria` TEXT NULL,
  `leads_to_pillar_id` INT UNSIGNED NULL,
  -- Stable code the API uses (stageCode, e.g. SUPPORT_PLAN).
  `code` VARCHAR(60) NULL,
  -- May be skipped as not needed (stage event SKIP).
  `is_optional` BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY `ux_stage_definition_pipeline_id_step_no` (`pipeline_id`, `step_no`),
  UNIQUE KEY `ux_stage_definition_pipeline_id_code` (`pipeline_id`, `code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `participant_stage_event` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  -- NULL only for ADD_PATH, which changes service paths rather than stages.
  `stage_definition_id` INT UNSIGNED NULL,
  -- The app's clientId for events sent from the field app.
  `local_ref` VARCHAR(80) NULL,
  `event_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `stage_event_status` VARCHAR(20) NOT NULL DEFAULT 'recorded',
  `source_channel` VARCHAR(20) NOT NULL DEFAULT 'mobile',
  `notes` TEXT NULL,
  -- ADVANCE = reached the stage; the rest are the API's stage event types.
  `event_type` VARCHAR(20) NOT NULL DEFAULT 'ADVANCE',
  `service_path_code` VARCHAR(40) NULL,
  `outcome_code` VARCHAR(60) NULL,
  `recorded_by` INT UNSIGNED NULL,
  CONSTRAINT `ck_participant_stage_event_event_type_values` CHECK (`event_type` IN ('ADVANCE', 'SKIP', 'UNDO_SKIP', 'ADD_PATH', 'CLOSE_STAGE')),
  CONSTRAINT `ck_participant_stage_event_path` CHECK (`event_type` <> 'ADD_PATH' OR `service_path_code` IS NOT NULL),
  CONSTRAINT `ck_participant_stage_event_outcome` CHECK (`event_type` <> 'CLOSE_STAGE' OR `outcome_code` IS NOT NULL),
  UNIQUE KEY `ux_participant_stage_event_local_ref` (`local_ref`),
  KEY `ix_participant_stage_event_enrollment_date` (`enrollment_id`, `event_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `project` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(200) NOT NULL,
  `notes` TEXT NULL,
  `donor_id` INT UNSIGNED NULL,
  `start_date` DATE NULL,
  `end_date` DATE NULL,
  UNIQUE KEY `ux_project_pillar_id_name` (`pillar_id`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `referral` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `from_pillar_id` INT UNSIGNED NOT NULL,
  `to_pillar_id` INT UNSIGNED NOT NULL,
  `from_stage_id` INT UNSIGNED NULL,
  `to_project_id` INT UNSIGNED NULL,
  `to_partner_institution_id` INT UNSIGNED NULL,
  `trigger_reason` TEXT NULL,
  `notes` TEXT NULL,
  `source_training_enrollment_id` INT UNSIGNED NULL,
  -- `status` holds the referral state: NEW, ACCEPTED, DECLINED. The API maps
  -- NEW <-> PENDING and DECLINED <-> REJECTED; NEW and ACCEPTED count as active.
  `client_id` CHAR(36) NULL,
  `referred_by` INT UNSIGNED NULL,
  `referred_at` DATETIME NULL,
  `responded_by` INT UNSIGNED NULL,
  `responded_at` DATETIME NULL,
  UNIQUE KEY `ux_referral_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vawg_legal_cases` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `case_type_id` INT UNSIGNED NOT NULL,
  `court_name` VARCHAR(160) NULL,
  `assigned_officer` VARCHAR(160) NULL,
  `next_court_date` DATE NULL,
  `court_file_number` VARCHAR(80) NULL,
  `ob_number` VARCHAR(80) NULL,
  `counsellor` VARCHAR(160) NULL,
  `mediation_attempted` BOOLEAN NOT NULL DEFAULT FALSE,
  `mediation_outcome` VARCHAR(20) NULL,
  `court_status` VARCHAR(20) NULL,
  `ruling_date` DATE NULL,
  `outcome_notes` TEXT NULL,
  `advocate_provider_id` INT UNSIGNED NULL,
  `opened_date` DATE NOT NULL,
  `closed_date` DATE NULL,
  -- The VAWG_LEGAL field record that opened the case, when it came from the app.
  `client_id` CHAR(36) NULL,
  KEY `ix_legal_case_next_court_date` (`next_court_date`),
  UNIQUE KEY `ux_legal_case_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vawg_mediation_cases` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `case_type_id` INT UNSIGNED NOT NULL,
  `opened_date` DATE NOT NULL,
  `mediator` VARCHAR(160) NULL,
  `respondent_name` VARCHAR(160) NULL,
  `outcome` VARCHAR(20) NULL,
  `agreement_terms` TEXT NULL,
  `escalated_to_legal_case_id` INT UNSIGNED NULL,
  `closed_date` DATE NULL,
  CONSTRAINT `ck_mediation_case_outcome_values` CHECK (`outcome` IN ('resolved', 'unresolved', 'escalated', 'withdrawn'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vawg_mediation_sessions` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `mediation_case_id` INT UNSIGNED NOT NULL,
  `session_no` INT NOT NULL,
  `session_date` DATE NOT NULL,
  `outcome` VARCHAR(20) NOT NULL,
  `adjournment_reason` VARCHAR(255) NULL,
  `next_session_date` DATE NULL,
  `venue` VARCHAR(160) NULL,
  `mediator` VARCHAR(160) NULL,
  `attended_by` VARCHAR(160) NULL,
  `respondent_present` BOOLEAN NULL,
  `notes` TEXT NULL,
  `client_id` CHAR(36) NULL,
  -- MEDIATION_PARTY codes, e.g. ["SURVIVOR","RESPONDENT"].
  `parties_present` JSON NULL,
  -- MEDIATION_OUTCOME code from the field form, e.g. AGREEMENT_REACHED.
  `agreement_outcome` VARCHAR(40) NULL,
  `agreement_terms` TEXT NULL,
  CONSTRAINT `ck_mediation_session_outcome_values` CHECK (`outcome` IN ('held', 'adjourned')),
  UNIQUE KEY `ux_mediation_session_mediation_case_id_session_no` (`mediation_case_id`, `session_no`),
  KEY `ix_mediation_session_date` (`mediation_case_id`, `session_date`),
  UNIQUE KEY `ux_mediation_session_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vawg_court_sessions` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `legal_case_id` INT UNSIGNED NOT NULL,
  `session_no` INT NOT NULL,
  `session_type` VARCHAR(20) NOT NULL,
  `session_date` DATE NOT NULL,
  `outcome` VARCHAR(30) NOT NULL,
  `adjournment_reason` VARCHAR(255) NULL,
  `next_session_date` DATE NULL,
  `court_name` VARCHAR(160) NULL,
  `presiding_officer` VARCHAR(160) NULL,
  `attended_by` VARCHAR(160) NULL,
  `accused_present` BOOLEAN NULL,
  `notes` TEXT NULL,
  CONSTRAINT `ck_court_session_session_type_values` CHECK (`session_type` IN ('plea', 'mention', 'hearing', 'judgment')),
  CONSTRAINT `ck_court_session_outcome_values` CHECK (`outcome` IN ('held', 'adjourned', 'judgment_delivered')),
  CONSTRAINT `ck_court_session_outcome` CHECK (`outcome` IN ('held', 'adjourned') OR (`outcome` = 'judgment_delivered' AND `session_type` = 'judgment')),
  UNIQUE KEY `ux_court_session_legal_case_id_session_no` (`legal_case_id`, `session_no`),
  KEY `ix_court_session_date` (`legal_case_id`, `session_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vawg_counselling_sessions` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `session_no` INT NOT NULL,
  `session_date` DATE NOT NULL,
  `session_type` VARCHAR(30) NOT NULL,
  `counsellor_provider_id` INT UNSIGNED NULL,
  `counsellor_user_id` INT UNSIGNED NULL,
  `notes` TEXT NULL,
  `client_id` CHAR(36) NULL,
  -- Typed by hand when the counsellor isn't a user or provider (PersonPick type OTHER).
  `counsellor_name` VARCHAR(160) NULL,
  CONSTRAINT `ck_counselling_session_session_type_values` CHECK (`session_type` IN ('psychological_first_aid', 'follow_up')),
  UNIQUE KEY `ux_counselling_session_enrollment_id_session_no` (`enrollment_id`, `session_no`),
  UNIQUE KEY `ux_counselling_session_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `skilling_training_enrollments` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `pathway` VARCHAR(30) NOT NULL,
  `partner_institution_id` INT UNSIGNED NULL,
  `trainer_provider_id` INT UNSIGNED NULL,
  `course_name` VARCHAR(160) NULL,
  `start_date` DATE NULL,
  `completion_date` DATE NULL,
  `training_status` VARCHAR(20) NOT NULL DEFAULT 'ongoing',
  `current_work_status` VARCHAR(120) NULL,
  `workstation` VARCHAR(160) NULL,
  `monthly_salary` DECIMAL(14,2) NULL,
  `recommended_for_grant` BOOLEAN NOT NULL DEFAULT FALSE,
  `client_id` CHAR(36) NULL,
  -- Free-text institution or host business when it isn't a partner_institution.
  `institution_name` VARCHAR(160) NULL,
  CONSTRAINT `ck_training_enrollment_pathway_values` CHECK (`pathway` IN ('tvet', 'apprenticeship', 'community_center', 'life_skills', 'short_course')),
  CONSTRAINT `ck_training_enrollment_training_status_values` CHECK (`training_status` IN ('ongoing', 'dropped_out', 'completed')),
  CONSTRAINT `ck_training_enrollment_current_work_status_values` CHECK (`current_work_status` IN ('employed', 'self_employed', 'further_training', 'seeking_work', 'not_seeking_work')),
  UNIQUE KEY `ux_training_enrollment_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `programme_activity_sessions` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NOT NULL,
  `enrollment_id` INT UNSIGNED NULL,
  -- NULL for WEE training sessions, which use the module/topic codes below.
  `programme_activity_id` INT UNSIGNED NULL,
  `programme_activity_content_id` INT UNSIGNED NULL,
  `session_date` DATE NOT NULL,
  `venue` VARCHAR(160) NULL,
  `content_summary` VARCHAR(200) NULL,
  `facilitator_user_id` INT UNSIGNED NULL,
  `facilitator_provider_id` INT UNSIGNED NULL,
  `notes` TEXT NULL,
  `group_id` INT UNSIGNED NULL,
  `client_id` CHAR(36) NULL,
  -- WEE_TRAINING_MODULE / WEE_TRAINING_TOPIC / SESSION_DURATION codes.
  `training_module_code` VARCHAR(60) NULL,
  `training_topic_code` VARCHAR(60) NULL,
  `duration_code` VARCHAR(20) NULL,
  `referrals_made` BOOLEAN NULL,
  KEY `ix_programme_activity_sessions_group_date` (`group_id`, `session_date`),
  UNIQUE KEY `ux_programme_activity_sessions_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `programme_activity_attendance` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `session_id` INT UNSIGNED NOT NULL,
  -- One of participant, group member or a typed-in name (people who came but aren't members yet).
  `participant_id` INT UNSIGNED NULL,
  `group_member_id` INT UNSIGNED NULL,
  `attendee_name` VARCHAR(160) NULL,
  `source_client_id` CHAR(36) NULL,
  UNIQUE KEY `ux_programme_activity_attendance_session_id_participant_id` (`session_id`, `participant_id`),
  UNIQUE KEY `ux_programme_activity_attendance_session_id_group_member_id` (`session_id`, `group_member_id`),
  KEY `ix_programme_activity_attendance_source_client_id` (`source_client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wee_grants` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `project_id` INT UNSIGNED NOT NULL,
  `participant_id` INT UNSIGNED NULL,
  `organisation_id` INT UNSIGNED NULL,
  `requested_amount` DECIMAL(14,2) NOT NULL,
  `grant_type` VARCHAR(30) NOT NULL,
  `application_document_id` INT UNSIGNED NULL,
  `notes` TEXT NULL,
  `enrollment_id` INT UNSIGNED NULL,
  `client_id` CHAR(36) NULL,
  -- WEE_DISBURSEMENT_MODE code requested on the field form (ONE_OFF, STAGGERED, ASSET).,
  `disbursement_mode` VARCHAR(20) NULL,
  UNIQUE KEY `ux_grant_application_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wee_grant_awards` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `application_id` INT UNSIGNED NOT NULL,
  `amount_awarded` DECIMAL(14,2) NOT NULL,
  `currency` VARCHAR(10) NOT NULL DEFAULT 'KES',
  `sector_id` INT UNSIGNED NULL,
  `contract_start` DATE NULL,
  `contract_end` DATE NULL,
  `grant_lifecycle_status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `contract_document_id` INT UNSIGNED NULL,
  UNIQUE KEY `ux_grant_award_application_id` (`application_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wee_grant_disbursements` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `grant_id` INT UNSIGNED NOT NULL,
  `amount` DECIMAL(14,2) NOT NULL,
  `percentage_of_total` DECIMAL(5,2) NULL,
  `disbursement_date` DATE NULL,
  `notes` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `narrative_report` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `project_id` INT UNSIGNED NOT NULL,
  `reporting_period_start` DATE NOT NULL,
  `reporting_period_end` DATE NOT NULL,
  `submitted_date` DATE NULL,
  `report_status` VARCHAR(20) NOT NULL DEFAULT 'pending',
  `notes` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `wee_grant_reports` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `grant_award_id` INT UNSIGNED NOT NULL,
  `reporting_period_start` DATE NOT NULL,
  `reporting_period_end` DATE NOT NULL,
  `due_date` DATE NOT NULL,
  `submitted_date` DATE NULL,
  `document_id` INT UNSIGNED NULL,
  `notes` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- -----------------------------------------------------------------------------
-- Field app API tables (docs/api/openapi.yaml).
-- -----------------------------------------------------------------------------

-- PROVIDER_SERVICE codes a provider offers (GET /providers?service=LEGAL).
CREATE TABLE `provider_service` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `provider_id` INT UNSIGNED NOT NULL,
  `service_code` VARCHAR(40) NOT NULL,
  UNIQUE KEY `ux_provider_service_provider_id_service_code` (`provider_id`, `service_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- SRHR groups and WEE training cohorts. Groups are not participants.
CREATE TABLE `programme_group` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  -- API id ('GRP-' + 1000 + id).
  `group_code` VARCHAR(20) NULL,
  `client_id` CHAR(36) NULL,
  `pillar_id` INT UNSIGNED NOT NULL,
  `project_id` INT UNSIGNED NULL,
  `name` VARCHAR(160) NOT NULL,
  -- SRHR_GROUP_TYPE or WEE_TRAINING_TRACK code.
  `type_code` VARCHAR(40) NOT NULL,
  `ward_id` INT UNSIGNED NULL,
  `venue` VARCHAR(160) NULL,
  `approval_status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  `submitted_by` INT UNSIGNED NULL,
  `submitted_at` DATETIME NULL,
  `approved_by` INT UNSIGNED NULL,
  `approved_at` DATETIME NULL,
  `rejection_reason` VARCHAR(255) NULL,
  `last_activity_at` DATETIME NULL,
  CONSTRAINT `ck_programme_group_approval_status_values` CHECK (`approval_status` IN ('PENDING', 'APPROVED', 'REJECTED')),
  CONSTRAINT `ck_programme_group_rejection_reason` CHECK (`approval_status` <> 'REJECTED' OR `rejection_reason` IS NOT NULL),
  UNIQUE KEY `ux_programme_group_group_code` (`group_code`),
  UNIQUE KEY `ux_programme_group_client_id` (`client_id`),
  KEY `ix_programme_group_pillar_approval` (`pillar_id`, `approval_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- A group member; participant_id is set when the member is a registered participant.
CREATE TABLE `programme_group_member` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `group_id` INT UNSIGNED NOT NULL,
  `participant_id` INT UNSIGNED NULL,
  `member_name` VARCHAR(160) NOT NULL,
  `joined_on` DATE NULL,
  `left_on` DATE NULL,
  UNIQUE KEY `ux_programme_group_member_group_id_participant_id` (`group_id`, `participant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- VAWG service paths on an enrolment (VAWG_SERVICE_PATH: COUNSELLING, LEGAL, MEDIATION).
CREATE TABLE `vawg_enrollment_service_paths` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `path_code` VARCHAR(40) NOT NULL,
  `added_at` DATETIME NOT NULL,
  `added_by` INT UNSIGNED NULL,
  `closed_at` DATETIME NULL,
  -- STAGE_CLOSE_OUTCOME code when the path is closed.
  `close_outcome_code` VARCHAR(60) NULL,
  CONSTRAINT `ck_enrollment_service_path_closed` CHECK (`closed_at` IS NULL OR `close_outcome_code` IS NOT NULL),
  UNIQUE KEY `ux_enrollment_service_path_enrollment_id_path_code` (`enrollment_id`, `path_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- VAWG risk assessment (form VAWG_RISK_ASSESSMENT).
CREATE TABLE `vawg_risk_assessments` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `client_id` CHAR(36) NULL,
  `assessment_date` DATE NOT NULL,
  `assessed_by_user_id` INT UNSIGNED NULL,
  `assessed_by_provider_id` INT UNSIGNED NULL,
  `assessed_by_name` VARCHAR(160) NULL,
  `risk_level` VARCHAR(20) NOT NULL,
  -- VAWG_RISK_FACTOR codes.
  `risk_factors` JSON NOT NULL,
  `is_in_immediate_danger` BOOLEAN NOT NULL DEFAULT FALSE,
  `is_safe_to_return_home` BOOLEAN NULL,
  `safety_plan` TEXT NULL,
  CONSTRAINT `ck_risk_assessment_risk_level_values` CHECK (`risk_level` IN ('LOW', 'MEDIUM', 'HIGH', 'SEVERE')),
  KEY `ix_risk_assessment_enrollment_date` (`enrollment_id`, `assessment_date`),
  UNIQUE KEY `ux_risk_assessment_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- WEE business development support visit (form WEE_BDS_VISIT).
CREATE TABLE `wee_bds_visits` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `grant_award_id` INT UNSIGNED NULL,
  `client_id` CHAR(36) NULL,
  `visit_no` INT UNSIGNED NOT NULL,
  `visit_date` DATE NULL,
  -- WEE_BDS_SUPPORT_TYPE code.
  `support_type` VARCHAR(40) NULL,
  `mentor_user_id` INT UNSIGNED NULL,
  `mentor_name` VARCHAR(160) NULL,
  `business_status` VARCHAR(20) NOT NULL,
  `revenue_trend` VARCHAR(10) NOT NULL,
  `revenue_last_month` DECIMAL(14,2) NULL,
  `people_employed` INT UNSIGNED NULL,
  -- GRANT_UTILISATION code.
  `grant_utilisation` VARCHAR(20) NULL,
  `key_challenge` TEXT NULL,
  -- FOLLOW_UP_INTERVAL code and the date it works out to.
  `next_follow_up` VARCHAR(20) NULL,
  `next_follow_up_date` DATE NULL,
  `recommend_graduation` BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT `ck_bds_visit_visit_no` CHECK (`visit_no` >= 1),
  CONSTRAINT `ck_bds_visit_business_status_values` CHECK (`business_status` IN ('OPERATING', 'PAUSED', 'CLOSED')),
  CONSTRAINT `ck_bds_visit_revenue_trend_values` CHECK (`revenue_trend` IN ('DOWN', 'FLAT', 'UP')),
  UNIQUE KEY `ux_bds_visit_enrollment_id_visit_no` (`enrollment_id`, `visit_no`),
  UNIQUE KEY `ux_bds_visit_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- WEE graduation gate: recommended on a BDS visit, approved by the WEE lead,
-- then recorded (form WEE_GRADUATION, locked until approved).
CREATE TABLE `wee_graduations` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `graduation_status` VARCHAR(20) NOT NULL DEFAULT 'RECOMMENDED',
  `recommended_by` INT UNSIGNED NULL,
  `recommended_at` DATETIME NOT NULL,
  `recommended_in_bds_visit_id` INT UNSIGNED NULL,
  `approved_by` INT UNSIGNED NULL,
  `approved_at` DATETIME NULL,
  `rejection_reason` VARCHAR(255) NULL,
  `client_id` CHAR(36) NULL,
  `graduation_date` DATE NULL,
  `business_status_at_exit` VARCHAR(20) NULL,
  `monthly_revenue_at_exit` DECIMAL(14,2) NULL,
  `people_employed` INT UNSIGNED NULL,
  `is_saving_regularly` BOOLEAN NULL,
  `officer_remarks` TEXT NULL,
  CONSTRAINT `ck_graduation_graduation_status_values` CHECK (`graduation_status` IN ('RECOMMENDED', 'APPROVED', 'REJECTED', 'GRADUATED')),
  CONSTRAINT `ck_graduation_approved` CHECK (`graduation_status` NOT IN ('APPROVED', 'GRADUATED') OR `approved_at` IS NOT NULL),
  CONSTRAINT `ck_graduation_graduated` CHECK (`graduation_status` <> 'GRADUATED' OR (`graduation_date` IS NOT NULL AND `business_status_at_exit` IS NOT NULL)),
  UNIQUE KEY `ux_graduation_enrollment_id` (`enrollment_id`),
  UNIQUE KEY `ux_graduation_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Skilling weekly attendance and practical assessment (form SKILLING_ATTENDANCE).
CREATE TABLE `skilling_training_attendance` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `training_enrollment_id` INT UNSIGNED NOT NULL,
  `client_id` CHAR(36) NULL,
  `week_label` VARCHAR(40) NULL,
  `week_no` INT UNSIGNED NULL,
  `recorded_on` DATE NOT NULL,
  -- ATTENDANCE_DAYS and PRACTICAL_ASSESSMENT codes.
  `days_attended` VARCHAR(20) NOT NULL,
  `practical_assessment` VARCHAR(20) NULL,
  `trainer_notes` TEXT NULL,
  UNIQUE KEY `ux_training_attendance_training_enrollment_id_week_no` (`training_enrollment_id`, `week_no`),
  UNIQUE KEY `ux_training_attendance_client_id` (`client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Which documents a registration, enrolment or form needs; drives the
-- MISSING / UPLOADED / VERIFIED list on an enrolment.
CREATE TABLE `document_requirement` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NULL,
  -- App form code, or REGISTRATION / ENROLMENT for those screens.
  `form_code` VARCHAR(60) NOT NULL,
  -- document.owner_type the file is attached to.
  `owner_type` VARCHAR(40) NOT NULL,
  -- Same value as document.document_type.
  `document_type` VARCHAR(60) NOT NULL,
  `is_required` BOOLEAN NOT NULL DEFAULT FALSE,
  `can_defer` BOOLEAN NOT NULL DEFAULT FALSE,
  `sort_order` INT NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  UNIQUE KEY `ux_document_requirement_form_code_document_type` (`form_code`, `document_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `audit_logs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `entity_type` VARCHAR(255) NULL,
  `entity_id` INT NULL,
  `action` VARCHAR(50) NOT NULL,
  `source` TEXT NULL,
  `performed_by` INT NULL,
  `performed_at` DATETIME NOT NULL,
  `endpoint` VARCHAR(255) NULL,
  `event_name` VARCHAR(255) NULL,
  `input_payload` TEXT NULL,
  `previous_state` TEXT NULL,
  `new_state` TEXT NULL,
  CONSTRAINT `ck_audit_logs_source_values` CHECK (`source` IN ('HTTP', 'KAFKA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Keep hard-delete cascades along participant-owned data trees. Shared lookup and
-- staff references are restricted or nulled so maintenance cannot erase case history.

ALTER TABLE `pillar` ADD CONSTRAINT `fk_pillar_lead_user_id` FOREIGN KEY (`lead_user_id`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `sub_county` ADD CONSTRAINT `fk_sub_county_county_id` FOREIGN KEY (`county_id`) REFERENCES `county` (`id`) ON DELETE RESTRICT;
ALTER TABLE `ward` ADD CONSTRAINT `fk_ward_sub_county_id` FOREIGN KEY (`sub_county_id`) REFERENCES `sub_county` (`id`) ON DELETE RESTRICT;
ALTER TABLE `case_type` ADD CONSTRAINT `fk_case_type_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE SET NULL;
ALTER TABLE `partner_institution` ADD CONSTRAINT `fk_partner_institution_county_id` FOREIGN KEY (`county_id`) REFERENCES `county` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activities` ADD CONSTRAINT `fk_programme_activities_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `programme_activity_contents` ADD CONSTRAINT `fk_programme_activity_contents_programme_activity_id` FOREIGN KEY (`programme_activity_id`) REFERENCES `programme_activities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `user_role` ADD CONSTRAINT `fk_user_role_user_id` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE;
ALTER TABLE `user_role` ADD CONSTRAINT `fk_user_role_role_id` FOREIGN KEY (`role_id`) REFERENCES `role` (`id`) ON DELETE CASCADE;
ALTER TABLE `user_role` ADD CONSTRAINT `fk_user_role_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE SET NULL;
ALTER TABLE `role_permission` ADD CONSTRAINT `fk_role_permission_role_id` FOREIGN KEY (`role_id`) REFERENCES `role` (`id`) ON DELETE CASCADE;
ALTER TABLE `role_permission` ADD CONSTRAINT `fk_role_permission_permission_id` FOREIGN KEY (`permission_id`) REFERENCES `permission` (`id`) ON DELETE CASCADE;
ALTER TABLE `participant` ADD CONSTRAINT `fk_participant_ward_id` FOREIGN KEY (`ward_id`) REFERENCES `ward` (`id`) ON DELETE SET NULL;
ALTER TABLE `document` ADD CONSTRAINT `fk_document_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation` ADD CONSTRAINT `fk_organisation_ward_id` FOREIGN KEY (`ward_id`) REFERENCES `ward` (`id`) ON DELETE SET NULL;
ALTER TABLE `external_provider` ADD CONSTRAINT `fk_external_provider_affiliated_institution_id` FOREIGN KEY (`affiliated_institution_id`) REFERENCES `partner_institution` (`id`) ON DELETE SET NULL;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_organisation_id` FOREIGN KEY (`organisation_id`) REFERENCES `organisation` (`id`) ON DELETE CASCADE;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `wros_assessment_criteria` ADD CONSTRAINT `fk_assessment_criterion_instrument_id` FOREIGN KEY (`instrument_id`) REFERENCES `wros_assessment_instruments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `wros_assessments` ADD CONSTRAINT `fk_organisation_assessment_organisation_id` FOREIGN KEY (`organisation_id`) REFERENCES `organisation` (`id`) ON DELETE CASCADE;
ALTER TABLE `wros_assessments` ADD CONSTRAINT `fk_organisation_assessment_instrument_id` FOREIGN KEY (`instrument_id`) REFERENCES `wros_assessment_instruments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `wros_assessments` ADD CONSTRAINT `fk_organisation_assessment_donor_id` FOREIGN KEY (`donor_id`) REFERENCES `donor` (`id`) ON DELETE SET NULL;
ALTER TABLE `wros_assessments` ADD CONSTRAINT `fk_organisation_assessment_recorded_by` FOREIGN KEY (`recorded_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `wros_assessment_scores` ADD CONSTRAINT `fk_organisation_assessment_score_assessment_id` FOREIGN KEY (`assessment_id`) REFERENCES `wros_assessments` (`id`) ON DELETE CASCADE;
ALTER TABLE `wros_assessment_scores` ADD CONSTRAINT `fk_organisation_assessment_score_criterion_id` FOREIGN KEY (`criterion_id`) REFERENCES `wros_assessment_criteria` (`id`) ON DELETE RESTRICT;
ALTER TABLE `wros_assessment_document_checks` ADD CONSTRAINT `fk_assessment_document_check_assessment_id` FOREIGN KEY (`assessment_id`) REFERENCES `wros_assessments` (`id`) ON DELETE CASCADE;
ALTER TABLE `wros_assessment_document_checks` ADD CONSTRAINT `fk_assessment_document_check_document_id` FOREIGN KEY (`document_id`) REFERENCES `document` (`id`) ON DELETE SET NULL;
ALTER TABLE `pipeline_definition` ADD CONSTRAINT `fk_pipeline_definition_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `stage_definition` ADD CONSTRAINT `fk_stage_definition_pipeline_id` FOREIGN KEY (`pipeline_id`) REFERENCES `pipeline_definition` (`id`) ON DELETE RESTRICT;
ALTER TABLE `stage_definition` ADD CONSTRAINT `fk_stage_definition_leads_to_pillar_id` FOREIGN KEY (`leads_to_pillar_id`) REFERENCES `pillar` (`id`) ON DELETE SET NULL;
ALTER TABLE `participant_stage_event` ADD CONSTRAINT `fk_participant_stage_event_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `participant_stage_event` ADD CONSTRAINT `fk_participant_stage_event_stage_definition_id` FOREIGN KEY (`stage_definition_id`) REFERENCES `stage_definition` (`id`) ON DELETE SET NULL;
ALTER TABLE `project` ADD CONSTRAINT `fk_project_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `project` ADD CONSTRAINT `fk_project_donor_id` FOREIGN KEY (`donor_id`) REFERENCES `donor` (`id`) ON DELETE SET NULL;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_from_pillar_id` FOREIGN KEY (`from_pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_to_pillar_id` FOREIGN KEY (`to_pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_from_stage_id` FOREIGN KEY (`from_stage_id`) REFERENCES `stage_definition` (`id`) ON DELETE SET NULL;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_to_project_id` FOREIGN KEY (`to_project_id`) REFERENCES `project` (`id`) ON DELETE SET NULL;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_to_partner_institution_id` FOREIGN KEY (`to_partner_institution_id`) REFERENCES `partner_institution` (`id`) ON DELETE SET NULL;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_source_training_enrollment_id` FOREIGN KEY (`source_training_enrollment_id`) REFERENCES `skilling_training_enrollments` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_legal_cases` ADD CONSTRAINT `fk_legal_case_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_legal_cases` ADD CONSTRAINT `fk_legal_case_case_type_id` FOREIGN KEY (`case_type_id`) REFERENCES `case_type` (`id`) ON DELETE RESTRICT;
ALTER TABLE `vawg_legal_cases` ADD CONSTRAINT `fk_legal_case_advocate_provider_id` FOREIGN KEY (`advocate_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE SET NULL;
ALTER TABLE `vawg_mediation_cases` ADD CONSTRAINT `fk_mediation_case_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_mediation_cases` ADD CONSTRAINT `fk_mediation_case_case_type_id` FOREIGN KEY (`case_type_id`) REFERENCES `case_type` (`id`) ON DELETE RESTRICT;
ALTER TABLE `vawg_mediation_cases` ADD CONSTRAINT `fk_mediation_case_escalated_to_legal_case_id` FOREIGN KEY (`escalated_to_legal_case_id`) REFERENCES `vawg_legal_cases` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_mediation_sessions` ADD CONSTRAINT `fk_mediation_session_mediation_case_id` FOREIGN KEY (`mediation_case_id`) REFERENCES `vawg_mediation_cases` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_court_sessions` ADD CONSTRAINT `fk_court_session_legal_case_id` FOREIGN KEY (`legal_case_id`) REFERENCES `vawg_legal_cases` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_counselling_sessions` ADD CONSTRAINT `fk_counselling_session_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_counselling_sessions` ADD CONSTRAINT `fk_counselling_session_counsellor_provider_id` FOREIGN KEY (`counsellor_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE SET NULL;
ALTER TABLE `vawg_counselling_sessions` ADD CONSTRAINT `fk_counselling_session_counsellor_user_id` FOREIGN KEY (`counsellor_user_id`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `skilling_training_enrollments` ADD CONSTRAINT `fk_training_enrollment_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `skilling_training_enrollments` ADD CONSTRAINT `fk_training_enrollment_partner_institution_id` FOREIGN KEY (`partner_institution_id`) REFERENCES `partner_institution` (`id`) ON DELETE SET NULL;
ALTER TABLE `skilling_training_enrollments` ADD CONSTRAINT `fk_training_enrollment_trainer_provider_id` FOREIGN KEY (`trainer_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_programme_activity_id` FOREIGN KEY (`programme_activity_id`) REFERENCES `programme_activities` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_programme_activity_content_id` FOREIGN KEY (`programme_activity_content_id`) REFERENCES `programme_activity_contents` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_facilitator_user_id` FOREIGN KEY (`facilitator_user_id`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_facilitator_provider_id` FOREIGN KEY (`facilitator_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activity_attendance` ADD CONSTRAINT `fk_programme_activity_attendance_session_id` FOREIGN KEY (`session_id`) REFERENCES `programme_activity_sessions` (`id`) ON DELETE CASCADE;
ALTER TABLE `programme_activity_attendance` ADD CONSTRAINT `fk_programme_activity_attendance_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_grants` ADD CONSTRAINT `fk_grant_application_project_id` FOREIGN KEY (`project_id`) REFERENCES `project` (`id`) ON DELETE RESTRICT;
ALTER TABLE `wee_grants` ADD CONSTRAINT `fk_grant_application_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_grants` ADD CONSTRAINT `fk_grant_application_organisation_id` FOREIGN KEY (`organisation_id`) REFERENCES `organisation` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_grants` ADD CONSTRAINT `fk_grant_application_application_document_id` FOREIGN KEY (`application_document_id`) REFERENCES `document` (`id`) ON DELETE SET NULL;
ALTER TABLE `wee_grant_awards` ADD CONSTRAINT `fk_grant_award_application_id` FOREIGN KEY (`application_id`) REFERENCES `wee_grants` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_grant_awards` ADD CONSTRAINT `fk_grant_award_sector_id` FOREIGN KEY (`sector_id`) REFERENCES `business_sector` (`id`) ON DELETE SET NULL;
ALTER TABLE `wee_grant_awards` ADD CONSTRAINT `fk_grant_award_contract_document_id` FOREIGN KEY (`contract_document_id`) REFERENCES `document` (`id`) ON DELETE SET NULL;
ALTER TABLE `wee_grant_disbursements` ADD CONSTRAINT `fk_grant_disbursement_grant_id` FOREIGN KEY (`grant_id`) REFERENCES `wee_grant_awards` (`id`) ON DELETE CASCADE;
ALTER TABLE `narrative_report` ADD CONSTRAINT `fk_narrative_report_project_id` FOREIGN KEY (`project_id`) REFERENCES `project` (`id`) ON DELETE RESTRICT;
ALTER TABLE `wee_grant_reports` ADD CONSTRAINT `fk_grant_report_grant_award_id` FOREIGN KEY (`grant_award_id`) REFERENCES `wee_grant_awards` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_grant_reports` ADD CONSTRAINT `fk_grant_report_document_id` FOREIGN KEY (`document_id`) REFERENCES `document` (`id`) ON DELETE SET NULL;

-- Field app API columns and tables.
ALTER TABLE `participant` ADD CONSTRAINT `fk_participant_registered_by` FOREIGN KEY (`registered_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `external_provider` ADD CONSTRAINT `fk_external_provider_county_id` FOREIGN KEY (`county_id`) REFERENCES `county` (`id`) ON DELETE SET NULL;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_current_stage_id` FOREIGN KEY (`current_stage_id`) REFERENCES `stage_definition` (`id`) ON DELETE SET NULL;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_enrolled_by` FOREIGN KEY (`enrolled_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `document` ADD CONSTRAINT `fk_document_captured_by` FOREIGN KEY (`captured_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `document` ADD CONSTRAINT `fk_document_verified_by` FOREIGN KEY (`verified_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `participant_stage_event` ADD CONSTRAINT `fk_participant_stage_event_recorded_by` FOREIGN KEY (`recorded_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_referred_by` FOREIGN KEY (`referred_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_responded_by` FOREIGN KEY (`responded_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_activity_sessions` ADD CONSTRAINT `fk_programme_activity_sessions_group_id` FOREIGN KEY (`group_id`) REFERENCES `programme_group` (`id`) ON DELETE CASCADE;
ALTER TABLE `programme_activity_attendance` ADD CONSTRAINT `fk_programme_activity_attendance_group_member_id` FOREIGN KEY (`group_member_id`) REFERENCES `programme_group_member` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_grants` ADD CONSTRAINT `fk_grant_application_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `provider_service` ADD CONSTRAINT `fk_provider_service_provider_id` FOREIGN KEY (`provider_id`) REFERENCES `external_provider` (`id`) ON DELETE RESTRICT;
ALTER TABLE `programme_group` ADD CONSTRAINT `fk_programme_group_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE RESTRICT;
ALTER TABLE `programme_group` ADD CONSTRAINT `fk_programme_group_project_id` FOREIGN KEY (`project_id`) REFERENCES `project` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_group` ADD CONSTRAINT `fk_programme_group_ward_id` FOREIGN KEY (`ward_id`) REFERENCES `ward` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_group` ADD CONSTRAINT `fk_programme_group_submitted_by` FOREIGN KEY (`submitted_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_group` ADD CONSTRAINT `fk_programme_group_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `programme_group_member` ADD CONSTRAINT `fk_programme_group_member_group_id` FOREIGN KEY (`group_id`) REFERENCES `programme_group` (`id`) ON DELETE CASCADE;
ALTER TABLE `programme_group_member` ADD CONSTRAINT `fk_programme_group_member_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_enrollment_service_paths` ADD CONSTRAINT `fk_enrollment_service_path_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_enrollment_service_paths` ADD CONSTRAINT `fk_enrollment_service_path_added_by` FOREIGN KEY (`added_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `vawg_risk_assessments` ADD CONSTRAINT `fk_risk_assessment_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `vawg_risk_assessments` ADD CONSTRAINT `fk_risk_assessment_assessed_by_user_id` FOREIGN KEY (`assessed_by_user_id`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `vawg_risk_assessments` ADD CONSTRAINT `fk_risk_assessment_assessed_by_provider_id` FOREIGN KEY (`assessed_by_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE SET NULL;
ALTER TABLE `wee_bds_visits` ADD CONSTRAINT `fk_bds_visit_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_bds_visits` ADD CONSTRAINT `fk_bds_visit_grant_award_id` FOREIGN KEY (`grant_award_id`) REFERENCES `wee_grant_awards` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_bds_visits` ADD CONSTRAINT `fk_bds_visit_mentor_user_id` FOREIGN KEY (`mentor_user_id`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `wee_graduations` ADD CONSTRAINT `fk_graduation_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_graduations` ADD CONSTRAINT `fk_graduation_recommended_by` FOREIGN KEY (`recommended_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `wee_graduations` ADD CONSTRAINT `fk_graduation_recommended_in_bds_visit_id` FOREIGN KEY (`recommended_in_bds_visit_id`) REFERENCES `wee_bds_visits` (`id`) ON DELETE CASCADE;
ALTER TABLE `wee_graduations` ADD CONSTRAINT `fk_graduation_approved_by` FOREIGN KEY (`approved_by`) REFERENCES `user` (`id`) ON DELETE SET NULL;
ALTER TABLE `skilling_training_attendance` ADD CONSTRAINT `fk_training_attendance_training_enrollment_id` FOREIGN KEY (`training_enrollment_id`) REFERENCES `skilling_training_enrollments` (`id`) ON DELETE CASCADE;
ALTER TABLE `document_requirement` ADD CONSTRAINT `fk_document_requirement_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- Seed data: exact rows emitted by the in-process mock createSeed() fixture.
-- Foreign-key checks are disabled only while loading the fixture because some
-- references are intentionally filled after their initial rows are created.
-- All references were validated before producing this file.
-- -----------------------------------------------------------------------------

-- user: 14 rows
INSERT INTO `user` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `first_name`, `middle_name`, `last_name`, `username`, `password_hash`, `phone_number`, `email`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Judy', NULL, 'Mwangi', 'judy.mwangi', 'mock-only:no-real-password-hash', '0711203344', 'judy.mwangi@creaw.org'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Grace', NULL, 'Wanjiru', 'grace.wanjiru', 'mock-only:no-real-password-hash', '0722610414', 'grace.wanjiru@creaw.org'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Samuel', NULL, 'Ndegwa', 'samuel.ndegwa', 'mock-only:no-real-password-hash', '0733445566', 'samuel.ndegwa@creaw.org'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Dennis', NULL, 'Kiprono', 'dennis.kiprono', 'mock-only:no-real-password-hash', '0733118760', 'dennis.kiprono@creaw.org'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Lilian', NULL, 'Otieno', 'lilian.otieno', 'mock-only:no-real-password-hash', '0722334455', 'lilian.otieno@creaw.org'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Cynthia', NULL, 'Chelimo', 'cynthia.chelimo', 'mock-only:no-real-password-hash', '0712667081', 'cynthia.chelimo@creaw.org'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Amina', NULL, 'Wekesa', 'amina.wekesa', 'mock-only:no-real-password-hash', '0798021455', 'amina.wekesa@creaw.org'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Otieno', NULL, 'Were', 'otieno.were', 'mock-only:no-real-password-hash', '0701559032', 'otieno.were@creaw.org'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Esther', NULL, 'Mwangi', 'esther.mwangi', 'mock-only:no-real-password-hash', '0720118845', 'esther.mwangi@creaw.org'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Ann', NULL, 'Kamau', 'ann.kamau', 'mock-only:no-real-password-hash', '0745330912', 'ann.kamau@creaw.org'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Faith', NULL, 'Kamau', 'faith.kamau', 'mock-only:no-real-password-hash', '0744556677', 'faith.kamau@creaw.org'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Mercy', NULL, 'Chebet', 'mercy.chebet', 'mock-only:no-real-password-hash', '0798110245', 'mercy.chebet@creaw.org'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'INVITED', NULL, 0, 'Mary', NULL, 'Njoroge', 'mary.njoroge', 'mock-only:no-real-password-hash', '0711908823', 'mary.njoroge@creaw.org'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'INACTIVE', NULL, 0, 'Peter', NULL, 'Mbugua', 'peter.mbugua', 'mock-only:no-real-password-hash', '0755667788', 'peter.mbugua@creaw.org');

-- pillar: 6 rows
INSERT INTO `pillar` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `name`, `focus_description`, `lead_user_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'VAWG', 'Violence Against Women & Girls', NULL, 5),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'WEE', 'Women''s Economic Empowerment', NULL, 3),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'SRHR', 'Sexual & Reproductive Health & Rights', NULL, 9),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'LEADERSHIP', 'Leadership', NULL, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'WROS', 'Women''s Rights Organisations', NULL, 8),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'SKILLING', 'Skilling', NULL, 10);

-- county: 11 rows
INSERT INTO `county` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `name`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Nairobi'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Mombasa'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kwale'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kilifi'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Machakos'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kiambu'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Uasin Gishu'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Nakuru'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kakamega'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kisumu'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kisii');

-- sub_county: 18 rows
INSERT INTO `sub_county` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `county_id`, `name`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Kibra'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Mathare'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Dagoretti North'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Lang''ata'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Kisauni'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Nyali'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Msambweni'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Kilifi North'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Kilifi South'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Mavoko'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Thika Town'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 'Kapseret'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Nakuru Town East'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Nakuru Town West'),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 'Lurambi'),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 'Kisumu Central'),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 'Kisumu East'),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 'Kitutu Chache South');

-- ward: 94 rows
INSERT INTO `ward` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `sub_county_id`, `name`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Laini Saba'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Lindi'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Makina'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Woodley/Kenyatta Golf Course'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Sarang''ombe'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Hospital'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Mabatini'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Huruma'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Ngei'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Mlango Kubwa'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Kiamaiko'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Kawangware'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Gatina'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Kileleshwa'),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Kabiro'),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Kilimani'),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Karen'),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Nairobi West'),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Mugumo-ini'),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'South C'),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Nyayo Highrise'),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Mjambere'),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Junda'),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Bamburi'),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Mwakirunge'),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Mtopanga'),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Magogoni'),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Shanzu'),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Frere Town'),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Ziwa la Ng''ombe'),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Mkomani'),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Kongowea'),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Kadzandani'),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 'Gombato Bongwe'),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 'Ukunda'),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 'Kinondo'),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 'Ramisi'),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Tezo'),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Sokoni'),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Kibarani'),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Dabaso'),
  (42, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'Matsangoni'),
  (43, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 'Mtwapa'),
  (44, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 'Junju'),
  (45, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 'Mwarakaya'),
  (46, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 'Shimo la Tewa'),
  (47, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 'Chasimba'),
  (48, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 'Athi River'),
  (49, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 'Kinanie'),
  (50, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 'Muthwani');
INSERT INTO `ward` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `sub_county_id`, `name`) VALUES
  (51, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 'Syokimau/Mulolongo'),
  (52, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 'Township'),
  (53, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 'Kamenu'),
  (54, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 'Hospital'),
  (55, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 'Gatuanyaga'),
  (56, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 'Ngoliba'),
  (57, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 'Simat/Kapseret'),
  (58, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 'Kipkenyo'),
  (59, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 'Ngeria'),
  (60, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 'Megun'),
  (61, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 'Langas'),
  (62, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 'Biashara'),
  (63, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 'Kivumbini'),
  (64, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 'Flamingo'),
  (65, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 'Menengai'),
  (66, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 'Nakuru East'),
  (67, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 'Barut'),
  (68, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 'London'),
  (69, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 'Kaptembwo'),
  (70, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 'Kapkures'),
  (71, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 'Rhoda'),
  (72, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 'Shaabab'),
  (73, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 'Butsotso East'),
  (74, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 'Butsotso South'),
  (75, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 'Butsotso Central'),
  (76, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 'Sheywe'),
  (77, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 'Mahiakalo'),
  (78, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 'Shirere'),
  (79, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 'Railways'),
  (80, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 'Migosi'),
  (81, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 'Shaurimoyo Kaloleni'),
  (82, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 'Market Milimani'),
  (83, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 'Kondele'),
  (84, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 'Nyalenda B'),
  (85, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'Kajulu'),
  (86, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'Kolwa East'),
  (87, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'Manyatta B'),
  (88, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'Nyalenda A'),
  (89, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'Kolwa Central'),
  (90, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'Bogusero'),
  (91, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'Bogeka'),
  (92, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'Nyakoe'),
  (93, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'Kitutu Central'),
  (94, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'Nyatieko');

-- donor: 5 rows
INSERT INTO `donor` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `name`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'MasterCard Foundation — Jasiri', 'Primary funder of WEE business-grant programming'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Hewlett Foundation', 'Funds SRHR adolescent programming'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Embassy of Sweden (SIDA)', 'Funds the WROs sub-grant facility'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'UN Women', 'VAWG response and data programming'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Ford Foundation', 'Skilling cohort funding');

-- business_sector: 9 rows
INSERT INTO `business_sector` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `name`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Tailoring & textiles'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Agribusiness'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Retail & trade'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Food & beverage'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Beauty & cosmetology'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Arts & crafts'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Transport & logistics'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Technology & digital services'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Other');

-- case_type: 7 rows
INSERT INTO `case_type` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `requires_p3_prc_forms`, `default_route`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Custody & maintenance', 0, 'mediation_adr_first'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'IPV — physical', 1, 'mediation_adr_first'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'IPV — emotional', 0, 'mediation_adr_first'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'IPV — verbal', 0, 'mediation_adr_first'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'IPV — economic', 0, 'mediation_adr_first'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Sexual violence (rape/defilement)', 1, 'court_direct'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Divorce', 0, 'mediation_adr_first');

-- partner_institution: 7 rows
INSERT INTO `partner_institution` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `name`, `institution_type`, `county_id`, `contact_details`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Rift Valley Technical Training Institute', 'tvet', 7, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Eldoret Polytechnic', 'tvet', 7, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Nairobi Women''s Hospital — GBV Recovery Centre', 'health_facility', 1, NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Milimani Law Courts', 'court', 1, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kilimani Police Station', 'police', 1, NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Nairobi Women''s Shelter', 'shelter', 1, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Mathare Skills Centre', 'community_center', 1, NULL);

-- programme_activities: 5 rows
INSERT INTO `programme_activities` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `description`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'YSLA', 'Youth Savings & Loan Association group meeting'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Mentorship', 'One-to-one or small-group mentorship circle'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Male Engagement', 'Dialogue session engaging men and boys on GBV prevention'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Health Talk', 'Facilitated SRH health-education talk'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Life Skills Session', 'Group life-skills session for Skilling trainees');

-- programme_activity_contents: 17 rows
INSERT INTO `programme_activity_contents` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `programme_activity_id`, `name`, `description`, `sequence_no`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Savings cycle', NULL, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Loan rules & repayment', NULL, 2),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Group governance', NULL, 3),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Share-out', NULL, 4),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Goal setting', NULL, 1),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Self-esteem', NULL, 2),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Healthy relationships', NULL, 3),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Positive masculinity', NULL, 1),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'GBV prevention', NULL, 2),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Consent', NULL, 3),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Menstrual health', NULL, 1),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Contraception', NULL, 2),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'HIV & STIs', NULL, 3),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Consent & GBV', NULL, 4),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Workplace conduct', NULL, 1),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Budgeting', NULL, 2),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'Communication', NULL, 3);

-- role: 11 rows
INSERT INTO `role` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `name`, `description`, `is_system_role`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'SYSTEM_ADMIN', 'System Administrator', NULL, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'HEAD_MERL', 'Head of MERL', NULL, 0),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PILLAR_LEAD', 'Pillar Lead', NULL, 0),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'CASE_OFFICER', 'Case Officer', NULL, 0),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'COUNSELLOR', 'Counsellor', NULL, 0),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ME_OFFICER', 'M&E Officer', NULL, 0),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANTS_OFFICER', 'Grants & Finance Officer', NULL, 0),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DATA_ENTRY', 'Data Entry', NULL, 0),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'EXTERNAL_ASSESSOR', 'External Assessor', NULL, 0),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'COMMUNITY_VOLUNTEER', 'Community Volunteer', NULL, 0),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PORTAL_VIEWER', 'Portal Viewer', NULL, 0);

-- user_role: 19 rows
INSERT INTO `user_role` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `user_id`, `role_id`, `pillar_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 2, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 3, 2),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 7, 2),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 4, 2),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 7, 2),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 3, 1),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 4, 1),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 5, 1),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 4, 1),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 3, 5),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 7, 5),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 3, 3),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 3, 6),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 8, 6),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 8, 1),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 10, 3),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 11, NULL),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 9, 5);

-- permission: 50 rows
INSERT INTO `permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `module`, `name`, `description`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DASHBOARD_VIEW', 'GLOBAL', 'View dashboard', 'See the pillar/role-appropriate landing dashboard.'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'AUDIT_LOG_VIEW', 'ADMIN', 'View audit log', 'See the shared audit_logs history.'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'USER_MANAGE', 'ADMIN', 'Manage staff users', 'Create/deactivate user rows and edit their details.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ROLE_MANAGE', 'ADMIN', 'Manage roles', 'Create/edit role rows and assign user_role grants.'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PERMISSION_MANAGE', 'ADMIN', 'Manage role permissions', 'Edit which permissions a role holds, via role_permission.'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PILLAR_CONFIG_MANAGE', 'ADMIN', 'Manage pipeline & stage definitions', 'Edit pipeline_definition/stage_definition rows for a pillar.'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PARTICIPANT_VIEW', 'PARTICIPANT', 'View participant', 'View a participant''s profile and history.'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PARTICIPANT_EDIT', 'PARTICIPANT', 'Edit participant', 'Edit a participant''s registration details.'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORGANISATION_VIEW', 'ORGANISATION', 'View organisation', 'View an organisation''s profile and history.'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORGANISATION_EDIT', 'ORGANISATION', 'Edit organisation', 'Edit an organisation''s registration/governance details.'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'CASE_VIEW', 'VAWG', 'View legal case', 'View a VAWG legal_case record.'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'CASE_EDIT', 'VAWG', 'Edit legal case', 'Create or update a VAWG legal_case record.'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'CASE_CLOSE', 'VAWG', 'Close legal case', 'Set a legal_case''s closed_date/court_status to closed.'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'COUNSELLING_VIEW', 'VAWG', 'View counselling session', 'View counselling_session records (masked notes).'),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'COUNSELLING_LOG', 'VAWG', 'Log counselling session', 'Create a counselling_session record.'),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_APPLICATION_VIEW', 'GRANTS', 'View grant application', 'View a grant_application record.'),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_APPLICATION_EDIT', 'GRANTS', 'Edit grant application', 'Edit a grant_application before it''s decided.'),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_APPLICATION_PREPARE', 'GRANTS', 'Prepare grant application', 'Submit/prepare a grant_application (sign-off chain step 1).'),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_APPLICATION_REVIEW', 'GRANTS', 'Review grant application', 'Mark a grant_application reviewed (sign-off chain step 2).'),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_APPLICATION_APPROVE', 'GRANTS', 'Approve grant application', 'Approve a grant_application, creating its grant_award (sign-off chain step 3).'),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_AWARD_VIEW', 'GRANTS', 'View grant award', 'View a grant_award record.'),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_AWARD_MANAGE', 'GRANTS', 'Manage grant award', 'Edit a grant_award''s contract/lifecycle status.'),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_DISBURSEMENT_RECORD', 'GRANTS', 'Record disbursement', 'Record a grant_disbursement payment tranche.'),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_REPORT_VIEW', 'GRANTS', 'View grant report', 'View a grant_award''s grant_report compliance history.'),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRANT_REPORT_MANAGE', 'GRANTS', 'Manage grant report', 'Mark a grant_report submitted, upload its document.'),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'BDS_VISIT_LOG', 'WEE', 'Log BDS visit', 'Create a WEE business-development-support visit record.'),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ACTIVITY_SESSION_VIEW', 'SRHR_SKILLING', 'View group session', 'View an activity_session record.'),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ACTIVITY_SESSION_LOG', 'SRHR_SKILLING', 'Log group session', 'Create an activity_session + attendance roster.'),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'TRAINING_ENROLLMENT_VIEW', 'SKILLING', 'View training placement', 'View a training_enrollment record.'),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'TRAINING_ENROLLMENT_EDIT', 'SKILLING', 'Edit training placement', 'Edit a training_enrollment record.'),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORG_ASSESSMENT_VIEW', 'WROS', 'View organisation assessment', 'View an organisation_assessment and its scores.'),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORG_ASSESSMENT_EDIT', 'WROS', 'Edit organisation assessment', 'Create/edit an organisation_assessment and its scores.'),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORG_ASSESSMENT_APPROVE', 'WROS', 'Approve organisation assessment', 'Set an organisation_assessment''s overall_recommendation.'),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DUE_DILIGENCE_MANAGE', 'WROS', 'Manage due-diligence checklist', 'Edit assessment_document_check rows.'),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'REFERRAL_VIEW', 'REFERRAL', 'View referral', 'View a referral record, sent or received.'),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'REFERRAL_CREATE', 'REFERRAL', 'Create referral', 'Send a new referral to another pillar or partner institution.'),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'REFERRAL_ACCEPT', 'REFERRAL', 'Accept referral', 'Accept an incoming referral into the receiving pillar''s caseload.'),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DOCUMENT_VIEW', 'DOCUMENT', 'View document', 'See that a document exists and its metadata.'),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DOCUMENT_UPLOAD', 'DOCUMENT', 'Upload/attach document', 'Attach a new document to any owning record.'),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DOCUMENT_DOWNLOAD', 'DOCUMENT', 'Download document', 'Download the underlying file behind a document row.'),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'NARRATIVE_REPORT_MANAGE', 'REPORTING', 'Manage narrative report', 'Mark a project''s narrative_report submitted.'),
  (42, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'REPORT_EXPORT_CSV', 'REPORTING', 'Export report as CSV', 'Export a programme report or list view as CSV.'),
  (43, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PROVIDER_MANAGE', 'ADMIN', 'Manage external providers', 'Create, edit and deactivate external providers and reveal their contacts.'),
  (44, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'SENSITIVE_REVEAL', 'SENSITIVE', 'SENSITIVE REVEAL', NULL),
  (45, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'FIELD_SUBMISSION_VIEW', 'FIELD', 'FIELD SUBMISSION VIEW', NULL),
  (46, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'FIELD_SUBMISSION_REVIEW', 'FIELD', 'FIELD SUBMISSION REVIEW', NULL),
  (47, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'LOOKUP_MANAGE', 'LOOKUP', 'LOOKUP MANAGE', NULL),
  (48, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PARTICIPANT_RECORD_MANAGE', 'PARTICIPANT', 'Correct participant identity details', 'Edit identity fields set at registration: ID, date of birth, gender, ward, disability and refugee status.'),
  (49, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'MEDIATION_VIEW', 'VAWG', 'View mediation', 'View VAWG mediation cases and their sessions.'),
  (50, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'MEDIATION_EDIT', 'VAWG', 'Manage mediation', 'Open, edit and close VAWG mediation cases, and log, correct and remove their sessions.');

-- role_permission: 171 rows
INSERT INTO `role_permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `role_id`, `permission_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 3),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 4),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 5),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 6),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 7),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 8),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 9),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 10),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 11),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 12),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 13),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 14),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 15),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 16),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 17),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 18),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 19),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 20),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 21),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 22),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 23),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 24),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 25),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 26),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 27),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 28),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 29),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 30),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 31),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 32),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 33),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 34),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 35),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 36),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 37),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 38),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 39),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 40),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 41),
  (42, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 42),
  (43, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 43),
  (44, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 44),
  (45, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 45),
  (46, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 46),
  (47, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 47),
  (48, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 48),
  (49, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 49),
  (50, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 50);
INSERT INTO `role_permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `role_id`, `permission_id`) VALUES
  (51, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1),
  (52, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 7),
  (53, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 8),
  (54, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 9),
  (55, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 10),
  (56, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 11),
  (57, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 12),
  (58, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 13),
  (59, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 14),
  (60, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 15),
  (61, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 16),
  (62, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 17),
  (63, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 18),
  (64, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 19),
  (65, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 20),
  (66, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 21),
  (67, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 22),
  (68, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 23),
  (69, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 24),
  (70, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 25),
  (71, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 26),
  (72, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 27),
  (73, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 28),
  (74, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 29),
  (75, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 30),
  (76, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 31),
  (77, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 32),
  (78, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 33),
  (79, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 34),
  (80, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 35),
  (81, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 36),
  (82, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 37),
  (83, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 38),
  (84, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 39),
  (85, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 40),
  (86, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 41),
  (87, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 42),
  (88, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 44),
  (89, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 45),
  (90, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 46),
  (91, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 49),
  (92, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 50),
  (93, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1),
  (94, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 7),
  (95, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 8),
  (96, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 11),
  (97, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 12),
  (98, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 16),
  (99, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 19),
  (100, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 27);
INSERT INTO `role_permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `role_id`, `permission_id`) VALUES
  (101, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 28),
  (102, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 29),
  (103, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 30),
  (104, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 31),
  (105, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 32),
  (106, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 34),
  (107, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 35),
  (108, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 36),
  (109, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 37),
  (110, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 38),
  (111, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 39),
  (112, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 40),
  (113, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 41),
  (114, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 42),
  (115, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 44),
  (116, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 45),
  (117, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 46),
  (118, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 49),
  (119, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 50),
  (120, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 1),
  (121, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 7),
  (122, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 8),
  (123, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 11),
  (124, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 12),
  (125, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 13),
  (126, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 35),
  (127, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 36),
  (128, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 38),
  (129, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 39),
  (130, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 49),
  (131, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 50),
  (132, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 7),
  (133, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 14),
  (134, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 15),
  (135, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 44),
  (136, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 1),
  (137, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 7),
  (138, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 42),
  (139, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 45),
  (140, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 46),
  (141, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 1),
  (142, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 7),
  (143, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 16),
  (144, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 17),
  (145, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 18),
  (146, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 19),
  (147, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 21),
  (148, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 22),
  (149, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 23),
  (150, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 24);
INSERT INTO `role_permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `role_id`, `permission_id`) VALUES
  (151, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 25),
  (152, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 38),
  (153, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 39),
  (154, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 40),
  (155, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 7),
  (156, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 8),
  (157, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 27),
  (158, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 28),
  (159, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 9),
  (160, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 31),
  (161, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 32),
  (162, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 34),
  (163, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 38),
  (164, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 39),
  (165, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 40),
  (166, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 7),
  (167, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 27),
  (168, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 28),
  (169, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 1),
  (170, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 7),
  (171, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 11, 35);

-- participant: 10 rows
INSERT INTO `participant` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `sync_ref`, `first_name`, `middle_name`, `last_name`, `id_number`, `id_number_type`, `date_of_birth`, `gender`, `phone_number`, `ward_id`, `is_person_with_disability`, `is_refugee`, `is_consent_given`, `remarks`) VALUES
  (1, '2026-02-13 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Faith', NULL, 'Njeri', '29481172', 'national_id', NULL, 'female', '0712448481', 1, 0, 0, 1, NULL),
  (2, '2026-03-02 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Rehema', NULL, 'Karisa', '31220987', 'national_id', NULL, 'female', '0722193006', 43, 0, 0, 1, NULL),
  (3, '2026-01-19 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Peter', NULL, 'Otieno', '24876310', 'national_id', NULL, 'male', '0733502118', 83, 0, 0, 1, NULL),
  (4, '2025-11-08 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Faith', NULL, 'Atieno', '35510442', 'national_id', NULL, 'female', '0745877230', 7, 0, 0, 1, NULL),
  (5, '2026-01-27 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Mercy', NULL, 'Chebet', '40218873', 'national_id', NULL, 'female', '0798110245', 61, 0, 0, 1, NULL),
  (6, '2026-05-01 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Aisha', NULL, 'Mohamed', '28733019', 'national_id', NULL, 'female', '0711650932', 24, 0, 0, 1, NULL),
  (7, '2026-07-14 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Joyce', NULL, 'Wambui', '38804561', 'national_id', NULL, 'female', '0757320117', 52, 0, 0, 1, NULL),
  (8, '2025-12-10 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Esther', NULL, 'Akinyi', '33190284', 'national_id', NULL, 'female', '0726904573', 88, 0, 0, 1, NULL),
  (9, '2026-08-17 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Naomi', NULL, 'Wairimu', '26640098', 'national_id', NULL, 'female', '0702884316', 63, 0, 0, 1, NULL),
  (10, '2026-09-05 21:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'Zawadi', NULL, 'Mwende', NULL, 'none', NULL, 'female', '0790223871', 51, 0, 0, 1, NULL);

-- organisation: 4 rows
INSERT INTO `organisation` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `name`, `legal_form`, `registration_number`, `ward_id`, `address`, `board_size`, `board_women_count`, `board_youth_count`, `has_bank_account`, `financial_mgmt_notes`, `safeguarding_policies`, `due_diligence_status`, `due_diligence_date`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Tumaini Women Network', 'ngo', NULL, NULL, NULL, NULL, NULL, NULL, 1, NULL, NULL, 'passed', NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Amani Na Haki', 'ngo', NULL, NULL, NULL, NULL, NULL, NULL, 1, NULL, NULL, 'passed', NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Sauti ya Mama', 'ngo', NULL, NULL, NULL, NULL, NULL, NULL, 1, NULL, NULL, 'in_progress', NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Ushirika Women Collective', 'ngo', NULL, NULL, NULL, NULL, NULL, NULL, 1, NULL, NULL, 'passed', NULL);

-- external_provider: 3 rows
INSERT INTO `external_provider` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `first_name`, `middle_name`, `last_name`, `provider_type`, `service_description`, `affiliated_institution_id`, `phone_number`, `email`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Faith', NULL, 'Kimani', 'counsellor', 'Trauma-focused psychosocial counselling', 3, '0711 900 221', 'faith.kimani@nwh.example', NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Judy', NULL, 'Muthoni', 'advocate', 'CREAW-affiliated legal aid advocate — GBV litigation', NULL, '0722 441 018', 'judy.muthoni@legalaid.example', NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'James', NULL, 'Otieno', 'trainer', 'Electrical installation instructor', 1, '0733 220 447', NULL, NULL);

-- enrollment: 20 rows
INSERT INTO `enrollment` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `participant_id`, `organisation_id`, `pillar_id`, `entry_category`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 1, 'Legal aid & counselling'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 2, 'Grant applicant'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 2, 'Grant recipient'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 6, 'Tailoring & design'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 2, 'Grant applicant'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 3, 'Youth champion'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, NULL, 1, 'Counselling'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, NULL, 6, 'ICT basics'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, NULL, 1, 'Legal aid'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, NULL, 3, 'Peer educator'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, NULL, 2, 'Business training'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, NULL, 1, 'Legal aid (minor)'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 1, 5, 'Sub-grant applicant'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 2, 5, 'Sub-grant applicant'),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 3, 5, 'Sub-grant applicant'),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 4, 5, 'Sub-grant applicant'),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 6, 'Electrical installation'),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, NULL, 6, 'Hairdressing & beauty'),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 6, 'Catering'),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 1, 'Counselling');

-- document: 43 rows
INSERT INTO `document` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `owner_type`, `owner_id`, `participant_id`, `document_type`, `file_url`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 1, 1, 'consent_form', 'mock://documents/participant/1/consent.pdf'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 2, 2, 'consent_form', 'mock://documents/participant/2/consent.pdf'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 3, 3, 'consent_form', 'mock://documents/participant/3/consent.pdf'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 4, 4, 'consent_form', 'mock://documents/participant/4/consent.pdf'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 5, 5, 'consent_form', 'mock://documents/participant/5/consent.pdf'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 6, 6, 'consent_form', 'mock://documents/participant/6/consent.pdf'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 7, 7, 'consent_form', 'mock://documents/participant/7/consent.pdf'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 8, 8, 'consent_form', 'mock://documents/participant/8/consent.pdf'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 9, 9, 'consent_form', 'mock://documents/participant/9/consent.pdf'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 10, 10, 'consent_form', 'mock://documents/participant/10/consent.pdf'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'grant_application', 1, NULL, 'business_plan', 'mock://documents/grants/1/business-plan.pdf'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, NULL, 'group_photo', 'mock://documents/field/m1/1.jpg'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, NULL, 'attendance_sheet', 'mock://documents/field/m1/2.jpg'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, NULL, 'venue', 'mock://documents/field/m1/3.jpg'),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, NULL, 'materials', 'mock://documents/field/m1/4.jpg'),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, NULL, 'facilitator', 'mock://documents/field/m1/5.jpg'),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, NULL, 'close-up', 'mock://documents/field/m1/6.jpg'),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 2, NULL, 'ID_front', 'mock://documents/field/m2/1.jpg'),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 2, NULL, 'consent_signature', 'mock://documents/field/m2/2.jpg'),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 3, NULL, 'shop_front', 'mock://documents/field/m3/1.jpg'),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 3, NULL, 'stock', 'mock://documents/field/m3/2.jpg'),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 3, NULL, 'owner_at_work', 'mock://documents/field/m3/3.jpg'),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, NULL, 'office_exterior', 'mock://documents/field/m4/1.jpg'),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, NULL, 'board_minutes', 'mock://documents/field/m4/2.jpg'),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, NULL, 'policy_file', 'mock://documents/field/m4/3.jpg'),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, NULL, 'staff', 'mock://documents/field/m4/4.jpg'),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 5, NULL, 'group_photo', 'mock://documents/field/m5/1.jpg'),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 5, NULL, 'attendance_sheet', 'mock://documents/field/m5/2.jpg'),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 5, NULL, 'venue', 'mock://documents/field/m5/3.jpg'),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 6, NULL, 'register_page_1', 'mock://documents/field/m6/1.jpg'),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 6, NULL, 'register_page_2', 'mock://documents/field/m6/2.jpg'),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, NULL, 'shop_front', 'mock://documents/field/m7/1.jpg'),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, NULL, 'stock', 'mock://documents/field/m7/2.jpg'),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, NULL, 'owner_at_work', 'mock://documents/field/m7/3.jpg'),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, NULL, 'receipts', 'mock://documents/field/m7/4.jpg'),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, NULL, 'premises', 'mock://documents/field/m7/5.jpg'),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 8, NULL, 'court_notice', 'mock://documents/field/m8/1.jpg'),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 1, NULL, 'case_intake_form', 'mock://documents/legal_case/1/1.pdf'),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 1, NULL, 'p3_form', 'mock://documents/legal_case/1/2.pdf'),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 2, NULL, 'case_intake_form', 'mock://documents/legal_case/2/3.pdf'),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 3, NULL, 'case_intake_form', 'mock://documents/legal_case/3/4.pdf'),
  (42, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 4, NULL, 'case_intake_form', 'mock://documents/legal_case/4/5.pdf'),
  (43, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 4, NULL, 'judgment', 'mock://documents/legal_case/4/6.pdf');

-- assessment_instrument: 2 rows
INSERT INTO `wros_assessment_instruments` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `name`, `notes`, `scoring_scale`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORG_CAPACITY', 'Organisation capacity', '', '1-5'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DUE_DILIGENCE', 'Due diligence', '', NULL);

-- assessment_criterion: 5 rows
INSERT INTO `wros_assessment_criteria` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `instrument_id`, `section`, `label`, `max_score`, `sort_order`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Governance', 'Governance', 5, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Financial management', 'Financial management', 5, 2),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Programme delivery', 'Programme delivery', 5, 3),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'M&E capacity', 'M&E capacity', 5, 4),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Safeguarding', 'Safeguarding', 5, 5);

-- organisation_assessment: 4 rows
INSERT INTO `wros_assessments` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `organisation_id`, `instrument_id`, `donor_id`, `respondent_names`, `section_comments`, `overall_recommendation`, `recorded_by`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, NULL, NULL, NULL, 'award', 8),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, NULL, NULL, NULL, 'award', 8),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, NULL, NULL, NULL, NULL, 8),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 1, NULL, NULL, NULL, 'award', 8);

-- organisation_assessment_score: 20 rows
INSERT INTO `wros_assessment_scores` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `assessment_id`, `criterion_id`, `score`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, 4, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, 4, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 3, 4, NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 4, 3, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 5, 4, NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, 3, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 2, 3, NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 3, 4, NULL),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 4, 3, NULL),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 5, 3, NULL),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, 3, NULL),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 2, 2, NULL),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 3, 3, NULL),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 4, 2, NULL),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 5, 3, NULL),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 1, 4, NULL),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 2, 4, NULL),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 3, 4, NULL),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 4, 4, NULL),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 5, 4, NULL);

-- assessment_document_check: 24 rows
INSERT INTO `wros_assessment_document_checks` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `assessment_id`, `document_name`, `document_check_status`, `document_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Registration certificate', 'obtained', NULL, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Constitution', 'obtained', NULL, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Audited accounts 2025', 'obtained', NULL, NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Board member list', 'obtained', NULL, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Safeguarding policy', 'obtained', NULL, NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Bank reference letter', 'not_obtained', NULL, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Registration certificate', 'obtained', NULL, NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Constitution', 'obtained', NULL, NULL),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Audited accounts 2025', 'obtained', NULL, NULL),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Board member list', 'obtained', NULL, NULL),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Safeguarding policy', 'obtained', NULL, NULL),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Bank reference letter', 'obtained', NULL, NULL),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Registration certificate', 'obtained', NULL, NULL),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Constitution', 'obtained', NULL, NULL),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Audited accounts 2025', 'obtained', NULL, NULL),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Board member list', 'not_obtained', NULL, NULL),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Safeguarding policy', 'not_obtained', NULL, NULL),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Bank reference letter', 'not_obtained', NULL, NULL),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Registration certificate', 'obtained', NULL, NULL),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Constitution', 'obtained', NULL, NULL),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Audited accounts 2025', 'obtained', NULL, NULL),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Board member list', 'obtained', NULL, NULL),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Safeguarding policy', 'obtained', NULL, NULL),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'Bank reference letter', 'obtained', NULL, NULL);

-- pipeline_definition: 5 rows
INSERT INTO `pipeline_definition` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `version`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'VAWG pathway', 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'WEE pathway', 1),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'SRHR pathway', 1),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'SKILLING pathway', 1),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'WROS pathway', 1);

-- stage_definition: 45 rows
INSERT INTO `stage_definition` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pipeline_id`, `step_no`, `name`, `description`, `trigger_description`, `key_activities`, `documents_needed`, `system_tool`, `typical_duration`, `completion_criteria`, `leads_to_pillar_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, 'Intake', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, 'Screening & risk assessment', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 3, 'Psychosocial counselling', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 4, 'Legal aid & representation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 5, 'Court process', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 6, 'Case conclusion', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 7, 'Follow-up & reintegration', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, 'Application', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 2, 'Business training', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 3, 'Business plan', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 4, 'Grant award', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 5, 'Disbursement & mentorship', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, 'Mobilisation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 2, 'Registration', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 3, 'Baseline survey', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 4, 'Health talk', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 5, 'Mentorship circle 1', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 6, 'Mentorship circle 2', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 7, 'YSLA formation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 8, 'YSLA meeting', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 9, 'Male engagement dialogue', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 10, 'Facility referral', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 11, 'Service uptake confirmed', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 12, 'Champion selection', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 13, 'Champion training', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 14, 'Community dialogue', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 15, 'Endline survey', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 16, 'Graduation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 1, 'Mobilisation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 2, 'Registration', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 3, 'Orientation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 4, 'Life skills', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 5, 'Technical training', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 6, 'Attendance tracking', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 7, 'Practical assessment', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 8, 'Certification', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 9, 'Apprenticeship', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 10, 'Grant recommendation', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 1, 'Onboarding', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 2, 'Capacity assessment', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 3, 'Due diligence', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (42, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 4, 'Grant application', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (43, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 5, 'Committee decision', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (44, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 6, 'Contract', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  (45, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 7, 'Disbursement', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

-- participant_stage_event: 8 rows
INSERT INTO `participant_stage_event` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `stage_definition_id`, `local_ref`, `event_date`, `stage_event_status`, `source_channel`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 13, 'm1', '2026-09-27 09:00:00', 'verified', 'mobile', 'Menstrual health & rights — Langas Secondary'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 1, 'm2', '2026-09-27 09:00:00', 'recorded', 'mobile', 'New survivor intake — Zawadi M. (minor)'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 8, 'm3', '2026-09-27 09:00:00', 'recorded', 'mobile', 'Site visit — Peter Otieno retail shop'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 39, 'm4', '2026-09-27 09:00:00', 'disputed', 'mobile', 'Capacity assessment — Sauti ya Mama — Two capacity scores changed after the visit — confirm with the assessor.'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 13, 'm5', '2026-09-27 09:00:00', 'disputed', 'mobile', 'Facility referral day — Kilifi County Hospital — Attendance sheet photo missing — 53 attendees unverified.'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 29, 'm6', '2026-09-27 09:00:00', 'verified', 'mobile', 'Week 9 register — ICT basics, Cohort 3'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 8, 'm7', '2026-09-27 09:00:00', 'recorded', 'mobile', 'Site visit — Rehema Karisa poultry unit'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, 'm8', '2026-09-27 09:00:00', 'verified', 'mobile', 'Court attendance — CRW-VAWG-0142');

-- project: 5 rows
INSERT INTO `project` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `notes`, `donor_id`, `start_date`, `end_date`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'Jasiri business grants', NULL, 1, '2026-01-01', '2026-12-31'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'WROs sub-grant facility', NULL, 3, '2026-01-01', '2026-12-31'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Adolescent SRHR', NULL, 2, '2026-01-01', '2026-12-31'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'VAWG response', NULL, 4, '2026-01-01', '2026-12-31'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Skilling cohorts', NULL, 5, '2026-01-01', '2026-12-31');

-- referral: 8 rows
INSERT INTO `referral` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `from_pillar_id`, `to_pillar_id`, `from_stage_id`, `to_project_id`, `to_partner_institution_id`, `trigger_reason`, `notes`, `source_training_enrollment_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'NEW', NULL, 0, 1, 1, 1, NULL, NULL, 6, 'Accepted shelter placement while legal case proceeds', NULL, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACCEPTED', NULL, 0, 4, 6, 2, NULL, 1, NULL, 'Apprenticeship complete — recommended for a business grant', NULL, 1),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACCEPTED', NULL, 0, 9, 1, 3, NULL, 3, NULL, 'Peer-educator potential after case closure', NULL, NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'NEW', NULL, 0, 7, 1, 2, NULL, 1, NULL, 'Needs own income to leave an unsafe home', NULL, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'NEW', NULL, 0, 6, 3, 6, NULL, 5, NULL, 'Asked to join the ICT basics course', NULL, NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'NEW', NULL, 0, 12, 1, 3, NULL, 3, NULL, 'Adolescent SRH counselling', NULL, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'DECLINED', NULL, 0, 8, 6, 2, NULL, 1, NULL, 'Still in training — refer after certification', NULL, NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'NEW', NULL, 0, 19, 6, 2, NULL, 1, NULL, 'Recommended for a business grant · Catering & pastry (Community centre) · Self-employed', NULL, 5);

-- legal_case: 4 rows
INSERT INTO `vawg_legal_cases` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `case_type_id`, `court_name`, `assigned_officer`, `next_court_date`, `court_file_number`, `ob_number`, `counsellor`, `mediation_attempted`, `mediation_outcome`, `court_status`, `ruling_date`, `outcome_notes`, `advocate_provider_id`, `opened_date`, `closed_date`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, 'Kibera Law Courts', 'Cynthia Chelimo', '2026-10-03', 'CR 2210/26', 'OB/44/2026', 'Mary Achola', 1, 'unresolved', 'in_hearing', NULL, 'Safety plan and shelter referral discussed.', 2, '2026-02-14', NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 3, NULL, NULL, '2026-10-20', NULL, NULL, NULL, 0, NULL, 'mention', NULL, NULL, NULL, '2026-05-02', NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 6, NULL, NULL, '2026-10-22', NULL, NULL, NULL, 0, NULL, 'plea_taken', NULL, NULL, NULL, '2026-09-06', NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 1, NULL, NULL, NULL, NULL, NULL, NULL, 1, 'agreement', 'judgment_delivered', '2026-06-10', NULL, NULL, '2025-12-11', '2026-06-20');

-- mediation_case: 3 rows
INSERT INTO `vawg_mediation_cases` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `case_type_id`, `opened_date`, `mediator`, `respondent_name`, `outcome`, `agreement_terms`, `escalated_to_legal_case_id`, `closed_date`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, '2026-01-20', 'Chief J. Mutua', 'Partner (name on file)', 'escalated', NULL, 1, '2026-02-14'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 20, 1, '2026-06-10', 'Grace Wanjiru', 'Child''s father (name on file)', 'resolved', 'KES 6,000 monthly child maintenance from July 2026; father visits every other Saturday.', NULL, '2026-07-01'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 7, '2026-09-10', 'Amina Wekesa', NULL, NULL, NULL, NULL, NULL);

-- mediation_session: 5 rows
INSERT INTO `vawg_mediation_sessions` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `mediation_case_id`, `session_no`, `session_date`, `outcome`, `adjournment_reason`, `next_session_date`, `venue`, `mediator`, `attended_by`, `respondent_present`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, '2026-01-27', 'held', NULL, '2026-02-05', 'Chief''s office, Kibera', NULL, 'Cynthia Chelimo', 1, 'Parties heard; no agreement.'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, '2026-02-05', 'held', NULL, NULL, 'Chief''s office, Kibera', NULL, 'Cynthia Chelimo', 1, 'Violence continued; survivor chose to report.'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, '2026-06-17', 'held', NULL, '2026-07-01', 'CREAW office, Nairobi', NULL, 'Amina Wekesa', 1, 'Maintenance amount discussed.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 2, '2026-07-01', 'held', NULL, NULL, 'CREAW office, Nairobi', NULL, 'Amina Wekesa', 1, 'Agreement signed by both parties.'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, '2026-09-18', 'adjourned', 'Respondent did not attend', '2026-10-16', 'Police gender desk, Kilimani', NULL, 'Amina Wekesa', 0, NULL);

-- court_session: 9 rows
INSERT INTO `vawg_court_sessions` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `legal_case_id`, `session_no`, `session_type`, `session_date`, `outcome`, `adjournment_reason`, `next_session_date`, `court_name`, `presiding_officer`, `attended_by`, `accused_present`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, 'plea', '2026-03-10', 'held', NULL, '2026-04-14', 'Kibera Law Courts', NULL, 'Cynthia Chelimo', NULL, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, 'mention', '2026-04-14', 'adjourned', 'Accused absent', '2026-05-19', 'Kibera Law Courts', NULL, 'Cynthia Chelimo', 0, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 3, 'mention', '2026-05-19', 'held', NULL, '2026-07-08', 'Kibera Law Courts', NULL, 'Cynthia Chelimo', NULL, NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 4, 'hearing', '2026-07-08', 'held', NULL, '2026-10-03', 'Kibera Law Courts', 'Hon. R. Wanjiku', 'Cynthia Chelimo', NULL, NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, 'plea', '2026-06-03', 'held', NULL, '2026-07-15', NULL, NULL, NULL, NULL, NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 2, 'mention', '2026-07-15', 'adjourned', 'Prosecution witness unavailable', '2026-10-20', NULL, NULL, NULL, NULL, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, 'plea', '2026-09-20', 'held', NULL, '2026-10-22', NULL, NULL, NULL, NULL, NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 1, 'hearing', '2026-03-12', 'held', NULL, '2026-06-10', NULL, NULL, NULL, NULL, NULL),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 2, 'judgment', '2026-06-10', 'judgment_delivered', NULL, NULL, NULL, NULL, NULL, NULL, NULL);

-- counselling_session: 12 rows
INSERT INTO `vawg_counselling_sessions` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `session_no`, `session_date`, `session_type`, `counsellor_provider_id`, `counsellor_user_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, '2026-02-14', 'psychological_first_aid', 1, NULL, 'Initial confidential counselling session.'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, '2026-03-02', 'follow_up', NULL, NULL, 'Confidential counselling session.'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 3, '2026-04-06', 'follow_up', NULL, NULL, 'Confidential counselling session.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 4, '2026-05-11', 'follow_up', NULL, NULL, 'Confidential counselling session.'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 1, '2026-05-04', 'follow_up', NULL, 6, 'Confidential counselling session.'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 2, '2026-06-01', 'follow_up', NULL, 6, 'Confidential counselling session.'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 3, '2026-07-06', 'follow_up', NULL, 6, 'Confidential counselling session.'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 4, '2026-08-03', 'follow_up', NULL, 6, 'Confidential counselling session.'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 5, '2026-09-07', 'follow_up', NULL, 6, 'Confidential counselling session.'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 6, '2026-09-21', 'follow_up', NULL, 6, 'Confidential counselling session.'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 20, 1, '2026-08-18', 'psychological_first_aid', 1, NULL, 'Confidential counselling session.'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 20, 2, '2026-09-15', 'follow_up', NULL, 6, 'Confidential counselling session.');

-- training_enrollment: 5 rows
INSERT INTO `skilling_training_enrollments` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `pathway`, `partner_institution_id`, `trainer_provider_id`, `course_name`, `start_date`, `completion_date`, `training_status`, `current_work_status`, `workstation`, `monthly_salary`, `recommended_for_grant`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'apprenticeship', 7, 3, 'Tailoring & design', '2025-11-09', '2026-04-02', 'completed', 'self_employed', 'Tailoring workshop, Mathare', 18000, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'community_center', NULL, NULL, 'ICT basics', '2026-07-15', NULL, 'ongoing', NULL, NULL, NULL, 0),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'tvet', 1, NULL, 'Electrical installation', '2026-01-12', '2026-07-30', 'completed', 'employed', 'Solar installer, Eldoret', 24000, 0),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'apprenticeship', NULL, NULL, 'Hairdressing & beauty', '2026-02-01', '2026-05-15', 'dropped_out', 'seeking_work', NULL, NULL, 0),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 19, 'community_center', 7, NULL, 'Catering & pastry', '2026-03-02', '2026-08-28', 'completed', 'self_employed', 'Food kiosk, Kibera', NULL, 1);

-- programme_activity_sessions: 4 rows
INSERT INTO `programme_activity_sessions` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `enrollment_id`, `programme_activity_id`, `programme_activity_content_id`, `session_date`, `venue`, `content_summary`, `facilitator_user_id`, `facilitator_provider_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 4, NULL, '2026-09-24', 'Kilifi County Hospital', 'Facility referral day', NULL, 1, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 4, 11, '2026-07-01', 'Kibera Ward Office', NULL, 9, NULL, 'Quarter-opening health talk.'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 1, 1, '2026-08-20', 'Kibera Ward Office', NULL, 9, NULL, 'Community-wide YSLA meeting.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, NULL, 5, 15, '2026-08-01', 'Rift Valley Technical', NULL, 9, NULL, 'Life-skills session for TVET trainees.');

-- programme_activity_attendance: 4 rows
INSERT INTO `programme_activity_attendance` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `session_id`, `participant_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 5),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 5),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 4),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 5);

-- grant_application: 4 rows
INSERT INTO `wee_grants` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `project_id`, `participant_id`, `organisation_id`, `requested_amount`, `grant_type`, `application_document_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'APPROVED', NULL, 0, 1, 3, NULL, 60000, 'staggered_by_milestone', NULL, 'Retail shop, Kondele Market'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'REVIEWED', NULL, 0, 1, 2, NULL, 45000, 'staggered_by_milestone', NULL, 'Poultry farming'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'PREPARED', NULL, 0, 1, 4, NULL, 38000, 'staggered_by_milestone', NULL, 'Tailoring workshop'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'PREPARED', NULL, 0, 1, 9, NULL, 42000, 'staggered_by_milestone', NULL, 'Business training');

-- grant_award: 1 rows
INSERT INTO `wee_grant_awards` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `application_id`, `amount_awarded`, `currency`, `sector_id`, `contract_start`, `contract_end`, `grant_lifecycle_status`, `contract_document_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 55000, 'KES', 3, '2026-05-15', '2027-05-14', 'active', NULL);

-- grant_disbursement: 1 rows
INSERT INTO `wee_grant_disbursements` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `grant_id`, `amount`, `percentage_of_total`, `disbursement_date`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 27500, 50, '2026-05-20', 'First tranche');

-- narrative_report: 6 rows
INSERT INTO `narrative_report` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `project_id`, `reporting_period_start`, `reporting_period_end`, `submitted_date`, `report_status`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, '2026-07-01', '2026-09-30', NULL, 'overdue', 'SRHR narrative report — Q2'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, '2026-07-01', '2026-09-30', NULL, 'pending', 'VAWG quarterly data return'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, '2026-07-01', '2026-09-30', NULL, 'pending', 'Tumaini WRN compliance report'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, '2026-07-01', '2026-09-30', NULL, 'pending', 'VAWG narrative report — Q3'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, '2026-07-01', '2026-09-30', NULL, 'pending', 'Skilling cohort 2 completion report'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, '2026-07-01', '2026-09-30', '2026-08-28', 'submitted', 'WEE financial report — H1');

-- grant_report: 1 rows
INSERT INTO `wee_grant_reports` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `grant_award_id`, `reporting_period_start`, `reporting_period_end`, `due_date`, `submitted_date`, `document_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, '2026-04-01', '2026-06-30', '2026-08-30', NULL, NULL, 'Peter Otieno grant report — Q2');

-- audit_logs: 12 rows
INSERT INTO `audit_logs` (`id`, `entity_type`, `entity_id`, `action`, `source`, `performed_by`, `performed_at`, `endpoint`, `event_name`, `input_payload`, `previous_state`, `new_state`) VALUES
  (1, 'referral', 1, 'CREATE', 'HTTP', 7, '2026-09-27 09:00:00', NULL, NULL, NULL, NULL, NULL),
  (2, 'referral', 3, 'CREATE', 'HTTP', 7, '2026-09-27 09:00:00', NULL, NULL, NULL, NULL, NULL),
  (3, 'referral', 4, 'CREATE', 'HTTP', 6, '2026-09-27 09:00:00', NULL, NULL, NULL, NULL, NULL),
  (4, 'referral', 5, 'CREATE', 'HTTP', 9, '2026-09-27 09:00:00', NULL, NULL, NULL, NULL, NULL),
  (5, 'referral', 6, 'CREATE', 'HTTP', 7, '2026-09-27 09:00:00', NULL, NULL, NULL, NULL, NULL),
  (6, 'referral', 7, 'CREATE', 'HTTP', 10, '2026-09-27 09:00:00', NULL, NULL, NULL, NULL, NULL),
  (7, 'grant_application', 2, 'UPDATE', 'HTTP', 4, '2026-09-27 09:00:00', '/grants/:id', NULL, NULL, '{"status":"ACTIVE"}', '{"status":"PREPARED"}'),
  (8, 'grant_application', 2, 'UPDATE', 'HTTP', 3, '2026-09-27 09:00:00', '/grants/:id', NULL, NULL, '{"status":"PREPARED"}', '{"status":"REVIEWED"}'),
  (9, 'grant_application', 3, 'UPDATE', 'HTTP', 4, '2026-09-27 09:00:00', '/grants/:id', NULL, NULL, '{"status":"ACTIVE"}', '{"status":"PREPARED"}'),
  (10, 'grant_application', 4, 'UPDATE', 'HTTP', 3, '2026-09-27 09:00:00', '/grants/:id', NULL, NULL, '{"status":"ACTIVE"}', '{"status":"PREPARED"}'),
  (11, 'referral', 2, 'CREATE', 'KAFKA', NULL, '2026-04-02 10:00:00', NULL, 'skilling.grant_recommended', NULL, NULL, NULL),
  (12, 'referral', 8, 'CREATE', 'HTTP', 10, '2026-09-02 08:30:00', NULL, NULL, NULL, NULL, NULL);

-- -----------------------------------------------------------------------------
-- Field app seed data (2026-10-25). Backfills the columns added for the API on
-- the rows above, then fills the new tables. Option lists come from the app's
-- mock reference data (app/src/mock/assets/mock/reference.json).
-- -----------------------------------------------------------------------------

-- user: titles, offline saving and first-login flags
UPDATE `user` SET `title` = 'System administrator', `offline_saving_allowed` = 0, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `user` SET `title` = 'Head of MERL', `offline_saving_allowed` = 0, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `user` SET `title` = 'WEE pillar lead', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `user` SET `title` = 'Enterprise officer', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `user` SET `title` = 'VAWG pillar lead', `offline_saving_allowed` = 0, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `user` SET `title` = 'Case officer & counsellor', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `user` SET `title` = 'Case officer', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `user` SET `title` = 'WROs pillar lead', `offline_saving_allowed` = 0, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 8;
UPDATE `user` SET `title` = 'SRHR pillar lead', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 9;
UPDATE `user` SET `title` = 'Skilling pillar lead', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 10;
UPDATE `user` SET `title` = 'Data entry clerk', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 11;
UPDATE `user` SET `title` = 'Community volunteer · Youth facilitator', `offline_saving_allowed` = 1, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 12;
UPDATE `user` SET `title` = 'Portal viewer', `offline_saving_allowed` = 0, `password_change_required` = 1, `updated_at` = `updated_at` WHERE `id` = 13;
UPDATE `user` SET `title` = 'External assessor', `offline_saving_allowed` = 0, `password_change_required` = 0, `updated_at` = `updated_at` WHERE `id` = 14;

-- pillar: how the app shows each pipeline
UPDATE `pillar` SET `stage_display` = 'PIPELINE', `service_path_list` = 'VAWG_SERVICE_PATH', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `pillar` SET `stage_display` = 'PIPELINE', `updated_at` = `updated_at` WHERE `id` = 2;

-- Codes for lookups the API serves from their own tables.
UPDATE `business_sector` SET `code` = 'TAILORING_TEXTILES', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `business_sector` SET `code` = 'AGRIBUSINESS', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `business_sector` SET `code` = 'RETAIL', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `business_sector` SET `code` = 'FOOD_BEVERAGE', `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `business_sector` SET `code` = 'BEAUTY', `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `business_sector` SET `code` = 'ARTS_CRAFTS', `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `business_sector` SET `code` = 'TRANSPORT_LOGISTICS', `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `business_sector` SET `code` = 'TECHNOLOGY', `updated_at` = `updated_at` WHERE `id` = 8;
UPDATE `business_sector` SET `code` = 'OTHER', `updated_at` = `updated_at` WHERE `id` = 9;
UPDATE `case_type` SET `code` = 'CUSTODY_MAINTENANCE', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `case_type` SET `code` = 'IPV_PHYSICAL', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `case_type` SET `code` = 'IPV_EMOTIONAL', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `case_type` SET `code` = 'IPV_VERBAL', `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `case_type` SET `code` = 'IPV_ECONOMIC', `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `case_type` SET `code` = 'SEXUAL_VIOLENCE', `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `case_type` SET `code` = 'DIVORCE', `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `programme_activities` SET `code` = 'YSLA_MEETING', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `programme_activities` SET `code` = 'MENTORSHIP', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `programme_activities` SET `code` = 'MALE_ENGAGEMENT', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `programme_activities` SET `code` = 'HEALTH_TALK', `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `programme_activities` SET `code` = 'LIFE_SKILLS_SESSION', `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `programme_activity_contents` SET `code` = 'SAVINGS_CYCLE', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `programme_activity_contents` SET `code` = 'LOAN_RULES', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `programme_activity_contents` SET `code` = 'GROUP_GOVERNANCE', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `programme_activity_contents` SET `code` = 'SHARE_OUT', `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `programme_activity_contents` SET `code` = 'GOAL_SETTING', `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `programme_activity_contents` SET `code` = 'SELF_ESTEEM', `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `programme_activity_contents` SET `code` = 'HEALTHY_RELATIONSHIPS', `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `programme_activity_contents` SET `code` = 'POSITIVE_MASCULINITY', `updated_at` = `updated_at` WHERE `id` = 8;
UPDATE `programme_activity_contents` SET `code` = 'GBV_PREVENTION', `updated_at` = `updated_at` WHERE `id` = 9;
UPDATE `programme_activity_contents` SET `code` = 'CONSENT', `updated_at` = `updated_at` WHERE `id` = 10;
UPDATE `programme_activity_contents` SET `code` = 'MENSTRUAL_HEALTH', `updated_at` = `updated_at` WHERE `id` = 11;
UPDATE `programme_activity_contents` SET `code` = 'CONTRACEPTION', `updated_at` = `updated_at` WHERE `id` = 12;
UPDATE `programme_activity_contents` SET `code` = 'HIV_STIS', `updated_at` = `updated_at` WHERE `id` = 13;
UPDATE `programme_activity_contents` SET `code` = 'CONSENT_GBV', `updated_at` = `updated_at` WHERE `id` = 14;
UPDATE `programme_activity_contents` SET `code` = 'WORKPLACE_CONDUCT', `updated_at` = `updated_at` WHERE `id` = 15;
UPDATE `programme_activity_contents` SET `code` = 'BUDGETING', `updated_at` = `updated_at` WHERE `id` = 16;
UPDATE `programme_activity_contents` SET `code` = 'COMMUNICATION', `updated_at` = `updated_at` WHERE `id` = 17;

-- case_type: 2 rows (added for the field app's case types)
INSERT INTO `case_type` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `requires_p3_prc_forms`, `default_route`, `code`) VALUES
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Child marriage', 0, 'court_direct', 'CHILD_MARRIAGE'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'FGM', 1, 'court_direct', 'FGM');

-- participant: CREAW IDs, age brackets and registration details
UPDATE `participant` SET `creaw_id` = CONCAT('C-', 11011400 + `id`), `updated_at` = `updated_at`;
UPDATE `participant` SET `age_bracket` = 'AGE_25_29', `registered_at` = '2026-01-20 08:45:00', `consent_captured_at` = '2026-01-20 08:45:00', `registered_by` = 6, `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `participant` SET `age_bracket` = 'AGE_30_34', `registered_at` = '2026-03-02 21:00:00', `consent_captured_at` = '2026-03-02 21:00:00', `registered_by` = 4, `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `participant` SET `age_bracket` = 'AGE_35_39', `registered_at` = '2026-01-19 21:00:00', `consent_captured_at` = '2026-01-19 21:00:00', `registered_by` = 4, `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `participant` SET `age_bracket` = 'AGE_20_24', `registered_at` = '2025-11-08 21:00:00', `consent_captured_at` = '2025-11-08 21:00:00', `registered_by` = 10, `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `participant` SET `age_bracket` = 'AGE_20_24', `registered_at` = '2026-01-10 10:00:00', `consent_captured_at` = '2026-01-10 10:00:00', `registered_by` = 10, `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `participant` SET `age_bracket` = 'AGE_25_29', `registered_at` = '2026-05-01 21:00:00', `consent_captured_at` = '2026-05-01 21:00:00', `registered_by` = 7, `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `participant` SET `age_bracket` = 'AGE_20_24', `registered_at` = '2026-07-14 21:00:00', `consent_captured_at` = '2026-07-14 21:00:00', `registered_by` = 10, `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `participant` SET `age_bracket` = 'AGE_20_24', `registered_at` = '2025-12-10 21:00:00', `consent_captured_at` = '2025-12-10 21:00:00', `registered_by` = 7, `updated_at` = `updated_at` WHERE `id` = 8;
UPDATE `participant` SET `age_bracket` = 'AGE_30_34', `registered_at` = '2026-08-17 21:00:00', `consent_captured_at` = '2026-08-17 21:00:00', `registered_by` = 4, `updated_at` = `updated_at` WHERE `id` = 9;
UPDATE `participant` SET `age_bracket` = 'AGE_15_19', `registered_at` = '2026-09-05 21:00:00', `consent_captured_at` = '2026-09-05 21:00:00', `registered_by` = 7, `updated_at` = `updated_at` WHERE `id` = 10;

-- external_provider: organisation, title and county for the people picker
UPDATE `external_provider` SET `organisation_name` = 'Nairobi Women''s Hospital — GBV Recovery Centre', `title` = 'Psychologist', `county_id` = 1, `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `external_provider` SET `organisation_name` = 'CREAW Legal Aid Network', `title` = 'Pro bono advocate', `county_id` = 1, `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `external_provider` SET `organisation_name` = 'Rift Valley Technical Training Institute', `title` = 'Electrical instructor', `county_id` = 7, `updated_at` = `updated_at` WHERE `id` = 3;

-- external_provider: 2 rows
INSERT INTO `external_provider` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `first_name`, `middle_name`, `last_name`, `provider_type`, `service_description`, `affiliated_institution_id`, `phone_number`, `email`, `notes`, `organisation_name`, `title`, `county_id`) VALUES
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Joseph', NULL, 'Mutua', 'mediator', 'Community mediation of family disputes', NULL, '0722 118 904', NULL, NULL, 'Kibra Sub-County Administration', 'Area chief, Laini Saba', 1),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'Kevin', NULL, 'Omondi', 'trainer', 'Business skills and stock management training', NULL, '0733 905 221', 'kevin.omondi@kbdc.example', NULL, 'Kisumu Business Development Centre', 'Business skills trainer', 10);

-- provider_service: 5 rows
INSERT INTO `provider_service` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `provider_id`, `service_code`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'PSYCHOSOCIAL'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'LEGAL'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'TECHNICAL_TRAINING'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'MEDIATION'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 'BUSINESS_TRAINING');

-- role: 7 rows (field roles; USER_ROLE in GET /reference is built from this table)
INSERT INTO `role` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `name`, `description`, `is_system_role`) VALUES
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'LEGAL_OFFICER', 'Legal Officer', NULL, 0),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'MEDIATOR', 'Mediator', NULL, 0),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ENTERPRISE_OFFICER', 'Enterprise Officer', NULL, 0),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'TRAINER', 'Trainer', NULL, 0),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'YOUTH_FACILITATOR', 'Youth Facilitator', NULL, 0),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'SKILLING_OFFICER', 'Skilling Officer', NULL, 0),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'PROGRAMME_OFFICER', 'Programme Officer', NULL, 0);

-- permission: 6 rows
INSERT INTO `permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `module`, `name`, `description`) VALUES
  (51, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GROUP_VIEW', 'FIELD', 'View groups', 'See SRHR groups and WEE cohorts with their members.'),
  (52, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GROUP_MANAGE', 'FIELD', 'Manage groups', 'Submit groups and record their sessions and attendance.'),
  (53, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GROUP_APPROVE', 'FIELD', 'Approve groups', 'Approve or reject a submitted group.'),
  (54, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'RISK_ASSESSMENT_LOG', 'VAWG', 'Log risk assessment', 'Record a VAWG risk assessment and safety plan.'),
  (55, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'GRADUATION_APPROVE', 'WEE', 'Approve graduation', 'Approve a WEE graduation recommendation.'),
  (56, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'REVEAL_LOG_VIEW', 'SENSITIVE', 'View reveal log', 'See who unmasked which sensitive value.');

-- role_permission: 121 rows (new permissions and field roles)
INSERT INTO `role_permission` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `role_id`, `permission_id`) VALUES
  (172, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 51),
  (173, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 52),
  (174, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 53),
  (175, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 54),
  (176, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 55),
  (177, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 56),
  (178, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 51),
  (179, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 56),
  (180, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 51),
  (181, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 52),
  (182, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 53),
  (183, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 54),
  (184, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 55),
  (185, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 56),
  (186, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 51),
  (187, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 52),
  (188, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 54),
  (189, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 54),
  (190, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 51),
  (191, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 56),
  (192, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 51),
  (193, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 52),
  (194, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 1),
  (195, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 7),
  (196, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 8),
  (197, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 35),
  (198, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 36),
  (199, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 38),
  (200, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 39),
  (201, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 44),
  (202, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 45),
  (203, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 51),
  (204, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 11),
  (205, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 12),
  (206, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 13),
  (207, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 49),
  (208, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 1),
  (209, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 7),
  (210, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 8),
  (211, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 35),
  (212, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 36),
  (213, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 38),
  (214, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 39),
  (215, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 44),
  (216, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 45),
  (217, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 51),
  (218, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 49),
  (219, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 50),
  (220, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 13, 11),
  (221, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 1),
  (222, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 7),
  (223, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 8),
  (224, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 35),
  (225, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 36),
  (226, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 38),
  (227, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 39),
  (228, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 44),
  (229, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 45),
  (230, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 51),
  (231, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 16),
  (232, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 17),
  (233, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 26),
  (234, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 52),
  (235, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 27),
  (236, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 14, 28),
  (237, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 1),
  (238, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 7),
  (239, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 8),
  (240, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 35),
  (241, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 36),
  (242, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 38),
  (243, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 39),
  (244, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 44),
  (245, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 45),
  (246, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 51),
  (247, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 27),
  (248, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 28),
  (249, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 15, 52),
  (250, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 1),
  (251, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 7),
  (252, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 8),
  (253, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 35),
  (254, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 36),
  (255, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 38),
  (256, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 39),
  (257, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 44),
  (258, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 45),
  (259, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 51),
  (260, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 27),
  (261, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 28),
  (262, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 16, 52),
  (263, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 1),
  (264, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 7),
  (265, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 8),
  (266, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 35),
  (267, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 36),
  (268, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 38),
  (269, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 39),
  (270, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 44),
  (271, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 45),
  (272, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 51),
  (273, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 29),
  (274, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 30),
  (275, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 27),
  (276, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 28),
  (277, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 1),
  (278, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 7),
  (279, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 8),
  (280, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 35),
  (281, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 36),
  (282, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 38),
  (283, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 39),
  (284, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 44),
  (285, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 45),
  (286, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 51),
  (287, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 52),
  (288, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 53),
  (289, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 27),
  (290, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 28),
  (291, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 55),
  (292, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 37);

-- user_role: 9 rows
INSERT INTO `user_role` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `user_id`, `role_id`, `pillar_id`) VALUES
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 12, 1),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 13, 1),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 13, 1),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 14, 2),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 15, 2),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 16, 3),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 10, 17, 6),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 18, 3),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 18, 2);

-- stage_definition: codes for the version 1 stages (kept for the history that points at them)
UPDATE `stage_definition` SET `code` = 'INTAKE', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `stage_definition` SET `code` = 'SCREENING_RISK_ASSESSMENT', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `stage_definition` SET `code` = 'PSYCHOSOCIAL_COUNSELLING', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `stage_definition` SET `code` = 'LEGAL_AID_REPRESENTATION', `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `stage_definition` SET `code` = 'COURT_PROCESS', `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `stage_definition` SET `code` = 'CASE_CONCLUSION', `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `stage_definition` SET `code` = 'FOLLOW_UP_REINTEGRATION', `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `stage_definition` SET `code` = 'APPLICATION', `updated_at` = `updated_at` WHERE `id` = 8;
UPDATE `stage_definition` SET `code` = 'BUSINESS_TRAINING', `updated_at` = `updated_at` WHERE `id` = 9;
UPDATE `stage_definition` SET `code` = 'BUSINESS_PLAN', `updated_at` = `updated_at` WHERE `id` = 10;
UPDATE `stage_definition` SET `code` = 'GRANT_AWARD', `updated_at` = `updated_at` WHERE `id` = 11;
UPDATE `stage_definition` SET `code` = 'DISBURSEMENT_MENTORSHIP', `updated_at` = `updated_at` WHERE `id` = 12;
UPDATE `stage_definition` SET `code` = 'MOBILISATION', `updated_at` = `updated_at` WHERE `id` = 13;
UPDATE `stage_definition` SET `code` = 'REGISTRATION', `updated_at` = `updated_at` WHERE `id` = 14;
UPDATE `stage_definition` SET `code` = 'BASELINE_SURVEY', `updated_at` = `updated_at` WHERE `id` = 15;
UPDATE `stage_definition` SET `code` = 'HEALTH_TALK', `updated_at` = `updated_at` WHERE `id` = 16;
UPDATE `stage_definition` SET `code` = 'MENTORSHIP_CIRCLE_1', `updated_at` = `updated_at` WHERE `id` = 17;
UPDATE `stage_definition` SET `code` = 'MENTORSHIP_CIRCLE_2', `updated_at` = `updated_at` WHERE `id` = 18;
UPDATE `stage_definition` SET `code` = 'YSLA_FORMATION', `updated_at` = `updated_at` WHERE `id` = 19;
UPDATE `stage_definition` SET `code` = 'YSLA_MEETING', `updated_at` = `updated_at` WHERE `id` = 20;
UPDATE `stage_definition` SET `code` = 'MALE_ENGAGEMENT_DIALOGUE', `updated_at` = `updated_at` WHERE `id` = 21;
UPDATE `stage_definition` SET `code` = 'FACILITY_REFERRAL', `updated_at` = `updated_at` WHERE `id` = 22;
UPDATE `stage_definition` SET `code` = 'SERVICE_UPTAKE_CONFIRMED', `updated_at` = `updated_at` WHERE `id` = 23;
UPDATE `stage_definition` SET `code` = 'CHAMPION_SELECTION', `updated_at` = `updated_at` WHERE `id` = 24;
UPDATE `stage_definition` SET `code` = 'CHAMPION_TRAINING', `updated_at` = `updated_at` WHERE `id` = 25;
UPDATE `stage_definition` SET `code` = 'COMMUNITY_DIALOGUE', `updated_at` = `updated_at` WHERE `id` = 26;
UPDATE `stage_definition` SET `code` = 'ENDLINE_SURVEY', `updated_at` = `updated_at` WHERE `id` = 27;
UPDATE `stage_definition` SET `code` = 'GRADUATION', `updated_at` = `updated_at` WHERE `id` = 28;
UPDATE `stage_definition` SET `code` = 'MOBILISATION', `updated_at` = `updated_at` WHERE `id` = 29;
UPDATE `stage_definition` SET `code` = 'REGISTRATION', `updated_at` = `updated_at` WHERE `id` = 30;
UPDATE `stage_definition` SET `code` = 'ORIENTATION', `updated_at` = `updated_at` WHERE `id` = 31;
UPDATE `stage_definition` SET `code` = 'LIFE_SKILLS', `updated_at` = `updated_at` WHERE `id` = 32;
UPDATE `stage_definition` SET `code` = 'TECHNICAL_TRAINING', `updated_at` = `updated_at` WHERE `id` = 33;
UPDATE `stage_definition` SET `code` = 'ATTENDANCE_TRACKING', `updated_at` = `updated_at` WHERE `id` = 34;
UPDATE `stage_definition` SET `code` = 'PRACTICAL_ASSESSMENT', `updated_at` = `updated_at` WHERE `id` = 35;
UPDATE `stage_definition` SET `code` = 'CERTIFICATION', `updated_at` = `updated_at` WHERE `id` = 36;
UPDATE `stage_definition` SET `code` = 'APPRENTICESHIP', `updated_at` = `updated_at` WHERE `id` = 37;
UPDATE `stage_definition` SET `code` = 'GRANT_RECOMMENDATION', `updated_at` = `updated_at` WHERE `id` = 38;
UPDATE `stage_definition` SET `code` = 'ONBOARDING', `updated_at` = `updated_at` WHERE `id` = 39;
UPDATE `stage_definition` SET `code` = 'CAPACITY_ASSESSMENT', `updated_at` = `updated_at` WHERE `id` = 40;
UPDATE `stage_definition` SET `code` = 'DUE_DILIGENCE', `updated_at` = `updated_at` WHERE `id` = 41;
UPDATE `stage_definition` SET `code` = 'GRANT_APPLICATION', `updated_at` = `updated_at` WHERE `id` = 42;
UPDATE `stage_definition` SET `code` = 'COMMITTEE_DECISION', `updated_at` = `updated_at` WHERE `id` = 43;
UPDATE `stage_definition` SET `code` = 'CONTRACT', `updated_at` = `updated_at` WHERE `id` = 44;
UPDATE `stage_definition` SET `code` = 'DISBURSEMENT', `updated_at` = `updated_at` WHERE `id` = 45;
UPDATE `pipeline_definition` SET `status` = 'SUPERSEDED', `status_description` = 'Replaced by the version 2 field pipeline', `updated_at` = `updated_at` WHERE `id` IN (1, 2, 3, 4);

-- pipeline_definition: 4 rows
INSERT INTO `pipeline_definition` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `version`) VALUES
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'VAWG field pathway', 2),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'WEE field pathway', 2),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'SRHR field pathway', 2),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Skilling field pathway', 2);

-- stage_definition: 37 rows (version 2 field pipelines)
INSERT INTO `stage_definition` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pipeline_id`, `step_no`, `name`, `description`, `trigger_description`, `key_activities`, `documents_needed`, `system_tool`, `typical_duration`, `completion_criteria`, `leads_to_pillar_id`, `code`, `is_optional`) VALUES
  (46, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 1, 'Intake', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'INTAKE', 0),
  (47, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 2, 'Risk Assessment', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'RISK_ASSESSMENT', 1),
  (48, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 3, 'Support Plan', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'SUPPORT_PLAN', 1),
  (49, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 4, 'Service Referral', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'SERVICE_REFERRAL', 1),
  (50, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 5, 'Follow-up', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'FOLLOW_UP', 1),
  (51, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 6, 'Case Closed', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'CASE_CLOSED', 1),
  (52, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 1, 'Needs Assessment', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'NEEDS_ASSESSMENT', 0),
  (53, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 2, 'Financial Literacy', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'FINANCIAL_LITERACY', 1),
  (54, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 3, 'Grant Application', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'GRANT_APPLICATION', 1),
  (55, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 4, 'BDS Support', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'BDS_SUPPORT', 1),
  (56, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 5, 'Graduation', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'GRADUATION', 1),
  (57, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 1, 'Enrolment', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ENROLMENT', 0),
  (58, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 2, 'Baseline', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'BASELINE', 1),
  (59, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 3, 'Orientation', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ORIENTATION', 1),
  (60, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 4, 'Menstrual health', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'MENSTRUAL_HEALTH', 1),
  (61, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 5, 'Puberty', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'PUBERTY', 1),
  (62, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 6, 'Relationships', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'RELATIONSHIPS', 1),
  (63, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 7, 'Consent & GBV', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'CONSENT_GBV', 1),
  (64, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 8, 'Contraception', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'CONTRACEPTION', 1),
  (65, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 9, 'Mentorship Session', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'MENTORSHIP_SESSION', 1),
  (66, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 10, 'HIV & STIs', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'HIV_STIS', 1),
  (67, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 11, 'Service linkage', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'SERVICE_LINKAGE', 1),
  (68, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 12, 'Economic skills', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ECONOMIC_SKILLS', 1),
  (69, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 13, 'Peer leadership', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'PEER_LEADERSHIP', 1),
  (70, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 14, 'Community action', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'COMMUNITY_ACTION', 1),
  (71, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 15, 'Endline', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ENDLINE', 1),
  (72, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 16, 'Graduation', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'GRADUATION', 1),
  (73, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 1, 'Application', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'APPLICATION', 0),
  (74, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 2, 'Screening', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'SCREENING', 1),
  (75, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 3, 'Enrolment', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ENROLMENT', 1),
  (76, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 4, 'Orientation', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ORIENTATION', 1),
  (77, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 5, 'Training Placement', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'TRAINING_PLACEMENT', 1),
  (78, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 6, 'Apprenticeship', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'APPRENTICESHIP', 1),
  (79, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 7, 'Mid-term review', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'MID_TERM_REVIEW', 1),
  (80, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 8, 'Assessment', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'ASSESSMENT', 1),
  (81, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 9, 'Certification', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, NULL, 'CERTIFICATION', 1),
  (82, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 10, 'Recommended → WEE', NULL, NULL, NULL, NULL, 'Field app', NULL, NULL, 2, 'RECOMMENDED_TO_WEE', 1);

-- enrollment: status, current stage, enrolment answers and activity dates
UPDATE `enrollment` SET `enrollment_status` = 'OPEN', `current_stage_id` = 49, `answers` = '{"violenceTypes": ["PHYSICAL", "EMOTIONAL"], "referralSource": "POLICE", "servicePaths": ["COUNSELLING", "MEDIATION"]}', `enrolled_at` = '2026-01-20 09:30:00', `enrolled_by` = 6, `last_activity_at` = '2026-09-20 10:15:00', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `enrollment` SET `enrollment_status` = 'PENDING', `current_stage_id` = 54, `answers` = '{"businessSector": "AGRIBUSINESS", "businessStage": "STARTUP", "monthlyIncome": 9000, "savingsGroupMember": true}', `enrolled_at` = '2026-03-03 10:00:00', `enrolled_by` = 4, `last_activity_at` = '2026-09-18 15:00:00', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `enrollment` SET `enrollment_status` = 'ACTIVE', `current_stage_id` = 55, `answers` = '{"businessSector": "RETAIL", "businessStage": "GROWING", "monthlyIncome": 22000, "savingsGroupMember": true}', `enrolled_at` = '2026-01-20 11:00:00', `enrolled_by` = 4, `last_activity_at` = '2026-09-15 16:00:00', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `enrollment` SET `enrollment_status` = 'GRANT_READY', `current_stage_id` = 82, `answers` = '{"course": "TAILORING", "institution": "Mathare Skills Centre", "highestEducation": "SECONDARY", "referToWeeOnCompletion": true}', `enrolled_at` = '2025-11-09 09:00:00', `enrolled_by` = 10, `last_activity_at` = '2026-04-02 10:00:00', `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `enrollment` SET `enrollment_status` = 'PENDING', `current_stage_id` = 54, `answers` = '{"businessSector": "TAILORING_TEXTILES", "businessStage": "STARTUP", "monthlyIncome": 18000, "savingsGroupMember": false}', `enrolled_at` = '2026-04-10 09:00:00', `enrolled_by` = 4, `last_activity_at` = '2026-08-28 12:00:00', `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `enrollment` SET `enrollment_status` = 'ACTIVE', `current_stage_id` = 69, `answers` = '{"schoolStatus": "OUT_OF_SCHOOL", "youthGroup": "Langas Youth Circle", "guardianConsent": false}', `enrolled_at` = '2026-01-28 14:00:00', `enrolled_by` = 12, `last_activity_at` = '2026-09-24 11:00:00', `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `enrollment` SET `enrollment_status` = 'OPEN', `current_stage_id` = 48, `answers` = '{"violenceTypes": ["EMOTIONAL", "ECONOMIC"], "referralSource": "SELF", "servicePaths": ["COUNSELLING", "LEGAL"]}', `enrolled_at` = '2026-05-02 10:00:00', `enrolled_by` = 7, `last_activity_at` = '2026-09-21 12:00:00', `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `enrollment` SET `enrollment_status` = 'IN_TRAINING', `current_stage_id` = 77, `answers` = '{"course": "ICT", "institution": "Thika Town Community Centre", "highestEducation": "SECONDARY", "referToWeeOnCompletion": false}', `enrolled_at` = '2026-07-15 09:00:00', `enrolled_by` = 10, `last_activity_at` = '2026-09-11 16:00:00', `updated_at` = `updated_at` WHERE `id` = 8;
UPDATE `enrollment` SET `enrollment_status` = 'CLOSED', `current_stage_id` = 51, `answers` = '{"violenceTypes": ["PHYSICAL"], "referralSource": "COMMUNITY", "servicePaths": ["LEGAL", "MEDIATION"]}', `enrolled_at` = '2025-12-11 10:00:00', `enrolled_by` = 7, `last_activity_at` = '2026-06-20 15:00:00', `updated_at` = `updated_at` WHERE `id` = 9;
UPDATE `enrollment` SET `enrollment_status` = 'ACTIVE', `current_stage_id` = 65, `answers` = '{"schoolStatus": "OUT_OF_SCHOOL", "youthGroup": "Nyalenda Mentorship Circle", "guardianConsent": false}', `enrolled_at` = '2026-06-25 10:00:00', `enrolled_by` = 12, `last_activity_at` = '2026-09-17 17:00:00', `updated_at` = `updated_at` WHERE `id` = 10;
UPDATE `enrollment` SET `enrollment_status` = 'PENDING', `current_stage_id` = 54, `answers` = '{"businessSector": "FOOD_BEVERAGE", "businessStage": "IDEA", "monthlyIncome": 7000, "savingsGroupMember": true}', `enrolled_at` = '2026-08-18 10:00:00', `enrolled_by` = 4, `last_activity_at` = '2026-09-12 13:00:00', `updated_at` = `updated_at` WHERE `id` = 11;
UPDATE `enrollment` SET `enrollment_status` = 'OPEN', `current_stage_id` = 49, `answers` = '{"violenceTypes": ["SEXUAL"], "referralSource": "HEALTH_FACILITY", "servicePaths": ["COUNSELLING", "LEGAL"]}', `enrolled_at` = '2026-09-06 10:00:00', `enrolled_by` = 7, `last_activity_at` = '2026-09-13 15:30:00', `updated_at` = `updated_at` WHERE `id` = 12;
UPDATE `enrollment` SET `enrollment_status` = 'CERTIFIED', `current_stage_id` = 81, `answers` = '{"course": "ELECTRICAL", "institution": "Rift Valley Technical Training Institute", "highestEducation": "SECONDARY", "referToWeeOnCompletion": false}', `enrolled_at` = '2026-01-12 09:00:00', `enrolled_by` = 10, `last_activity_at` = '2026-07-30 12:00:00', `updated_at` = `updated_at` WHERE `id` = 17;
UPDATE `enrollment` SET `enrollment_status` = 'DROPPED_OUT', `current_stage_id` = 77, `answers` = '{"course": "HAIRDRESSING", "institution": "Salon Bella, Kisumu", "highestEducation": "PRIMARY", "referToWeeOnCompletion": false}', `enrolled_at` = '2026-02-01 09:00:00', `enrolled_by` = 10, `last_activity_at` = '2026-05-15 12:00:00', `updated_at` = `updated_at` WHERE `id` = 18;
UPDATE `enrollment` SET `enrollment_status` = 'GRANT_READY', `current_stage_id` = 82, `answers` = '{"course": "CATERING", "institution": "Mathare Skills Centre", "highestEducation": "SECONDARY", "referToWeeOnCompletion": true}', `enrolled_at` = '2026-03-02 09:00:00', `enrolled_by` = 10, `last_activity_at` = '2026-09-02 08:30:00', `updated_at` = `updated_at` WHERE `id` = 19;
UPDATE `enrollment` SET `enrollment_status` = 'OPEN', `current_stage_id` = 48, `answers` = '{"violenceTypes": ["EMOTIONAL", "ECONOMIC"], "referralSource": "SELF", "servicePaths": ["COUNSELLING", "MEDIATION"]}', `enrolled_at` = '2026-06-10 09:00:00', `enrolled_by` = 7, `last_activity_at` = '2026-09-15 12:00:00', `updated_at` = `updated_at` WHERE `id` = 20;
UPDATE `enrollment` SET `enrolled_at` = `created_at`, `enrolled_by` = 8, `updated_at` = `updated_at` WHERE `id` BETWEEN 13 AND 16;

-- grant_application: link to the WEE enrolment and the requested disbursement mode
UPDATE `wee_grants` SET `enrollment_id` = 3, `disbursement_mode` = 'STAGGERED', `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `wee_grants` SET `enrollment_id` = 2, `disbursement_mode` = 'STAGGERED', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `wee_grants` SET `enrollment_id` = 5, `disbursement_mode` = 'STAGGERED', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `wee_grants` SET `enrollment_id` = 11, `disbursement_mode` = 'STAGGERED', `updated_at` = `updated_at` WHERE `id` = 4;

-- training_enrollment: institutions that aren't partner institutions
UPDATE `skilling_training_enrollments` SET `institution_name` = 'Thika Town Community Centre', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `skilling_training_enrollments` SET `institution_name` = 'Salon Bella, Kisumu', `updated_at` = `updated_at` WHERE `id` = 4;

-- referral: who referred and responded, and when. Kafka-created referral 2 has no referrer.
UPDATE `referral` SET `referred_by` = 7, `referred_at` = '2026-02-16 11:00:00', `responded_by` = NULL, `responded_at` = NULL, `updated_at` = `updated_at` WHERE `id` = 1;
UPDATE `referral` SET `referred_by` = NULL, `referred_at` = '2026-04-02 10:00:00', `responded_by` = 3, `responded_at` = '2026-04-09 09:30:00', `updated_at` = `updated_at` WHERE `id` = 2;
UPDATE `referral` SET `referred_by` = 7, `referred_at` = '2026-06-22 10:00:00', `responded_by` = 9, `responded_at` = '2026-06-25 09:00:00', `updated_at` = `updated_at` WHERE `id` = 3;
UPDATE `referral` SET `referred_by` = 6, `referred_at` = '2026-08-11 14:00:00', `responded_by` = NULL, `responded_at` = NULL, `updated_at` = `updated_at` WHERE `id` = 4;
UPDATE `referral` SET `referred_by` = 9, `referred_at` = '2026-09-01 10:00:00', `responded_by` = NULL, `responded_at` = NULL, `updated_at` = `updated_at` WHERE `id` = 5;
UPDATE `referral` SET `referred_by` = 7, `referred_at` = '2026-09-08 15:00:00', `responded_by` = NULL, `responded_at` = NULL, `updated_at` = `updated_at` WHERE `id` = 6;
UPDATE `referral` SET `referred_by` = 10, `referred_at` = '2026-08-20 10:00:00', `responded_by` = 3, `responded_at` = '2026-08-24 11:00:00', `updated_at` = `updated_at` WHERE `id` = 7;
UPDATE `referral` SET `referred_by` = 10, `referred_at` = '2026-09-02 08:30:00', `responded_by` = NULL, `responded_at` = NULL, `updated_at` = `updated_at` WHERE `id` = 8;

-- document: consent forms checked by data entry; page counts
UPDATE `document` SET `verification_status` = 'VERIFIED', `verified_by` = 11, `verified_at` = '2026-09-27 09:00:00', `page_count` = 1, `updated_at` = `updated_at` WHERE `id` BETWEEN 1 AND 10;
UPDATE `document` SET `page_count` = 6, `updated_at` = `updated_at` WHERE `id` = 11;

-- programme_group: 6 rows
INSERT INTO `programme_group` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `group_code`, `client_id`, `pillar_id`, `project_id`, `name`, `type_code`, `ward_id`, `venue`, `approval_status`, `submitted_by`, `submitted_at`, `approved_by`, `approved_at`, `rejection_reason`, `last_activity_at`) VALUES
  (1, '2026-07-28 10:00:00', '2026-09-10 16:00:00', 'ACTIVE', NULL, 0, 'GRP-1001', 'ea292ae4-c153-5012-821a-154fe64cd523', 3, 3, 'Langas Youth Circle', 'YSLA', 61, 'Langas Primary School hall', 'APPROVED', 12, '2026-07-28 10:00:00', 9, '2026-08-01 09:00:00', NULL, '2026-09-10 16:00:00'),
  (2, '2026-06-27 10:00:00', '2026-09-17 17:00:00', 'ACTIVE', NULL, 0, 'GRP-1002', '20d91f78-81c8-5522-bd1f-9c10afcecec8', 3, 3, 'Nyalenda Mentorship Circle', 'MENTORSHIP', 88, 'Nyalenda Social Hall', 'APPROVED', 12, '2026-06-27 10:00:00', 9, '2026-06-30 09:00:00', NULL, '2026-09-17 17:00:00'),
  (3, '2026-08-22 10:00:00', '2026-09-17 13:00:00', 'ACTIVE', NULL, 0, 'GRP-1003', '5d669550-d77e-55da-b64b-6809d311c486', 2, 1, 'Business Skills — Kondele', 'BUSINESS_SKILLS', 83, 'Kondele Social Hall', 'APPROVED', 4, '2026-08-22 10:00:00', 3, '2026-08-25 09:00:00', NULL, '2026-09-17 13:00:00'),
  (4, '2026-09-24 11:00:00', '2026-09-24 11:00:00', 'ACTIVE', NULL, 0, 'GRP-1004', '101a86b0-c2b9-59ab-bdad-5f5bc5d70d42', 3, 3, 'Mtwapa Health Club', 'HEALTH_CLUB', 43, 'Mtwapa Health Centre', 'PENDING', 12, '2026-09-24 11:00:00', NULL, NULL, NULL, '2026-09-24 11:00:00'),
  (5, '2026-09-02 10:00:00', '2026-09-12 13:00:00', 'ACTIVE', NULL, 0, 'GRP-1005', '4339b362-201e-51b7-b3b7-508e761f80d4', 2, 1, 'Financial Literacy — Kivumbini', 'FINANCIAL_LITERACY', 63, 'Kivumbini Community Hall', 'APPROVED', 4, '2026-09-02 10:00:00', 3, '2026-09-05 09:00:00', NULL, '2026-09-12 13:00:00'),
  (6, '2026-09-18 10:00:00', '2026-09-20 09:00:00', 'ACTIVE', NULL, 0, 'GRP-1006', '82c4533d-81c8-5072-8c1b-b3f77a044ab6', 2, 1, 'Digital Marketing — Kondele', 'DIGITAL_MARKETING', 83, 'Kondele Social Hall', 'REJECTED', 4, '2026-09-18 10:00:00', 3, '2026-09-20 09:00:00', 'Fewer than 10 members — merge into GRP-1003.', '2026-09-20 09:00:00');

-- programme_group_member: 41 rows
INSERT INTO `programme_group_member` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `group_id`, `participant_id`, `member_name`, `joined_on`, `left_on`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 5, 'Mercy Chebet', '2026-07-28', NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Cheptoo Kibet', '2026-07-28', NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Faith Jeptoo', '2026-07-28', NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Linet Chepkoech', '2026-07-28', NULL),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Sharon Kiprop', '2026-07-28', NULL),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Brenda Jelagat', '2026-07-28', NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Purity Cherono', '2026-07-28', NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, NULL, 'Joan Kosgei', '2026-07-28', NULL),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 8, 'Esther Akinyi', '2026-06-27', NULL),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 'Achieng Odhiambo', '2026-06-27', NULL),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 'Mary Awino', '2026-06-27', NULL),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 'Beatrice Atieno', '2026-06-27', NULL),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 'Lavender Adhiambo', '2026-06-27', NULL),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 'Sylvia Anyango', '2026-06-27', NULL),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, NULL, 'Rose Akoth', '2026-06-27', NULL),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 3, 'Peter Otieno', '2026-08-22', NULL),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Millicent Auma', '2026-08-22', NULL),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Grace Ochieng', '2026-08-22', NULL),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Dorothy Apiyo', '2026-08-22', NULL),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Phoebe Nyangweso', '2026-08-22', NULL),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Caren Owino', '2026-08-22', NULL),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Jackline Omondi', '2026-08-22', NULL),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Lilian Okoth', '2026-08-22', NULL),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 'Pamela Adoyo', '2026-08-22', NULL),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 'Mwanaisha Juma', '2026-09-24', NULL),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 'Zuhura Bakari', '2026-09-24', NULL),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 'Halima Said', '2026-09-24', NULL),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 'Rehema Mwamburi', '2026-09-24', NULL),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 'Fatuma Ali', '2026-09-24', NULL),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, NULL, 'Saida Kahindi', '2026-09-24', NULL),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, 9, 'Naomi Wairimu', '2026-09-02', NULL),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Wanjiru Kamau', '2026-09-02', NULL),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Njoki Mwangi', '2026-09-02', NULL),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Esther Wangari', '2026-09-02', NULL),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Catherine Nyambura', '2026-09-02', NULL),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Ann Wanjiku', '2026-09-02', NULL),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Lucy Muthoni', '2026-09-02', NULL),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 5, NULL, 'Susan Wairimu', '2026-09-02', NULL),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, NULL, 'Hellen Akinyi', '2026-09-18', NULL),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, NULL, 'Judith Anyango', '2026-09-18', NULL),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, NULL, 'Monica Achieng', '2026-09-18', NULL);



-- risk_assessment: 6 rows
INSERT INTO `vawg_risk_assessments` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `client_id`, `assessment_date`, `assessed_by_user_id`, `assessed_by_provider_id`, `assessed_by_name`, `risk_level`, `risk_factors`, `is_in_immediate_danger`, `is_safe_to_return_home`, `safety_plan`) VALUES
  (1, '2025-12-12 11:00:00', '2025-12-12 11:00:00', 'ACTIVE', NULL, 0, 9, 'bc633245-d7f0-5f9b-b6ee-49a1eacd501a', '2025-12-12', 7, NULL, NULL, 'HIGH', '["STRANGULATION", "WEAPON_ACCESS"]', 1, 0, 'Moved to sister''s home in Nyalenda; police OB obtained.'),
  (2, '2026-01-21 11:00:00', '2026-01-21 11:00:00', 'ACTIVE', NULL, 0, 1, '03be802c-f352-5438-a129-9b29541e7cbb', '2026-01-21', 6, NULL, NULL, 'HIGH', '["THREATS_TO_KILL", "ESCALATING_VIOLENCE", "LIVES_WITH_PERPETRATOR"]', 1, 0, 'Shelter placement at Nairobi Women''s Shelter; emergency contacts saved.'),
  (3, '2026-03-02 11:00:00', '2026-03-02 11:00:00', 'ACTIVE', NULL, 0, 1, '40e85f45-6053-5894-9c70-b5dfadb75880', '2026-03-02', 6, NULL, NULL, 'MEDIUM', '["ESCALATING_VIOLENCE"]', 0, 0, 'Remains at the shelter; review after the plea.'),
  (4, '2026-05-04 11:00:00', '2026-05-04 11:00:00', 'ACTIVE', NULL, 0, 7, '38c5b671-a840-5f82-8ab7-8f73c0526632', '2026-05-04', 6, NULL, NULL, 'MEDIUM', '["LIVES_WITH_PERPETRATOR", "CHILDREN_AT_RISK"]', 0, 1, 'Keeps phone charged; neighbour agreed to call police on her signal.'),
  (5, '2026-06-10 11:00:00', '2026-06-10 11:00:00', 'ACTIVE', NULL, 0, 20, '153c417e-c957-58b4-9c91-e4b2cc6f41d7', '2026-06-10', 7, NULL, NULL, 'LOW', '["CHILDREN_AT_RISK"]', 0, 1, NULL),
  (6, '2026-09-06 11:00:00', '2026-09-06 11:00:00', 'ACTIVE', NULL, 0, 12, 'b60d245b-88eb-5d70-8bc7-efe0bec8d737', '2026-09-06', 7, NULL, NULL, 'SEVERE', '["CHILDREN_AT_RISK", "LIVES_WITH_PERPETRATOR"]', 1, 0, 'Placed with her aunt; children''s officer informed.');

-- bds_visit: 3 rows
INSERT INTO `wee_bds_visits` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `grant_award_id`, `client_id`, `visit_no`, `visit_date`, `support_type`, `mentor_user_id`, `mentor_name`, `business_status`, `revenue_trend`, `revenue_last_month`, `people_employed`, `grant_utilisation`, `key_challenge`, `next_follow_up`, `next_follow_up_date`, `recommend_graduation`) VALUES
  (1, '2026-06-12 15:00:00', '2026-06-12 15:00:00', 'ACTIVE', NULL, 0, 3, 1, 'ba5bfb6b-a8b8-58c9-87ff-6ddba6e8b1a1', 1, '2026-06-12', 'BUSINESS_COACHING', 4, 'Dennis Kiprono', 'OPERATING', 'FLAT', 21000, 1, 'UNDER_50', 'Stock runs out at weekends.', 'WEEKS_4', '2026-07-10', 0),
  (2, '2026-07-14 15:00:00', '2026-07-14 15:00:00', 'ACTIVE', NULL, 0, 3, 1, '172ad05d-4257-5dd7-b996-d0b05cee94dc', 2, '2026-07-14', 'MARKET_LINKAGE', 4, 'Dennis Kiprono', 'OPERATING', 'UP', 26500, 2, 'PCT_50_99', 'Needs a supplier with credit terms.', 'WEEKS_8', '2026-09-08', 0),
  (3, '2026-09-15 15:00:00', '2026-09-15 15:00:00', 'ACTIVE', NULL, 0, 3, 1, '9b14f019-9959-59d2-b9b4-6ce27e445a82', 3, '2026-09-15', 'RECORD_KEEPING', 4, 'Dennis Kiprono', 'OPERATING', 'UP', 31000, 2, 'PCT_100', 'Keeps daily sales book; ready to graduate.', 'WEEKS_8', '2026-11-10', 1);

-- graduation: 1 rows (awaiting the WEE lead's approval, so the graduation form is still locked)
INSERT INTO `wee_graduations` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `graduation_status`, `recommended_by`, `recommended_at`, `recommended_in_bds_visit_id`, `approved_by`, `approved_at`, `rejection_reason`, `client_id`, `graduation_date`, `business_status_at_exit`, `monthly_revenue_at_exit`, `people_employed`, `is_saving_regularly`, `officer_remarks`) VALUES
  (1, '2026-09-15 15:00:00', '2026-09-15 15:00:00', 'ACTIVE', NULL, 0, 3, 'RECOMMENDED', 4, '2026-09-15 15:00:00', 3, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

-- training_attendance: 4 rows
INSERT INTO `skilling_training_attendance` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `training_enrollment_id`, `client_id`, `week_label`, `week_no`, `recorded_on`, `days_attended`, `practical_assessment`, `trainer_notes`) VALUES
  (1, '2026-08-21 16:00:00', '2026-08-21 16:00:00', 'ACTIVE', NULL, 0, 2, '4802c5b2-2291-59ef-afd6-6e7a7ec119c0', 'Week 6', 6, '2026-08-21', 'DAYS_5', 'NOT_YET', 'Typing speed improving.'),
  (2, '2026-08-28 16:00:00', '2026-08-28 16:00:00', 'ACTIVE', NULL, 0, 2, '89c7c61b-b222-5a32-8c48-ba22a31985e8', 'Week 7', 7, '2026-08-28', 'DAYS_3_4', 'NOT_YET', 'Missed two days — clinic visit with her child.'),
  (3, '2026-09-04 16:00:00', '2026-09-04 16:00:00', 'ACTIVE', NULL, 0, 2, '65098fcb-8d76-5702-bce2-2bbbb9983002', 'Week 8', 8, '2026-09-04', 'DAYS_5', 'COMPETENT', 'Built a spreadsheet budget unaided.'),
  (4, '2026-09-11 16:00:00', '2026-09-11 16:00:00', 'ACTIVE', NULL, 0, 2, '7638397a-a00d-55a5-ac46-68943216a3c3', 'Week 9', 9, '2026-09-11', 'DAYS_5', 'COMPETENT', 'Ready for the mid-term review.');

-- counselling_session: 1 rows (saved from the field app)
INSERT INTO `vawg_counselling_sessions` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `session_no`, `session_date`, `session_type`, `counsellor_provider_id`, `counsellor_user_id`, `notes`, `client_id`, `counsellor_name`) VALUES
  (13, '2026-09-13 15:30:00', '2026-09-13 15:30:00', 'ACTIVE', NULL, 0, 12, 1, '2026-09-13', 'psychological_first_aid', NULL, 6, 'Confidential counselling session.', 'c77f1799-5dad-5631-af69-ba909a673737', NULL);

-- programme_activity_sessions: 5 rows (group sessions from the field app)
INSERT INTO `programme_activity_sessions` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `enrollment_id`, `programme_activity_id`, `programme_activity_content_id`, `session_date`, `venue`, `content_summary`, `facilitator_user_id`, `facilitator_provider_id`, `notes`, `group_id`, `client_id`, `training_module_code`, `training_topic_code`, `duration_code`, `referrals_made`) VALUES
  (5, '2026-09-10 13:00:00', '2026-09-10 13:00:00', 'ACTIVE', NULL, 0, 3, NULL, 1, 1, '2026-09-10', 'Langas Primary School hall', 'Savings cycle + SRH check-in', 12, NULL, NULL, 1, 'e4bc0a42-b1e4-5220-9161-da9294827703', NULL, NULL, NULL, 0),
  (6, '2026-09-17 13:00:00', '2026-09-17 13:00:00', 'ACTIVE', NULL, 0, 3, NULL, 2, 7, '2026-09-17', 'Nyalenda Social Hall', 'Healthy relationships and saying no', 9, NULL, NULL, 2, 'a0cc76f7-0b66-5781-b3cd-8baeac22a29d', NULL, NULL, NULL, 1),
  (7, '2026-09-03 13:00:00', '2026-09-03 13:00:00', 'ACTIVE', NULL, 0, 2, NULL, NULL, NULL, '2026-09-03', 'Kondele Social Hall', NULL, 4, NULL, NULL, 3, '03bc572f-5752-57a2-bcea-e9ed7bfe3d8c', 'BUSINESS_SKILLS', 'BUSINESS_PLANNING', 'TWO_HOURS', NULL),
  (8, '2026-09-17 13:00:00', '2026-09-17 13:00:00', 'ACTIVE', NULL, 0, 2, NULL, NULL, NULL, '2026-09-17', 'Kondele Social Hall', NULL, NULL, 5, NULL, 3, 'f5fd49c7-c45c-5850-8525-ac52368fa3b9', 'BUSINESS_SKILLS', 'SOURCING_STOCK', 'HALF_DAY', NULL),
  (9, '2026-09-12 13:00:00', '2026-09-12 13:00:00', 'ACTIVE', NULL, 0, 2, NULL, NULL, NULL, '2026-09-12', 'Kivumbini Community Hall', NULL, 4, NULL, NULL, 5, 'e124eb51-1e3f-5ed3-9a6d-1b2d838f0ec4', 'FINANCIAL_LITERACY', 'BUDGETING', 'TWO_HOURS', NULL);

-- programme_activity_attendance: 27 rows (from group attendance sheets)
INSERT INTO `programme_activity_attendance` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `session_id`, `participant_id`, `group_member_id`, `attendee_name`, `source_client_id`) VALUES
  (5, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, 5, 1, NULL, 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (6, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, NULL, 2, NULL, 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (7, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, NULL, 3, NULL, 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (8, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, NULL, 5, NULL, 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (9, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, NULL, 6, NULL, 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (10, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, NULL, 8, NULL, 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (11, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 5, NULL, NULL, 'Diana Jebet', 'e65b00d5-a956-5293-abc2-6b116429161b'),
  (12, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 6, 8, 9, NULL, 'cd8ccd8c-6437-5a28-ba9b-21eef6b150dc'),
  (13, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 6, NULL, 10, NULL, 'cd8ccd8c-6437-5a28-ba9b-21eef6b150dc'),
  (14, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 6, NULL, 11, NULL, 'cd8ccd8c-6437-5a28-ba9b-21eef6b150dc'),
  (15, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 6, NULL, 12, NULL, 'cd8ccd8c-6437-5a28-ba9b-21eef6b150dc'),
  (16, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 6, NULL, 14, NULL, 'cd8ccd8c-6437-5a28-ba9b-21eef6b150dc'),
  (17, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 6, NULL, 15, NULL, 'cd8ccd8c-6437-5a28-ba9b-21eef6b150dc'),
  (18, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, 3, 16, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (19, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, 17, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (20, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, 18, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (21, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, 19, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (22, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, 20, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (23, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, 22, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (24, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, 23, NULL, 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (25, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 7, NULL, NULL, 'Teresa Opiyo', 'de5ccbea-7df3-5c8d-9626-fb46cfb0af2a'),
  (26, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 9, 9, 31, NULL, '7e0a0cdc-d2fc-5391-b595-cd9f20a102c4'),
  (27, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 9, NULL, 32, NULL, '7e0a0cdc-d2fc-5391-b595-cd9f20a102c4'),
  (28, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 9, NULL, 34, NULL, '7e0a0cdc-d2fc-5391-b595-cd9f20a102c4'),
  (29, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 9, NULL, 35, NULL, '7e0a0cdc-d2fc-5391-b595-cd9f20a102c4'),
  (30, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 9, NULL, 36, NULL, '7e0a0cdc-d2fc-5391-b595-cd9f20a102c4'),
  (31, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 9, NULL, 37, NULL, '7e0a0cdc-d2fc-5391-b595-cd9f20a102c4');

-- document: 9 rows (field captures)
INSERT INTO `document` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `owner_type`, `owner_id`, `participant_id`, `document_type`, `file_url`, `page_count`, `is_deferred`, `verification_status`, `captured_by`, `verified_by`, `verified_at`) VALUES
  (44, '2026-09-10 13:00:00', '2026-09-10 13:00:00', 'ACTIVE', NULL, 0, 'activity_session', 5, NULL, 'session_files', 'mock://documents/activity_session/15/1.jpg', NULL, 0, 'UPLOADED', 12, NULL, NULL),
  (45, '2026-09-10 13:30:00', '2026-09-10 13:30:00', 'ACTIVE', NULL, 0, 'activity_session', 5, NULL, 'attendance_sheet', 'mock://documents/activity_session/16/attendance-sheet.jpg', 1, 0, 'UPLOADED', 12, NULL, NULL),
  (46, '2026-09-17 13:30:00', '2026-09-17 13:30:00', 'ACTIVE', NULL, 0, 'activity_session', 6, NULL, 'attendance_sheet', 'mock://documents/activity_session/18/attendance-sheet.jpg', 1, 0, 'UPLOADED', 9, NULL, NULL),
  (47, '2026-09-03 13:30:00', '2026-09-03 13:30:00', 'ACTIVE', NULL, 0, 'activity_session', 7, NULL, 'attendance_sheet', NULL, 1, 1, 'PENDING_UPLOAD', 4, NULL, NULL),
  (48, '2026-09-12 13:30:00', '2026-09-12 13:30:00', 'ACTIVE', NULL, 0, 'activity_session', 9, NULL, 'attendance_sheet', 'mock://documents/activity_session/23/attendance-sheet.jpg', 1, 0, 'UPLOADED', 4, NULL, NULL),
  (49, '2026-09-06 12:00:00', '2026-09-06 12:00:00', 'ACTIVE', NULL, 0, 'legal_case', 3, NULL, 'p3_form', NULL, NULL, 1, 'PENDING_UPLOAD', 7, NULL, NULL),
  (50, '2026-09-06 12:00:00', '2026-09-06 12:00:00', 'ACTIVE', NULL, 0, 'legal_case', 3, NULL, 'prc_form', NULL, NULL, 1, 'PENDING_UPLOAD', 7, NULL, NULL),
  (51, '2026-07-01 12:00:00', '2026-07-01 12:00:00', 'ACTIVE', NULL, 0, 'mediation_case', 2, NULL, 'signed_agreement', 'mock://documents/mediation_case/2/agreement.pdf', 2, 0, 'VERIFIED', 7, 5, '2026-07-03 10:00:00'),
  (52, '2026-09-06 10:00:00', '2026-09-06 10:00:00', 'ACTIVE', NULL, 0, 'participant', 10, 10, 'guardian_consent', 'mock://documents/participant/10/guardian-consent.pdf', 1, 0, 'UPLOADED', 7, NULL, NULL);

-- document_requirement: 12 rows
INSERT INTO `document_requirement` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `form_code`, `owner_type`, `document_type`, `is_required`, `can_defer`, `sort_order`, `description`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'REGISTRATION', 'participant', 'consent_form', 1, 0, 1, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'REGISTRATION', 'participant', 'registration_form', 0, 0, 2, NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'ENROLMENT', 'participant', 'guardian_consent', 0, 0, 1, 'Required for participants under 18.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'VAWG_LEGAL', 'legal_case', 'p3_form', 1, 1, 1, 'Only for case types with requires_p3_prc_forms.'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'VAWG_LEGAL', 'legal_case', 'prc_form', 1, 1, 2, 'Only for case types with requires_p3_prc_forms.'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'VAWG_MEDIATION_SESSION', 'mediation_case', 'signed_agreement', 0, 1, 1, NULL),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'WEE_GRANT_APPLICATION', 'grant_application', 'business_plan', 0, 0, 1, NULL),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'WEE_GRANT_APPLICATION', 'grant_application', 'budget', 0, 0, 2, NULL),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'WEE_GRADUATION', 'graduation', 'graduation_certificate', 1, 0, 1, NULL),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 'WEE_GRADUATION', 'graduation', 'ceremony_photo', 0, 0, 2, NULL),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'SRHR_GROUP_SESSION', 'activity_session', 'session_files', 0, 0, 1, NULL),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, NULL, 'GROUP_ATTENDANCE', 'activity_attendance', 'attendance_sheet', 1, 1, 1, NULL);

-- participant_stage_event: 11 rows (version 2 pipeline events from the field app)
INSERT INTO `participant_stage_event` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `stage_definition_id`, `local_ref`, `event_date`, `stage_event_status`, `source_channel`, `notes`, `event_type`, `service_path_code`, `outcome_code`, `recorded_by`) VALUES
  (9, '2026-01-20 09:30:00', '2026-01-20 09:30:00', 'ACTIVE', NULL, 0, 1, 46, '30e7df8b-aa5b-5be9-8785-ad438ca53f33', '2026-01-20 09:30:00', 'recorded', 'mobile', 'VAWG intake', 'ADVANCE', NULL, NULL, 6),
  (10, '2026-02-14 10:00:00', '2026-02-14 10:00:00', 'ACTIVE', NULL, 0, 1, NULL, '9031ae11-f23b-56f6-bd30-1f3903506e94', '2026-02-14 10:00:00', 'recorded', 'mobile', 'Mediation failed; survivor chose to report.', 'ADD_PATH', 'LEGAL', NULL, 6),
  (11, '2026-02-16 11:00:00', '2026-02-16 11:00:00', 'ACTIVE', NULL, 0, 1, 49, '68ac6866-c0f8-5046-9911-ef5d873db71e', '2026-02-16 11:00:00', 'recorded', 'mobile', 'Shelter referral', 'ADVANCE', NULL, NULL, 6),
  (12, '2026-06-20 15:00:00', '2026-06-20 15:00:00', 'ACTIVE', NULL, 0, 9, 48, 'd4feea70-06af-5340-a9e9-92299c329abe', '2026-06-20 15:00:00', 'recorded', 'mobile', NULL, 'CLOSE_STAGE', NULL, 'GOALS_MET', 7),
  (13, '2026-06-20 15:00:00', '2026-06-20 15:00:00', 'ACTIVE', NULL, 0, 9, 51, 'fe8eb51e-1c9a-518f-8c3d-5a015245d4e9', '2026-06-20 15:00:00', 'recorded', 'mobile', 'Judgment delivered; case closed.', 'ADVANCE', NULL, NULL, 7),
  (14, '2026-07-15 09:00:00', '2026-07-15 09:00:00', 'ACTIVE', NULL, 0, 8, 74, '46ee72d7-169d-56b4-8991-83b5bb631a1e', '2026-07-15 09:00:00', 'recorded', 'mobile', 'Referred by SRHR; screening not needed.', 'SKIP', NULL, NULL, 10),
  (15, '2026-09-06 11:00:00', '2026-09-06 11:00:00', 'ACTIVE', NULL, 0, 12, 47, '26443835-05d9-5de0-8064-50ec15e537eb', '2026-09-06 11:00:00', 'recorded', 'mobile', NULL, 'ADVANCE', NULL, NULL, 7),
  (16, '2026-09-06 12:00:00', '2026-09-06 12:00:00', 'ACTIVE', NULL, 0, 12, 49, 'ff6296c5-4380-5bcd-9807-8ed9d8fcde98', '2026-09-06 12:00:00', 'recorded', 'mobile', 'Police and health facility referral', 'ADVANCE', NULL, NULL, 7),
  (17, '2026-05-20 10:00:00', '2026-05-20 10:00:00', 'ACTIVE', NULL, 0, 3, 55, '7269f280-fb93-5c25-b6a2-e1cc1b994fb0', '2026-05-20 10:00:00', 'recorded', 'mobile', 'First tranche disbursed', 'ADVANCE', NULL, NULL, 4),
  (18, '2026-09-10 10:00:00', '2026-09-10 10:00:00', 'ACTIVE', NULL, 0, 7, NULL, 'f9d44932-445f-5807-81be-00e81e540f18', '2026-09-10 10:00:00', 'recorded', 'mobile', NULL, 'ADD_PATH', 'MEDIATION', NULL, 7),
  (19, '2026-02-20 10:00:00', '2026-02-20 10:00:00', 'ACTIVE', NULL, 0, 4, 79, '30ea59f7-beea-5358-98bf-174e07730ec2', '2026-02-20 10:00:00', 'recorded', 'mobile', 'Short apprenticeship; no mid-term review.', 'SKIP', NULL, NULL, 10);

-- enrollment_service_path: 12 rows
INSERT INTO `vawg_enrollment_service_paths` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `path_code`, `added_at`, `added_by`, `closed_at`, `close_outcome_code`) VALUES
  (1, '2026-01-20 09:30:00', '2026-01-20 09:30:00', 'ACTIVE', NULL, 0, 1, 'COUNSELLING', '2026-01-20 09:30:00', 6, NULL, NULL),
  (2, '2026-01-20 09:30:00', '2026-01-20 09:30:00', 'ACTIVE', NULL, 0, 1, 'MEDIATION', '2026-01-20 09:30:00', 6, '2026-02-14 10:00:00', 'REFERRED_TO_ANOTHER_SERVICE'),
  (3, '2026-02-14 10:00:00', '2026-02-14 10:00:00', 'ACTIVE', NULL, 0, 1, 'LEGAL', '2026-02-14 10:00:00', 6, NULL, NULL),
  (4, '2026-05-02 10:00:00', '2026-05-02 10:00:00', 'ACTIVE', NULL, 0, 7, 'COUNSELLING', '2026-05-02 10:00:00', 7, NULL, NULL),
  (5, '2026-05-02 10:00:00', '2026-05-02 10:00:00', 'ACTIVE', NULL, 0, 7, 'LEGAL', '2026-05-02 10:00:00', 7, NULL, NULL),
  (6, '2026-09-10 10:00:00', '2026-09-10 10:00:00', 'ACTIVE', NULL, 0, 7, 'MEDIATION', '2026-09-10 10:00:00', 7, NULL, NULL),
  (7, '2025-12-11 10:00:00', '2025-12-11 10:00:00', 'ACTIVE', NULL, 0, 9, 'LEGAL', '2025-12-11 10:00:00', 7, '2026-06-20 15:00:00', 'GOALS_MET'),
  (8, '2025-12-11 10:00:00', '2025-12-11 10:00:00', 'ACTIVE', NULL, 0, 9, 'MEDIATION', '2025-12-11 10:00:00', 7, '2026-06-20 15:00:00', 'GOALS_MET'),
  (9, '2026-09-06 10:00:00', '2026-09-06 10:00:00', 'ACTIVE', NULL, 0, 12, 'COUNSELLING', '2026-09-06 10:00:00', 7, NULL, NULL),
  (10, '2026-09-06 10:00:00', '2026-09-06 10:00:00', 'ACTIVE', NULL, 0, 12, 'LEGAL', '2026-09-06 10:00:00', 7, NULL, NULL),
  (11, '2026-06-10 09:00:00', '2026-06-10 09:00:00', 'ACTIVE', NULL, 0, 20, 'COUNSELLING', '2026-06-10 09:00:00', 7, NULL, NULL),
  (12, '2026-06-10 09:00:00', '2026-06-10 09:00:00', 'ACTIVE', NULL, 0, 20, 'MEDIATION', '2026-06-10 09:00:00', 7, '2026-07-01 12:00:00', 'GOALS_MET');

-- audit_logs: 4 rows (sensitive-value reveals)
INSERT INTO `audit_logs` (`id`, `entity_type`, `entity_id`, `action`, `source`, `performed_by`, `performed_at`, `endpoint`, `event_name`, `input_payload`, `previous_state`, `new_state`) VALUES
  (13, 'participant', 1, 'REVEAL', 'HTTP', 6, '2026-09-20 10:12:00', '/audit/reveals', 'sensitive.revealed', '{"clientId": "4b2b048e-d83e-5b41-bc9d-c928de91e459", "participantId": "C-11011401", "field": "PHONE", "revealedAt": "2026-09-20T10:12:00Z"}', NULL, NULL),
  (14, 'participant', 10, 'REVEAL', 'HTTP', 7, '2026-09-13 14:05:00', '/audit/reveals', 'sensitive.revealed', '{"clientId": "810ca247-63c2-58da-9317-835318cb9ace", "participantId": "C-11011410", "field": "PHONE", "revealedAt": "2026-09-13T14:05:00Z"}', NULL, NULL),
  (15, 'participant', 3, 'REVEAL', 'HTTP', 4, '2026-09-16 08:40:00', '/audit/reveals', 'sensitive.revealed', '{"clientId": "a88f9c02-e02b-5350-a4ab-848c456ada28", "participantId": "C-11011403", "field": "record:9:revenueLastMonth", "revealedAt": "2026-09-16T08:40:00Z"}', NULL, NULL),
  (16, 'participant', 1, 'REVEAL', 'HTTP', 2, '2026-09-22 11:30:00', '/audit/reveals', 'sensitive.revealed', '{"clientId": "32635e90-1ab5-5c91-bd57-f74a57bdc72b", "participantId": "C-11011401", "field": "ID_NUMBER", "revealedAt": "2026-09-22T11:30:00Z"}', NULL, NULL);


-- Attribute linked documents to the participant so a participant hard-delete cascades to them.
UPDATE `document` d
JOIN `enrollment` e ON d.`owner_type` = 'enrollment' AND d.`owner_id` = e.`id`
SET d.`participant_id` = e.`participant_id`
WHERE e.`participant_id` IS NOT NULL;
UPDATE `document` d
JOIN `vawg_legal_cases` c ON d.`owner_type` = 'legal_case' AND d.`owner_id` = c.`id`
JOIN `enrollment` e ON e.`id` = c.`enrollment_id`
SET d.`participant_id` = e.`participant_id`
WHERE e.`participant_id` IS NOT NULL;
UPDATE `document` d
JOIN `vawg_mediation_cases` c ON d.`owner_type` = 'mediation_case' AND d.`owner_id` = c.`id`
JOIN `enrollment` e ON e.`id` = c.`enrollment_id`
SET d.`participant_id` = e.`participant_id`
WHERE e.`participant_id` IS NOT NULL;
UPDATE `document` d
JOIN `participant_stage_event` se ON d.`owner_type` = 'participant_stage_event' AND d.`owner_id` = se.`id`
JOIN `enrollment` e ON e.`id` = se.`enrollment_id`
SET d.`participant_id` = e.`participant_id`
WHERE e.`participant_id` IS NOT NULL;
UPDATE `document` d
JOIN `wee_grants` a ON d.`owner_type` = 'grant_application' AND d.`owner_id` = a.`id`
SET d.`participant_id` = a.`participant_id`
WHERE a.`participant_id` IS NOT NULL;

SET FOREIGN_KEY_CHECKS = 1;

-- Verify the main demo data landed; the detailed counts are in the comments above.
SELECT
  (SELECT COUNT(*) FROM `user`) AS users,
  (SELECT COUNT(*) FROM `role`) AS roles,
  (SELECT COUNT(*) FROM `permission`) AS permissions,
  (SELECT COUNT(*) FROM `participant`) AS participants,
  (SELECT COUNT(*) FROM `enrollment`) AS enrollments,
  (SELECT COUNT(*) FROM `vawg_legal_cases`) AS legal_cases,
  (SELECT COUNT(*) FROM `vawg_mediation_cases`) AS mediation_cases,
  (SELECT COUNT(*) FROM `vawg_court_sessions`) AS court_sessions,
  (SELECT COUNT(*) FROM `wee_grants`) AS grant_applications,
  (SELECT COUNT(*) FROM `wros_assessments`) AS organisation_assessments,
  (SELECT COUNT(*) FROM `programme_group`) AS groups_,
  (SELECT COUNT(*) FROM `vawg_risk_assessments`) AS risk_assessments,
  (SELECT COUNT(*) FROM `wee_bds_visits`) AS bds_visits;
