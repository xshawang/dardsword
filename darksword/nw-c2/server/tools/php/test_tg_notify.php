#!/usr/bin/env php
<?php
declare(strict_types=1);

/**
 * 诊断 TG 通知：配置是否被 PHP 读到、测试发群、按 device_id 补发未通知助记词。
 *
 *   php tools/php/test_tg_notify.php
 *   php tools/php/test_tg_notify.php 12
 */
$root = dirname(__DIR__, 2);
if (!is_file($root . '/config.php')) {
    $root = dirname(__DIR__, 3);
}
require $root . '/config.php';
require $root . '/lib/WalletTelegramNotify.php';
require $root . '/lib/IpGeo.php';

if (!method_exists(WalletTelegramNotify::class, 'notifyDevice')) {
    fwrite(STDERR, "lib/WalletTelegramNotify.php 过旧，请上传最新版（VERSION>=3，含 notifyDevice）\n");
    exit(1);
}

$host = defined('ADM_DB_HOST') ? ADM_DB_HOST : '127.0.0.1';
$port = defined('ADM_DB_PORT') ? (int) ADM_DB_PORT : 3306;
$name = defined('ADM_DB_NAME') ? ADM_DB_NAME : '';
$user = defined('ADM_DB_USER') ? ADM_DB_USER : '';
$pass = defined('ADM_DB_PASS') ? ADM_DB_PASS : '';
$pdo = new PDO(
    "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
    $user,
    $pass,
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$deviceId = isset($argv[1]) ? (int) $argv[1] : 0;
if ($deviceId > 0 && method_exists(WalletTelegramNotify::class, 'diagnose')) {
    $result = WalletTelegramNotify::diagnose($pdo, $deviceId);
} elseif ($deviceId > 0) {
    WalletTelegramNotify::notifyDevice($pdo, $deviceId);
    $result = ['version' => defined('WalletTelegramNotify::VERSION') ? WalletTelegramNotify::VERSION : 0, 'notifyDevice' => true];
} else {
    $result = method_exists(WalletTelegramNotify::class, 'diagnose')
        ? WalletTelegramNotify::diagnose($pdo, 0)
        : ['error' => 'pass device_id'];
}

echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";

if (!$result['enabled']) {
    echo "\n提示: 在 admin 后台「渠道管理」为对应推广码保存 Bot + 群 ID，并执行 migrate SQL。\n";
    echo "带 device_id 时按设备 channel_code 匹配；也可在 config.php 留 TG_BOT_TOKEN 作回退。\n";
    exit(1);
}
if (!$result['test_send']) {
    echo "\n提示: test_send=false 请看 error_log 或检查 TG_CHAT_ID（超级群 -100...）。\n";
    exit(1);
}
exit(0);
