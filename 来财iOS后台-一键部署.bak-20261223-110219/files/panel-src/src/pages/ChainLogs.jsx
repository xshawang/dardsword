import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dc from '../dc';
import { Card, SectionTitle, Icon, Skeleton, Empty, Badge, Drawer, Pagination } from '../components/ui';

const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');

const PHASE_STYLE = {
  BOOT: 'border-white/12 bg-white/[.05] text-muted',
  STAGE1: 'border-sky-400/25 bg-sky-400/10 text-sky-300',
  STAGE2: 'border-violet-400/25 bg-violet-400/10 text-violet-300',
  STAGE3: 'border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-300',
  PAC: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
  LOADER: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300',
  EXPLOIT: 'border-gold/25 bg-gold/10 text-gold',
  PAYLOAD: 'border-orange-400/25 bg-orange-400/10 text-orange-300',
  C2: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
  FETCH: 'border-teal-400/25 bg-teal-400/10 text-teal-300',
  REPORT: 'border-lime-400/25 bg-lime-400/10 text-lime-300',
  HTTP: 'border-sky-400/20 bg-sky-400/[.07] text-sky-300/80',
  RAW: 'border-white/15 bg-white/[.06] text-muted',
  '—': 'border-white/15 bg-white/[.06] text-muted',
};

const LEVEL_DOT = { error: 'bg-seal2', warn: 'bg-amber-400', log: 'bg-white/25', http: 'bg-sky-400/60', info: 'bg-sky-400/60', debug: 'bg-white/20' };
const SOURCE_TEXT = { telemetry: '遥测', request: '请求', file: '原始' };

const TIME_ONLY = (ts) => String(ts || '').slice(11, 23);
const DATE_ONLY = (ts) => String(ts || '').slice(0, 10);

function PhasePill({ p }) {
  const cls = PHASE_STYLE[p] || PHASE_STYLE['—'];
  return <span className={`inline-flex shrink-0 items-center rounded border px-1.5 py-[1px] text-[10.5px] font-medium ${cls}`}>{p || '—'}</span>;
}

function Stat({ label, value, sub, kind = 'gold', icon = 'log' }) {
  const color = kind === 'red' ? 'text-seal2' : kind === 'green' ? 'text-emerald-300' : 'text-gold';
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11.5px] tracking-wide text-muted">{label}</div>
          <div className={`mono mt-1.5 text-[20px] font-semibold leading-none ${color}`}>{value}</div>
          {sub && <div className="mt-1.5 truncate text-[11px] text-dim">{sub}</div>}
        </div>
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[.08] bg-white/[.03] text-muted">
          <Icon n={icon} className="h-3.5 w-3.5" />
        </div>
      </div>
    </Card>
  );
}

/* ───────────────── 设备时间线抽屉 ───────────────── */
const STAGE_ORDER = ['BOOT', 'STAGE1', 'STAGE2', 'PAC', 'STAGE3', 'LOADER', 'PAYLOAD', 'C2', 'EXPLOIT', 'REPORT'];

