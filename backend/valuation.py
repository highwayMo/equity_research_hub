"""估值模型库静态页面托管与全局服务悬浮组件注入模块。"""

import os
from flask import Blueprint, abort, send_from_directory

from .config import SERVICE_WIDGET_URL, STATIC_COMMON_DIR, VALUATION_DIR

valuation_bp = Blueprint("valuation", __name__)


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
