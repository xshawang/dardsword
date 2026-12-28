#!/bin/bash
# C2 站点根：确保 python3.12 → .venv-war → pip install -r requirements.txt
#
#   sudo bash setup_venv.sh          # 无 3.12 会自动 apt/PPA 安装
#   bash setup_venv.sh                 # 已有 3.12 时无需 root
#
# 只用: .venv-war/bin/python3 -m pip   （系统 pip 可能是 3.14）
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
VENV=".venv-war"
TARGET_MINOR=12

load_os() {
  ID=""
  VERSION_ID=""
  if [[ -f /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
  fi
}

python312_bin() {
  if [[ -n "${PYTHON:-}" ]]; then
    command -v "$PYTHON" 2>/dev/null || true
    return
  fi
  if [[ -x /usr/bin/python3.12 ]]; then
    echo /usr/bin/python3.12
    return
  fi
  command -v python3.12 2>/dev/null || true
}

is_python312() {
  local bin="$1"
  [[ -n "$bin" && -x "$bin" ]] || return 1
  "$bin" -c 'import sys; exit(0 if sys.version_info[:2]==(3,12) else 1)' 2>/dev/null
}

install_python312() {
  load_os
  echo ">>> 未检测到 Python 3.12，开始安装 …"
  if [[ "$(id -u)" -ne 0 ]]; then
    echo "需要 root 安装系统 Python，请执行:" >&2
    echo "  sudo bash setup_venv.sh" >&2
    exit 1
  fi

  apt-get update -y

  if apt-cache show python3.12 >/dev/null 2>&1; then
    echo ">>> apt install python3.12 python3.12-venv python3.12-dev"
    apt-get install -y python3.12 python3.12-venv python3.12-dev build-essential \
      libffi-dev pkg-config curl
    return 0
  fi

  if [[ "${ID:-}" == "ubuntu" ]]; then
    echo ">>> Ubuntu: deadsnakes PPA 安装 Python 3.12"
    apt-get install -y software-properties-common curl ca-certificates \
      build-essential libffi-dev pkg-config
    add-apt-repository -y ppa:deadsnakes/ppa
    apt-get update -y
    apt-get install -y python3.12 python3.12-venv python3.12-dev
    return 0
  fi

  echo "ERROR: 无法自动安装 python3.12（非 Ubuntu 或源中无包）。" >&2
  echo "请手动安装 python3.12 + python3.12-venv 后重跑本脚本。" >&2
  exit 1
}

ensure_python312() {
  local bin
  bin="$(python312_bin)"
  if is_python312 "$bin"; then
    echo ">>> Python 3.12 已存在: $bin ($("$bin" --version))"
    return 0
  fi
  install_python312
  bin="$(python312_bin)"
  if ! is_python312 "$bin"; then
    echo "ERROR: 安装后仍找不到 python3.12" >&2
    ls -l /usr/bin/python3* 2>/dev/null || true
    exit 1
  fi
  echo ">>> 安装完成: $bin ($("$bin" --version))"
}

venv_python_ver() {
  "$VENV/bin/python3" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>/dev/null || echo ""
}

venv_pip_ok() {
  [[ -x "$VENV/bin/python3" ]] || return 1
  "$VENV/bin/python3" -m pip --version >/dev/null 2>&1
}

venv_ok() {
  [[ "$(venv_python_ver)" == "3.${TARGET_MINOR}" ]] && venv_pip_ok
}

bootstrap_pip() {
  local getpip="/tmp/get-pip-$$.py"
  curl -fsSL https://bootstrap.pypa.io/get-pip.py -o "$getpip"
  "$VENV/bin/python3" "$getpip"
  rm -f "$getpip"
}

create_venv() {
  local PY="$1"
  if venv_ok; then
    echo ">>> reuse $VENV (Python $(venv_python_ver), pip ok)"
    return 0
  fi
  if [[ -d "$VENV" ]]; then
    echo ">>> remove $VENV (was Python $(venv_python_ver), need 3.${TARGET_MINOR})"
    rm -rf "$VENV"
  fi

  echo ">>> creating $VENV with $PY"
  if "$PY" -m venv "$VENV" 2>/dev/null && venv_ok; then
    :
  else
    [[ -d "$VENV" ]] && rm -rf "$VENV"
    if ! "$PY" -m venv --without-pip "$VENV" 2>/dev/null; then
      echo "ERROR: venv 失败，执行: sudo apt install -y python3.12-venv" >&2
      exit 1
    fi
    bootstrap_pip
  fi

  if ! venv_ok; then
    echo "ERROR: venv 校验失败（Python 或 pip）" >&2
    exit 1
  fi
}

check_pip_env() {
  local VPY="$VENV/bin/python3"
  echo ">>> 检查 pip 环境"
  echo "    venv python: $($VPY --version)"
  echo "    venv pip:    $($VPY -m pip --version)"
  if command -v pip >/dev/null 2>&1; then
    echo "    系统 pip:    $(command -v pip) ($(pip --version 2>/dev/null || echo '?'))"
    echo "    （装包装到 venv，不要用系统 pip）"
  fi
  "$VPY" -m pip check 2>/dev/null || true
}

main() {
  [[ -f requirements.txt ]] || { echo "requirements.txt missing in $ROOT" >&2; exit 1; }

  ensure_python312
  PY="$(python312_bin)"
  [[ -x "$PY" ]] || PY="$(command -v "$PY")"

  if [[ "${INSTALL_PYTHON_ONLY:-0}" == "1" ]]; then
    echo ">>> INSTALL_PYTHON_ONLY=1，跳过 venv"
    exit 0
  fi

  create_venv "$PY"
  check_pip_env

  VPY="$VENV/bin/python3"
  PIP=("$VPY" -m pip)
  echo ">>> ${PIP[*]} install -U pip wheel setuptools"
  "${PIP[@]}" install -U pip wheel setuptools
  echo ">>> ${PIP[*]} install -r requirements.txt"
  "${PIP[@]}" install -r requirements.txt

  echo ""
  echo "OK"
  check_pip_env
  echo "Test: $VPY -c \"import py7zr, eth_account; print('ok')\""
  echo ""
  echo "相册 /t 还需系统 7z + PHP proc_open → sudo bash install_system_deps.sh（见 build/DEPLOY.md §2.4.1）"
}

main "$@"
