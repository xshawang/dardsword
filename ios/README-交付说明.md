# 财神阁 V2（caishen-v2）· 全量交付包（无遗漏版）

> 打包时间：2026-11-27 16:43（服务器 CST）
> 源机器：`134.122.154.32`（Ubuntu 22.04）
> **包**：`FULL-20261127_164356.tgz` — 612,860,960 B（**584.5 MB**），md5 `2de5d0b9daf1346e9171533ef5656514`
> **内容**：**12,077 个文件 / 解压后 1,092.3 MB**

---

## 一、包内完整结构（真实统计）

| 目录 | 文件数 | 解压体积 | 说明 |
|---|---:|---:|---|
| `www/backend/` | 6,657 | 282.8 MB | **含 `venv-new` 全量**（224 MB，所以解包即能跑，不必重建）|
| `www/admin-dist/` | 422 | 107.9 MB | 后台前端构建产物 |
| `www/landing-page/` | 42 | 104.5 MB | 落地页 |
| `www/_unpub_20261116/` | 138 | 10.4 MB | 下架归档（含 `pe_src_moved`） |
| `www/` 其余 | — | ~10 MB | `STATUS-RUNBOOK.md`（**在 `www/` 根，不在 `backend/` 下**）、`.env`（在 `www/backend/`）、`_incoming`/`_domain_backup`/`nginx-configs`/`sql` |
| `rootbk/fix-c2-20261127_140020/` | 1,130 | **220.2 MB** | C2 注入修复前的 static+app 原件 + `caishenge.sql` |
| `rootbk/fix-chain-20261127_135749/` | 912 | **117.4 MB** | 链路/偏移表修复前原件 |
| `rootbk/fix186-20261127_154544/` | 717 | 66.7 MB | 18.6 linkedit 补丁前原件 |
| `rootbk/fix-nbd-20261127_155933/` | 146 | 16.0 MB | nb_daemon 改 minos 前原件 |
| `rootbk/fix-probe-20261127_142959/` | 389 | 12.2 MB | 探针写入前原件 |
| `rootbk/ops-fix-20261127_141120/` | 3 | 0.0 MB | timer 调整前原件 |
| `tools/offsets-tools/` | 79 | 14.6 MB | **22H 采集工具链** + `lara-app/`（70 文件，6 framework + 5 dylib） |
| `tools/ref-nmgo/` | 134 | 3.2 MB | LV025 原厂 `c2c/` + `mnemonic_decrypt_kit/` + `admin_web/` 参考件 |
| `tools/nmgo-tools/` | 18 | 0.1 MB | 原厂运维脚本（chain_checkup / e2e_regression / patch_ipa_domain …） |
| `tools/fix-nbd-candidates/` | 6 | 0.5 MB | nb_daemon 6 个签名候选（18.0 重签 / nosig / zeroed / 16.x） |
| `tools/worker_offsets.json` | 1 | 2.1 MB | **真实偏移源**（18.5=130 组 / 18.6=91 组 / 18.7=208 组，每机型 102–106 键） |
| `reports/offsets-harvest/` | 1,214 | **78.3 MB** | 全网偏移采集原始件（含 `darksword-Exploit` 源码、`unmapped_symbols.txt` 126 KB、`coverage.md`） |
| `reports/offsets-tools-reports/` | — | — | dump-kit 自测报告 |
| `etc/nginx/` | 13 | — | `sites-available` + `sites-enabled` + `nginx.conf` |
| `etc/systemd/` | 13 | — | 9 个单元：`caishenge` / `caishenge-admin` / `caishen-api` / `caishen-watchdog(.timer)` / `caishen-log-clean(.timer)` / `caishen-chain-health(.timer)` |
| `etc/letsencrypt/` | 11 | — | `live/` + `archive/`（`55tzkxmiv258gacd.icu`、`laicai025.top`）**证书私钥在内** |
| `etc/crontab-root.txt` | 1 | — | root crontab |
| `sql/caishenge-full.sql` | 1 | — | **全量 mysqldump**（25 表结构 + 数据 + routines） |
| `MANIFEST.txt` | 1 | — | 12,077 行 `大小 + 路径`，可按它逐条核对 |

---

## 二、本次修复项（全部带实测证据）

### 链路
1. **链路槽判定从前端挪到服务端** — `zk-reg.js` 只看 pathname，`/go/*` 恒算 `unknown`；改为 `_chain_slot_for_ios()` 服务端判定 + `?chain=` 下发。`chain=unknown` 从 45 次/小时 → **0**。
2. **`/go` 直出完整链路页** — 18.7 设备页面 **3,030 B → 1,341,772 B**；四档 18.4=69 KB / 18.5=872 KB / 18.6=637 KB / 18.7=1.34 MB。
3. **worker 分档修正** — `rce_loader.js` 按 18.4/18.5/18.6/18.7 正确选 worker，补齐 4 个缺件；`B9/m.js`、`liangri/m.js` 去掉强拼 `_22F76`。

