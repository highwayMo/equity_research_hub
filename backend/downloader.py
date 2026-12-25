"""财报 PDF 下载器模块（巨潮资讯检索、本地持久化缓存、本地 PDF 扫描与批量/单份下载）。"""

from concurrent.futures import ThreadPoolExecutor
import json
import os
import random
import re
import subprocess
import sys
import threading
import time
from datetime import datetime

import requests
from requests.adapters import HTTPAdapter
from flask import Blueprint, jsonify, render_template, request

from .config import (
    COMPANY_CACHE_DIR,
    MIN_VALID_SIZE,
    REPORTS_ROOT,
    STOCKS_CACHE_FILE,
    STOCKS_CACHE_TTL_SECONDS,
)
from .valuation import inject_service_widget

downloader_bp = Blueprint("downloader", __name__)

SEARCH_URL = "https://www.cninfo.com.cn/new/hisAnnouncement/query"
PDF_BASE_URL = "https://static.cninfo.com.cn/"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/126.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Origin": "https://www.cninfo.com.cn",
    "Referer": "https://www.cninfo.com.cn/new/commonUrl/pageOfSearch?url=disclosure/list/search",
    "X-Requested-With": "XMLHttpRequest",
}

CATEGORY_MAP = {
    "一季报": "category_yjdbg_szsh",
    "半年报": "category_bndbg_szsh",
    "三季报": "category_sjdbg_szsh",
    "年报": "category_ndbg_szsh",
}

ALL_REPORT_TYPES = ["一季报", "半年报", "三季报", "年报"]
EXCLUDE_KEYWORDS = ["摘要", "英文", "取消", "更正", "提示性", "业绩快报"]

_stocks_lock = threading.Lock()
_session_lock = threading.Lock()
_cache_lock = threading.Lock()
_shared_session = None
stocks_cache = []


def sanitize_filename(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|]', "_", name).strip()


def format_size(num_bytes: int) -> str:
    if not num_bytes or num_bytes <= 0:
        return "—"
    if num_bytes < 1024 * 1024:
        return f"{max(1, round(num_bytes / 1024))} KB"
    return f"{num_bytes / (1024 * 1024):.1f} MB"


def detect_market(code: str) -> dict:
    """
    统一识别股票所属市场、交易所与板块（已预留美股接口）：
    - 688 / 689 开头 -> 科创板 (SH / sse / 科创)
    - 300 / 301 / 302 开头 -> 创业板 (SZ / szse / 创业)
    - 60 / 90 开头 -> 沪市主板 (SH / sse / 沪)
    - 00 / 20 开头 -> 深市主板 (SZ / szse / 深)
    - 纯字母代码（如 NVDA、AAPL）-> 美股预留 (US / us / 美)
    """
    raw = str(code).strip().upper()
    if re.fullmatch(r"[A-Z][A-Z0-9.\-]{0,6}", raw):
        return {"exchange": "US", "column": "us", "board": "美股", "badge": "美", "market": "US"}
    if raw.startswith(("688", "689")):
        return {"exchange": "SH", "column": "sse", "board": "科创板", "badge": "科创", "market": "CN"}
    if raw.startswith(("300", "301", "302")):
        return {"exchange": "SZ", "column": "szse", "board": "创业板", "badge": "创业", "market": "CN"}
    if raw.startswith(("6", "9")):
        return {"exchange": "SH", "column": "sse", "board": "沪市主板", "badge": "沪", "market": "CN"}
    return {"exchange": "SZ", "column": "szse", "board": "深市主板", "badge": "深", "market": "CN"}


def detect_report_type(title: str):
    """根据公告标题或本地文件名识别报告类型，优先判断季报/半年报避免被“年报”误匹配。"""
    if any(k in title for k in ("第一季度报告", "一季度报告", "一季报", "第1季度报告", "1季度报告")) or re.search(
        r"(?:^|[^A-Za-z0-9])(?:Q1|1Q)(?:[^A-Za-z0-9]|$)", title, re.I
    ):
        return "一季报"
    if any(k in title for k in ("第三季度报告", "三季度报告", "三季报", "第3季度报告", "3季度报告")) or re.search(
        r"(?:^|[^A-Za-z0-9])(?:Q3|3Q)(?:[^A-Za-z0-9]|$)", title, re.I
    ):
        return "三季报"
    if any(k in title for k in ("半年度报告", "半年度", "中期报告", "半年报", "中报")) or re.search(
        r"(?:^|[^A-Za-z0-9])H1(?:[^A-Za-z0-9]|$)", title, re.I
    ):
        return "半年报"
    if any(k in title for k in ("年度报告", "年报")) or re.search(
        r"(?:^|[^A-Za-z0-9])FY(?:[^A-Za-z0-9]|$)", title, re.I
    ):
        return "年报"
    return None


