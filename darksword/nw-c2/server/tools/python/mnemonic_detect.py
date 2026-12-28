#!/usr/bin/env python3
"""BIP39 助记词疑似检测（文本 / OCR 词列表）。"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np

try:
    from mnemonic import Mnemonic
except ImportError:
    Mnemonic = None  # type: ignore

_VALID_COUNTS = {12, 15, 18, 21, 24}
_WORD_RE = re.compile(r"^[a-z]{3,8}$")


def _wordlist() -> set[str]:
    if Mnemonic is not None:
        return set(Mnemonic("english").wordlist)
    # 极简兜底（不完整，仅防未装 mnemonic 时崩溃）
    return set()


def normalize_token(w: str) -> str:
    return re.sub(r"[^a-z]", "", w.lower())


def tokens_from_text(text: str) -> list[str]:
    text = text.replace("\u3000", " ")
    raw = re.split(r"[\s\r\n,;|/\\]+", text.lower())
    out: list[str] = []
    for t in raw:
        t = normalize_token(t)
        if t and _WORD_RE.match(t):
            out.append(t)
    return out


def tokens_reading_order(text: str) -> list[str]:
    """备忘录：从上到下（按行），行内从左到右；空格/Tab/换行/逗号等均可分词。"""
    text = text.replace("\u3000", " ")
    out: list[str] = []
    for line in text.splitlines():
        for part in re.split(r"[\s,;|/\\]+", line.strip().lower()):
            if part == "":
                continue
            t = normalize_token(part)
            if t and _WORD_RE.match(t):
                out.append(t)
    if not out and text.strip():
        return tokens_from_text(text)
    return out


def _match_word(w: str, wl: set[str]) -> tuple[str, bool]:
    if w in wl:
        return w, True
    if len(wl) == 0:
        return w, False
    for cand in wl:
        if len(cand) == len(w) and sum(a != b for a, b in zip(cand, w)) == 1:
            return cand, True
    return w, False


def longest_bip39_run(words: list[str], wl: set[str]) -> dict[str, Any]:
    best: dict[str, Any] = {
        "length": 0,
        "bip39_hits": 0,
        "start": 0,
        "words": [],
    }
    if not words:
        return best
    i = 0
    n = len(words)
    while i < n:
        hits = 0
        seq: list[str] = []
        j = i
        while j < n:
            _, ok = _match_word(words[j], wl)
            if not ok:
                break
            hits += 1
            seq.append(words[j])
            j += 1
        run_len = j - i
        if run_len > best["length"] or (run_len == best["length"] and hits > best["bip39_hits"]):
            best = {
                "length": run_len,
                "bip39_hits": hits,
                "start": i,
                "words": seq,
            }
        i += 1 if j == i else j
    return best


def analyze_words(words: list[str]) -> dict[str, Any]:
    wl = _wordlist()
    run = longest_bip39_run(words, wl)
    length = int(run["length"])
    hits = int(run["bip39_hits"])
    score = (hits / length) if length > 0 else 0.0
    likely = length in _VALID_COUNTS and score >= 0.85
    run_words: list[str] = list(run["words"]) if length > 0 else []
    return {
        "likely": likely,
        "word_count": length,
        "score": round(score, 4),
        "total_tokens": len(words),
        "bip39_hits": hits,
        "bip39_words": run_words,
        "mnemonic": " ".join(run_words),
    }


def cli_preview(result: dict[str, Any]) -> dict[str, Any]:
    """命令行 image/text 用：只保留判定结果 + 连续 BIP39 段（不写 OCR 噪声）。"""
    if not result.get("ok", True) and result.get("error"):
        return {"ok": False, "error": result.get("error")}
    words = result.get("bip39_words") or []
    out: dict[str, Any] = {
        "ok": result.get("ok", True),
        "likely": bool(result.get("likely")),
        "word_count": int(result.get("word_count") or 0),
        "score": float(result.get("score") or 0),
        "mnemonic": " ".join(words) if words else "",
    }
    return out


def analyze_ordered_tokens(words: list[str]) -> dict[str, Any]:
    """与相册一致：先按阅读顺序保留 BIP39 词；数量 12/15/18/21/24 则判定，否则退回最长连续段。"""
    seq = bip39_sequence_preserving(words)
    if len(seq) in _VALID_COUNTS:
        return _analyze_from_sequence(seq)
    return analyze_words(words)


def analyze_text(text: str) -> dict[str, Any]:
    return analyze_ordered_tokens(tokens_reading_order(text))


def _bbox_center(bbox: Any) -> tuple[float, float]:
    xs = [float(p[0]) for p in bbox]
    ys = [float(p[1]) for p in bbox]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def bip39_sequence_preserving(words: list[str]) -> list[str]:
    """保留阅读顺序，只保留 BIP39 词（含 1 字距纠错）。"""
    wl = _wordlist()
    out: list[str] = []
    for w in words:
        canon, ok = _match_word(w, wl)
        if ok:
            out.append(canon)
    return out


def _cluster_rows(items: list[tuple[float, float, str]], y_gap: float) -> list[str]:
    """钱包备份页常见 2/3 列网格：先按行聚类，行内再按 x 从左到右。"""
    if not items:
        return []
    items = sorted(items, key=lambda t: (t[0], t[1]))
    rows: list[list[tuple[float, float, str]]] = []
    for cy, cx, word in items:
        placed = False
        for row in rows:
            if row and abs(cy - row[0][0]) <= y_gap:
                row.append((cy, cx, word))
                placed = True
                break
        if not placed:
            rows.append([(cy, cx, word)])
    rows.sort(key=lambda r: sum(c[0] for c in r) / len(r))
    ordered: list[str] = []
    for row in rows:
        row.sort(key=lambda t: t[1])
        ordered.extend(w for _, _, w in row)
    return ordered


def sort_easyocr_results(results: list[tuple[Any, str, float]]) -> list[str]:
    """网格助记词页：行聚类 + 列排序（避免同一行 y 差几个像素导致 2/3 列读乱）。"""
    wl = _wordlist()
    cells: list[tuple[float, float, str]] = []
    heights: list[float] = []
    for bbox, text, conf in results:
        if float(conf) < 0.55:
            continue
        tokens = tokens_from_text(str(text))
        if not tokens:
            continue
        cx, cy = _bbox_center(bbox)
        ys = [float(p[1]) for p in bbox]
        heights.append(max(ys) - min(ys))
        for tok in tokens:
            if float(conf) >= 0.85 or tok in wl:
                cells.append((cy, cx, tok))
    if not cells:
        return []
    if len(cells) >= 2:
        dys = []
        prev = sorted(c[0] for c in cells)
        for i in range(1, len(prev)):
            d = prev[i] - prev[i - 1]
            if d > 8:
                dys.append(d)
        dys.sort()
        row_gap = float(dys[0]) * 0.45 if dys else 48.0
    else:
        row_gap = 48.0
    if heights:
        row_gap = max(row_gap, (sum(heights) / len(heights)) * 1.2)
    return _cluster_rows(cells, y_gap=row_gap)


def _analyze_from_sequence(seq: list[str]) -> dict[str, Any]:
    length = len(seq)
    score = 1.0 if length > 0 else 0.0
    likely = length in _VALID_COUNTS and score >= 0.85
    return {
        "likely": likely,
        "word_count": length,
        "score": round(score, 4),
        "total_tokens": length,
        "bip39_hits": length,
        "bip39_words": list(seq),
        "mnemonic": " ".join(seq),
    }


def load_image_rgb(path: str) -> np.ndarray | None:
    """解码为 H×W×3 RGB；HEIC 需 pillow-heif，避免 EasyOCR 直接读路径失败。"""
    p = Path(path)
    suffix = p.suffix.lower()
    if suffix in (".heic", ".heif"):
        try:
            import pillow_heif  # type: ignore

            pillow_heif.register_heif_opener()
        except ImportError:
            pass
    try:
        from PIL import Image

        with Image.open(path) as im:
            im.load()
            rgb = im.convert("RGB")
            arr = np.asarray(rgb)
            if arr.ndim == 3 and arr.shape[0] >= 2 and arr.shape[1] >= 2:
                return arr
    except Exception:
        pass
    try:
        import cv2  # type: ignore

        bgr = cv2.imread(str(path), cv2.IMREAD_COLOR)
        if bgr is not None and bgr.size > 0 and bgr.ndim == 3:
            return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    except Exception:
        pass
    return None


_OCR_READERS: dict[bool, Any] = {}


def get_easyocr_reader(gpu: bool = False):
    """批次扫描复用同一 Reader，避免每张图冷启动 + 缩短持锁时间。"""
    if gpu in _OCR_READERS:
        return _OCR_READERS[gpu]
    try:
        import easyocr  # type: ignore
    except ImportError as e:
        raise RuntimeError(f"easyocr not installed: {e}") from e
    _OCR_READERS[gpu] = easyocr.Reader(["en"], gpu=gpu, verbose=False)
    return _OCR_READERS[gpu]


def analyze_image_path(path: str, gpu: bool = False, reader: Any | None = None) -> dict[str, Any]:
    try:
        import easyocr  # type: ignore  # noqa: F401
    except ImportError as e:
        return {"ok": False, "error": f"easyocr not installed: {e}"}

    img = load_image_rgb(path)
    if img is None:
        return {"ok": False, "error": "image_load_failed", "file": path}

    try:
        ocr = reader if reader is not None else get_easyocr_reader(gpu)
        results = ocr.readtext(img, detail=1, paragraph=False)
    except Exception as e:
        return {"ok": False, "error": f"ocr_failed: {e}", "file": path}

    words = sort_easyocr_results(results)
    meta = analyze_ordered_tokens(words)
    meta["ok"] = True
    meta["ocr_blocks"] = len(results)
    return meta
