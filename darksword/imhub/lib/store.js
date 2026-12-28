import fs from 'node:fs';
import path from 'node:path';

const tmpSuffix = '.tmp-' + process.pid;

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + tmpSuffix;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  } catch (e) {
    console.error('writeJson failed', file, e && e.message);
  }
}

/** 节流落盘：同一文件 800ms 内只写一次 */
export function throttleJson(file, getData, ms = 800) {
  let timer = null;
  let pending = false;
  return () => {
    if (pending) return;
    pending = true;
    timer = setTimeout(() => {
      pending = false;
      timer = null;
      writeJson(file, getData());
    }, ms);
    if (timer.unref) timer.unref();
  };
}

export function now() {
  return Date.now();
}

/** 极简 LRU：翻译缓存用 */
export class LRU {
  constructor(max = 4000) {
    this.max = max;
    this.map = new Map();
  }
  get(k) {
    if (!this.map.has(k)) return undefined;
    const v = this.map.get(k);
    this.map.delete(k);
    this.map.set(k, v);
    return v;
  }
  set(k, v) {
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, v);
    if (this.map.size > this.max) {
      const first = this.map.keys().next().value;
      this.map.delete(first);
    }
  }
  has(k) {
    return this.map.has(k);
  }
}
