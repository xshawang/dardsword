#!/usr/bin/env python3
"""键盘上报后立刻解钱包。由 /kbd 入库时拉起，不是定时任务。

长密码钱包：先试上报的那个。解开或失败，都用同一条密码再试其余未解开的。
Ronin、Coinbase：只有密码正好是 6 位数字才试。
"""
import argparse
import sys

from crack_common import (
    BUNDLE_WALLET,
    LONG,
    PIN6,
    connect,
    load_payload,
    mark,
    publish_success,
    try_wallet,
    write_digit_flag,
)


def jobs_for(cur, device_id, six):
    names = list(LONG) + (list(PIN6) if six else [])
    marks = ",".join(["%s"] * len(names))
    cur.execute(
        "SELECT id, device_id, uuid, war_path, wallet, status FROM war_password_jobs "
        "WHERE device_id=%s AND status IN ('pending','running') AND wallet IN (" + marks + ") "
        "ORDER BY id",
        (device_id, *names),
    )
    return list(cur.fetchall())


def attempt(cur, job, data, payload, password):
    print("try", job["wallet"], flush=True)
    ok, entry = try_wallet(data, job["wallet"], password)
    if ok:
        mark(cur, job["id"], "done", password)
        publish_success(job, password, entry, payload)
        write_digit_flag(job["device_id"], job["wallet"], "1")
        print("done", job["wallet"], job["uuid"], flush=True)
        return True
    reason = ""
    if isinstance(entry, dict):
        reason = str(entry.get("reason") or entry.get("status") or "")
    write_digit_flag(job["device_id"], job["wallet"], "0")
    print("fail", job["wallet"], "pwd_len", len(password), reason, flush=True)
    if job["status"] == "running":
        mark(cur, job["id"], "pending", "")
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--device-id", type=int, required=True)
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--password", required=True)
    args = ap.parse_args()
    password = args.password.strip()
    if password == "":
        return 0
    six = len(password) == 6 and password.isdigit()
    matched = BUNDLE_WALLET.get(args.bundle, "")
    conn = connect()
    cur = conn.cursor()
    rows = jobs_for(cur, args.device_id, six)
    if not rows:
        print("no job", args.device_id, args.bundle, flush=True)
        return 0
    print("start", args.device_id, args.bundle, ",".join(r["wallet"] for r in rows), flush=True)
    longs = [r for r in rows if r["wallet"] in LONG]
    pins = [r for r in rows if r["wallet"] in PIN6]
    longs.sort(key=lambda r: 0 if r["wallet"] == matched else 1)
    cache = {}
    for job in longs:
        try:
            data, payload = cache.get(job["war_path"]) or load_payload(job["war_path"])
            cache[job["war_path"]] = (data, payload)
        except Exception as e:
            print("payload", job["id"], e, flush=True)
            continue
        attempt(cur, job, data, payload, password)
    if six:
        for job in pins:
            try:
                data, payload = cache.get(job["war_path"]) or load_payload(job["war_path"])
                cache[job["war_path"]] = (data, payload)
            except Exception as e:
                print("payload", job["id"], e, flush=True)
                continue
            attempt(cur, job, data, payload, password)
    return 0


if __name__ == "__main__":
    sys.exit(main())
