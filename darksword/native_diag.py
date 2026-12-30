#!/usr/bin/env python3
"""Server-side verdict for the silent NATIVE_BRIDGE diagnostics."""
import json
import re
import sqlite3
import sys

DB = "/opt/darksword/backend/darksword.db"
uuid = sys.argv[1] if len(sys.argv) > 1 else "ios-ffc1055bece226e6d7648af3fa905388"

con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
rows = con.execute(
    "select id,timestamp,level,phase,message,extra_json from device_exploit_logs "
    "where upper(device_uuid)=upper(?) and (phase='NATIVE_BRIDGE' or message like '%[NATIVE-BRIDGE]%') "
    "order by id desc limit 30",
    (uuid,),
).fetchall()

print("device:", uuid)
dev = con.execute(
    "select last_seen,last_command_time,exploit_status from devices where upper(device_uuid)=upper(?)",
    (uuid,),
).fetchone()
if dev:
    print("device state:", dict(dev))
for status, n in con.execute(
    "select status,count(*) from commands where upper(device_uuid)=upper(?) group by status", (uuid,)
):
    print("commands:", status, n)

if not rows:
    print("verdict: NO_NATIVE_BRIDGE_LOGS (device has not loaded the new native_bridge.js yet)")
    sys.exit(0)

print("latest NATIVE_BRIDGE logs (newest first):")
for r in rows[:12]:
    msg = (r["message"] or "").replace("\n", " ")[:400]
    print(" ", r["timestamp"], msg)

last = rows[0]
m = re.search(r"\[NATIVE-BRIDGE\]\s+([A-Za-z0-9_]+)", last["message"] or "")
stage = m.group(1) if m else "unknown"
verdict = {
    "primitives_missing": "PRIMITIVES_MISSING",
    "boot": "CRASH_OR_STOP_BEFORE_MEM_BEGIN (symbol resolution done, MEM allocation not started)",
    "mem_begin": "CRASH_INSIDE_MALLOC_CALL",
    "mem_result": "MALLOC_FINISHED (check extra_json.ok; next getpid self-test not reached)",
    "getpid_begin": "CRASH_INSIDE_GETPID_CALL",
    "getpid_result": "GETPID_OK (crash before/inside open setup)",
    "strlen_begin": "CRASH_INSIDE_STRLEN_POINTER_CALL",
    "strlen_result": "STRLEN_RETURNED (check len vs expected)",
    "open_begin": "CRASH_INSIDE_OPEN_POINTER_CALL",
    "open_result": "OPEN_RETURNED (check fd in extra_json)",
    "selftest_fail": "SELFTEST_FAILED (see error in extra_json)",
    "enabled": "NATIVE_BRIDGE_ENABLED",
}.get(stage, "UNKNOWN_STAGE")
print("verdict:", verdict, "| last_stage:", stage)
try:
    extra = json.loads(last["extra_json"] or "{}")
    print("last_extra:", json.dumps(extra, ensure_ascii=False)[:1000])
except Exception:
    pass
