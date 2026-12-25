"""服务生命周期管理模块（心跳、手动停止、单页关闭 5 秒宽限自动退出）。"""

import os
import secrets
import threading
from flask import Blueprint, jsonify, request

lifecycle_bp = Blueprint("lifecycle", __name__)

_shutdown_token = secrets.token_urlsafe(32)
_http_server = None
_shutdown_timer = None
_timer_lock = threading.Lock()


def set_http_server(server) -> None:
    """注册 Werkzeug HTTP Server 实例，供优雅停机调用。"""
    global _http_server
    _http_server = server


def get_shutdown_token() -> str:
    """返回当前进程的停机校验 Token（兼容 /api/shutdown 接口）。"""
    return _shutdown_token


def force_exit() -> None:
    """彻底结束 Flask 服务进程并释放监听端口。"""
    if _http_server is not None:
        _http_server.shutdown()
    else:
        os._exit(0)


def cancel_shutdown() -> None:
    """取消已排队的自动停机倒计时。"""
    global _shutdown_timer
    with _timer_lock:
        if _shutdown_timer is not None:
            _shutdown_timer.cancel()
            _shutdown_timer = None


@lifecycle_bp.route("/api/shutdown", methods=["POST"])
def shutdown():
    """兼容旧版带 Token 的本地停机接口。"""
    if request.remote_addr != "127.0.0.1":
        return jsonify({"ok": False, "error": "Forbidden"}), 403
    if not secrets.compare_digest(request.headers.get("X-Shutdown-Token", ""), _shutdown_token):
        return jsonify({"ok": False, "error": "Forbidden"}), 403
    if _http_server is None:
        return jsonify({"ok": False, "error": "Server is not running"}), 503

    timer = threading.Timer(0.5, _http_server.shutdown)
    timer.daemon = True
    timer.start()
    return jsonify({"ok": True})


@lifecycle_bp.route("/api/service/status", methods=["GET"])
def service_status():
    """页面加载或刷新时确认服务在线，同时取消关机倒计时。"""
    cancel_shutdown()
    return jsonify({"running": True})


@lifecycle_bp.route("/api/service/heartbeat", methods=["POST"])
def service_heartbeat():
    """接收前端心跳并取消关机倒计时。"""
    cancel_shutdown()
    return jsonify({"ok": True})


@lifecycle_bp.route("/api/service/shutdown", methods=["POST"])
def service_shutdown():
    """点击右上角服务悬浮按钮时立刻停止后台服务。"""
    cancel_shutdown()
    timer = threading.Timer(0.3, force_exit)
    timer.daemon = True
    timer.start()
    return jsonify({"running": False, "message": "服务已停止"})


@lifecycle_bp.route("/api/service/page_closed", methods=["POST"])
def service_page_closed():
    """关闭或离开页面时启动 5 秒宽限期，区分刷新/跳转与真正关闭。"""
    global _shutdown_timer
    cancel_shutdown()
    with _timer_lock:
        _shutdown_timer = threading.Timer(5.0, force_exit)
        _shutdown_timer.daemon = True
        _shutdown_timer.start()
    return "", 204
