"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAppleNotesBundle = isAppleNotesBundle;
exports.extractNotesFromSqlite = extractNotesFromSqlite;
exports.findNoteStoreSqlite = findNoteStoreSqlite;
const child_process_1 = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib_1 = require("zlib");
const NOTES_BUNDLE = 'group.com.apple.notes';
function isAppleNotesBundle(bundleId) {
    return String(bundleId || '').trim() === NOTES_BUNDLE;
}
function appleDate(seconds) {
    if (seconds == null)
        return null;
    return new Date(Date.UTC(2001, 0, 1) + Number(seconds) * 1000);
}
function decompress(buf) {
    if (!(buf === null || buf === void 0 ? void 0 : buf.length))
        return Buffer.alloc(0);
    for (const fn of [zlib_1.gunzipSync, zlib_1.inflateSync, zlib_1.inflateRawSync]) {
        try {
            return fn(buf);
        }
        catch (_a) {
            // try next
        }
    }
    return Buffer.from(buf);
}
function readVarint(buf, i) {
    let result = 0;
    let shift = 0;
    while (i < buf.length) {
        const b = buf[i++];
        result |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0)
            return [result >>> 0, i];
        shift += 7;
        if (shift > 35)
            throw new Error('varint too long');
    }
    throw new Error('eof');
}
function extractStrings(buf, depth = 0, out = []) {
    if (depth > 8 || !(buf === null || buf === void 0 ? void 0 : buf.length))
        return out;
    let i = 0;
    while (i < buf.length) {
        const start = i;
        try {
            let tag;
            [tag, i] = readVarint(buf, i);
            const wire = tag & 7;
            if (wire === 2) {
                let len;
                [len, i] = readVarint(buf, i);
                if (len < 0 || i + len > buf.length)
                    break;
                const chunk = buf.subarray(i, i + len);
                i += len;
                const s = chunk.toString('utf8');
                const bad = /[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(s);
                const printable = [...s].filter(ch => ch === '\n' ||
                    ch === '\r' ||
                    ch === '\t' ||
                    ch.charCodeAt(0) >= 0x20).length;
                const looksText = !bad &&
                    s.length > 0 &&
                    printable / s.length > 0.9 &&
                    /[\p{L}\p{N}]/u.test(s);
                if (looksText)
                    out.push({ field: tag >>> 3, text: s });
                else
                    extractStrings(chunk, depth + 1, out);
            }
            else if (wire === 0) {
                [, i] = readVarint(buf, i);
            }
            else if (wire === 1) {
                i += 8;
            }
            else if (wire === 5) {
                i += 4;
            }
            else {
                break;
            }
        }
        catch (_a) {
            break;
        }
        if (i <= start)
            break;
    }
    return out;
}
function uniqueTexts(items) {
    const seen = new Set();
    const list = [];
    for (const item of items) {
        if (seen.has(item.text))
            continue;
        seen.add(item.text);
        list.push(item);
    }
    return list;
}
function toBuffer(value) {
    if (!value)
        return Buffer.alloc(0);
    if (Buffer.isBuffer(value))
        return value;
    if (value instanceof Uint8Array)
        return Buffer.from(value);
    return Buffer.from(value);
}
/**
 * 复制 sqlite 及 -wal/-shm，尽量用 Python 做 checkpoint 合并 WAL
 */
function prepareSqliteCopy(dbPath) {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notestore-'));
    const dest = path.join(workDir, path.basename(dbPath));
    fs.copyFileSync(dbPath, dest);
    for (const suffix of ['-wal', '-shm']) {
        const side = `${dbPath}${suffix}`;
        if (fs.existsSync(side)) {
            fs.copyFileSync(side, `${dest}${suffix}`);
        }
    }
    try {
        (0, child_process_1.execFileSync)('python', [
            '-c',
            `import sqlite3; c=sqlite3.connect(r'''${dest.replace(/'/g, "\\'")}'''); c.execute('PRAGMA wal_checkpoint(TRUNCATE)'); c.close()`,
        ], { timeout: 60000, stdio: 'ignore' });
    }
    catch (_a) {
        // 无 Python 或 checkpoint 失败时仍读主库
    }
    return { workDir, dbPath: dest };
}
let sqlJsPromise = null;
function loadSqlJs() {
    if (!sqlJsPromise) {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const initSqlJs = require('sql.js');
        const wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
        sqlJsPromise = Promise.resolve(initSqlJs({
            locateFile: (file) => file.endsWith('.wasm') ? wasmPath : file,
        }));
    }
    return sqlJsPromise;
}
/**
 * 从 NoteStore.sqlite 提取备忘录正文（进程内 sql.js）
 */
async function extractNotesFromSqlite(dbPath) {
    var _a, _b, _c, _d, _e;
    const prepared = prepareSqliteCopy(dbPath);
    try {
        const SQL = await loadSqlJs();
        const fileBuffer = fs.readFileSync(prepared.dbPath);
        const db = new SQL.Database(fileBuffer);
        try {
            const rows = db.exec(`
        SELECT
          o.Z_PK AS id,
          o.ZTITLE1 AS title,
          o.ZSNIPPET AS snippet,
          o.ZIDENTIFIER AS identifier,
          o.ZFOLDER AS folderId,
          o.ZISPASSWORDPROTECTED AS locked,
          o.ZMODIFICATIONDATE1 AS modified,
          d.ZDATA AS data
        FROM ZICCLOUDSYNCINGOBJECT o
        LEFT JOIN ZICNOTEDATA d ON d.ZNOTE = o.Z_PK
        WHERE o.ZTITLE1 IS NOT NULL
          AND IFNULL(o.ZMARKEDFORDELETION, 0) = 0
        ORDER BY o.Z_PK
      `);
            const notes = [];
            if (rows[0]) {
                const cols = rows[0].columns;
                for (const values of rows[0].values) {
                    const r = {};
                    cols.forEach((c, idx) => {
                        r[c] = values[idx];
                    });
                    const raw = decompress(toBuffer(r.data));
                    const strings = uniqueTexts(extractStrings(raw));
                    const body = (_c = (_b = (_a = strings.find(s => s.field === 2)) === null || _a === void 0 ? void 0 : _a.text) !== null && _b !== void 0 ? _b : strings.map(s => s.text).join('\n')) !== null && _c !== void 0 ? _c : '';
                    notes.push({
                        id: r.id,
                        title: r.title,
                        body,
                        snippet: r.snippet || null,
                        identifier: r.identifier || null,
                        folderId: r.folderId || null,
                        locked: !!r.locked,
                        modified: (_e = (_d = appleDate(r.modified)) === null || _d === void 0 ? void 0 : _d.toISOString()) !== null && _e !== void 0 ? _e : null,
                        texts: strings,
                    });
                }
            }
            return notes;
        }
        finally {
            db.close();
        }
    }
    finally {
        try {
            fs.rmSync(prepared.workDir, { recursive: true, force: true });
        }
        catch (_f) {
            // ignore
        }
    }
}
/** 在目录树中查找 NoteStore.sqlite */
function findNoteStoreSqlite(rootDir) {
    const stack = [rootDir];
    while (stack.length) {
        const dir = stack.pop();
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        }
        catch (_a) {
            continue;
        }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                stack.push(full);
            }
            else if (entry.isFile() &&
                entry.name.toLowerCase() === 'notestore.sqlite') {
                return full;
            }
        }
    }
    return null;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZXh0cmFjdC1ub3Rlcy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS91dGlscy9leHRyYWN0LW5vdGVzLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7O0FBb0JBLGdEQUVDO0FBNEpELHdEQStEQztBQUdELGtEQXVCQztBQTNRRCxpREFBNkM7QUFDN0MseUJBQXlCO0FBQ3pCLHlCQUF5QjtBQUN6Qiw2QkFBNkI7QUFDN0IsK0JBQStEO0FBYy9ELE1BQU0sWUFBWSxHQUFHLHVCQUF1QixDQUFDO0FBRTdDLFNBQWdCLGtCQUFrQixDQUFDLFFBQWlCO0lBQ2xELE9BQU8sTUFBTSxDQUFDLFFBQVEsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsS0FBSyxZQUFZLENBQUM7QUFDeEQsQ0FBQztBQUVELFNBQVMsU0FBUyxDQUFDLE9BQWtDO0lBQ25ELElBQUksT0FBTyxJQUFJLElBQUk7UUFBRSxPQUFPLElBQUksQ0FBQztJQUNqQyxPQUFPLElBQUksSUFBSSxDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsSUFBSSxFQUFFLENBQUMsRUFBRSxDQUFDLENBQUMsR0FBRyxNQUFNLENBQUMsT0FBTyxDQUFDLEdBQUcsSUFBSSxDQUFDLENBQUM7QUFDakUsQ0FBQztBQUVELFNBQVMsVUFBVSxDQUFDLEdBQVc7SUFDN0IsSUFBSSxDQUFDLENBQUEsR0FBRyxhQUFILEdBQUcsdUJBQUgsR0FBRyxDQUFFLE1BQU0sQ0FBQTtRQUFFLE9BQU8sTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQztJQUN6QyxLQUFLLE1BQU0sRUFBRSxJQUFJLENBQUMsaUJBQVUsRUFBRSxrQkFBVyxFQUFFLHFCQUFjLENBQUMsRUFBRSxDQUFDO1FBQzNELElBQUksQ0FBQztZQUNILE9BQU8sRUFBRSxDQUFDLEdBQUcsQ0FBQyxDQUFDO1FBQ2pCLENBQUM7UUFBQyxXQUFNLENBQUM7WUFDUCxXQUFXO1FBQ2IsQ0FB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