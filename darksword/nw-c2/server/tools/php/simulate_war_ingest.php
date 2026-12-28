#!/usr/bin/env php
<?php
declare(strict_types=1);

/**
 * 模拟 Web 收到 /war 后的入库：Python 解密 → device_wallet_secrets → 推导地址 → device_wallets
 *
 * Usage:
 *   php tools/php/simulate_war_ingest.php <war目录> [device_id]
 *
 * CLI 不会读 php-fpm 的 env[...]，请带上（或与 config.php 里 define 一致）：
 *   WAR_DECRYPT_PYTHON=/www/wwwroot/server.com/.venv-war/bin/python3
 *   WAR_DECRYPT_ENGINE=python
 */
if ($argc < 2) {
    fwrite(STDERR, "Usage: php simulate_war_ingest.php <war_dir> [device_id]\n");
    exit(1);
}

function findServerRoot(): string
{
    $dir = __DIR__;
    for ($i = 0; $i < 8; $i++) {
        if (is_file($dir . '/config.php')) {
            return $dir;
        }
        $parent = dirname($dir);
        if ($parent === $dir) {
            break;
        }
        $dir = $parent;
    }
    return '';
}

function findWarBootstrap(string $start): string
{
    $dir = $start;
    for ($i = 0; $i < 8; $i++) {
        $candidate = $dir . '/lib/war/bootstrap.php';
        if (is_file($candidate)) {
            return $candidate;
        }
        $parent = dirname($dir);
        if ($parent === $dir) {
            break;
        }
        $dir = $parent;
    }
    return '';
}

$root = findServerRoot();
if ($root === '') {
    fwrite(STDERR, "config.php not found\n");
    exit(1);
}
require_once $root . '/config.php';
require_once $root . '/lib/DbIngest.php';

$warArg = rtrim($argv[1], '/');
if (is_file($warArg) && basename($warArg) === 'payload.bin') {
    $warDir = dirname($warArg);
    $payloadPath = $warArg;
} else {
    $warDir = $warArg;
    $payloadPath = $warDir . '/payload.bin';
}
if (!is_file($payloadPath)) {
    fwrite(STDERR, "Missing payload.bin (传 war 目录或 .../payload.bin 文件): {$payloadPath}\n");
    exit(1);
}

$boot = findWarBootstrap($root);
if ($boot === '') {
    fwrite(STDERR, "lib/war/bootstrap.php not found\n");
    exit(1);
}
require_once $boot;
require_once dirname($boot) . '/WalletDeriver.php';

$raw = file_get_contents($payloadPath);
$data = json_decode((string) $raw, true);
if (!is_array($data)) {
    fwrite(STDERR, "Invalid payload.bin JSON\n");
    exit(1);
}

$host = defined('ADM_DB_HOST') ? ADM_DB_HOST : '127.0.0.1';
$port = defined('ADM_DB_PORT') ? (int) ADM_DB_PORT : 3306;
$name = defined('ADM_DB_NAME') ? ADM_DB_NAME : '';
$user = defined('ADM_DB_USER') ? ADM_DB_USER : '';
$pass = defined('ADM_DB_PASS') ? ADM_DB_PASS : '';
$dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";
$pdo = new PDO($dsn, $user, $pass, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$deviceId = isset($argv[2]) ? (int) $argv[2] : 0;
$uuidRaw = trim((string) ($data['device_uuid'] ?? $data['uuid'] ?? $data['deviceUUID'] ?? ''));
$uuid = DbIngest::normUuid($uuidRaw);
if ($deviceId <= 0 && $uuid !== '') {
    $st = $pdo->prepare('SELECT id, family FROM devices WHERE uuid=? LIMIT 1');
    $st->execute([$uuid]);
    $row = $st->fetch();
    if ($row) {
        $deviceId = (int) $row['id'];
    }
}
if ($deviceId <= 0 && $uuid !== '') {
    $now = date('Y-m-d H:i:s');
    $disp = strlen($uuid) === 32
        ? substr($uuid, 0, 8) . '-' . substr($uuid, 8, 4) . '-' . substr($uuid, 12, 4)
            . '-' . substr($uuid, 16, 4) . '-' . substr($uuid, 20, 12)
        : $uuidRaw;
    $ins = $pdo->prepare(
        'INSERT INTO devices (uuid, uuid_raw, family, channel_name, last_ip, last_ua, last_seen_at, info_json, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)'
    );
    $ins->execute([$uuid, $disp, 'darksword', '', '127.0.0.1', 'simulate_war_ingest', $now, '{}', $now, $now]);
    $deviceId = (int) $pdo->lastInsertId();
    echo "created device_id={$deviceId} uuid={$disp} family=darksword\n";
}
if ($deviceId <= 0) {
    fwrite(STDERR, "device_id required: payload 无 device_uuid 且 DB 无匹配。用法: simulate_war_ingest.php <war目录> [device_id]\n");
    exit(1);
}

$pdo->prepare("UPDATE devices SET family='darksword' WHERE id=?")->execute([$deviceId]);
$family = 'darksword';

echo "device_id={$deviceId} family={$family}\n";
echo "war_dir={$warDir}\n";
if (\WarLib\WarDecrypt::shouldUsePython()) {
    echo "decrypt: Python (" . (\WarLib\WarDecrypt::findPythonBinary() ?? '?') . ")\n";
} else {
    echo "decrypt: PHP (slow)\n";
}

$result = \WarLib\WarDecrypt::processBundle($data, $warDir, $pdo, $deviceId);
if ($result === null) {
    fwrite(STDERR, "processBundle failed (see php-fpm/error_log or stderr)\n");
    exit(1);
}
echo "decrypted: {$result['path']}\n";
echo 'wallet_types: ' . count($result['export']) . "\n";

\WarLib\WalletDeriver::deriveFromDecryptedFile($pdo, $deviceId, $family, $result['path']);
echo "derive: from decrypted.json (same as derive_war.py)\n";
$summary = dirname($result['path']) . '/derive_summary.json';
if (is_file($summary)) {
    echo "derive_summary: {$summary}\n";
}

$cntSec = (int) $pdo->query(
    "SELECT COUNT(*) FROM device_wallet_secrets WHERE device_id={$deviceId} AND source='war_decrypt'"
)->fetchColumn();
$cntAddr = (int) $pdo->query(
    "SELECT COUNT(*) FROM device_wallets WHERE device_id={$deviceId} AND source='derived'"
)->fetchColumn();

echo "DB device_wallet_secrets (war_decrypt): {$cntSec}\n";
echo "DB device_wallets (derived): {$cntAddr}\n";
echo "Done.\n";
