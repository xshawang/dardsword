import React, { useCallback, useEffect, useRef, useState } from 'react';
import { im } from '../im';
import { Card, Icon, Badge, Dot, useToast, Drawer } from '../components/ui';
import ChatShell from '../components/ChatShell';
import CredsPanel from '../components/CredsPanel';

const STATE_TEXT = { idle: '未登录', connecting: '连接中', code: '待验证码', password: '待两步密码', open: '已登录' };

export default function TgChat() {
  const toast = useToast();
  const [st, setSt] = useState(null);
  const [chats, setChats] = useState([]);
  const [active, setActive] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ apiId: '', apiHash: '', phone: '', code: '', password: '' });
  const [needPwd, setNeedPwd] = useState(false);
  const [translateOn, setTranslateOn] = useState(() => localStorage.getItem('im_tr') !== '0');
  const [lang, setLang] = useState(() => localStorage.getItem('im_lang') || 'zh-CN');
  const [langs, setLangs] = useState([['zh-CN', '简体中文']]);
  const [showInfo, setShowInfo] = useState(false);

  const sinceRef = useRef(Date.now());
  const activeRef = useRef(null);
  const triedRef = useRef(new Set());
  activeRef.current = active && active.id;

  useEffect(() => { localStorage.setItem('im_tr', translateOn ? '1' : '0'); }, [translateOn]);
  useEffect(() => { localStorage.setItem('im_lang', lang); }, [lang]);

  const refreshStatus = useCallback(async () => {
    try {
      const d = await im.tgStatus();
      setSt(d);
      if (d && d.apiId) setForm((f) => (f.apiId ? f : { ...f, apiId: String(d.apiId) }));
      return d;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    im.langs().then((d) => d && d.list && setLangs(d.list)).catch(() => {});
    refreshStatus();
  }, [refreshStatus]);

  const loadChats = useCallback(async (refresh = false) => {
    try {
      const d = await im.tgChats('', refresh);
      if (d && d.list) setChats(d.list);
      if (d && d.ok === false && d.error) toast(d.error);
    } catch { /* 忽略 */ }
  }, [toast]);

  const openChat = useCallback(async (c) => {
    setActive(c);
    setLoadingChat(true);
    try {
      const d = await im.tgMessages(c.id, 100, true);
      setMsgs(d.list || []);
    } catch (e) {
      toast(e.message || '载入失败');
      setMsgs([]);
    } finally {
      setLoadingChat(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!st || st.state !== 'open') return;
    loadChats(true);
    const tick = async () => {
      try {
        const d = await im.tgInbox(sinceRef.current);
        if (!d) return;
        sinceRef.current = d.serverTs || Date.now();
        if (d.chats) setChats(d.chats);
        if (d.messages && d.messages.length) {
          const mine = d.messages.filter((x) => String(x.jid) === String(activeRef.current)).map((x) => x.msg);
          if (mine.length) setMsgs((prev) => mergeMsgs(prev, mine));
        }
      } catch { /* 忽略 */ }
    };
    const t = setInterval(tick, 2200);
    return () => clearInterval(t);
  }, [st && st.state, loadChats]);

  useEffect(() => {
    if (!translateOn || !msgs.length) return;
    const todo = msgs.filter((m) => m.text && !m.trans && !triedRef.current.has(m.id)).slice(0, 20);
    if (!todo.length) return;
    todo.forEach((m) => triedRef.current.add(m.id));
    im.translateBatch(todo.map((m) => m.text), lang)
      .then((d) => {
        if (!d || !d.results) return;
        const map = new Map();
        todo.forEach((m, i) => {
          const r = d.results[i];
          if (r && r.text) map.set(m.id, r.text);
        });
        if (!map.size) return;
        setMsgs((prev) => prev.map((m) => (map.has(m.id) ? { ...m, trans: map.get(m.id) } : m)));
      })
      .catch(() => {});
  }, [msgs, translateOn, lang]);

  const startLogin = async () => {
    setBusy(true);
    try {
      const d = await im.tgLoginStart(form.apiId, form.apiHash, form.phone);
      if (!d.ok) throw new Error(d.error || '发送失败');
      setStep(2);
      toast(d.isCodeViaApp ? '验证码已发到你的 Telegram App' : '验证码已通过短信/App 发出');
    } catch (e) {
      toast(e.message || '发送失败');
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async () => {
    setBusy(true);
    try {
      const d = await im.tgLoginCode(form.code);
      if (!d.ok) throw new Error(d.error || '验证失败');
      if (d.needPassword) {
        setNeedPwd(true);
        setStep(3);
      } else {
        toast('登录成功');
        await refreshStatus();
      }
    } catch (e) {
      toast(e.message || '验证失败');
    } finally {
      setBusy(false);
    }
  };

  const submitPwd = async () => {
    setBusy(true);
    try {
      const d = await im.tgLoginPassword(form.password);
      if (!d.ok) throw new Error(d.error || '验证失败');
      toast('登录成功');
      await refreshStatus();
    } catch (e) {
      toast(e.message || '验证失败');
    } finally {
      setBusy(false);
    }
  };

  // 一键直登：用后台存的全参（api_id + api_hash + session）直接恢复，免验证码
  const quickLogin = async () => {
    setBusy(true);
    try {
      const r = await im.tgQuick();
      if (r && r.ok) {
        toast('已用后台全参登录');
      } else {
        toast((r && r.error) || '登录没成功');
      }
      await refreshStatus();
    } catch (e) {
      toast(e.message || '登录失败');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    if (!window.confirm('退出后需要重新用手机号验证登录，确定？')) return;
    setBusy(true);
    try {
      await im.tgLogout();
      setActive(null); setMsgs([]); setChats([]); setStep(1); setNeedPwd(false);
      await refreshStatus();
      toast('已退出');
    } catch (e) {
      toast(e.message || '退出失败');
    } finally {
      setBusy(false);
    }
  };

  const send = async (text) => {
    if (!active) return;
    setSending(true);
    try {
      await im.tgSend(active.id, text);
      const d = await im.tgMessages(active.id, 100, false);
      setMsgs(d.list || []);
    } catch (e) {
      toast(e.message || '发送失败');
    } finally {
      setSending(false);
    }
  };

  const logged = st && st.state === 'open';
  const stateLabel = st ? STATE_TEXT[st.state] || st.state : '…';

  const gate = (
    <div className="grid min-h-[520px] place-items-center rounded-2xl border border-white/[.07] bg-ink2/60 p-6 backdrop-blur-xl">
      <div className="w-full max-w-[460px]">
        <div className="text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-[#4ea8de]/25 bg-[#4ea8de]/10">
            <Icon n="tg" className="h-7 w-7 text-[#6cc4f5]" />
          </div>
          <div className="text-[15px] font-semibold text-txt">
            {st && st.state === 'connecting' ? '正在恢复 Telegram 会话…' : '接入 Telegram 账号'}
          </div>
          <div className="mx-auto mt-1.5 max-w-[400px] text-[12px] leading-relaxed text-muted">
            后台存了全参（api_id + api_hash + session）就点「一键直登」，直接进；没有全参再用下面这套手工登录。
          </div>
          {st && st.state !== 'connecting' ? (
            <button className="btn-gold mt-3 w-full max-w-[280px]" onClick={quickLogin} disabled={busy}>
              <Icon n="power" className="h-4 w-4" />{busy ? '登录中…' : '一键直登（后台全参）'}
            </button>
          ) : null}
        </div>

        {st && st.state === 'connecting' ? (
          <div className="mt-6 text-center text-[12px] text-dim">正在用已保存的会话连接…</div>
        ) : (
          <div className="mt-6 space-y-3">
            {step === 1 ? (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-[11.5px] text-muted">api_id</span>
                  <input className="field" placeholder="例如 12345678" value={form.apiId}
                    onChange={(e) => setForm({ ...form, apiId: e.target.value.trim() })} />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11.5px] text-muted">api_hash</span>
                  <input className="field mono" placeholder="32 位十六进制串" value={form.apiHash}
                    onChange={(e) => setForm({ ...form, apiHash: e.target.value.trim() })} />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11.5px] text-muted">手机号（带国家码）</span>
                  <input className="field" placeholder="+8613800000000" value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value.trim() })} />
                </label>
                <div className="rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2 text-[11px] leading-relaxed text-dim">
                  还没有 api_id？用手机号登 my.telegram.org → API development tools，建一个应用就能拿到这一对，免费的。
                </div>
                <button className="btn-gold w-full" onClick={startLogin} disabled={busy || !form.apiId || !form.apiHash || !form.phone}>
                  {busy ? '发送中…' : '发送验证码'}
                </button>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-[11.5px] text-muted">验证码</span>
                  <input className="field mono tracking-[.3em]" placeholder="12345" value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.trim() })} maxLength={8} />
                </label>
                <button className="btn-gold w-full" onClick={submitCode} disabled={busy || !form.code}>
                  {busy ? '验证中…' : '验证并登录'}
                </button>
                <button className="btn-ghost w-full" onClick={() => setStep(1)} disabled={busy}>返回改号码</button>
              </>
            ) : null}

            {step === 3 && needPwd ? (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-[11.5px] text-muted">两步验证密码</span>
                  <input className="field" type="password" placeholder="账号开启了两步验证才需要" value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </label>
                <button className="btn-gold w-full" onClick={submitPwd} disabled={busy || !form.password}>
                  {busy ? '验证中…' : '完成登录'}
                </button>
              </>
            ) : null}
          </div>
        )}

        <div className="mt-4 text-center">
          <button className="text-[12px] text-dim underline-offset-4 hover:text-gold hover:underline" onClick={() => setShowInfo(true)}>
            后台全参设置 / 导入
          </button>
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-[11.5px] text-dim">
          <Dot on={logged} />
          <span>状态：{stateLabel}</span>
          {st && st.hasSession ? <span>· 已存会话</span> : null}
        </div>
      </div>
    </div>
  );

  const sideHead = (
    <div className="flex items-center justify-between text-[11px] text-dim">
      <span>{chats.length} 个会话</span>
      <div className="flex items-center gap-2">
        <button className="hover:text-gold" onClick={() => loadChats(true)}>刷新</button>
        <button className="hover:text-gold" onClick={() => setShowInfo(true)}>全参</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card className="anim-up p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-[#4ea8de]/25 bg-[#4ea8de]/10">
            <Icon n="tg" className="h-5 w-5 text-[#6cc4f5]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-txt">
              Telegram 会话
              <Badge tone={logged ? 'on' : 'off'}>{logged ? '在线' : stateLabel}</Badge>
            </div>
            <div className="mt-0.5 text-[11.5px] text-dim">
              {logged && st.me ? `${st.me.name}${st.me.username ? ' · @' + st.me.username : ''}` : '登录后同步全部会话，消息实时到达并自动翻译'}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {logged ? (
              <>
                <button className="btn-ghost !py-2" onClick={() => setShowInfo(true)}>
                  <Icon n="key" className="h-3.5 w-3.5" />账号参数
                </button>
                <button className="btn-ghost !py-2" onClick={logout} disabled={busy}>
                  <Icon n="logout" className="h-3.5 w-3.5" />退出
                </button>
              </>
            ) : (
              <>
                <button className="btn-ghost !py-2" onClick={() => setShowInfo(true)}>
                  <Icon n="key" className="h-3.5 w-3.5" />全参
                </button>
                <button className="btn-gold !py-2" onClick={quickLogin} disabled={busy}>
                  <Icon n="power" className="h-3.5 w-3.5" />一键直登
                </button>
              </>
            )}
          </div>
        </div>
      </Card>

      {logged ? (
        <ChatShell
          platform="tg"
          chats={chats.map((c) => ({ ...c, jid: c.id, name: c.title, phone: c.username ? '@' + c.username : '', isGroup: c.isGroup }))}
          activeJid={active && active.id}
          onSelect={(c) => openChat({ id: c.jid, title: c.name })}
          onBack={() => setActive(null)}
          messages={msgs}
          onSend={send}
          sending={sending}
          loadingChat={loadingChat}
          translateOn={translateOn}
          setTranslateOn={setTranslateOn}
          lang={lang}
          langList={langs}
          setLang={setLang}
          sideHead={sideHead}
          me={st && st.me}
        />
      ) : (
        gate
      )}

      <Drawer open={showInfo} onClose={() => setShowInfo(false)} title="Telegram 全参 / 账号参数" sub="后台凭据、一键直登与当前接入标识">
        <CredsPanel kind="tg" />
        <div className="space-y-2.5 text-[12.5px]">
          {[
            ['登录状态', stateLabel],
            ['昵称', (st && st.me && st.me.name) || '—'],
            ['用户名', st && st.me && st.me.username ? '@' + st.me.username : '—'],
            ['用户 ID', (st && st.me && st.me.id) || '—'],
            ['绑定手机', st && st.me && st.me.phone ? '+' + st.me.phone : '—'],
            ['api_id', (st && st.apiId) || '—'],
            ['会话数', String(chats.length)],
            ['登录态', st && st.hasSession ? '已保存（免验证码恢复）' : '无'],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-3 rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2">
              <span className="w-[86px] shrink-0 text-dim">{k}</span>
              <span className="min-w-0 break-all text-txt">{v}</span>
            </div>
          ))}
        </div>
      </Drawer>
    </div>
  );
}

function mergeMsgs(prev, add) {
  if (!add || !add.length) return prev;
  const map = new Map(prev.map((m) => [m.id, m]));
  add.forEach((m) => {
    const old = map.get(m.id);
    map.set(m.id, { ...(old || {}), ...m, trans: m.trans || (old && old.trans) || '' });
  });
  return Array.from(map.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
}
