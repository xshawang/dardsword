# -*- coding: utf-8 -*-
"""任务执行器：复用解密器自己的 pipeline，只把开关调成服务模式。"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import main as M  # noqa: E402

M.TP_BRUTE = os.environ.get("WAR_TP_BRUTE") == "1"
workers = int(os.environ.get("WAR_WORKERS") or "2")
target = sys.argv[1]

dict_passwords = M.load_dict_passwords()
print("[*] 服务模式：进程 %d，字典 %d 条，TokenPocket 穷举 %s"
      % (workers, len(dict_passwords), "开" if M.TP_BRUTE else "关"), flush=True)
M.process_file(target, workers, False, dict_passwords)
