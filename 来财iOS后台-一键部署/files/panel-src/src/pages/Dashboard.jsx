import React, { useEffect, useState } from 'react';
import api from '../api';
import { Card, SectionTitle, Icon, Skeleton, Empty, Badge, fmtTime, fmtNum } from '../components/ui';

function Kpi({ label, value, sub, icon, tone = 'gold', delay = '' }) {
  const tones = {
    gold: 'from-gold/[.14] to-transparent border-gold/20 text-gold',
    red: 'from-seal/[.14] to-transparent border-seal/25 text-seal2',
    green: 'from-emerald-400/[.12] to-transparent border-emerald-400/20 text-emerald-300',
    blue: 'from-sky-400/[.12] to-transparent border-sky-400/20 text-sky-300',
  };
  return (
    <Card className={`anim-up ${delay} p-4 sm:p-5`}>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[12px] font-medium tracking-wide text-muted">{label}</div>
          <div className="kpi-num mt-2.5 text-[24px] font-bold leading-none text-txt sm:text-[30px]">{value}</div>
          {sub && <div className="mt-2 text-[11.5px] text-dim">{sub}</div>}
        </div>
        <div className={`grid h-8 w-8 place-items-center rounded-lg border bg-gradient-to-b sm:h-10 sm:w-10 sm:rounded-xl ${tones[tone]}`}>
          <Icon n={icon} className="w-[18px] h-[18px]" />
        </div>
      </div>
    </Card>
  );
}

export default function Dashboard({ onGo }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = async () => {
    setLoading(true); setErr('');
    try {
      const [dev, devRecent, task, taskRecent, orders, mn, logs] = await Promise.all([
        api.devicePage({ page: 1, size: 1 }),
        api.devicePage({ page: 1, size: 5 }),
        api.taskPage({ page: 1, size: 1 }),
        api.taskPage({ page: 1, size: 7 }),
        api.sweepOrders({ page: 1, size: 1 }),
        api.mnemonics(''),
        api.sysLogPage({ page: 1, size: 8 }),
      ]);
      const devices = devRecent.list || [];
      const appsSum = devices.reduce((a, d) => a + (d.appsCount || 0), 0);
      const mnemonicTotal = (mn.list || []).reduce((a, x) => a + (x.mnemonicCount || 0), 0);
      setData({
        devTotal: dev.pagination?.total ?? 0,
        taskTotal: task.pagination?.total ?? 0,
        orderTotal: orders.pagination?.total ?? 0,
        mnemonicTotal,
        devices,
        tasks: taskRecent.list || [],
        tasksTotalSample: taskRecent.pagination?.total ?? 0,
        logs: logs.list || [],
        appsSum,
        running: (taskRecent.list || []).filter((t) => t.status === 1).length,
      });
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  if (err) return <Card className="p-6 text-[13px] text-seal2">加载失败：{err}</Card>;
  if (loading || !data) return <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Card key={i} className="p-5"><Skeleton rows={2} /></Card>)}</div>;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="设备总数" value={fmtNum(data.devTotal)} sub="已接入控制端的设备" icon="device" tone="gold" />
        <Kpi label="任务总数" value={fmtNum(data.taskTotal)} sub="调度器中注册的全部任务" icon="task" tone="red" delay="d1" />
        <Kpi label="归集订单" value={fmtNum(data.orderTotal)} sub="USDT 归集下单记录" icon="wallet" tone="green" delay="d2" />
        <Kpi label="助记词资产" value={fmtNum(data.mnemonicTotal)} sub="爆破回捞的助记词条数" icon="key" tone="blue" delay="d3" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Card className="anim-up d2 overflow-hidden">
          <SectionTitle title="最近接入设备" sub="按更新时间倒序" right={
            <button className="btn-ghost btn-xs" onClick={() => onGo('devices')}>全部设备 <Icon n="right" className="w-3 h-3" /></button>
          } />
          {data.devices.length === 0 ? <Empty text="还没有设备接入" icon="device" /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead className="bg-white/[.02]"><tr>
                  <th className="th">设备 / UUID</th><th className="th">机型</th><th className="th">iOS</th><th className="th">应用</th><th className="th">最近心跳</th>
                </tr></thead>
                <tbody>
                  {data.devices.map((d) => (
                    <tr key={d.id} className="rowline transition-colors hover:bg-gold/[.035]">
                      <td className="td">
                        <div className="flex items-center gap-2.5">
                          <div className="grid h-7 w-7 place-items-center rounded-lg border border-white/[.07] bg-white/[.03] text-dim"><Icon n="device" className="w-3.5 h-3.5" /></div>
                          <div>
                            <div className="text-[12.5px] text-txt">{d.deviceName || d.machine || '未命名设备'}</div>
                            <div className="mono mt-0.5 text-[10.5px] text-dim">{String(d.appUuid).slice(0, 18)}…</div>
                          </div>
                        </div>
                      </td>
                      <td className="td">{d.machine || '—'}</td>
                      <td className="td"><span className="mono">{d.iosVersion || '—'}</span></td>
                      <td className="td"><span className="mono text-gold">{d.appsCount || 0}</span></td>
                      <td className="td text-muted">{fmtTime(d.heartbeatAt || d.reportTime)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="anim-up d3 overflow-hidden">
          <SectionTitle title="任务概览" sub="调度器中的任务状态" right={
            <button className="btn-ghost btn-xs" onClick={() => onGo('tasks')}>任务中心 <Icon n="right" className="w-3 h-3" /></button>
          } />
          {data.tasks.length === 0 ? <Empty text="暂无任务" icon="task" /> : (
            <div className="divide-y divide-white/[.045]">
              {data.tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] text-txt">{t.name}</div>
                    <div className="mono mt-0.5 text-[10.5px] text-dim">#{t.id} · every {t.every ? `${Math.round(t.every / 1000)}s` : '—'}</div>
                  </div>
                  <Badge tone={t.status === 1 ? 'on' : 'off'}>{t.status === 1 ? '运行' : '停止'}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="anim-up d4 overflow-hidden">
        <SectionTitle title="操作审计流" sub="管理员最近操作记录" />
        {data.logs.length === 0 ? <Empty text="暂无操作记录" icon="log" /> : (
          <div className="divide-y divide-white/[.045]">
            {data.logs.map((l) => (
              <div key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-[12px]">
                <span className="mono w-[132px] shrink-0 text-[11px] text-dim">{fmtTime(l.createTime)}</span>
                <span className="rounded-md border border-white/[.07] bg-white/[.03] px-1.5 py-[1px] text-[10.5px] text-muted">{l.name || '系统'}</span>
                <span className="mono truncate text-[11.5px] text-gold/90">{l.action}</span>
                <span className="ml-auto hidden shrink-0 text-[10.5px] text-dim sm:block">{l.ip}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
