import React, { useCallback, useEffect, useState } from 'react';
import { im } from '../im';
import { Icon, useToast, copyText } from './ui';

const KIND_TEXT = {
  wa: { name: 'WhatsApp', hint: '完整的 creds.json 全参（JSON 或 base64 都行）' },
  tg: { name: 'Telegram', hint: 'api_id + api_hash + StringSession，JSON 或三行文本都行' },
};

/**
 * 全参中心：后台保存的登录凭据，一键直登、导入、导出、查看。
 * 放在 WhatsApp / Telegram 页的抽屉里。
 */
export default function CredsPanel({ kind = 'wa' }) {
  const toast = useToast();
  const meta = KIND_TEXT[kind] || KIND_TEXT.wa;
  const [st, setSt] = useState(null);
  const [full, setFull] = useState('');
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState('');
  const [openFull, setOpenFull] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await im.credsStatus();
      setSt(kind === 'wa' ? d?.wa : d?.tg);
    } catch {
      setSt(null);
    }
  }, [kind]);

  useEffect(() => { load(); }, [load]);

  const quick = async () => {
    setBusy('quick');
    try {
      const r = kind === 'wa' ? await im.waQuick() : await im.tgQuick();
      if (r && r.ok) toast('已用后台全参登录成功');
      else toast((r && (r.error || '登录没成功')) || '登录没成功');
      await load();
    } catch (e) {
      toast(e.message || '登录失败');
    } finally {
      setBusy('');
    }
  };

  const exportNow = async () => {
    setBusy('export');
    try {
      const r = await im.credsExport(kind);
      toast(r && r.saved ? '当前会话已存为后台全参' : '没有可导出的会话');
      await load();
    } catch (e) {
      toast(e.message || '导出失败');
    } finally {
      setBusy('');
    }
  };

  const doImport = async () => {
    if (!raw.trim()) return toast('先粘贴全参内容');
    setBusy('import');
    try {
      const r = await im.credsImport(kind, raw);
      if (r && r.ok) {
        toast('全参已保存，可以一键直登了');
        setRaw('');
        await load();
      } else {
        toast((r && r.error) || '导入失败');
      }
    } catch (e) {
      toast(e.message || '导入失败');
    } finally {
      setBusy('');
    }
  };

  const revealFull = async () => {
    if (openFull) { setOpenFull(false); return; }
    setBusy('view');
    try {
      const d = await im.credsGet(kind, true);
      const v = kind === 'wa' ? d?.wa : d?.tg;
      setFull(v ? JSON.stringify(kind === 'wa' ? v.creds || v : v, null, 2) : '');
      setOpenFull(true);
    } catch (e) {
      toast(e.message || '读取失败');
    } finally {
      setBusy('');
    }
  };

  const copyFull = async () => {
    const ok = await copyText(full);
    toast(ok ? '全参已复制' : '复制失败，请手动选择复制', ok ? 'ok' : 'err');
  };

  const saved = !!(st && st.saved);

  return (
    <div className="mb-3 space-y-2.5 rounded-xl border border-gold/20 bg-gold/[.05] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Icon n="key" className="h-4 w-4 text-gold" />
        <span className="text-[12.5px] font-semibold text-gold">后台全参（{meta.name}）</span>
        <span className={`rounded-md px-1.5 py-0.5 text-[10.5px] ${saved ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/10 text-dim'}`}>
          {saved ? '已保存' : '未保存'}
        </span>
        {st && st.at ? <span className="text-[10.5px] text-dim">{new Date(st.at).toLocaleString('zh-CN')}</span> : null}
      </div>

      {saved ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px]">
          <div className="text-dim">账号</div>
          <div className="min-w-0 truncate text-txt">{kind === 'wa' ? (st.phone ? '+' + st.phone : st.id || '—') : (st.phone ? '+' + st.phone : st.name || '—')}</div>
          {kind === 'wa' ? (
            <>
              <div className="text-dim">注册 ID</div>
              <div className="mono text-txt">{st.registeredId || '—'}</div>
            </>
          ) : (
            <>
              <div className="text-dim">api_id</div>
              <div className="mono text-txt">{st.apiId || '—'}</div>
              <div className="text-dim">api_hash</div>
              <div className="mono truncate text-txt">{st.apiHashMasked || '—'}</div>
            </>
          )}
        </div>
      ) : (
        <div className="text-[11.5px] leading-relaxed text-muted">
          把 {meta.name} 的全参存进来一次，以后点「一键登录」直接用，不用重扫/重填。{meta.hint}。
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="btn-gold btn-xs" onClick={quick} disabled={!!busy || !saved}>
          <Icon n="power" className="h-3.5 w-3.5" />{busy === 'quick' ? '登录中…' : '一键直登'}
        </button>
        <button className="btn-ghost btn-xs" onClick={exportNow} disabled={!!busy}>
          <Icon n="dl" className="h-3.5 w-3.5" />{busy === 'export' ? '保存中…' : '当前会话存为全参'}
        </button>
        {saved ? (
          <button className="btn-ghost btn-xs" onClick={revealFull} disabled={!!busy}>
            <Icon n="search" className="h-3.5 w-3.5" />{openFull ? '收起全参' : '查看全参'}
          </button>
        ) : null}
      </div>

      {openFull ? (
        <div className="space-y-1.5">
          <textarea className="field mono h-[150px] !text-[10.5px] leading-relaxed" readOnly value={full} />
          <button className="btn-ghost btn-xs" onClick={copyFull}>
            <Icon n="copy" className="h-3.5 w-3.5" />复制完整全参
          </button>
        </div>
      ) : null}

      <div className="space-y-1.5 border-t border-white/[.06] pt-2">
        <div className="text-[11px] text-dim">粘贴全参导入（覆盖旧的）</div>
        <textarea
          className="field mono h-[76px] !text-[10.5px]"
          placeholder={kind === 'wa' ? '{"noiseKey":{...},"me":{"id":"8613..."},...}' : '{"api_id":"1234567","api_hash":"abc...","session":"1BVts..."}'}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
        <button className="btn-ghost btn-xs" onClick={doImport} disabled={!!busy || !raw.trim()}>
          <Icon n="plus" className="h-3.5 w-3.5" />{busy === 'import' ? '导入中…' : '导入并保存'}
        </button>
      </div>
    </div>
  );
}
