# Equity Research Hub（个股基本面研究与估值工作台）

本地运行的个人投研 Web 应用，集成**个股基本面研究与交互估值模型库**和 **A 股财报 PDF 查漏补缺下载器**两大核心模块。

## 核心功能

### 1. 个股基本面研究与交互估值模型库（首页 `/`）
- 集中导航已研究的上市公司交互式盈利拆解与估值模型（双维 PE / 敏感性矩阵、成本护城河推演等）。
- 支持搜索、市场筛选、亮色/暗色主题切换与自定义扩展公司模型。
- 新增公司只需复制 `static/valuation/companies/_template.html`、填写该公司专属经营参数与 `computeEarnings()` 逻辑，并在 `static/valuation/js/registry.js` 注册即可自动获得完整 PE/DCF 公式工作台、股息率曲线、瀑布图与双维敏感性矩阵；后续修改 `static/valuation/shared/` 公共引擎即可全站同步更新。

### 2. A 股财报 PDF 下载器（`/downloader`）
- 接入巨潮资讯网（`cninfo.com.cn`），支持按股票代码/名称、年份范围与报告类型（一季报、半年报、三季报、年报）查询。
- 内置本地持久化缓存（`reports/.cache/`）与实时本地 PDF 扫描（`> 10 KB`）：点击「本地已有」公司 0 联网毫秒级加载矩阵状态；搜索新公司或点击「刷新状态」时再按需联网同步巨潮最新披露并落盘更新。
- 支持单份补下、一键批量下载缺失财报、年报按报告期年份自动归属、兼容曾用名目录与一键打开本地目录。
- 已预留美股代码识别分支（`detect_market`），便于后续接入 SEC EDGAR。

### 3. 本地服务生命周期管理
- 全站页面右上角自动注入「服务运行中」状态悬浮按钮，一键彻底停机并释放 `5000` 端口。
- 关闭浏览器页面后自动触发 5 秒宽限倒计时，区分页面刷新/站内跳转与彻底关闭。

## 目录结构

```text
equity_research_hub/
├── app.py                     # Flask 应用入口与 Blueprint 装配
├── start_app.py               # Windows 后台无黑框启动器
├── start_research_hub.bat     # Windows 一键双击启动脚本
├── backend/                   # 后端业务模块
│   ├── config.py              # 全局路径与服务常量配置
│   ├── valuation.py           # 估值模型库路由、图标与悬浮组件注入
│   ├── downloader.py          # 巨潮接口检索、本地 PDF 扫描与下载
│   └── lifecycle.py           # 服务状态、心跳与自动停机接口
├── templates/
│   └── downloader.html        # 财报下载器前端页面
├── static/
│   ├── common/                # 跨模块公共资源（service_widget.js、app_icon.ico）
│   └── valuation/             # 估值模型库（index.html, js/registry.js, shared/, companies/, assets/）
├── reports/                   # 本地下载的财报 PDF（.gitignore 忽略）
├── AGENTS.md                  # 项目开发规范
└── requirements.txt           # Python 依赖
```

## 快速开始

1. **安装依赖**（在终端或虚拟环境中执行一次）：
   ```bash
   pip install -r requirements.txt
   ```

2. **启动应用**：
   - **Windows 推荐**：直接双击 `start_research_hub.bat`（服务在后台静默启动并自动打开浏览器，CMD 窗口随之关闭）。
   - **命令行方式**：
     ```bash
     python app.py
     ```

3. **访问地址**：
   - 估值模型中心：`http://127.0.0.1:5000/`
   - 财报 PDF 下载器：`http://127.0.0.1:5000/downloader`

4. **停止服务**：
   - 点击任意页面右上角「服务运行中」悬浮按钮即可停止后台服务；直接关闭所有相关页面后也会在 5 秒内自动退出。
   - 若通过终端运行 `python app.py`，也可按 `Ctrl + C` 停止。
