#!/usr/bin/env bash
# =============================================================
#  黄雀投放站 / C2 合并站（/go 设备入口）· 一键部署
#  说明：这台站必须挂在域名 + HTTPS 上跑，脚本会按本机 IP 自动算一个
#        免注册域名（<前缀>.<IP 连字符>.sslip.io），并申请真证书。
#  用法：sudo bash 一键部署-投递站.sh [--dir /opt/darksword] [--domain 你的域名] [--no-cert]
#    --domain   用自己的域名（需已解析到本机）
#    --no-cert  不申请证书，先起 80（调试用）
# =============================================================
set -Eeuo pipefail
PKG_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILES="$PKG_DIR/files"
PROG_DIR="/opt/darksword"
DOMAIN=""
NO_CERT=0
LOG=/var/log/lv025-site-deploy.log

C_OK=$'\033[32m'; C_WARN=$'\033[33m'; C_ERR=$'\033[31m'; C_0=$'\033[0m'
step(){ echo -e "\n${C_OK}==>${C_0} $*"; echo "==> $*" >>"$LOG"; }
info(){ echo "    $*"; echo "    $*" >>"$LOG"; }
warn(){ echo -e "${C_WARN}[注意]${C_0} $*"; echo "[警告] $*" >>"$LOG"; }
die(){ echo -e "${C_ERR}[失败]${C_0} $*"; echo "[失败] $*" >>"$LOG"; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dir) PROG_DIR="$2"; shift 2;;
    --domain) DOMAIN="$2"; shift 2;;
    --no-cert) NO_CERT=1; shift;;
    -h|--help) sed -n '2,12p' "$0"; exit 0;;
    *) die "未知参数 $1";;
  esac
done
{ mkdir -p /var/log && touch "$LOG"; } 2>/dev/null || LOG=/tmp/lv025-site-deploy.log
echo "===== $(date '+%F %T') 投放站部署 =====" >>"$LOG"

[ "$(id -u)" = "0" ] || die "请用 root 执行"
[ -d "$FILES/nw-c2" ] || die "包不完整：缺 files/nw-c2"

IP=$(hostname -I | awk '{print $1}')
if [ -z "$DOMAIN" ]; then
  DASHED=$(echo "$IP" | tr '.' '-')
  DOMAIN="go.$DASHED.sslip.io"
  info "未指定域名，按本机 IP 自动使用：$DOMAIN（sslip.io 泛解析，免注册）"
fi

step "1/6 依赖（php-fpm / certbot）"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq php-fpm php-mysql php-curl php-mbstring php-xml certbot python3-certbot
PHP_SOCK=$(ls /run/php/php*-fpm.sock 2>/dev/null | head -1)
[ -n "$PHP_SOCK" ] || die "没找到 php-fpm socket，PHP 没装上"
info "php-fpm socket：$PHP_SOCK"

step "2/6 铺站点文件到 $PROG_DIR/nw-c2"
mkdir -p "$PROG_DIR"
rm -rf "$PROG_DIR/nw-c2.new"; cp -a "$FILES/nw-c2" "$PROG_DIR/nw-c2.new"
if [ -d "$PROG_DIR/nw-c2" ]; then
  mv "$PROG_DIR/nw-c2" "$PROG_DIR/nw-c2.bak-$(date +%H%M%S)"
  warn "旧的 nw-c2 已备份为 nw-c2.bak-时间"
fi
mv "$PROG_DIR/nw-c2.new" "$PROG_DIR/nw-c2"
chown -R www-data:www-data "$PROG_DIR/nw-c2/server/data" 2>/dev/null || true
chmod -R 755 "$PROG_DIR/nw-c2"

step "3/6 写入域名与密钥（deploy_secrets.php）"
python3 - "$PROG_DIR/nw-c2/deploy_secrets.php" "$DOMAIN" <<'PY'
import re, sys
p, dom = sys.argv[1], sys.argv[2]
s = open(p, encoding='utf-8').read()
s = re.sub(r"'c2_domain' => '[^']*'", "'c2_domain' => '%s'" % dom, s)
s = re.sub(r"'delivery_domain' => '[^']*'", "'delivery_domain' => 'https://%s'" % dom, s)
open(p, 'w', encoding='utf-8').write(s)
print("deploy_secrets 已指向", dom)
PY

step "4/6 nginx 站点（80 + 443）"
python3 - "$FILES/nginx/nwc2.conf" "/etc/openresty/sites-available/nwc2.conf" "$DOMAIN" "$PROG_DIR" "$PHP_SOCK" <<'PY'
import re, sys
src, dst, dom, prog, sock = sys.argv[1:6]
s = open(src, encoding='utf-8').read()
s = re.sub(r"server_name [^;]+;", "server_name %s;" % dom, s)
s = s.replace("/www/nw-c2", prog + "/nw-c2")
s = s.replace("/etc/letsencrypt/live/nw7f3.134-122-191-134.sslip.io", "/etc/letsencrypt/live/" + dom)
if "fastcgi_pass" not in s:
    s = s.replace("location ~ \\.php$ {", "location ~ \\.php$ {\n        fastcgi_pass unix:%s;" % sock) if "location ~ \\.php$ {" in s else s
s = re.sub(r"fastcgi_pass unix:[^;]+;", "fastcgi_pass unix:%s;" % sock, s)
open(dst, 'w', encoding='utf-8').write(s)
print("nginx 配置已生成:", dst)
PY
ln -sf /etc/openresty/sites-available/nwc2.conf /etc/openresty/sites-enabled/nwc2.conf

step "5/6 申请证书"
if [ "$NO_CERT" = "1" ]; then
  warn "按 --no-cert 跳过证书；443 段会因缺证书导致 /usr/local/openresty/nginx/sbin/nginx -t 失败，脚本暂时只启用 80 段"
  sed -i 's/^\(\s*listen 443\)/#\1/; s/^\(\s*listen \[::\]:443\)/#\1/' /etc/openresty/sites-available/nwc2.conf
else
  if [ -d "/etc/letsencrypt/live/$DOMAIN" ]; then
    info "证书已存在，跳过申请"
  else
    certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMAIN" --register-unsafely-without-email --agree-tos --non-interactive \
      || die "证书申请失败：确认 $DOMAIN 已解析到 $IP，且 80 端口对外可达"
  fi
fi
/usr/local/openresty/nginx/sbin/nginx -t || die "nginx 配置未通过，看上面报错"
systemctl reload openresty

step "6/6 自检"
sleep 2
chk(){ code=$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "$1" || echo 000); printf '    %-52s %s\n' "$1" "$code"; }
chk "http://127.0.0.1/go"
chk "http://127.0.0.1/channel/L.A.OJ/weifile/weifile.html"
if [ "$NO_CERT" = "0" ]; then
  chk "https://$DOMAIN/go"
  chk "https://$DOMAIN/channel/L.A.OJ/details/a1lib.js"
fi

cat <<EOF

${C_OK}投放站部署完成${C_0}
  设备侧入口（填这个）
      https://$DOMAIN/go
  备用（若用了自动域名，另一个等价写法）
      https://go.$(echo "$DOMAIN" | cut -d. -f2-)

  站根目录   $PROG_DIR/nw-c2/server
  域名/密钥  $PROG_DIR/nw-c2/deploy_secrets.php
  换域名     改 deploy_secrets.php 两处 + nginx server_name → 重签证书 → reload
  日志       $LOG
EOF
