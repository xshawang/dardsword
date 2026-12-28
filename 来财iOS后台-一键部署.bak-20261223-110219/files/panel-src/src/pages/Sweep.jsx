import React, { useEffect, useState } from 'react';
import api from '../api';
import {
  Card, SectionTitle, Icon, Badge, Empty, Skeleton, Pagination, Modal,
  useToast, fmtTime, CopyBtn,
} from '../components/ui';

export default function Sweep() {
  const [tab, setTab] = useState('candidates');
  const [cand, setCand] = useState([]);
  const [cpg, setCpg] = useState({ page: 1, size: 15, total: 0 });
  const [orders, setOrders] = useState([]);
  const [opg, setOpg] = useState({ page: 1, size: 15, total: 0 });
  const [setting, setSetting] = useState({ toAddress: '' });
  const [editAddr, setEditAddr] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(null);
  const toast = useToast();

  const loadCand = async (p = cpg.page, size = cpg.size) => {
    setLoading(true); setErr('');
    try { const d = await api.sweepCandidates({ page: p, size }); const list = d.list || []; setCand(list); setCpg({ page: p, size, total: d.pagination?.total ?? list.length }); }
    catch (e) { setErr(e.message); setCand([]); } finally { setLoading(false); }
  };
  const loadOrders = async (p = 1) => {
    setLoading(true); setErr('');
    try { const d = await api.sweepOrders({ page: p, size: 15 }); const list = d.list || []; setOrders(list); setOpg({ page: p, size: 15, total: d.pagination?.total ?? list.length }); }
    catch (e) { setErr(e.message); setOrders([]); } finally { setLoading(false); }
  };
  useEffect(() => {
    api.sweepSetting().then((d) => { setSetting(d || {}); }).catch(() => {});
    loadCand(1);
  }, []);
  useEffect(() => { if (tab === 'orders') loadOrders(1); /* eslint-disable-next-line */ }, [tab]);

  const saveAddr = async () => {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{20,40}$/.test(editAddr.trim())) return toast('请输入合法的 TRON 地址', 'err');
    setSaving(true);
    try {
      await api.sweepSettingSave({ toAddress: editAddr.trim() });
      setSetting({ ...setting, toAddress: editAddr.trim() });
      toast('收款地址已保存');
    } catch (e) { toast(e.message, 'err'); } finally { setSaving(false); }
  };

  const placeOrder = async () => {
    const row = confirm;
    setSaving(true);
    try {
      await api.sweepOrder({ recoverJobId: row.recoverJobId, appUuid: row.appUuid, toAddress: setting.toAddress });
      toast('归集订单已创建'); setConfirm(null); loadCand(cpg.page); loadOrders(1);
    } catch (e) { toast(e.message, 'err'); } finally { setSaving(false); }
  };

  const sweepable = cand.filter((c) => c.canSweep).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="anim-up p-5">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[11.5px] font-medium tracking-wide text-muted">归集收款地址</div>
              <div className="mono mt-2 break-all text-[15px] text-gold">{setting.toAddress || '未配置'}</div>
              <div className="mt-2 text-[11px] text-dim">所有归集订单的 USDT 都会打到这个地址</div>
            </div>
            <div className="flex gap-2">
              <CopyBtn text={setting.toAddress} />
              <button className="btn-ghost btn-xs" onClick={() => setEditAddr(setting.toAddress || '')}><Icon n="settings" className="w-3 h-3" />修改</button>
            </div>
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-4">
          <Card className="anim-up d1 p-4">
            <div className="text-[11.5px] text-muted">候选钱包</div>
            <div className="kpi-num mt-2 text-[24px] font-bold text-txt">{cpg.total}</div>
          </Card>
          <Card className="anim-up d2 p-4">
            <div className="text-[11.5px] text-muted">当前页可归集</div>
            <div className="kpi-num mt-2 text-[24px] font-bold text-emerald-300">{sweepable}</div>
          </Card>
        </div>
      </div>

      <Card className="anim-up d2 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-5 py-3.5">
          <div className="flex gap-1">
            {[['candidates', '候选钱包'], ['orders', '归集订单']].map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)}
                className={`rounded-lg px-3 py-1.5 text-[12.5px] transition ${tab === k ? 'bg-gold/12 text-gold' : 'text-muted hover:text-txt'}`}>{l}</button>
            ))}
          </div>
          <button className="btn-ghost btn-xs" onClick={() => (tab === 'candidates' ? loadCand(cpg.page) : loadOrders(opg.page))}>
            <Icon n="refresh" className="w-3 h-3" />刷新
          </button>
        </div>

        {err ? <div className="px-5 py-6 text-[12.5px] text-seal2">{err}</div>
          : loading ? <Skeleton rows={7} />
          : tab === 'candidates' ? (
            cand.length === 0 ? <Empty text="暂无候选钱包（需要先有爆破任务回捞资产）" icon="wallet" /> : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px]">
                    <thead className="bg-white/[.02]"><tr>
                      <th className="th">钱包</th><th className="th">TRX 地址</th><th className="th">USDT</th>
                      <th className="th">TRX</th><th className="th">手续费缺口</th><th className="th">可归集</th>
                      <th className="th">设备</th><th className="th text-right">操作</th>
                    </tr></thead>
                    <tbody>
                      {cand.map((c) => (
                        <tr key={c.recoverJobId} className="rowline hover:bg-gold/[.03]">
                          <td className="td">
                            <div className="text-[12.5px] text-txt">{c.walletName || '—'}</div>
                            <div className="mono mt-0.5 text-[10.5px] text-dim">{c.filename}</div>
                          </td>
                          <td className="td"><div className="flex items-center gap-1.5">
                            <span className="mono max-w-[170px] truncate text-[11px] text-muted">{c.trxAddress || '—'}</span>
                            {c.trxAddress && <CopyBtn text={c.trxAddress} />}
                          </div></td>
                          <td className="td"><span className={`mono ${c.usdtBalance > 0 ? 'text-emerald-300' : 'text-muted'}`}>{c.usdtBalance ?? 0}</span></td>
                          <td className="td mono text-muted">{c.trxBalance ?? 0}</td>
                          <td className="td mono text-[11.5px]">{c.trxShortage > 0 ? <span className="text-seal2">缺 {c.trxShortage}</span> : <span className="text-dim">—</span>}</td>
                          <td className="td">{c.canSweep ? <Badge tone="on">可归集</Badge> : <Badge tone="off">否</Badge>}</td>
                          <td className="td text-[11px] text-muted">{c.machine || '—'} <span className="text-dim">{c.iosVersion || ''}</span></td>
                          <td className="td text-right">
                            <button className="btn-ghost btn-xs" disabled={!c.canSweep} onClick={() => setConfirm(c)}>下单归集</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={cpg.page} size={cpg.size} total={cpg.total} onChange={(p) => loadCand(p)} onSize={(s) => loadCand(1, s)} />
              </>
            )
          ) : (
            orders.length === 0 ? <Empty text="暂无归集订单" icon="wallet" /> : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px]">
                    <thead className="bg-white/[.02]"><tr>
                      <th className="th">订单</th><th className="th">钱包</th><th className="th">金额</th>
                      <th className="th">状态</th><th className="th">TX</th><th className="th">时间</th>
                    </tr></thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id} className="rowline hover:bg-gold/[.03]">
                          <td className="td mono text-muted">#{o.id}</td>
                          <td className="td">{o.walletName || o.trxAddress || '—'}</td>
                          <td className="td mono text-gold">{o.amount ?? o.usdtAmount ?? '—'}</td>
                          <td className="td"><Badge tone={o.status === 'success' || o.status === 1 ? 'on' : 'gold'}>{o.status ?? '—'}</Badge></td>
                          <td className="td mono text-[10.5px] text-dim">{String(o.txid || o.txHash || '—').slice(0, 16)}</td>
                          <td className="td text-muted">{fmtTime(o.createTime)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={opg.page} size={opg.size} total={opg.total} onChange={(p) => loadOrders(p)} />
              </>
            )
          )}
      </Card>

      <Modal open={editAddr !== null} onClose={() => setEditAddr(null)} title="修改归集收款地址" width="max-w-md"
        footer={<>
          <button className="btn-ghost" onClick={() => setEditAddr(null)}>取消</button>
          <button className="btn-gold" onClick={() => { saveAddr(); }} disabled={saving}>{saving ? '保存中…' : '保存'}</button>
        </>}>
        <label className="block text-[12px] text-muted">TRON (TRC20) 收款地址</label>
        <input className="field mono mt-2" value={editAddr || ''} onChange={(e) => setEditAddr(e.target.value)} placeholder="T 开头的 TRON 地址" />
        <p className="mt-2 text-[11px] text-dim">保存后新发起的归集订单将使用该地址，历史订单不受影响。</p>
      </Modal>

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="确认归集" width="max-w-md"
        footer={<>
          <button className="btn-ghost" onClick={() => setConfirm(null)}>取消</button>
          <button className="btn-gold" onClick={placeOrder} disabled={saving}>{saving ? '提交中…' : '确认下单'}</button>
        </>}>
        <div className="space-y-2 text-[12.5px] text-txt/85">
          <p>钱包：<span className="text-gold">{confirm?.walletName}</span></p>
          <p>地址：<span className="mono break-all text-[11.5px] text-muted">{confirm?.trxAddress}</span></p>
          <p>可归集 USDT：<span className="mono text-emerald-300">{confirm?.usdtBalance}</span></p>
          <p>收款到：<span className="mono break-all text-[11.5px] text-gold">{setting.toAddress}</span></p>
        </div>
      </Modal>
    </div>
  );
}
