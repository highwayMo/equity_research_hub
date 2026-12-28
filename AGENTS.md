# 项目开发规范（AGENTS.md）

本文件为 `Equity Research Hub` 仓库的 Agent 工作区规则，在当前仓库及其子目录下自动生效。

## 1. 项目概览

本项目是一个基于 **Python Flask (Blueprint 模块化) + 原生 HTML/JS + Tailwind CSS (CDN)** 的本地投研 Web 工作台，包含两大核心模块：

1. **个股基本面研究与估值模型库（首页 `/`）**
   - 后端路由：[backend/valuation.py](backend/valuation.py)
   - 入口页面：[static/valuation/index.html](static/valuation/index.html)
   - 注册表配置：[static/valuation/js/registry.js](static/valuation/js/registry.js)
   - 个股独立模型页：`static/valuation/companies/<股票代码>_<简称>.html`
2. **A股财报 PDF 下载器（`/downloader`）**
   - 后端业务：[backend/downloader.py](backend/downloader.py)
   - 前端页面：[templates/downloader.html](templates/downloader.html)
   - 数据源：巨潮资讯网（`cninfo.com.cn`），已预留美股代码识别分支（`detect_market`）

## 2. 目录与文件约定

- `app.py`：Flask 入口（`create_app()`）、Blueprint 注册与直接运行入口（默认监听 `127.0.0.1:5000`）。
- `backend/`：后端业务模块包：
  - `backend/config.py`：路径与服务常量（`BASE_DIR`、`REPORTS_ROOT`、`VALUATION_DIR`、`PORT`、`MIN_VALID_SIZE` 等）。
  - `backend/valuation.py`：首页 `/`、`/valuation/<path:filename>`、`/favicon.ico` 及全局悬浮组件注入。
  - `backend/downloader.py`：`/downloader` 与所有财报检索、本地 PDF 扫描、下载及打开目录接口。
  - `backend/lifecycle.py`：服务状态、心跳、手动停机与单页关闭 5 秒宽限退出逻辑。
- `start_app.py` / `start_research_hub.bat`：Windows 本地后台无黑框启动器，直接复用 `backend/config.py` 中的 `HOST`/`PORT`（默认 `5000`）。
- `static/common/service_widget.js`：全局右上角服务状态悬浮按钮（心跳、停止服务、页面关闭 5 秒宽限自动退出）。
  - 由 `backend/valuation.py` 中的 `inject_service_widget()` 自动注入到 `/`、`/downloader` 及 `/valuation/*.html` 页面中，**不要在各 HTML 页面中手动重复硬编码引入**。
- `static/common/app_icon.ico`：应用统一图标（兼用于浏览器 `/favicon.ico` 与桌面快捷方式）。
- `static/valuation/shared/`：个股估值工作台公共样式与引擎（`valuation_workbench.css`、`valuation_workbench.js`），统一接管 PE/DCF 公式工作台、滚轮选数器、防遮挡弹窗、看板、股息率曲线、瀑布图、多档 PE 表与双维敏感性矩阵。
- `static/valuation/companies/_template.html`：新增研究公司的极简复制模板。
- `static/valuation/assets/`：估值模型库公共图片/媒体资源。
- `reports/`：本地下载的财报 PDF 存储目录，已在 `.gitignore` 中忽略，**严禁将 `reports/` 下的 PDF 提交到 Git**。

## 3. 核心开发约束

### 后端（Python / Flask）
- **路径安全**：所有涉及本地文件读写或打开目录的接口（如 `get_save_dir`、`open_folder`、`_resolve_safe_path`），必须使用 `os.path.abspath` + `os.path.commonpath` 校验路径不越界出允许根目录，禁止直接拼接用户输入路径。
- **有效 PDF 判定**：本地已下载 PDF 需满足文件大小 `> MIN_VALID_SIZE`（10 KB），避免将空文件或错误页当成有效财报。
- **报告类型与年份归属**：
  - `detect_report_type` 需优先匹配半年报/一季报/三季报，避免被“年报”关键词误匹配。
  - `parse_report_year` 按报告期年份归属（如 2026 年初披露的 2025 年报归入 `2025`）。
- **服务退出机制**：保留 `/api/service/status`、`/api/service/heartbeat`、`/api/service/shutdown`、`/api/service/page_closed` 与 `/api/shutdown` 接口的兼容性，避免影响 Windows 启动器与单页关闭自动退出逻辑。
- **新增后端业务模块**：优先在 `backend/` 下新建独立 Blueprint 文件并在 `app.py` 中注册，避免重新把所有逻辑堆回 `app.py`。

### 前端与估值模型库
- **新增研究公司流程**：
  1. 复制 `static/valuation/companies/_template.html` 为 `static/valuation/companies/<代码>_<拼音或简称>.html`，按公司业务自定义模块 01 经营参数、`computeEarnings()`、估值区间参考与敏感性矩阵行轴。
  2. 修改公共估值界面/公式/弹窗交互时，直接改 `static/valuation/shared/valuation_workbench.{css,js}` 即可全站所有公司同步生效。
  3. 在 `static/valuation/js/registry.js` 的 `COMPANY_REGISTRY` 数组中新增对应条目（保持 `id`、`code`、`path`、`highlights`、`tags`、`updatedAt`、`status` 字段完整）。
  4. 确保页面同时兼容亮色/暗色模式（Tailwind `dark:` 类）及 `/valuation/` 路由下的相对资源路径。
- **交互与文案**：页面 UI、提示信息、代码注释统一使用简洁清晰的中文；破坏性或批量网络请求操作需保留前端确认或状态反馈。

## 4. 验证与 Git 规范

- **修改后端后**：至少执行语法检查（如 `python -m compileall -q app.py start_app.py backend`）并通过 Flask test client 确认核心路由与静态资源路径无误。
- **依赖管理**：如新增 Python 第三方库，需同步更新 `requirements.txt`。
- **提交与推送**：
  - 提交前先检查 `git status`，确保没有误包含 `.venv/`、`__pycache__/`、`reports/` 或临时文件。
  - Commit message 使用简洁明了的中文描述本次改动。
