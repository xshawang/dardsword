import React, { useEffect, useState } from 'react';
import api, { setToken } from '../api';
import { Icon, useToast } from '../components/ui';

/** 后端验证码是白线白底的 SVG，压在白底按钮上几乎看不见。
 *  这里在本地把它洗干净：去掉干扰线、字改成深色，再放大显示。 */
function cleanCaptcha(dataUri) {
  try {
    if (typeof dataUri !== 'string' || dataUri.indexOf('base64,') < 0 || dataUri.indexOf('svg') < 0) return dataUri;
    const b64 = dataUri.slice(dataUri.indexOf('base64,') + 7);
    const bin = atob(b64);
    let svg = '';
    try { svg = decodeURIComponent(escape(bin)); } catch { svg = bin; }
    // 1) 删掉所有只有描边、不填充的干扰线
    svg = svg.replace(/<path[^>]*fill=['"]none['"][^>]*\/?>/gi, '');
    // 2) 字符由白色改成深墨蓝，白底上高对比
    svg = svg.replace(/fill=['"]#fff(?:fff)?['"]/gi, 'fill="#0d1626"');
    svg = svg.replace(/stroke=['"]#fff(?:fff)?['"]/gi, 'stroke="#0d1626"');
    // 3) 原始字形是手写细笔画，加一道同色描边把笔画加粗，可读性直接翻倍
    svg = svg.replace(/<path fill=['"]#0d1626['"]/gi,
      '<path fill="#0d1626" stroke="#0d1626" stroke-width="0.85" stroke-linejoin="round" stroke-linecap="round"');
    // 4) 统一画布，别让字贴边
    if (svg.indexOf('viewBox') < 0) svg = svg.replace('<svg', '<svg viewBox="0 0 150 50"');
    svg = svg.replace(/(<svg[^>]*?)width=['"]\d+['"]/i, '$1width="150"');
    svg = svg.replace(/(<svg[^>]*?)height=['"]\d+['"]/i, '$1height="50"');
    const out = btoa(unescape(encodeURIComponent(svg)));
    return 'data:image/svg+xml;base64,' + out;
  } catch {
    return dataUri;
  }
}

export default function Login({ onDone }) {
  const [form, setForm] = useState({ username: '', password: '', verifyCode: '' });
  const [cap, setCap] = useState({ id: '', img: '', big: '' });
  const [zoom, setZoom] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();

  const loadCap = async () => {
    try {
      const d = await api.captcha();
      setCap({ id: d.captchaId, img: cleanCaptcha(d.data), big: d.data });
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { loadCap(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.username || !form.password) return setErr('请输入账号和密码');
    if (!form.verifyCode) return setErr('请输入验证码');
    setLoading(true); setErr('');
    try {
      const d = await api.login({ ...form, captchaId: cap.id });
      setToken(d.token);
      toast('登录成功，欢迎回来');
      onDone(d.token);
    } catch (ex) {
      setErr(ex.message || '登录失败');
      setForm((f) => ({ ...f, verifyCode: '' }));
      loadCap();
    } finally { setLoading(false); }
  };

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
      <div className="grid w-full max-w-[1000px] gap-10 lg:grid-cols-[1.1fr_.9fr] lg:gap-16">
        {/* brand */}
        <div className="anim-up hidden flex-col justify-center lg:flex">
          <div className="mb-6 flex items-center gap-3">
            <div className="grid h-14 w-14 place-items-center rounded-2xl border border-gold/30 bg-gradient-to-b from-gold/20 to-transparent shadow-glow">
              <span className="text-[22px] font-black gold-text">财</span>
            </div>
            <div>
              <div className="text-[19px] font-bold tracking-wide gold-text">来财iOS@LV025</div>
              <div className="text-[11.5px] tracking-[.22em] text-muted">CONTROL CONSOLE</div>
            </div>
          </div>
          <h1 className="text-[38px] font-bold leading-[1.2] tracking-tight text-txt">
            掌控每一台设备<br /><span className="gold-text">每一步链路都可见</span>
          </h1>
          <p className="mt-5 max-w-md text-[13.5px] leading-relaxed text-muted">
            设备心跳、采集资产、任务编排、归集订单，全部收敛在同一个控制台。数据直连后端实时接口，不做任何伪造展示。
          </p>
          <div className="mt-9 grid max-w-md grid-cols-3 gap-3">
            {[['设备在线', 'heartbeat'], ['资产采集', 'collect'], ['任务编排', 'dispatch']].map(([t, s]) => (
              <div key={t} className="rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-3">
                <div className="text-[12.5px] text-txt">{t}</div>
                <div className="mt-1 text-[10.5px] uppercase tracking-widest text-dim">{s}</div>
              </div>
            ))}
          </div>
        </div>

        {/* form */}
        <div className="anim-up d2 w-full">
          <div className="panel panel-glow overflow-hidden p-7 sm:p-9">
            <div className="mb-7 lg:hidden">
              <div className="text-[17px] font-bold gold-text">来财iOS@LV025</div>
              <div className="text-[11px] tracking-[.2em] text-muted">CONTROL CONSOLE</div>
            </div>
            <h2 className="text-[20px] font-semibold text-txt">管理员登录</h2>
            <p className="mt-1.5 text-[12.5px] text-muted">请输入账号凭据与图形验证码</p>

            <form onSubmit={submit} className="mt-7 space-y-4">
              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-muted">账号</span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-dim"><Icon n="users" className="w-4 h-4" /></span>
                  <input className="field !pl-10" placeholder="请输入管理员账号" autoComplete="username"
                    value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
                </div>
              </div>
              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-muted">密码</span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-dim"><Icon n="key" className="w-4 h-4" /></span>
                  <input className="field !pl-10" type="password" placeholder="请输入密码" autoComplete="current-password"
                    value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="text-[12px] font-medium text-muted">验证码</span>
                  <button type="button" onClick={loadCap}
                    className="text-[11.5px] text-gold/80 transition hover:text-gold">看不清？换一张</button>
                </div>
                <div className="flex gap-2.5">
                  <input className="field flex-1" placeholder="请输入右侧 4 位字符" maxLength={6} autoComplete="off" spellCheck={false}
                    value={form.verifyCode} onChange={(e) => setForm({ ...form, verifyCode: e.target.value })} />
                  <button type="button" onClick={() => setZoom(true)} title="点击放大"
                    className="grid h-[50px] w-[150px] shrink-0 place-items-center overflow-hidden rounded-xl border border-white/20 bg-white shadow-inner transition hover:border-gold/60 sm:h-[56px] sm:w-[180px]">
                    {cap.img ? (
                      <img src={cap.img} alt="验证码" draggable={false}
                        className="h-full w-full select-none object-contain" style={{ imageRendering: 'auto' }} />
                    ) : <span className="text-[11px] text-slate-400">加载中…</span>}
                  </button>
                </div>
                <div className="mt-1.5 text-[11px] text-dim">看不清点图片放大查看，区分大小写</div>
              </div>

              {err && (
                <div className="flex items-start gap-2 rounded-xl border border-seal/30 bg-seal/[.08] px-3.5 py-2.5 text-[12.5px] text-seal2">
                  <Icon n="alert" className="mt-[1px] w-3.5 h-3.5 shrink-0" />{err}
                </div>
              )}

              <button type="submit" disabled={loading}
                className="btn-gold mt-1 h-11 w-full text-[14px] font-semibold disabled:opacity-60">
                {loading ? '正在验证…' : '进入控制台'}
              </button>
            </form>

            <div className="mt-6 flex items-center justify-between border-t border-white/[.06] pt-4 text-[11px] text-dim">
              <span>来财iOS@LV025 · 管理控制台</span>
              <span className="mono">v1.0.0</span>
            </div>
          </div>
        </div>
      </div>

      {zoom && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 px-4" onClick={() => setZoom(false)}>
          <div className="anim-up w-full max-w-[560px] rounded-2xl border border-gold/25 bg-[#0d0d12] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-medium text-txt">验证码放大</span>
              <button className="text-dim transition hover:text-txt" onClick={() => setZoom(false)}>✕</button>
            </div>
            <div className="grid place-items-center rounded-xl border border-white/15 bg-white p-3">
              {cap.img ? <img src={cap.img} alt="验证码放大" className="w-full max-w-[480px] select-none" /> : null}
            </div>
            <div className="mt-4 flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => { loadCap(); }}>换一张</button>
              <button className="btn-gold flex-1" onClick={() => setZoom(false)}>我看到了</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
