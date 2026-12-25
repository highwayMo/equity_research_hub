# 项目开发规范（AGENTS.md）

本文件为 `report_downloader_web` 仓库的 Agent 工作区规则，在当前仓库及其子目录下自动生效。

## 1. 项目概览

本项目是一个基于 **Python Flask + 原生 HTML/JS + Tailwind CSS (CDN)** 的本地 Web 应用，包含两大核心模块：

1. **个股基本面研究与估值模型库（首页 `/`）**
   - 入口页面：[static/valuation/index.html](static/valuation/index.html)
   - 注册表配置：[static/valuation/js/registry.js](static/valuation/js/registry.js)
   - 个股独立模型页：`static/valuation/companies/<股票代码>_<简称>.html`
2. **A股财报 PDF 下载器（`/downloader`）**
   - 后端服务：[app.py](app.py)（默认监听 `127.0.0.1:5000`）
   - 前端页面：[templates/downloader.html](templates/downloader.html)
   - 数据源：巨潮资讯网（`cninfo.com.cn`），已预留美股代码识别分支（`detect_market`）

## 2. 目录与文件约定

- `app.py`：Flask 主应用、巨潮接口查询、本地 PDF 扫描与下载、服务生命周期管理。
- `start_app.py` / `start_financial_report_downloader.bat`：Windows 本地后台无黑框启动器，端口固定为 `5000`（修改端口时需同步更新）。
- `static/js/service_widget.js`：全局右上角服务状态悬浮按钮（心跳、停止服务、页面关闭 5 秒宽限自动退出）。
  - 由 `app.py` 中的 `_inject_service_widget()` 自动注入到 `/`、`/downloader` 及 `/valuation/*.html` 页面中，**不要在各 HTML 页面中手动重复硬编码引入**。
- `reports/`：本地下载的财报 PDF 存储目录，已在 `.gitignore` 中忽略，**严禁将 `reports/` 下的 PDF 提交到 Git**。

## 3. 核心开发约束

### 后端（Python / Flask）
- **路径安全**：所有涉及本地文件读写或打开目录的接口（如 `get_save_dir`、`open_folder`），必须使用 `os.path.abspath` + `os.path.commonpath` 校验路径不越界出允许根目录，禁止直接拼接用户输入路径。
- **有效 PDF 判定**：本地已下载 PDF 需满足文件大小 `> MIN_VALID_SIZE`（10 KB），避免将空文件或错误页当成有效财报。
- **报告类型与年份归属**：
  - `detect_report_type` 需优先匹配半年报/一季报/三季报，避免被“年报”关键词误匹配。
  - `parse_report_year` 按报告期年份归属（如 2026 年初披露的 2025 年报归入 `2025`）。
- **服务退出机制**：保留 `/api/service/status`、`/api/service/heartbeat`、`/api/service/shutdown`、`/api/service/page_closed` 与 `/api/shutdown` 接口的兼容性，避免影响 Windows 启动器与单页关闭自动退出逻辑。

### 前端与估值模型库
- **新增研究公司流程**：
  1. 在 `static/valuation/companies/` 下新建独立自包含的 `.html` 页面（命名建议 `<代码>_<拼音或简称>.html`）。
  2. 在 `static/valuation/js/registry.js` 的 `COMPANY_REGISTRY` 数组中新增对应条目（保持 `id`、`code`、`path`、`highlights`、`tags`、`updatedAt`、`status` 字段完整）。
  3. 确保页面同时兼容亮色/暗色模式（Tailwind `dark:` 类）及 `/valuation/` 路由下的相对资源路径。
- **交互与文案**：页面 UI、提示信息、代码注释统一使用简洁清晰的中文；破坏性或批量网络请求操作需保留前端确认或状态反馈。

## 4. 验证与 Git 规范

- **修改后端后**：至少执行语法检查（如 `python3 -m py_compile app.py start_app.py`）并确认路由与静态资源路径无误。
- **依赖管理**：如新增 Python 第三方库，需同步更新 `requirements.txt`。
- **提交与推送**：
  - 提交前先检查 `git status`，确保没有误包含 `.venv/`、`__pycache__/`、`reports/` 或临时文件。
  - Commit message 使用简洁明了的中文描述本次改动。
