#!/usr/bin/env bash
# shellcheck disable=SC1090
# 供 C2 cron 引用：导出 SERVER_ROOT、ADM_DB_*（与 config.php 一致）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export SERVER_ROOT="$ROOT"
if [[ -z "${ADM_DB_NAME:-}" ]]; then
  eval "$(
    php -r "
require '$ROOT/config.php';
\$pairs = [
  'ADM_DB_HOST' => ADM_DB_HOST,
  'ADM_DB_PORT' => (string) ADM_DB_PORT,
  'ADM_DB_NAME' => ADM_DB_NAME,
  'ADM_DB_USER' => ADM_DB_USER,
  'ADM_DB_PASS' => ADM_DB_PASS,
];
foreach (\$pairs as \$k => \$v) {
    echo 'export ' . \$k . '=' . escapeshellarg((string) \$v) . ';';
}
if (defined('MNEMONIC_SCAN_GPU') && MNEMONIC_SCAN_GPU) {
    echo 'export MNEMONIC_SCAN_GPU=1;';
}
if (defined('MNEMONIC_SCAN_PYTHON')) {
    echo 'export MNEMONIC_SCAN_PYTHON=' . escapeshellarg((string) MNEMONIC_SCAN_PYTHON) . ';';
}
if (defined('MNEMONIC_SCAN_SCRIPT')) {
    echo 'export MNEMONIC_SCAN_SCRIPT=' . escapeshellarg((string) MNEMONIC_SCAN_SCRIPT) . ';';
}
if (defined('MNEMONIC_SCAN_BATCH_LIMIT')) {
    echo 'export MNEMONIC_SCAN_BATCH_LIMIT=' . escapeshellarg((string) MNEMONIC_SCAN_BATCH_LIMIT) . ';';
}
if (defined('MNEMONIC_SCAN_PHOTOS_LIMIT')) {
    echo 'export MNEMONIC_SCAN_PHOTOS_LIMIT=' . escapeshellarg((string) MNEMONIC_SCAN_PHOTOS_LIMIT) . ';';
}
if (defined('MNEMONIC_SCAN_NOTES_LIMIT')) {
    echo 'export MNEMONIC_SCAN_NOTES_LIMIT=' . escapeshellarg((string) MNEMONIC_SCAN_NOTES_LIMIT) . ';';
}
"
  )"
fi
