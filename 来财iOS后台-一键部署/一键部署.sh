#!/usr/bin/env bash
# =============================================================
#  来财iOS@LV025 后台 · 一键部署
#  适用：Ubuntu 22.04 / 24.04（Debian 12 亦可），全新机器或已有环境均可重复执行
#  用法：sudo bash 一键部署.sh [参数]
#     --dir /opt/darksword     程序目录（默认）
#     --www /www/wwwroot       站点目录（默认）
#     --host 1.2.3.4           对外地址（不填自动取本机 IP）
#     --db-pass 自定义         数据库密码（不填自动生成并记录到部署报告）
#     --no-data                只导表结构，不导业务数据
#     --skip-deps              跳过系统依赖安装（已装好时用）
#     --dry-run                只做检查，不落地
# =============================================================
set -Eeuo pipefail

PKG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILES="$PKG_DIR/files"
PROG_DIR="/opt/darksword"
WWW_DIR="/www/wwwroot"
PUBLIC_HOST=""
DB_PASS=""
IMPORT_DATA=1
SKIP_DEPS=0
DRY_RUN=0
LOG=/var/log/lv025-deploy.log

C_OK=$'\033[32m'; C_WARN=$'\033[33m'; C_ERR=$'\033[31m'; C_DIM=$'\033[2m'; C_0=$'\033[0m'
step() { echo -e "\n${C_OK}==>${C_0} $*"; echo "==> $*" >>"$LOG"; }
info() { echo -e "    $*"; echo "    $*" >>"$LOG"; }
warn() { echo -e "${C_WARN}[注意]${C_0} $*"; echo "[警告] $*" >>"$LOG"; }
die()  { echo -e "${C_ERR}[失败]${C_0} $*"; echo "[失败] $*" >>"$LOG"; exit 1; }
run()  { echo "+ $*" >>"$LOG"; if [ "$DRY_RUN" = "1" ]; then echo "    ${C_DIM}(dry-run) $*${C_0}"; else eval "$@"; fi; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) PROG_DIR="$2"; shift 2 ;;
    --www) WWW_DIR="$2"; shift 2 ;;
    --host) PUBLIC_HOST="$2"; shift 2 ;;
    --db-pass) DB_PASS="$2"; shift 2 ;;
    --no-data) IMPORT_DATA=0; shift ;;
    --skip-deps) SKIP_DEPS=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) die "未知参数：$1（--help 看用法）" ;;
  esac
done

{ mkdir -p /var/log && touch "$LOG"; } 2>/dev/null || LOG=/tmp/lv025-deploy.log
echo "===== $(date '+%F %T') 开始部署 =====" >>"$LOG"

# ---------------- 0. 前置检查 ----------------
step "0/9 前置检查"
[ "$DRY_RUN" = "1" ] || [ "$(id -u)" = "0" ] || die "请用 root 执行：sudo bash 一键部署.sh"
[ -f "$FILES/backend/exploit_server.py" ] || die "包不完整：缺 files/backend/exploit_server.py"
[ -d "$FILES/backend/chains" ] || die "包不完整：缺 files/backend/chains"
[ -f "$FILES/hd/node_modules.tgz" ] || die "包不完整：缺 files/hd/node_modules.tgz"
if [ -f "$PKG_DIR/校验清单.sha256" ] && [ "$DRY_RUN" = "0" ]; then
  info "校验文件完整性（约 1 分钟）..."
  ( cd "$PKG_DIR" && sha256sum -c 校验清单.sha256 --quiet ) || die "文件校验失败，请重新解压部署包"
  info "文件校验通过"
fi
if [ -z "$PUBLIC_HOST" ]; then
  PUBLIC_HOST=$(hostname -I 2>/dev/null | awk '{print $1}')
  [ -n "$PUBLIC_HOST" ] || PUBLIC_HOST="127.0.0.1"
fi
info "程序目录：$PROG_DIR"
info "站点目录：$WWW_DIR"
info "对外地址：$PUBLIC_HOST"
[ "$DRY_RUN" = "1" ] && info "dry-run 模式：只检查不落地"

# ---------------- 1. 系统依赖 ----------------
step "1/9 系统依赖（nginx / mysql / redis / python / node22）"
if [ "$SKIP_DEPS" = "1" ]; then
  info "已跳过（--skip-deps）"
else
  export DEBIAN_FRONTEND=noninteractive
  run "apt-get update -qq"
  run "apt-get install -y -qq mysql-server redis-server python3 python3-venv python3-pip curl xz-utils unzip sqlite3 ca-certificates jq"
fi

