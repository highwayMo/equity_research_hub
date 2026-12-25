"""Equity Research Hub Windows 后台无黑框启动器。"""

import os
import socket
import subprocess
import sys
import tempfile
import time
import webbrowser

from backend.config import HOST, PORT

URL = f"http://{HOST}:{PORT}"
STARTUP_LOG_PATH = os.path.join(tempfile.gettempdir(), "equity_research_hub_startup.log")


def is_port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((HOST, port)) == 0


def _read_startup_log() -> str:
    try:
        with open(STARTUP_LOG_PATH, "r", encoding="utf-8", errors="replace") as f:
            content = f.read().strip()
        if not content:
            return ""
        lines = content.splitlines()
        return "\n".join(lines[-20:])
    except OSError:
        return ""


def _open_browser_if_needed(open_browser: bool) -> None:
    if open_browser:
        webbrowser.open(URL)


def main() -> None:
    open_browser = "--no-browser" not in sys.argv

    # 如果服务已经在运行，直接打开浏览器并退出 CMD
    if is_port_open(PORT):
        _open_browser_if_needed(open_browser)
        sys.exit(0)

    # 优先使用 pythonw.exe，确保后台运行不弹出黑框
    python_dir = os.path.dirname(sys.executable)
    pythonw = os.path.join(python_dir, "pythonw.exe")
    exe = pythonw if os.path.exists(pythonw) else sys.executable

    base_dir = os.path.dirname(os.path.abspath(__file__))
    app_path = os.path.join(base_dir, "app.py")

    log_file = None
    try:
        try:
            log_file = open(STARTUP_LOG_PATH, "wb")
            stderr_target = log_file
        except OSError:
            stderr_target = subprocess.DEVNULL

        creationflags = 0
        if os.name == "nt":
            creationflags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP

        proc = subprocess.Popen(
            [exe, app_path],
            cwd=base_dir,
            stdout=subprocess.DEVNULL,
            stderr=stderr_target,
            stdin=subprocess.DEVNULL,
            creationflags=creationflags,
            close_fds=True,
        )
    except Exception as e:
        print(f"启动后台服务异常: {e}")
        sys.exit(1)
    finally:
        if log_file is not None:
            log_file.close()

    # 最多等待 10 秒，检测端口是否成功监听；若子进程提前退出则立即报错
    for _ in range(20):
        if is_port_open(PORT):
            _open_browser_if_needed(open_browser)
            sys.exit(0)  # 成功 -> 通知 .bat 关闭 CMD
        exit_code = proc.poll()
        if exit_code is not None:
            print(f"后台服务异常退出（退出码: {exit_code}）。")
            err_detail = _read_startup_log()
            if err_detail:
                print("--- 错误日志 ---")
                print(err_detail)
            sys.exit(1)
        time.sleep(0.5)

    print(f"启动超时：未在 10 秒内检测到端口 {PORT}。")
    err_detail = _read_startup_log()
    if err_detail:
        print("--- 错误日志 ---")
        print(err_detail)
    sys.exit(1)  # 失败 -> 通知 .bat 停住 CMD


if __name__ == "__main__":
    main()
