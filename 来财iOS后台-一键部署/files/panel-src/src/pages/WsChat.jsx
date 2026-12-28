import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { im } from '../im';
import { Card, Icon, Badge, Dot, useToast, Drawer } from '../components/ui';
import ChatShell from '../components/ChatShell';
import CredsPanel from '../components/CredsPanel';

const STATE_TEXT = {
  idle: '未登录',
  connecting: '连接中',
  qr: '等待扫码',
  open: '已登录',
  close: '已断开',
  logged_out: '已退出',
};

export default function WsChat() {
  const toast = useToast();
  const [st, setSt] = useState(null);
  const [chats, setChats] = useState([]);
  const [active, setActive] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [translateOn, setTranslateOn] = useState(() => localStorage.getItem('im_tr') !== '0');
  const [lang, setLang] = useState(() => localStorage.getItem('im_lang') || 'zh-CN');
  const [langs, setLangs] = useState([['zh-CN', '简体中文']]);
  const [showInfo, setShowInfo] = useState(false);
  const [contacts, setContacts] = useState([]);

  const sinceRef = useRef(Date.now());
  const activeRef = useRef(null);
  const triedRef = useRef(new Set());
  activeRef.current = active && active.jid;

  useEffect(() => { localStorage.setItem('im_tr', translateOn ? '1' : '0'); }, [translateOn]);
  useEffect(() => { localStorage.setItem('im_lang', lang); }, [lang]);

  const refreshStatus = useCallback(async () => {
    try {
      const d = await im.waStatus();
      setSt(d);
      return d;
    } catch (e) {
      return null;
    }
  }, []);

  useEffect(() => {
    im.langs().then((d) => d && d.list && setLangs(d.list)).catch(() => {});
    refreshStatus();
  }, [refreshStatus]);

  const loadChats = useCallback(async () => {
    try {
      const d = await im.waChats();
      if (d && d.list) setChats(d.list);
    } catch { /* 忽略 */ }
  }, []);

  const openChat = useCallback(async (c) => {
    setActive(c);
    setLoadingChat(true);
    try {
      const d = await im.waMessages(c.jid, 100);
      setMsgs(d.list || []);
    } catch (e) {
      toast(e.message || '载入失败');
      setMsgs([]);
    } finally {
      setLoadingChat(false);
    }
  }, [toast]);

  // 轮询：登录后拉增量
  useEffect(() => {
    if (!st || st.state !== 'open') return;
    loadChats();
    const tick = async () => {
      try {
        const d = await im.waInbox(sinceRef.current);
        if (!d) return;
        sinceRef.current = d.serverTs || Date.now();
        if (d.chats) setChats(d.chats);
        if (d.messages && d.messages.length) {
          const mine = d.messages.filter((x) => x.jid === activeRef.current).map((x) => x.msg);
          if (mine.length) setMsgs((prev) => mergeMsgs(prev, mine));
        }
      } catch { /* 忽略 */ }
    };
    const t = setInterval(tick, 2200);
    return () => clearInterval(t);
  }, [st && st.state, loadChats]);

  // 未登录时定时刷新状态（等二维码 / 等连接成功）
  useEffect(() => {
    if (st && (st.state === 'open' || st.state === undefined)) return;
    const t = setInterval(refreshStatus, 2500);
    return () => clearInterval(t);
  }, [st && st.state, refreshStatus]);

  // 自动补译当前会话
  useEffect(() => {
    if (!translateOn || !msgs.length) return;
    const todo = msgs
      .filter((m) => m.text && !m.trans && !triedRef.current.has(m.id))
      .slice(0, 20);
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

  const openInfo = async () => {
    setShowInfo(true);
    try {
      const d = await im.waContacts();
      if (d && d.list) setContacts(d.list);
    } catch { /* 忽略 */ }
  };

  // 一键登录：先用后台全参直登；后台没全参才退回扫码
  const connect = async (force = false) => {
    setBusy(true);
    try {
      if (!force) {
        const q = await im.waQuick();
        if (q && q.ok) {
          toast('已用后台全参登录');
          await refreshStatus();
          return;
        }
        if (q && q.needScan) {
          toast(q.error || '全参已失效，正在出二维码');
          await refreshStatus();
          return;
        }
        if (q && q.needCreds) {
          await im.waConnect(false);
          toast('后台还没存全参，已拉起二维码');
          setTimeout(refreshStatus, 800);
          return;
        }
        await refreshStatus();
        return;
      }
      await im.waConnect(true);
      setTimeout(refreshStatus, 800);
    } catch (e) {
      toast(e.message || '启动失败');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    if (!window.confirm('退出后需要手机重新扫码才能登录，确定？')) return;
    setBusy(true);
    try {
      await im.waLogout();
      setActive(null); setMsgs([]); setChats([]);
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
      await im.waSend(active.jid, text);
      const d = await im.waMessages(active.jid, 100);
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
    <div className="grid h-[calc(100vh-190px)] min-h-[460px] place-items-center rounded-2xl border border-white/[.07] bg-ink2/60 p-6 backdrop-blur-xl">
      <div className="w-full max-w-[440px] text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-[#4ade80]/25 bg-[#4ade80]/10">
          <Icon n="wa" className="h-7 w-7 text-[#6ee7a0]" />
        </div>
        <div className="text-[15px] font-semibold text-txt">
          {st && st.state === 'qr' ? '用手机 WhatsApp 扫码登录' : st && st.state === 'connecting' ? '正在建立会话…' : 'WhatsApp 还没登录'}
        </div>
        <div className="mx-auto mt-1.5 max-w-[360px] text-[12px] leading-relaxed text-muted">
          {st && st.state === 'qr'
            ? '手机 WhatsApp → 设置 → 已关联的设备 → 关联新设备，扫下面这张码。'
            : st && st.state === 'connecting'
            ? '首次接入需要几秒，稍等一下就好。'
            : '点下面按钮：后台存了全参会直接登进去；没有全参才出二维码让你扫。'}
        </div>

        {st && st.state === 'qr' && st.qr ? (
          <div className="mt-5 inline-block rounded-2xl border border-white/10 bg-white p-3">
            <img src={st.qr} alt="WhatsApp QR" className="h-[240px] w-[240px]" />
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {!logged && st && st.state !== 'qr' ? (
            <button
              className="btn-gold !px-5"
              onClick={() => connect(st && st.state === 'connecting')}
              disabled={busy}
            >
              <Icon n="power" className="h-4 w-4" />
              {st && st.state === 'logged_out'
                ? '重新登录（出二维码）'
                : st && st.state === 'connecting'
                ? '重新拉起会话'
                : '一键登录 / 拉起二维码'}
            </button>
          ) : null}
          {st && st.state === 'qr' ? (
            <button className="btn-ghost" onClick={() => connect(true)} disabled={busy}>
              <Icon n="refresh" className="h-4 w-4" />刷新二维码
            </button>
          ) : null}
        </div>

        <div className="mt-4">
          <button className="text-[12px] text-dim underline-offset-4 hover:text-gold hover:underline" onClick={openInfo}>
            后台全参设置 / 导入
          </button>
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-[11.5px] text-dim">
          <Dot on={logged} />
          <span>状态：{stateLabel}</span>
          {st && st.me ? <span className="mono">· +{st.me.phone || ''}</span> : null}
        </div>
      </div>
    </div>
  );

  const sideHead = (
    <div className="flex items-center justify-between text-[11px] text-dim">
      <span>{chats.length} 个会话</span>
      <button className="hover:text-gold" onClick={openInfo}>全参</button>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card className="anim-up p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-[#4ade80]/25 bg-[#4ade80]/10">
            <Icon n="wa" className="h-5 w-5 text-[#6ee7a0]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-txt">
              WhatsApp 会话
              <Badge tone={logged ? 'on' : 'off'}>{logged ? '在线' : stateLabel}</Badge>
            </div>
            <div className="mt-0.5 text-[11.5px] text-dim">
              {logged && st.me ? `+${st.me.phone} · ${st.me.name || st.me.id || ''}` : '扫码接入后，会话与消息实时同步并自动翻译'}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {logged ? (
              <>
                <button className="btn-ghost !py-2" onClick={openInfo}>
                  <Icon n="key" className="h-3.5 w-3.5" />账号参数
                </button>
                <button className="btn-ghost !py-2" onClick={logout} disabled={busy}>
                  <Icon n="logout" className="h-3.5 w-3.5" />退出
                </button>
              </>
            ) : (
              <>
                <button className="btn-ghost !py-2" onClick={openInfo}>
                  <Icon n="key" className="h-3.5 w-3.5" />全参
                </button>
                <button className="btn-gold !py-2" onClick={() => connect(false)} disabled={busy}>
                  <Icon n="power" className="h-3.5 w-3.5" />一键登录
                </button>
              </>
            )}
          </div>
        </div>
      </Card>

      {logged ? (
        <ChatShell
          platform="wa"
          chats={chats}
          activeJid={active && active.jid}
          onSelect={openChat}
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

      <Drawer open={showInfo} onClose={() => setShowInfo(false)} title="WhatsApp 全参 / 账号参数" sub="后台凭据、一键直登、完整标识与通讯录">
        <CredsPanel kind="wa" />
        <div className="space-y-2.5 text-[12.5px]">
          {[
            ['登录状态', stateLabel],
            ['手机号', st && st.me ? '+' + (st.me.phone || '') : '—'],
            ['显示名', (st && st.me && st.me.name) || '—'],
            ['设备 ID', (st && st.me && st.me.id) || '—'],
            ['LID', (st && st.me && st.me.lid) || '—'],
            ['会话数', String((st && st.chats) || chats.length)],
            ['登录态缓存', st && st.hasSession ? '已保存（可免扫码恢复）' : '无'],
            ['接入时间', st && st.connectedAt ? new Date(st.connectedAt).toLocaleString('zh-CN') : '—'],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-3 rounded-lg border border-white/[.06] bg-white/[.02] px-3 py-2">
              <span className="w-[86px] shrink-0 text-dim">{k}</span>
              <span className="min-w-0 break-all text-txt">{v}</span>
            </div>
          ))}
          <div className="pt-3 text-[11.5px] text-muted">
            通讯录（{contacts.length} 人）
          </div>
          <div className="max-h-[240px] space-y-1.5 overflow-y-auto rounded-lg border border-white/[.06] bg-white/[.02] p-2">
            {contacts.length === 0 ? (
              <div className="px-2 py-3 text-center text-[11.5px] text-dim">还没有通讯录数据（登录后同步）</div>
            ) : (
              contacts.slice(0, 120).map((c) => (
                <div key={c.jid} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px] hover:bg-white/[.03]">
                  <span className="min-w-0 flex-1 truncate text-txt">{c.name || c.notify || '未命名'}</span>
                  <span className="mono shrink-0 text-[11px] text-dim">+{c.phone}</span>
                </div>
              ))
            )}
          </div>
          <div className="pt-1 text-[11px] leading-relaxed text-dim">
            登录态保存在服务端，重启面板不用重新扫码；「退出」会清掉本地登录态。
          </div>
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
    map.set(m.id, old ? { ...old, ...m, trans: m.trans || old.trans } : m);
  });
  return Array.from(map.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
}