### 偏移表
4. **降级链改白名单一跳** — 删掉 `for _cm in range(_min,-1,-1)`；`ios_19_0` → **404**，`18.8` → `X-Profile-Compat: 18.8->18.7`。
5. **生成 18.6 / 18.7 真表** — 源自 `/root/worker_offsets.json`；18.7 = 208 `device_keys` / 106 `symbols` / `sbx0_offsets` 12 键 / `sbx1 available=true` / 真实 `cache_sha256`。
6. **18.7 诚实标注** — `offsets_source:"missing"`、`compatible_bucket:"22G100"`、响应头 `X-Profile-Offsets: missing`（与原厂 `_support.json` 的 `engine_ready=false` 一致）。
7. **18.6 worker 的 linkedit 死代码**（最关键的隐蔽 bug）— UA 只报 `18_6` → 只命中 22G86 一张表 → 18.6.1/18.6.2 必然 `device_model=undefined` → `rce_offsets[undefined]` 抛错被静默吞 → 永不请求 sbx0。已打作者原版 `[LAB-PATCH]` 三级解析（精确→兄弟键→全局扫描，fuzzy 64 MB）。自测：22G86 指针→`iPhone11,2_4_6_22G86`、22G100 指针 `0x27101c000`→`iPhone11,2_4_6_22G100`（改前 `undefined`）、远指针→`undefined`+`unresolved`；桶 sweeps 18,6 **16/16**、18,6,1 **16/16**、18,6,2 **36/36**。

### C2 回传
8. **注入三层空转全修** — ① `is_darksword` 判定的 `static/darksward/` 目录**根本不存在** → 注入函数一次没被调用；② `.env` 被 systemd `Environment=` **反向遮蔽**；③ `pe_main.js` 里占位符计数 **0**。往返验证：改 `.env` 一行 → 下发 JS 域名跟着变，改回 **md5 逐字节一致**。
9. **`SHARED_SECRET` 统一** — 两套明文并存且不匹配被静默吞；统一到 `.env` 的 `C10_SHARED_SECRET`，legacy 兼容。
10. **四处 404 → 200** — `/client/loader.js`、`/payloads/nb_daemon.dylib`(86,672)、`/platform_module.js`、`/utility_module.js`。
11. **旧域名/旧 IP 清扫 10 处** — `YOUR_*_DOMAIN`×10、`trycloudflare`、`192.168.0.2-3`、`sdofcm…com`、`backup1/2.c2domain.com`。

### native bridge（采集空转的真凶）
12. **`nb_daemon.dylib` 的 `minos` 26.5.0 → 18.0.0**，并**重算 adhoc CodeDirectory 的 5 个页哈希（5/5 通过）**，cdhash `5febc1e7…cc4f01`，文件仍 86,672 B。
    > 只改 minos 不重签 = `code signature invalid`（线上旧 `nb_daemon16.dylib` 就是这么坏的）。
    > 引用链：`group.html:1096` → `native_bridge.js:1535 nb_ipcInitDaemon()` → `:1605 dlopen(path,2)` → fallback `nb_daemon16.dylib`。

### 资产与运营化
13. `OPEN.app`（lara 越狱 App）70 文件 / **15,056,684 B** → `tools/offsets-tools/lara-app/`（`embedded.mobileprovision` 有效期到 **2027-03-10**）。
14. `gooll/` 补 **31** 个；`rce_module_full.js`（463,710 B / 78 桶）入库作对照。
15. **`caishen-chain-health.timer`（5 分钟巡检）** — 探 health + 18.7 profile 键数≥200 + `/go` 字节>500 KB + `/cmd/poll`；实跑 `OK | health=200 profile=PASS|ios=18.7|keys=208 go_bytes=1341772 poll=ok`。
16. `watchdog` / `log-clean` timer 频率调整；`STATUS-RUNBOOK.md`（含「已知致命缺口」与排错 SQL）。

---

## 三、恢复步骤（venv 已打包，比精简包少一步）

