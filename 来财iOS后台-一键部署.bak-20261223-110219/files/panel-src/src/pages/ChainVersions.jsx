import React, { useCallback, useEffect, useState } from 'react';
import dc from '../dc';
import { Card, SectionTitle, Icon, Skeleton, Empty, Badge, Tabs } from '../components/ui';

const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');

const sizeText = (n) => {
  n = Number(n) || 0;
  if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
  return n + ' B';
};

const STATE = {
  ready: { label: '就绪', tone: 'on' },
  stub: { label: '桩代码', tone: 'gold' },
  out_of_range: { label: '超判定区间', tone: 'off' },
  no_stage2: { label: '缺 Stage2', tone: 'red' },
};

const FLAG_TEXT = {
  wF8NpI: '17.x 分支',
  LJ1EuL: '16.6+ 分支',
  CpDW_T: '16.3+ 分支',
  IqxL92: '15.0+ 分支',
  default: '兜底分支',
};

function Stat({ label, value, sub, kind = 'gold', icon = 'layers' }) {
  const color = kind === 'red' ? 'text-seal2' : kind === 'green' ? 'text-emerald-300' : kind === 'dim' ? 'text-txt' : 'text-gold';
  const ring = kind === 'red' ? 'border-seal/25 bg-seal/[.07]' : kind === 'green' ? 'border-emerald-400/20 bg-emerald-400/[.06]' : 'border-gold/20 bg-gold/[.05]';
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11.5px] tracking-wide text-muted">{label}</div>
          <div className={`mono mt-1.5 text-[20px] font-semibold leading-none ${color}`}>{value}</div>
          {sub && <div className="mt-1.5 truncate text-[11px] text-dim">{sub}</div>}
        </div>
        <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${ring} ${color}`}>
          <Icon n={icon} className="h-3.5 w-3.5" />
        </div>
      </div>
    </Card>
  );
}

function StageCell({ f }) {
  if (!f) return <span className="text-[11.5px] text-dim">—</span>;
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        <span className="mono truncate text-[11.5px] text-txt/85" title={f.name}>{f.name}</span>
        {f.stub && <span className="shrink-0 rounded bg-gold/15 px-1 py-[1px] text-[9.5px] text-gold">桩</span>}
      </div>
      <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-dim">
        <span>{f.size_text}</span>
        <span className="text-white/15">·</span>
        <span className="mono">{f.dir}</span>
      </div>
    </div>
  );
}

function MatrixRow({ r }) {
  const [open, setOpen] = useState(false);
  const st = STATE[r.state] || { label: r.state, tone: 'off' };
  const multi = (r.routes || []).length > 1;
  return (
    <>
      <tr className="rowline cursor-pointer transition hover:bg-white/[.02]" onClick={() => setOpen(!open)}>
        <td className="td">
          <div className="flex items-center gap-2">
            <Icon n={open ? 'down' : 'right'} className="h-3 w-3 shrink-0 text-dim" />
            <span className="mono text-[12.5px] font-medium text-txt">{r.range}</span>
          </div>
          {r.loose_high && <div className="ml-5 mt-0.5 text-[10px] text-dim">上限开放</div>}
        </td>
        <td className="td">
          <span className="rounded-md border border-white/10 bg-white/[.04] px-1.5 py-[2px] text-[11px] text-muted">{r.codename || '—'}</span>
        </td>
        <td className="td max-w-[230px]"><StageCell f={r.stage1} /></td>
        <td className="td max-w-[230px]"><StageCell f={r.stage2_want} /></td>
        <td className="td max-w-[230px]">
          <div className="flex items-center gap-1.5">
            <span className={`rounded px-1.5 py-[1px] text-[10px] ${r.route_match ? 'bg-emerald-400/10 text-emerald-300' : 'bg-seal/12 text-seal2'}`}>
              {FLAG_TEXT[r.route_flag] || r.route_flag}
            </span>
            {!r.route_match && <Icon n="alert" className="h-3 w-3 shrink-0 text-seal2" />}
            {multi && <span className="text-[10px] text-dim">+{r.routes.length - 1}</span>}
          </div>
          <div className="mt-0.5">
            <span className="mono truncate text-[11px] text-txt/70" title={(r.stage2_routed || {}).name}>
              {(r.stage2_routed || {}).name || '—'}
            </span>
          </div>
        </td>
        <td className="td">
          <Badge tone={st.tone}>{st.label}</Badge>
          {!r.in_supported_range && <div className="mt-1 text-[10px] text-dim">超出后端判定</div>}
        </td>
      </tr>
      {open && (
        <tr className="rowline bg-black/25">
          <td colSpan={6} className="px-4 py-3">
            <div className="grid gap-3 lg:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted/80">区间内路由分段（设备实际会拿到的 Stage2）</div>
                <div className="space-y-1.5">
                  {(r.routes || []).map((x, i) => (
                    <div key={i} className="flex items-center gap-2 rounded-lg border border-white/[.06] bg-white/[.02] px-2.5 py-1.5">
                      <span className="mono shrink-0 text-[11px] text-gold">≥ {x.at}</span>
                      <Icon n="right" className="h-2.5 w-2.5 shrink-0 text-dim" />
                      <span className="mono truncate text-[11.5px] text-txt/80">{x.stage2_name}</span>
                      <span className="ml-auto shrink-0 rounded bg-white/[.05] px-1.5 py-[1px] text-[10px] text-dim">{FLAG_TEXT[x.flag] || x.flag}</span>
                      {x.stage2 && x.stage2.stub && <span className="shrink-0 rounded bg-gold/15 px-1 py-[1px] text-[9.5px] text-gold">桩</span>}
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted/80">文件事实</div>
                <div className="space-y-1 text-[11px] text-muted">
                  <div className="flex gap-2"><span className="w-16 shrink-0 text-dim">Stage1</span><span className="mono break-all">{r.stage1 ? r.stage1.name : '缺失'} {r.stage1 ? '· ' + r.stage1.mtime : ''}</span></div>
                  <div className="flex gap-2"><span className="w-16 shrink-0 text-dim">该区间 Stage2</span><span className="mono break-all">{r.stage2_want ? r.stage2_want.name + ' · ' + r.stage2_want.mtime : '未找到对应文件'}</span></div>
                  <div className="flex gap-2"><span className="w-16 shrink-0 text-dim">路由判定</span><span>{r.route_match ? '区间内实现与路由一致' : '该区间应有的实现与实际路由不一致，设备会拿到别的版本的 Stage2'}</span></div>
                  <div className="flex gap-2"><span className="w-16 shrink-0 text-dim">后端判定</span><span>{r.in_supported_range ? '在后端支持区间内' : '不在后端支持区间内（会被判定为不支持，但不影响链本身）'}</span></div>
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function ChainVersions() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('matrix');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try { setD(await dc.versions()); } catch (e) { setErr(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (err) {
    return (
      <Card className="p-8 text-center">
        <Icon n="alert" className="mx-auto mb-3 h-6 w-6 text-seal2" />
        <p className="text-[13px] text-muted">{err}</p>
        <button className="btn-ghost mx-auto mt-4" onClick={load}><Icon n="refresh" className="h-3.5 w-3.5" />重试</button>
      </Card>
    );
  }
  if (loading || !d) return <div className="space-y-4"><Card><Skeleton rows={4} /></Card><Card><Skeleton rows={8} /></Card></div>;

  const s = d.summary || {};
  const gaps = d.gaps || [];
  const devs = d.devices || {};
  const realGaps = gaps.filter((g) => g.kind === 'missing');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="覆盖版本段" value={s.ranges || 0} sub={`就绪 ${s.ready || 0} · 桩 ${s.stub || 0} · 超区间 ${s.out_of_range || 0}`} icon="layers" />
        <Stat label="后端判定区间" value={d.supported_range.min + ' – ' + d.supported_range.max}
          sub="compute_compatible_level" icon="shield" kind="dim" />
        <Stat label="版本断档" value={realGaps.length} sub={realGaps.length ? realGaps.map((g) => g.from + '→' + g.to).join('、') : '相邻区间无缝衔接'}
          kind={realGaps.length ? 'red' : 'green'} icon="alert" />
        <Stat label="原生载荷" value={fmtNum(d.payloads.total)} sub={`dylib ${d.payloads.dylib} · bin ${d.payloads.bin} · ${sizeText(d.payloads.bytes)}`} icon="apps" kind="dim" />
      </div>

      {realGaps.length > 0 && (
        <Card className="border-seal/25 bg-seal/[.05] p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-seal/30 bg-seal/12 text-seal2">
              <Icon n="alert" className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 text-[12.5px] leading-relaxed text-txt/85">
              <div className="mb-1 font-medium text-seal2">存在版本断档</div>
              {realGaps.map((g, i) => (
                <div key={i} className="text-muted">
                  <span className="mono text-txt/85">{g.from}</span> 到 <span className="mono text-txt/85">{g.to}</span> 之间没有对应链
                  （<span className="text-dim">{g.after}</span> → <span className="text-dim">{g.before}</span>）。落在这个区间的设备会走到相邻区间的错误 Stage2。
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h3 className="text-[15px] font-semibold tracking-wide text-txt">iOS 版本支持矩阵</h3>
            <p className="mt-1 text-[12px] text-muted">
              按 chains/ 下真实文件解析版本区间，再按 route 表仿真出设备实际会拿到的 Stage2 —— 点任一行看区间内路由分段
            </p>
          </div>
          <button className="btn-ghost" onClick={load}><Icon n="refresh" className="h-3.5 w-3.5" />重新扫描</button>
        </div>
        <Tabs tabs={[{ key: 'matrix', label: '版本矩阵' }, { key: 'other', label: '载荷与备用链' }]} active={tab} onChange={setTab} />

        {tab === 'matrix' ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[1000px]">
              <thead><tr className="border-b border-white/[.06]">
                <th className="th">版本区间</th><th className="th">代号</th><th className="th">Stage1</th>
                <th className="th">Stage2（该版本实现）</th><th className="th">实际路由</th><th className="th">状态</th>
              </tr></thead>
              <tbody>
                {(d.rows || []).map((r, i) => <MatrixRow key={i} r={r} />)}
              </tbody>
            </table>
            {!(d.rows || []).length && <Empty text="没有扫描到任何 Stage1 链文件" icon="alert" />}
          </div>
        ) : (
          <div className="grid gap-4 p-5 lg:grid-cols-2">
            <div>
              <div className="mb-2 text-[12px] font-medium text-txt/85">链目录实况</div>
              <div className="overflow-hidden rounded-xl border border-white/[.06]">
                <table className="w-full">
                  <thead><tr className="border-b border-white/[.06] bg-white/[.02]">
                    <th className="th">目录</th><th className="th">文件</th><th className="th">体积</th><th className="th">最近修改</th>
                  </tr></thead>
                  <tbody>
                    {(d.dirs || []).map((x) => (
                      <tr key={x.dir} className="rowline">
                        <td className="td mono text-[11.5px]">{x.dir}</td>
                        <td className="td mono text-[11.5px]">{x.files}{x.stub ? <span className="ml-1 text-[10px] text-gold">含桩 {x.stub}</span> : null}</td>
                        <td className="td mono text-[11.5px] text-muted">{sizeText(x.bytes)}</td>
                        <td className="td mono text-[11px] text-dim">{x.mtime || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-[12px] font-medium text-txt/85">Stage3 沙箱逃逸实现</div>
                <div className="space-y-1.5">
                  {(d.stage3 || []).map((f) => (
                    <div key={f.name + f.dir} className="flex items-center gap-2 rounded-lg border border-white/[.06] bg-white/[.02] px-2.5 py-1.5">
                      <span className="mono min-w-0 flex-1 truncate text-[11.5px] text-txt/80" title={f.name}>{f.name}</span>
                      <span className="shrink-0 text-[10.5px] text-dim">{f.size_text}</span>
                    </div>
                  ))}
                  {!(d.stage3 || []).length && <div className="text-[11.5px] text-dim">未找到 Stage3 文件</div>}
                </div>
              </div>
              <div>
                <div className="mb-2 text-[12px] font-medium text-txt/85">备用链（chains/zk）</div>
                <div className="space-y-1.5">
                  {(d.zk_chains || []).map((z) => (
                    <div key={z.name} className="flex items-center gap-2 rounded-lg border border-white/[.06] bg-white/[.02] px-2.5 py-1.5">
                      <span className="rounded bg-gold/12 px-1.5 py-[1px] text-[10.5px] text-gold">{z.name}</span>
                      <span className="mono min-w-0 flex-1 truncate text-[11px] text-muted">{z.entry}</span>
                      <span className="shrink-0 text-[10.5px] text-dim">{z.files} 文件 · {sizeText(z.bytes)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <SectionTitle title="设备版本分布" sub="按库内真实设备统计，对照上方支持矩阵" right={<span className="text-[11.5px] text-muted">共 <span className="mono text-txt">{devs.total || 0}</span> 台</span>} />
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr className="border-b border-white/[.06]">
                <th className="th">iOS 版本</th><th className="th">兼容判定</th><th className="th">设备数</th>
              </tr></thead>
              <tbody>
                {(devs.by_version || []).map((v, i) => (
                  <tr key={i} className="rowline">
                    <td className="td mono text-[12.5px]">{v.version}</td>
                    <td className="td">
                      <Badge tone={v.level === 'compatible' ? 'on' : v.level === 'partially_compatible' ? 'gold' : 'off'}>
                        {v.level === 'compatible' ? '完全兼容' : v.level === 'partially_compatible' ? '部分兼容' : v.level === 'too_high' ? '版本过高' : v.level === 'too_low' ? '版本过低' : '未判定'}
                      </Badge>
                    </td>
                    <td className="td mono text-[12.5px] text-txt">{v.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!(devs.by_version || []).length && <Empty text="暂无设备" icon="device" />}
          </div>
          <div className="border-t border-white/[.05] px-5 py-3">
            <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted/80">利用状态</div>
            <div className="flex flex-wrap gap-1.5">
              {(devs.by_status || []).map((x) => (
                <span key={x.status} className="rounded-md border border-white/10 bg-white/[.03] px-2 py-1 text-[11px] text-muted">
                  {x.status} <span className="mono text-txt/85">{x.count}</span>
                </span>
              ))}
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <SectionTitle title="原生载荷（前 12 大）" sub={`${d.payloads.total} 个文件，合计 ${sizeText(d.payloads.bytes)}`} />
          <div className="max-h-[420px] overflow-y-auto">
            <table className="w-full">
              <thead><tr className="border-b border-white/[.06]">
                <th className="th">文件</th><th className="th">类型</th><th className="th">大小</th>
              </tr></thead>
              <tbody>
                {(d.payload_top || []).map((p) => (
                  <tr key={p.name} className="rowline">
                    <td className="td"><span className="mono block max-w-[300px] truncate text-[11.5px] text-txt/80" title={p.name}>{p.name}</span></td>
                    <td className="td"><span className="rounded bg-white/[.05] px-1.5 py-[1px] text-[10.5px] text-muted">{p.ext || '—'}</span></td>
                    <td className="td mono text-[11.5px] text-muted">{sizeText(p.size)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="pb-1 text-[11px] text-dim">
        数据来源：chains/ 下真实文件扫描 + platform_module.js 的 versionOffsetTable 仿真 + app/database.py 的支持区间常量 + 投递链库设备表。
        生成于 <span className="mono">{d.generated_at}</span>，改完链文件点「重新扫描」即可刷新。
      </div>
    </div>
  );
}
