import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Switch, Empty } from './ui';

const pad = (n) => String(n).padStart(2, '0');
export function chatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return pad(d.getHours()) + ':' + pad(d.getMinutes());
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

const AV_COLORS = [
  'from-[#e6bd6b]/35 to-[#e6bd6b]/5 text-gold',
  'from-[#6be6a5]/30 to-[#6be6a5]/5 text-[#7ee2ad]',
  'from-[#6bb8e6]/30 to-[#6bb8e6]/5 text-[#84c8f0]',
  'from-[#e66b9a]/30 to-[#e66b9a]/5 text-[#f08fb3]',
  'from-[#b78bfa]/30 to-[#b78bfa]/5 text-[#c4a3ff]',
];
function avatarTone(name = '') {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 997;
  return AV_COLORS[h % AV_COLORS.length];
}

function Avatar({ name = '', group = false }) {
  const ch = (name || '?').trim().slice(0, 1).toUpperCase();
  return (
    <div className={'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-gradient-to-b text-[13px] font-bold ' + avatarTone(name)}>
      {group ? <Icon n="users" className="h-4 w-4" /> : ch}
    </div>
  );
}

function TypeTag({ type }) {
  const map = {
    image: '图片', video: '视频', audio: '语音', doc: '文件', sticker: '贴图',
    location: '位置', contact: '名片', poll: '投票', reaction: '表情', system: '系统',
  };
  const label = map[type];
  if (!label) return null;
  return <span className="mr-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-muted">{label}</span>;
}

