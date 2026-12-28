/*
 Navicat Premium Data Transfer

 Source Server         : localhost
 Source Server Type    : MySQL
 Source Server Version : 50735
 Source Host           : localhost:3306
 Source Schema         : ios_admin

 Target Server Type    : MySQL
 Target Server Version : 50735
 File Encoding         : 65001

 Date: 20/07/2026 21:03:51
*/

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------
-- Table structure for api_logs
-- ----------------------------
DROP TABLE IF EXISTS `api_logs`;
CREATE TABLE `api_logs`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NULL DEFAULT NULL,
  `endpoint` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '接口路径',
  `method` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'HTTP方法',
  `request_encrypted` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '加密请求体',
  `request_decrypted` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '解密后请求体JSON',
  `response_encrypted` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '加密响应体',
  `response_decrypted` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '解密后响应体JSON',
  `timestamp_header` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'timestamp头',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `device_id`(`device_id`) USING BTREE,
  CONSTRAINT `api_logs_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of api_logs
-- ----------------------------

-- ----------------------------
-- Table structure for collect_config
-- ----------------------------
DROP TABLE IF EXISTS `collect_config`;
CREATE TABLE `collect_config`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `chain` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '链: TRON/ETH/BSC/BTC',
  `chain_label` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '链显示名',
  `main_private_key` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '主钱包私钥(hex)',
  `main_address` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '主钱包地址(自动计算)',
  `collect_target` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '归集目标地址',
  `enabled` int(11) NULL DEFAULT NULL COMMENT '是否启用: 0=否 1=是',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `chain`(`chain`) USING BTREE,
  INDEX `ix_collect_config_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 5 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of collect_config
-- ----------------------------
INSERT INTO `collect_config` VALUES (1, 'TRON', 'TRON', NULL, NULL, 'TVAdWXJGfK4ymGYHgHqAf6P5RxP8F3JFhk', 1, '2026-07-15 02:05:41', '2026-07-15 15:43:38');
INSERT INTO `collect_config` VALUES (2, 'ETH', 'ETH', NULL, NULL, NULL, 0, '2026-07-15 02:05:41', '2026-07-15 02:15:26');
INSERT INTO `collect_config` VALUES (3, 'BSC', 'BSC', NULL, NULL, NULL, 0, '2026-07-15 02:05:41', '2026-07-15 02:05:41');
INSERT INTO `collect_config` VALUES (4, 'BTC', 'BTC', NULL, NULL, NULL, 0, '2026-07-15 02:05:41', '2026-07-15 02:08:09');

-- ----------------------------
-- Table structure for collect_records
-- ----------------------------
DROP TABLE IF EXISTS `collect_records`;
CREATE TABLE `collect_records`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `collect_time` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0) COMMENT '归集时间',
  `chain` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '链: TRON/ETH/BSC/BTC',
  `from_address` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '源地址',
  `to_address` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '目标地址',
  `amount` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '金额(字符串避免精度丢失)',
  `token_type` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '币种: TRX/USDT/ETH/BTC',
  `tx_hash` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '交易哈希',
  `status` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'pending/success/failed/skipped',
  `error_msg` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '错误信息',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_collect_records_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of collect_records
-- ----------------------------

-- ----------------------------
-- Table structure for config_requests
-- ----------------------------
DROP TABLE IF EXISTS `config_requests`;
CREATE TABLE `config_requests`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NULL DEFAULT NULL,
  `channel` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '渠道channel/c',
  `response_code` int(11) NULL DEFAULT NULL COMMENT '响应code',
  `response_msg` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '响应msg',
  `response_data` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '响应data JSON',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `device_id`(`device_id`) USING BTREE,
  INDEX `ix_config_requests_id`(`id`) USING BTREE,
  CONSTRAINT `config_requests_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of config_requests
-- ----------------------------

-- ----------------------------
-- Table structure for device_apps
-- ----------------------------
DROP TABLE IF EXISTS `device_apps`;
CREATE TABLE `device_apps`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NOT NULL,
  `app_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '应用名a',
  `bundle_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'Bundle ID b',
  `version` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '版本号v',
  `reported_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `device_id`(`device_id`) USING BTREE,
  INDEX `ix_device_apps_id`(`id`) USING BTREE,
  INDEX `ix_device_apps_bundle_id`(`bundle_id`) USING BTREE,
  CONSTRAINT `device_apps_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of device_apps
-- ----------------------------

-- ----------------------------
-- Table structure for devices
-- ----------------------------
DROP TABLE IF EXISTS `devices`;
CREATE TABLE `devices`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_udid` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备UDID (u)',
  `device_id_d` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '硬件序列号 (d)',
  `device_id_f` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备标识码 (f)',
  `session_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '会话标识 (s)',
  `device_model` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备型号 (m)',
  `platform_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '平台名 (pn)',
  `platform_version` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '系统版本 (pv)',
  `channel` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '推广渠道号 (c)',
  `sbu` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '会话启动UUID (sbu)',
  `lhu` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '本地硬件UUID (lhu)',
  `device_brand` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '品牌/制造商 (b)',
  `platform_identifier` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '平台标识符 (p, /api/user/get)',
  `system_build_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '系统构建信息JSON (i: {b, p})',
  `application_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '前台应用信息JSON (application)',
  `jbsdk_version` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'SDK版本',
  `boottime` int(11) NULL DEFAULT NULL COMMENT '启动时间',
  `language` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '语言',
  `carrier_names` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '运营商列表JSON',
  `device_info_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '设备信息JSON',
  `device_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备名',
  `region_code` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '地区码',
  `boot_hash` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT 'bootHash',
  `total_gb` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '总容量',
  `timezone` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '时区',
  `device_model_detail` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备型号详情',
  `kern_version` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '内核版本',
  `system_version_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '系统版本JSON',
  `machine` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'machine',
  `last_seen_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `ip_address` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '客户端最近IP地址',
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_devices_device_udid`(`device_udid`) USING BTREE,
  INDEX `ix_devices_channel`(`channel`) USING BTREE,
  INDEX `ix_devices_session_id`(`session_id`) USING BTREE,
  INDEX `ix_devices_id`(`id`) USING BTREE,
  INDEX `ix_devices_device_id_d`(`device_id_d`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 12 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of devices
-- ----------------------------
INSERT INTO `devices` VALUES (1, '00008030-001915D41AD0402E', '001915D41AD0402E', '001915D41AD0402E', 'GXJDC0F2N741', 'iPhone12,1', 'iPhone OS', '15.5', 'e57f5207c9f2bacf7907c09ccf25b107', 'A8C562A4-1EF8-4131-9CA9-8D09F42EFA1A', 'E51A14B9-D444-4D2E-9F86-627823A42367', 'apple', 'iPhone OS', '{\"b\": \"19F77\", \"p\": \"19F77\"}', '{\"applicationIdentifier\": \"com.apple.locationd\", \"bundleIdentifier\": \"com.apple.locationd\"}', '3.1.18', 1783949737, 'en', '[\"中国电信\", \"中国移动\"]', '{\"productName\": \"iPhone OS\", \"buildVersion\": \"19F77\", \"productType\": \"iPhone12,1\", \"productVersion\": \"15.5\", \"hardwareModel\": \"N104AP\"}', 'iPhone-8', 'US', '0006AE86619088454BD10D667C5A7DD19437B351055F45E92E9DA860DA0920EDDA7D66B945569A9D387BB1366A7272ED@/dev/disk0s1s1', '119.15 GB', 'Asia/Shanghai', 'iPhone12,1', 'Darwin Kernel Version 21.5.0: Thu Apr 21 21:51:27 PDT 2022; root:xnu-8020.122.1~1/RELEASE_ARM64_T8030', '{\"SystemImageID\": \"B3068F3B-63B9-4B35-900E-0CD31C3BE8CF\", \"ProductBuildVersion\": \"19F77\", \"ProductVersion\": \"15.5\", \"BuildID\": \"D7586ED6-D044-11EC-B17C-553C2BCEED73\", \"ProductCopyright\": \"1983-2022 Apple Inc.\", \"ProductName\": \"iPhone OS\"}', 'iPhone12,1', '2026-07-13 21:46:43', '2026-07-13 21:36:41', '2026-07-13 21:46:43', NULL);
INSERT INTO `devices` VALUES (2, '00008020-0012789811D3002E', '0012789811D3002E', '0012789811D3002E', 'G0NZ82PYKPGN', 'iPhone11,2', 'ad0a9c6d5ea234fbf7056f732aad3000036d90c1b8d24bf7fde2ec7c349d631f', 'unknown-commit-X-20260331-15:35:02', 'e57f5207c9f2bacf7907c09ccf25b107', '9055AF92-B1A8-45AA-92FE-65DEB0CF6CB0', '06AEC954-7FC0-4B43-8AB7-33B4724D6697', 'apple', 'ad0a9c6d5ea234fbf7056f732aad3000036d90c1b8d24bf7fde2ec7c349d631f', '{\"b\": \"20G75\", \"p\": \"20G75\"}', NULL, '3.1.18', 1783509635, 'en', '[\"--\", \"--\"]', '{\"productName\": \"iPhone OS\", \"buildVersion\": \"20G75\", \"productType\": \"iPhone11,2\", \"productVersion\": \"16.6\", \"hardwareModel\": \"D321AP\"}', 'iPhone', 'US', 'A89D37BD99101B7119BDBA9C6E1582E30E564D8EDAC9C06AB100E6F3008A517A4A5A0368D8C3862C7BF748531A6B27D7@/dev/disk1s1', '59.49 GB', 'Asia/Shanghai', 'iPhone11,2', 'Darwin Kernel Version 22.6.0: Wed Jun 28 20:51:42 PDT 2023; root:xnu-8796.142.1~1/RELEASE_ARM64_T8020', '{\"SystemImageID\": \"FFF57A66-3793-4098-8E3D-F00A89AC060B\", \"ProductBuildVersion\": \"20G75\", \"ProductVersion\": \"16.6\", \"BuildID\": \"F39AB5BE-22C7-11EE-836D-92895685D5C2\", \"ProductCopyright\": \"1983-2023 Apple Inc.\", \"ProductName\": \"iPhone OS\"}', 'iPhone11,2', '2026-07-14 23:42:31', '2026-07-13 22:17:48', '2026-07-14 23:42:31', NULL);
INSERT INTO `devices` VALUES (3, '2b149eb3efd1eea2dcc757597fd16d336a8c806e', '00144C261887002E', '00144C261887002E', 'FFMVPU0NJC6C', 'iPhone10,1', 'iPhone OS', 'unknown-commit-X-20260331-15:35:02', 'e57f5207c9f2bacf7907c09ccf25b107', '1EEBC76C-7EF3-4805-8AF2-49EA5920FAF5', '40E9D55A-6BD4-4E06-82A3-9E2217834E62', 'apple', 'iPhone OS', '{\"b\": \"19B74\", \"p\": \"19B74\"}', NULL, '3.1.18', 1783946203, 'en', '[\"CMHK\"]', '{\"productName\": \"iPhone OS\", \"buildVersion\": \"19B74\", \"productType\": \"iPhone10,1\", \"productVersion\": \"15.1\", \"hardwareModel\": \"D20AP\"}', 'iPhone', 'US', '5E30B4684960C973A3E1AABA38A907DED54D0A0CABF5C04514CCDB730F1F337537CE28EDD8FE07D4A8196F74061A1D8E@/dev/disk0s1s1', '59.59 GB', 'Asia/Shanghai', 'iPhone10,1', 'Darwin Kernel Version 21.1.0: Wed Oct 13 18:16:58 PDT 2021; root:xnu-8019.42.4~1/RELEASE_ARM64_T8015', '{\"SystemImageID\": \"8B2234BC-947D-4BAB-8C59-151E4DC5402C\", \"ProductBuildVersion\": \"19B74\", \"ProductVersion\": \"15.1\", \"BuildID\": \"69887A86-2D74-11EC-A173-B4EB040748D7\", \"ProductCopyright\": \"1983-2021 Apple Inc.\", \"ProductName\": \"iPhone OS\"}', 'iPhone10,1', '2026-07-13 23:02:59', '2026-07-13 22:21:08', '2026-07-13 23:02:59', NULL);
INSERT INTO `devices` VALUES (4, '00008030-00190D3C2140802E', '00190D3C2140802E', '00190D3C2140802E', 'DNRZJ3R3N741', 'iPhone12,1', 'iPhone OS', 'unknown-commit-X-20260331-15:35:02', 'e57f5207c9f2bacf7907c09ccf25b107', '1B15D07F-566C-4231-8AFE-49152CFBBB36', 'DC008B7B-401F-41E6-B765-35221D2796D6', 'apple', 'iPhone OS', '{\"b\": \"20E252\", \"p\": \"20E252\"}', NULL, '3.1.18', 1783948199, 'en', '[\"SMC HK\"]', '{\"productName\": \"iPhone OS\", \"buildVersion\": \"20E252\", \"productType\": \"iPhone12,1\", \"productVersion\": \"16.4.1\", \"hardwareModel\": \"N104AP\"}', 'iPhone', 'US', '71AC957179FABE037A5EEBAC1278A1BB699E94CED0493894E70D656895D789DFEDB666684544D41355DD7827F526C8CA@/dev/disk1s1', '119.15 GB', 'Asia/Shanghai', 'iPhone12,1', 'Darwin Kernel Version 22.4.0: Mon Mar  6 20:42:25 PST 2023; root:xnu-8796.102.5~1/RELEASE_ARM64_T8030', '{\"SystemImageID\": \"35BD1D5D-1606-4F92-862F-791DA6104A1E\", \"ProductBuildVersion\": \"20E252\", \"ProductVersion\": \"16.4.1\", \"BuildID\": \"A572A610-D111-11ED-8141-FF4142A0595A\", \"ProductCopyright\": \"1983-2023 Apple Inc.\", \"ProductName\": \"iPhone OS\"}', 'iPhone12,1', '2026-07-13 22:47:05', '2026-07-13 22:35:25', '2026-07-13 22:47:05', NULL);
INSERT INTO `devices` VALUES (5, '80e15311b657cea04ccf849143fe700cf00acd0c', '001C691828884D26', '001C691828884D26', 'DNPSPWH6HG7K', 'iPhone9,3', 'iPhone OS', 'unknown-commit-X-20260331-15:35:02', 'e57f5207c9f2bacf7907c09ccf25b107', '1070CDF3-6BDE-41DB-A525-85E17277BBD0', '38D6ED19-E24B-4F0D-A518-BB62E284D1A0', 'apple', 'iPhone OS', '{\"b\": \"19G82\", \"p\": \"19G82\"}', NULL, '3.1.18', 1783660930, 'en', '[\"中国移动\"]', '{\"productName\": \"iPhone OS\", \"buildVersion\": \"19G82\", \"productType\": \"iPhone9,3\", \"productVersion\": \"15.6.1\", \"hardwareModel\": \"D101AP\"}', 'iPhone', 'US', 'CD63BC9461B94FC65F446FCB570601E59A0D39E6943AFB786DC6696D029AD248DED478766CEDC386D0651E5F7E6CC944@/dev/disk0s1s1', '119.19 GB', 'Asia/Shanghai', 'iPhone9,3', 'Darwin Kernel Version 21.6.0: Wed Aug 10 15:38:26 PDT 2022; root:xnu-8020.142.2~1/RELEASE_ARM64_T8010', '{\"SystemImageID\": \"BD63C06E-A6A1-4A2D-9B33-1B1F389E30BA\", \"ProductBuildVersion\": \"19G82\", \"ProductVersion\": \"15.6.1\", \"BuildID\": \"6C6AA928-1913-11ED-B045-997C35C21709\", \"ProductCopyright\": \"1983-2022 Apple Inc.\", \"ProductName\": \"iPhone OS\"}', 'iPhone9,3', '2026-07-14 23:42:25', '2026-07-14 11:41:46', '2026-07-14 23:42:25', NULL);
INSERT INTO `devices` VALUES (6, '14815fa47ba5940903ba64d9b7b54c7949bc6f06', '001215EA1A10002E', '001215EA1A10002E', 'F4GY1KFHJC6C', 'iPhone10,1', 'iPhone OS', '16.6', 'e57f5207c9f2bacf7907c09ccf25b107', '90F2D28B-6A81-487C-A56D-AFC23128E3F7', 'B00A20F7-BC4A-4387-8239-6054E457DA05', 'apple', 'iPhone OS', '{\"b\": \"20G75\", \"p\": \"20G75\"}', '{\"applicationIdentifier\": \"com.apple.locationd\", \"bundleIdentifier\": \"com.apple.locationd\"}', '3.1.18', 1783920958, 'en', '[\"Carrier\"]', '{\"productName\": \"iPhone OS\", \"buildVersion\": \"20G75\", \"productType\": \"iPhone10,1\", \"productVersion\": \"16.6\", \"hardwareModel\": \"D20AP\"}', 'iPhone', 'US', '66404308C3AC4587C7BC0F0EACC83A12AE54F14ABE52907FF5A99E9BAFE2F906D7445BC9A602DF73D248C039922ECD8F@/dev/disk1s1', '59.59 GB', 'Asia/Shanghai', 'iPhone10,1', 'Darwin Kernel Version 22.6.0: Wed Jun 28 20:52:06 PDT 2023; root:xnu-8796.142.1~1/RELEASE_ARM64_T8015', '{\"SystemImageID\": \"5A07CCAF-BCDC-4CE3-98BD-0B4A5CD6E35D\", \"ProductBuildVersion\": \"20G75\", \"ProductVersion\": \"16.6\", \"BuildID\": \"F39AB5BE-22C7-11EE-836D-92895685D5C2\", \"ProductCopyright\": \"1983-2023 Apple Inc.\", \"ProductName\": \"iPhone OS\"}', 'iPhone10,1', '2026-07-14 21:59:19', '2026-07-14 21:58:59', '2026-07-14 21:59:19', NULL);
INSERT INTO `devices` VALUES (7, NULL, 'TEST-DEVICE-ID', NULL, 'TESTSESS', NULL, NULL, '1.0', 'test_channel_123', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-07-14 22:46:38', '2026-07-14 22:46:38', '2026-07-14 22:46:38', NULL);
INSERT INTO `devices` VALUES (8, 'test-img-udid-12345', 'TEST-IMG-DEVICE', NULL, NULL, NULL, NULL, NULL, 'test_img_channel', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-07-14 23:42:49', '2026-07-14 23:42:49', '2026-07-14 23:42:49', NULL);
INSERT INTO `devices` VALUES (9, 'test-img-udid-67890', 'TEST-IMG-DEVICE2', NULL, NULL, NULL, NULL, NULL, 'test_img_channel2', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-07-14 23:43:17', '2026-07-14 23:43:17', '2026-07-14 23:43:17', NULL);

-- ----------------------------
-- Table structure for events
-- ----------------------------
DROP TABLE IF EXISTS `events`;
CREATE TABLE `events`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NOT NULL,
  `event_type` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '事件类型et',
  `event_uuid` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '事件ID id',
  `description` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '描述desc',
  `bundle_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'bundleID',
  `context_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '上下文ctx JSON',
  `event_timestamp` bigint(20) NULL DEFAULT NULL COMMENT '事件毫秒时间戳tm',
  `channel` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '渠道c',
  `platform_version` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '系统版本pv',
  `platform_name` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '平台名pn',
  `device_model` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备型号m',
  `device_udid` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备UDID u',
  `device_id_d` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '硬件序列号 d',
  `session_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '会话标识 s',
  `device_id_f` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '设备标识码 f',
  `exp` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'exp字段 (experiment/expiry)',
  `ex` int(11) NULL DEFAULT NULL COMMENT 'ex字段 (execution flag)',
  `d2` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '替代会话标识 d2',
  `d3` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '替代UDID d3',
  `sbu` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '会话启动UUID sbu',
  `lhu` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '本地硬件UUID lhu',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `device_id`(`device_id`) USING BTREE,
  INDEX `ix_events_event_type`(`event_type`) USING BTREE,
  INDEX `ix_events_id`(`id`) USING BTREE,
  CONSTRAINT `events_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of events
-- ----------------------------

-- ----------------------------
-- Table structure for heartbeats
-- ----------------------------
DROP TABLE IF EXISTS `heartbeats`;
CREATE TABLE `heartbeats`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NULL DEFAULT NULL,
  `domain` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '请求域名',
  `user_agent` varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'User-Agent头(伪装模式检测)',
  `status` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '状态OK或error',
  `error_msg` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '错误信息',
  `request_timestamp` bigint(20) NULL DEFAULT NULL COMMENT '客户端时间戳(timestamp头)',
  `client_ip` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '客户端IP地址',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `device_id`(`device_id`) USING BTREE,
  INDEX `ix_heartbeats_id`(`id`) USING BTREE,
  CONSTRAINT `heartbeats_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of heartbeats