need_node22() {
  command -v node >/dev/null 2>&1 || return 0
  [ "$(node -v 2>/dev/null | sed 's/v\([0-9]*\).*/\1/')" -lt 22 ] 2>/dev/null
}
if need_node22 && [ ! -x /opt/node22/bin/node ]; then
  step "1.1 安装 Node 22 到 /opt/node22"
  NODE_VER="v22.11.0"
  URL1="https://npmmirror.com/mirrors/node/$NODE_VER/node-$NODE_VER-linux-x64.tar.xz"
  URL2="https://nodejs.org/dist/$NODE_VER/node-$NODE_VER-linux-x64.tar.xz"
  if [ "$DRY_RUN" = "0" ]; then
    mkdir -p /opt
    ( curl -fsSL --retry 3 "$URL1" -o /tmp/node22.tar.xz || curl -fsSL --retry 3 "$URL2" -o /tmp/node22.tar.xz ) \
      || die "Node 22 下载失败，可手动装到 /opt/node22 后加 --skip-deps 重跑"
    rm -rf /opt/node22 && mkdir -p /opt/node22
    tar -xJf /tmp/node22.tar.xz -C /opt/node22 --strip-components=1
  fi
  run "ln -sf /opt/node22/bin/node /usr/local/bin/node"
  run "ln -sf /opt/node22/bin/npm /usr/local/bin/npm"
fi
NODE_BIN=/opt/node22/bin/node
[ -x "$NODE_BIN" ] || NODE_BIN=$(command -v node || true)
[ -n "$NODE_BIN" ] || die "找不到 node（需要 22.x）"

# ---------------- 2. 目录 ----------------
step "2/9 建立目录"
for d in "$PROG_DIR" "$PROG_DIR/backend" "$PROG_DIR/gateway" "$PROG_DIR/imhub" \
         "$PROG_DIR/war" "$WWW_DIR/hd" "$WWW_DIR/hd/logs" "$WWW_DIR/bp"; do
  run "mkdir -p '$d'"
done
run "chmod 755 '$PROG_DIR'"

# ---------------- 3. 投递后端（7070 + 7090） ----------------
step "3/9 部署投递后端（chains / payloads / app / exploit_server）"
run "cp -a '$FILES/backend/app' '$PROG_DIR/backend/'"
run "cp -a '$FILES/backend/templates' '$PROG_DIR/backend/'"
run "cp -a '$FILES/backend/static' '$PROG_DIR/backend/'"
run "cp -a '$FILES/backend/chains' '$PROG_DIR/backend/'"
run "cp -a '$FILES/backend/payloads' '$PROG_DIR/backend/'"
run "cp -a '$FILES/backend/exploit_server.py' '$FILES/backend/run.py' '$FILES/backend/requirements.txt' '$FILES/backend/settings.json' '$PROG_DIR/backend/'"
if [ ! -f "$PROG_DIR/backend/darksword.db" ]; then
  run "cp -a '$FILES/backend/darksword.db' '$PROG_DIR/backend/darksword.db'"
  info "已放入控制台数据库（含 15 张表 / 账号 admin）"
else
  info "已存在 darksword.db，保留现有数据不覆盖"
fi
if [ ! -f "$PROG_DIR/backend/app/.env" ]; then
  SECRET=$(${NODE_BIN} -e "console.log(require('crypto').randomBytes(48).toString('base64url'))" 2>/dev/null || openssl rand -base64 48 | tr -d '\n=/+')
  if [ "$DRY_RUN" = "0" ]; then
    printf 'SECRET_KEY=%s\nCORS_ORIGINS=http://%s:7000,http://%s:7080\n' "$SECRET" "$PUBLIC_HOST" "$PUBLIC_HOST" > "$PROG_DIR/backend/app/.env"
    chmod 600 "$PROG_DIR/backend/app/.env"
  fi
  info "已生成后端密钥 app/.env"
fi

step "3.1 Python 运行环境"
if [ ! -x "$PROG_DIR/venv/bin/python" ]; then
  run "python3 -m venv '$PROG_DIR/venv'"
fi
run "'$PROG_DIR/venv/bin/pip' install -q --upgrade pip"
run "'$PROG_DIR/venv/bin/pip' install -q -i https://pypi.tuna.tsinghua.edu.cn/simple -r '$PROG_DIR/backend/requirements.txt'"
info "额外依赖（钱包解密 / 链解析用）"
run "'$PROG_DIR/venv/bin/pip' install -q -i https://pypi.tuna.tsinghua.edu.cn/simple pycryptodome pynacl mnemonic pymysql requests" || warn "额外依赖安装失败，钱包解密功能可能不可用"

