#!/usr/bin/env python3
"""双进程启动器：admin(7000) + delivery(7070)，便于本地/单机跑。"""
import os, subprocess, sys, time, signal
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PY = sys.executable


def spawn(args, log):
    f = open(ROOT / 'logs' / log, 'ab', buffering=0)
    return subprocess.Popen(args, cwd=ROOT, stdout=f, stderr=f, start_new_session=True)


def main():
    (ROOT / 'logs').mkdir(exist_ok=True)
    admin = spawn([PY, '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '7000'], 'admin.log')
    time.sleep(1.5)
    deliv = spawn([PY, 'exploit_server.py', '-H', '127.0.0.1', '-p', '7070'], 'delivery.log')
    print(f'admin pid={admin.pid} → http://127.0.0.1:7000')
    print(f'delivery pid={deliv.pid} → http://127.0.0.1:7070')
    stop = lambda *_: (admin.terminate(), deliv.terminate(), sys.exit(0))
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    admin.wait(); deliv.wait()


if __name__ == '__main__':
    main()