def parse_report_year(title: str, pub_date: str, report_type: str) -> int:
    """提取报告期所属年份（如 2026-03 发布的 2025年年度报告 归属 2025）。"""
    match = re.search(r"((?:19|20)\d{2})\s*年", title)
    if match:
        return int(match.group(1))
    # 兼容去掉开头公告日期前缀后的本地简写文件名，如 2020-03-21_2019_FY.pdf 或 2019_Q1.pdf
    stripped = re.sub(r"^(?:19|20)\d{2}-\d{2}-\d{2}_", "", title)
    match_plain = re.search(r"((?:19|20)\d{2})", stripped)
    if match_plain:
        return int(match_plain.group(1))
    pub_year = int(pub_date[:4])
    return pub_year - 1 if report_type == "年报" else pub_year


def _dir_has_pdf(path: str) -> bool:
    if not os.path.isdir(path):
        return False
    try:
        return any(name.lower().endswith(".pdf") for name in os.listdir(path))
    except OSError:
        return False


def _is_within_root(root: str, target: str) -> bool:
    """校验 target 严格位于 root 目录内，兼容 Windows 跨盘符路径。"""
    try:
        return os.path.commonpath([root, target]) == root
    except ValueError:
        return False


def get_save_dir(stock: dict) -> str:
    root = os.path.abspath(REPORTS_ROOT)
    code_safe = sanitize_filename(str(stock["code"]))
    name_safe = sanitize_filename(str(stock.get("name", "")))
    folder = sanitize_filename(f"{code_safe}_{name_safe}" if name_safe else code_safe)
    target = os.path.abspath(os.path.join(root, folder))
    if not _is_within_root(root, target):
        raise ValueError("非法的保存目录路径")

    # 兼容股票曾用名（如 ST/*ST 摘帽）：精确目录不存在或无 PDF 时，按代码前缀匹配已有目录
    if not _dir_has_pdf(target) and os.path.isdir(root):
        prefix = f"{code_safe}_"
        for entry in sorted(os.listdir(root)):
            if entry.startswith(prefix):
                candidate = os.path.abspath(os.path.join(root, entry))
                if _is_within_root(root, candidate) and _dir_has_pdf(candidate):
                    return candidate
    return target


def get_session() -> requests.Session:
    """进程内复用带连接池与 Cookie 的巨潮 Session，避免每次查询重复握手与预热。"""
    global _shared_session
    with _session_lock:
        if _shared_session is not None:
            return _shared_session
        session = requests.Session()
        adapter = HTTPAdapter(pool_connections=8, pool_maxsize=16)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        try:
            session.get(
                "https://www.cninfo.com.cn/new/commonUrl/pageOfSearch?url=disclosure/list/search",
                headers=HEADERS,
                timeout=10,
            )
        except Exception:
            pass
        _shared_session = session
        return _shared_session


