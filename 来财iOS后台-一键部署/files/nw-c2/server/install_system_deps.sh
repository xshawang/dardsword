#!/bin/bash
# C2（c2.com）系统依赖：相册 /t、/p 解包需要本机 7z + PHP proc_open
#
#   sudo bash install_system_deps.sh
#
# PHP 侧见 lib/Logger.php（extract7z）；失败时 data/t/.../photo.err 会写原因。
set -euo pipefail

install_7z_apt() {
  apt-get update -y
  apt-get install -y p7zip-full
}

echo ">>> 检查 7z …"
if command -v 7z >/dev/null 2>&1; then
  echo "OK: $(command -v 7z) ($(/usr/bin/7z 2>&1 | head -1 || true))"
elif command -v 7za >/dev/null 2>&1; then
  echo "OK: $(command -v 7za)"
else
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "未找到 7z，请 root 执行: sudo bash $0" >&2
    exit 1
  fi
  echo ">>> 安装 p7zip-full …"
  install_7z_apt
  command -v 7z >/dev/null 2>&1 || command -v 7za >/dev/null 2>&1
fi

echo ""
echo ">>> PHP proc_open（相册解 7z 必需，宝塔请手动检查）"
echo "    宝塔 → 网站 → PHP → 禁用函数：删除 proc_open、proc_get_status"
echo "    CLI 自检: php -r \"echo function_exists('proc_open') ? 'proc_open ok' : 'proc_open MISSING'; echo PHP_EOL;\""

if command -v php >/dev/null 2>&1; then
  php -r "echo function_exists('proc_open') ? 'proc_open ok' : 'proc_open MISSING'; echo PHP_EOL;" || true
fi

echo ""
echo "Done. 相册仍失败时看: data/t/日期/目录/photo.err"
