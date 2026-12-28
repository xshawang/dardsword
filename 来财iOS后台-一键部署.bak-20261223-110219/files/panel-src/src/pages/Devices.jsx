import React, { useCallback, useEffect, useState } from 'react';
import api from '../api';
import {
  Card, SectionTitle, Icon, Badge, Empty, Skeleton, Pagination, Drawer, Tabs,
  Switch, CopyBtn, useToast, fmtTime, fmtSize, Modal,
} from '../components/ui';

const FLAGS = [
  { field: 'exploitEnabled', label: '漏洞利用', hint: '控制端是否对该设备下发利用链' },
  { field: 'exploitRepeatEnabled', label: '重复执行', hint: '允许同一设备重复执行利用' },
  { field: 'exploitTest', label: '测试模式', hint: '仅验证链路，不落真实任务' },
  { field: 'appLogReportEnabled', label: '日志上报', hint: '采集端日志回传' },
];

/* ---------------- detail tabs ---------------- */
function FieldGrid({ items }) {
  return (
    <div className="grid gap-px overflow-hidden rounded-xl border border-white/[.06] bg-white/[.04] sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="bg-ink2 px-4 py-3">
          <div className="text-[11px] text-dim">{k}</div>
          <div className="mono mt-1 break-all text-[12.5px] text-txt/90">{v || '—'}</div>
        </div>
      ))}
    </div>
  );
}

