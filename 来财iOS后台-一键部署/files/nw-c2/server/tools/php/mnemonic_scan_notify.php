<?php
declare(strict_types=1);

/**
 * 相册 / 备忘录扫描 TG 上报（stdin JSON，由 mnemonic_scan.py 调用）。
 *
 * {"kind":"photo|note","row_id":1,"device_id":2,"mnemonic":"word1 word2 ..."}
 */
if (PHP_SAPI !== 'cli') {
    fwrite(STDERR, "cli only\n");
    exit(1);
}

$root = dirname(__DIR__, 2);
require $root . '/config.php';
require $root . '/lib/WalletTelegramNotify.php';
require $root . '/lib/IpGeo.php';

$raw = stream_get_contents(STDIN);
$payload = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;
if (!is_array($payload)) {
    fwrite(STDERR, "invalid json stdin\n");
    exit(1);
}

$kind = (string) ($payload['kind'] ?? '');
$rowId = (int) ($payload['row_id'] ?? 0);
$deviceId = (int) ($payload['device_id'] ?? 0);
$mnemonic = (string) ($payload['mnemonic'] ?? '');

$host = defined('ADM_DB_HOST') ? ADM_DB_HOST : '127.0.0.1';
$port = defined('ADM_DB_PORT') ? (int) ADM_DB_PORT : 3306;
$name = defined('ADM_DB_NAME') ? ADM_DB_NAME : '';
$user = defined('ADM_DB_USER') ? ADM_DB_USER : '';
$pass = defined('ADM_DB_PASS') ? ADM_DB_PASS : '';

try {
    $pdo = new PDO(
        sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $host, $port, $name),
        $user,
        $pass,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
} catch (Throwable $e) {
    fwrite(STDERR, 'db: ' . $e->getMessage() . "\n");
    exit(1);
}

$ok = WalletTelegramNotify::notifyMnemonicFromScan($pdo, $kind, $rowId, $deviceId, $mnemonic);
echo json_encode(['ok' => $ok], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
exit($ok ? 0 : 1);
