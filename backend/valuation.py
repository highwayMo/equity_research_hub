"""估值模型库静态页面托管、参数本地持久化与全局服务悬浮组件注入模块。"""

import json
import os
import re
import threading
from datetime import datetime
from flask import Blueprint, abort, jsonify, request, send_from_directory

from .config import SERVICE_WIDGET_URL, STATIC_COMMON_DIR, VALUATION_DIR, VALUATION_STATE_DIR

valuation_bp = Blueprint("valuation", __name__)
_state_lock = threading.Lock()


def inject_service_widget(html: str) -> str:
    """在 HTML 页面中注入右上角全局服务状态悬浮组件（避免重复注入）。"""
    tag = f'<script src="{SERVICE_WIDGET_URL}"></script>'
    if f'src="{SERVICE_WIDGET_URL}"' in html:
        return html
    if "</body>" in html:
        return html.replace("</body>", f"  {tag}\n</body>", 1)
    return html + f"\n{tag}"


def _resolve_safe_path(root_dir: str, relative_path: str) -> str:
    """校验目标路径严格位于允许目录内，防止路径穿越与 Windows 跨盘符异常。"""
    root = os.path.abspath(root_dir)
    target = os.path.abspath(os.path.join(root, relative_path))
    try:
        is_safe = os.path.commonpath([root, target]) == root
    except ValueError:
        is_safe = False
    if not is_safe:
        abort(403)
    return target


@valuation_bp.route("/")
def index():
    """首页：个股基本面研究与估值模型导航中心。"""
    index_path = _resolve_safe_path(VALUATION_DIR, "index.html")
    if not os.path.isfile(index_path):
        abort(404)
    with open(index_path, "r", encoding="utf-8") as f:
        return inject_service_widget(f.read())


@valuation_bp.route("/valuation/<path:filename>")
def valuation_assets(filename: str):
    """托管估值模型公司子页面、注册表脚本与静态资源，并对 HTML 自动注入悬浮组件。"""
    if filename.lower().endswith(".html"):
        full_path = _resolve_safe_path(VALUATION_DIR, filename)
        if os.path.isfile(full_path):
            with open(full_path, "r", encoding="utf-8") as f:
                return inject_service_widget(f.read())
        abort(404)
    return send_from_directory(VALUATION_DIR, filename)


@valuation_bp.route("/favicon.ico")
def favicon():
    """提供统一浏览器标签页图标。"""
    icon_path = os.path.join(STATIC_COMMON_DIR, "app_icon.ico")
    if os.path.isfile(icon_path):
        return send_from_directory(STATIC_COMMON_DIR, "app_icon.ico", mimetype="image/vnd.microsoft.icon")
    return "", 204


def _valuation_state_path(stock_code: str) -> str:
    """校验并生成单只股票参数缓存文件路径（严格限制在 VALUATION_STATE_DIR 内）。"""
    safe_code = re.sub(r"[^A-Za-z0-9._-]", "", str(stock_code or "").strip().upper())
    if not safe_code or safe_code in (".", ".."):
        abort(400)
    return _resolve_safe_path(VALUATION_STATE_DIR, f"{safe_code}.json")


@valuation_bp.route("/api/valuation/state/<stock_code>", methods=["GET"])
def get_valuation_state(stock_code: str):
    """读取单只股票本地持久化的估值与经营参数。"""
    path = _valuation_state_path(stock_code)
    if not os.path.isfile(path):
        return jsonify({"ok": True, "exists": False, "state": None})
    try:
        with _state_lock:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
        return jsonify({"ok": True, "exists": True, "state": data})
    except Exception as e:
        return jsonify({"ok": False, "error": f"读取参数缓存失败: {e}"}), 500


@valuation_bp.route("/api/valuation/state/<stock_code>", methods=["POST"])
def save_valuation_state(stock_code: str):
    """原子保存单只股票的估值与经营参数到本地磁盘（reports/.cache/valuation_params/）。"""
    path = _valuation_state_path(stock_code)
    payload = request.get_json(force=True, silent=True)
    if not isinstance(payload, dict):
        return jsonify({"ok": False, "error": "无效的 JSON 参数体"}), 400

    record = {
        "code": stock_code.strip().upper(),
        "base": payload.get("base") if isinstance(payload.get("base"), dict) else {},
        "formula": payload.get("formula") if isinstance(payload.get("formula"), dict) else {},
        "custom": payload.get("custom") if isinstance(payload.get("custom"), dict) else {},
        "updatedAt": payload.get("updatedAt") or datetime.now().isoformat(timespec="seconds"),
    }
    try:
        with _state_lock:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            tmp_path = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(record, f, ensure_ascii=False, indent=2)
            os.replace(tmp_path, path)
        return jsonify({"ok": True, "updatedAt": record["updatedAt"]})
    except OSError as e:
        return jsonify({"ok": False, "error": f"写入参数缓存失败: {e}"}), 500


@valuation_bp.route("/api/valuation/state/<stock_code>", methods=["DELETE"])
def delete_valuation_state(stock_code: str):
    """重置参数时删除本地磁盘缓存文件。"""
    path = _valuation_state_path(stock_code)
    try:
        with _state_lock:
            if os.path.isfile(path):
                os.remove(path)
        return jsonify({"ok": True})
    except OSError as e:
        return jsonify({"ok": False, "error": f"删除参数缓存失败: {e}"}), 500
