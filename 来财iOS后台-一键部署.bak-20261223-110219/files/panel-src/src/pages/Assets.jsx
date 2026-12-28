import React, { useEffect, useState } from 'react';
import api from '../api';
import {
  Card, SectionTitle, Icon, Badge, Empty, Skeleton, Pagination, Tabs,
  useToast, fmtTime, fmtSize, CopyBtn, Drawer,
} from '../components/ui';

export default function Assets() {
  const [tab, setTab] = useState('uploads');
  const [devices, setDevices] = useState([]);
  const [uuid, setUuid] = useState('');
  const [kw, setKw] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [pg, setPg] = useState({ page: 1, size: 15, total: 0 });
  const [rows, setRows] = useState([]);
  const [preview, setPreview] = useState(null);
  const toast = useToast();

  useEffect(() => {
    api.deviceList({}).then((d) => {
      const list = d.list || d || [];
      setDevices(list);
      if (list[0]) setUuid(list[0].appUuid);
    }).catch(() => {});
  }, []);

  const load = async (p = 1, size = pg.size) => {
    if (tab === 'uploads' && !uuid) { setRows([]); return; }
    setLoading(true); setErr('');
    try {
      if (tab === 'uploads') {
        const d = await api.deviceUploads({ appUuid: uuid, page: p, size });
        setRows(d.list || []); setPg({ page: p, size, total: d.pagination?.total || 0 });
      } else if (tab === 'notes') {
        const d = await api.deviceNotes(kw); setRows(d.list || []); setPg({ page: 1, size: 999, total: d.total || (d.list || []).length });
      } else if (tab === 'chatpacks') {
        const d = await api.deviceChatpacks(kw); setRows(d.list || []); setPg({ page: 1, size: 999, total: d.total || (d.list || []).length });
      } else {
        const d = await api.mnemonics(kw); setRows(d.list || []); setPg({ page: 1, size: 999, total: d.total || (d.list || []).length });
      }
    } catch (e) { setErr(e.message); setRows([]); } finally { setLoading(false); }
  };

  useEffect(() => { load(1); /* eslint-disable-next-line */ }, [tab, uuid]);

  const openContent = async (u) => {
    setPreview({ loading: true, file: u });
    try { const d = await api.uploadContent(u.id); setPreview({ file: u, data: d }); }
    catch (e) { setPreview({ file: u, error: e.message }); }
  };

  const totalMnemonic = rows.reduce((a, x) => a + (x.mnemonicCount || 0), 0);

  return (
    <div className="space-y-4">
      <Card className="anim-up overflow-hidden">
        <Tabs active={tab} onChange={(k) => { setTab(k); setPg({ page: 1, size: 15, total: 0 }); }}
          tabs={[
            { key: 'uploads', label: '上传文件' },
            { key: 'notes', label: '备忘录' },
            { key: 'chatpacks', label: 'TG / WS 聊天包' },
            { key: 'mnemonics', label: '助记词' },
          ]} />
        <div className="flex flex-wrap items-end gap-3 px-5 py-4">
          {tab === 'uploads' ? (
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">选择设备</span>
              <select className="field !w-[340px] !py-2" value={uuid} onChange={(e) => setUuid(e.target.value)}>
                {devices.length === 0 && <option value="">加载中…</option>}
                {devices.map((d) => (
                  <option key={d.appUuid} value={d.appUuid}>
                    {(d.deviceName || d.machine || '未命名') + ' · ' + d.appUuid}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <span className="mb-1.5 block text-[11.5px] text-muted">{tab === 'mnemonics' ? '按设备 UUID / 钱包名搜索' : '按设备 UUID / 文件名搜索'}</span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"><Icon n="search" className="w-3.5 h-3.5" /></span>
                <input className="field !w-[340px] !py-2 !pl-9" placeholder="留空 = 全部" value={kw}
                  onChange={(e) => setKw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load(1)} />
              </div>
            </div>
          )}
          <button className="btn-gold !py-2" onClick={() => load(1)}><Icon n="refresh" className="w-3.5 h-3.5" />刷新</button>
          <div className="ml-auto text-[11.5px] text-dim">
            {tab === 'mnemonics' ? <>共 <span className="mono text-gold">{totalMnemonic}</span> 条助记词</>
              : <>共 <span className="mono text-gold">{pg.total}</span> 条记录</>}
          </div>
        </div>
      </Card>

      <Card className="anim-up d1 overflow-hidden">
        <SectionTitle
          title={{ uploads: '上传文件', notes: '备忘录采集', chatpacks: 'TG / WS 聊天包', mnemonics: '助记词资产' }[tab]}
          sub={{ uploads: '设备上报的压缩包 / 数据库 / 明文文件', notes: '从 Apple 备忘录容器提取的笔记', chatpacks: 'Telegram / WhatsApp 会话数据包', mnemonics: '爆破任务回捞的助记词与私钥' }[tab]} />

        {err ? <div className="px-5 pb-6 text-[12.5px] text-seal2">{err}</div>
          : loading ? <Skeleton rows={7} />
          : rows.length === 0 ? <Empty text="暂无数据" icon="folder" />
          : tab === 'uploads' ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead className="bg-white/[.02]"><tr>
                    <th className="th">文件</th><th className="th">类型</th><th className="th">Bundle</th>
                    <th className="th">大小</th><th className="th">MD5</th><th className="th">时间</th><th className="th"></th>
                  </tr></thead>
                  <tbody>
                    {rows.map((u) => (
                      <tr key={u.id} className="rowline hover:bg-gold/[.03]">
                        <td className="td"><div className="flex items-center gap-2"><Icon n="folder" className="w-3.5 h-3.5 text-gold/70" /><span className="max-w-[240px] truncate">{u.filename}</span></div></td>
                        <td className="td"><Badge tone="off">{u.kind}</Badge></td>
                        <td className="td mono text-[11px] text-muted">{u.bundleId || '—'}</td>
                        <td className="td mono">{fmtSize(u.fileSize)}</td>
                        <td className="td mono text-[10.5px] text-dim">{String(u.fileMd5 || '').slice(0, 10)}…</td>
                        <td className="td text-muted">{fmtTime(u.createTime)}</td>
                        <td className="td text-right"><button className="btn-ghost btn-xs" onClick={() => openContent(u)}>查看</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={pg.page} size={pg.size} total={pg.total} onChange={(p) => load(p)} onSize={(s) => load(1, s)} />
            </>
          ) : tab === 'notes' ? (
            <div className="space-y-3 p-5">
              {rows.map((n) => (
                <div key={n.uploadId} className="rounded-xl border border-white/[.06] bg-white/[.02] p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] text-txt">{n.filename}</span>
                    <Badge tone="gold">{n.notesCount || 0} 条</Badge>
                    <span className="mono ml-auto text-[11px] text-dim">{String(n.appUuid).slice(0, 20)}</span>
                  </div>
                  {n.notesError && <div className="mt-2 text-[11px] text-dim">{n.notesError}</div>}
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {(n.notes || []).slice(0, 8).map((t, i) => (
                      <div key={i} className="rounded-lg border border-white/[.05] bg-black/25 px-3 py-2 text-[12px] text-txt/80">
                        {t.title || t.content || JSON.stringify(t)}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : tab === 'chatpacks' ? (
            <div className="space-y-2 p-5">
              {rows.map((c) => (
                <div key={c.uploadId || c.id} className="flex items-center justify-between rounded-xl border border-white/[.06] bg-white/[.02] px-4 py-3">
                  <div>
                    <div className="text-[12.5px] text-txt">{c.filename}</div>
                    <div className="mono mt-0.5 text-[11px] text-dim">{String(c.appUuid).slice(0, 20)} · {fmtTime(c.reportTime)}</div>
                  </div>
                  <Badge tone="gold">{c.kind || 'chatpack'}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3 p-5">
              {rows.map((m) => (
                <div key={m.appUuid} className="rounded-xl border border-gold/15 bg-gold/[.025] p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <Icon n="key" className="w-3.5 h-3.5 text-gold" />
                    <span className="text-[12.5px] text-gold">{m.mnemonicCount} 条</span>
                    <span className="mono ml-auto text-[11px] text-dim">{m.appUuid}</span>
                  </div>
                  {(m.mnemonics || []).map((x) => (
                    <div key={x.id} className="mt-2 rounded-lg border border-white/[.06] bg-black/30 p-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                        <span className="text-txt/80">{x.walletName || '钱包'}</span>
                        {x.password && <Badge tone="gold">密码 {x.password}</Badge>}
                        {x.trxAddress && <span className="mono text-[10.5px] text-dim">{x.trxAddress}</span>}
                        <span className="ml-auto">{x.time}</span>
                      </div>
                      <div className="mono mt-2 break-all text-[11.5px] leading-relaxed text-txt/85">{x.mnemonic || x.privateKey}</div>
                      <div className="mt-2 flex justify-end"><CopyBtn text={x.mnemonic || x.privateKey} /></div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
      </Card>

      <Drawer open={!!preview} onClose={() => setPreview(null)} title={preview?.file?.filename || '文件内容'} sub={preview?.file?.filePath} width="w-full max-w-[760px]">
        <div className="p-5">
          {preview?.loading ? <Skeleton rows={6} /> : preview?.error ? <Empty text={preview.error} /> : (
            <pre className="max-h-[70vh] overflow-auto rounded-xl border border-white/[.07] bg-black/40 p-4 text-[11.5px] leading-relaxed text-txt/80 mono whitespace-pre-wrap break-all">
              {typeof preview?.data === 'string' ? preview.data : JSON.stringify(preview?.data, null, 2)}
            </pre>
          )}
        </div>
      </Drawer>
    </div>
  );
}
