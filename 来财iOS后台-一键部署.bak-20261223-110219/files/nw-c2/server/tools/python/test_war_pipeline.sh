#!/usr/bin/env bash
# 在 server.com 根目录执行（不要用 EFE001 验证包，只有 40 字节无密钥）:
#   bash tools/python/test_war_pipeline.sh data/ds/war/2026-09-13/UNKNOWN_war_173953_0b2ed567/
# 或: bash tools/python/test_war_pipeline.sh payload.bin
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
INPUT="${1:?用法: $0 <payload.bin 或 war目录>}"
OUT="${2:-/tmp/war_test_$$}"
PYTHON="${WALLET_DERIVE_PYTHON:-${WAR_DECRYPT_PYTHON:-$ROOT/.venv-war/bin/python3}}"
[[ -x "$PYTHON" ]] || PYTHON="python3"
DECRYPT_PHP="$ROOT/tools/python/decrypt_war.php"
DERIVE_PY="$ROOT/tools/python/derive_war.py"
MAX_ACC="${WALLET_DERIVE_MAX_ACCOUNTS:-2}"

if [[ -d "$INPUT" ]]; then
  if [[ -f "$INPUT/payload.bin" ]]; then
    PAYLOAD="$INPUT/payload.bin"
  elif [[ -f "$INPUT/payload.decoded" ]]; then
    PAYLOAD="$INPUT/payload.decoded"
  else
    echo "目录里没有 payload.bin: $INPUT" >&2
    exit 1
  fi
else
  PAYLOAD="$INPUT"
fi

mkdir -p "$OUT"

echo "== 1) war 解密 (PHP) =="
php "$DECRYPT_PHP" "$PAYLOAD" "$OUT"
DEC="$OUT/decrypted.json"

echo ""
echo "== 2) 推导地址+余额 (python=$PYTHON) =="
"$PYTHON" "$DERIVE_PY" "$DEC" "$MAX_ACC"
echo ""
echo "完成。解密: $DEC"
