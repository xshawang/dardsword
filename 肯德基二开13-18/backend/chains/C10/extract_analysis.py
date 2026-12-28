# -*- coding: utf-8 -*-
"""提取 pe_main.js (C2 Agent) 关键上报函数体，写入本目录 analysis_extract.txt"""
import re, os

BASE = r"C:\Users\Administrator\Downloads\wwwroot_nJA4T\新v2\backend\chains\C10"
SRC = os.path.join(BASE, "pe_main.js")
OUT = os.path.join(BASE, "analysis_extract.txt")

src = open(SRC, "r", encoding="utf-8", errors="replace").read()

def grab(name, span=2600, count=4):
    chunks = []
    start = 0
    for _ in range(count):
        i = src.find(name, start)
        if i == -1:
            break
        chunks.append(f"===== {name} @ {i} =====\n" + src[max(0, i-150):i+span])
        start = i + 1
    return "\n\n".join(chunks)

out = []
for name in ["_hqUploadPhoto", "hqPost", "sendResult", "_senBeacon", "handlePhotos", "api/user/check", "api/user/pic"]:
    out.append(grab(name))

with open(OUT, "w", encoding="utf-8") as f:
    f.write("\n\n\n".join(out))

print("written", OUT, os.path.getsize(OUT))
