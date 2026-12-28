#!/bin/bash
# 仅安装 Python 3.12（不建 venv）。完整流程请直接: sudo bash setup_venv.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export INSTALL_PYTHON_ONLY=1
exec bash "$ROOT/setup_venv.sh"
