import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/* ---------------- Icons ---------------- */
const P = {
  dash: 'M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zM13 3v6h8V3h-8z',
  device: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm5 15a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
  task: 'M9 3h6a1 1 0 0 1 1 1v1h2a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2V4a1 1 0 0 1 1-1zm-1 9 2.2 2.2L15 9.5',
  wallet: 'M3 8a3 3 0 0 1 3-3h12a2 2 0 0 1 2 2v2h-1a3 3 0 0 0 0 6h1v2a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V8zm15 4a1 1 0 1 0 0 2h2v-2h-2z',
  users: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 8a8 8 0 0 1 16 0H4z',
  settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM4.2 9.3a8 8 0 0 1 1-1.7L4 5.4l2.1-2.1 2.2 1.2a8 8 0 0 1 1.7-1L10.5 1h3l.5 2.5c.6.2 1.2.6 1.7 1l2.2-1.2L20 5.4l-1.2 2.2c.4.5.8 1.1 1 1.7L22 10v3l-2.5.5c-.2.6-.6 1.2-1 1.7L20 18.6 17.9 20.7l-2.2-1.2a8 8 0 0 1-1.7 1L13.5 23h-3l-.5-2.5a8 8 0 0 1-1.7-1l-2.2 1.2L4 18.6l1.2-2.2a8 8 0 0 1-1-1.7L2 13v-3l2.2-.7z',
  logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M16 8l4 4-4 4M20 12H9',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M10 4a6 6 0 1 0 3.5 10.9L19 20.4 20.4 19l-5.5-5.5A6 6 0 0 0 10 4z',
  refresh: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  check: 'M4 12.5 9 17.5 20 6.5',
  alert: 'M12 3l9 16H3l9-16zm0 5v5m0 3v.5',
  copy: 'M9 9V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-4M5 9h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  power: 'M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0',
  play: 'M7 4l13 8-13 8V4z',
  stop: 'M6 6h12v12H6z',
  dl: 'M12 3v12m0 0l4-4m-4 4l-4-4M4 19h16',
  key: 'M14 7a4 4 0 1 0-3.5 6H12l-1 1v2H9v2H7v2H4v-3l7-7a4 4 0 0 1 3-3z',
  note: 'M6 3h9l4 4v14H6V3zm9 0v4h4M9 12h7M9 16h7',
  tg: 'M21 4 3 11l5 2 2 6 3-4 5 3 3-14z',
  wa: 'M12 3a9 9 0 0 0-7.74 13.6L3 21l4.5-1.3A9 9 0 1 0 12 3zm0 1.8a7.2 7.2 0 1 1-3.7 13.4l-.5-.3-2.4.7.7-2.3-.3-.5A7.2 7.2 0 0 1 12 4.8zM9.2 8.1c.15-.35.3-.36.44-.36h.37c.12 0 .31.05.47.4l.6 1.35c.08.18.03.34-.06.5l-.4.5c-.1.13-.15.24-.03.43.4.65 1.2 1.5 2.13 1.87.22.09.34.08.47-.06l.6-.7c.13-.15.28-.15.45-.09l1.35.64c.2.1.33.15.37.24.04.09.04.6-.13 1.17-.17.57-1 .95-1.5.98-.5.03-1.1.1-3.1-.83-2-1.13-3.1-3.3-3.2-3.46-.1-.16-.76-1.1-.76-2.06 0-.97.5-1.44.7-1.66z',
  send: 'M4 11.6 20.5 4l-6.2 16-2.6-6.6L4 11.6z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.2 12h17.6M12 3.2c2.4 2.5 3.6 5.4 3.6 8.8s-1.2 6.3-3.6 8.8c-2.4-2.5-3.6-5.4-3.6-8.8s1.2-6.3 3.6-8.8z',
  apps: 'M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z',
  log: 'M5 3h11l3 3v15H5V3zm2 6h8M7 13h8M7 17h5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
  plus: 'M12 5v14M5 12h14',
  filter: 'M3 5h18l-7 8v6l-4-2v-4L3 5z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13v5l4 2',
  layers: 'M12 3l9 5-9 5-9-5 9-5zm9 9l-9 5-9-5m18 4l-9 5-9-5',
};
export function Icon({ n, className = 'w-4 h-4', stroke = 1.7 }) {
  const d = P[n] || P.dash;
  const filled = n === 'play' || n === 'stop' || n === 'device' || n === 'dash' || n === 'apps' || n === 'folder' || n === 'shield' || n === 'tg';
  return (
    <svg viewBox="0 0 24 24" className={className} fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/* ---------------- Toast ---------------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((msg, type = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setList((l) => [...l, { id, msg, type }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed top-5 right-5 z-[100] flex flex-col gap-2 items-end pointer-events-none">
        {list.map((t) => (
          <div key={t.id} className={`anim-pop rounded-xl border px-4 py-2.5 text-[13px] shadow-gold backdrop-blur-xl ${t.type === 'err' ? 'border-seal/40 bg-[#1a0c0f]/95 text-seal2' : 'border-gold/30 bg-[#14110a]/95 text-gold2'}`}>
            <div className="flex items-center gap-2">
              <Icon n={t.type === 'err' ? 'alert' : 'check'} className="w-3.5 h-3.5" />
              <span className="max-w-[380px]">{t.msg}</span>
            </div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------- Basics ---------------- */
export function Card({ className = '', glow = false, children, ...rest }) {
  return <div className={`panel ${glow ? 'panel-glow' : ''} ${className}`} {...rest}>{children}</div>;
}

export function SectionTitle({ title, sub, right }) {
  return (
    <div className="flex items-end justify-between gap-4 px-5 pt-5 pb-4">
      <div>
        <h3 className="text-[15px] font-semibold tracking-wide text-txt">{title}</h3>
        {sub && <p className="mt-1 text-[12px] text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Badge({ tone = 'off', children }) {
  const cls = { on: 'badge-on', off: 'badge-off', red: 'badge-red', gold: 'badge-gold' }[tone] || 'badge-off';
  return <span className={cls}>{children}</span>;
}

export function Dot({ on }) {
  return <span className={`inline-block w-1.5 h-1.5 rounded-full ${on ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]' : 'bg-dim'}`} />;
}

export function Empty({ text = '暂无数据', icon = 'folder' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-muted">
      <div className="w-12 h-12 rounded-2xl border border-white/[.06] bg-white/[.02] grid place-items-center text-dim"><Icon n={icon} className="w-5 h-5" /></div>
      <p className="text-[12.5px]">{text}</p>
    </div>
  );
}

export function Skeleton({ rows = 5 }) {
  return (
    <div className="px-5 py-4 space-y-3">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-9 rounded-lg" />)}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-[12px] font-medium text-muted">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-dim">{hint}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, disabled }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange && onChange(!checked)}
      className={`relative h-[22px] w-[40px] shrink-0 rounded-full transition-all duration-300 ${checked ? 'bg-gradient-to-b from-[#f6dda2] to-[#d9a94f]' : 'bg-white/10'} ${disabled ? 'opacity-40' : ''}`}
      role="switch" aria-checked={checked}>
      <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-[#141014] transition-all duration-300 ${checked ? 'left-[21px]' : 'left-[3px]'}`} style={{ boxShadow: '0 1px 3px rgba(0,0,0,.6)' }} />
    </button>
  );
}

/**
 * 复制文本。
 * 面板很多部署是 http://IP:port 直接访问，不是安全上下文，navigator.clipboard 在
 * Chrome 里直接不存在（writeText 调用即抛错），所以必须带 execCommand 兜底；
 * 再不行就弹一个只读文本框让用户手动选中复制，绝不给一个「复制失败」了事。
 */
export async function copyText(text) {
  const s = String(text ?? '');
  if (!s) return false;
  // 1) 标准 API（https / localhost 才有）
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(s);
      return true;
    }
  } catch { /* 继续兜底 */ }
  // 2) 老办法：隐藏 textarea + execCommand
  try {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    const sel = document.getSelection();
    const prev = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    ta.select();
    ta.setSelectionRange(0, s.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (prev && sel) { sel.removeAllRanges(); sel.addRange(prev); }
    if (ok) return true;
  } catch { /* 继续兜底 */ }
  // 3) 最后兜底：手动复制面板
  try {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.style.cssText = 'position:fixed;z-index:99999;top:12%;left:50%;transform:translateX(-50%);width:min(560px,88vw);height:170px;'
      + 'padding:12px;border-radius:12px;border:1px solid #d9a94f;background:#161016;color:#f3e7cf;font:12px/1.6 ui-monospace,monospace;';
    const tip = document.createElement('div');
    tip.textContent = '已为你选中，按 Ctrl/⌘ + C 复制（Esc 关闭）';
    tip.style.cssText = 'position:fixed;z-index:99999;top:calc(12% - 26px);left:50%;transform:translateX(-50%);font:12px -apple-system,sans-serif;color:#d9a94f';
    const close = () => { try { ta.remove(); tip.remove(); } catch {} document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.body.appendChild(tip); document.body.appendChild(ta);
    ta.focus(); ta.select();
    document.addEventListener('keydown', onKey);
    ta.addEventListener('blur', () => setTimeout(close, 220));
    return true;
  } catch { return false; }
}

export function CopyBtn({ text, small = true }) {
  const toast = useToast();
  return (
    <button className={`btn-ghost ${small ? 'btn-xs' : ''} !px-2`} title="复制"
      onClick={async (e) => {
        e.stopPropagation();
        const ok = await copyText(text);
        toast(ok ? '已复制' : '复制失败，请手动选择复制', ok ? 'ok' : 'err');
      }}>
      <Icon n="copy" className="w-3.5 h-3.5" />
    </button>
  );
}

/* ---------------- Modal / Drawer ---------------- */
export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg', align = 'center' }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose && onClose();
    if (open) { window.addEventListener('keydown', h); document.body.style.overflow = 'hidden'; }
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  // 必须 portal 到 body：页面里的 backdrop-blur / transform 祖先会让 position:fixed 失效，
  // 弹窗会被撑到内容流下方（表现为“窗口跑到很靠下的位置、下半截看不到”）。
  return createPortal((
    <div className={`fixed inset-0 z-[80] flex justify-center overflow-y-auto p-4 ${align === 'top' ? 'items-start pt-[7vh]' : 'items-center'}`}>
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={`anim-pop relative my-auto w-full ${width} overflow-hidden rounded-2xl border border-gold/15 bg-ink2 shadow-[0_40px_120px_-40px_#000]`}>
        <div className="flex items-center justify-between border-b border-white/[.06] px-5 py-3.5">
          <h3 className="text-[14px] font-semibold text-txt">{title}</h3>
          <button className="text-muted hover:text-gold" onClick={onClose}><Icon n="close" className="w-4 h-4" /></button>
        </div>
        <div className="max-h-[calc(100vh-190px)] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-white/[.06] px-5 py-3.5">{footer}</div>}
      </div>
    </div>
  ), document.body);
}

export function Drawer({ open, onClose, title, sub, children, width = 'w-full max-w-[860px]' }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose && onClose();
    if (open) { window.addEventListener('keydown', h); document.body.style.overflow = 'hidden'; }
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal((
    <div className="fixed inset-0 z-[70] flex justify-end">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={`anim-slide relative h-full ${width} overflow-hidden border-l border-gold/15 bg-ink2`}>
        <div className="flex items-start justify-between border-b border-white/[.06] px-6 py-4">
          <div>
            <h3 className="text-[15px] font-semibold text-txt">{title}</h3>
            {sub && <p className="mt-1 text-[12px] text-muted mono">{sub}</p>}
          </div>
          <button className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-gold" onClick={onClose}><Icon n="close" className="w-4 h-4" /></button>
        </div>
        <div className="h-[calc(100%-70px)] overflow-y-auto">{children}</div>
      </div>
    </div>
  ), document.body);
}

/* ---------------- Table / Pagination ---------------- */
export function Pagination({ page, size, total, onChange, onSize }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const nums = [];
  const from = Math.max(1, Math.min(page - 2, pages - 4));
  for (let i = from; i <= Math.min(pages, from + 4); i++) nums.push(i);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[.05] px-5 py-3.5">
      <div className="text-[12px] text-muted">
        共 <span className="mono text-txt">{total}</span> 条 · 第 <span className="mono text-txt">{page}</span>/<span className="mono">{pages}</span> 页
      </div>
      <div className="flex items-center gap-1.5">
        <button className="btn-ghost btn-xs !px-2" disabled={page <= 1} onClick={() => onChange(page - 1)}><Icon n="left" className="w-3.5 h-3.5" /></button>
        {nums.map((n) => (
          <button key={n} onClick={() => onChange(n)}
            className={`h-7 min-w-7 rounded-lg px-2 text-[12px] transition-all ${n === page ? 'bg-gold/90 font-semibold text-[#1a1206]' : 'border border-white/10 text-muted hover:border-gold/30 hover:text-gold'}`}>{n}</button>
        ))}
        <button className="btn-ghost btn-xs !px-2" disabled={page >= pages} onClick={() => onChange(page + 1)}><Icon n="right" className="w-3.5 h-3.5" /></button>
        {onSize && (
          <select value={size} onChange={(e) => onSize(Number(e.target.value))}
            className="ml-2 rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-[12px] text-muted outline-none">
            {[10, 20, 50, 100].map((s) => <option key={s} value={s}>{s} 条/页</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="no-sb flex flex-wrap gap-1 border-b border-white/[.06] px-4 sm:flex-nowrap sm:overflow-x-auto">
      {tabs.map((t) => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={`relative whitespace-nowrap px-3.5 py-3 text-[13px] transition-colors ${active === t.key ? 'text-gold' : 'text-muted hover:text-txt'}`}>
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 rounded-md bg-white/[.06] px-1.5 py-[1px] text-[11px] text-muted mono">{t.count}</span>}
          {active === t.key && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-gradient-to-r from-transparent via-gold to-transparent" />}
        </button>
      ))}
    </div>
  );
}

export const fmtTime = (v) => {
  if (v === null || v === undefined || v === '' || v === 0 || v === '0') return '—';
  let n = typeof v === 'number' ? v : Number(v);
  if (!Number.isNaN(n) && String(v).length >= 12) {
    if (n < 1e12) n *= 1000;
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '—';
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  return String(v);
};
export const fmtSize = (v) => {
  const n = Number(v) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(2) + ' MB';
};
export const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');
