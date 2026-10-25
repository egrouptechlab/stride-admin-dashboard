-- CREAW MERL demo database rebuild
-- Reconstructed from src/types/db.ts, src/lib/mock-api/schema.ts,
-- src/lib/mock-api/seed.ts and the checked-in docs/sql migrations.
-- This is a DEMO fixture, not a production recovery or original schema dump.
-- The mock users contain password_hash="mock-only:no-real-password-hash";
-- replace credentials and implement real OTP delivery before any live use.
-- All files use mock:// URLs; no document binaries are included.
-- MySQL 8.0+; intended for a new, empty database. It does not drop databases.
-- Run: mysql -u <user> -p < docs/sql/2026-10-23-complete-rebuild.sql

CREATE DATABASE IF NOT EXISTS `creaw_merl_seed`
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `creaw_merl_seed`;
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- Schema: 44 tables covering auth/RBAC, geography, people, programmes,
-- referrals, VAWG, grants, assessments, reporting, documents and audit history.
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
  UNIQUE KEY `ux_business_sector_name` (`name`)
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
  UNIQUE KEY `ux_case_type_name` (`name`)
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

CREATE TABLE `activity_type_definition` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NULL,
  UNIQUE KEY `ux_activity_type_definition_pillar_id_name` (`pillar_id`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `activity_topic` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `activity_type_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `description` TEXT NULL,
  `sequence_no` INT UNSIGNED NOT NULL,
  CONSTRAINT `ck_activity_topic_sequence` CHECK (`sequence_no` >= 1),
  UNIQUE KEY `ux_activity_topic_activity_type_id_name` (`activity_type_id`, `name`)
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
  `sync_ref` VARCHAR(80) NULL,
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
  UNIQUE KEY `ux_participant_sync_ref` (`sync_ref`)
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
  `notes` TEXT NULL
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
  `pillar_id` INT UNSIGNED NOT NULL,
  `entry_category` VARCHAR(120) NOT NULL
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
  `document_type` VARCHAR(60) NOT NULL,
  `file_url` VARCHAR(500) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `assessment_instrument` (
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

CREATE TABLE `assessment_criterion` (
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

CREATE TABLE `organisation_assessment` (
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
  `overall_recommendation` VARCHAR(60) NULL,
  `recorded_by` INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `organisation_assessment_score` (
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

CREATE TABLE `assessment_document_check` (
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
  UNIQUE KEY `ux_stage_definition_pipeline_id_step_no` (`pipeline_id`, `step_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `participant_stage_event` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `enrollment_id` INT UNSIGNED NOT NULL,
  `stage_definition_id` INT UNSIGNED NOT NULL,
  `local_ref` VARCHAR(80) NULL,
  `event_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `stage_event_status` VARCHAR(20) NOT NULL DEFAULT 'recorded',
  `source_channel` VARCHAR(20) NOT NULL DEFAULT 'mobile',
  `notes` TEXT NULL,
  UNIQUE KEY `ux_participant_stage_event_local_ref` (`local_ref`)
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
  `source_training_enrollment_id` INT UNSIGNED NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `legal_case` (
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
  KEY `ix_legal_case_next_court_date` (`next_court_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `mediation_case` (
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

CREATE TABLE `mediation_session` (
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
  CONSTRAINT `ck_mediation_session_outcome_values` CHECK (`outcome` IN ('held', 'adjourned')),
  UNIQUE KEY `ux_mediation_session_mediation_case_id_session_no` (`mediation_case_id`, `session_no`),
  KEY `ix_mediation_session_date` (`mediation_case_id`, `session_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `court_session` (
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

CREATE TABLE `counselling_session` (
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
  CONSTRAINT `ck_counselling_session_session_type_values` CHECK (`session_type` IN ('psychological_first_aid', 'follow_up')),
  UNIQUE KEY `ux_counselling_session_enrollment_id_session_no` (`enrollment_id`, `session_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `training_enrollment` (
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
  CONSTRAINT `ck_training_enrollment_pathway_values` CHECK (`pathway` IN ('tvet', 'apprenticeship', 'community_center', 'life_skills')),
  CONSTRAINT `ck_training_enrollment_training_status_values` CHECK (`training_status` IN ('ongoing', 'dropped_out', 'completed')),
  CONSTRAINT `ck_training_enrollment_current_work_status_values` CHECK (`current_work_status` IN ('employed', 'self_employed', 'further_training', 'seeking_work', 'not_seeking_work'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `activity_session` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `pillar_id` INT UNSIGNED NOT NULL,
  `enrollment_id` INT UNSIGNED NULL,
  `activity_type_id` INT UNSIGNED NOT NULL,
  `activity_topic_id` INT UNSIGNED NULL,
  `session_date` DATE NOT NULL,
  `venue` VARCHAR(160) NULL,
  `topic` VARCHAR(200) NULL,
  `facilitator_user_id` INT UNSIGNED NULL,
  `facilitator_provider_id` INT UNSIGNED NULL,
  `notes` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `activity_attendance` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `status` VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` VARCHAR(255) NULL,
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE,
  `session_id` INT UNSIGNED NOT NULL,
  `participant_id` INT UNSIGNED NOT NULL,
  UNIQUE KEY `ux_activity_attendance_session_id_participant_id` (`session_id`, `participant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `grant_application` (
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
  `notes` TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `grant_award` (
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

CREATE TABLE `grant_disbursement` (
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

CREATE TABLE `grant_report` (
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

-- Foreign keys from the project model. Hard-delete cascades match the migrations.

ALTER TABLE `pillar` ADD CONSTRAINT `fk_pillar_lead_user_id` FOREIGN KEY (`lead_user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE;
ALTER TABLE `sub_county` ADD CONSTRAINT `fk_sub_county_county_id` FOREIGN KEY (`county_id`) REFERENCES `county` (`id`) ON DELETE CASCADE;
ALTER TABLE `ward` ADD CONSTRAINT `fk_ward_sub_county_id` FOREIGN KEY (`sub_county_id`) REFERENCES `sub_county` (`id`) ON DELETE CASCADE;
ALTER TABLE `case_type` ADD CONSTRAINT `fk_case_type_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `partner_institution` ADD CONSTRAINT `fk_partner_institution_county_id` FOREIGN KEY (`county_id`) REFERENCES `county` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_type_definition` ADD CONSTRAINT `fk_activity_type_definition_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_topic` ADD CONSTRAINT `fk_activity_topic_activity_type_id` FOREIGN KEY (`activity_type_id`) REFERENCES `activity_type_definition` (`id`) ON DELETE CASCADE;
ALTER TABLE `user_role` ADD CONSTRAINT `fk_user_role_user_id` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE;
ALTER TABLE `user_role` ADD CONSTRAINT `fk_user_role_role_id` FOREIGN KEY (`role_id`) REFERENCES `role` (`id`) ON DELETE CASCADE;
ALTER TABLE `user_role` ADD CONSTRAINT `fk_user_role_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `role_permission` ADD CONSTRAINT `fk_role_permission_role_id` FOREIGN KEY (`role_id`) REFERENCES `role` (`id`) ON DELETE CASCADE;
ALTER TABLE `role_permission` ADD CONSTRAINT `fk_role_permission_permission_id` FOREIGN KEY (`permission_id`) REFERENCES `permission` (`id`) ON DELETE CASCADE;
ALTER TABLE `participant` ADD CONSTRAINT `fk_participant_ward_id` FOREIGN KEY (`ward_id`) REFERENCES `ward` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation` ADD CONSTRAINT `fk_organisation_ward_id` FOREIGN KEY (`ward_id`) REFERENCES `ward` (`id`) ON DELETE CASCADE;
ALTER TABLE `external_provider` ADD CONSTRAINT `fk_external_provider_affiliated_institution_id` FOREIGN KEY (`affiliated_institution_id`) REFERENCES `partner_institution` (`id`) ON DELETE CASCADE;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_organisation_id` FOREIGN KEY (`organisation_id`) REFERENCES `organisation` (`id`) ON DELETE CASCADE;
ALTER TABLE `enrollment` ADD CONSTRAINT `fk_enrollment_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `assessment_criterion` ADD CONSTRAINT `fk_assessment_criterion_instrument_id` FOREIGN KEY (`instrument_id`) REFERENCES `assessment_instrument` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation_assessment` ADD CONSTRAINT `fk_organisation_assessment_organisation_id` FOREIGN KEY (`organisation_id`) REFERENCES `organisation` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation_assessment` ADD CONSTRAINT `fk_organisation_assessment_instrument_id` FOREIGN KEY (`instrument_id`) REFERENCES `assessment_instrument` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation_assessment` ADD CONSTRAINT `fk_organisation_assessment_donor_id` FOREIGN KEY (`donor_id`) REFERENCES `donor` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation_assessment` ADD CONSTRAINT `fk_organisation_assessment_recorded_by` FOREIGN KEY (`recorded_by`) REFERENCES `user` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation_assessment_score` ADD CONSTRAINT `fk_organisation_assessment_score_assessment_id` FOREIGN KEY (`assessment_id`) REFERENCES `organisation_assessment` (`id`) ON DELETE CASCADE;
ALTER TABLE `organisation_assessment_score` ADD CONSTRAINT `fk_organisation_assessment_score_criterion_id` FOREIGN KEY (`criterion_id`) REFERENCES `assessment_criterion` (`id`) ON DELETE CASCADE;
ALTER TABLE `assessment_document_check` ADD CONSTRAINT `fk_assessment_document_check_assessment_id` FOREIGN KEY (`assessment_id`) REFERENCES `organisation_assessment` (`id`) ON DELETE CASCADE;
ALTER TABLE `assessment_document_check` ADD CONSTRAINT `fk_assessment_document_check_document_id` FOREIGN KEY (`document_id`) REFERENCES `document` (`id`) ON DELETE CASCADE;
ALTER TABLE `pipeline_definition` ADD CONSTRAINT `fk_pipeline_definition_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `stage_definition` ADD CONSTRAINT `fk_stage_definition_pipeline_id` FOREIGN KEY (`pipeline_id`) REFERENCES `pipeline_definition` (`id`) ON DELETE CASCADE;
ALTER TABLE `stage_definition` ADD CONSTRAINT `fk_stage_definition_leads_to_pillar_id` FOREIGN KEY (`leads_to_pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `participant_stage_event` ADD CONSTRAINT `fk_participant_stage_event_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `participant_stage_event` ADD CONSTRAINT `fk_participant_stage_event_stage_definition_id` FOREIGN KEY (`stage_definition_id`) REFERENCES `stage_definition` (`id`) ON DELETE CASCADE;
ALTER TABLE `project` ADD CONSTRAINT `fk_project_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `project` ADD CONSTRAINT `fk_project_donor_id` FOREIGN KEY (`donor_id`) REFERENCES `donor` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_from_pillar_id` FOREIGN KEY (`from_pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_to_pillar_id` FOREIGN KEY (`to_pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_from_stage_id` FOREIGN KEY (`from_stage_id`) REFERENCES `stage_definition` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_to_project_id` FOREIGN KEY (`to_project_id`) REFERENCES `project` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_to_partner_institution_id` FOREIGN KEY (`to_partner_institution_id`) REFERENCES `partner_institution` (`id`) ON DELETE CASCADE;
ALTER TABLE `referral` ADD CONSTRAINT `fk_referral_source_training_enrollment_id` FOREIGN KEY (`source_training_enrollment_id`) REFERENCES `training_enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `legal_case` ADD CONSTRAINT `fk_legal_case_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `legal_case` ADD CONSTRAINT `fk_legal_case_case_type_id` FOREIGN KEY (`case_type_id`) REFERENCES `case_type` (`id`) ON DELETE CASCADE;
ALTER TABLE `legal_case` ADD CONSTRAINT `fk_legal_case_advocate_provider_id` FOREIGN KEY (`advocate_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE CASCADE;
ALTER TABLE `mediation_case` ADD CONSTRAINT `fk_mediation_case_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `mediation_case` ADD CONSTRAINT `fk_mediation_case_case_type_id` FOREIGN KEY (`case_type_id`) REFERENCES `case_type` (`id`) ON DELETE CASCADE;
ALTER TABLE `mediation_case` ADD CONSTRAINT `fk_mediation_case_escalated_to_legal_case_id` FOREIGN KEY (`escalated_to_legal_case_id`) REFERENCES `legal_case` (`id`) ON DELETE CASCADE;
ALTER TABLE `mediation_session` ADD CONSTRAINT `fk_mediation_session_mediation_case_id` FOREIGN KEY (`mediation_case_id`) REFERENCES `mediation_case` (`id`) ON DELETE CASCADE;
ALTER TABLE `court_session` ADD CONSTRAINT `fk_court_session_legal_case_id` FOREIGN KEY (`legal_case_id`) REFERENCES `legal_case` (`id`) ON DELETE CASCADE;
ALTER TABLE `counselling_session` ADD CONSTRAINT `fk_counselling_session_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `counselling_session` ADD CONSTRAINT `fk_counselling_session_counsellor_provider_id` FOREIGN KEY (`counsellor_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE CASCADE;
ALTER TABLE `counselling_session` ADD CONSTRAINT `fk_counselling_session_counsellor_user_id` FOREIGN KEY (`counsellor_user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE;
ALTER TABLE `training_enrollment` ADD CONSTRAINT `fk_training_enrollment_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `training_enrollment` ADD CONSTRAINT `fk_training_enrollment_partner_institution_id` FOREIGN KEY (`partner_institution_id`) REFERENCES `partner_institution` (`id`) ON DELETE CASCADE;
ALTER TABLE `training_enrollment` ADD CONSTRAINT `fk_training_enrollment_trainer_provider_id` FOREIGN KEY (`trainer_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_session` ADD CONSTRAINT `fk_activity_session_pillar_id` FOREIGN KEY (`pillar_id`) REFERENCES `pillar` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_session` ADD CONSTRAINT `fk_activity_session_enrollment_id` FOREIGN KEY (`enrollment_id`) REFERENCES `enrollment` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_session` ADD CONSTRAINT `fk_activity_session_activity_type_id` FOREIGN KEY (`activity_type_id`) REFERENCES `activity_type_definition` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_session` ADD CONSTRAINT `fk_activity_session_activity_topic_id` FOREIGN KEY (`activity_topic_id`) REFERENCES `activity_topic` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_session` ADD CONSTRAINT `fk_activity_session_facilitator_user_id` FOREIGN KEY (`facilitator_user_id`) REFERENCES `user` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_session` ADD CONSTRAINT `fk_activity_session_facilitator_provider_id` FOREIGN KEY (`facilitator_provider_id`) REFERENCES `external_provider` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_attendance` ADD CONSTRAINT `fk_activity_attendance_session_id` FOREIGN KEY (`session_id`) REFERENCES `activity_session` (`id`) ON DELETE CASCADE;
ALTER TABLE `activity_attendance` ADD CONSTRAINT `fk_activity_attendance_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_application` ADD CONSTRAINT `fk_grant_application_project_id` FOREIGN KEY (`project_id`) REFERENCES `project` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_application` ADD CONSTRAINT `fk_grant_application_participant_id` FOREIGN KEY (`participant_id`) REFERENCES `participant` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_application` ADD CONSTRAINT `fk_grant_application_organisation_id` FOREIGN KEY (`organisation_id`) REFERENCES `organisation` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_application` ADD CONSTRAINT `fk_grant_application_application_document_id` FOREIGN KEY (`application_document_id`) REFERENCES `document` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_award` ADD CONSTRAINT `fk_grant_award_application_id` FOREIGN KEY (`application_id`) REFERENCES `grant_application` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_award` ADD CONSTRAINT `fk_grant_award_sector_id` FOREIGN KEY (`sector_id`) REFERENCES `business_sector` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_award` ADD CONSTRAINT `fk_grant_award_contract_document_id` FOREIGN KEY (`contract_document_id`) REFERENCES `document` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_disbursement` ADD CONSTRAINT `fk_grant_disbursement_grant_id` FOREIGN KEY (`grant_id`) REFERENCES `grant_award` (`id`) ON DELETE CASCADE;
ALTER TABLE `narrative_report` ADD CONSTRAINT `fk_narrative_report_project_id` FOREIGN KEY (`project_id`) REFERENCES `project` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_report` ADD CONSTRAINT `fk_grant_report_grant_award_id` FOREIGN KEY (`grant_award_id`) REFERENCES `grant_award` (`id`) ON DELETE CASCADE;
ALTER TABLE `grant_report` ADD CONSTRAINT `fk_grant_report_document_id` FOREIGN KEY (`document_id`) REFERENCES `document` (`id`) ON DELETE CASCADE;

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

-- activity_type_definition: 5 rows
INSERT INTO `activity_type_definition` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `name`, `description`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'YSLA', 'Youth Savings & Loan Association group meeting'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Mentorship', 'One-to-one or small-group mentorship circle'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Male Engagement', 'Dialogue session engaging men and boys on GBV prevention'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 'Health Talk', 'Facilitated SRH health-education talk'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, 'Life Skills Session', 'Group life-skills session for Skilling trainees');

-- activity_topic: 17 rows
INSERT INTO `activity_topic` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `activity_type_id`, `name`, `description`, `sequence_no`) VALUES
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
INSERT INTO `document` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `owner_type`, `owner_id`, `document_type`, `file_url`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 1, 'consent_form', 'mock://documents/participant/1/consent.pdf'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 2, 'consent_form', 'mock://documents/participant/2/consent.pdf'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 3, 'consent_form', 'mock://documents/participant/3/consent.pdf'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 4, 'consent_form', 'mock://documents/participant/4/consent.pdf'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 5, 'consent_form', 'mock://documents/participant/5/consent.pdf'),
  (6, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 6, 'consent_form', 'mock://documents/participant/6/consent.pdf'),
  (7, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 7, 'consent_form', 'mock://documents/participant/7/consent.pdf'),
  (8, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 8, 'consent_form', 'mock://documents/participant/8/consent.pdf'),
  (9, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 9, 'consent_form', 'mock://documents/participant/9/consent.pdf'),
  (10, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant', 10, 'consent_form', 'mock://documents/participant/10/consent.pdf'),
  (11, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'grant_application', 1, 'business_plan', 'mock://documents/grants/1/business-plan.pdf'),
  (12, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, 'group_photo', 'mock://documents/field/m1/1.jpg'),
  (13, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, 'attendance_sheet', 'mock://documents/field/m1/2.jpg'),
  (14, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, 'venue', 'mock://documents/field/m1/3.jpg'),
  (15, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, 'materials', 'mock://documents/field/m1/4.jpg'),
  (16, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, 'facilitator', 'mock://documents/field/m1/5.jpg'),
  (17, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 1, 'close-up', 'mock://documents/field/m1/6.jpg'),
  (18, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 2, 'ID_front', 'mock://documents/field/m2/1.jpg'),
  (19, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 2, 'consent_signature', 'mock://documents/field/m2/2.jpg'),
  (20, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 3, 'shop_front', 'mock://documents/field/m3/1.jpg'),
  (21, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 3, 'stock', 'mock://documents/field/m3/2.jpg'),
  (22, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 3, 'owner_at_work', 'mock://documents/field/m3/3.jpg'),
  (23, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, 'office_exterior', 'mock://documents/field/m4/1.jpg'),
  (24, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, 'board_minutes', 'mock://documents/field/m4/2.jpg'),
  (25, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, 'policy_file', 'mock://documents/field/m4/3.jpg'),
  (26, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 4, 'staff', 'mock://documents/field/m4/4.jpg'),
  (27, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 5, 'group_photo', 'mock://documents/field/m5/1.jpg'),
  (28, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 5, 'attendance_sheet', 'mock://documents/field/m5/2.jpg'),
  (29, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 5, 'venue', 'mock://documents/field/m5/3.jpg'),
  (30, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 6, 'register_page_1', 'mock://documents/field/m6/1.jpg'),
  (31, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 6, 'register_page_2', 'mock://documents/field/m6/2.jpg'),
  (32, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, 'shop_front', 'mock://documents/field/m7/1.jpg'),
  (33, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, 'stock', 'mock://documents/field/m7/2.jpg'),
  (34, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, 'owner_at_work', 'mock://documents/field/m7/3.jpg'),
  (35, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, 'receipts', 'mock://documents/field/m7/4.jpg'),
  (36, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 7, 'premises', 'mock://documents/field/m7/5.jpg'),
  (37, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'participant_stage_event', 8, 'court_notice', 'mock://documents/field/m8/1.jpg'),
  (38, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 1, 'case_intake_form', 'mock://documents/legal_case/1/1.pdf'),
  (39, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 1, 'p3_form', 'mock://documents/legal_case/1/2.pdf'),
  (40, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 2, 'case_intake_form', 'mock://documents/legal_case/2/3.pdf'),
  (41, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 3, 'case_intake_form', 'mock://documents/legal_case/3/4.pdf'),
  (42, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 4, 'case_intake_form', 'mock://documents/legal_case/4/5.pdf'),
  (43, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'legal_case', 4, 'judgment', 'mock://documents/legal_case/4/6.pdf');

-- assessment_instrument: 2 rows
INSERT INTO `assessment_instrument` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `code`, `name`, `notes`, `scoring_scale`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'ORG_CAPACITY', 'Organisation capacity', '', '1-5'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 'DUE_DILIGENCE', 'Due diligence', '', NULL);

-- assessment_criterion: 5 rows
INSERT INTO `assessment_criterion` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `instrument_id`, `section`, `label`, `max_score`, `sort_order`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Governance', 'Governance', 5, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Financial management', 'Financial management', 5, 2),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Programme delivery', 'Programme delivery', 5, 3),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'M&E capacity', 'M&E capacity', 5, 4),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 'Safeguarding', 'Safeguarding', 5, 5);

-- organisation_assessment: 4 rows
INSERT INTO `organisation_assessment` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `organisation_id`, `instrument_id`, `donor_id`, `respondent_names`, `section_comments`, `overall_recommendation`, `recorded_by`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, NULL, NULL, NULL, 'award', 8),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, NULL, NULL, NULL, 'award', 8),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, NULL, NULL, NULL, NULL, 8),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 1, NULL, NULL, NULL, 'award', 8);

-- organisation_assessment_score: 20 rows
INSERT INTO `organisation_assessment_score` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `assessment_id`, `criterion_id`, `score`, `notes`) VALUES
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
INSERT INTO `assessment_document_check` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `assessment_id`, `document_name`, `document_check_status`, `document_id`, `notes`) VALUES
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
INSERT INTO `legal_case` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `case_type_id`, `court_name`, `assigned_officer`, `next_court_date`, `court_file_number`, `ob_number`, `counsellor`, `mediation_attempted`, `mediation_outcome`, `court_status`, `ruling_date`, `outcome_notes`, `advocate_provider_id`, `opened_date`, `closed_date`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, 'Kibera Law Courts', 'Cynthia Chelimo', '2026-10-03', 'CR 2210/26', 'OB/44/2026', 'Mary Achola', 1, 'unresolved', 'in_hearing', NULL, 'Safety plan and shelter referral discussed.', 2, '2026-02-14', NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 3, NULL, NULL, '2026-10-20', NULL, NULL, NULL, 0, NULL, 'mention', NULL, NULL, NULL, '2026-05-02', NULL),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 12, 6, NULL, NULL, '2026-10-22', NULL, NULL, NULL, 0, NULL, 'plea_taken', NULL, NULL, NULL, '2026-09-06', NULL),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 9, 1, NULL, NULL, NULL, NULL, NULL, NULL, 1, 'agreement', 'judgment_delivered', '2026-06-10', NULL, NULL, '2025-12-11', '2026-06-20');

-- mediation_case: 3 rows
INSERT INTO `mediation_case` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `case_type_id`, `opened_date`, `mediator`, `respondent_name`, `outcome`, `agreement_terms`, `escalated_to_legal_case_id`, `closed_date`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, '2026-01-20', 'Chief J. Mutua', 'Partner (name on file)', 'escalated', NULL, 1, '2026-02-14'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 20, 1, '2026-06-10', 'Grace Wanjiru', 'Child''s father (name on file)', 'resolved', 'KES 6,000 monthly child maintenance from July 2026; father visits every other Saturday.', NULL, '2026-07-01'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 7, 7, '2026-09-10', 'Amina Wekesa', NULL, NULL, NULL, NULL, NULL);

-- mediation_session: 5 rows
INSERT INTO `mediation_session` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `mediation_case_id`, `session_no`, `session_date`, `outcome`, `adjournment_reason`, `next_session_date`, `venue`, `mediator`, `attended_by`, `respondent_present`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 1, '2026-01-27', 'held', NULL, '2026-02-05', 'Chief''s office, Kibera', NULL, 'Cynthia Chelimo', 1, 'Parties heard; no agreement.'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 2, '2026-02-05', 'held', NULL, NULL, 'Chief''s office, Kibera', NULL, 'Cynthia Chelimo', 1, 'Violence continued; survivor chose to report.'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 1, '2026-06-17', 'held', NULL, '2026-07-01', 'CREAW office, Nairobi', NULL, 'Amina Wekesa', 1, 'Maintenance amount discussed.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 2, '2026-07-01', 'held', NULL, NULL, 'CREAW office, Nairobi', NULL, 'Amina Wekesa', 1, 'Agreement signed by both parties.'),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, 1, '2026-09-18', 'adjourned', 'Respondent did not attend', '2026-10-16', 'Police gender desk, Kilimani', NULL, 'Amina Wekesa', 0, NULL);

-- court_session: 9 rows
INSERT INTO `court_session` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `legal_case_id`, `session_no`, `session_type`, `session_date`, `outcome`, `adjournment_reason`, `next_session_date`, `court_name`, `presiding_officer`, `attended_by`, `accused_present`, `notes`) VALUES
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
INSERT INTO `counselling_session` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `session_no`, `session_date`, `session_type`, `counsellor_provider_id`, `counsellor_user_id`, `notes`) VALUES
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
INSERT INTO `training_enrollment` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `enrollment_id`, `pathway`, `partner_institution_id`, `trainer_provider_id`, `course_name`, `start_date`, `completion_date`, `training_status`, `current_work_status`, `workstation`, `monthly_salary`, `recommended_for_grant`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 'apprenticeship', 7, 3, 'Tailoring & design', '2025-11-09', '2026-04-02', 'completed', 'self_employed', 'Tailoring workshop, Mathare', 18000, 1),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 8, 'community_center', NULL, NULL, 'ICT basics', '2026-07-15', NULL, 'ongoing', NULL, NULL, NULL, 0),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 17, 'tvet', 1, NULL, 'Electrical installation', '2026-01-12', '2026-07-30', 'completed', 'employed', 'Solar installer, Eldoret', 24000, 0),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 18, 'apprenticeship', NULL, NULL, 'Hairdressing & beauty', '2026-02-01', '2026-05-15', 'dropped_out', 'seeking_work', NULL, NULL, 0),
  (5, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 19, 'community_center', 7, NULL, 'Catering & pastry', '2026-03-02', '2026-08-28', 'completed', 'self_employed', 'Food kiosk, Kibera', NULL, 1);

-- activity_session: 4 rows
INSERT INTO `activity_session` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `pillar_id`, `enrollment_id`, `activity_type_id`, `activity_topic_id`, `session_date`, `venue`, `topic`, `facilitator_user_id`, `facilitator_provider_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 4, NULL, '2026-09-24', 'Kilifi County Hospital', 'Facility referral day', NULL, 1, NULL),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 4, 11, '2026-07-01', 'Kibera Ward Office', NULL, 9, NULL, 'Quarter-opening health talk.'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 3, NULL, 1, 1, '2026-08-20', 'Kibera Ward Office', NULL, 9, NULL, 'Community-wide YSLA meeting.'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 6, NULL, 5, 15, '2026-08-01', 'Rift Valley Technical', NULL, 9, NULL, 'Life-skills session for TVET trainees.');

-- activity_attendance: 4 rows
INSERT INTO `activity_attendance` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `session_id`, `participant_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 5),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 2, 5),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 4),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 4, 5);

-- grant_application: 4 rows
INSERT INTO `grant_application` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `project_id`, `participant_id`, `organisation_id`, `requested_amount`, `grant_type`, `application_document_id`, `notes`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'APPROVED', NULL, 0, 1, 3, NULL, 60000, 'staggered_by_milestone', NULL, 'Retail shop, Kondele Market'),
  (2, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'REVIEWED', NULL, 0, 1, 2, NULL, 45000, 'staggered_by_milestone', NULL, 'Poultry farming'),
  (3, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'PREPARED', NULL, 0, 1, 4, NULL, 38000, 'staggered_by_milestone', NULL, 'Tailoring workshop'),
  (4, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'PREPARED', NULL, 0, 1, 9, NULL, 42000, 'staggered_by_milestone', NULL, 'Business training');

-- grant_award: 1 rows
INSERT INTO `grant_award` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `application_id`, `amount_awarded`, `currency`, `sector_id`, `contract_start`, `contract_end`, `grant_lifecycle_status`, `contract_document_id`) VALUES
  (1, '2026-09-27 09:00:00', '2026-09-27 09:00:00', 'ACTIVE', NULL, 0, 1, 55000, 'KES', 3, '2026-05-15', '2027-05-14', 'active', NULL);

-- grant_disbursement: 1 rows
INSERT INTO `grant_disbursement` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `grant_id`, `amount`, `percentage_of_total`, `disbursement_date`, `notes`) VALUES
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
INSERT INTO `grant_report` (`id`, `created_at`, `updated_at`, `status`, `status_description`, `is_deleted`, `grant_award_id`, `reporting_period_start`, `reporting_period_end`, `due_date`, `submitted_date`, `document_id`, `notes`) VALUES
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

SET FOREIGN_KEY_CHECKS = 1;

-- Verify the main demo data landed; the detailed counts are in the comments above.
SELECT
  (SELECT COUNT(*) FROM `user`) AS users,
  (SELECT COUNT(*) FROM `role`) AS roles,
  (SELECT COUNT(*) FROM `permission`) AS permissions,
  (SELECT COUNT(*) FROM `participant`) AS participants,
  (SELECT COUNT(*) FROM `enrollment`) AS enrollments,
  (SELECT COUNT(*) FROM `legal_case`) AS legal_cases,
  (SELECT COUNT(*) FROM `mediation_case`) AS mediation_cases,
  (SELECT COUNT(*) FROM `court_session`) AS court_sessions,
  (SELECT COUNT(*) FROM `grant_application`) AS grant_applications,
  (SELECT COUNT(*) FROM `organisation_assessment`) AS organisation_assessments;