export default function ChatShell({
  platform,
  chats = [],
  activeJid,
  onSelect,
  messages = [],
  onSend,
  onBack,
  translateOn,
  setTranslateOn,
  lang,
  langList = [],
  setLang,
  me,
  sideHead,
  loadingChat = false,
  sending = false,
  placeholder = '输入消息，回车发送…',
  disabled = false,
}) {
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const listRef = useRef(null);
  const bodyRef = useRef(null);
  const active = useMemo(() => chats.find((c) => String(c.jid) === String(activeJid)), [chats, activeJid]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return chats;
    return chats.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(s) ||
        (c.phone || '').includes(s) ||
        (c.lastText || '').toLowerCase().includes(s)
    );
  }, [chats, q]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, activeJid]);

  const submit = async () => {
    const t = draft.trim();
    if (!t || sending) return;
    setDraft('');
    await onSend(t);
  };

  const list = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-white/[.06] p-3">
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim">
            <Icon n="search" className="h-3.5 w-3.5" />
          </span>
          <input
            className="field !py-2 !pl-9 text-[12.5px]"
            placeholder="搜索会话 / 号码"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {sideHead ? <div className="mt-2.5">{sideHead}</div> : null}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="px-4 py-10">
            <Empty text="还没有会话" icon="wa" />
          </div>
        ) : (
          filtered.map((c) => {
            const on = String(c.jid) === String(activeJid);
            return (
              <button
                key={c.jid}
                onClick={() => onSelect(c)}
                className={
                  'flex w-full items-center gap-3 border-b border-white/[.035] px-3 py-2.5 text-left transition ' +
                  (on ? 'bg-gold/[.07]' : 'hover:bg-white/[.03]')
                }
              >
                <Avatar name={c.name} group={c.isGroup || c.kind === 'group' || c.kind === 'channel'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-[13px] text-txt">{c.name || c.phone || c.jid}</span>
                    <span className="ml-auto shrink-0 text-[10.5px] text-dim">{chatTime(c.lastTs)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1">
                    {c.lastFromMe ? <span className="text-[10.5px] text-dim">我:</span> : null}
                    <span className="truncate text-[11.5px] text-muted">{c.lastText || '—'}</span>
                    {c.unread > 0 ? (
                      <span className="ml-auto grid h-[17px] min-w-[17px] shrink-0 place-items-center rounded-full bg-seal px-1 text-[10px] font-bold text-white">
                        {c.unread > 99 ? '99+' : c.unread}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const chat = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-white/[.06] px-3 py-2.5">
        <button className="btn-ghost !px-1.5 !py-1.5 lg:hidden" onClick={onBack} title="返回">
          <Icon n="left" className="h-4 w-4" />
        </button>
        {active ? (
          <>
            <Avatar name={active.name} group={active.isGroup || active.kind === 'group'} />
            <div className="min-w-0">
              <div className="truncate text-[13.5px] text-txt">{active.name}</div>
              <div className="truncate text-[11px] text-dim">
                {active.kind === 'group' ? '群组' : active.kind === 'channel' ? '频道' : active.phone || active.username || active.jid}
              </div>
            </div>
          </>
        ) : (
          <div className="text-[13px] text-muted">选择一个会话</div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-[11.5px] text-muted sm:flex">
            <Icon n="globe" className="h-3.5 w-3.5" />实时翻译
          </span>
          <Switch checked={!!translateOn} onChange={setTranslateOn} />
          <select
            className="field !w-[104px] !py-1.5 text-[11.5px]"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            disabled={!translateOn}
          >
            {langList.map(([v, label]) => (
              <option key={v} value={v}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div ref={bodyRef} className="chat-body min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
        {!active ? (
          <div className="grid h-full place-items-center text-[12.5px] text-dim">左边选个会话开始</div>
        ) : loadingChat ? (
          <div className="grid h-full place-items-center text-[12.5px] text-dim">载入中…</div>
        ) : messages.length === 0 ? (
          <div className="grid h-full place-items-center text-[12.5px] text-dim">
            这里还没有消息记录（只显示接入后的消息）
          </div>
        ) : (
          messages.map((m) => {
            const mine = !!m.fromMe;
            return (
              <div key={m.id} className={'mb-3 flex ' + (mine ? 'justify-end' : 'justify-start')}>
                <div className={'max-w-[82%] sm:max-w-[68%] ' + (mine ? 'items-end' : 'items-start')}>
                  {!mine && (active.isGroup || active.kind === 'group') ? (
                    <div className="mb-1 pl-1 text-[10.5px] text-dim">{m.senderName || m.sender}</div>
                  ) : null}
                  <div
                    className={
                      'rounded-2xl border px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words ' +
                      (mine
                        ? 'rounded-br-md border-gold/25 bg-gold/[.12] text-txt'
                        : 'rounded-bl-md border-white/[.07] bg-white/[.04] text-txt')
                    }
                  >
                    <TypeTag type={m.type} />
                    {m.text || <span className="text-dim">[{m.type || '空消息'}]</span>}
                  </div>
                  {translateOn && m.trans && m.trans !== m.text ? (
                    <div className={'mt-1 flex items-start gap-1 px-1 text-[11.5px] text-[#8fd3b6] ' + (mine ? 'justify-end' : '')}>
                      <Icon n="globe" className="mt-[2px] h-3 w-3 shrink-0" />
                      <span className="whitespace-pre-wrap break-words">{m.trans}</span>
                    </div>
                  ) : null}
                  <div className={'mt-1 px-1 text-[10.5px] text-dim ' + (mine ? 'text-right' : '')}>
                    {chatTime(m.ts)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-white/[.06] p-3">
        <div className="flex items-end gap-2">
          <textarea
            className="field max-h-[120px] min-h-[42px] resize-none !py-2.5 text-[13px]"
            rows={1}
            placeholder={disabled ? '登录后才能发送' : placeholder}
            value={draft}
            disabled={disabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button className="btn-gold !h-[42px] !shrink-0 !px-4" onClick={submit} disabled={disabled || sending || !draft.trim()}>
            <Icon n="send" className="h-4 w-4" />
            <span className="hidden sm:inline">发送</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="grid h-[calc(100vh-190px)] min-h-[460px] grid-cols-1 overflow-hidden rounded-2xl border border-white/[.07] bg-ink2/60 backdrop-blur-xl lg:grid-cols-[300px_1fr]">
      <div className={'min-h-0 border-white/[.06] lg:border-r ' + (activeJid ? 'hidden lg:block' : 'block')}>{list}</div>
      <div className={'min-h-0 ' + (activeJid ? 'block' : 'hidden lg:block')}>{chat}</div>
    </div>
  );
}
