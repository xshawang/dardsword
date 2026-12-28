import React, { useEffect, useState } from 'react';
import api from '../api';
import { Card, SectionTitle, Icon, Badge, Empty, Skeleton, Pagination, fmtTime, fmtNum } from '../components/ui';

export default function Users() {
  const [rows, setRows] = useState([]);
  const [pg, setPg] = useState({ page: 1, size: 20, total: 0 });
  const [kw, setKw] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = async (p = 1, size = pg.size, keyWord = kw) => {
    setLoading(true); setErr('');
    try {
      const d = await api.userPage({ page: p, size, keyWord });
      setRows(d.list || []); setPg({ page: p, size, total: d.pagination?.total || 0 });
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  };
  useEffect(() => { load(1); }, []);

  return (
    <div className="space-y-4">
      <Card className="anim-up p-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); load(1, pg.size, kw); }}>
          <div>
            <span className="mb-1.5 block text-[11.5px] text-muted">关键词</span>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim"><Icon n="search" className="w-3.5 h-3.5" /></span>
              <input className="field !w-[260px] !py-2 !pl-9" placeholder="昵称 / 手机号" value={kw} onChange={(e) => setKw(e.target.value)} />
            </div>
          </div>
          <button className="btn-gold !py-2" type="submit"><Icon n="search" className="w-3.5 h-3.5" />查询</button>
          <div className="ml-auto text-[11.5px] text-dim">共 <span className="mono text-gold">{fmtNum(pg.total)}</span> 个前台账号</div>
        </form>
      </Card>

      <Card className="anim-up d1 overflow-hidden">
        <SectionTitle title="前台用户" sub="控制端 App 的登录账号" />
        {err ? <div className="px-5 pb-6 text-[12.5px] text-seal2">{err}</div>
          : loading ? <Skeleton rows={6} />
          : rows.length === 0 ? <Empty text="暂无用户" icon="users" /> : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px]">
                  <thead className="bg-white/[.02]"><tr>
                    <th className="th">ID</th><th className="th">用户</th><th className="th">手机号</th>
                    <th className="th">登录方式</th><th className="th">状态</th><th className="th">创建时间</th><th className="th">更新时间</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((u) => (
                      <tr key={u.id} className="rowline hover:bg-gold/[.03]">
                        <td className="td mono text-muted">#{u.id}</td>
                        <td className="td">
                          <div className="flex items-center gap-2.5">
                            <div className="grid h-7 w-7 place-items-center overflow-hidden rounded-lg border border-white/[.08] bg-white/[.03] text-[11px] text-muted">
                              {u.avatarUrl ? <img src={u.avatarUrl} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : (u.nickName || 'U').slice(0, 1)}
                            </div>
                            <span className="text-txt">{u.nickName || '未设置昵称'}</span>
                          </div>
                        </td>
                        <td className="td mono">{u.phone || '—'}</td>
                        <td className="td"><Badge tone="off">{u.loginType === 0 ? '账号' : u.loginType === 1 ? '微信' : '手机'}</Badge></td>
                        <td className="td">{u.status === 1 ? <Badge tone="on">正常</Badge> : <Badge tone="red">禁用</Badge>}</td>
                        <td className="td text-muted">{fmtTime(u.createTime)}</td>
                        <td className="td text-muted">{fmtTime(u.updateTime)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={pg.page} size={pg.size} total={pg.total} onChange={(p) => load(p)} onSize={(s) => load(1, s)} />
            </>
          )}
      </Card>
    </div>
  );
}