function DeviceTimeline({ uuid, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!uuid) return;
    setLoading(true); setErr('');
    dc.chainTimeline({ device_uuid: uuid })
      .then(setD).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [uuid]);

  const dev = d?.device;
  const reached = useMemo(() => {
    const set = new Set((d?.events || []).filter((e) => e.kind === 'stage' || e.kind === 'raw').map((e) => e.phase));
    return STAGE_ORDER.map((s) => ({ stage: s, hit: set.has(s) }));
  }, [d]);

  return (
    <Drawer open={!!uuid} onClose={onClose} title="攻击链路时间线" sub={uuid || ''}>
      {loading ? <Skeleton rows={10} /> : err ? (
        <div className="py-10 text-center text-[13px] text-seal2">{err}</div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[.06] bg-white/[.02] p-4">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px] sm:grid-cols-3">
              <div><div className="text-[10.5px] text-dim">机型</div><div className="mt-0.5 text-txt/85">{dev?.device_model || '—'}</div></div>
              <div><div className="text-[10.5px] text-dim">系统版本</div><div className="mono mt-0.5 text-txt/85">{dev?.os_version || '—'}</div></div>
              <div><div className="text-[10.5px] text-dim">兼容判定</div><div className="mt-0.5"><Badge tone={dev?.compatible_level === 'compatible' ? 'on' : 'off'}>{dev?.compatible_level || '未判定'}</Badge></div></div>
              <div><div className="text-[10.5px] text-dim">利用状态</div><div className="mt-0.5"><Badge tone={dev?.exploit_status === 'success' ? 'on' : 'gold'}>{dev?.exploit_status || '—'}</Badge></div></div>
              <div><div className="text-[10.5px] text-dim">首次出现</div><div className="mono mt-0.5 text-[11px] text-muted">{dev?.first_seen || '—'}</div></div>
              <div><div className="text-[10.5px] text-dim">最近活跃</div><div className="mono mt-0.5 text-[11px] text-muted">{dev?.last_seen || '—'}</div></div>
            </div>
            {d?.stage_file && (
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-gold/20 bg-gold/[.05] px-2.5 py-2">
                <Icon n="layers" className="h-3.5 w-3.5 shrink-0 text-gold" />
                <span className="shrink-0 text-[11.5px] text-muted">该设备实测路由</span>
                <span className="mono min-w-0 flex-1 truncate text-[11.5px] font-medium text-gold" title={d.stage_file.stage2}>{d.stage_file.stage2}</span>
                <span className="shrink-0 rounded bg-white/[.06] px-1.5 py-[1px] text-[10px] text-muted">{d.stage_file.flag}</span>
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 text-[11px] uppercase tracking-wide text-muted/80">阶段达成情况</div>
            <div className="flex flex-wrap gap-1.5">
              {reached.map((x) => (
                <span key={x.stage} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
                  x.hit ? (PHASE_STYLE[x.stage] || 'border-white/10 bg-white/[.04] text-muted') : 'border-white/[.06] bg-transparent text-dim/60'}`}>
                  <span className={`h-1 w-1 rounded-full ${x.hit ? 'bg-current' : 'bg-white/15'}`} />
                  {x.stage}
                </span>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wide text-muted/80">事件流</span>
              <span className="text-[11px] text-dim">{d?.events?.length || 0} 条</span>
            </div>
            {(d?.events || []).length ? (
              <div className="relative space-y-0 pl-4">
                <div className="absolute bottom-2 left-[5px] top-2 w-px bg-white/[.08]" />
                {d.events.map((e, i) => (
                  <div key={i} className="relative py-1.5">
                    <span className={`absolute -left-4 top-3 h-[7px] w-[7px] rounded-full ring-2 ring-[#07070a] ${LEVEL_DOT[e.level] || 'bg-white/25'}`} />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mono text-[10.5px] text-dim">{TIME_ONLY(e.ts)}</span>
                      <PhasePill p={e.phase} />
                      {e.ip && <span className="mono text-[10px] text-dim/70">{e.ip}</span>}
                    </div>
                    <div className={`mt-1 break-all text-[12px] leading-relaxed ${e.level === 'error' ? 'text-seal2' : e.level === 'warn' ? 'text-amber-300/90' : 'text-txt/80'}`}>
                      {e.text}
                    </div>
                  </div>
                ))}
              </div>
            ) : <Empty text="这台设备还没有上报任何链路事件" icon="log" />}
          </div>
        </div>
      )}
    </Drawer>
  );
}