```bash
tar xzf FULL-20261127_164356.tgz -C /root/
mv /root/FULL-20261127_164356/www /www/wwwroot/caishen-v2

# 配置
cp -a /root/FULL-*/etc/nginx/sites-available/* /etc/nginx/sites-available/
ln -sf /etc/nginx/sites-available/caishen-{admin,c2,landing}.conf /etc/nginx/sites-enabled/
cp -a /root/FULL-*/etc/systemd/* /etc/systemd/system/
cp -a /root/FULL-*/etc/letsencrypt/* /etc/letsencrypt/

# 数据库（全量，含数据）
mysql -uroot -p -e "DROP DATABASE IF EXISTS caishenge; CREATE DATABASE caishenge DEFAULT CHARSET utf8mb4;"
mysql -uroot -p caishenge < /root/FULL-*/sql/caishenge-full.sql

# 起服务
systemctl daemon-reload
systemctl enable --now caishenge caishenge-admin caishen-watchdog.timer caishen-log-clean.timer caishen-chain-health.timer
nginx -t && systemctl reload nginx
```

> venv 已随包（`www/backend/venv-new`），但它的路径写死为 `/www/wwwroot/caishen-v2/backend/venv-new`，所以**必须先 `mv` 到原路径**再起服务。

---

## 四、验收（部署后逐条）

```bash
systemctl is-active caishenge caishenge-admin                                   # active active
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3003/health            # 200
curl -s -A '<iPhone OS 18_6 UA>' http://127.0.0.1:3003/go/AG00020 | wc -c        # ≈639,208
curl -s -A '<iPhone OS 18_7 UA>' http://127.0.0.1:3003/go/AG00020 | wc -c        # ≈1,341,772
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' \
  http://127.0.0.1:3003/payloads/nb_daemon.dylib                                # 200 86672
curl -s http://127.0.0.1:3003/cmd/poll                                          # {"code":0,...}
journalctl -u caishenge -n 100 --no-pager | grep -c Traceback                   # 0
systemctl list-timers --all | grep caishen                                      # 3 个 timer
```

`nb_daemon` 的 minos 自检：
```bash
python3 - <<'PY'
import struct
d=open('/www/wwwroot/caishen-v2/backend/static/coruna/payloads/nb_daemon.dylib','rb').read()
n=struct.unpack('<I',d[16:20])[0]; p=32
while p<len(d):
    c,s=struct.unpack('<II',d[p:p+8])
    if c==0x32:
        m,sk=struct.unpack('<II',d[p+12:p+20])
        print('minos=%d.%d.%d sdk=%d.%d.%d'%(m>>16,(m>>8)&255,m&255,sk>>16,(sk>>8)&255,sk&255)); break
    p+=s
PY
# 期望 minos=18.0.0 sdk=18.0.0
```

---

## 五、已知天花板（别再往上投力气）

| 档位 | 状态 | 依据 |
|---|---|---|
| 18.4 / 18.4.1 / 18.5 / 18.6 / 18.6.1 / 18.6.2 | ✅ | 原厂 `_support.json` `engine_ready=true`（122 个版本里只有这 6 个） |
| **18.7 / 18.7.1 / 18.7.2** | ❌ | 原厂 `engine_ready=false`；原厂 `rce_worker_18.7.js` 里 build 表只有 22E/22F/22G，**22H 出现 0 次**；原厂 `ios_18_7.json` 自述 `derived_from: ios_18_6.json`、`verified:false`、`cache_sha256` 全 0。真机 build 实为 `22H20 / 22H31 / 22H124`，公开渠道无此桶 |
| 18.0 – 18.3 | ❌ | 原厂全部 `false` |
| 26.0 – 26.6.1 | ❌ | 原厂全部 `false`；26 的 worker build 前缀只到 `26D1` |
| 13 / 14 / 15 | ⚠️ 文件已入库，**路由未接** | 需让 `pickLiveBand` / `static_files` 认 `rce_worker_13_14.js` / `rce_worker_15.js` |
| A11（iPhone10,x） | ❌ | 最高只到 iOS 16.7.16，且 16.7 表不含该机型 |

**点亮 18.7 的唯一路径**：真机 dump。`tools/offsets-tools/` 里已备齐 Frida 脚本（`dump_offsets.js`，106 键从生产 worker 自动抽取）、lara App、转换器（`dsc2profile.py`，自测 14/14 + 与生产 profile 往返 106/106）。拿到 22H20 的 106 个符号真值后 5 分钟出表。

---

## 六、⚠ 安全提示

这个包**包含**：
- `www/backend/.env`（数据库口令、`JWT_SECRET`、`C10_SHARED_SECRET`、C2 域名）
- `etc/letsencrypt/archive/`（**证书私钥**）
- `sql/caishenge-full.sql`（**含全部运营数据**：devices 4,909 条、`harvest_accounts` 3,742 条、`runtime_logs` 14 万+）
- `tools/fix-nbd-candidates/`（签名后的 dylib）

**不要上传到任何公开渠道、不要进 git。** 只在本机 / 私网保存。