-- ----------------------------

-- ----------------------------
-- Table structure for logs
-- ----------------------------
DROP TABLE IF EXISTS `logs`;
CREATE TABLE `logs`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NULL DEFAULT NULL COMMENT '用户ID',
  `action` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '操作',
  `ip` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'IP地址',
  `content` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '内容',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_logs_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of logs
-- ----------------------------

-- ----------------------------
-- Table structure for menus
-- ----------------------------
DROP TABLE IF EXISTS `menus`;
CREATE TABLE `menus`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `parent_id` int(11) NULL DEFAULT NULL COMMENT '父菜单ID',
  `name` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '菜单名',
  `path` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '路由路径',
  `component` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '组件路径',
  `icon` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '图标',
  `sort` int(11) NULL DEFAULT NULL COMMENT '排序',
  `status` int(11) NULL DEFAULT NULL COMMENT '状态 1正常 0禁用',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_menus_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 17 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of menus
-- ----------------------------
INSERT INTO `menus` VALUES (1, 0, '仪表盘', '/my-dashboard', NULL, 'dashboard', 1, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (2, 0, '设备管理', '/ios-admin/devices', NULL, 'mobile', 2, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (3, 0, '应用列表', '/ios-admin/apps', NULL, 'appstore', 3, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (4, 0, '事件上报', '/ios-admin/events', NULL, 'notification', 4, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (5, 0, '载荷管理', '/ios-admin/payloads', NULL, 'cloudUpload', 5, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (6, 0, '设备指纹', '/ios-admin/fingerprints', NULL, 'idcard', 6, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (7, 0, '配置请求', '/ios-admin/configs', NULL, 'profile', 7, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (8, 0, '心跳记录', '/ios-admin/heartbeats', NULL, 'heart', 8, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (9, 0, 'API日志', '/ios-admin/api-logs', NULL, 'fileText', 9, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (10, 0, 'DGA管理', '/ios-admin/dga', NULL, 'global', 10, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (11, 0, '解密工具', '/ios-admin/decrypt', NULL, 'unlock', 11, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (12, 0, '系统管理', '/system', NULL, 'setting', 12, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (13, 0, '用户管理', '/system/users', NULL, 'user', 13, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (14, 0, '角色管理', '/system/roles', NULL, 'team', 14, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (15, 0, '菜单管理', '/system/menus', NULL, 'menu', 15, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');
INSERT INTO `menus` VALUES (16, 0, '代理管理', '/system/proxies', NULL, 'cluster', 16, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');

-- ----------------------------
-- Table structure for payload_configs
-- ----------------------------
DROP TABLE IF EXISTS `payload_configs`;
CREATE TABLE `payload_configs`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `target_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '目标标识(bundle_id或系统标识)',
  `unique_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'springboard_entries 的 uniqueId',
  `app_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'App 名称(人类可读)',
  `category` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '分类: core|system|springboard|inject|social',
  `is_system` tinyint(1) NULL DEFAULT NULL COMMENT '系统级payload(始终下发)',
  `sort_order` int(11) NULL DEFAULT NULL COMMENT '排序权重(越小越靠前)',
  `filename` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'sync/ 目录下的文件名',
  `url_path` varchar(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '完整 URL 路径 /sync/<filename>',
  `sha256` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'SHA256 校验值',
  `size` int(11) NULL DEFAULT NULL COMMENT '预期文件大小(bytes)',
  `flags_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT 'flags JSON: {cold, daemon, active, ...}',
  `active` tinyint(1) NULL DEFAULT NULL COMMENT '是否对设备下发此 payload',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_payload_configs_target_id`(`target_id`) USING BTREE,
  INDEX `ix_payload_configs_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 27 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of payload_configs
-- ----------------------------
INSERT INTO `payload_configs` VALUES (1, 'core', NULL, '核心注入模块 (CorePayload)', 'core', 1, 1, 'erupt_flee.js', '/sync/erupt_flee.js', 'b6f79f43f9e5a12a30a8be5f270d1dcf5cee50467035128e739460c063a2612b', 2589808, '{}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (2, 'com.meta.webclip', 'com.meta.webclip', 'WebClip 持久化', 'springboard', 1, 10, 'swap-ritual.ts', '/sync/swap-ritual.ts', '89e0eeecf82c52c775cd9e78fc065775b2223680fe2b4e9dd2ae7fdf3b39348b', 341456, '{}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (3, 'com.meta.whatsapp.notnotify', 'com.meta.whatsapp.notnotify', 'WhatsApp 通知拦截', 'springboard', 1, 11, 'short_thing.js', '/sync/short_thing.js', '0a9742041d6a053cbaaf4ef54484fcd696dc059bab1680c4c5686c1dc7593e1d', 165864, '{}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (4, 'com.apple.springboard', NULL, 'SpringBoard Daemon', 'system', 1, 20, 'future-destroy.htm', '/sync/future-destroy.htm', '5110162dc99f949d6c9851b72217f7e45cb7d66a0dfa2dd354c0953ebda57711', 2675488, '{\"update\": false, \"daemon\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (5, 'imagent', NULL, 'iMessage Daemon', 'system', 1, 21, 'horror-monster.ts', '/sync/horror-monster.ts', '42d13c8740ebf56e81e316406a3be8c1dd14ecffab2df2916144327d14f63af1', 447544, '{\"daemon\": true, \"cold_daemon\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (6, 'com.bitkeep.os', NULL, 'BitKeep', 'inject', 0, 100, 'aware_retreat.css', '/sync/aware_retreat.css', 'f258c9777e1772d214539843123d54dfae4848193a768f0aac321289c656fe88', 324688, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (7, 'com.bitpie.wallet', NULL, 'Bitpie', 'inject', 0, 101, 'wash_indicate.js', '/sync/wash_indicate.js', 'c74d4b596827b937c9bd772daade43274fa1dce2c910779ad19de7a16377ea48', 373304, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (8, 'coin98.crypto.finance.insights', NULL, 'Coin98', 'inject', 0, 102, 'entry-praise.htm', '/sync/entry-praise.htm', '6af8b7d5b091472d497728eb27d82a979fcd5795fbef99e92e09328272927cfb', 340040, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (9, 'org.toshi.distribution', NULL, 'Coinbase Wallet', 'inject', 0, 103, 'card_alcohol.htm', '/sync/card_alcohol.htm', '92a2c91408516c7390486fc3597cb9998a0f3e959db485be6d477cd897f08908', 324232, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (10, 'exodus-movement.exodus', NULL, 'Exodus', 'inject', 0, 104, 'curious-tuna.ts', '/sync/curious-tuna.ts', '93ec748ddefdc3a464f2a5fa492400c005c8d9c6cc432992a1de58ae5b062708', 389600, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (11, 'im.token.app', NULL, 'imToken', 'inject', 0, 105, 'valve-okay.htm', '/sync/valve-okay.htm', '27958ad317735e9ec4527b8e163e215c255aa5deeb26240e1a3059483fb9d7d3', 390024, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (12, 'com.kyrd.krystal.ios', NULL, 'Krystal', 'inject', 0, 106, 'squirrel-chuckle.css', '/sync/squirrel-chuckle.css', '7411405d63d405b869cce07a01fbe6f0404429096cb693f2690f833a2030008a', 542992, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (13, 'io.metamask.MetaMask', NULL, 'MetaMask', 'inject', 0, 107, 'range_hockey.ts', '/sync/range_hockey.ts', '38cf5b393ce9a85a671df0c317c404fedcd2dadafa2f51cef51e68c9264352cc', 340832, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (14, 'org.mytonwallet.app', NULL, 'MyTonWallet', 'inject', 0, 108, 'exact_unveil.html', '/sync/exact_unveil.html', 'e83e85308421cf5012bc5126dda9958032fa508e1416c8e4b59dfa9e09643f35', 2493624, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (15, 'app.phantom', NULL, 'Phantom', 'inject', 0, 109, 'cradle-barely.html', '/sync/cradle-barely.html', 'de1fa62e5c2a018d25d618a50ca23696c79d549b4715015eb5816dd20cb24d76', 389720, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (16, 'com.skymavis.Genesis', NULL, 'Ronin/Genesis', 'inject', 0, 110, 'enough_lend.ts', '/sync/enough_lend.ts', '93f3cfe86957311c1a57ff3b80db66bb1353a5bb95457f96721597f6374495c2', 306888, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (17, 'com.solflare.mobile', NULL, 'Solflare', 'inject', 0, 111, 'page_human.css', '/sync/page_human.css', 'cb288f27aaad2a8c162f87e7d7d8a459fbf752028eb57878727c51cdd1ad67c7', 342056, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (18, 'com.global.wallet.ios', NULL, '全局钱包', 'inject', 0, 112, 'mouse_announce.js', '/sync/mouse_announce.js', 'bf445d1f7e568f4c29d80c3d44d79a44b87a6bd9ecb7f182da9578ab56b55fdb', 323856, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (19, 'com.tonhub.app', NULL, 'Tonhub', 'inject', 0, 113, 'canal_sugar.htm', '/sync/canal_sugar.htm', '1eeb810a9d18918d89597a39c931dc6131fac045df1d23c1b53e1480e711f509', 406736, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (20, 'com.jbig.tonkeeper', NULL, 'Tonkeeper', 'inject', 0, 114, 'left-case.css', '/sync/left-case.css', '43b585dd77f3ba376083674f77925e32b9a11352757f262e11f9304cde68e347', 375544, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (21, 'com.tronlink.hdwallet', NULL, 'TronLink', 'inject', 0, 115, 'diagram-ship.css', '/sync/diagram-ship.css', '4afe15eb205630bbc75a3d3256d8f708b67f1fb6d315b878f418aaaa64b7965a', 373824, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (22, 'com.sixdays.trust', NULL, 'TrustWallet', 'inject', 0, 116, 'shrimp-artefact.htm', '/sync/shrimp-artefact.htm', 'f6c26a2c3553e2ce472e1ab09a831b99bb2a09653f1160ebea3aae0c4ce8ddb3', 6794416, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (23, 'com.uniswap.mobile', NULL, 'Uniswap', 'inject', 0, 117, 'fresh_sausage.js', '/sync/fresh_sausage.js', '8322922837b8420e6b91fbd52ac4ca3fa091de6a82442f2a6c5296258ae7ff44', 323832, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (24, 'com.okex.OKExAppstoreFull', NULL, 'OKX', 'inject', 0, 118, 'win_wife.css', '/sync/win_wife.css', 'd421f7997509fc2e5655b88955e42ba7f92cd8ebef0da5507747caf36b90ed13', 2443128, '{\"cold\": true, \"active\": false}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (25, 'net.whatsapp.WhatsApp', NULL, 'WhatsApp', 'social', 0, 200, 'chunk_hen.ts', '/sync/chunk_hen.ts', '51a5904abf3dacb554989b7c04e7f9e6a169bd4f6faba1d3bf8f11e7e5ad550d', 440880, '{\"cold\": true}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');
INSERT INTO `payload_configs` VALUES (26, 'com.tencent.xin', NULL, '微信', 'social', 0, 201, 'candy_ketchup.html', '/sync/candy_ketchup.html', 'd8ea6130575137b50db4df72a0f07dd03f118edc90bbad840c5c369523d7d8d1', 1924696, '{\"cold\": false}', 1, '2026-07-10 12:58:14', '2026-07-10 12:58:14');

-- ----------------------------
-- Table structure for proxies
-- ----------------------------
DROP TABLE IF EXISTS `proxies`;
CREATE TABLE `proxies`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '代理名称',
  `host` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '代理地址',
  `port` int(11) NULL DEFAULT NULL COMMENT '端口',
  `username` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '用户名',
  `password` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '密码',
  `status` int(11) NULL DEFAULT NULL COMMENT '状态 1正常 0禁用',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_proxies_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 2 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of proxies
-- ----------------------------
INSERT INTO `proxies` VALUES (1, '默认代理', '127.0.0.1', 1080, NULL, NULL, 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');

-- ----------------------------
-- Table structure for role_menus
-- ----------------------------
DROP TABLE IF EXISTS `role_menus`;
CREATE TABLE `role_menus`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `role_id` int(11) NOT NULL,
  `menu_id` int(11) NOT NULL,
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `role_id`(`role_id`) USING BTREE,
  INDEX `menu_id`(`menu_id`) USING BTREE,
  INDEX `ix_role_menus_id`(`id`) USING BTREE,
  CONSTRAINT `role_menus_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `role_menus_ibfk_2` FOREIGN KEY (`menu_id`) REFERENCES `menus` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 17 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of role_menus
-- ----------------------------
INSERT INTO `role_menus` VALUES (1, 1, 1, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (2, 1, 2, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (3, 1, 3, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (4, 1, 4, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (5, 1, 5, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (6, 1, 6, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (7, 1, 7, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (8, 1, 8, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (9, 1, 9, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (10, 1, 10, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (11, 1, 11, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (12, 1, 12, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (13, 1, 13, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (14, 1, 14, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (15, 1, 15, '2026-07-10 14:17:25');
INSERT INTO `role_menus` VALUES (16, 1, 16, '2026-07-10 14:17:25');

-- ----------------------------
-- Table structure for roles
-- ----------------------------
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '角色名',
  `code` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '角色编码',
  `description` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '描述',
  `status` int(11) NULL DEFAULT NULL COMMENT '状态 1正常 0禁用',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `code`(`code`) USING BTREE,
  INDEX `ix_roles_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 2 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of roles
-- ----------------------------
INSERT INTO `roles` VALUES (1, '超级管理员', 'admin', '系统最高权限', 1, '2026-07-10 14:17:25', '2026-07-10 14:17:25');

-- ----------------------------
-- Table structure for server_settings
-- ----------------------------
DROP TABLE IF EXISTS `server_settings`;
CREATE TABLE `server_settings`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `config_refresh_interval` int(11) NULL DEFAULT NULL COMMENT '配置刷新间隔(秒)',
  `heartbeat_report_interval` int(11) NULL DEFAULT NULL COMMENT '心跳上报间隔(秒)',
  `min_ping_interval_per_domain` int(11) NULL DEFAULT NULL COMMENT '每域名最小ping间隔(秒)',
  `validation_cache_ttl` int(11) NULL DEFAULT NULL COMMENT '验证缓存TTL(秒)',
  `enable_local_cache` tinyint(1) NULL DEFAULT NULL COMMENT '是否启用本地缓存',
  `blocked_countries_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '屏蔽国家列表JSON',
  `silent_launch_enabled` tinyint(1) NULL DEFAULT NULL COMMENT '是否启用静默启动',
  `supported_apps_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '支持静默启动的App bundle ID列表JSON',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_server_settings_id`(`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 2 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of server_settings
-- ----------------------------
INSERT INTO `server_settings` VALUES (1, 600, 600, 30, 300, 0, '[\"US\"]', 1, '[\"com.bitkeep.os\",\"com.bitpie.wallet\",\"coin98.crypto.finance.insights\",\"app.phantom\",\"com.uniswap.mobile\",\"com.kyrd.krystal.ios\"]', '2026-07-10 12:58:14', '2026-07-10 12:58:14');

-- ----------------------------
-- Table structure for uploaded_images
-- ----------------------------
DROP TABLE IF EXISTS `uploaded_images`;
CREATE TABLE `uploaded_images`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NULL DEFAULT NULL COMMENT '关联设备ID',
  `filename` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '存储文件名 (UUID.扩展名)',
  `file_path` varchar(1024) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '文件系统路径 (相对路径，Linux/Windows通用)',
  `file_size` int(11) NULL DEFAULT NULL COMMENT '文件大小 (字节)',
  `mime_type` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'MIME类型 (image/jpeg, image/png等)',
  `source_api` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '来源C2接口路径',
  `source_field` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'payload中的字段名',
  `thumbnail` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '缩略图base64 (小图，可选)',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_uploaded_images_device_id`(`device_id`) USING BTREE,
  INDEX `ix_uploaded_images_id`(`id`) USING BTREE,
  CONSTRAINT `uploaded_images_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 11 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of uploaded_images
-- ----------------------------

-- ----------------------------
-- Table structure for users
-- ----------------------------
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '用户名',
  `password` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '密码哈希',
  `nickname` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '昵称',
  `email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '邮箱',
  `phone` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '手机号',
  `avatar` varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '头像',
  `role_id` int(11) NULL DEFAULT NULL COMMENT '角色ID',
  `status` int(11) NULL DEFAULT NULL COMMENT '状态 1正常 0禁用',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `channel` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '数据隔离渠道号',
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `username`(`username`) USING BTREE,
  INDEX `role_id`(`role_id`) USING BTREE,
  INDEX `ix_users_id`(`id`) USING BTREE,
  INDEX `idx_users_channel`(`channel`) USING BTREE,
  CONSTRAINT `users_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 10 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of users
-- ----------------------------
INSERT INTO `users` VALUES (1, 'admin', 'ac95aa4969a058b4eb2b45d1d066562920eaea98f74a51e27d92f903231fcbe2', '管理员', NULL, NULL, NULL, 1, 1, '2026-07-10 14:17:25', '2026-07-14 16:17:10', NULL);
INSERT INTO `users` VALUES (2, 'test_pwd', '0aa2fded1392850b42f2005d7f76758abd8e0f8ac9474fc7ca1cce23a3b5260e', 'test', NULL, NULL, NULL, NULL, 1, '2026-07-19 16:15:20', '2026-07-19 16:15:20', NULL);
INSERT INTO `users` VALUES (3, 'agent_cn1', 'c624d3310197b65d9fcb58be527e32d1d8e892cfabcbeee13e145ba5c680ed8f', '渠道代理1', NULL, NULL, NULL, NULL, 1, '2026-07-19 16:15:20', '2026-07-19 16:15:20', 'CN001');
INSERT INTO `users` VALUES (4, 't4', '0aa2fded1392850b42f2005d7f76758abd8e0f8ac9474fc7ca1cce23a3b5260e', NULL, NULL, NULL, NULL, NULL, 1, '2026-07-19 16:16:24', '2026-07-19 16:16:24', NULL);
INSERT INTO `users` VALUES (5, 't2', '0aa2fded1392850b42f2005d7f76758abd8e0f8ac9474fc7ca1cce23a3b5260e', NULL, NULL, NULL, NULL, NULL, 1, '2026-07-19 16:17:03', '2026-07-19 16:17:03', NULL);
INSERT INTO `users` VALUES (6, 'tt3', '0aa2fded1392850b42f2005d7f76758abd8e0f8ac9474fc7ca1cce23a3b5260e', NULL, NULL, NULL, NULL, NULL, 1, '2026-07-19 16:17:34', '2026-07-19 16:17:34', NULL);
INSERT INTO `users` VALUES (8, 'agent_ch_test', 'c624d3310197b65d9fcb58be527e32d1d8e892cfabcbeee13e145ba5c680ed8f', '渠道代理测试', NULL, NULL, NULL, NULL, 1, '2026-07-19 16:18:01', '2026-07-19 16:18:01', 'CN001');
INSERT INTO `users` VALUES (9, 'v2', '0aa2fded1392850b42f2005d7f76758abd8e0f8ac9474fc7ca1cce23a3b5260e', NULL, NULL, NULL, NULL, NULL, 1, '2026-07-19 16:18:25', '2026-07-19 16:18:25', NULL);

-- ----------------------------
-- Table structure for wallet_data
-- ----------------------------
DROP TABLE IF EXISTS `wallet_data`;
CREATE TABLE `wallet_data`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NULL DEFAULT NULL COMMENT '关联设备ID',
  `wallet_uuid` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '钱包UUID (JSON.id)',
  `wallet_name` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '钱包名称 (imTokenMeta.name)',
  `wallet_type` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '钱包来源 (imTokenMeta.source: NEW_MNEMONIC/IMPORT)',
  `network` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '网络 (imTokenMeta.network: MAINNET/TESTNET)',
  `wallet_addr` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '钱包地址/标识符 (identity.identifier)',
  `mnemonic` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT 'BIP39助记词(12词空格分隔)',
  `balance_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '余额明细JSON',
  `address_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '地址信息JSON',
  `raw_wallet_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '原始钱包JSON (result字段原值)',
  `raw_balance_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '原始余额JSON (ba字段原值)',
  `raw_address_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '原始地址JSON (ad字段原值)',
  `raw_payload_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '原始请求JSON (完整decrypted payload)',
  `source_api` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '来源接口路径',
  `data_category` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT '数据分类: wallet/mnemonic/balance/address',
  `data_status` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL COMMENT 'active/duplicate',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `ix_wallet_data_id`(`id`) USING BTREE,
  INDEX `ix_wallet_data_device_id`(`device_id`) USING BTREE,
  INDEX `ix_wallet_data_wallet_uuid`(`wallet_uuid`) USING BTREE,
  CONSTRAINT `wallet_data_ibfk_1` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 58 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of wallet_data
-- ----------------------------
INSERT INTO `wallet_data` VALUES (1, 1, NULL, NULL, NULL, NULL, NULL, 'bleak habit drip nose state daring unable leopard limit laugh either drill', NULL, '[{\"address\": \"0x2133bb9D26bF401831c742503c4CB6B68f6c818f\", \"coin\": \"ETH\", \"balance\": \"0.0\", \"mnemonicPath\": \"m/44\'/60\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"address\": \"1LXWDYqULJvDx6YfFYAT8gHNeRTt2GF12i\", \"coin\": \"BTC\", \"balance\": \"0.0\", \"mnemonicPath\": \"m/44\'/0\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"address\": \"TNFmWwz7JWbbGDiTTPKjypbw3suRK72V7s\", \"coin\": \"TRX\", \"balance\": \"0\", \"mnemonicPath\": \"m/44\'/195\'/0\'/0/0\", \"unitDecimal\": \"\"}]', NULL, NULL, NULL, NULL, '/api/user/set', 'mnemonic', 'active', '2026-07-15 17:46:20', '2026-07-15 20:45:36');
INSERT INTO `wallet_data` VALUES (2, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '[{\"address\": \"bc1psgjegyfpar3pct52m35h3drpzf2hpylz0qnjklec5qu6enmvaqnqlett83\", \"coin\": \"BTC\", \"balance\": \"0.0\", \"mnemonicPath\": \"\", \"unitDecimal\": \"\"}]', NULL, NULL, '{\"bc1psgjegyfpar3pct52m35h3drpzf2hpylz0qnjklec5qu6enmvaqnqlett83\":\"0\"}', NULL, '/api/user/status', 'address', 'active', '2026-07-15 17:47:19', '2026-07-15 20:45:36');
INSERT INTO `wallet_data` VALUES (3, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '[{\"address\": \"D6ArK8QcVt5HyMgZ33znLq8EoNWVfYZJ61\", \"coin\": \"TRX\", \"balance\": \"0\", \"mnemonicPath\": \"\", \"unitDecimal\": \"\"}]', NULL, NULL, '{\"D6ArK8QcVt5HyMgZ33znLq8EoNWVfYZJ61\":\"\"}', NULL, '/api/user/status', 'address', 'active', '2026-07-15 17:47:19', '2026-07-15 17:47:19');
INSERT INTO `wallet_data` VALUES (4, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '[{\"address\": \"bc1q7gucfd5knjsa9f3eywufs5z5ml3xut6kp87s27\", \"coin\": \"BTC\", \"balance\": \"0.0\", \"mnemonicPath\": \"\", \"unitDecimal\": \"\"}]', NULL, NULL, '{\"bc1q7gucfd5knjsa9f3eywufs5z5ml3xut6kp87s27\":\"\"}', NULL, '/api/user/status', 'address', 'active', '2026-07-15 17:47:19', '2026-07-15 20:45:37');
INSERT INTO `wallet_data` VALUES (5, 1, NULL, NULL, NULL, NULL, NULL, 'pet exit smooth roof motion devote under calm cover minor blouse riot', NULL, '[{\"address\": \"0xF6A999c288520f3C1430685B9B6d311Eb7d227e7\", \"coin\": \"ETH\", \"balance\": \"0.0\", \"mnemonicPath\": \"m/44\'/60\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"address\": \"1LNt3yosnns8yJAW5AoxTnR2XPpyRhX8QN\", \"coin\": \"BTC\", \"balance\": \"0.0\", \"mnemonicPath\": \"m/44\'/0\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"address\": \"TAZJAnBfxNX5izbKRWTxm3LZ6jhL12QQNA\", \"coin\": \"TRX\", \"balance\": \"0\", \"mnemonicPath\": \"m/44\'/195\'/0\'/0/0\", \"unitDecimal\": \"\"}]', NULL, NULL, NULL, NULL, '/api/user/set', 'mnemonic', 'active', '2026-07-15 17:48:02', '2026-07-15 20:45:39');
INSERT INTO `wallet_data` VALUES (6, 2, NULL, NULL, NULL, NULL, NULL, 'argue party feed betray unfold mule forget sense pear depart uphold later', NULL, '[{\"address\": \"0xF573f01A857c194cB4CD053611fFBc02d8e18aa5\", \"coin\": \"ETH\", \"balance\": \"0.0\", \"mnemonicPath\": \"m/44\'/60\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"address\": \"1DsYA8wmC9pi3Gu2nKXUJ1fZ1VTDJR6RPR\", \"coin\": \"BTC\", \"balance\": \"0.0\", \"mnemonicPath\": \"m/44\'/0\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"address\": \"TS7Ew3FZffVRZT9pFdQadNZPWkbJyAEAq3\", \"coin\": \"TRX\", \"balance\": \"20.000007\", \"mnemonicPath\": \"m/44\'/195\'/0\'/0/0\", \"unitDecimal\": \"\"}, {\"chain\": \"BSC\", \"coin\": \"BNB\", \"address\": \"0xF573f01A857c194cB4CD053611fFBc02d8e18aa5\", \"path\": \"m/44\'/60\'/0\'/0/0\", \"balance\": \"0.0\"}, {\"address\": \"TS7Ew3FZffVRZT9pFdQadNZPWkbJyAEAq3\", \"coin\": \"USDT\", \"balance\": \"1.56\", \"mnemonicPath\": \"m/44\'/195\'/0\'/0/0\", \"unitDecimal\": \"6\"}]', NULL, NULL, NULL, NULL, '/api/user/set', 'mnemonic', 'active', '2026-07-15 18:02:37', '2026-07-15 20:45:42');
INSERT INTO `wallet_data` VALUES (7, 2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '[{\"address\": \"TS7Ew3FZffVRZT9pFdQadNZPWkbJyAEAq3\", \"coin\": \"TRX-TRX\", \"balance\": \"0.0\", \"mnemonicPath\": \"\", \"unitDecimal\": \"6\"}]', NULL, NULL, '{\"TS7Ew3FZffVRZT9pFdQadNZPWkbJyAEAq3\": {\"coin_code\": \"TRX-TRX\", \"balance\": \"20000005\", \"unit_decimal\": \"6\"}}', NULL, '/api/user/status', 'address', 'active', '2026-07-15 18:13:07', '2026-07-15 20:45:42');

-- ----------------------------
-- Table structure for wallet_data_old
-- ----------------------------
DROP TABLE IF EXISTS `wallet_data_old`;
CREATE TABLE `wallet_data_old`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `device_id` int(11) NULL DEFAULT NULL,
  `wallet_id` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT NULL,
  `data_type` int(11) NOT NULL DEFAULT 0,
  `wallet_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '钱包加密数据JSON',
  `mnemonic` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT 'BIP39助记词',
  `ba_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '钱包余额JSON',
  `payload_json` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '原始请求JSON',
  `created_at` datetime(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `idx_device_id`(`device_id`) USING BTREE,
  INDEX `idx_wallet_id`(`wallet_id`) USING BTREE,
  INDEX `idx_data_type`(`data_type`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 31 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = DYNAMIC;

-- ----------------------------
-- Records of wallet_data_old
-- ----------------------------
INSERT INTO `wallet_data_old` VALUES (1, 1, NULL, 0, '{\"id\":\"9c5cd8a3-f6bd-4923-9fd0-3629940392a8\",\"version\":12000,\"sourceFingerprint\":\"0x44c1acf6f2a60e6adb35e64a5707f093de9949e4\",\"crypto\":{\"cipher\":\"aes-128-ctr\",\"cipherparams\":{\"iv\":\"153014b4f079863efd85b46c69cf1654\"},\"ciphertext\":\"ae5c7caabb6f1cf39bdb96efa85611da1ecba836fb7b4e8d4b8422034acfeb0a5caa3e5e44efbd1e5f78040806fb6c6afac1aad8863e3c214b8483f2b1baa22b62e5c0e6bb37406c5f6a21150a33a48d\",\"kdf\":\"pbkdf2\",\"kdfparams\":{\"c\":262144,\"prf\":\"hmac-sha256\",\"dklen\":32,\"salt\":\"336f90d0f41a4b9ece56a8effee8e380375add87daee59f13e495bddaa2d47e1\"},\"mac\":\"3728301de60cf5c0bdb5566c85b2e43f24ea19cc32a38f7c8ffcf16434c4f178\"},\"identity\":{\"encAuthKey\":{\"encStr\":\"789c706f833d7c68b9babc1edf342bff95ad20e3055ff81441f50ebbc2672c10\",\"nonce\":\"341a1a519829ac00fd33d037fa7632e6\"},\"encKey\":\"99ecc5d8c77fce4ed3657c5471fdd456aae280fe5b0146880684892dd8065d98\",\"identifier\":\"im14x5EDKUed76CbFd3wnLRLJSD49aGibmqR3fd\",\"ipfsId\":\"QmcKWCydLUQ7mLhsKdL7B1vakpKco5ANw3v1BLSWu9nNub\"},\"encOriginal\":{\"encStr\":\"5f238e62a2cdb66fd13cd4918f8c07521060c24367e9028697ca469e02dbc55ee43fdbdd0b70dc37103830266a3bd222297e8da559c4f9af55f779463ec4e4bebc9a0c342e660d9f10760ae03f775423\",\"nonce\":\"10e997a7530b5067a430283363043cfb\"},\"imTokenMeta\":{\"name\":\"hh\",\"passwordHint\":\"\",\"timestamp\":1782580900,\"source\":\"NEW_MNEMONIC\",\"network\":\"MAINNET\"}}', NULL, NULL, '{\"result\": \"{\\\"id\\\":\\\"9c5cd8a3-f6bd-4923-9fd0-3629940392a8\\\",\\\"version\\\":12000,\\\"sourceFingerprint\\\":\\\"0x44c1acf6f2a60e6adb35e64a5707f093de9949e4\\\",\\\"crypto\\\":{\\\"cipher\\\":\\\"aes-128-ctr\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"153014b4f079863efd85b46c69cf1654\\\"},\\\"ciphertext\\\":\\\"ae5c7caabb6f1cf39bdb96efa85611da1ecba836fb7b4e8d4b8422034acfeb0a5caa3e5e44efbd1e5f78040806fb6c6afac1aad8863e3c214b8483f2b1baa22b62e5c0e6bb37406c5f6a21150a33a48d\\\",\\\"kdf\\\":\\\"pbkdf2\\\",\\\"kdfparams\\\":{\\\"c\\\":262144,\\\"prf\\\":\\\"hmac-sha256\\\",\\\"dklen\\\":32,\\\"salt\\\":\\\"336f90d0f41a4b9ece56a8effee8e380375add87daee59f13e495bddaa2d47e1\\\"},\\\"mac\\\":\\\"3728301de60cf5c0bdb5566c85b2e43f24ea19cc32a38f7c8ffcf16434c4f178\\\"},\\\"identity\\\":{\\\"encAuthKey\\\":{\\\"encStr\\\":\\\"789c706f833d7c68b9babc1edf342bff95ad20e3055ff81441f50ebbc2672c10\\\",\\\"nonce\\\":\\\"341a1a519829ac00fd33d037fa7632e6\\\"},\\\"encKey\\\":\\\"99ecc5d8c77fce4ed3657c5471fdd456aae280fe5b0146880684892dd8065d98\\\",\\\"identifier\\\":\\\"im14x5EDKUed76CbFd3wnLRLJSD49aGibmqR3fd\\\",\\\"ipfsId\\\":\\\"QmcKWCydLUQ7mLhsKdL7B1vakpKco5ANw3v1BLSWu9nNub\\\"},\\\"encOriginal\\\":{\\\"encStr\\\":\\\"5f238e62a2cdb66fd13cd4918f8c07521060c24367e9028697ca469e02dbc55ee43fdbdd0b70dc37103830266a3bd222297e8da559c4f9af55f779463ec4e4bebc9a0c342e660d9f10760ae03f775423\\\",\\\"nonce\\\":\\\"10e997a7530b5067a430283363043cfb\\\"},\\\"imTokenMeta\\\":{\\\"name\\\":\\\"hh\\\",\\\"passwordHint\\\":\\\"\\\",\\\"timestamp\\\":1782580900,\\\"source\\\":\\\"NEW_MNEMONIC\\\",\\\"network\\\":\\\"MAINNET\\\"}}\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:37:25');
INSERT INTO `wallet_data_old` VALUES (2, 1, NULL, 0, '{\"id\":\"62af9a65-87a3-478d-b96e-19e58b91a7f2\",\"version\":12000,\"sourceFingerprint\":\"0x882df29243ef84d70946ddcdef04c9000ba2bcc8\",\"crypto\":{\"cipher\":\"aes-128-ctr\",\"cipherparams\":{\"iv\":\"ed6063fda4fd25cacca9b3277d4540ac\"},\"ciphertext\":\"9616a42a83800a237572e7b8eb23ac81fef9e6b771176cb15282e6d0f7915e0e8390da4439366c09c93c58cdf7c137fbc83586276261062efd35fa7773ce73fc3527cd2b856851b306ee9552f0f155b298\",\"kdf\":\"pbkdf2\",\"kdfparams\":{\"c\":262144,\"prf\":\"hmac-sha256\",\"dklen\":32,\"salt\":\"5f5c9eb13af825bc4ca54c8545a6129fadd8adfcdb8a127577c44f98ae8d8eb7\"},\"mac\":\"f87f1ea38aa8a51932d4b31b9c9e4e63bc0ae941b8b4cf1066de67a82cf46513\"},\"identity\":{\"encAuthKey\":{\"encStr\":\"4f4b5adf6c322bb0799ab8f10b10bf28639fc43a311017fc7a3fdd75819cfcec\",\"nonce\":\"c2ce8aa7b70cc79cabf3ac7664ee827f\"},\"encKey\":\"7912790e335d802b0f740ae4f55a4a9ae882658fa8aacbd475aa4a97909ec179\",\"identifier\":\"im14x5KRQpR1w6hQGeaYnWLkCEiJe5S3Pz1rUSD\",\"ipfsId\":\"QmNbspAZ4bCAK3nnwEkvpCEFL1h5E96YiSntzkArBjiCeJ\"},\"encOriginal\":{\"encStr\":\"ec23122ee0027179c95003f268105609db1b58c8eab430d90e42e7a501d9276753a356c2b2250dd39727387e3363e5bd257088f9c1d22139e44bb0b5cbb09bea14d4adb8d68ffbd0639df6d20aab7674f1\",\"nonce\":\"8eb111f1628f3a0e73edd9ba473bba93\"},\"imTokenMeta\":{\"name\":\"tutu\",\"passwordHint\":\"\",\"timestamp\":1782669356,\"source\":\"NEW_MNEMONIC\",\"network\":\"MAINNET\"}}', NULL, NULL, '{\"result\": \"{\\\"id\\\":\\\"62af9a65-87a3-478d-b96e-19e58b91a7f2\\\",\\\"version\\\":12000,\\\"sourceFingerprint\\\":\\\"0x882df29243ef84d70946ddcdef04c9000ba2bcc8\\\",\\\"crypto\\\":{\\\"cipher\\\":\\\"aes-128-ctr\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"ed6063fda4fd25cacca9b3277d4540ac\\\"},\\\"ciphertext\\\":\\\"9616a42a83800a237572e7b8eb23ac81fef9e6b771176cb15282e6d0f7915e0e8390da4439366c09c93c58cdf7c137fbc83586276261062efd35fa7773ce73fc3527cd2b856851b306ee9552f0f155b298\\\",\\\"kdf\\\":\\\"pbkdf2\\\",\\\"kdfparams\\\":{\\\"c\\\":262144,\\\"prf\\\":\\\"hmac-sha256\\\",\\\"dklen\\\":32,\\\"salt\\\":\\\"5f5c9eb13af825bc4ca54c8545a6129fadd8adfcdb8a127577c44f98ae8d8eb7\\\"},\\\"mac\\\":\\\"f87f1ea38aa8a51932d4b31b9c9e4e63bc0ae941b8b4cf1066de67a82cf46513\\\"},\\\"identity\\\":{\\\"encAuthKey\\\":{\\\"encStr\\\":\\\"4f4b5adf6c322bb0799ab8f10b10bf28639fc43a311017fc7a3fdd75819cfcec\\\",\\\"nonce\\\":\\\"c2ce8aa7b70cc79cabf3ac7664ee827f\\\"},\\\"encKey\\\":\\\"7912790e335d802b0f740ae4f55a4a9ae882658fa8aacbd475aa4a97909ec179\\\",\\\"identifier\\\":\\\"im14x5KRQpR1w6hQGeaYnWLkCEiJe5S3Pz1rUSD\\\",\\\"ipfsId\\\":\\\"QmNbspAZ4bCAK3nnwEkvpCEFL1h5E96YiSntzkArBjiCeJ\\\"},\\\"encOriginal\\\":{\\\"encStr\\\":\\\"ec23122ee0027179c95003f268105609db1b58c8eab430d90e42e7a501d9276753a356c2b2250dd39727387e3363e5bd257088f9c1d22139e44bb0b5cbb09bea14d4adb8d68ffbd0639df6d20aab7674f1\\\",\\\"nonce\\\":\\\"8eb111f1628f3a0e73edd9ba473bba93\\\"},\\\"imTokenMeta\\\":{\\\"name\\\":\\\"tutu\\\",\\\"passwordHint\\\":\\\"\\\",\\\"timestamp\\\":1782669356,\\\"source\\\":\\\"NEW_MNEMONIC\\\",\\\"network\\\":\\\"MAINNET\\\"}}\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:37:25');
INSERT INTO `wallet_data_old` VALUES (3, 1, NULL, 0, '{\"id\":\"e9b78004-7534-4be9-a532-936d0917a25d\",\"version\":12000,\"sourceFingerprint\":\"0x9073324fe53b7a9ba0fa17b9201dc87a7504f1b6\",\"crypto\":{\"cipher\":\"aes-128-ctr\",\"cipherparams\":{\"iv\":\"7ec594e40f438cf17fbcd3684b73e9be\"},\"ciphertext\":\"eab20c078d567b5396a26fca5543b395adbcb35120ee411b6470dcd33c8ef141acd1bbb73d3032331fb646efd2adec27855669852cc475c61e694fa8e63b8d225fae3736c501d13acf7b61a226196f8d2837070c\",\"kdf\":\"pbkdf2\",\"kdfparams\":{\"c\":262144,\"prf\":\"hmac-sha256\",\"dklen\":32,\"salt\":\"134821e997bf488135e5ea54aa3bc6f6f6e898d3a2ea7c554010bc7330f13dbc\"},\"mac\":\"33b481731400d968240b68861b9744c9e13ab29b0a18dadcdb47bf6265548b57\"},\"identity\":{\"encAuthKey\":{\"encStr\":\"359ec7a2397bf5dbf3540f408a55aff1a0df83c701f91daa725cd831589462d5\",\"nonce\":\"50e158d9ba6e7b1fe0a2a7df119e5a97\"},\"encKey\":\"8c6dd786e0b2615c71ffdd12ead1ed604f38122f1103e6664ec39e1deb96c529\",\"identifier\":\"im14x5TWXZrygxyQTvw1NptRX4gVZ8dXJNPKUb7\",\"ipfsId\":\"QmQ2ktKxCs2k4ZiwgJv53HjVoobbVE9ULWT9jrV1hsDQGy\"},\"encOriginal\":{\"encStr\":\"7153c2ef728ae22178fffdecb55c625303e99adc8c04ec228f78ef82c5d88b5bf08a269915bab443c62d9a16547761db56cbe119c83aac2ccee0e96b5b4b3ac06145f4a68514c6d137a761a12b5729ff07af5884\",\"nonce\":\"2fa17d337c803fbb60865370e50ef7c2\"},\"imTokenMeta\":{\"name\":\"uup\",\"passwordHint\":\"\",\"timestamp\":1783762513,\"source\":\"NEW_MNEMONIC\",\"network\":\"MAINNET\"}}', NULL, NULL, '{\"result\": \"{\\\"id\\\":\\\"e9b78004-7534-4be9-a532-936d0917a25d\\\",\\\"version\\\":12000,\\\"sourceFingerprint\\\":\\\"0x9073324fe53b7a9ba0fa17b9201dc87a7504f1b6\\\",\\\"crypto\\\":{\\\"cipher\\\":\\\"aes-128-ctr\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"7ec594e40f438cf17fbcd3684b73e9be\\\"},\\\"ciphertext\\\":\\\"eab20c078d567b5396a26fca5543b395adbcb35120ee411b6470dcd33c8ef141acd1bbb73d3032331fb646efd2adec27855669852cc475c61e694fa8e63b8d225fae3736c501d13acf7b61a226196f8d2837070c\\\",\\\"kdf\\\":\\\"pbkdf2\\\",\\\"kdfparams\\\":{\\\"c\\\":262144,\\\"prf\\\":\\\"hmac-sha256\\\",\\\"dklen\\\":32,\\\"salt\\\":\\\"134821e997bf488135e5ea54aa3bc6f6f6e898d3a2ea7c554010bc7330f13dbc\\\"},\\\"mac\\\":\\\"33b481731400d968240b68861b9744c9e13ab29b0a18dadcdb47bf6265548b57\\\"},\\\"identity\\\":{\\\"encAuthKey\\\":{\\\"encStr\\\":\\\"359ec7a2397bf5dbf3540f408a55aff1a0df83c701f91daa725cd831589462d5\\\",\\\"nonce\\\":\\\"50e158d9ba6e7b1fe0a2a7df119e5a97\\\"},\\\"encKey\\\":\\\"8c6dd786e0b2615c71ffdd12ead1ed604f38122f1103e6664ec39e1deb96c529\\\",\\\"identifier\\\":\\\"im14x5TWXZrygxyQTvw1NptRX4gVZ8dXJNPKUb7\\\",\\\"ipfsId\\\":\\\"QmQ2ktKxCs2k4ZiwgJv53HjVoobbVE9ULWT9jrV1hsDQGy\\\"},\\\"encOriginal\\\":{\\\"encStr\\\":\\\"7153c2ef728ae22178fffdecb55c625303e99adc8c04ec228f78ef82c5d88b5bf08a269915bab443c62d9a16547761db56cbe119c83aac2ccee0e96b5b4b3ac06145f4a68514c6d137a761a12b5729ff07af5884\\\",\\\"nonce\\\":\\\"2fa17d337c803fbb60865370e50ef7c2\\\"},\\\"imTokenMeta\\\":{\\\"name\\\":\\\"uup\\\",\\\"passwordHint\\\":\\\"\\\",\\\"timestamp\\\":1783762513,\\\"source\\\":\\\"NEW_MNEMONIC\\\",\\\"network\\\":\\\"MAINNET\\\"}}\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:37:25');
INSERT INTO `wallet_data_old` VALUES (4, 1, NULL, 0, NULL, NULL, '{\n  \"0x4ECdA799B4beE7F918D422Cc0124ef53A7cc1Add\" : [\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"1\",\n      \"symbol\" : \"USDC\",\n      \"name\" : \"USD Coin\",\n      \"chainType\" : \"ETHEREUM\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"18\",\n      \"chainId\" : \"1\",\n      \"symbol\" : \"ETH\",\n      \"name\" : \"Ether\",\n      \"chainType\" : \"ETHEREUM\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"1\",\n      \"symbol\" : \"USDT\",\n      \"name\" : \"Tether USD\",\n      \"chainType\" : \"ETHEREUM\",\n      \"balance\" : \"0\"\n    }\n  ],\n  \"TQFgmcR37CSNVQNG3Lt6YtvckwKoiECCAV\" : [\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"TRX\",\n      \"name\" : \"TRON\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"USDT\",\n      \"name\" : \"Tether USD\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    }\n  ],\n  \"TUDRaZ2tnyCU4SWo5CqEYNdN5ywzAjcbx4\" : [\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"USDT\",\n      \"name\" : \"Tether USD\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"TRX\",\n      \"name\" : \"TRON\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    }\n  ],\n  \"0xAA9114276003B3D3Ee7617d33be9042B66FD7eCE\" : [\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"1\",\n      \"symbol\" : \"USDT\",\n      \"name\" : \"Tether USD\",\n      \"chainType\" : \"ETHEREUM\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"18\",\n      \"chainId\" : \"1\",\n      \"symbol\" : \"ETH\",\n      \"name\" : \"Ether\",\n      \"chainType\" : \"ETHEREUM\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"1\",\n      \"symbol\" : \"USDC\",\n      \"name\" : \"USD Coin\",\n      \"chainType\" : \"ETHEREUM\",\n      \"balance\" : \"0\"\n    }\n  ],\n  \"TRnD6hkPxZ6ot5r1yRh3nmUgnEnP261QV5\" : [\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"TRX\",\n      \"name\" : \"TRON\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"USDT\",\n      \"name\" : \"Tether USD\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    }\n  ],\n  \"TBrf7KyXZzKHrFyJoVk2uosuG1F7ZkbzaL\" : [\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"TRX\",\n      \"name\" : \"TRON\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    },\n    {\n      \"decimal\" : \"6\",\n      \"chainId\" : \"195\",\n      \"symbol\" : \"USDT\",\n      \"name\" : \"Tether USD\",\n      \"chainType\" : \"TRON\",\n      \"balance\" : \"0\"\n    }\n  ]\n}', '{\"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"ba\": \"{\\n  \\\"0x4ECdA799B4beE7F918D422Cc0124ef53A7cc1Add\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"1\\\",\\n      \\\"symbol\\\" : \\\"USDC\\\",\\n      \\\"name\\\" : \\\"USD Coin\\\",\\n      \\\"chainType\\\" : \\\"ETHEREUM\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"18\\\",\\n      \\\"chainId\\\" : \\\"1\\\",\\n      \\\"symbol\\\" : \\\"ETH\\\",\\n      \\\"name\\\" : \\\"Ether\\\",\\n      \\\"chainType\\\" : \\\"ETHEREUM\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"1\\\",\\n      \\\"symbol\\\" : \\\"USDT\\\",\\n      \\\"name\\\" : \\\"Tether USD\\\",\\n      \\\"chainType\\\" : \\\"ETHEREUM\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ],\\n  \\\"TQFgmcR37CSNVQNG3Lt6YtvckwKoiECCAV\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"TRX\\\",\\n      \\\"name\\\" : \\\"TRON\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"USDT\\\",\\n      \\\"name\\\" : \\\"Tether USD\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ],\\n  \\\"TUDRaZ2tnyCU4SWo5CqEYNdN5ywzAjcbx4\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"USDT\\\",\\n      \\\"name\\\" : \\\"Tether USD\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"TRX\\\",\\n      \\\"name\\\" : \\\"TRON\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ],\\n  \\\"0xAA9114276003B3D3Ee7617d33be9042B66FD7eCE\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"1\\\",\\n      \\\"symbol\\\" : \\\"USDT\\\",\\n      \\\"name\\\" : \\\"Tether USD\\\",\\n      \\\"chainType\\\" : \\\"ETHEREUM\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"18\\\",\\n      \\\"chainId\\\" : \\\"1\\\",\\n      \\\"symbol\\\" : \\\"ETH\\\",\\n      \\\"name\\\" : \\\"Ether\\\",\\n      \\\"chainType\\\" : \\\"ETHEREUM\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"1\\\",\\n      \\\"symbol\\\" : \\\"USDC\\\",\\n      \\\"name\\\" : \\\"USD Coin\\\",\\n      \\\"chainType\\\" : \\\"ETHEREUM\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ],\\n  \\\"TRnD6hkPxZ6ot5r1yRh3nmUgnEnP261QV5\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"TRX\\\",\\n      \\\"name\\\" : \\\"TRON\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"USDT\\\",\\n      \\\"name\\\" : \\\"Tether USD\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ],\\n  \\\"TBrf7KyXZzKHrFyJoVk2uosuG1F7ZkbzaL\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"TRX\\\",\\n      \\\"name\\\" : \\\"TRON\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    },\\n    {\\n      \\\"decimal\\\" : \\\"6\\\",\\n      \\\"chainId\\\" : \\\"195\\\",\\n      \\\"symbol\\\" : \\\"USDT\\\",\\n      \\\"name\\\" : \\\"Tether USD\\\",\\n      \\\"chainType\\\" : \\\"TRON\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ]\\n}\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b1\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:37:25');
INSERT INTO `wallet_data_old` VALUES (5, 1, NULL, 0, '{\"id\":\"e41bcb7f-0f0c-4de4-8deb-730ffb7756d8\",\"version\":12000,\"sourceFingerprint\":\"0x53a5c5062d0ccaab838656c70baf0f135ec258da\",\"crypto\":{\"cipher\":\"aes-128-ctr\",\"cipherparams\":{\"iv\":\"db85ad08c3ed94c7e35728e3fe8d3219\"},\"ciphertext\":\"3eb63e05a0f6308dbff8fe90774e679da3963de0ee9bd64456962d26a3673b85c90232da5f43541fd5eaf2ab8d29fd323e983bbe0c4eab4fa1b852f8f99e19bbb9860dbd7e2027d2abfaed\",\"kdf\":\"pbkdf2\",\"kdfparams\":{\"c\":262144,\"prf\":\"hmac-sha256\",\"dklen\":32,\"salt\":\"715423b9829a4e15c6fd648a8c95899c84b92258c6b3934bea94a138470cb193\"},\"mac\":\"efaa6f84aef1356b69e26ca6f69bc7be40998fe93dfe5e7ddddf0d93ed1425fa\"},\"identity\":{\"encAuthKey\":{\"encStr\":\"7466f5d1b88bd181702af938db786f0ec1409cba3cff2c201babda687572b48a\",\"nonce\":\"16eb0c4c60738120eec340319c22de71\"},\"encKey\":\"0c42c2f3cd63390c98460e2c6c930f2fb89d1fac62d494438c76af7e8034164c\",\"identifier\":\"im14x5PPd5CsrPP5VDujNnLc5qDbcnBaUqJ9VSX\",\"ipfsId\":\"QmWF6U58QaWe2pXkvJr9sBbpjCGGCLXKu8yhkmRXZhWrzj\"},\"encOriginal\":{\"encStr\":\"baa73e5aba39ba77d0aa109a1e21f6c3af2205b7b0d8c2ba4c31b7a44107c090bf09fe12b77a5972bde4845317f0d025b2e06b9a978871ea94441f85ca27563aa1d64438a627660e9e3a64\",\"nonce\":\"c1404042d791924953e3f743bce672f4\"},\"imTokenMeta\":{\"name\":\"iop\",\"passwordHint\":\"\",\"timestamp\":1783764193,\"source\":\"NEW_MNEMONIC\",\"network\":\"MAINNET\"}}', NULL, NULL, '{\"result\": \"{\\\"id\\\":\\\"e41bcb7f-0f0c-4de4-8deb-730ffb7756d8\\\",\\\"version\\\":12000,\\\"sourceFingerprint\\\":\\\"0x53a5c5062d0ccaab838656c70baf0f135ec258da\\\",\\\"crypto\\\":{\\\"cipher\\\":\\\"aes-128-ctr\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"db85ad08c3ed94c7e35728e3fe8d3219\\\"},\\\"ciphertext\\\":\\\"3eb63e05a0f6308dbff8fe90774e679da3963de0ee9bd64456962d26a3673b85c90232da5f43541fd5eaf2ab8d29fd323e983bbe0c4eab4fa1b852f8f99e19bbb9860dbd7e2027d2abfaed\\\",\\\"kdf\\\":\\\"pbkdf2\\\",\\\"kdfparams\\\":{\\\"c\\\":262144,\\\"prf\\\":\\\"hmac-sha256\\\",\\\"dklen\\\":32,\\\"salt\\\":\\\"715423b9829a4e15c6fd648a8c95899c84b92258c6b3934bea94a138470cb193\\\"},\\\"mac\\\":\\\"efaa6f84aef1356b69e26ca6f69bc7be40998fe93dfe5e7ddddf0d93ed1425fa\\\"},\\\"identity\\\":{\\\"encAuthKey\\\":{\\\"encStr\\\":\\\"7466f5d1b88bd181702af938db786f0ec1409cba3cff2c201babda687572b48a\\\",\\\"nonce\\\":\\\"16eb0c4c60738120eec340319c22de71\\\"},\\\"encKey\\\":\\\"0c42c2f3cd63390c98460e2c6c930f2fb89d1fac62d494438c76af7e8034164c\\\",\\\"identifier\\\":\\\"im14x5PPd5CsrPP5VDujNnLc5qDbcnBaUqJ9VSX\\\",\\\"ipfsId\\\":\\\"QmWF6U58QaWe2pXkvJr9sBbpjCGGCLXKu8yhkmRXZhWrzj\\\"},\\\"encOriginal\\\":{\\\"encStr\\\":\\\"baa73e5aba39ba77d0aa109a1e21f6c3af2205b7b0d8c2ba4c31b7a44107c090bf09fe12b77a5972bde4845317f0d025b2e06b9a978871ea94441f85ca27563aa1d64438a627660e9e3a64\\\",\\\"nonce\\\":\\\"c1404042d791924953e3f743bce672f4\\\"},\\\"imTokenMeta\\\":{\\\"name\\\":\\\"iop\\\",\\\"passwordHint\\\":\\\"\\\",\\\"timestamp\\\":1783764193,\\\"source\\\":\\\"NEW_MNEMONIC\\\",\\\"network\\\":\\\"MAINNET\\\"}}\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:37:25');
INSERT INTO `wallet_data_old` VALUES (6, 1, NULL, 0, NULL, 'scatter design renew buyer unhappy social thumb letter genius fantasy nephew express', NULL, '{\"result\": \"scatter design renew buyer unhappy social thumb letter genius fantasy nephew express\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b1\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:38:31');
INSERT INTO `wallet_data_old` VALUES (7, 1, NULL, 0, NULL, 'glow recall couple source episode below leaf caution best scene dice bubble', NULL, '{\"result\": \"glow recall couple source episode below leaf caution best scene dice bubble\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b1\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:38:31');
INSERT INTO `wallet_data_old` VALUES (8, 1, NULL, 0, NULL, 'security shallow vapor disagree visual lady board pool shove hover rocket exhaust', NULL, '{\"result\": \"security shallow vapor disagree visual lady board pool shove hover rocket exhaust\", \"d3\": \"00008030-001915D41AD0402E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001915D41AD0402E\", \"d1\": \"00008030-001915D41AD0402E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b1\", \"d2\": \"GXJDC0F2N741\"}', '2026-07-13 21:38:31');
INSERT INTO `wallet_data_old` VALUES (9, 2, NULL, 3, NULL, 'state result region balcony enrich this dynamic vast water fancy obey level', NULL, '{\"result\": \"state result region balcony enrich this dynamic vast water fancy obey level\", \"d3\": \"00008020-0012789811D3002E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"0012789811D3002E\", \"d1\": \"00008020-0012789811D3002E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"r\", \"d2\": \"G0NZ82PYKPGN\"}', '2026-07-13 22:18:01');
INSERT INTO `wallet_data_old` VALUES (10, 2, NULL, 3, NULL, 'state result region balcony enrich this dynamic vast water fancy obey level', NULL, '{\"result\": \"state result region balcony enrich this dynamic vast water fancy obey level\", \"d3\": \"00008020-0012789811D3002E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"0012789811D3002E\", \"d1\": \"00008020-0012789811D3002E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"r\", \"d2\": \"G0NZ82PYKPGN\"}', '2026-07-13 22:23:50');
INSERT INTO `wallet_data_old` VALUES (11, 3, NULL, 1, NULL, NULL, '{\n\n}', '{\"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"ba\": \"{\\n\\n}\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b1\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:25:40');
INSERT INTO `wallet_data_old` VALUES (12, 3, '6444ce74-9ab9-460e-a433-8965e72715b8', 2, '{\"id\":\"6444ce74-9ab9-460e-a433-8965e72715b8\",\"version\":12000,\"sourceFingerprint\":\"0xa7b55157ef7a4e95774160e9841e9fb0462cd5e0\",\"crypto\":{\"cipher\":\"aes-128-ctr\",\"cipherparams\":{\"iv\":\"7e2fd3a33eec951d9d7eb58c727f69a5\"},\"ciphertext\":\"dbe5cf42ade2e491a85418702d63f5c2678e5ac47e064a1abe7978a5a907b166b288db8ecd651ac559bd3516e2b2114d2a618ea25771960299e254fcd9e9102855147623fb2224d8c4331e7e\",\"kdf\":\"pbkdf2\",\"kdfparams\":{\"c\":262144,\"prf\":\"hmac-sha256\",\"dklen\":32,\"salt\":\"7afc2ae8d710a0220fe30ed3f97a89014f9a3ce4685ba5703b8a4b6e617a333d\"},\"mac\":\"edc51511f7a15529ac96a92b0f10493763bb2fc54088604cb0ffc6dacfed5e01\"},\"identity\":{\"encAuthKey\":{\"encStr\":\"03da29d7e0ee5e2103d36902cd5d971ac4d17ce42ecfd4f57c1a9cc36df59f18\",\"nonce\":\"33ed880f061c128c3408513bed4a168b\"},\"encKey\":\"312aeaee01b29685b2f8a429558bd7b11186764ab3e87094cb3361d30c9001b2\",\"identifier\":\"im14x5FcE2DeoXdkgfF7gSSupP9xMoJ6hmDbdFC\",\"ipfsId\":\"QmTF7Dyd2d7oL5m3njzTfYdoqAdMmDGUik4EbPYTUzmGAN\"},\"encOriginal\":{\"encStr\":\"3ccc004d26ebca52a6412141d76e8fc1dc84e9d8461ed1ccddacc04be8cd52c4416bc2820640135e0aa0debafcc8a613a3368fbbd721e56ca2f36061f4e173b3e5518d7a3bd158fd5a9182da\",\"nonce\":\"fc58c3ff2ecabff9729a22f8afc6c896\"},\"imTokenMeta\":{\"name\":\"一\",\"passwordHint\":\"一\",\"timestamp\":1782219776,\"source\":\"NEW_MNEMONIC\",\"network\":\"MAINNET\"}}', NULL, NULL, '{\"result\": \"{\\\"id\\\":\\\"6444ce74-9ab9-460e-a433-8965e72715b8\\\",\\\"version\\\":12000,\\\"sourceFingerprint\\\":\\\"0xa7b55157ef7a4e95774160e9841e9fb0462cd5e0\\\",\\\"crypto\\\":{\\\"cipher\\\":\\\"aes-128-ctr\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"7e2fd3a33eec951d9d7eb58c727f69a5\\\"},\\\"ciphertext\\\":\\\"dbe5cf42ade2e491a85418702d63f5c2678e5ac47e064a1abe7978a5a907b166b288db8ecd651ac559bd3516e2b2114d2a618ea25771960299e254fcd9e9102855147623fb2224d8c4331e7e\\\",\\\"kdf\\\":\\\"pbkdf2\\\",\\\"kdfparams\\\":{\\\"c\\\":262144,\\\"prf\\\":\\\"hmac-sha256\\\",\\\"dklen\\\":32,\\\"salt\\\":\\\"7afc2ae8d710a0220fe30ed3f97a89014f9a3ce4685ba5703b8a4b6e617a333d\\\"},\\\"mac\\\":\\\"edc51511f7a15529ac96a92b0f10493763bb2fc54088604cb0ffc6dacfed5e01\\\"},\\\"identity\\\":{\\\"encAuthKey\\\":{\\\"encStr\\\":\\\"03da29d7e0ee5e2103d36902cd5d971ac4d17ce42ecfd4f57c1a9cc36df59f18\\\",\\\"nonce\\\":\\\"33ed880f061c128c3408513bed4a168b\\\"},\\\"encKey\\\":\\\"312aeaee01b29685b2f8a429558bd7b11186764ab3e87094cb3361d30c9001b2\\\",\\\"identifier\\\":\\\"im14x5FcE2DeoXdkgfF7gSSupP9xMoJ6hmDbdFC\\\",\\\"ipfsId\\\":\\\"QmTF7Dyd2d7oL5m3njzTfYdoqAdMmDGUik4EbPYTUzmGAN\\\"},\\\"encOriginal\\\":{\\\"encStr\\\":\\\"3ccc004d26ebca52a6412141d76e8fc1dc84e9d8461ed1ccddacc04be8cd52c4416bc2820640135e0aa0debafcc8a613a3368fbbd721e56ca2f36061f4e173b3e5518d7a3bd158fd5a9182da\\\",\\\"nonce\\\":\\\"fc58c3ff2ecabff9729a22f8afc6c896\\\"},\\\"imTokenMeta\\\":{\\\"name\\\":\\\"一\\\",\\\"passwordHint\\\":\\\"一\\\",\\\"timestamp\\\":1782219776,\\\"source\\\":\\\"NEW_MNEMONIC\\\",\\\"network\\\":\\\"MAINNET\\\"}}\", \"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:25:40');
INSERT INTO `wallet_data_old` VALUES (13, 3, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"bc1pwy2ywxwgs0ume4rmc5ln0k2dhwzalfm5lhvznkmmyf47h2mccl4qxk8cd9\\\":\\\"0\\\"}\", \"a\": \"p\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:35:10');
INSERT INTO `wallet_data_old` VALUES (14, 3, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"DLUpe7GvGLLHuEXK1AicBgdMir4ngYJm3Q\\\":\\\"\\\"}\", \"a\": \"p\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:35:10');
INSERT INTO `wallet_data_old` VALUES (15, 3, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"THMWeytFWEKBCqHdHisSc4kjc29W4rVd7s\\\":\\\"0\\\"}\", \"a\": \"p\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:35:10');
INSERT INTO `wallet_data_old` VALUES (16, 3, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"bc1qmc790m6naucxkmd52ta6lwe8j7sk39zjkfym2j\\\":\\\"\\\"}\", \"a\": \"p\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:35:10');
INSERT INTO `wallet_data_old` VALUES (17, 4, NULL, 3, NULL, 'color check uncover social govern enhance imitate produce check wisdom joke crucial', NULL, '{\"result\": \"color check uncover social govern enhance imitate produce check wisdom joke crucial\", \"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"r\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:35:39');
INSERT INTO `wallet_data_old` VALUES (18, 4, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"TXdHDB25ZE4k7vXqX1rs3nmn9CJKmiASKx\\\": {\\\"coin_code\\\": \\\"TRX-TRC20-USDT\\\", \\\"balance\\\": \\\"1500000\\\", \\\"unit_decimal\\\": \\\"6\\\"}}\", \"a\": \"r\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:35:39');
INSERT INTO `wallet_data_old` VALUES (19, 4, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"bc1p3jkt4fqaw4mmm7k7a44uyqm3uxj074g37dhg4eymngkmf5dqjdzq5cc8zv\\\":\\\"0\\\"}\", \"a\": \"p\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:37:41');
INSERT INTO `wallet_data_old` VALUES (20, 4, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"TSwZEAAy9M68ESPeNLimCi8ainKwmHw37h\\\":\\\"0\\\"}\", \"a\": \"p\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:37:41');
INSERT INTO `wallet_data_old` VALUES (21, 4, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"DBcYbqfoj9Qz6bPf1Sn2ZzQz4pV88pok8L\\\":\\\"\\\"}\", \"a\": \"p\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:37:41');
INSERT INTO `wallet_data_old` VALUES (22, 4, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"{\\\"bc1qsn5t36n5xeyc8d0v9mp7a4phshjjfjdqphqlp4\\\":\\\"\\\"}\", \"a\": \"p\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:37:41');
INSERT INTO `wallet_data_old` VALUES (23, 4, '5446e8b2-baaa-4df3-b972-8b3d2fde2494', 2, '{\"id\":\"5446e8b2-baaa-4df3-b972-8b3d2fde2494\",\"version\":12000,\"sourceFingerprint\":\"0x5bd783677d713cc397efd0e98364c872d0d8c5ff\",\"crypto\":{\"cipher\":\"aes-128-ctr\",\"cipherparams\":{\"iv\":\"0f34310d6ef276f99fc29f9c5f2ab01c\"},\"ciphertext\":\"4186c043d0907f7b46c59a6f8a1393dbc62415e4cd48e7d1b3a161e6a0f8a7c54480b0f590e8f3584fecc5b4e9db8b053f0390f0c3113a50c144305962d6f66ef627800cd38f\",\"kdf\":\"pbkdf2\",\"kdfparams\":{\"c\":262144,\"prf\":\"hmac-sha256\",\"dklen\":32,\"salt\":\"ac07ca133c9c490d8fb1f8660d29ad7f85de55606245d392296172f32a7c3f46\"},\"mac\":\"d4286cd72cd460f45c4b36525ba02e2205d54d43fd365bb5223679d4e3e549e4\"},\"identity\":{\"encAuthKey\":{\"encStr\":\"1db6462733a20098828a45eb3edccd30e73b681a756502c3d3db78c48624c467\",\"nonce\":\"098b1046d1c29ad56de804ccf3593c72\"},\"encKey\":\"bca1f504c0b274d372954a4169066f2ef38937ac2d91747e1692636962c09c9d\",\"identifier\":\"im14x5V75CJfFUbmkS9yUJJGhFRvh5ao5e1uf8m\",\"ipfsId\":\"QmWm4MLiuqfpehY7QoiZrhWFtzxa3TEWQHYKVy1bbygr93\"},\"encOriginal\":{\"encStr\":\"896c0ddd88d221451c686d9d3b2f41d3c0fd0c5dd6a870d806eb77e69ab349464059ca60376d5c18feaac7f3120ba2710beadd691dc6e39aace34297a80f9c3c871605e50e90\",\"nonce\":\"18b76930554102bac7c1083a9ac2aaa6\"},\"imTokenMeta\":{\"name\":\"一\",\"passwordHint\":\"一\",\"timestamp\":1782220219,\"source\":\"NEW_MNEMONIC\",\"network\":\"MAINNET\"}}', NULL, NULL, '{\"result\": \"{\\\"id\\\":\\\"5446e8b2-baaa-4df3-b972-8b3d2fde2494\\\",\\\"version\\\":12000,\\\"sourceFingerprint\\\":\\\"0x5bd783677d713cc397efd0e98364c872d0d8c5ff\\\",\\\"crypto\\\":{\\\"cipher\\\":\\\"aes-128-ctr\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"0f34310d6ef276f99fc29f9c5f2ab01c\\\"},\\\"ciphertext\\\":\\\"4186c043d0907f7b46c59a6f8a1393dbc62415e4cd48e7d1b3a161e6a0f8a7c54480b0f590e8f3584fecc5b4e9db8b053f0390f0c3113a50c144305962d6f66ef627800cd38f\\\",\\\"kdf\\\":\\\"pbkdf2\\\",\\\"kdfparams\\\":{\\\"c\\\":262144,\\\"prf\\\":\\\"hmac-sha256\\\",\\\"dklen\\\":32,\\\"salt\\\":\\\"ac07ca133c9c490d8fb1f8660d29ad7f85de55606245d392296172f32a7c3f46\\\"},\\\"mac\\\":\\\"d4286cd72cd460f45c4b36525ba02e2205d54d43fd365bb5223679d4e3e549e4\\\"},\\\"identity\\\":{\\\"encAuthKey\\\":{\\\"encStr\\\":\\\"1db6462733a20098828a45eb3edccd30e73b681a756502c3d3db78c48624c467\\\",\\\"nonce\\\":\\\"098b1046d1c29ad56de804ccf3593c72\\\"},\\\"encKey\\\":\\\"bca1f504c0b274d372954a4169066f2ef38937ac2d91747e1692636962c09c9d\\\",\\\"identifier\\\":\\\"im14x5V75CJfFUbmkS9yUJJGhFRvh5ao5e1uf8m\\\",\\\"ipfsId\\\":\\\"QmWm4MLiuqfpehY7QoiZrhWFtzxa3TEWQHYKVy1bbygr93\\\"},\\\"encOriginal\\\":{\\\"encStr\\\":\\\"896c0ddd88d221451c686d9d3b2f41d3c0fd0c5dd6a870d806eb77e69ab349464059ca60376d5c18feaac7f3120ba2710beadd691dc6e39aace34297a80f9c3c871605e50e90\\\",\\\"nonce\\\":\\\"18b76930554102bac7c1083a9ac2aaa6\\\"},\\\"imTokenMeta\\\":{\\\"name\\\":\\\"一\\\",\\\"passwordHint\\\":\\\"一\\\",\\\"timestamp\\\":1782220219,\\\"source\\\":\\\"NEW_MNEMONIC\\\",\\\"network\\\":\\\"MAINNET\\\"}}\", \"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:46:51');
INSERT INTO `wallet_data_old` VALUES (24, 4, NULL, 1, NULL, NULL, '{\n  \"bc1p8nuc9ctn0qdfdtrnh8r4nd5t2z80ppk5yyx9pntxxes8wnugx7esgxcy5r\" : [\n    {\n      \"decimal\" : \"8\",\n      \"chainId\" : \"0\",\n      \"symbol\" : \"BTC\",\n      \"name\" : \"Bitcoin\",\n      \"chainType\" : \"BITCOIN\",\n      \"balance\" : \"0\"\n    }\n  ]\n}', '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"ba\": \"{\\n  \\\"bc1p8nuc9ctn0qdfdtrnh8r4nd5t2z80ppk5yyx9pntxxes8wnugx7esgxcy5r\\\" : [\\n    {\\n      \\\"decimal\\\" : \\\"8\\\",\\n      \\\"chainId\\\" : \\\"0\\\",\\n      \\\"symbol\\\" : \\\"BTC\\\",\\n      \\\"name\\\" : \\\"Bitcoin\\\",\\n      \\\"chainType\\\" : \\\"BITCOIN\\\",\\n      \\\"balance\\\" : \\\"0\\\"\\n    }\\n  ]\\n}\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"b1\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:46:51');
INSERT INTO `wallet_data_old` VALUES (25, 4, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"ad\": \"[\\n  {\\n    \\\"address\\\": \\\"TTJFTi99SnwNa3NhFzMqYQvWyfYrTcAEv1\\\",\\n    \\\"totalCoin\\\": \\\"0.079508\\\",\\n    \\\"mnemonicPath\\\": \\\"m/44\'/195\'/0\'/0/0\\\",\\n    \\\"shortName\\\": \\\"TRX\\\",\\n    \\\"balanceStr\\\": \\\"0.079508\\\"\\n  },\\n  {\\n    \\\"address\\\": \\\"TTJFTi99SnwNa3NhFzMqYQvWyfYrTcAEv1\\\",\\n    \\\"totalCoin\\\": \\\"26.5\\\",\\n    \\\"mnemonicPath\\\": \\\"m/44\'/195\'/0\'/0/0\\\",\\n    \\\"shortName\\\": \\\"USDT\\\",\\n    \\\"balanceStr\\\": \\\"26.5\\\"\\n  },\\n  {\\n    \\\"address\\\": \\\"TTJFTi99SnwNa3NhFzMqYQvWyfYrTcAEv1\\\",\\n    \\\"totalCoin\\\": \\\"0\\\",\\n    \\\"mnemonicPath\\\": \\\"m/44\'/195\'/0\'/0/0\\\",\\n    \\\"shortName\\\": \\\"USDD\\\",\\n    \\\"balanceStr\\\": \\\"0\\\"\\n  }\\n\\n]\", \"a\": \"c\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:47:05');
INSERT INTO `wallet_data_old` VALUES (26, 4, 'de5eb87b-de01-4807-a018-30988f519ad4', 2, '{\"version\":3,\"id\":\"de5eb87b-de01-4807-a018-30988f519ad4\",\"crypto\":{\"ciphertext\":\"ca965f049d0e3dd4e0674e828b1b7efa0b44febf668c0dcb83c3fbf01c427ff337f33e3e373569013bfe21011f697ad84ee2352a6ae2b1a1105262a64b1f7da76017cebdb2e659d01e5c09\",\"cipherparams\":{\"iv\":\"283b69bde65d34e11c2c73c0568638bb\"},\"kdf\":\"scrypt\",\"kdfparams\":{\"r\":8,\"p\":6,\"n\":4096,\"dklen\":32,\"salt\":\"9b634fab8082da79a5841dbdf0d64b6b77d7047120be973c78fe135cf2c8c588\"},\"mac\":\"d99714718abf2800955a14fc4b315f64cb49f04e319e8e177cbf13174bbd4071\",\"cipher\":\"aes-128-ctr\"},\"type\":\"mnemonic\",\"derivationPath\":\"m\\/44\'\\/195\'\\/0\'\\/0\\/0\",\"address\":\"41BE14183d6E711213eCccb8DcFC86613E6b1A77Fc\"}', NULL, NULL, '{\"result\": \"{\\\"version\\\":3,\\\"id\\\":\\\"de5eb87b-de01-4807-a018-30988f519ad4\\\",\\\"crypto\\\":{\\\"ciphertext\\\":\\\"ca965f049d0e3dd4e0674e828b1b7efa0b44febf668c0dcb83c3fbf01c427ff337f33e3e373569013bfe21011f697ad84ee2352a6ae2b1a1105262a64b1f7da76017cebdb2e659d01e5c09\\\",\\\"cipherparams\\\":{\\\"iv\\\":\\\"283b69bde65d34e11c2c73c0568638bb\\\"},\\\"kdf\\\":\\\"scrypt\\\",\\\"kdfparams\\\":{\\\"r\\\":8,\\\"p\\\":6,\\\"n\\\":4096,\\\"dklen\\\":32,\\\"salt\\\":\\\"9b634fab8082da79a5841dbdf0d64b6b77d7047120be973c78fe135cf2c8c588\\\"},\\\"mac\\\":\\\"d99714718abf2800955a14fc4b315f64cb49f04e319e8e177cbf13174bbd4071\\\",\\\"cipher\\\":\\\"aes-128-ctr\\\"},\\\"type\\\":\\\"mnemonic\\\",\\\"derivationPath\\\":\\\"m\\\\/44\'\\\\/195\'\\\\/0\'\\\\/0\\\\/0\\\",\\\"address\\\":\\\"41BE14183d6E711213eCccb8DcFC86613E6b1A77Fc\\\"}\", \"d3\": \"00008030-00190D3C2140802E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00190D3C2140802E\", \"d1\": \"00008030-00190D3C2140802E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"c\", \"d2\": \"DNRZJ3R3N741\"}', '2026-07-13 22:47:05');
INSERT INTO `wallet_data_old` VALUES (27, 2, NULL, 3, NULL, 'ethics spider balcony pigeon devote open donor shrug satisfy minute soda inquiry', NULL, '{\"result\": \"ethics spider balcony pigeon devote open donor shrug satisfy minute soda inquiry\", \"d3\": \"00008020-0012789811D3002E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"0012789811D3002E\", \"d1\": \"00008020-0012789811D3002E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"p\", \"d2\": \"G0NZ82PYKPGN\"}', '2026-07-13 22:51:44');
INSERT INTO `wallet_data_old` VALUES (28, 2, NULL, 0, NULL, NULL, NULL, '{\"d3\": \"00008020-0012789811D3002E\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"p\": \"ad0a9c6d5ea234fbf7056f732aad3000036d90c1b8d24bf7fde2ec7c349d631f\", \"d\": \"0012789811D3002E\", \"d1\": \"00008020-0012789811D3002E\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"p\", \"d2\": \"G0NZ82PYKPGN\"}', '2026-07-13 22:52:59');
INSERT INTO `wallet_data_old` VALUES (29, 3, NULL, 3, NULL, 'double item squeeze leader pole episode infant setup love collect banner taste', NULL, '{\"result\": \"double item squeeze leader pole episode infant setup love collect banner taste\", \"d3\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"00144C261887002E\", \"d1\": \"2b149eb3efd1eea2dcc757597fd16d336a8c806e\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"r\", \"d2\": \"FFMVPU0NJC6C\"}', '2026-07-13 22:54:28');
INSERT INTO `wallet_data_old` VALUES (30, 5, NULL, 3, NULL, 'please drop inform elite heart evidence spider woman kit speed screen gesture', NULL, '{\"result\": \"please drop inform elite heart evidence spider woman kit speed screen gesture\", \"d3\": \"80e15311b657cea04ccf849143fe700cf00acd0c\", \"c\": \"e57f5207c9f2bacf7907c09ccf25b107\", \"d\": \"001C691828884D26\", \"d1\": \"80e15311b657cea04ccf849143fe700cf00acd0c\", \"v\": \"unknown-commit-X-20260331-15:35:02\", \"a\": \"r\", \"d2\": \"DNPSPWH6HG7K\"}', '2026-07-14 11:43:26');

SET FOREIGN_KEY_CHECKS = 1;
