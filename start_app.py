import os
import sys
import time
import socket
import subprocess
import webbrowser

PORT = 5000  # 改成你 app.py 实际使用的端口
URL = f"http://127.0.0.1:{PORT}"

def is_port_open(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0

def main():
    # 如果服务已经在运行，直接打开浏览器并退出 CMD
    if is_port_open(PORT):
        webbrowser.open(URL)
        sys.exit(0)

    # 找到 pythonw.exe，确保后台运行不弹新黑框
    python_dir = os.path.dirname(sys.executable)
    pythonw = os.path.join(python_dir, "pythonw.exe")
    exe = pythonw if os.path.exists(pythonw) else sys.executable

    app_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app.py")

    try:
        # 脱离当前 CMD 独立运行后台服务
        creationflags = 0
        if os.name == "nt":
            creationflags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP

        subprocess.Popen(
            [exe, app_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL,
            creationflags=creationflags,
            close_fds=True,
        )
    except Exception as e:
        print(f"启动后台服务异常: {e}")
        sys.exit(1)

    # 最多等待 10 秒，检测端口是否成功监听
    for _ in range(20):
        if is_port_open(PORT):
            webbrowser.open(URL)
            sys.exit(0)  # 成功 -> 通知 .bat 关闭 CMD
        time.sleep(0.5)

    print(f"启动超时：未在 10 秒内检测到端口 {PORT}。")
    sys.exit(1)  # 失败 -> 通知 .bat 停住 CMD

if __name__ == "__main__":
    main()
