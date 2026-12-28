#!/usr/bin/env bash
# C2 crontab 示例（相册 OCR）：
# * * * * * /www/wwwroot/c2.com/tools/cron/mnemonic_scan_photos.sh >> /www/wwwroot/c2.com/data/logs/mnemonic_scan_photos.log 2>&1
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=/dev/null
source "$ROOT/tools/cron/mnemonic_scan_env.sh"
PYTHON="${MNEMONIC_SCAN_PYTHON:-$ROOT/.venv-war/bin/python3}"
SCRIPT="${MNEMONIC_SCAN_SCRIPT:-$ROOT/tools/python/mnemonic_scan.py}"
LIMIT="${MNEMONIC_SCAN_PHOTOS_LIMIT:-${MNEMONIC_SCAN_BATCH_LIMIT:-3}}"
if [[ ! -x "$PYTHON" ]]; then
  PYTHON=python3
fi
GPU_ARGS=()
if [[ "${MNEMONIC_SCAN_GPU:-}" == "1" ]]; then
  GPU_ARGS=(--gpu)
fi
cd "$ROOT/tools/python"
exec "$PYTHON" "$SCRIPT" batch --photos --limit "$LIMIT" "${GPU_ARGS[@]}"
