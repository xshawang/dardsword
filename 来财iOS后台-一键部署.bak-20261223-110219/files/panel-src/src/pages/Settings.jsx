import React, { useEffect, useState } from 'react';
import api from '../api';
import {
  Card, SectionTitle, Icon, Badge, Empty, Skeleton, Pagination, Switch,
  CopyBtn, useToast, fmtTime,
} from '../components/ui';

export default function Settings() {
  const [cfg, setCfg] = useState(null);
  const [collect, setCollect] = useState(null);
  const [bundles, setBundles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [logs, setLogs] = useState([]);
  const [pg, setPg] = useState({ page: 1, size: 15, total: 0 });
  const [err, setErr] = useState('');
  const toast = useToast();

  const loadCfg = async () => {
    try { setCfg(await api.recoverConfig()); } catch (e) { setErr(e.message); }
  };
  const loadCollect = async () => {
    try {
      const d = await api.collectInfo();
      setCollect(d);
      setBundles((d?.catalog || []).map((c) => c.bundle));
    } catch (e) { setErr(e.message); }
  };
  const loadLogs = async (p = 1) => {
    try {
      const d = await api.sysLogPage({ page: p, size: 15 });
      setLogs(d.list || []); setPg({ page: p, size: 15, total: d.pagination?.total || 0 });
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { loadCfg(); loadCollect(); loadLogs(1); }, []);

  const saveCollect = async () => {
    setSaving(true);
    try { await api.collectSave({ bundles }); toast('采集目录已保存并下发'); }
    catch (e) { toast(e.message, 'err'); } finally { setSaving(false); }
  };

  const toggleBundle = (b) => setBundles((s) => (s.includes(b) ? s.filter((x) => x !== b) : [...s, b]));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="anim-up p-5">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-[14px] font-semibold text-txt">执行引擎对接</h3>
              <p className="mt-1 text-[11.5px] text-muted">后台把爆破 / 钱包任务提交到这个服务</p>
            </div>
            <span className="badge-on"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />已连接</span>
          </div>
          {!cfg ? <div className="mt-4"><Skeleton rows={3} /></div> : (
            <div className="mt-4 space-y-2.5">
              {[['服务地址', cfg.baseUrl], ['API Key', cfg.apiKey], ['并发 Workers', cfg.workers]].map(([k, v]) => (
                <div key={k} className="flex items-center gap-3 rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-2.5">
                  <span className="w-[92px] shrink-0 text-[11.5px] text-muted">{k}</span>
                  <span className="mono min-w-0 flex-1 truncate text-[11.5px] text-txt/85">{v || '—'}</span>
                  {v && <CopyBtn text={String(v)} />}
                </div>
              ))}
              <p className="pt-1 text-[11px] text-dim">配置来自后端 config，修改需在服务端进行，面板仅作核对。</p>
            </div>
          )}
        </Card>

        <Card className="anim-up d1 p-5">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-[14px] font-semibold text-txt">采集目录</h3>
              <p className="mt-1 text-[11.5px] text-muted">控制端按此清单抓取应用容器数据</p>
            </div>
            <button className="btn-gold btn-xs" onClick={saveCollect} disabled={saving}>
              {saving ? '保存中…' : '保存下发'}
            </button>
          </div>
          {!collect ? <div className="mt-4"><Skeleton rows={5} /></div> : (
            <div className="mt-4 max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
              {(collect.catalog || []).map((c) => (
                <div key={c.bundle} className="flex items-center justify-between gap-3 rounded-lg border border-white/[.05] bg-white/[.015] px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] text-txt">{c.name}</div>
                    <div className="mono truncate text-[10.5px] text-dim">{c.bundle}</div>
                  </div>
                  <Switch checked={bundles.includes(c.bundle)} onChange={() => toggleBundle(c.bundle)} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="anim-up d2 overflow-hidden">
        <SectionTitle title="操作审计日志" sub="所有管理员接口调用记录" right={
          <button className="btn-ghost btn-xs" onClick={() => loadLogs(pg.page)}><Icon n="refresh" className="w-3 h-3" />刷新</button>
        } />
        {err ? <div className="px-5 pb-6 text-[12.5px] text-seal2">{err}</div>
          : logs.length === 0 ? <Empty text="暂无日志" icon="log" /> : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead className="bg-white/[.02]"><tr>
                    <th className="th">时间</th><th className="th">操作人</th><th className="th">接口</th><th className="th">参数</th><th className="th">IP</th>
                  </tr></thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id} className="rowline hover:bg-gold/[.03]">
                        <td className="td text-muted">{fmtTime(l.createTime)}</td>
                        <td className="td">{l.name || '系统'}</td>
                        <td className="td mono text-[11.5px] text-gold/90">{l.action}</td>
                        <td className="td mono max-w-[280px] truncate text-[10.5px] text-dim">{JSON.stringify(l.params || {})}</td>
                        <td className="td mono text-[11px] text-muted">{l.ip}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={pg.page} size={pg.size} total={pg.total} onChange={(p) => loadLogs(p)} />
            </>
          )}
      </Card>
    </div>
  );
}
