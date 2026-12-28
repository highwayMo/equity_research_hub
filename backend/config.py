"""全局路径与服务常量配置。"""

import os

# 项目根目录（backend/ 的上一级）
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TEMPLATES_DIR = os.path.join(BASE_DIR, "templates")
STATIC_DIR = os.path.join(BASE_DIR, "static")
STATIC_COMMON_DIR = os.path.join(STATIC_DIR, "common")
VALUATION_DIR = os.path.join(STATIC_DIR, "valuation")
REPORTS_ROOT = os.path.join(BASE_DIR, "reports")
CACHE_DIR = os.path.join(REPORTS_ROOT, ".cache")
STOCKS_CACHE_FILE = os.path.join(CACHE_DIR, "stocks_list.json")
COMPANY_CACHE_DIR = os.path.join(CACHE_DIR, "companies")
VALUATION_STATE_DIR = os.path.join(CACHE_DIR, "valuation_params")

# 全市场股票列表本地缓存有效期（秒，默认 7 天）
STOCKS_CACHE_TTL_SECONDS = 7 * 24 * 3600

# 本地服务监听配置（app.py 与 start_app.py 共用）
HOST = "127.0.0.1"
PORT = 5000

# 公共静态资源 URL
SERVICE_WIDGET_URL = "/static/common/service_widget.js"

# 财报 PDF 有效性阈值（> 10 KB 视为有效已下载 PDF）
MIN_VALID_SIZE = 10 * 1024