function MiniTable({ head, rows, empty = '暂无数据' }) {
  if (!rows || rows.length === 0) return <Empty text={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px]">
        <thead className="bg-white/[.02]"><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

function DeviceDetail({ dev, onClose, onChanged }) {
  const [tab, setTab] = useState('overview');
  const [state, setState] = useState({});
  const [flags, setFlags] = useState({});
  const [busy, setBusy] = useState('');
  const [page, setPage] = useState({ uploads: 1, logs: 1, jobs: 1 });
  const toast = useToast();
  const uuid = dev?.appUuid;

  useEffect(() => {
    if (!dev) return;
    setFlags({ exploitEnabled: dev.exploitEnabled, exploitRepeatEnabled: dev.exploitRepeatEnabled, exploitTest: dev.exploitTest, appLogReportEnabled: dev.appLogReportEnabled });
  }, [dev]);

  const load = useCallback(async (key, p = 1) => {
    if (!uuid) return;
    setState((s) => ({ ...s, [key]: { loading: true } }));
    try {
      let data;
      if (key === 'apps') data = await api.deviceApps(uuid);
      if (key === 'uploads') data = await api.deviceUploads({ appUuid: uuid, page: p, size: 10 });
      if (key === 'notes') data = await api.deviceNotes(uuid);
      if (key === 'chatpacks') data = await api.deviceChatpacks(uuid);
      if (key === 'jobs') data = await api.recoverJobs({ appUuid: uuid, page: p, size: 10 });
      if (key === 'mnemonics') data = await api.mnemonics(uuid);
      if (key === 'logs') data = await api.deviceLogs({ appUuid: uuid, page: p, size: 10 });
      setState((s) => ({ ...s, [key]: { loading: false, data } }));
    } catch (e) {
      setState((s) => ({ ...s, [key]: { loading: false, error: e.message } }));
    }
  }, [uuid]);

  useEffect(() => {
    if (!dev) return;
    if (tab === 'apps' && !state.apps) load('apps');
    if (tab === 'uploads') load('uploads', page.uploads);
    if (tab === 'notes' && !state.notes) load('notes');
    if (tab === 'chatpacks' && !state.chatpacks) load('chatpacks');
    if (tab === 'jobs') load('jobs', page.jobs);
    if (tab === 'mnemonics' && !state.mnemonics) load('mnemonics');
    if (tab === 'logs') load('logs', page.logs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, page, uuid]);

  const toggle = async (field, val) => {
    setBusy(field);
    try {
      await api.deviceFlag(dev.id, field, val ? 1 : 0);
      setFlags((f) => ({ ...f, [field]: val ? 1 : 0 }));
      toast('已更新：' + (FLAGS.find((x) => x.field === field)?.label || field));
      onChanged && onChanged();
    } catch (e) { toast(e.message, 'err'); } finally { setBusy(''); }
  };

  const redispatch = async () => {
    setBusy('redispatch');
    try { await api.deviceRedispatch(dev.id); toast('已重新下发配置'); onChanged && onChanged(); }
    catch (e) { toast(e.message, 'err'); } finally { setBusy(''); }
  };

  const copyTdata = async (id) => {
    try { const d = await api.chatpackTdata(id); toast('已生成 tdata：' + (d?.url || d?.filename || 'OK')); }
    catch (e) { toast(e.message, 'err'); }
  };

  const L = (k) => state[k] || {};

  return (
    <Drawer open={!!dev} onClose={onClose}
      title={dev?.deviceName || dev?.machine || '设备详情'}
      sub={uuid}>
      <div className="flex items-center gap-2 px-5 pt-4">
        <Badge tone="gold">#{dev?.id}</Badge>
        <Badge tone={dev?.exploitEnabled ? 'on' : 'off'}>{dev?.exploitEnabled ? '利用已开启' : '利用关闭'}</Badge>
        <span className="ml-auto text-[11px] text-dim">配置版本 <span className="mono text-muted">{dev?.configVersion || '—'}</span></span>
      </div>

      <div className="mt-3">
        <Tabs active={tab} onChange={setTab} tabs={[
          { key: 'overview', label: '概览' },
          { key: 'apps', label: '应用', count: dev?.appsCount },
          { key: 'uploads', label: '上传' },
          { key: 'notes', label: '备忘录' },
          { key: 'chatpacks', label: 'TG' },
          { key: 'jobs', label: '爆破任务' },
          { key: 'mnemonics', label: '助记词' },
          { key: 'logs', label: '日志' },
        ]} />
      </div>

      <div className="p-5">
        {tab === 'overview' && (
          <div className="space-y-5">
            <FieldGrid items={[
              ['设备名称', dev?.deviceName], ['机型', dev?.machine], ['iOS 版本', dev?.iosVersion],
              ['应用包名', dev?.appPac], ['应用版本', dev?.appVersion], ['配置版本', dev?.configVersion],
              ['应用数量', dev?.appsCount], ['重复间隔', dev?.exploitRepeatInterval ? dev.exploitRepeatInterval + 's' : ''],
              ['最近心跳', fmtTime(dev?.heartbeatAt)], ['上报时间', fmtTime(dev?.reportTime)],
              ['创建时间', fmtTime(dev?.createTime)], ['更新时间', fmtTime(dev?.updateTime)],
              ['安装 ID', dev?.installationId], ['设备码', dev?.deviceCode],
              ['渠道 ID', dev?.channelId], ['最低关闭版本', dev?.minCloseExploitVersion],
            ]} />
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-[13px] font-medium text-txt">下发开关</h4>
                <button className="btn-ghost btn-xs" onClick={redispatch} disabled={busy === 'redispatch'}>
                  <Icon n="refresh" className="w-3 h-3" />重新下发
                </button>
              </div>
              <div className="divide-y divide-white/[.05] overflow-hidden rounded-xl border border-white/[.06]">
                {FLAGS.map((f) => (
                  <div key={f.field} className="flex items-center justify-between gap-4 bg-white/[.015] px-4 py-3">
                    <div>
                      <div className="text-[12.5px] text-txt">{f.label}</div>
                      <div className="mt-0.5 text-[11px] text-dim">{f.hint}</div>
                    </div>
                    <Switch checked={!!flags[f.field]} disabled={busy === f.field} onChange={(v) => toggle(f.field, v)} />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-white/[.06] bg-white/[.02] px-4 py-3">
              <span className="text-[11.5px] text-muted">设备 UUID</span>
              <span className="mono truncate text-[11.5px] text-gold/90">{uuid}</span>
              <span className="ml-auto"><CopyBtn text={uuid} /></span>
            </div>
          </div>
        )}

        {tab === 'apps' && (L('apps').loading ? <Skeleton /> : L('apps').error ? <Empty text={L('apps').error} /> :
          (L('apps').data?.total === 0 ? <Empty text="该设备尚未上报应用清单" icon="apps" /> :
            <MiniTable head={['应用', 'Bundle ID', '版本']} rows={(L('apps').data?.list || []).map((a, i) => (
              <tr key={i} className="rowline">
                <td className="td">{a.name || a.appName || '—'}</td>
                <td className="td mono text-[11.5px] text-muted">{a.bundleId || a.bundle || '—'}</td>
                <td className="td mono">{a.version || '—'}</td>
              </tr>
            ))} />))}

        {tab === 'uploads' && (L('uploads').loading ? <Skeleton /> : L('uploads').error ? <Empty text={L('uploads').error} /> : (
          <div className="overflow-hidden rounded-xl border border-white/[.06]">
            <MiniTable head={['文件', '类型', '大小', '时间']} empty="该设备暂无上传文件" rows={(L('uploads').data?.list || []).map((u) => (
              <tr key={u.id} className="rowline">
                <td className="td"><div className="flex items-center gap-2"><Icon n="folder" className="w-3.5 h-3.5 text-gold/70" /><span className="max-w-[220px] truncate">{u.filename}</span></div></td>
                <td className="td"><Badge tone="off">{u.kind}</Badge></td>
                <td className="td mono">{fmtSize(u.fileSize)}</td>
                <td className="td text-muted">{fmtTime(u.createTime)}</td>
              </tr>
            ))} />
            <Pagination page={page.uploads} size={10} total={L('uploads').data?.pagination?.total || 0}
              onChange={(p) => setPage((s) => ({ ...s, uploads: p }))} />
          </div>
        ))}

        {tab === 'notes' && (L('notes').loading ? <Skeleton /> : (
          (L('notes').data?.list || []).filter((x) => !uuid || x.appUuid === uuid).length === 0
            ? <Empty text="该设备暂无备忘录数据" icon="note" />
            : (L('notes').data.list || []).filter((x) => !uuid || x.appUuid === uuid).map((n) => (
              <div key={n.uploadId} className="mb-3 rounded-xl border border-white/[.06] bg-white/[.02] p-4">
                <div className="flex items-center justify-between">
                  <div className="text-[12.5px] text-txt">{n.filename}</div>
                  <Badge tone="gold">{n.notesCount || 0} 条笔记</Badge>
                </div>
                {n.notesError && <div className="mt-2 text-[11px] text-dim">采集说明：{n.notesError}</div>}
                <div className="mt-2 space-y-1.5">
                  {(n.notes || []).slice(0, 20).map((t, i) => (
                    <div key={i} className="rounded-lg bg-black/25 px-3 py-2 text-[12px] text-txt/80">{t.title || t.content || JSON.stringify(t)}</div>
                  ))}
                </div>
              </div>
            ))
        ))}

        {tab === 'chatpacks' && (L('chatpacks').loading ? <Skeleton /> : (
          (L('chatpacks').data?.list || []).filter((x) => !uuid || x.appUuid === uuid).length === 0
            ? <Empty text="该设备暂无 TG / WS 聊天包" icon="tg" />
            : (L('chatpacks').data.list || []).filter((x) => !uuid || x.appUuid === uuid).map((c) => (
              <div key={c.uploadId || c.id} className="mb-2 flex items-center justify-between rounded-xl border border-white/[.06] bg-white/[.02] px-4 py-3">
                <div>
                  <div className="text-[12.5px] text-txt">{c.filename}</div>
                  <div className="mono mt-0.5 text-[11px] text-dim">{c.packType || c.kind || 'chatpack'} · {fmtTime(c.reportTime)}</div>
                </div>
                <button className="btn-ghost btn-xs" onClick={() => copyTdata(c.uploadId || c.id)}><Icon n="dl" className="w-3 h-3" />转 tdata</button>
              </div>
            ))
        ))}

        {tab === 'jobs' && (L('jobs').loading ? <Skeleton /> : (
          <div className="overflow-hidden rounded-xl border border-white/[.06]">
            <MiniTable head={['钱包', '文件名', '状态', '时间']} empty="该设备暂无爆破任务" rows={(L('jobs').data?.list || []).map((j) => (
              <tr key={j.id} className="rowline">
                <td className="td">{j.walletName || '—'}</td>
                <td className="td mono text-[11.5px] text-muted">{j.filename || '—'}</td>
                <td className="td"><Badge tone={j.status === 'done' || j.status === 1 ? 'on' : 'gold'}>{j.status ?? '—'}</Badge></td>
                <td className="td text-muted">{fmtTime(j.time || j.createTime)}</td>
              </tr>
            ))} />
            <Pagination page={page.jobs} size={10} total={L('jobs').data?.pagination?.total || 0}
              onChange={(p) => setPage((s) => ({ ...s, jobs: p }))} />
          </div>
        ))}

        {tab === 'mnemonics' && (L('mnemonics').loading ? <Skeleton /> : (
          (L('mnemonics').data?.list || []).filter((x) => !uuid || x.appUuid === uuid).length === 0
            ? <Empty text="该设备暂无回捞的助记词" icon="key" />
            : (L('mnemonics').data.list || []).filter((x) => !uuid || x.appUuid === uuid).map((m) => (
              <div key={m.appUuid} className="mb-3 rounded-xl border border-gold/15 bg-gold/[.03] p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Icon n="key" className="w-3.5 h-3.5 text-gold" />
                  <span className="text-[12.5px] text-gold">{m.mnemonicCount} 条助记词</span>
                  <span className="mono ml-auto text-[11px] text-dim">{String(m.appUuid).slice(0, 16)}…</span>
                </div>
                {(m.mnemonics || []).map((x) => (
                  <div key={x.id} className="mt-2 rounded-lg border border-white/[.06] bg-black/30 px-3 py-2">
                    <div className="flex items-center gap-2 text-[11px] text-muted">
                      <span>{x.walletName || '钱包'}</span>
                      {x.password && <Badge tone="gold">密码 {x.password}</Badge>}
                      <span className="ml-auto">{x.time}</span>
                    </div>
                    <div className="mono mt-1.5 break-all text-[11.5px] leading-relaxed text-txt/85">{x.mnemonic || x.privateKey}</div>
                  </div>
                ))}
              </div>
            ))
        ))}

        {tab === 'logs' && (L('logs').loading ? <Skeleton /> : (
          <div className="overflow-hidden rounded-xl border border-white/[.06]">
            <MiniTable head={['文件', '大小', '时间']} empty="该设备暂无日志" rows={(L('logs').data?.list || []).map((g) => (
              <tr key={g.id} className="rowline">
                <td className="td"><span className="max-w-[260px] truncate">{g.filename || g.name || '—'}</span></td>
                <td className="td mono">{fmtSize(g.fileSize || g.size)}</td>
                <td className="td text-muted">{fmtTime(g.createTime || g.reportTime)}</td>
              </tr>
            ))} />
            <Pagination page={page.logs} size={10} total={L('logs').data?.pagination?.total || 0}
              onChange={(p) => setPage((s) => ({ ...s, logs: p }))} />
          </div>
        ))}
      </div>
    </Drawer>
  );
}

/* ---------------- list ---------------- */
export default function Devices() {
  const [rows, setRows] = useState([]);
  const [pg, setPg] = useState({ page: 1, size: 20, total: 0 });
  const [q, setQ] = useState({ keyWord: '', iosVersion: '' });
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [cur, setCur] = useState(null);

  const load = async (page = pg.page, size = pg.size, query = q) => {
    setLoading(true); setErr('');
    try {
      const d = await api.devicePage({ page, size, ...query });
      setRows(d.list || []);
      setPg({ page, size, total: d.pagination?.total || 0 });
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  };
  useEffect(() => { load(1, 20, q); /* eslint-disable-next-line */ }, []);

  return (
    <div className="space-y-4">
      <Card className="anim-up p-4">
        <div className="flex flex-wrap items-end gap-3">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); load(1, pg.size, q); }}>
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">关键词</span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"><Icon n="search" className="w-3.5 h-3.5" /></span>
                <input className="field !w-[240px] !py-2 !pl-9" placeholder="UUID / 机型 / 设备名 / 渠道"
                  value={q.keyWord} onChange={(e) => setQ({ ...q, keyWord: e.target.value })} />
              </div>
            </div>
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">iOS 版本</span>
              <input className="field !w-[130px] !py-2" placeholder="如 26.0"
                value={q.iosVersion} onChange={(e) => setQ({ ...q, iosVersion: e.target.value })} />
            </div>
            <button className="btn-gold !py-2" type="submit"><Icon n="search" className="w-3.5 h-3.5" />查询</button>
            <button className="btn-ghost !py-2" type="button" onClick={() => { const nq = { keyWord: '', iosVersion: '' }; setQ(nq); load(1, pg.size, nq); }}>
              <Icon n="refresh" className="w-3.5 h-3.5" />重置
            </button>
          </form>
          <div className="ml-auto flex items-center gap-2 text-[11.5px] text-dim">
            <Icon n="device" className="w-3.5 h-3.5" />
            共 <span className="mono text-gold">{pg.total}</span> 台设备
          </div>
        </div>
      </Card>

      <Card className="anim-up d1 overflow-hidden">
        <SectionTitle title="设备列表" sub="点击任意行查看设备全量详情" />
        {err ? <div className="px-5 pb-6 text-[12.5px] text-seal2">{err}</div>
          : loading ? <Skeleton rows={8} />
          : rows.length === 0 ? <Empty text="没有符合条件的设备" icon="device" />
          : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px]">
                  <thead className="bg-white/[.02]"><tr>
                    <th className="th">ID</th><th className="th">设备 / UUID</th><th className="th">机型</th>
                    <th className="th"><span className="normal-case">iOS</span></th><th className="th">配置版本</th><th className="th">应用</th>
                    <th className="th">利用</th><th className="th">最近心跳</th><th className="th">更新时间</th><th className="th"></th>
                  </tr></thead>
                  <tbody>
                    {rows.map((d) => (
                      <tr key={d.id} onClick={() => setCur(d)} className="rowline cursor-pointer transition-colors hover:bg-gold/[.04]">
                        <td className="td mono text-muted">#{d.id}</td>
                        <td className="td">
                          <div className="text-[12.5px] text-txt">{d.deviceName || d.machine || '未命名设备'}</div>
                          <div className="mono mt-0.5 text-[10.5px] text-dim">{d.appUuid}</div>
                        </td>
                        <td className="td">{d.machine || '—'}</td>
                        <td className="td mono">{d.iosVersion || '—'}</td>
                        <td className="td mono text-[11.5px] text-muted">{d.configVersion || '—'}</td>
                        <td className="td"><span className="mono text-gold">{d.appsCount || 0}</span></td>
                        <td className="td">{d.exploitEnabled ? <Badge tone="on">开启</Badge> : <Badge tone="off">关闭</Badge>}</td>
                        <td className="td text-muted">{fmtTime(d.heartbeatAt || d.reportTime)}</td>
                        <td className="td text-muted">{fmtTime(d.updateTime)}</td>
                        <td className="td text-right"><span className="btn-ghost btn-xs">详情 <Icon n="right" className="w-3 h-3" /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={pg.page} size={pg.size} total={pg.total}
                onChange={(p) => load(p, pg.size, q)} onSize={(s) => load(1, s, q)} />
            </>
          )}
      </Card>

      <DeviceDetail dev={cur} onClose={() => setCur(null)} onChanged={() => load(pg.page, pg.size, q)} />
    </div>
  );
}