/* ───────────────── 主视图 ───────────────── */
export default function ChainLogs() {
  const [q, setQ] = useState({ device_uuid: '', phase: '', level: '', q: '' });
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(50);
  const [uuid, setUuid] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await dc.chainLogs({ ...q, page: 1, page_size: 200 });
      setD(r); setPage(1);
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  }, [q]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const stream = d?.stream || [];
  const rows = useMemo(() => stream.slice((page - 1) * size, page * size), [stream, page, size]);
  const errCount = useMemo(() => stream.filter((x) => x.level === 'error').length, [stream]);
  const maxPhase = Math.max(1, ...(d?.phases || []).map((p) => p.count));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="日志事件" value={fmtNum(d?.stream_total || 0)} sub={`阶段遥测 ${d?.stats?.all || 0} 条`} icon="log" />
        <Stat label="涉及设备" value={fmtNum(d?.devices?.length || 0)} sub="有点击上报的设备" icon="device" />
        <Stat label="错误事件" value={fmtNum(errCount)} sub={errCount ? '含失败/超时/4xx' : '当前无错误'} kind={errCount ? 'red' : 'green'} icon="alert" />
        <Stat label="最近上报" value={TIME_ONLY(d?.stats?.last_at) || '—'} sub={DATE_ONLY(d?.stats?.last_at) || '暂无上报'} kind="green" icon="clock" />
      </div>

      {(d?.phases || []).length > 0 && (
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[13.5px] font-semibold text-txt">阶段漏斗</h3>
            <span className="text-[11px] text-dim">设备走到哪一步、卡在哪一步，一眼看出</span>
          </div>
          <div className="space-y-2">
            {d.phases.map((p) => (
              <div key={p.phase} className="flex items-center gap-3">
                <div className="w-[74px] shrink-0"><PhasePill p={p.phase} /></div>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[.05]">
                  <div className="h-full rounded-full bg-gradient-to-r from-gold/70 to-gold/30"
                    style={{ width: `${Math.max(3, (p.count / maxPhase) * 100)}%` }} />
                </div>
                <div className="mono w-10 shrink-0 text-right text-[11.5px] text-muted">{p.count}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 px-5 py-4">
          <div className="relative min-w-[170px] flex-1">
            <Icon n="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
            <input className="field !pl-9" placeholder="搜索日志内容" value={q.q}
              onChange={(e) => setQ({ ...q, q: e.target.value })} />
          </div>
          <select className="field !w-auto min-w-[180px]" value={q.device_uuid}
            onChange={(e) => setQ({ ...q, device_uuid: e.target.value })}>
            <option value="">全部设备</option>
            {(d?.devices || []).map((x) => (
              <option key={x.device_uuid} value={x.device_uuid}>
                {(x.device_uuid || '').slice(0, 22)} · {x.os_version || '未知版本'} ({x.count})
              </option>
            ))}
          </select>
          <select className="field !w-auto" value={q.phase} onChange={(e) => setQ({ ...q, phase: e.target.value })}>
            <option value="">全部阶段</option>
            {['BOOT', 'STAGE1', 'STAGE2', 'STAGE3', 'PAC', 'LOADER', 'EXPLOIT', 'PAYLOAD', 'C2', 'REPORT', 'HTTP', 'RAW'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="field !w-auto" value={q.level} onChange={(e) => setQ({ ...q, level: e.target.value })}>
            <option value="">全部级别</option>
            <option value="error">错误</option>
            <option value="warn">警告</option>
            <option value="log">普通</option>
          </select>
          <button className="btn-ghost" onClick={load}><Icon n="refresh" className="h-3.5 w-3.5" />刷新</button>
        </div>

        {err ? (
          <div className="py-12 text-center text-[13px] text-seal2">{err}</div>
        ) : loading && !d ? <Skeleton rows={10} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px]">
              <thead><tr className="border-b border-white/[.06]">
                <th className="th">时间</th><th className="th">阶段</th><th className="th">设备</th>
                <th className="th">内容</th><th className="th">来源</th><th className="th">IP</th>
              </tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="rowline transition hover:bg-white/[.02]">
                    <td className="td mono text-[11px] text-muted" title={r.ts}>{TIME_ONLY(r.ts) || '—'}<div className="text-[10px] text-dim/70">{DATE_ONLY(r.ts)}</div></td>
                    <td className="td"><PhasePill p={r.phase} /></td>
                    <td className="td">
                      <button className="mono block max-w-[190px] truncate text-[11px] text-gold/85 hover:text-gold hover:underline"
                        title={r.device_uuid || ''} onClick={() => setUuid(r.device_uuid)}>
                        {(r.device_uuid || '—').slice(0, 20)}
                      </button>
                    </td>
                    <td className="td">
                      <span className={`block max-w-[440px] truncate text-[12px] ${r.level === 'error' ? 'text-seal2' : r.level === 'warn' ? 'text-amber-300/90' : 'text-txt/80'}`}
                        title={r.text}>{r.text || '—'}</span>
                    </td>
                    <td className="td"><span className="rounded bg-white/[.05] px-1.5 py-[1px] text-[10.5px] text-dim">{SOURCE_TEXT[r.source] || r.source}</span></td>
                    <td className="td mono text-[11px] text-dim">{r.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <Empty text={q.device_uuid || q.phase || q.level || q.q ? '没有符合条件的日志' : '还没有设备上报链路日志，把设备打开落地页就会开始记录'} icon="log" />
            )}
          </div>
        )}

        {stream.length > size && (
          <Pagination page={page} size={size} total={stream.length} onChange={setPage} onSize={(s) => { setSize(s); setPage(1); }} />
        )}
      </Card>

      <Card className="overflow-hidden">
        <SectionTitle title="按设备汇总" sub="点设备查看从 BOOT 到 EXPLOIT 的完整时间线" />
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-white/[.06]">
              <th className="th">设备</th><th className="th">系统版本</th><th className="th">兼容判定</th>
              <th className="th">事件数</th><th className="th">最近上报</th>
            </tr></thead>
            <tbody>
              {(d?.devices || []).map((x) => (
                <tr key={x.device_uuid} className="rowline cursor-pointer transition hover:bg-white/[.02]" onClick={() => setUuid(x.device_uuid)}>
                  <td className="td"><span className="mono text-[11.5px] text-gold/85">{x.device_uuid}</span></td>
                  <td className="td mono text-[11.5px] text-muted">{x.os_version || '—'}</td>
                  <td className="td"><Badge tone={x.compatible_level === 'compatible' ? 'on' : 'off'}>{x.compatible_level || '未判定'}</Badge></td>
                  <td className="td mono text-[11.5px]">{x.count}</td>
                  <td className="td mono text-[11px] text-dim">{x.last_at || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!(d?.devices || []).length && <Empty text="暂无上报设备" icon="device" />}
        </div>
      </Card>

      <DeviceTimeline uuid={uuid} onClose={() => setUuid('')} />
    </div>
  );
}