def _write_json_atomic(path: str, payload: dict) -> None:
    """原子写入 JSON 缓存文件，避免半写入损坏。"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp_path = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp_path, path)


def _load_stocks_disk_cache(allow_expired: bool = False):
    """从本地磁盘缓存读取全市场股票表（0 网络请求）。"""
    if not os.path.isfile(STOCKS_CACHE_FILE):
        return None
    try:
        with open(STOCKS_CACHE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        stocks = data.get("stocks")
        saved_at = float(data.get("savedAt", 0))
        if not isinstance(stocks, list) or not stocks:
            return None
        if not allow_expired and (time.time() - saved_at) > STOCKS_CACHE_TTL_SECONDS:
            return None
        return stocks
    except Exception:
        return None


def _save_stocks_disk_cache(stocks: list) -> None:
    payload = {
        "savedAt": time.time(),
        "updatedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "count": len(stocks),
        "stocks": stocks,
    }
    try:
        with _cache_lock:
            _write_json_atomic(STOCKS_CACHE_FILE, payload)
    except OSError:
        pass


def _company_cache_path(code: str) -> str:
    root = os.path.abspath(COMPANY_CACHE_DIR)
    code_safe = sanitize_filename(str(code).strip().upper())
    if not code_safe:
        raise ValueError("非法的股票代码")
    target = os.path.abspath(os.path.join(root, f"{code_safe}.json"))
    if not _is_within_root(root, target):
        raise ValueError("非法的缓存文件路径")
    return target


def _load_company_cache(code: str):
    """读取单只股票的本地持久化巨潮披露缓存。"""
    try:
        path = _company_cache_path(code)
    except ValueError:
        return None
    if not os.path.isfile(path):
        return None
    try:
        with _cache_lock:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
        if not isinstance(data, dict) or not isinstance(data.get("reports"), list):
            return None
        return data
    except Exception:
        return None


def _save_company_cache(
    code: str,
    stock: dict,
    fresh_reports: list,
    start_year: int,
    end_year: int,
    report_types: list,
) -> dict:
    """将本次巨潮查询结果合并并持久化到本地缓存（保留范围外的历史缓存不丢失）。"""
    path = _company_cache_path(code)
    refreshed_type_set = set(report_types)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    with _cache_lock:
        existing = None
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    existing = json.load(f)
            except Exception:
                existing = None

        merged_by_key = {}
        if isinstance(existing, dict) and isinstance(existing.get("reports"), list):
            for rec in existing["reports"]:
                yr = rec.get("reportYear")
                rt = rec.get("reportType")
                if yr is None or not rt:
                    continue
                # 本次刷新范围内的条目以最新巨潮结果为准，范围外的历史记录保留
                if start_year <= yr <= end_year and rt in refreshed_type_set:
                    continue
                merged_by_key[(yr, rt)] = rec

        for rec in fresh_reports:
            key = (rec["reportYear"], rec["reportType"])
            merged_by_key[key] = {
                "reportYear": rec["reportYear"],
                "reportType": rec["reportType"],
                "title": rec["title"],
                "date": rec["date"],
                "url": rec["url"],
                "filename": rec["filename"],
            }

        type_order = {t: idx for idx, t in enumerate(ALL_REPORT_TYPES)}
        merged_reports = sorted(
            merged_by_key.values(),
            key=lambda r: (-int(r["reportYear"]), type_order.get(r["reportType"], 99)),
        )

        old_start = existing.get("queriedStartYear") if isinstance(existing, dict) else None
        old_end = existing.get("queriedEndYear") if isinstance(existing, dict) else None
        old_types = existing.get("queriedTypes") if isinstance(existing, dict) else []

        queried_start = min(old_start, start_year) if isinstance(old_start, int) else start_year
        queried_end = max(old_end, end_year) if isinstance(old_end, int) else end_year
        queried_types = [t for t in ALL_REPORT_TYPES if t in (set(old_types or []) | refreshed_type_set)]

        payload = {
            "stock": {
                "code": str(stock.get("code", code)).upper(),
                "name": stock.get("name", ""),
                "orgId": stock.get("orgId", ""),
                "column": stock.get("column", ""),
                "exchange": stock.get("exchange", ""),
            },
            "queriedStartYear": queried_start,
            "queriedEndYear": queried_end,
            "queriedTypes": queried_types,
            "updatedAt": now_str,
            "reports": merged_reports,
        }
        try:
            _write_json_atomic(path, payload)
        except OSError:
            pass
        return payload


def load_stocks(session: requests.Session = None, force_refresh: bool = False):
    """加载全市场 A 股列表：优先内存 -> 本地持久化磁盘缓存 -> 并发拉取沪深 JSON。"""
    global stocks_cache
    if not force_refresh:
        with _stocks_lock:
            if stocks_cache:
                return stocks_cache
        disk_stocks = _load_stocks_disk_cache(allow_expired=False)
        if disk_stocks:
            with _stocks_lock:
                stocks_cache = disk_stocks
            return disk_stocks

    sess = session or get_session()
    urls = [
        ("szse", "https://www.cninfo.com.cn/new/data/szse_stock.json"),
        ("sse", "https://www.cninfo.com.cn/new/data/sse_stock.json"),
    ]

    def _fetch_one(col_url):
        col, url = col_url
        items = []
        try:
            resp = sess.get(url, headers=HEADERS, timeout=15)
            resp.raise_for_status()
            for item in resp.json().get("stockList", []):
                items.append({
                    "code": item.get("code", ""),
                    "name": item.get("zwjc", ""),
                    "orgId": item.get("orgId", ""),
                    "column": col,
                    "exchange": "SH" if col == "sse" else "SZ",
                })
        except Exception:
            pass
        return items

    result = []
    with ThreadPoolExecutor(max_workers=2) as pool:
        for chunk in pool.map(_fetch_one, urls):
            result.extend(chunk)

    if result:
        with _stocks_lock:
            stocks_cache = result
        _save_stocks_disk_cache(result)
        return result

    # 联网失败时兜底使用过期的本地磁盘缓存
    fallback = _load_stocks_disk_cache(allow_expired=True)
    if fallback:
        with _stocks_lock:
            stocks_cache = fallback
        return fallback
    return []


def query_cninfo_reports(session: requests.Session, stock: dict, start_year: int, end_year: int, report_types: list):
    """查询巨潮资讯公告列表，并按 (reportYear, reportType) 去重保留最新披露版本。"""
    categories = ";".join([CATEGORY_MAP[t] for t in report_types if t in CATEGORY_MAP])
    if not categories:
        return [], "请至少选择一种报告类型"

    # 年报通常在次年 1–4 月披露，查询截止日期顺延到 end_year + 1 年 6 月末
    se_date = f"{start_year}-01-01~{end_year + 1}-06-30"
    selected_type_set = set(report_types)
    dedup = {}
    all_reports = []
    page_num = 1

    while True:
        payload = {
            "pageNum": page_num,
            "pageSize": 30,
            "column": stock["column"],
            "tabName": "fulltext",
            "plate": "",
            "stock": f"{stock['code']},{stock['orgId']}",
            "searchkey": "",
            "secid": "",
            "category": categories,
            "trade": "",
            "seDate": se_date,
            "sortName": "time",
            "sortType": "desc",
            "isHLtitle": "true",
        }
        try:
            resp = session.post(SEARCH_URL, data=payload, headers=HEADERS, timeout=15)
            resp.raise_for_status()
            res_json = resp.json()
        except Exception as e:
            return None, f"查询巨潮接口失败: {e}"

        anns = res_json.get("announcements") or []
        if not anns:
            break

        for ann in anns:
            title = re.sub(r"<.*?>", "", ann.get("announcementTitle", "")).strip()
            if any(kw in title for kw in EXCLUDE_KEYWORDS):
                continue
            adjunct_url = ann.get("adjunctUrl", "")
            if not adjunct_url.lower().endswith(".pdf"):
                continue

            report_type = detect_report_type(title)
            if not report_type or report_type not in selected_type_set:
                continue

            pub_time = time.strftime("%Y-%m-%d", time.localtime(ann.get("announcementTime", 0) / 1000))
            report_year = parse_report_year(title, pub_time, report_type)
            if report_year < start_year or report_year > end_year:
                continue

            key = (report_year, report_type)
            if key in dedup:
                continue  # 接口按时间倒序返回，保留最新披露版本（如修订版）

            filename = sanitize_filename(f"{pub_time}_{title}.pdf")
            item = {
                "reportYear": report_year,
                "reportType": report_type,
                "title": title,
                "date": pub_time,
                "url": PDF_BASE_URL + adjunct_url,
                "filename": filename,
            }
            dedup[key] = item
            all_reports.append(item)

        if not res_json.get("hasMore", False) or page_num >= 20:
            break
        page_num += 1
        time.sleep(random.uniform(0.05, 0.12))

    return all_reports, None


def inspect_local_file(save_dir: str, filename: str):
    save_path = os.path.join(save_dir, filename)
    if os.path.exists(save_path):
        size = os.path.getsize(save_path)
        if size > MIN_VALID_SIZE:
            return True, size
    return False, 0


def download_one_file(session: requests.Session, url: str, save_dir: str, filename: str):
    if not url.startswith(PDF_BASE_URL) or not url.lower().endswith(".pdf"):
        return {"ok": False, "status": "fail", "file": filename, "msg": "非法的 PDF 下载地址"}

    os.makedirs(save_dir, exist_ok=True)
    save_path = os.path.join(save_dir, sanitize_filename(filename))
    tmp_path = save_path + ".part"

    exists, existing_size = inspect_local_file(save_dir, os.path.basename(save_path))
    if exists:
        return {
            "ok": True,
            "status": "downloaded",
            "skipped": True,
            "file": os.path.basename(save_path),
            "size": existing_size,
            "sizeText": format_size(existing_size),
            "msg": "已存在，跳过",
        }

    try:
        with session.get(url, headers=HEADERS, stream=True, timeout=30) as resp:
            resp.raise_for_status()
            with open(tmp_path, "wb") as f:
                for chunk in resp.iter_content(chunk_size=16384):
                    if chunk:
                        f.write(chunk)
        size = os.path.getsize(tmp_path)
        if size <= MIN_VALID_SIZE:
            os.remove(tmp_path)
            return {
                "ok": False,
                "status": "fail",
                "file": os.path.basename(save_path),
                "size": size,
                "sizeText": format_size(size),
                "msg": "文件过小或异常，请重试",
            }
        os.replace(tmp_path, save_path)
        return {
            "ok": True,
            "status": "downloaded",
            "skipped": False,
            "file": os.path.basename(save_path),
            "size": size,
            "sizeText": format_size(size),
            "msg": "下载成功",
        }
    except Exception as e:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
        return {
            "ok": False,
            "status": "fail",
            "file": os.path.basename(save_path),
            "size": 0,
            "sizeText": "—",
            "msg": str(e),
        }


def _resolve_stock_for_query(session: requests.Session, stock: dict):
    """校验股票所属市场，并在缺少 orgId/column 时懒加载全市场列表补齐。"""
    market_info = detect_market(stock["code"])
    if market_info["market"] == "US":
        # 未来接入 SEC EDGAR / 美股财报下载逻辑时，只需在这里分发即可
        return None, (
            "已识别为美股代码，美股财报自动查询接口预留中，目前暂支持本地 PDF 扫描。",
            501,
        )

    if not stock.get("orgId") or not stock.get("column"):
        stocks_by_code = {s["code"]: s for s in load_stocks(session) if s.get("code")}
        matched = stocks_by_code.get(str(stock["code"]))
        if matched:
            stock = {**stock, **matched, **market_info}
        else:
            return None, (f"未在巨潮股票列表中找到代码 {stock['code']}", 404)

    return stock, None


def scan_local_companies():
    """快速扫描 reports 目录下已存在有效 PDF 的公司列表，不发起网络请求。"""
    root = os.path.abspath(REPORTS_ROOT)
    if not os.path.isdir(root):
        return []

    candidates = []
    for entry in sorted(os.listdir(root)):
        if entry.startswith("."):
            continue
        # 同时兼容 A股(6位数字_名称) 和 预留美股(纯字母代码_名称，如 NVDA_英伟达)
        m = re.match(r"^(\d{6}|[A-Za-z][A-Za-z0-9.\-]{0,6})_(.+)$", entry)
        if not m:
            continue
        full_dir = os.path.join(root, entry)
        if not os.path.isdir(full_dir):
            continue
        report_count = 0
        try:
            for fname in os.listdir(full_dir):
                if fname.lower().endswith(".pdf"):
                    fpath = os.path.join(full_dir, fname)
                    if os.path.isfile(fpath) and os.path.getsize(fpath) > MIN_VALID_SIZE:
                        report_count += 1
        except OSError:
            continue
        if report_count > 0:
            candidates.append((m.group(1).upper(), m.group(2), report_count))

    if not candidates:
        return []

    cached_stocks = stocks_cache or _load_stocks_disk_cache(allow_expired=True) or []
    stocks_by_code = {s["code"]: s for s in cached_stocks if s.get("code")}
    companies = []
    for code, folder_name, report_count in candidates:
        market_info = detect_market(code)
        matched = stocks_by_code.get(code)
        comp_cache = _load_company_cache(code)
        cache_updated_at = comp_cache.get("updatedAt") if comp_cache else None
        if matched and market_info["market"] == "CN":
            companies.append({
                **matched,
                **market_info,
                "reportCount": report_count,
                "cacheUpdatedAt": cache_updated_at,
            })
        else:
            companies.append({
                "code": code,
                "name": folder_name,
                "orgId": (comp_cache.get("stock") or {}).get("orgId", "") if comp_cache else "",
                **market_info,
                "reportCount": report_count,
                "cacheUpdatedAt": cache_updated_at,
            })
    return companies


def scan_local_reports(save_dir: str):
    """扫描本地目录中所有有效 PDF（>10KB），解析报告期年份与类型。"""
    all_local = []
    by_key = {}
    if not os.path.isdir(save_dir):
        return by_key, all_local

    try:
        entries = sorted(os.listdir(save_dir))
    except OSError:
        return by_key, all_local

    for fname in entries:
        if not fname.lower().endswith(".pdf"):
            continue
        full_path = os.path.join(save_dir, fname)
        if not os.path.isfile(full_path):
            continue
        try:
            size = os.path.getsize(full_path)
            if size <= MIN_VALID_SIZE:
                continue
            mtime = os.path.getmtime(full_path)
        except OSError:
            continue

        report_type = detect_report_type(fname)
        if not report_type:
            continue

        date_match = re.match(r"^(\d{4}-\d{2}-\d{2})_", fname)
        pub_date = date_match.group(1) if date_match else time.strftime("%Y-%m-%d", time.localtime(mtime))
        title_stem = re.sub(r"\.pdf$", "", fname, flags=re.I)
        title_clean = re.sub(r"^\d{4}-\d{2}-\d{2}_", "", title_stem)

        try:
            report_year = parse_report_year(title_stem, pub_date, report_type)
        except ValueError:
            continue
        if report_year < 1990 or report_year > datetime.now().year + 1:
            continue

        rec = {
            "reportYear": report_year,
            "reportType": report_type,
            "title": title_clean,
            "date": pub_date,
            "url": "",
            "filename": fname,
            "status": "downloaded",
            "size": size,
            "sizeText": format_size(size),
            "localOnly": True,
        }
        all_local.append(rec)
        key = (report_year, report_type)
        prev = by_key.get(key)
        if not prev or (rec["date"], rec["filename"]) >= (prev["date"], prev["filename"]):
            by_key[key] = rec

    return by_key, all_local


@downloader_bp.route("/downloader")
def downloader_page():
    max_year = max(datetime.now().year, 2026)
    html = render_template(
        "downloader.html",
        max_year=max_year,
        default_start=max(2015, max_year - 4),
        default_end=max_year,
    )
    return inject_service_widget(html)


@downloader_bp.route("/api/search_stock")
def search_stock():
    keyword = request.args.get("q", "").strip()
    if not keyword:
        return jsonify({"matches": []})
    force_refresh = request.args.get("refresh") in ("1", "true", "True")
    stocks = load_stocks(force_refresh=force_refresh)

    if re.fullmatch(r"\d{6}", keyword):
        matches = [s for s in stocks if s["code"] == keyword]
    else:
        exact = [s for s in stocks if s["name"] == keyword]
        fuzzy = [s for s in stocks if keyword in s["name"] or keyword in s["code"]]
        matches = exact if exact else fuzzy

    return jsonify({"matches": matches[:15]})


@downloader_bp.route("/api/local_companies")
def local_companies():
    companies = scan_local_companies()
    return jsonify({"ok": True, "companies": companies})


@downloader_bp.route("/api/list_reports", methods=["POST"])
def list_reports():
    data = request.get_json(force=True) or {}
    stock = data.get("stock")
    try:
        start_year = int(data.get("startYear", 2022))
        end_year = int(data.get("endYear", max(datetime.now().year, 2026)))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "年份参数格式无效"}), 400
    report_types = data.get("reportTypes") or ALL_REPORT_TYPES
    auto_expand = bool(data.get("autoExpand", False))
    refresh = bool(data.get("refresh", False))

    if not stock or not stock.get("code"):
        return jsonify({"ok": False, "error": "请先选择有效的股票"}), 400
    if start_year > end_year:
        return jsonify({"ok": False, "error": "起始年份不能大于结束年份"}), 400

    valid_types = [t for t in report_types if t in CATEGORY_MAP]
    if not valid_types:
        return jsonify({"ok": False, "error": "请至少勾选一种报告类型"}), 400
    valid_type_set = set(valid_types)

    market_info = detect_market(stock["code"])
    if market_info["market"] == "US":
        return jsonify({
            "ok": False,
            "error": "已识别为美股代码，美股财报自动查询接口预留中，目前暂支持本地 PDF 扫描。",
        }), 501

    try:
        save_dir = get_save_dir(stock)
    except ValueError as e:
        return jsonify({"ok": False, "error": str(e)}), 400

    # 实时扫描本地目录中的有效 PDF，确保“已下载”状态永远与本地磁盘一致
    local_by_key, _ = scan_local_reports(save_dir)
    matching_local = [r for r in local_by_key.values() if r["reportType"] in valid_type_set]
    local_years = [r["reportYear"] for r in matching_local]

    effective_start = start_year
    effective_end = end_year
    if auto_expand and local_years:
        effective_start = min(start_year, min(local_years))
        effective_end = max(end_year, max(local_years))

    cached = _load_company_cache(stock["code"])
    source = "local_only"
    cache_updated_at = cached.get("updatedAt") if cached else None
    cache_out_of_range = False
    cache_range = None

    if refresh:
        session = get_session()
        resolved_stock, resolve_err = _resolve_stock_for_query(session, stock)
        if resolve_err:
            err_msg, status_code = resolve_err
            return jsonify({"ok": False, "error": err_msg}), status_code
        stock = resolved_stock

        reports, err = query_cninfo_reports(session, stock, effective_start, effective_end, valid_types)
        if err:
            return jsonify({"ok": False, "error": err}), 500

        saved = _save_company_cache(stock["code"], stock, reports, effective_start, effective_end, valid_types)
        source = "remote"
        cache_updated_at = saved.get("updatedAt")
        cache_range = {
            "startYear": saved.get("queriedStartYear"),
            "endYear": saved.get("queriedEndYear"),
            "types": saved.get("queriedTypes", []),
        }
    elif cached:
        source = "cache"
        q_start = cached.get("queriedStartYear")
        q_end = cached.get("queriedEndYear")
        q_types = set(cached.get("queriedTypes") or [])
        cache_range = {
            "startYear": q_start,
            "endYear": q_end,
            "types": list(q_types),
        }
        cache_out_of_range = (
            (isinstance(q_start, int) and effective_start < q_start)
            or (isinstance(q_end, int) and effective_end > q_end)
            or (bool(q_types) and not valid_type_set.issubset(q_types))
        )
        reports = [
            r for r in cached.get("reports", [])
            if effective_start <= int(r.get("reportYear", 0)) <= effective_end
            and r.get("reportType") in valid_type_set
        ]
    else:
        reports = []

    items = []
    seen_keys = set()
    downloaded = missing = 0
    for r in reports:
        key = (r["reportYear"], r["reportType"])
        seen_keys.add(key)

        exists, size = inspect_local_file(save_dir, r["filename"])
        if exists:
            downloaded += 1
            items.append({
                **r,
                "status": "downloaded",
                "size": size,
                "sizeText": format_size(size),
                "localOnly": False,
            })
        elif key in local_by_key:
            # 兜底按 (reportYear, reportType) 匹配旧版/修订版/手动改名的本地 PDF
            loc = local_by_key[key]
            downloaded += 1
            items.append({
                **r,
                "filename": loc["filename"],
                "date": r["date"] or loc["date"],
                "status": "downloaded",
                "size": loc["size"],
                "sizeText": loc["sizeText"],
                "localOnly": False,
            })
        else:
            missing += 1
            items.append({
                **r,
                "status": "missing",
                "size": 0,
                "sizeText": "—",
                "localOnly": False,
            })

    # 将范围内巨潮未返回（如关键词被排除/本地手工放入）的有效 PDF 一并补入矩阵
    for key, loc in sorted(local_by_key.items(), key=lambda kv: (-kv[0][0], kv[0][1])):
        if key in seen_keys or loc["reportType"] not in valid_type_set:
            continue
        if effective_start <= loc["reportYear"] <= effective_end:
            downloaded += 1
            items.append(loc)

    hidden_local = [
        r for r in matching_local
        if r["reportYear"] < effective_start or r["reportYear"] > effective_end
    ]
    hidden_years = [r["reportYear"] for r in hidden_local]

    return jsonify({
        "ok": True,
        "saveDir": save_dir,
        "source": source,
        "cacheUpdatedAt": cache_updated_at,
        "hasRemoteCache": (source in ("remote", "cache")),
        "cacheOutOfRange": cache_out_of_range,
        "cacheRange": cache_range,
        "effectiveStartYear": effective_start,
        "effectiveEndYear": effective_end,
        "autoExpanded": (effective_start < start_year or effective_end > end_year),
        "reports": items,
        "summary": {
            "total": len(items),
            "downloaded": downloaded,
            "missing": missing,
        },
        "localSummary": {
            "count": len(matching_local),
            "minYear": min(local_years) if local_years else None,
            "maxYear": max(local_years) if local_years else None,
            "hiddenCount": len(hidden_local),
            "hiddenMinYear": min(hidden_years) if hidden_years else None,
            "hiddenMaxYear": max(hidden_years) if hidden_years else None,
        },
    })


@downloader_bp.route("/api/download_single", methods=["POST"])
def download_single():
    data = request.get_json(force=True) or {}
    stock = data.get("stock")
    report = data.get("report")

    if not stock or not stock.get("code"):
        return jsonify({"ok": False, "error": "缺少有效的股票信息"}), 400
    if not report or not report.get("url") or not report.get("title") or not report.get("date"):
        return jsonify({"ok": False, "error": "缺少有效的财报信息"}), 400

    try:
        save_dir = get_save_dir(stock)
    except ValueError as e:
        return jsonify({"ok": False, "error": str(e)}), 400

    filename = report.get("filename") or sanitize_filename(f"{report['date']}_{report['title']}.pdf")
    session = get_session()
    result = download_one_file(session, report["url"], save_dir, filename)
    result["saveDir"] = save_dir
    return jsonify(result), (200 if result["ok"] else 500)


@downloader_bp.route("/api/download", methods=["POST"])
def download_reports():
    """保留原有批量下载接口以兼容旧调用。"""
    data = request.get_json(force=True) or {}
    stock = data.get("stock")
    try:
        start_year = int(data.get("startYear", 2022))
        end_year = int(data.get("endYear", max(datetime.now().year, 2026)))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "年份参数格式无效"}), 400
    report_types = data.get("reportTypes", ALL_REPORT_TYPES)

    if not stock or not stock.get("code"):
        return jsonify({"ok": False, "error": "请先选择有效的股票"}), 400
    if start_year > end_year:
        return jsonify({"ok": False, "error": "起始年份不能大于结束年份"}), 400

    valid_types = [t for t in report_types if t in CATEGORY_MAP]
    if not valid_types:
        return jsonify({"ok": False, "error": "请至少勾选一种报告类型"}), 400

    session = get_session()
    resolved_stock, resolve_err = _resolve_stock_for_query(session, stock)
    if resolve_err:
        err_msg, status_code = resolve_err
        return jsonify({"ok": False, "error": err_msg}), status_code
    stock = resolved_stock

    all_reports, err = query_cninfo_reports(session, stock, start_year, end_year, valid_types)
    if err:
        return jsonify({"ok": False, "error": err}), 500

    try:
        save_dir = get_save_dir(stock)
    except ValueError as e:
        return jsonify({"ok": False, "error": str(e)}), 400

    os.makedirs(save_dir, exist_ok=True)
    logs = []
    downloaded = skipped = failed = 0

    for r in all_reports:
        res = download_one_file(session, r["url"], save_dir, r["filename"])
        if res["ok"] and res.get("skipped"):
            logs.append({"status": "skip", "file": res["file"], "msg": res["msg"]})
            skipped += 1
        elif res["ok"]:
            logs.append({"status": "ok", "file": res["file"], "msg": res["msg"]})
            downloaded += 1
            time.sleep(random.uniform(0.4, 0.9))
        else:
            logs.append({"status": "fail", "file": res["file"], "msg": res["msg"]})
            failed += 1

    return jsonify({
        "ok": True,
        "saveDir": save_dir,
        "summary": {"total": len(all_reports), "downloaded": downloaded, "skipped": skipped, "failed": failed},
        "logs": logs,
    })


@downloader_bp.route("/api/open_folder", methods=["POST"])
def open_folder():
    data = request.get_json(force=True) or {}
    raw_path = data.get("path") or ""
    root = os.path.abspath(REPORTS_ROOT)
    target = os.path.abspath(raw_path) if raw_path else root
    if not _is_within_root(root, target):
        target = root
    os.makedirs(target, exist_ok=True)
    if sys.platform == "win32":
        os.startfile(target)
    elif sys.platform == "darwin":
        subprocess.Popen(["open", target])
    else:
        subprocess.Popen(["xdg-open", target])
    return jsonify({"ok": True, "path": target})
