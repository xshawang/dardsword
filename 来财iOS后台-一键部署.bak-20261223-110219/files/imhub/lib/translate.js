import { LRU } from './store.js';

const cache = new LRU(6000);
const FAIL_TTL = 45 * 1000;
const fails = new Map();
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const LANGS = [
  ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', 'English'],
  ['ja', '日本語'], ['ko', '한국어'], ['ru', 'Русский'],
  ['vi', 'Tiếng Việt'], ['th', 'ไทย'], ['id', 'Bahasa Indonesia'],
  ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português'],
];

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/g;
const KANA_HANGUL = /[\u3040-\u30ff\uac00-\ud7af]/;

export function looksLike(text, lang) {
  const s = String(text || '');
  if (!s.trim()) return true;
  const cjk = (s.match(CJK) || []).length;
  const letters = (s.replace(/[\s\d\p{P}]/gu, '') || '').length || 1;
  const ratio = cjk / letters;
  if (lang.startsWith('zh')) {
    // 日文假名 / 韩文谚文出现就一定不是中文
    if (KANA_HANGUL.test(s)) return false;
    return ratio > 0.35;
  }
  if (lang === 'ja') return KANA_HANGUL.test(s) && !/[\uac00-\ud7af]/.test(s);
  if (lang === 'ko') return /[\uac00-\ud7af]/.test(s);
  return false;
}

const BAD_MARKERS = [
  'INVALID SOURCE LANGUAGE',
  'INVALID TARGET LANGUAGE',
  'QUERY LENGTH LIMIT',
  'PLEASE SELECT TWO DISTINCT LANGUAGES',
  'MYMEMORY WARNING',
  'NO QUERY SPECIFIED',
];

function clean(out) {
  const s = String(out || '').trim();
  if (!s) return '';
  const up = s.toUpperCase();
  if (BAD_MARKERS.some((m) => up.includes(m))) return '';
  return s;
}

async function get(url, timeout = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, {
      signal: ctl.signal,
      headers: {
        'User-Agent': UA,
        Accept: 'application/json,text/plain,*/*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });
    if (!r.ok) {
      const err = new Error('http ' + r.status);
      err.status = r.status;
      throw err;
    }
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

/** 解析各家返回格式 */
function parseGoogle(body) {
  let j;
  try {
    j = JSON.parse(body);
  } catch {
    return { text: '', src: '' };
  }
  // 格式 A：[[["译文","原文",...]],null,"ja",...]
  if (Array.isArray(j) && Array.isArray(j[0]) && Array.isArray(j[0][0])) {
    const text = j[0].map((s) => (Array.isArray(s) ? s[0] || '' : '')).join('');
    return { text: clean(text), src: (j[2] && String(j[2])) || '' };
  }
  // 格式 B：[["译文","ja"]]
  if (Array.isArray(j) && Array.isArray(j[0]) && typeof j[0][0] === 'string') {
    return { text: clean(j[0][0]), src: String(j[0][1] || '') };
  }
  // 格式 C：{sentences:[{trans}]}
  if (j && Array.isArray(j.sentences)) {
    return { text: clean(j.sentences.map((s) => s.trans || '').join('')), src: j.src || '' };
  }
  // 格式 D：["译文"]
  if (Array.isArray(j) && typeof j[0] === 'string') {
    return { text: clean(j[0]), src: '' };
  }
  return { text: '', src: '' };
}

async function googleTranslate(text, target) {
  const q = encodeURIComponent(text);
  const endpoints = [
    'https://translate.google.com/translate_a/single?client=gtx&dt=t&sl=auto&tl=' + target + '&q=' + q,
    'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=' + target + '&q=' + q,
    'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=auto&tl=' + target + '&q=' + q,
  ];
  let lastErr = null;
  for (const url of endpoints) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const body = await get(url);
        const r = parseGoogle(body);
        if (r.text) return r;
        lastErr = new Error('empty');
      } catch (e) {
        lastErr = e;
        if (e.status === 429 || e.status === 503) {
          await new Promise((r) => setTimeout(r, 400 + attempt * 900));
          continue;
        }
        break;
      }
    }
  }
  throw lastErr || new Error('translate failed');
}

function guessSrc(text) {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  return 'en';
}

async function myMemory(text, target) {
  const src = guessSrc(text);
  if (src === target || src.startsWith('zh')) throw new Error('same lang');
  const url =
    'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(text.slice(0, 480)) +
    '&langpair=' + encodeURIComponent(src + '|' + target);
  const body = await get(url);
  let j;
  try {
    j = JSON.parse(body);
  } catch {
    throw new Error('bad json');
  }
  const out = j && j.responseData && j.responseData.translatedText;
  const ok = clean(out);
  if (!ok) throw new Error('empty');
  return { text: ok, src };
}

/** 单段翻译（带缓存）。返回 {text, src, cached, failed} */
export async function translateOne(text, target = 'zh-CN') {
  const raw = String(text || '');
  if (!raw.trim()) return { text: '', src: '', cached: true };
  const key = target + '\u0001' + raw;
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true };

  if (looksLike(raw, target)) {
    const same = { text: raw, src: target };
    cache.set(key, same);
    return { ...same, cached: true };
  }

  const failedAt = fails.get(key);
  if (failedAt && Date.now() - failedAt < FAIL_TTL) {
    return { text: '', src: '', cached: false, failed: true };
  }

  const chunks = splitChunks(raw, 1400);
  const parts = [];
  let src = '';
  for (const c of chunks) {
    let got = null;
    try {
      got = await googleTranslate(c, target);
    } catch {
      try {
        got = await myMemory(c, target);
      } catch {
        fails.set(key, Date.now());
        return { text: '', src: '', cached: false, failed: true };
      }
    }
    parts.push(got.text);
    if (!src && got.src) src = got.src;
  }
  const out = { text: parts.join(''), src };
  cache.set(key, out);
  return { ...out, cached: true };
}

function splitChunks(s, size) {
  if (s.length <= size) return [s];
  const out = [];
  let rest = s;
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size * 0.5) cut = rest.lastIndexOf('. ', size);
    if (cut < size * 0.5) cut = size;
    out.push(rest.slice(0, cut + 1));
    rest = rest.slice(cut + 1);
  }
  if (rest) out.push(rest);
  return out;
}

export function cachedTranslation(text, target) {
  const hit = cache.get(target + '\u0001' + String(text || ''));
  return hit ? hit.text : undefined;
}

export function putTranslation(text, target, translated, src = '') {
  if (text && translated) cache.set(target + '\u0001' + text, { text: translated, src });
}

export function detectScript(text) {
  const s = String(text || '');
  if (!s) return '';
  if (KANA_HANGUL.test(s)) return /[\uac00-\ud7af]/.test(s) ? 'ko' : 'ja';
  if ((s.match(CJK) || []).length > 0) return 'zh';
  if (/[\u0400-\u04ff]/.test(s)) return 'ru';
  if (/[\u0600-\u06ff]/.test(s)) return 'ar';
  return 'latin';
}
