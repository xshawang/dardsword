# -*- coding: utf-8 -*-
"""提取 handleMemoScan / handleExecuteCommand / httpPost 函数片段"""
import os

BASE = r"C:\Users\Administrator\Downloads\wwwroot_nJA4T\新v2\backend\chains\C10"
src = open(os.path.join(BASE, "pe_main.js"), "r", encoding="utf-8", errors="replace").read()
out = os.path.join(BASE, "analysis_extract3.txt")

chunks = []
for name in ["function handleMemoScan", "function handleExecuteCommand", "function httpPost", "function _md5file", "function readFileB64"]:
    i = src.find(name)
    if i == -1:
        continue
    chunks.append(f"===== {name} @ {i} =====\n" + src[i:i+3000])

with open(out, "w", encoding="utf-8") as f:
    f.write("\n\n\n".join(chunks))
print("written", out, os.path.getsize(out))
