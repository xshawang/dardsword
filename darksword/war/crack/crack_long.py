#!/usr/bin/env python3
"""5 个长密码钱包共用一个定时任务。

键盘上报密码后：先试对应钱包，成功后再用同一条密码试这个设备上其余未解开的钱包。
没有键盘密码就保持 pending。

  python3 crack_long.py
"""
import sys

from crack_common import BUNDLE_WALLET, LONG, connect, load_payload, mark, publish_success, try_wallet


def passwords_for(cur, device_id):
    cur.execute(
        "SELECT bundle_id, password FROM device_app_passwords WHERE device_id=%s AND password<>''",
        (device_id,),
    )
    rows = []
    for row in cur.fetchall():
        pwd = (row["password"] or "").strip()
        if not pwd:
            continue
        rows.append((BUNDLE_WALLET.get(row["bundle_id"], ""), pwd))
    return rows


def ordered(wallet, pairs):
    first = [pwd for src, pwd in pairs if src == wallet]
    rest = [pwd for src, pwd in pairs if src != wallet]
    out = []
    for pwd in first + rest:
        if pwd not in out:
            out.append(pwd)
    return out


def attempt(cur, job, data, payload, password):
    ok, entry = try_wallet(data, job["wallet"], password)
    if not ok:
        return False
    mark(cur, job["id"], "done", password)
    publish_success(job, password, entry, payload)
    print("done", job["wallet"], job["uuid"], file=sys.stderr)
    return True


def main():
    conn = connect()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, device_id, uuid, war_path, wallet FROM war_password_jobs "
        "WHERE kind='long' AND status='pending' AND wallet IN (%s,%s,%s,%s,%s) ORDER BY id"
        % ("%s", "%s", "%s", "%s", "%s"),
        LONG,
    )
    jobs = list(cur.fetchall())
    by_uuid = {}
    for job in jobs:
        by_uuid.setdefault(job["uuid"], []).append(job)
    for uuid, group in by_uuid.items():
        pairs = passwords_for(cur, group[0]["device_id"])
        if not pairs:
            print("no keyboard password", uuid, file=sys.stderr)
            continue
        cache = {}
        pending = {job["wallet"]: job for job in group}
        for job in list(group):
            if job["wallet"] not in pending:
                continue
            try:
                data, payload = cache.get(job["war_path"]) or load_payload(job["war_path"])
                cache[job["war_path"]] = (data, payload)
            except Exception as e:
                print("payload", job["id"], e, file=sys.stderr)
                continue
            hit = ""
            for password in ordered(job["wallet"], pairs):
                if attempt(cur, job, data, payload, password):
                    hit = password
                    pending.pop(job["wallet"], None)
                    break
            if not hit:
                continue
            for other_name, other in list(pending.items()):
                try:
                    odata, opayload = cache.get(other["war_path"]) or load_payload(other["war_path"])
                    cache[other["war_path"]] = (odata, opayload)
                except Exception as e:
                    print("payload", other["id"], e, file=sys.stderr)
                    continue
                if attempt(cur, other, odata, opayload, hit):
                    pending.pop(other_name, None)
    return 0


if __name__ == "__main__":
    sys.exit(main())
