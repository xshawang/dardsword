import React, { useEffect, useState } from 'react';
import api from '../api';
import {
  Card, SectionTitle, Icon, Badge, Empty, Skeleton, Pagination, Modal, useToast, fmtTime,
} from '../components/ui';

const TYPE = { 0: 'Cron', 1: '间隔' };

export default function Tasks() {
  const [tab, setTab] = useState('list');
  const [rows, setRows] = useState([]);
  const [pg, setPg] = useState({ page: 1, size: 20, total: 0 });
  const [kw, setKw] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [logs, setLogs] = useState([]);
  const [logPg, setLogPg] = useState({ page: 1, size: 15, total: 0 });
  const [logLoading, setLogLoading] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(0);
  const toast = useToast();

  const load = async (p = pg.page, size = pg.size, keyWord = kw) => {
    setLoading(true); setErr('');
    try {
      const d = await api.taskPage({ page: p, size, keyWord });
      setRows(d.list || []); setPg({ page: p, size, total: d.pagination?.total || 0 });
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  };
  const loadLogs = async (p = 1) => {
    setLogLoading(true);
    try {
      const d = await api.taskLog({ page: p, size: 15 });
      setLogs(d.list || []); setLogPg({ page: p, size: 15, total: d.pagination?.total || 0 });
    } catch (e) { setErr(e.message); } finally { setLogLoading(false); }
  };
  useEffect(() => { load(1); }, []);
  useEffect(() => { if (tab === 'logs') loadLogs(1); /* eslint-disable-next-line */ }, [tab]);

  const doAction = async () => {
    const { type, row } = confirm || {};
    if (!row) return;
    setBusy(row.id);
    try {
      if (type === 'start') await api.taskStart(row.id);
      if (type === 'stop') await api.taskStop(row.id);
      if (type === 'once') await api.taskOnce(row.id);
      toast({ start: '任务已启动', stop: '任务已停止', once: '已触发执行一次' }[type]);
      setConfirm(null); load(pg.page, pg.size, kw);
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(0); }
  };

  const running = rows.filter((r) => r.status === 1).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="anim-up p-4">
          <div className="text-[11.5px] text-muted">任务总数</div>
          <div className="kpi-num mt-2 text-[26px] font-bold text-txt">{pg.total}</div>
        </Card>
        <Card className="anim-up d1 p-4">
          <div className="text-[11.5px] text-muted">当前页运行中</div>
          <div className="kpi-num mt-2 text-[26px] font-bold text-emerald-300">{running}</div>
        </Card>
        <Card className="anim-up d2 p-4">
          <div className="text-[11.5px] text-muted">调度类型</div>
          <div className="mt-2 flex gap-2">
            <Badge tone="gold">Cron</Badge><Badge tone="off">间隔</Badge>
          </div>
        </Card>
      </div>

      <Card className="anim-up d2 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-5 py-3.5">
          <div className="flex gap-1">
            {[['list', '任务列表'], ['logs', '执行日志']].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)}
                className={`rounded-lg px-3 py-1.5 text-[12.5px] transition ${tab === k ? 'bg-gold/12 text-gold' : 'text-muted hover:text-txt'}`}>{l}</button>
            ))}
          </div>
          {tab === 'list' && (
            <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); load(1, pg.size, kw); }}>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"><Icon n="search" className="w-3.5 h-3.5" /></span>
                <input className="field !w-[220px] !py-2 !pl-9" placeholder="任务名称" value={kw} onChange={(e) => setKw(e.target.value)} />
              </div>
              <button className="btn-ghost !py-2" type="submit"><Icon n="search" className="w-3.5 h-3.5" />查询</button>
            </form>
          )}
        </div>

        {err ? <div className="px-5 py-6 text-[12.5px] text-seal2">{err}</div>
          : tab === 'list' ? (
            loading ? <Skeleton rows={8} /> : rows.length === 0 ? <Empty text="暂无任务" icon="task" /> : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[940px]">
                    <thead className="bg-white/[.02]"><tr>
                      <th className="th">ID</th><th className="th">任务名称</th><th className="th">类型</th>
                      <th className="th">周期</th><th className="th">状态</th><th className="th">上次执行</th>
                      <th className="th">下次执行</th><th className="th">备注</th><th className="th text-right">操作</th>
                    </tr></thead>
                    <tbody>
                      {rows.map((t) => (
                        <tr key={t.id} className="rowline hover:bg-gold/[.03]">
                          <td className="td mono text-muted">#{t.id}</td>
                          <td className="td"><span className="max-w-[220px] truncate text-txt">{t.name}</span></td>
                          <td className="td"><Badge tone="off">{TYPE[t.type] || '—'}</Badge></td>
                          <td className="td mono text-[11.5px] text-muted">{t.every ? `${Math.round(t.every / 1000)}s` : (t.cron || '—')}</td>
                          <td className="td">{t.status === 1 ? <Badge tone="on">运行</Badge> : <Badge tone="off">停止</Badge>}</td>
                          <td className="td text-muted">{fmtTime(t.lastExecuteTime)}</td>
                          <td className="td text-muted">{fmtTime(t.nextRunTime)}</td>
                          <td className="td"><span className="max-w-[150px] truncate text-[11.5px] text-dim">{t.remark || '—'}</span></td>
                          <td className="td text-right">
                            <div className="flex justify-end gap-1.5">
                              {t.status === 1
                                ? <button className="btn-danger btn-xs" disabled={busy === t.id} onClick={() => setConfirm({ type: 'stop', row: t })}><Icon n="stop" className="w-3 h-3" />停止</button>
                                : <button className="btn-ghost btn-xs" disabled={busy === t.id} onClick={() => setConfirm({ type: 'start', row: t })}><Icon n="play" className="w-3 h-3" />启动</button>}
                              <button className="btn-ghost btn-xs" disabled={busy === t.id} onClick={() => setConfirm({ type: 'once', row: t })}>执行一次</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={pg.page} size={pg.size} total={pg.total} onChange={(p) => load(p)} onSize={(s) => load(1, s)} />
              </>
            )
          ) : (
            logLoading ? <Skeleton rows={6} /> : logs.length === 0 ? <Empty text="暂无执行日志" icon="log" /> : (
              <div className="divide-y divide-white/[.045]">
                {logs.map((l) => (
                  <div key={l.id} className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <Badge tone={l.status === 1 || l.status === 0 ? 'on' : 'red'}>{l.status === 1 ? '成功' : l.status === 0 ? '执行中' : '失败'}</Badge>
                      <span className="text-[12.5px] text-txt">{l.name || l.taskName || '任务'}</span>
                      <span className="mono ml-auto text-[11px] text-dim">{fmtTime(l.createTime)}</span>
                    </div>
                    {l.detail && <div className="mono mt-1.5 truncate text-[11px] text-dim">{String(l.detail)}</div>}
                  </div>
                ))}
              </div>
            )
          )}
      </Card>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="确认操作" width="max-w-md"
        footer={<>
          <button className="btn-ghost" onClick={() => setConfirm(null)}>取消</button>
          <button className={confirm?.type === 'stop' ? 'btn-danger' : 'btn-gold'} onClick={doAction}>确认执行</button>
        </>}>
        <p className="text-[13px] leading-relaxed text-txt/85">
          即将对任务 <span className="text-gold mono">{confirm?.row?.name}</span> 执行
          <span className="text-gold"> {({ start: '启动', stop: '停止', once: '立即执行一次' })[confirm?.type]}</span> 操作。
        </p>
        <p className="mt-2 text-[11.5px] text-dim">操作会立即下发到调度器，并记录到审计日志。</p>
      </Modal>
    </div>
  );
}
