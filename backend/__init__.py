"""Equity Research Hub 后端业务模块包。"""

from .config import BASE_DIR, HOST, PORT, REPORTS_ROOT, STATIC_COMMON_DIR, VALUATION_DIR
from .downloader import downloader_bp
from .lifecycle import get_shutdown_token, lifecycle_bp, set_http_server
from .valuation import inject_service_widget, valuation_bp

__all__ = [
    "BASE_DIR",
    "HOST",
    "PORT",
    "REPORTS_ROOT",
    "STATIC_COMMON_DIR",
    "VALUATION_DIR",
    "downloader_bp",
    "get_shutdown_token",
    "inject_service_widget",
    "lifecycle_bp",
    "set_http_server",
    "valuation_bp",
]
