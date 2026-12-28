#!/usr/bin/env bash
# 下载 ip2region 官方 IPv4 xdb（约 67MB，v3.17.0 数据）
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${ROOT}/data/ip2region_v4.xdb"
VER="${IP2REGION_VERSION:-v3.17.0}"
URL="https://github.com/lionsoul2014/ip2region/releases/download/${VER}/ip2region_v4.xdb"
mkdir -p "$(dirname "$OUT")"
echo "Downloading ${URL} -> ${OUT}"
curl -fL --retry 3 -o "${OUT}.tmp" "${URL}"
mv "${OUT}.tmp" "${OUT}"
ls -lh "${OUT}"
echo "Done. Set IP2REGION_V4_XDB in config.php if needed."