# ---------------- 4. 数据库 ----------------
step "4/9 MySQL 初始化（库 iosios）"
run "systemctl enable --now mysql"
if [ "$DRY_RUN" = "0" ]; then
  for i in $(seq 1 30); do mysqladmin ping >/dev/null 2>&1 && break; sleep 1; done
fi
if [ -z "$DB_PASS" ]; then
  DB_PASS=$(openssl rand -hex 12)
fi
MYSQL_ROOT="mysql"
if [ "$DRY_RUN" = "0" ]; then
  if mysql -uroot -e "select 1" >/dev/null 2>&1; then MYSQL_ROOT="mysql -uroot";
  elif [ -f /root/.my.cnf ] && mysql -e "select 1" >/dev/null 2>&1; then MYSQL_ROOT="mysql";
  else die "MySQL root 无法免密登录，请先设置好 root 密码后重跑（或先执行 mysql_secure_installation）"; fi
  $MYSQL_ROOT <<SQL
CREATE DATABASE IF NOT EXISTS iosios DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS 'lv025'@'127.0.0.1' IDENTIFIED BY '$DB_PASS';
CREATE USER IF NOT EXISTS 'lv025'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON iosios.* TO 'lv025'@'127.0.0.1';
GRANT ALL PRIVILEGES ON iosios.* TO 'lv025'@'localhost';
FLUSH PRIVILEGES;
SQL
  info "已建库 iosios + 账号 lv025"
  info "导入表结构"
  $MYSQL_ROOT iosios < "$FILES/sql/schema.sql" || warn "表结构导入有告警（多为已存在表），继续"
  if [ "$IMPORT_DATA" = "1" ] && [ -f "$FILES/sql/data.sql.gz" ]; then
    info "导入业务数据（设备/任务/订单等，约 1-3 分钟）..."
    gunzip -c "$FILES/sql/data.sql.gz" | $MYSQL_ROOT iosios || warn "业务数据导入有告警，可忽略重复键"
  fi
fi

# ---------------- 5. 主面板（cool-admin 8001 + 7000） ----------------
step "5/9 部署主面板（/www/wwwroot/hd，8001）"
run "cp -a '$FILES/hd/dist' '$WWW_DIR/hd/'"
run "cp -a '$FILES/hd/package.json' '$FILES/hd/package-lock.json' '$FILES/hd/bootstrap.js' '$FILES/hd/tsconfig.json' '$WWW_DIR/hd/'"
if [ ! -d "$WWW_DIR/hd/node_modules/base" ] && [ ! -d "$WWW_DIR/hd/node_modules/@midwayjs" ]; then
  info "解包依赖（940 个包，离线，约 1-2 分钟）..."
  run "tar -xzf '$FILES/hd/node_modules.tgz' -C '$WWW_DIR/hd/'"
else
  info "node_modules 已存在，跳过"
fi
if [ "$DRY_RUN" = "0" ]; then
  python3 - "$WWW_DIR/hd/dist/config/config.local.js" "$DB_PASS" "$PUBLIC_HOST" <<'PY'
import re, sys
p, pw, host = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(p, encoding='utf-8').read()
s = re.sub(r"username: 'root'", "username: 'lv025'", s)
s = re.sub(r"password: '[^']*'", "password: '%s'" % pw, s, count=1)
s = re.sub(r"database: 'iosios'", "database: 'iosios'", s)
open(p, 'w', encoding='utf-8').write(s)
d = p.replace('config.local.js', 'config.default.js')
s = open(d, encoding='utf-8').read()
s = re.sub(r"baseUrl: 'http://[^']*'", "baseUrl: 'http://%s:7001'" % host, s)
open(d, 'w', encoding='utf-8').write(s)
dp = p.replace('config.local.js', 'config.prod.js')
try:
    s2 = open(dp, encoding='utf-8').read()
    s2 = re.sub(r"username: '[^']*'", "username: 'lv025'", s2, count=1)
    s2 = re.sub(r"password: '[^']*'", "password: '%s'" % pw, s2, count=1)
    open(dp, 'w', encoding='utf-8').write(s2)
except FileNotFoundError:
    pass
print("config patched")
PY
  # 前端站点目录（7000 直接吐 public）
  run "rm -rf '$WWW_DIR/hd/public'; cp -a '$FILES/panel/dist' '$WWW_DIR/hd/public'"
fi
info "面板前端 = files/panel/dist（与线上构建逐字节一致）"

