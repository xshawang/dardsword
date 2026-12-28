# -*- coding: utf-8 -*-
"""提取 pe_main.js 中 sendFileChunked / chunk_index / total_chunks 相关片段"""
import os

BASE = r"C:\Users\Administrator\Downloads\wwwroot_nJA4T\新v2\backend\chains\C10"
src = open(os.path.join(BASE, "pe_main.js"), "r", encoding="utf-8", errors="replace").read()
out = os.path.join(BASE, "analysis_extract2.txt")

chunks = []
for name in ["sendFileChunked", "chunk_index", "total_chunks", "_buildWalletPkg", "_queryPhotosPaths"]:
    start = 0
    for _ in range(3):
        i = src.find(name, start)
        if i == -1:
            break
        chunks.append(f"===== {name} @ {i} =====\n" + src[max(0, i-150):i+2400])
        start = i + 1

with open(out, "w", encoding="utf-8") as f:
    f.write("\n\n\n".join(chunks))
print("written", out, os.path.getsize(out))
