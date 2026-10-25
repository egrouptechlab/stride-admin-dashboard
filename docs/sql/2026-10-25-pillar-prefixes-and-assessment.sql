-- One-time upgrade from the previous expanded CREAW schema.
-- Back up the database first and select the target database before running.
-- Fresh installs should use creaw.sql instead; do not run this on that schema.
-- This removes reference_item/reference_list and their stored enum values.

RENAME TABLE
  `legal_case` TO `vawg_legal_cases`,
  `mediation_case` TO `vawg_mediation_cases`,
  `mediation_session` TO `vawg_mediation_sessions`,
  `court_session` TO `vawg_court_sessions`,
  `counselling_session` TO `vawg_counselling_sessions`,
  `enrollment_service_path` TO `vawg_enrollment_service_paths`,
  `risk_assessment` TO `vawg_risk_assessments`,
  `grant_application` TO `wee_grants`,
  `grant_award` TO `wee_grant_awards`,
  `grant_disbursement` TO `wee_grant_disbursements`,
  `grant_report` TO `wee_grant_reports`,
  `bds_visit` TO `wee_bds_visits`,
  `graduation` TO `wee_graduations`,
  `assessment_instrument` TO `wros_assessment_instruments`,
  `assessment_criterion` TO `wros_assessment_criteria`,
  `organisation_assessment` TO `wros_assessments`,
  `organisation_assessment_score` TO `wros_assessment_scores`,
  `assessment_document_check` TO `wros_assessment_document_checks`,
  `training_enrollment` TO `skilling_training_enrollments`,
  `training_attendance` TO `skilling_training_attendance`,
  `activity_type_definition` TO `programme_activities`,
  `activity_topic` TO `programme_activity_contents`,
  `activity_session` TO `programme_activity_sessions`,
  `activity_attendance` TO `programme_activity_attendance`;

ALTER TABLE `programme_activity_contents`
  RENAME COLUMN `activity_type_id` TO `programme_activity_id`;
ALTER TABLE `programme_activity_sessions`
  RENAME COLUMN `activity_type_id` TO `programme_activity_id`,
  RENAME COLUMN `activity_topic_id` TO `programme_activity_content_id`,
  RENAME COLUMN `topic` TO `content_summary`;

DROP TABLE `reference_item`;
DROP TABLE `reference_list`;

SET @has_proposed_recommendation = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'wros_assessments'
    AND column_name = 'proposed_recommendation'
);
SET @assessment_ddl = IF(
  @has_proposed_recommendation = 0,
  'ALTER TABLE `wros_assessments` ADD COLUMN `proposed_recommendation` VARCHAR(60) NULL AFTER `section_comments`',
  'SELECT 1'
);
PREPARE assessment_statement FROM @assessment_ddl;
EXECUTE assessment_statement;
DEALLOCATE PREPARE assessment_statement;

UPDATE `wros_assessments`
SET `proposed_recommendation` = `status_description`,
    `status_description` = NULL
WHERE `status_description` IN ('award', 'capacity_support', 'defer', 'decline')
  AND `proposed_recommendation` IS NULL;