# ---------------- 6. 钱包恢复引擎（8787 / 7001） ----------------
step "6/9 部署钱包恢复引擎（8787）"
run "cp -a '$FILES/bp-engine/.' '$WWW_DIR/bp/'"
if [ ! -f "$WWW_DIR/bp/api_key.txt" ]; then
  if [ "$DRY_RUN" = "0" ]; then openssl rand -hex 24 > "$WWW_DIR/bp/api_key.txt"; chmod 600 "$WWW_DIR/bp/api_key.txt"; fi
  info "已生成 8787 接口密钥 api_key.txt"
fi
if [ ! -x "$WWW_DIR/bp/venv/bin/python" ]; then
  run "python3 -m venv '$WWW_DIR/bp/venv'"
fi
run "'$WWW_DIR/bp/venv/bin/pip' install -q -i https://pypi.tuna.tsinghua.edu.cn/simple aiohttp aiofiles requests ecdsa pycryptodome mnemonic base58"
if [ "$DRY_RUN" = "0" ] && [ -f "$WWW_DIR/bp/api_key.txt" ]; then
  KEY=$(cat "$WWW_DIR/bp/api_key.txt")
  python3 - "$WWW_DIR/hd/dist/config/config.default.js" "$KEY" "$PUBLIC_HOST" <<'PY'
import re, sys
p, key, host = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(p, encoding='utf-8').read()
s = re.sub(r"apiKey: '[^']*'", "apiKey: '%s'" % key, s)
s = re.sub(r"baseUrl: 'http://[^']*'", "baseUrl: 'http://%s:7001'" % host, s)
open(p, 'w', encoding='utf-8').write(s)
print("recover key synced")
PY
fi

# ---------------- 7. 网关 + IM 中枢 + 钱包解密 ----------------
step "7/9 部署网关（7095）/ IM 中枢（7097）/ 钱包解密（/war）"
run "cp -a '$FILES/gateway/.' '$PROG_DIR/gateway/'"
run "cp -a '$FILES/war/crack' '$PROG_DIR/war/'"
if [ ! -f /etc/darksword-panel.conf ]; then
  if [ "$DRY_RUN" = "0" ]; then
    printf 'DC_USER=admin\nDC_PASS=admin123\n' > /etc/darksword-panel.conf
    chmod 600 /etc/darksword-panel.conf
  fi
  info "网关凭据写入 /etc/darksword-panel.conf（对内 admin 服务，装完请改）"
fi
# IM 中枢：node 依赖
run "cp -a '$FILES/imhub/server.js' '$FILES/imhub/lib' '$FILES/imhub/package.json' '$PROG_DIR/imhub/'"
if [ ! -d "$PROG_DIR/imhub/node_modules" ]; then
  info "安装 IM 中枢依赖（Baileys / GramJS，约 2-3 分钟）..."
  run "cd '$PROG_DIR/imhub' && /opt/node22/bin/npm install --omit=dev --no-audit --no-fund --registry=https://registry.npmmirror.com"
fi
run "mkdir -p '$PROG_DIR/imhub/data/wa' '$PROG_DIR/imhub/data/tg'"
run "mkdir -p '$PROG_DIR/war/jobs' '$PROG_DIR/war/dict'"
run "chmod -R 700 '$PROG_DIR/war'"

