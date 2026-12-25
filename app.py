"""Equity Research Hub — Flask 应用入口与本地服务启动器。"""

import socket
import webbrowser

from flask import Flask
from werkzeug.serving import make_server

from backend import (
    HOST,
    PORT,
    downloader_bp,
    lifecycle_bp,
    set_http_server,
    valuation_bp,
)
from backend.config import STATIC_DIR, TEMPLATES_DIR


def create_app() -> Flask:
    """创建并装配所有业务 Blueprint 的 Flask 实例。"""
    flask_app = Flask(
        __name__,
        template_folder=TEMPLATES_DIR,
        static_folder=STATIC_DIR,
    )
    flask_app.register_blueprint(valuation_bp)
    flask_app.register_blueprint(downloader_bp)
    flask_app.register_blueprint(lifecycle_bp)
    return flask_app


app = create_app()


def _is_port_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.5):
            return True
    except OSError:
        return False


def main() -> None:
    url = f"http://{HOST}:{PORT}"
    if _is_port_open(HOST, PORT):
        print(f"Equity Research Hub 已在运行，正在打开浏览器: {url}")
        webbrowser.open(url)
        return

    print(f"Equity Research Hub 已启动，请访问: {url}")
    print("如需关闭程序，请点击页面右上角的“服务运行中”悬浮按钮或按 Ctrl + C。")
    server = make_server(HOST, PORT, app, threaded=True)
    set_http_server(server)
    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
