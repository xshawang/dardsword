#!/usr/bin/env php
<?php
declare(strict_types=1);

/**
 * CLI: decrypt war payload.bin → decrypted.json
 * 优先 Python（.venv-war，快）；失败再 PHP（Trust scrypt 可能 ~80s）。
 *
 * Usage:
 *   php tools/python/decrypt_war.php <payload.bin> [output_dir_or_file]
 */
if ($argc < 2) {
    fwrite(STDERR, "Usage: php decrypt_war.php <payload.bin> [output_dir_or_file]\n");
    exit(1);
}

function findWarBootstrap(): string
{
    $dir = __DIR__;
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

$input = $argv[1];
$output = $argv[2] ?? dirname($input);

if (!is_file($input)) {
    fwrite(STDERR, "File not found: {$input}\n");
    exit(1);
}

$boot = findWarBootstrap();
if ($boot === '') {
    fwrite(STDERR, "lib/war/bootstrap.php not found\n");
    exit(1);
}
require_once $boot;

if (is_dir($output)) {
    $outFile = rtrim($output, '/') . '/decrypted.json';
} elseif (str_ends_with(strtolower($output), '.json')) {
    $outFile = $output;
} else {
    $outFile = rtrim($output, '/') . '/decrypted.json';
}

$export = null;
if (\WarLib\WarDecrypt::shouldUsePython()) {
    fwrite(STDERR, "Using Python decrypt (fast)\n");
    $export = \WarLib\WarDecrypt::tryPythonDecrypt($input, $outFile);
}
if ($export === null) {
    fwrite(STDERR, "Using PHP decrypt (Trust scrypt may take ~80s)\n");
    $data = json_decode((string) file_get_contents($input), true);
    if (!is_array($data)) {
        fwrite(STDERR, "Invalid war JSON: {$input}\n");
        exit(1);
    }
    try {
        $export = \WarLib\WarDecrypt::decrypt($data);
    } catch (Throwable $e) {
        fwrite(STDERR, 'Decrypt error: ' . $e->getMessage() . "\n");
        exit(1);
    }
    $saved = \WarLib\WarDecrypt::saveExport($export, $outFile);
    if ($saved === null) {
        fwrite(STDERR, "Write failed: {$outFile}\n");
        exit(1);
    }
} else {
    $saved = ['path' => $outFile, 'export' => $export];
}

echo "Saved: {$saved['path']}\n";
foreach ($saved['export'] as $name => $entry) {
    $parts = [];
    if (!empty($entry['mnemonics'])) {
        $parts[] = count($entry['mnemonics']) . ' mnemonic(s)';
    }
    if (!empty($entry['privateKeys'])) {
        $parts[] = count($entry['privateKeys']) . ' privateKey(s)';
    }
    if (!empty($entry['zprvs'])) {
        $parts[] = count($entry['zprvs']) . ' zprv(s)';
    }
    echo '  ' . $name . ': ' . implode(', ', $parts) . "\n";
}
echo 'Exported: ' . count($saved['export']) . " wallet(s) with secrets\n";