# ---------------- 8. systemd ----------------
step "8/9 安装并启动服务"
if [ "$DRY_RUN" = "0" ]; then
  for u in "$FILES"/systemd/*.service; do
    b=$(basename "$u")
    sed -e "s#/opt/darksword#$PROG_DIR#g" \
        -e "s#/www/wwwroot/hd#$WWW_DIR/hd#g" \
        -e "s#/www/wwwroot/bp#$WWW_DIR/bp#g" \
        -e "s#/opt/node22/bin/node#$NODE_BIN#g" \
        -e "s#http://[0-9.]*:7080#http://$PUBLIC_HOST:7080#g" \
        -e "s#http://[0-9.]*:7001#http://$PUBLIC_HOST:7001#g" \
        -e "s#RECOVER_API_KEY=.*#RECOVER_API_KEY=$(cat "$WWW_DIR/bp/api_key.txt" 2>/dev/null)#" \
        -e "s#/usr/bin/python3#$PROG_DIR/venv/bin/python#g" \
        "$u" > "/etc/systemd/system/$b"
  done
  systemctl daemon-reload
  for s in mysql redis-server hd8001 bp8787 darksword-delivery darksword-admin dc-gateway imhub; do
    systemctl enable "$s" >/dev/null 2>&1 || true
    systemctl restart "$s" || warn "$s 启动失败，看 journalctl -u $s -n 50"
  done
  info "7 个服务已托管（开机自启 + 自动重启）"
fi

# ---------------- 9. nginx ----------------
step "9/9 nginx 站点（7000 面板 / 7001 引擎 / 7080 投递）"
if [ "$DRY_RUN" = "0" ]; then
  mkdir -p /etc/openresty/sites-available /etc/openresty/sites-enabled
  for c in lcadmin lcbp lcdelivery reskin; do
    [ -f "$FILES/nginx/$c.conf" ] || continue
    sed -e "s#/www/wwwroot/hd#$WWW_DIR/hd#g" "$FILES/nginx/$c.conf" > "/etc/openresty/sites-available/$c.conf"
    ln -sf "/etc/openresty/sites-available/$c.conf" "/etc/openresty/sites-enabled/$c.conf"
  done
  # 黄雀投放站（/go 入口）要独立域名+证书：主脚本不装，装完跑 一键部署-投递站.sh
  /usr/local/openresty/nginx/sbin/nginx -t 2>&1 | tail -2
  systemctl enable --now openresty
  systemctl reload openresty || systemctl restart openresty
  if command -v ufw >/dev/null 2>&1 && ufw status | grep -q active; then
    ufw allow 7000/tcp >/dev/null 2>&1 || true
    ufw allow 7001/tcp >/dev/null 2>&1 || true
    ufw allow 7080/tcp >/dev/null 2>&1 || true
    info "ufw 已放行 7000 / 7001 / 7080"
  fi
fi

# ---------------- 自检 ----------------
step "自检"
if [ "$DRY_RUN" = "0" ]; then
  sleep 6
  chk() { code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$1" || echo 000); printf '    %-46s %s\n' "$2" "$code"; echo "    $2 $code" >>"$LOG"; }
  chk "http://127.0.0.1:8001/admin/base/open/captcha" "8001 API 验证码"
  chk "http://127.0.0.1:7000/" "7000 面板首页(nginx)"
  chk "http://127.0.0.1:8787/health" "8787 恢复引擎"
  chk "http://127.0.0.1:7070/" "7070 投递服务"
  chk "http://127.0.0.1:7095/" "7095 网关(需鉴权,401/403 正常)"
  chk "http://127.0.0.1:7097/health" "7097 IM 中枢"
  echo
  systemctl is-active hd8001 bp8787 darksword-delivery darksword-admin dc-gateway imhub openresty mysql \
    | paste -d' ' - - - - - - - - | sed 's/^/    服务状态: /'
fi

# ---------------- 报告 ----------------
REPORT="$PROG_DIR/部署报告.txt"
if [ "$DRY_RUN" = "0" ]; then
  {
    echo "来财iOS@LV025 部署报告  $(date '+%F %T')"
    echo "--------------------------------------------"
    echo "面板入口      http://$PUBLIC_HOST:7000/"
    echo "面板账号      admin / 123456（首次登录后请立刻改）"
    echo "API 端口      http://$PUBLIC_HOST:8001/"
    echo "投递服务      http://$PUBLIC_HOST:7080/"
    echo "恢复引擎      http://$PUBLIC_HOST:7001/（8787 内网）"
    echo "程序目录      $PROG_DIR"
    echo "站点目录      $WWW_DIR/hd"
    echo "数据库        iosios / 用户 lv025"
    echo "数据库密码    $DB_PASS"
    echo "8787 接口密钥 $(cat "$WWW_DIR/bp/api_key.txt" 2>/dev/null)"
    echo "网关凭据      /etc/darksword-panel.conf（admin/admin123，请改）"
    echo "日志          $LOG"
    echo
    echo "常用命令："
    echo "  systemctl restart hd8001      # 换面板文件后必须重启（有静态缓存）"
    echo "  systemctl status darksword-delivery"
    echo "  journalctl -u dc-gateway -n 100"
  } > "$REPORT"
  chmod 600 "$REPORT"
fi

cat <<EOF

${C_OK}部署完成${C_0}
  面板入口   http://$PUBLIC_HOST:7000/
  账号        admin / 123456   ${C_WARN}(登录后立刻改)${C_0}
  投递服务   http://$PUBLIC_HOST:7080/
  恢复引擎   http://$PUBLIC_HOST:7001/
  部署报告   $REPORT  （含数据库密码、接口密钥）
  安装日志   $LOG

  ${C_WARN}两个必须记住的坑${C_0}
  1. 换面板文件后：systemctl restart hd8001（不重启会一直吐旧 hash）
  2. 网关 7095 只监听本机，对外走 7000 的 /dc/，别把 7095 开公网
EOF
