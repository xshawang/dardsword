import React from 'react';
import { Icon } from './ui';

export const NAV = [
  { key: 'dashboard', label: '总览', icon: 'dash', desc: '全局态势' },
  { key: 'devices', label: '设备管理', icon: 'device', desc: '设备列表与详情' },
  { key: 'chain', label: '投递链', icon: 'layers', desc: '受控设备 / 渠道 / 命令' },
  { key: 'ws', label: 'WhatsApp', icon: 'wa', desc: '会话接入与实时翻译' },
  { key: 'tg', label: 'Telegram', icon: 'tg', desc: '会话接入与实时翻译' },
  { key: 'assets', label: '数据资产', icon: 'folder', desc: '上传 / 备忘录 / 助记词' },
  { key: 'tasks', label: '任务中心', icon: 'task', desc: '调度与执行日志' },
  { key: 'sweep', label: '资金归集', icon: 'wallet', desc: '候选与订单' },
  { key: 'users', label: '用户管理', icon: 'users', desc: '前台账号' },
  { key: 'settings', label: '系统设置', icon: 'settings', desc: '采集 / 引擎 / 日志' },
];

export default function Layout({ page, onNav, person, online, children, onLogout, refreshing }) {
  const cur = NAV.find((n) => n.key === page) || NAV[0];
  return (
    <div className="relative z-10 flex min-h-screen">
      {/* sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col border-r border-white/[.055] bg-ink2/70 backdrop-blur-xl lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-gold/30 bg-gradient-to-b from-gold/20 to-transparent shadow-[0_0_20px_-6px_rgba(230,189,107,.6)]">
            <span className="text-[17px] font-black gold-text">财</span>
          </div>
          <div className="leading-tight">
            <div className="text-[14px] font-bold tracking-wide gold-text">来财iOS@LV025</div>
            <div className="mt-[2px] text-[9.5px] tracking-[.2em] text-dim">CONTROL CONSOLE</div>
          </div>
        </div>

        <nav className="mt-2 flex-1 space-y-1 px-3">
          {NAV.map((n) => (
            <button key={n.key} onClick={() => onNav(n.key)}
              className={`nav-item w-full ${page === n.key ? 'nav-active' : ''}`}>
              <Icon n={n.icon} className="w-[17px] h-[17px]" />
              <span className="font-medium">{n.label}</span>
              {n.key === 'tasks' && online.tasks > 0 && (
                <span className="ml-auto rounded-md bg-gold/15 px-1.5 py-[1px] text-[10.5px] text-gold mono">{online.tasks}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="mx-3 mb-3 rounded-xl border border-white/[.06] bg-white/[.02] p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-muted">
            <span>服务状态</span>
            <span className="flex items-center gap-1 text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" />在线
            </span>
          </div>
          <div className="space-y-1.5 text-[11px] text-dim">
            <div className="flex items-center justify-between"><span>后台 API</span><span className="mono text-emerald-300/90">7000</span></div>
            <div className="flex items-center justify-between"><span>执行引擎</span><span className="mono text-emerald-300/90">7001</span></div>
            <div className="flex items-center justify-between"><span>数据库</span><span className="mono text-emerald-300/90">3306</span></div>
          </div>
        </div>

        <div className="border-t border-white/[.055] p-3">
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg border border-gold/25 bg-gold/10 text-[12px] font-semibold text-gold">
              {(person?.nickName || person?.username || 'A').slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[12.5px] text-txt">{person?.nickName || person?.username || '管理员'}</div>
              <div className="truncate text-[10.5px] text-dim">{person?.username || 'admin'}</div>
            </div>
            <button className="rounded-lg p-1.5 text-dim transition hover:bg-seal/10 hover:text-seal2" title="退出登录" onClick={onLogout}>
              <Icon n="logout" className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[.055] bg-ink/80 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="lg:hidden grid h-8 w-8 place-items-center rounded-lg border border-gold/25 bg-gold/10 text-[13px] font-black gold-text">财</div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-[16px] font-semibold tracking-wide text-txt">{cur.label}</h1>
                  <span className="hidden rounded-md border border-white/10 px-1.5 py-[1px] text-[10.5px] text-dim sm:inline">{cur.desc}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-dim">
                  <span>来财iOS@LV025</span><span className="text-white/15">/</span><span>{cur.label}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-xl border border-white/[.07] bg-white/[.02] px-3 py-1.5 text-[11.5px] text-muted sm:flex">
                <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${refreshing ? 'animate-pulse' : ''}`} />
                {refreshing ? '同步中' : '数据实时'}
              </div>
              <button className="btn-ghost !px-2.5" onClick={() => onNav(page, true)} title="刷新当前页">
                <Icon n="refresh" className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
          {/* mobile nav */}
          <div className="flex flex-wrap gap-1 border-t border-white/[.04] px-3 py-2 lg:hidden">
            {NAV.map((n) => (
              <button key={n.key} onClick={() => onNav(n.key)}
                className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] ${page === n.key ? 'bg-gold/15 text-gold' : 'text-muted'}`}>{n.label}</button>
            ))}
          </div>
        </header>
        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6">{children}</main>
        <footer className="border-t border-white/[.045] px-6 py-4 text-[11px] text-dim">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>来财iOS@LV025 · 管理控制台 · 数据直连后端接口</span>
            <span className="mono">build 2026.11.12</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
