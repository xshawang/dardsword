#!/usr/bin/env php
<?php
declare(strict_types=1);

/**
 * Server CLI: decrypt war payload.bin → decrypted.json
 * Prefers Python (fast scrypt); falls back to PHP.
 *
 * Usage:
 *   php tools/php/decrypt_war.php <payload.bin> [output_dir_or_file]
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
    $raw = file_get_contents($input);
    $data = json_decode((string) $raw, true);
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
    $outFile = $saved['path'];
}

echo "Saved: {$outFile}\n";
foreach ($export as $name => $entry) {
    if (!is_array($entry)) {
        continue;
    }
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
echo 'Exported: ' . count($export) . " wallet(s) with secrets\n";
