import socket
import subprocess
import sys
import tempfile
import time
import webbrowser
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent
HOST = "127.0.0.1"
PORT = 5000
URL = f"http://{HOST}:{PORT}"
STARTUP_TIMEOUT = 20


def _is_port_open(timeout=0.3):
    try:
        with socket.create_connection((HOST, PORT), timeout=timeout):
            return True
    except OSError:
        return False


def _print_startup_log(path):
    try:
        output = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        print(f"Could not read startup log: {exc}")
        return
    if output:
        print(output[-12000:])
    else:
        print("No startup output was captured.")


def main():
    if sys.platform != "win32":
        print("This launcher is intended for Windows.")
        return 1

    if _is_port_open():
        webbrowser.open(URL)
        return 0

    log_path = Path(tempfile.gettempdir()) / "report_downloader_startup.log"
    creation_flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    try:
        with log_path.open("w", encoding="utf-8") as log_file:
            process = subprocess.Popen(
                [sys.executable, "-u", str(BASE_DIR / "app.py")],
                cwd=str(BASE_DIR),
                stdin=subprocess.DEVNULL,
                stdout=log_file,
                stderr=subprocess.STDOUT,
                creationflags=creation_flags,
            )

            deadline = time.monotonic() + STARTUP_TIMEOUT
            while time.monotonic() < deadline:
                if _is_port_open():
                    return 0
                if process.poll() is not None:
                    print(f"Server process exited with code {process.returncode}.")
                    _print_startup_log(log_path)
                    return 1
                time.sleep(0.25)

            print(f"Server did not start within {STARTUP_TIMEOUT} seconds.")
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
            _print_startup_log(log_path)
            return 1
    except OSError as exc:
        print(f"Could not start the server: {exc}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
