-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
--
-- Host: 127.0.0.1    Database: psp_collection
-- ------------------------------------------------------
-- Server version	8.0.46-0ubuntu0.24.04.4

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `collection_account`
--

DROP TABLE IF EXISTS `collection_account`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `collection_account` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `payment_provider_id` bigint unsigned NOT NULL,
  `account_type` varchar(20) NOT NULL,
  `shortcode` varchar(30) NOT NULL,
  `name` varchar(100) NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` varchar(255) DEFAULT NULL,
  `created_by` bigint unsigned DEFAULT NULL,
  `updated_by` bigint unsigned DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_collection_account_shortcode` (`payment_provider_id`,`shortcode`),
  KEY `fk_collection_account_currency` (`currency_id`),
  CONSTRAINT `fk_collection_account_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`),
  CONSTRAINT `fk_collection_account_provider` FOREIGN KEY (`payment_provider_id`) REFERENCES `payment_provider` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `collection_account`
--

LOCK TABLES `collection_account` WRITE;
/*!40000 ALTER TABLE `collection_account` DISABLE KEYS */;
INSERT INTO `collection_account` VALUES (1,1,'PAYBILL','400200','Shared Collections Paybill 1',1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:06.726','2026-11-05 07:06:06.726'),(2,1,'PAYBILL','400300','Shared Collections Paybill 2',1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:06.726','2026-11-05 07:06:06.726'),(3,2,'PAYBILL','72200','Shared Airtel Paybill',1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:06.726','2026-11-05 07:06:06.726');
/*!40000 ALTER TABLE `collection_account` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `country`
--

DROP TABLE IF EXISTS `country`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `country` (
  `id` smallint unsigned NOT NULL COMMENT 'identity country id (from the event payload)',
  `country_code` char(2) NOT NULL,
  `alpha3_code` char(3) NOT NULL,
  `numeric_code` char(3) NOT NULL,
  `name` varchar(80) NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `dial_code` varchar(4) NOT NULL,
  `national_number_length` tinyint unsigned NOT NULL,
  `is_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_country_code` (`country_code`),
  UNIQUE KEY `uq_country_alpha3` (`alpha3_code`),
  UNIQUE KEY `uq_country_numeric` (`numeric_code`),
  KEY `fk_country_currency` (`currency_id`),
  CONSTRAINT `fk_country_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`),
  CONSTRAINT `ck_country_alpha3` CHECK (regexp_like(`alpha3_code`,_utf8mb4'^[A-Z]{3}$',_utf8mb4'c')),
  CONSTRAINT `ck_country_code` CHECK (regexp_like(`country_code`,_utf8mb4'^[A-Z]{2}$',_utf8mb4'c')),
  CONSTRAINT `ck_country_dial_code` CHECK (regexp_like(`dial_code`,_utf8mb4'^[1-9][0-9]{0,3}$')),
  CONSTRAINT `ck_country_number_length` CHECK ((`national_number_length` between 4 and 12)),
  CONSTRAINT `ck_country_numeric` CHECK (regexp_like(`numeric_code`,_utf8mb4'^[0-9]{3}$'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `country`
--

LOCK TABLES `country` WRITE;
/*!40000 ALTER TABLE `country` DISABLE KEYS */;
INSERT INTO `country` VALUES (1,'KE','KEN','404','Kenya',1,'254',9,1,0,'2026-11-05 07:05:46','2026-11-05 07:05:47'),(2,'UG','UGA','800','Uganda',2,'256',9,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46'),(3,'TZ','TZA','834','Tanzania',3,'255',9,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46'),(4,'RW','RWA','646','Rwanda',4,'250',9,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46'),(5,'BI','BDI','108','Burundi',5,'257',8,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46'),(6,'SS','SSD','728','South Sudan',6,'211',9,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46'),(7,'CD','COD','180','DR Congo',7,'243',9,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46'),(8,'SO','SOM','706','Somalia',8,'252',9,0,0,'2026-11-05 07:05:46','2026-11-05 07:05:46');
/*!40000 ALTER TABLE `country` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `currency`
--

DROP TABLE IF EXISTS `currency`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `currency` (
  `id` smallint unsigned NOT NULL COMMENT 'identity currency id (from the event payload)',
  `currency_code` char(3) NOT NULL,
  `numeric_code` char(3) NOT NULL,
  `name` varchar(60) NOT NULL,
  `minor_units` tinyint unsigned NOT NULL,
  `is_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_currency_code` (`currency_code`),
  UNIQUE KEY `uq_currency_numeric` (`numeric_code`),
  CONSTRAINT `ck_currency_code` CHECK (regexp_like(`currency_code`,_utf8mb4'^[A-Z]{3}$',_utf8mb4'c')),
  CONSTRAINT `ck_currency_minor_units` CHECK ((`minor_units` <= 4)),
  CONSTRAINT `ck_currency_numeric` CHECK (regexp_like(`numeric_code`,_utf8mb4'^[0-9]{3}$'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `currency`
--

LOCK TABLES `currency` WRITE;
/*!40000 ALTER TABLE `currency` DISABLE KEYS */;
INSERT INTO `currency` VALUES (1,'KES','404','Kenyan Shilling',2,1,0,'2026-11-05 07:05:44','2026-11-05 07:05:49'),(2,'UGX','800','Ugandan Shilling',0,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(3,'TZS','834','Tanzanian Shilling',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(4,'RWF','646','Rwandan Franc',0,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(5,'BIF','108','Burundian Franc',0,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(6,'SSP','728','South Sudanese Pound',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(7,'CDF','976','Congolese Franc',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(8,'SOS','706','Somali Shilling',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(9,'USD','840','US Dollar',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(10,'EUR','978','Euro',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44'),(11,'GBP','826','Pound Sterling',2,0,0,'2026-11-05 07:05:44','2026-11-05 07:05:44');
/*!40000 ALTER TABLE `currency` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `fee_plan`
--

DROP TABLE IF EXISTS `fee_plan`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fee_plan` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(40) NOT NULL,
  `name` varchar(120) NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` varchar(255) DEFAULT NULL,
  `created_by` bigint unsigned DEFAULT NULL,
  `updated_by` bigint unsigned DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fee_plan_code` (`code`),
  KEY `fk_fee_plan_currency` (`currency_id`),
  CONSTRAINT `fk_fee_plan_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `fee_plan`
--

LOCK TABLES `fee_plan` WRITE;
/*!40000 ALTER TABLE `fee_plan` DISABLE KEYS */;
INSERT INTO `fee_plan` VALUES (1,'STD-KE','Standard 1.5% (min 5, max 200)',1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:37.749','2026-11-05 07:06:37.749'),(2,'TIERED-KE','Tiered bands',1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:37.749','2026-11-05 07:06:37.749'),(3,'SCHOOL-KE','Schools: flat 30 per payment',1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:37.749','2026-11-05 07:06:37.749');
/*!40000 ALTER TABLE `fee_plan` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `fee_plan_tier`
--

DROP TABLE IF EXISTS `fee_plan_tier`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `fee_plan_tier` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `fee_plan_id` bigint unsigned NOT NULL,
  `min_amount` decimal(15,2) NOT NULL,
  `max_amount` decimal(15,2) DEFAULT NULL,
  `fixed_fee` decimal(15,2) NOT NULL DEFAULT '0.00',
  `percent_bps` smallint unsigned NOT NULL DEFAULT '0',
  `min_fee` decimal(15,2) NOT NULL DEFAULT '0.00',
  `max_fee` decimal(15,2) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fee_plan_tier_start` (`fee_plan_id`,`min_amount`),
  CONSTRAINT `fk_fee_plan_tier_plan` FOREIGN KEY (`fee_plan_id`) REFERENCES `fee_plan` (`id`),
  CONSTRAINT `ck_fee_plan_tier_bps` CHECK ((`percent_bps` <= 10000)),
  CONSTRAINT `ck_fee_plan_tier_caps` CHECK (((`max_fee` is null) or (`max_fee` >= `min_fee`))),
  CONSTRAINT `ck_fee_plan_tier_range` CHECK (((`max_amount` is null) or (`max_amount` >= `min_amount`))),
  CONSTRAINT `ck_fee_plan_tier_whole_money` CHECK (((`min_amount` = truncate(`min_amount`,0)) and (`max_amount` = truncate(`max_amount`,0)) and (`fixed_fee` = truncate(`fixed_fee`,0)) and (`min_fee` = truncate(`min_fee`,0)) and (`max_fee` = truncate(`max_fee`,0)) and (`min_amount` >= 0) and (`fixed_fee` >= 0) and (`min_fee` >= 0)))
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `fee_plan_tier`
--

LOCK TABLES `fee_plan_tier` WRITE;
/*!40000 ALTER TABLE `fee_plan_tier` DISABLE KEYS */;
INSERT INTO `fee_plan_tier` VALUES (2,1,1.00,NULL,0.00,150,5.00,200.00,0,'2026-11-05 07:06:43.036','2026-11-05 07:06:43.036'),(3,2,1.00,100.00,0.00,0,0.00,NULL,0,'2026-11-05 07:06:43.036','2026-11-05 07:06:43.036'),(4,2,101.00,1000.00,10.00,0,10.00,NULL,0,'2026-11-05 07:06:43.036','2026-11-05 07:06:43.036'),(5,2,1001.00,10000.00,0.00,100,15.00,NULL,0,'2026-11-05 07:06:43.036','2026-11-05 07:06:43.036'),(6,2,10001.00,NULL,0.00,80,100.00,300.00,0,'2026-11-05 07:06:43.036','2026-11-05 07:06:43.036'),(7,3,1.00,NULL,30.00,0,30.00,30.00,0,'2026-11-05 07:06:43.036','2026-11-05 07:06:43.036');
/*!40000 ALTER TABLE `fee_plan_tier` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `merchant`
--

DROP TABLE IF EXISTS `merchant`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `merchant` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `organisation_id` bigint unsigned NOT NULL,
  `legal_name` varchar(150) NOT NULL,
  `trading_name` varchar(150) NOT NULL,
  `email` varchar(254) DEFAULT NULL,
  `phone_number` varchar(15) DEFAULT NULL,
  `country_id` smallint unsigned NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `identity_status` varchar(30) NOT NULL,
  `identity_version` bigint unsigned NOT NULL,
  `identity_synced_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `merchant_code` varchar(8) DEFAULT NULL,
  `industry_mcc` char(4) DEFAULT NULL,
  `collection_webhook_url` varchar(500) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_merchant_organisation` (`organisation_id`),
  UNIQUE KEY `uq_merchant_code` (`merchant_code`),
  KEY `fk_merchant_country` (`country_id`),
  KEY `fk_merchant_currency` (`currency_id`),
  CONSTRAINT `fk_merchant_country` FOREIGN KEY (`country_id`) REFERENCES `country` (`id`),
  CONSTRAINT `fk_merchant_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`),
  CONSTRAINT `ck_merchant_code` CHECK (regexp_like(`merchant_code`,_utf8mb4'^[A-Z][A-Z0-9]{2,7}$',_utf8mb4'c')),
  CONSTRAINT `ck_merchant_mcc` CHECK (regexp_like(`industry_mcc`,_utf8mb4'^[0-9]{4}$')),
  CONSTRAINT `ck_merchant_webhook_url` CHECK (regexp_like(`collection_webhook_url`,_utf8mb4'^https://'))
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `merchant`
--

LOCK TABLES `merchant` WRITE;
/*!40000 ALTER TABLE `merchant` DISABLE KEYS */;
INSERT INTO `merchant` VALUES (1,1,'Acme Supplies Ltd','Acme','finance@acme.example','254720000111',1,1,'ACTIVE',3,'2026-11-01 08:00:00.000','ACME','5099','https://acme.example/payments/cb',0,'2026-11-05 07:06:19.757','2026-11-05 07:06:19.757'),(2,2,'Java House Ltd','Java House',NULL,NULL,1,1,'SUSPENDED',4,'2026-11-01 08:00:00.000','JAVA01','5812',NULL,0,'2026-11-05 07:06:19.757','2026-11-05 07:06:19.757'),(3,4,'Kilele Hardware Ltd','Kilele Hardware','accounts@kilele.example','254722000444',1,1,'ACTIVE',7,'2026-11-02 09:30:00.000','KILELE','5251','https://kilele.example/mpesa/notify',0,'2026-11-05 07:06:19.757','2026-11-05 07:06:19.757'),(4,5,'Zuri Academy Trust','Zuri Academy','bursar@zuri.example','254733000555',1,1,'ACTIVE',8,'2026-11-02 09:31:00.000','ZURI','8211','https://zuri.example/api/fees/callback',0,'2026-11-05 07:06:19.757','2026-11-05 07:06:19.757');
/*!40000 ALTER TABLE `merchant` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `merchant_collection_account`
--

DROP TABLE IF EXISTS `merchant_collection_account`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `merchant_collection_account` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `merchant_id` bigint unsigned NOT NULL,
  `collection_account_id` bigint unsigned NOT NULL,
  `accept_merchant_prefix` tinyint(1) NOT NULL DEFAULT '1',
  `accept_generated_ref` tinyint(1) NOT NULL DEFAULT '1',
  `status` varchar(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` varchar(255) DEFAULT NULL,
  `created_by` bigint unsigned DEFAULT NULL,
  `updated_by` bigint unsigned DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_merchant_collection_account` (`merchant_id`,`collection_account_id`),
  KEY `ix_merchant_collection_account_account` (`collection_account_id`),
  CONSTRAINT `fk_merchant_collection_account_account` FOREIGN KEY (`collection_account_id`) REFERENCES `collection_account` (`id`),
  CONSTRAINT `fk_merchant_collection_account_merchant` FOREIGN KEY (`merchant_id`) REFERENCES `merchant` (`id`),
  CONSTRAINT `ck_merchant_collection_account_method` CHECK (((0 <> `accept_merchant_prefix`) or (0 <> `accept_generated_ref`)))
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `merchant_collection_account`
--

LOCK TABLES `merchant_collection_account` WRITE;
/*!40000 ALTER TABLE `merchant_collection_account` DISABLE KEYS */;
INSERT INTO `merchant_collection_account` VALUES (3,1,1,1,1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:36.366','2026-11-05 07:06:36.366'),(4,1,3,1,1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:36.366','2026-11-05 07:06:36.366'),(5,2,1,1,1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:36.366','2026-11-05 07:06:36.366'),(6,3,2,1,0,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:36.366','2026-11-05 07:06:36.366'),(7,4,2,1,1,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:36.366','2026-11-05 07:06:36.366');
/*!40000 ALTER TABLE `merchant_collection_account` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `merchant_service`
--

DROP TABLE IF EXISTS `merchant_service`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `merchant_service` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `merchant_id` bigint unsigned NOT NULL,
  `service_code` varchar(40) NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `is_default` tinyint(1) NOT NULL DEFAULT '0',
  `notify_customer` tinyint(1) NOT NULL DEFAULT '1',
  `allows_reversal` tinyint(1) NOT NULL DEFAULT '0',
  `allows_partial_payment` tinyint(1) NOT NULL DEFAULT '0',
  `allows_overpayment` tinyint(1) NOT NULL DEFAULT '0',
  `min_amount` decimal(15,2) NOT NULL DEFAULT '1.00',
  `max_amount` decimal(15,2) NOT NULL DEFAULT '250000.00',
  `status` varchar(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` varchar(255) DEFAULT NULL,
  `created_by` bigint unsigned DEFAULT NULL,
  `updated_by` bigint unsigned DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `default_marker` bigint unsigned GENERATED ALWAYS AS (if(((0 <> `is_default`) and (0 = `is_deleted`)),`merchant_id`,NULL)) STORED,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_merchant_service_code` (`merchant_id`,`service_code`),
  UNIQUE KEY `uq_merchant_service_merchant` (`id`,`merchant_id`),
  UNIQUE KEY `uq_merchant_service_default` (`default_marker`),
  KEY `fk_merchant_service_currency` (`currency_id`),
  CONSTRAINT `fk_merchant_service_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`),
  CONSTRAINT `fk_merchant_service_merchant` FOREIGN KEY (`merchant_id`) REFERENCES `merchant` (`id`),
  CONSTRAINT `ck_merchant_service_limits` CHECK (((`min_amount` >= 1) and (`max_amount` >= `min_amount`))),
  CONSTRAINT `ck_merchant_service_whole_money` CHECK (((`min_amount` = truncate(`min_amount`,0)) and (`max_amount` = truncate(`max_amount`,0))))
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `merchant_service`
--

LOCK TABLES `merchant_service` WRITE;
/*!40000 ALTER TABLE `merchant_service` DISABLE KEYS */;
INSERT INTO `merchant_service` (`id`, `merchant_id`, `service_code`, `currency_id`, `is_default`, `notify_customer`, `allows_reversal`, `allows_partial_payment`, `allows_overpayment`, `min_amount`, `max_amount`, `status`, `status_description`, `created_by`, `updated_by`, `is_deleted`, `created_at`, `updated_at`) VALUES (1,1,'SALES',1,1,1,1,0,0,10.00,150000.00,'ACTIVE',NULL,3,NULL,0,'2026-11-05 07:06:27.061','2026-11-05 07:06:27.061'),(2,1,'INVOICES',1,0,1,0,1,0,100.00,250000.00,'ACTIVE',NULL,3,NULL,0,'2026-11-05 07:06:27.061','2026-11-05 07:06:27.061'),(3,2,'CAFE',1,1,1,0,0,0,10.00,50000.00,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:27.061','2026-11-05 07:06:27.061'),(4,3,'SHOP',1,1,1,1,0,0,10.00,150000.00,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:27.061','2026-11-05 07:06:27.061'),(5,3,'DELIVERY',1,0,0,0,0,0,50.00,5000.00,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:27.061','2026-11-05 07:06:27.061'),(6,4,'FEES',1,1,1,0,1,1,100.00,250000.00,'ACTIVE',NULL,1,NULL,0,'2026-11-05 07:06:27.061','2026-11-05 07:06:27.061');
/*!40000 ALTER TABLE `merchant_service` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `merchant_service_fee_plan`
--

DROP TABLE IF EXISTS `merchant_service_fee_plan`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `merchant_service_fee_plan` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `merchant_service_id` bigint unsigned NOT NULL,
  `fee_plan_id` bigint unsigned NOT NULL,
  `fee_paid_by_customer` tinyint(1) NOT NULL DEFAULT '0',
  `effective_from` datetime(3) NOT NULL,
  `effective_to` datetime(3) DEFAULT NULL,
  `created_by` bigint unsigned DEFAULT NULL,
  `updated_by` bigint unsigned DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_merchant_service_fee_plan_lookup` (`merchant_service_id`,`effective_from`),
  KEY `fk_merchant_service_fee_plan_plan` (`fee_plan_id`),
  CONSTRAINT `fk_merchant_service_fee_plan_plan` FOREIGN KEY (`fee_plan_id`) REFERENCES `fee_plan` (`id`),
  CONSTRAINT `fk_merchant_service_fee_plan_service` FOREIGN KEY (`merchant_service_id`) REFERENCES `merchant_service` (`id`),
  CONSTRAINT `ck_merchant_service_fee_plan_window` CHECK (((`effective_to` is null) or (`effective_to` > `effective_from`)))
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `merchant_service_fee_plan`
--

LOCK TABLES `merchant_service_fee_plan` WRITE;
/*!40000 ALTER TABLE `merchant_service_fee_plan` DISABLE KEYS */;
INSERT INTO `merchant_service_fee_plan` VALUES (2,1,1,0,'2026-01-01 00:00:00.000',NULL,1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407'),(3,2,2,0,'2026-01-01 00:00:00.000',NULL,1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407'),(4,3,1,0,'2026-01-01 00:00:00.000','2026-07-01 00:00:00.000',1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407'),(5,3,2,0,'2026-07-01 00:00:00.000',NULL,1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407'),(6,4,1,0,'2026-01-01 00:00:00.000',NULL,1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407'),(7,5,2,0,'2026-01-01 00:00:00.000',NULL,1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407'),(8,6,3,1,'2026-01-01 00:00:00.000',NULL,1,NULL,0,'2026-11-05 07:06:44.407','2026-11-05 07:06:44.407');
/*!40000 ALTER TABLE `merchant_service_fee_plan` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `merchant_webhook`
--

DROP TABLE IF EXISTS `merchant_webhook`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `merchant_webhook` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `merchant_id` bigint unsigned NOT NULL,
  `event_type` varchar(40) NOT NULL,
  `idempotency_key` varchar(80) NOT NULL,
  `received_payment_id` bigint unsigned DEFAULT NULL,
  `payment_request_id` bigint unsigned DEFAULT NULL,
  `payload` json NOT NULL,
  `next_attempt_at` datetime(3) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'PENDING',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_merchant_webhook_idempotency` (`idempotency_key`),
  KEY `ix_merchant_webhook_due` (`status`,`next_attempt_at`),
  KEY `ix_merchant_webhook_merchant` (`merchant_id`,`created_at`),
  KEY `fk_merchant_webhook_received_payment` (`received_payment_id`),
  KEY `fk_merchant_webhook_request` (`payment_request_id`),
  CONSTRAINT `fk_merchant_webhook_merchant` FOREIGN KEY (`merchant_id`) REFERENCES `merchant` (`id`),
  CONSTRAINT `fk_merchant_webhook_received_payment` FOREIGN KEY (`received_payment_id`) REFERENCES `received_payment` (`id`),
  CONSTRAINT `fk_merchant_webhook_request` FOREIGN KEY (`payment_request_id`) REFERENCES `payment_request` (`id`),
  CONSTRAINT `ck_merchant_webhook_subject` CHECK (((`received_payment_id` is null) <> (`payment_request_id` is null)))
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `merchant_webhook`
--

LOCK TABLES `merchant_webhook` WRITE;
/*!40000 ALTER TABLE `merchant_webhook` DISABLE KEYS */;
INSERT INTO `merchant_webhook` VALUES (1,1,'PAYMENT_SUCCESS','whk_acme_88201',1,NULL,'{\"amount\": 2500, \"receipt\": \"TK47A1B2C3\", \"merchant_transaction_id\": \"ACME-POS-88201\"}',NULL,'DELIVERED',NULL,0,'2026-11-04 07:10:25.000','2026-11-05 07:07:23.886'),(2,4,'PAYMENT_SUCCESS','whk_zuri_2291t3',2,NULL,'{\"amount\": 15000, \"receipt\": \"TK47Z9Y8X7\", \"reference\": \"4829131\", \"merchant_transaction_id\": \"ZURI-ADM-2291-T3\"}',NULL,'DELIVERED',NULL,0,'2026-11-04 07:52:32.000','2026-11-05 07:07:23.886'),(3,1,'PAYMENT_EXPIRED','whk_acme_88213',NULL,3,'{\"reason\": \"Push timed out; fallback reference not paid\", \"merchant_transaction_id\": \"ACME-POS-88213\"}','2026-11-04 12:05:00.000','PENDING','HTTP 503 from merchant',0,'2026-11-04 12:00:01.000','2026-11-05 07:07:23.886'),(4,1,'SUSPENSE_ALLOCATED','whk_acme_inv50',6,NULL,'{\"amount\": 2000, \"receipt\": \"TK47C1B2A3\", \"bill_ref\": \"INV50\"}',NULL,'DELIVERED',NULL,0,'2026-11-04 16:02:01.000','2026-11-05 07:07:23.886');
/*!40000 ALTER TABLE `merchant_webhook` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `merchant_webhook_attempt`
--

DROP TABLE IF EXISTS `merchant_webhook_attempt`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `merchant_webhook_attempt` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `merchant_webhook_id` bigint unsigned NOT NULL,
  `attempt_no` smallint unsigned NOT NULL,
  `http_status` smallint unsigned DEFAULT NULL,
  `response_ms` int unsigned DEFAULT NULL,
  `error_message` varchar(255) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_merchant_webhook_attempt` (`merchant_webhook_id`,`attempt_no`),
  CONSTRAINT `fk_merchant_webhook_attempt_webhook` FOREIGN KEY (`merchant_webhook_id`) REFERENCES `merchant_webhook` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `merchant_webhook_attempt`
--

LOCK TABLES `merchant_webhook_attempt` WRITE;
/*!40000 ALTER TABLE `merchant_webhook_attempt` DISABLE KEYS */;
INSERT INTO `merchant_webhook_attempt` VALUES (1,1,1,200,184,NULL,'2026-11-04 07:10:26.000'),(2,2,1,500,1210,'Internal Server Error','2026-11-04 07:52:33.000'),(3,2,2,200,233,NULL,'2026-11-04 07:52:36.000'),(4,3,1,503,10000,'Service Unavailable (timeout)','2026-11-04 12:00:12.000'),(5,4,1,200,150,NULL,'2026-11-04 16:02:02.000');
/*!40000 ALTER TABLE `merchant_webhook_attempt` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `outbox_event`
--

DROP TABLE IF EXISTS `outbox_event`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `outbox_event` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `event_type` varchar(80) NOT NULL,
  `entity_type` varchar(40) NOT NULL,
  `entity_id` bigint unsigned NOT NULL,
  `payload` json NOT NULL,
  `published_at` datetime(3) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'PENDING',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_outbox_event_status` (`status`,`id`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `outbox_event`
--

LOCK TABLES `outbox_event` WRITE;
/*!40000 ALTER TABLE `outbox_event` DISABLE KEYS */;
INSERT INTO `outbox_event` VALUES (1,'push.requested','payment_request',1,'{\"amount\": 2500, \"provider\": \"SAFKE\"}','2026-11-04 07:10:00.000','PUBLISHED',NULL,0,'2026-11-04 07:10:00.000','2026-11-05 07:07:31.554'),(2,'payment.received','received_payment',1,'{\"fee\": 38, \"net\": 2462, \"amount\": 2500, \"organisation_id\": 1}','2026-11-04 07:10:24.000','PUBLISHED',NULL,0,'2026-11-04 07:10:24.000','2026-11-05 07:07:31.554'),(3,'push.requested','payment_request',2,'{\"amount\": 15030, \"provider\": \"SAFKE\"}','2026-11-04 07:38:00.000','PUBLISHED',NULL,0,'2026-11-04 07:38:00.000','2026-11-05 07:07:31.554'),(4,'payment.received','received_payment',2,'{\"fee\": 30, \"net\": 15000, \"amount\": 15030, \"organisation_id\": 5}','2026-11-04 07:52:31.000','PUBLISHED',NULL,0,'2026-11-04 07:52:31.000','2026-11-05 07:07:31.554'),(5,'payment.received','received_payment',3,'{\"fee\": 150, \"net\": 9850, \"amount\": 10000, \"organisation_id\": 1}','2026-11-04 08:15:03.000','PUBLISHED',NULL,0,'2026-11-04 08:15:03.000','2026-11-05 07:07:31.554'),(6,'push.requested','payment_request',3,'{\"amount\": 1200, \"provider\": \"SAFKE\"}','2026-11-04 09:00:00.000','PUBLISHED',NULL,0,'2026-11-04 09:00:00.000','2026-11-05 07:07:31.554'),(7,'push.requested','payment_request',4,'{\"amount\": 800, \"provider\": \"SAFKE\"}','2026-11-04 10:00:00.000','PUBLISHED',NULL,0,'2026-11-04 10:00:00.000','2026-11-05 07:07:31.554'),(8,'suspense.refund_requested','received_payment',7,'{\"amount\": 700, \"payer_masked\": \"2547 ***** 119\"}','2026-11-04 15:06:00.000','PUBLISHED',NULL,0,'2026-11-04 15:06:00.000','2026-11-05 07:07:31.554'),(9,'payment.received','received_payment',5,'{\"fee\": 7, \"net\": 443, \"amount\": 450, \"organisation_id\": 1}',NULL,'FAILED','Kafka broker unavailable; will retry',0,'2026-11-04 13:02:10.000','2026-11-05 07:07:32.795');
/*!40000 ALTER TABLE `outbox_event` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `payment_provider`
--

DROP TABLE IF EXISTS `payment_provider`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `payment_provider` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(30) NOT NULL,
  `name` varchar(100) NOT NULL,
  `provider_type` varchar(20) NOT NULL,
  `country_id` smallint unsigned NOT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_provider_code` (`code`),
  KEY `fk_payment_provider_country` (`country_id`),
  CONSTRAINT `fk_payment_provider_country` FOREIGN KEY (`country_id`) REFERENCES `country` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `payment_provider`
--

LOCK TABLES `payment_provider` WRITE;
/*!40000 ALTER TABLE `payment_provider` DISABLE KEYS */;
INSERT INTO `payment_provider` VALUES (1,'SAFKE','Safaricom M-Pesa','MNO',1,'ACTIVE',NULL,0,'2026-11-05 07:05:54.702','2026-11-05 07:05:54.702'),(2,'AIRTELKE','Airtel Money','MNO',1,'ACTIVE',NULL,0,'2026-11-05 07:05:54.702','2026-11-05 07:05:54.702');
/*!40000 ALTER TABLE `payment_provider` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `payment_reference`
--

DROP TABLE IF EXISTS `payment_reference`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `payment_reference` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `reference_code` varchar(12) NOT NULL,
  `merchant_service_id` bigint unsigned NOT NULL,
  `merchant_bill_ref` varchar(64) DEFAULT NULL,
  `amount_rule` varchar(10) NOT NULL DEFAULT 'EXACT',
  `expected_amount` decimal(15,2) DEFAULT NULL,
  `single_use` tinyint(1) NOT NULL DEFAULT '1',
  `expires_at` datetime(3) DEFAULT NULL,
  `consumed_at` datetime(3) DEFAULT NULL,
  `released_at` datetime(3) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'ACTIVE',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `live_code` varchar(12) GENERATED ALWAYS AS (if(((`released_at` is null) and (0 = `is_deleted`)),`reference_code`,NULL)) STORED,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_reference_live_code` (`live_code`),
  KEY `ix_payment_reference_code` (`reference_code`,`created_at`),
  KEY `ix_payment_reference_service` (`merchant_service_id`,`created_at`),
  KEY `ix_payment_reference_release` (`released_at`,`expires_at`),
  CONSTRAINT `fk_payment_reference_service` FOREIGN KEY (`merchant_service_id`) REFERENCES `merchant_service` (`id`),
  CONSTRAINT `ck_payment_reference_code` CHECK (regexp_like(`reference_code`,_utf8mb4'^[1-9][0-9]{5,11}$')),
  CONSTRAINT `ck_payment_reference_whole_money` CHECK (((`expected_amount` = truncate(`expected_amount`,0)) and (`expected_amount` > 0)))
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `payment_reference`
--

LOCK TABLES `payment_reference` WRITE;
/*!40000 ALTER TABLE `payment_reference` DISABLE KEYS */;
INSERT INTO `payment_reference` (`id`, `reference_code`, `merchant_service_id`, `merchant_bill_ref`, `amount_rule`, `expected_amount`, `single_use`, `expires_at`, `consumed_at`, `released_at`, `status`, `status_description`, `is_deleted`, `created_at`, `updated_at`) VALUES (1,'4829131',3,'TAB-0912','EXACT',640.00,1,'2026-09-12 18:00:00.000','2026-09-12 13:05:10.000','2026-10-13 00:15:00.000','CONSUMED',NULL,0,'2026-09-12 12:58:00.000','2026-11-05 07:06:45.999'),(2,'4829131',6,'ADM-2291-T3','EXACT',15030.00,1,'2026-11-05 07:40:00.000','2026-11-04 07:52:31.000',NULL,'CONSUMED',NULL,0,'2026-11-04 07:40:05.000','2026-11-05 07:06:45.999'),(3,'7301583',1,'POS-88213','EXACT',1200.00,1,'2026-11-04 12:00:00.000',NULL,NULL,'EXPIRED',NULL,0,'2026-11-04 09:03:40.000','2026-11-05 07:06:45.999');
/*!40000 ALTER TABLE `payment_reference` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `payment_request`
--

DROP TABLE IF EXISTS `payment_request`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `payment_request` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` binary(16) NOT NULL,
  `merchant_id` bigint unsigned NOT NULL,
  `merchant_service_id` bigint unsigned NOT NULL,
  `merchant_transaction_id` varchar(64) NOT NULL,
  `requested_by_user_account_id` bigint unsigned DEFAULT NULL,
  `requested_by_api_client_id` bigint unsigned DEFAULT NULL,
  `collection_account_id` bigint unsigned NOT NULL,
  `payment_reference_id` bigint unsigned DEFAULT NULL,
  `payer_msisdn_hmac` binary(32) NOT NULL,
  `payer_msisdn_enc` varbinary(256) NOT NULL,
  `payer_msisdn_masked` varchar(16) NOT NULL,
  `pii_key_version` smallint unsigned NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `fee_amount` decimal(15,2) NOT NULL DEFAULT '0.00',
  `fee_paid_by_customer` tinyint(1) NOT NULL DEFAULT '0',
  `customer_amount` decimal(15,2) GENERATED ALWAYS AS ((`amount` + if(`fee_paid_by_customer`,`fee_amount`,0))) STORED,
  `payment_mode` varchar(20) NOT NULL,
  `description` varchar(140) DEFAULT NULL,
  `expires_at` datetime(3) DEFAULT NULL,
  `fallback_message_ref` varchar(64) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'PENDING',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_request_public` (`public_id`),
  UNIQUE KEY `uq_payment_request_idempotency` (`merchant_id`,`merchant_transaction_id`),
  KEY `ix_payment_request_status` (`status`,`created_at`),
  KEY `ix_payment_request_payer` (`payer_msisdn_hmac`,`created_at`),
  KEY `fk_payment_request_service` (`merchant_service_id`,`merchant_id`),
  KEY `fk_payment_request_account` (`collection_account_id`),
  KEY `fk_payment_request_reference` (`payment_reference_id`),
  CONSTRAINT `fk_payment_request_account` FOREIGN KEY (`collection_account_id`) REFERENCES `collection_account` (`id`),
  CONSTRAINT `fk_payment_request_merchant` FOREIGN KEY (`merchant_id`) REFERENCES `merchant` (`id`),
  CONSTRAINT `fk_payment_request_reference` FOREIGN KEY (`payment_reference_id`) REFERENCES `payment_reference` (`id`),
  CONSTRAINT `fk_payment_request_service` FOREIGN KEY (`merchant_service_id`, `merchant_id`) REFERENCES `merchant_service` (`id`, `merchant_id`),
  CONSTRAINT `ck_payment_request_amount` CHECK (((`amount` > 0) and ((0 <> `fee_paid_by_customer`) or (`fee_amount` < `amount`)))),
  CONSTRAINT `ck_payment_request_requested_by` CHECK (((`requested_by_user_account_id` is null) <> (`requested_by_api_client_id` is null))),
  CONSTRAINT `ck_payment_request_whole_money` CHECK (((`amount` = truncate(`amount`,0)) and (`fee_amount` = truncate(`fee_amount`,0)) and (`fee_amount` >= 0)))
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `payment_request`
--

LOCK TABLES `payment_request` WRITE;
/*!40000 ALTER TABLE `payment_request` DISABLE KEYS */;
INSERT INTO `payment_request` (`id`, `public_id`, `merchant_id`, `merchant_service_id`, `merchant_transaction_id`, `requested_by_user_account_id`, `requested_by_api_client_id`, `collection_account_id`, `payment_reference_id`, `payer_msisdn_hmac`, `payer_msisdn_enc`, `payer_msisdn_masked`, `pii_key_version`, `amount`, `fee_amount`, `fee_paid_by_customer`, `payment_mode`, `description`, `expires_at`, `fallback_message_ref`, `status`, `status_description`, `is_deleted`, `created_at`, `updated_at`) VALUES (1,_binary '\ñ\Ø\çx\ÍX5˜\'\0PVa3¡',1,1,'ACME-POS-88201',NULL,1,1,NULL,_binary 'hv\å´]Õ†l\Þª\ó\è\àƒp\0\â%¥R‚ž‚“\÷H',_binary '\0','2547****0222',1,2500.00,38.00,0,'STK_PUSH','Counter sale 88201','2026-11-04 07:13:00.000',NULL,'PAID',NULL,0,'2026-11-04 07:10:00.000','2026-11-05 07:06:50.094'),(2,_binary '\ñ\Ø\çx\Í^5˜\'\0PVa3¡',4,6,'ZURI-ADM-2291-T3',NULL,6,2,2,_binary '\Ãat\îŸúœO\nO*@&\ìã±»>I\ëÖ¾1m)±_±',_binary '\0','2547****3444',1,15000.00,30.00,1,'STK_PUSH','Term 3 fees, admission 2291','2026-11-05 07:40:00.000','msg_01HZX4Q7ZURI2291','PAID','Paid by fallback reference',0,'2026-11-04 07:38:00.000','2026-11-05 07:06:50.094'),(3,_binary '\ñ\Ø\çx\ÍaF˜\'\0PVa3¡',1,1,'ACME-POS-88213',3,NULL,1,3,_binary '$\Îs\Êe\"¶\Ù\ß(…™CE|t\÷±¿‚\ã\Òo­N;v+',_binary '\0','2547****1222',1,1200.00,18.00,0,'STK_PUSH','Counter sale 88213','2026-11-04 12:00:00.000','msg_01HZX6B2ACME88213','EXPIRED','Push timed out; fallback reference not paid',0,'2026-11-04 09:00:00.000','2026-11-05 07:06:50.094'),(4,_binary '\ñ\Ø\çx\ÍdS˜\'\0PVa3¡',3,4,'KIL-ORD-5531',NULL,5,2,NULL,_binary 'Bn\Ù	Œ%†Up\ë‚H¨V‡\óD¡a\ÇhÁÂ™\çw',_binary '\0','2547****8777',1,800.00,12.00,0,'STK_PUSH','Order 5531: cement x2','2026-11-04 10:03:00.000',NULL,'PROCESSING',NULL,0,'2026-11-04 10:00:00.000','2026-11-05 07:06:50.094');
/*!40000 ALTER TABLE `payment_request` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `processed_event`
--

DROP TABLE IF EXISTS `processed_event`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `processed_event` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `source_service` varchar(40) NOT NULL,
  `source_event_id` bigint unsigned NOT NULL,
  `event_type` varchar(80) NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_processed_event` (`source_service`,`source_event_id`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `processed_event`
--

LOCK TABLES `processed_event` WRITE;
/*!40000 ALTER TABLE `processed_event` DISABLE KEYS */;
INSERT INTO `processed_event` VALUES (1,'identity',3,'merchant.feature.changed','2026-11-01 08:00:00.000'),(2,'identity',4,'merchant.feature.changed','2026-11-01 08:00:00.000'),(3,'identity',7,'merchant.feature.changed','2026-11-02 09:30:00.000'),(4,'identity',8,'merchant.feature.changed','2026-11-02 09:31:00.000'),(5,'ledger',5001,'ledger.entry_posted','2026-11-04 07:10:25.000'),(6,'ledger',5002,'ledger.entry_posted','2026-11-04 07:52:32.000'),(7,'ledger',5003,'ledger.entry_posted','2026-11-04 08:15:04.000'),(8,'ledger',5004,'ledger.entry_posted','2026-11-04 11:20:46.000'),(9,'ledger',5005,'ledger.entry_posted','2026-11-04 15:05:13.000'),(10,'ledger',5006,'ledger.entry_posted','2026-11-04 16:02:01.000');
/*!40000 ALTER TABLE `processed_event` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `provider_c2b_message`
--

DROP TABLE IF EXISTS `provider_c2b_message`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `provider_c2b_message` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `collection_account_id` bigint unsigned NOT NULL,
  `stage` varchar(20) NOT NULL,
  `provider_transaction_id` varchar(64) NOT NULL,
  `raw_amount` decimal(18,2) NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `bill_ref_raw` varchar(100) DEFAULT NULL,
  `payer_msisdn_hmac` binary(32) DEFAULT NULL,
  `payer_msisdn_enc` varbinary(256) DEFAULT NULL,
  `payer_msisdn_masked` varchar(16) DEFAULT NULL,
  `pii_key_version` smallint unsigned DEFAULT NULL,
  `provider_time` datetime(3) DEFAULT NULL,
  `raw_payload` json NOT NULL,
  `match_method` varchar(30) NOT NULL DEFAULT 'NONE',
  `matched_service_id` bigint unsigned DEFAULT NULL,
  `matched_reference_id` bigint unsigned DEFAULT NULL,
  `merchant_bill_ref` varchar(64) DEFAULT NULL,
  `decision` varchar(20) NOT NULL,
  `reason_code` varchar(40) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_provider_c2b_message` (`collection_account_id`,`provider_transaction_id`,`stage`),
  KEY `ix_provider_c2b_message_time` (`collection_account_id`,`created_at`),
  KEY `fk_provider_c2b_message_currency` (`currency_id`),
  KEY `fk_provider_c2b_message_service` (`matched_service_id`),
  KEY `fk_provider_c2b_message_reference` (`matched_reference_id`),
  CONSTRAINT `fk_provider_c2b_message_account` FOREIGN KEY (`collection_account_id`) REFERENCES `collection_account` (`id`),
  CONSTRAINT `fk_provider_c2b_message_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`),
  CONSTRAINT `fk_provider_c2b_message_reference` FOREIGN KEY (`matched_reference_id`) REFERENCES `payment_reference` (`id`),
  CONSTRAINT `fk_provider_c2b_message_service` FOREIGN KEY (`matched_service_id`) REFERENCES `merchant_service` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `provider_c2b_message`
--

LOCK TABLES `provider_c2b_message` WRITE;
/*!40000 ALTER TABLE `provider_c2b_message` DISABLE KEYS */;
INSERT INTO `provider_c2b_message` VALUES (1,2,'VALIDATION','TK47Z9Y8X7',15030.00,1,'482 9131',NULL,NULL,'2547 ***** 444',NULL,'2026-11-04 07:52:30.000','{\"TransactionType\": \"Pay Bill\", \"BusinessShortCode\": \"400300\"}','GENERATED_REFERENCE',6,2,'ADM-2291-T3','ACCEPTED',NULL,'2026-11-04 07:52:30.120'),(2,2,'CONFIRMATION','TK47Z9Y8X7',15030.00,1,'482 9131',NULL,NULL,'2547 ***** 444',NULL,'2026-11-04 07:52:31.000','{\"TransactionType\": \"Pay Bill\", \"BusinessShortCode\": \"400300\"}','GENERATED_REFERENCE',6,2,'ADM-2291-T3','ACCEPTED',NULL,'2026-11-04 07:52:31.480'),(3,1,'VALIDATION','TK47M5N6P7',10000.00,1,'ACME#INV45',NULL,NULL,'2547 ***** 901',NULL,'2026-11-04 08:15:02.000','{\"BusinessShortCode\": \"400200\"}','MERCHANT_PREFIX',1,NULL,'INV45','ACCEPTED',NULL,'2026-11-04 08:15:02.200'),(4,1,'CONFIRMATION','TK47M5N6P7',10000.00,1,'ACME#INV45',NULL,NULL,'2547 ***** 901',NULL,'2026-11-04 08:15:03.000','{\"BusinessShortCode\": \"400200\"}','MERCHANT_PREFIX',1,NULL,'INV45','ACCEPTED',NULL,'2026-11-04 08:15:03.900'),(5,2,'CONFIRMATION','TK47K1L2M3',3000.00,1,'kilele inv 77',NULL,NULL,'2547 ***** 318',NULL,'2026-11-04 11:20:44.000','{\"BusinessShortCode\": \"400300\"}','MERCHANT_PREFIX',4,NULL,'INV 77','ACCEPTED',NULL,'2026-11-04 11:20:45.010'),(6,3,'CONFIRMATION','AM2611048841',450.00,1,'ACME#ORD9',NULL,NULL,'2547 ***** 552',NULL,'2026-11-04 13:02:10.000','{\"shortcode\": \"72200\"}','MERCHANT_PREFIX',1,NULL,'ORD9','ACCEPTED',NULL,'2026-11-04 13:02:10.700'),(7,1,'VALIDATION','TK47J7H6G5',500.00,1,'JAVA01',NULL,NULL,'2547 ***** 230',NULL,'2026-11-04 09:41:00.000','{\"BusinessShortCode\": \"400200\"}','MERCHANT_PREFIX',3,NULL,NULL,'REJECTED','MERCHANT_INACTIVE','2026-11-04 09:41:00.330'),(8,1,'CONFIRMATION','TK47F4E3D2',1500.50,1,'ACME#INV46',NULL,NULL,'2547 ***** 677',NULL,'2026-11-04 12:10:09.000','{\"BusinessShortCode\": \"400200\"}','MERCHANT_PREFIX',1,NULL,'INV46','SUSPENSE','FRACTIONAL_AMOUNT','2026-11-04 12:10:09.900'),(9,1,'CONFIRMATION','TK47C1B2A3',2000.00,1,'ACM#INV50',NULL,NULL,'2547 ***** 845',NULL,'2026-11-04 14:30:51.000','{\"BusinessShortCode\": \"400200\"}','NONE',NULL,NULL,NULL,'SUSPENSE','UNKNOWN_MERCHANT','2026-11-04 14:30:51.420'),(10,1,'CONFIRMATION','TK47Q9W8E7',700.00,1,'12345',NULL,NULL,'2547 ***** 119',NULL,'2026-11-04 15:05:12.000','{\"BusinessShortCode\": \"400200\"}','NONE',NULL,NULL,NULL,'SUSPENSE','UNKNOWN_REFERENCE','2026-11-04 15:05:12.050');
/*!40000 ALTER TABLE `provider_c2b_message` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `push_attempt`
--

DROP TABLE IF EXISTS `push_attempt`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `push_attempt` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `payment_request_id` bigint unsigned NOT NULL,
  `attempt_no` smallint unsigned NOT NULL DEFAULT '1',
  `amount` decimal(15,2) NOT NULL,
  `provider_request_id` varchar(100) DEFAULT NULL,
  `provider_result_code` varchar(20) DEFAULT NULL,
  `sent_at` datetime(3) DEFAULT NULL,
  `next_status_check_at` datetime(3) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'CREATED',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_push_attempt_no` (`payment_request_id`,`attempt_no`),
  UNIQUE KEY `uq_push_attempt_provider_request` (`provider_request_id`),
  KEY `ix_push_attempt_status_check` (`status`,`next_status_check_at`),
  CONSTRAINT `fk_push_attempt_request` FOREIGN KEY (`payment_request_id`) REFERENCES `payment_request` (`id`),
  CONSTRAINT `ck_push_attempt_whole_money` CHECK (((`amount` = truncate(`amount`,0)) and (`amount` > 0)))
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `push_attempt`
--

LOCK TABLES `push_attempt` WRITE;
/*!40000 ALTER TABLE `push_attempt` DISABLE KEYS */;
INSERT INTO `push_attempt` VALUES (1,1,1,2500.00,'ws_CO_04112026071001A1','0','2026-11-04 07:10:01.000',NULL,'SUCCESS','The service request is processed successfully.',0,'2026-11-04 07:10:00.000','2026-11-05 07:06:56.962'),(2,2,1,15030.00,'ws_CO_04112026073801Z1','1032','2026-11-04 07:38:01.000',NULL,'CANCELLED_BY_USER','Request cancelled by user',0,'2026-11-04 07:38:00.000','2026-11-05 07:06:56.962'),(3,3,1,1200.00,'ws_CO_04112026090001A2','1037','2026-11-04 09:00:01.000',NULL,'TIMED_OUT','DS timeout user cannot be reached',0,'2026-11-04 09:00:00.000','2026-11-05 07:06:56.962'),(4,4,1,800.00,'ws_CO_04112026100001K1',NULL,'2026-11-04 10:00:01.000','2026-11-04 10:00:31.000','SENT',NULL,0,'2026-11-04 10:00:00.000','2026-11-05 07:06:56.962');
/*!40000 ALTER TABLE `push_attempt` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `push_attempt_event`
--

DROP TABLE IF EXISTS `push_attempt_event`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `push_attempt_event` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `push_attempt_id` bigint unsigned NOT NULL,
  `from_status` varchar(30) DEFAULT NULL,
  `to_status` varchar(30) NOT NULL,
  `source` varchar(20) NOT NULL,
  `provider_result_code` varchar(20) DEFAULT NULL,
  `detail` json DEFAULT NULL,
  `actor` varchar(64) DEFAULT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `ix_push_attempt_event_attempt` (`push_attempt_id`,`created_at`),
  CONSTRAINT `fk_push_attempt_event_attempt` FOREIGN KEY (`push_attempt_id`) REFERENCES `push_attempt` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=12 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `push_attempt_event`
--

LOCK TABLES `push_attempt_event` WRITE;
/*!40000 ALTER TABLE `push_attempt_event` DISABLE KEYS */;
INSERT INTO `push_attempt_event` VALUES (1,1,NULL,'CREATED','API',NULL,NULL,'psp-collection','2026-11-04 07:10:00.000'),(2,1,'CREATED','SENT','SYSTEM',NULL,NULL,'adapter-safke','2026-11-04 07:10:01.000'),(3,1,'SENT','SUCCESS','CALLBACK','0','{\"MpesaReceiptNumber\": \"TK47A1B2C3\"}','adapter-safke','2026-11-04 07:10:24.000'),(4,2,NULL,'CREATED','API',NULL,NULL,'psp-collection','2026-11-04 07:38:00.000'),(5,2,'CREATED','SENT','SYSTEM',NULL,NULL,'adapter-safke','2026-11-04 07:38:01.000'),(6,2,'SENT','CANCELLED_BY_USER','CALLBACK','1032',NULL,'adapter-safke','2026-11-04 07:38:19.000'),(7,3,NULL,'CREATED','API',NULL,NULL,'psp-collection','2026-11-04 09:00:00.000'),(8,3,'CREATED','SENT','SYSTEM',NULL,NULL,'adapter-safke','2026-11-04 09:00:01.000'),(9,3,'SENT','TIMED_OUT','POLLER','1037',NULL,'status-checker','2026-11-04 09:03:35.000'),(10,4,NULL,'CREATED','API',NULL,NULL,'psp-collection','2026-11-04 10:00:00.000'),(11,4,'CREATED','SENT','SYSTEM',NULL,NULL,'adapter-safke','2026-11-04 10:00:01.000');
/*!40000 ALTER TABLE `push_attempt_event` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `received_payment`
--

DROP TABLE IF EXISTS `received_payment`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `received_payment` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `public_id` binary(16) NOT NULL,
  `push_attempt_id` bigint unsigned DEFAULT NULL,
  `provider_c2b_message_id` bigint unsigned DEFAULT NULL,
  `collection_account_id` bigint unsigned NOT NULL,
  `provider_transaction_id` varchar(64) NOT NULL,
  `currency_id` smallint unsigned NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `fee_amount` decimal(15,2) NOT NULL DEFAULT '0.00',
  `net_amount` decimal(15,2) GENERATED ALWAYS AS ((`amount` - `fee_amount`)) STORED,
  `merchant_service_id` bigint unsigned DEFAULT NULL,
  `allocation_method` varchar(30) DEFAULT NULL,
  `merchant_bill_ref` varchar(64) DEFAULT NULL,
  `received_at` datetime(3) NOT NULL,
  `allocated_at` datetime(3) DEFAULT NULL,
  `ledger_entry_id` bigint unsigned DEFAULT NULL,
  `ledger_posted_at` datetime(3) DEFAULT NULL,
  `status` varchar(30) NOT NULL,
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_received_payment_public` (`public_id`),
  UNIQUE KEY `uq_received_payment_receipt` (`collection_account_id`,`provider_transaction_id`),
  UNIQUE KEY `uq_received_payment_push` (`push_attempt_id`),
  UNIQUE KEY `uq_received_payment_c2b` (`provider_c2b_message_id`),
  KEY `ix_received_payment_service` (`merchant_service_id`,`received_at`),
  KEY `ix_received_payment_status` (`status`,`received_at`),
  KEY `ix_received_payment_ledger` (`ledger_entry_id`,`received_at`),
  KEY `fk_received_payment_currency` (`currency_id`),
  CONSTRAINT `fk_received_payment_account` FOREIGN KEY (`collection_account_id`) REFERENCES `collection_account` (`id`),
  CONSTRAINT `fk_received_payment_c2b` FOREIGN KEY (`provider_c2b_message_id`) REFERENCES `provider_c2b_message` (`id`),
  CONSTRAINT `fk_received_payment_currency` FOREIGN KEY (`currency_id`) REFERENCES `currency` (`id`),
  CONSTRAINT `fk_received_payment_push` FOREIGN KEY (`push_attempt_id`) REFERENCES `push_attempt` (`id`),
  CONSTRAINT `fk_received_payment_service` FOREIGN KEY (`merchant_service_id`) REFERENCES `merchant_service` (`id`),
  CONSTRAINT `ck_received_payment_amount` CHECK (((`amount` > 0) and (`fee_amount` <= `amount`))),
  CONSTRAINT `ck_received_payment_source` CHECK (((`push_attempt_id` is null) <> (`provider_c2b_message_id` is null))),
  CONSTRAINT `ck_received_payment_whole_money` CHECK (((`amount` = truncate(`amount`,0)) and (`fee_amount` = truncate(`fee_amount`,0)) and (`fee_amount` >= 0)))
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `received_payment`
--

LOCK TABLES `received_payment` WRITE;
/*!40000 ALTER TABLE `received_payment` DISABLE KEYS */;
INSERT INTO `received_payment` (`id`, `public_id`, `push_attempt_id`, `provider_c2b_message_id`, `collection_account_id`, `provider_transaction_id`, `currency_id`, `amount`, `fee_amount`, `merchant_service_id`, `allocation_method`, `merchant_bill_ref`, `received_at`, `allocated_at`, `ledger_entry_id`, `ledger_posted_at`, `status`, `status_description`, `is_deleted`, `created_at`, `updated_at`) VALUES (1,_binary '\ñ\Ø\ç‡S\ßü˜\'\0PVa3¡',1,NULL,1,'TK47A1B2C3',1,2500.00,38.00,1,'PAYMENT_REQUEST','ACME-POS-88201','2026-11-04 07:10:24.000','2026-11-04 07:10:24.000',1001,'2026-11-04 07:10:25.000','ALLOCATED',NULL,0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464'),(2,_binary '\ñ\Ø\ç‡Så‘˜\'\0PVa3¡',NULL,2,2,'TK47Z9Y8X7',1,15030.00,30.00,6,'GENERATED_REFERENCE','ADM-2291-T3','2026-11-04 07:52:31.000','2026-11-04 07:52:31.000',1002,'2026-11-04 07:52:32.000','ALLOCATED',NULL,0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464'),(3,_binary '\ñ\Ø\ç‡S\çy˜\'\0PVa3¡',NULL,4,1,'TK47M5N6P7',1,10000.00,150.00,1,'MERCHANT_PREFIX','INV45','2026-11-04 08:15:03.000','2026-11-04 08:15:03.000',1003,'2026-11-04 08:15:04.000','ALLOCATED',NULL,0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464'),(4,_binary '\ñ\Ø\ç‡S\èz˜\'\0PVa3¡',NULL,5,2,'TK47K1L2M3',1,3000.00,45.00,4,'MERCHANT_PREFIX','INV 77','2026-11-04 11:20:44.000','2026-11-04 11:20:45.000',1004,'2026-11-04 11:20:46.000','ALLOCATED',NULL,0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464'),(5,_binary '\ñ\Ø\ç‡S\éR˜\'\0PVa3¡',NULL,6,3,'AM2611048841',1,450.00,7.00,1,'MERCHANT_PREFIX','ORD9','2026-11-04 13:02:10.000','2026-11-04 13:02:10.000',NULL,NULL,'ALLOCATED','Awaiting ledger posting',0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464'),(6,_binary '\ñ\Ø\ç‡S\êO˜\'\0PVa3¡',NULL,9,1,'TK47C1B2A3',1,2000.00,30.00,1,'MANUAL','INV50','2026-11-04 14:30:51.000','2026-11-04 16:02:00.000',1006,'2026-11-04 16:02:01.000','ALLOCATED','Customer typed ACM instead of ACME',0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464'),(7,_binary '\ñ\Ø\ç‡S\ë*˜\'\0PVa3¡',NULL,10,1,'TK47Q9W8E7',1,700.00,0.00,NULL,NULL,NULL,'2026-11-04 15:05:12.000',NULL,1005,'2026-11-04 15:05:13.000','SUSPENSE','Refund requested',0,'2026-11-05 07:07:14.464','2026-11-05 07:07:14.464');
/*!40000 ALTER TABLE `received_payment` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `suspense_case`
--

DROP TABLE IF EXISTS `suspense_case`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `suspense_case` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `received_payment_id` bigint unsigned DEFAULT NULL,
  `provider_c2b_message_id` bigint unsigned DEFAULT NULL,
  `reason_code` varchar(40) NOT NULL,
  `resolution` varchar(30) DEFAULT NULL,
  `resolved_by` bigint unsigned DEFAULT NULL,
  `resolved_at` datetime(3) DEFAULT NULL,
  `refund_payout_reference` varchar(80) DEFAULT NULL,
  `status` varchar(30) NOT NULL DEFAULT 'OPEN',
  `status_description` varchar(255) DEFAULT NULL,
  `is_deleted` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_suspense_case_received_payment` (`received_payment_id`),
  UNIQUE KEY `uq_suspense_case_c2b` (`provider_c2b_message_id`),
  KEY `ix_suspense_case_open` (`status`,`created_at`),
  CONSTRAINT `fk_suspense_case_c2b` FOREIGN KEY (`provider_c2b_message_id`) REFERENCES `provider_c2b_message` (`id`),
  CONSTRAINT `fk_suspense_case_received_payment` FOREIGN KEY (`received_payment_id`) REFERENCES `received_payment` (`id`),
  CONSTRAINT `ck_suspense_case_subject` CHECK (((`received_payment_id` is null) <> (`provider_c2b_message_id` is null)))
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `suspense_case`
--

LOCK TABLES `suspense_case` WRITE;
/*!40000 ALTER TABLE `suspense_case` DISABLE KEYS */;
INSERT INTO `suspense_case` VALUES (1,NULL,8,'FRACTIONAL_AMOUNT',NULL,NULL,NULL,NULL,'OPEN',NULL,0,'2026-11-04 12:10:10.000','2026-11-05 07:07:22.450'),(2,6,NULL,'UNKNOWN_MERCHANT','ALLOCATED_TO_MERCHANT',2,'2026-11-04 16:02:00.000',NULL,'CLOSED','Customer confirmed by phone it was for Acme invoice 50',0,'2026-11-04 14:30:52.000','2026-11-05 07:07:22.450'),(3,7,NULL,'UNKNOWN_REFERENCE','REFUNDED_TO_CUSTOMER',2,NULL,'po_01HZXB7R1F2Q','REFUND_PENDING','No merchant claims it; refund via B2C',0,'2026-11-04 15:05:13.000','2026-11-05 07:07:22.450');
/*!40000 ALTER TABLE `suspense_case` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-11-11 20:34:36
