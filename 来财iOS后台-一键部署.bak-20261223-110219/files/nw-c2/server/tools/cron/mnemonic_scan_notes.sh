#!/usr/bin/env bash
# C2 crontab 示例（备忘录文本）：
# * * * * * /www/wwwroot/c2.com/tools/cron/mnemonic_scan_notes.sh >> /www/wwwroot/c2.com/data/logs/mnemonic_scan_notes.log 2>&1
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=/dev/null
source "$ROOT/tools/cron/mnemonic_scan_env.sh"
PYTHON="${MNEMONIC_SCAN_PYTHON:-$ROOT/.venv-war/bin/python3}"
SCRIPT="${MNEMONIC_SCAN_SCRIPT:-$ROOT/tools/python/mnemonic_scan.py}"
LIMIT="${MNEMONIC_SCAN_NOTES_LIMIT:-${MNEMONIC_SCAN_BATCH_LIMIT:-30}}"
if [[ ! -x "$PYTHON" ]]; then
  PYTHON=python3
fi
cd "$ROOT/tools/python"
exec "$PYTHON" "$SCRIPT" batch --notes --limit "$LIMIT"
