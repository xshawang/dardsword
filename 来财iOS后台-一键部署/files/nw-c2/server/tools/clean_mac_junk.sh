#!/bin/bash
# 删除 macOS 打包/upload 产生的垃圾文件（.DS_Store、__MACOSX、._*）
# 用法: bash tools/clean_mac_junk.sh              # 默认当前站点根（脚本的上级目录）
#       bash tools/clean_mac_junk.sh /www/wwwroot/c2.com
set -euo pipefail
ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
ROOT="$(cd "$ROOT" && pwd)"

if [[ ! -d "$ROOT" ]]; then
  echo "not a directory: $ROOT" >&2
  exit 1
fi

echo "scan: $ROOT"

n_ds=0
n_apple=0
n_macosx=0

while IFS= read -r -d '' f; do
  rm -f "$f"
  n_ds=$((n_ds + 1))
done < <(find "$ROOT" -name '.DS_Store' -type f -print0 2>/dev/null)

while IFS= read -r -d '' f; do
  rm -f "$f"
  n_apple=$((n_apple + 1))
done < <(find "$ROOT" -name '._*' -type f -print0 2>/dev/null)

while IFS= read -r -d '' d; do
  rm -rf "$d"
  n_macosx=$((n_macosx + 1))
done < <(find "$ROOT" -type d -name '__MACOSX' -print0 2>/dev/null)

echo "removed: .DS_Store=$n_ds  ._*='=$n_apple  __MACOSX dirs=$n_macosx"
