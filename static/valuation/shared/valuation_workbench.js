/**
 * Equity Research Hub — 个股估值工作台公共引擎 (ValuationWorkbench)
 *
 * 职责划分：
 * - 公共引擎统一接管：顶部导航、东方财富 F10 快捷栏、暗色切换、离线独立 HTML 导出、
 *   PE / DCF 等高公式即界面工作台 + 滚轮选数器 + 防遮挡悬浮说明、DCF 可视化面板、
 *   核心测算结果看板（含 2 个公司自定义 KPI 插槽）、股息率-股价曲线图、
 *   盈利拆解瀑布图（6 步卡片 + 总额瀑布）、多档 PE 估值对照表（估值区间参考可配置）、
 *   股价与 PE 双维敏感性热力矩阵（行轴可配置）。
 * - 各公司页面仅需自定义：基础元信息、模块 01 核心经营参数区、computeEarnings(baseParams) 盈利计算逻辑、
 *   估值区间定位参考与敏感性矩阵行轴配置。
 */
(function (global) {
  'use strict';

  const DEFAULT_PE_BANDS = [
    { pe: 6.0, desc: '周期底部 / 强安全边际防御区间' },
    { pe: 7.0, desc: '历史估值中枢偏低区间' },
    { pe: 8.0, desc: '基准合理估值中枢' },
    { pe: 9.0, desc: '核心竞争力溢价区间' },
    { pe: 10.0, desc: '高分红价值重估中枢' },
    { pe: 11.0, desc: '景气延续 / 估值扩张区间' },
    { pe: 12.0, desc: '成长与红利共振溢价区间' },
    { pe: 13.0, desc: '业绩与估值双升区间' },
    { pe: 14.0, desc: '周期景气高点 / 乐观估值区间' }
  ];

  const DEFAULT_FORMULA_BASE = {
    safetyMargin: 0,
    da: 15.0,
    capex: 18.0,
    nwcChange: 2.0,
    wacc: 8.5,
    waccRf: 2.0,
    waccBeta: 1.0,
    waccErp: 6.0,
    waccSrp: 0.0,
    waccKd: 3.5,
    waccTax: 25.0,
    waccDebt: 50.0,
    fcfGrowth: 4.0,
    termGrowth: 2.0,
    years: 5,
    netDebt: 50.0,
    activeTab: 'pe',
    reverseTarget: 'g'
  };

  const VAR_CONFIG = {
    totalShares:  { intDigits: 5, decDigits: 2, allowNeg: false },
    refPrice:     { intDigits: 4, decDigits: 2, allowNeg: false },
    targetPe:     { intDigits: 3, decDigits: 2, allowNeg: false },
    payoutRatio:  { intDigits: 3, decDigits: 1, allowNeg: false },
    safetyMargin: { intDigits: 2, decDigits: 1, allowNeg: false },
    wacc:         { intDigits: 2, decDigits: 2, allowNeg: false },
    termGrowth:   { intDigits: 2, decDigits: 2, allowNeg: true },
    fcfGrowth:    { intDigits: 3, decDigits: 2, allowNeg: true },
    years:        { intDigits: 2, decDigits: 0, allowNeg: false },
    netDebt:      { intDigits: 5, decDigits: 2, allowNeg: true },
    da:           { intDigits: 5, decDigits: 2, allowNeg: false },
    capex:        { intDigits: 5, decDigits: 2, allowNeg: false },
    nwcChange:    { intDigits: 5, decDigits: 2, allowNeg: true }
  };

  const GLOSSARY = {
    targetPe: {
      zh: '目标市盈率（Target PE）',
      meaning: '你愿意为公司每 1 元年度净利润支付多少元买单。倍数越高，说明给予的估值越乐观。',
      tip: '参考：周期/成熟行业常见 6x–12x，高成长或高壁垒龙头通常更高。'
    },
    totalShares: {
      zh: '总股本',
      meaning: '公司已经发行的全部股份总数。总市值 ÷ 总股本 = 每股股价；净利润 ÷ 总股本 = EPS。',
      tip: '作用：共享参数，修改后会同步影响 PE 法与 DCF 法的每股估值。'
    },
    safetyMargin: {
      zh: '安全边际折扣',
      meaning: '为了防范盈利预测出错或市场波动，在测算出的合理目标价上再预留的“打折空间”。',
      tip: '示例：0% 表示不打折；20% 表示只愿以合理价的 8 折买入。'
    },
    payoutRatio: {
      zh: '股息支付率（分红比例）',
      meaning: '公司把年度净利润的多大比例以现金分红的方式派发给股东。',
      tip: '计算：每股股息 DPS = EPS × 股息支付率。成熟高股息公司常见 30%–60%。'
    },
    refPrice: {
      zh: '参考现价',
      meaning: '你用来对比估值空间与股息率的基准买入价格（通常取最新收盘价）。',
      tip: '作用：股息率 = 每股股息 ÷ 参考现价；潜在空间 = (目标价 − 现价) ÷ 现价。'
    },
    wacc: {
      zh: '加权平均资本成本（WACC）',
      meaning: '公司从股东和债权人筹资的综合“最低要求回报率”，在 DCF 中用作把未来现金流折算成今天的折现率。',
      tip: '直觉：WACC 越高，未来钱折到今天越不值钱，估值越低。常见 7%–11%。'
    },
    fcfGrowth: {
      zh: '显性期年化增速（g）',
      meaning: '在接下来 n 年（显性预测期）内，公司自由现金流每年预计增长的复合百分比。',
      tip: '提示：对周期股宜取跨周期稳态增速，避免把景气高点增速线性外推。'
    },
    termGrowth: {
      zh: '永续增长率（g∞）',
      meaning: '显性预测期结束后，公司进入成熟稳态、假设永远保持的年均现金流增速。',
      tip: '常识：长期不可能高于宏观 GDP 增速，通常保守取 1%–3%（且必须小于 WACC）。'
    },
    years: {
      zh: '显性预测期（n）',
      meaning: '逐年具体测算自由现金流的年数；n 年之后统一合并为“终值”一次性估算。',
      tip: '注意：当显性期增速 g 与永续增速 g∞ 不同时，调整 n 会显著影响估值；若两者相等则总 EV 恒等。'
    },
    netDebt: {
      zh: '净债务（Net Debt）',
      meaning: '有息负债总额减去账上现金及等价物。DCF 算出的是企业总价值（EV），需扣掉净债务才是股权价值。',
      tip: '注意：如果公司现金多于负债（净现金状态），此处可切为负数。'
    },
    da: {
      zh: '折旧与摊销（D&A）',
      meaning: '厂房设备折旧、无形资产摊销等非现金成本。扣减了会计净利润但没掏现金，算现金流要加回。',
      tip: '来源：可在年报现金流量表补充资料中直接查到。'
    },
    capex: {
      zh: '资本开支（CapEx）',
      meaning: '公司为维持产能或扩建工厂投入的真金白银（购建固定资产、无形资产支付的现金）。',
      tip: '作用：实打实的现金流出，计算自由现金流时必须减去。'
    },
    nwcChange: {
      zh: '营运资金净增加额（ΔNWC）',
      meaning: '应收账款、存货等占用资金减去应付账款等无息负债的年度变化。多压货/多赊销会吃掉现金流。',
      tip: '符号：资金占用增加填正数（扣减现金流）；回笼资金填负数。'
    },
    '预估归母净利': {
      zh: '预估归母净利润',
      meaning: '根据上方模块 01 经营假设实时测算出的年度归母净利润。',
      tip: '作用：共享盈利基底，同步驱动 PE 估值与 DCF 的基期现金流。'
    },
    '归母净利': {
      zh: '归母净利润',
      meaning: '上方模块 01 经营假设测算出的年度归母净利润，是计算基期 FCFF₀ 的起点。',
      tip: '公式关系：FCFF₀ ≈ 归母净利 + D&A 折旧 − CapEx − ΔNWC。'
    },
    '总股本': {
      zh: '总股本（联动顶部设定）',
      meaning: '公司已经发行的全部股份总数。总市值 ÷ 总股本 = 每股股价；净利润 ÷ 总股本 = EPS。',
      tip: '联动说明：此处直接读取上方模块 01 右上角锁定的「总股本」；如需调整请点击右上角总股本芯片弹出滚轮选数器。'
    },
    'EPS': {
      zh: '每股收益（Earnings Per Share）',
      meaning: '平均每一股股份对应赚到的净利润，计算方式为：归母净利润 ÷ 总股本。',
      tip: '作用：目标股价 = EPS × 目标 PE；每股股息 = EPS × 股息支付率。'
    },
    'FCFF₀': {
      zh: '基期企业自由现金流（FCFF₀）',
      meaning: 'Free Cash Flow to the Firm，指公司满足日常经营和必要资本开支后，真正可自由支配的“落袋真金”。',
      tip: '公式：归母净利 + D&A（加回）− CapEx（投资支出）− ΔNWC（营运资金占用）。'
    },
    'FCFFₙ₊₁': {
      zh: '终值首年自由现金流（FCFFₙ₊₁）',
      meaning: '显性预测期结束后的第 1 年（第 n+1 年）预计自由现金流，用于永续增长模型计算公司终值。',
      tip: '公式：FCFFₙ₊₁ = FCFF₀ × (1 + g)ⁿ × (1 + g∞)。'
    },
    'FCFFₙ₊₁*': {
      zh: '反推终值首年自由现金流（FCFFₙ₊₁*）',
      meaning: '按当前市场股价反推得到的隐含参数（g* 或 FCFF₀*）推算出的第 n+1 年自由现金流，用于计算永续终值。',
      tip: '公式：FCFFₙ₊₁* = FCFF₀* × (1 + g*)ⁿ × (1 + g∞)。'
    },
    '市场EV': {
      zh: '市场隐含企业价值（Market EV）',
      meaning: '当前二级市场给整家企业（含股东权益与净债权）的实时总定价，是反向 DCF 求解的等式基准。',
      tip: '公式：市场 EV = 参考现价 × 总股本 + 净债务（净现金公司净债务为负）。'
    },
    '隐含增速 g*': {
      zh: '市场隐含显性期增速（g*）',
      meaning: '在固定 WACC、永续增长率 g∞ 与基期 FCFF₀ 的前提下，要支撑当前股价，公司未来 n 年自由现金流必须达到的年化复合增速。',
      tip: '判断：若 g* 明显低于你认为公司能做到的真实增速，说明当前股价定价偏保守、存在预期差。'
    },
    '隐含 WACC*': {
      zh: '市场隐含预期回报率（IRR / WACC*）',
      meaning: '在固定未来增速 g 与永续增长率 g∞ 的前提下，按当前股价买入并长期持有，对应的隐含年化折现回报率。',
      tip: '判断：隐含 WACC* 越高，说明以现价买入的预期年化回报越厚、安全边际越充足。'
    },
    '隐含 FCFF₀*': {
      zh: '市场隐含基期自由现金流（FCFF₀*）',
      meaning: '在固定 WACC、g 与 g∞ 假设下，当前股价相当于市场按多少亿元的基期自由现金流在给公司估值。',
      tip: '对比：将其与你测算的模型 FCFF₀ 对比，若隐含值远低于实际可赚现金流，说明估值具吸引力。'
    }
  };

  const PLACE_LABELS_INT = ['个', '十', '百', '千', '万'];
  const PLACE_LABELS_DEC = ['十分', '百分'];

  const F10_ITEMS = [
    { hash: 'gsgk', label: '公司概况' },
    { hash: 'gdyj', label: '股东研究' },
    { hash: 'jyfx', label: '经营分析' },
    { hash: 'gsds', label: '公司大事' },
    { hash: 'cwfx', label: '财务分析' },
    { hash: 'fhrz', label: '分红融资' }
  ];

  function fmtInt(num) {
    return Math.round(Number(num) || 0).toLocaleString('en-US');
  }

  function fmtFixed(num, digits = 2) {
    return (Number(num) || 0).toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  }

  function formatChipValue(key, value) {
    const cfg = VAR_CONFIG[key] || { decDigits: 2 };
    if (cfg.decDigits === 0) return String(Math.round(value));
    return Number(value).toFixed(cfg.decDigits).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  }

  function varChipHtml(key, label, value, step, unit, tone = 'indigo', widthCh = 5.5) {
    const formatted = formatChipValue(key, value);
    const isMoneyLike = unit === '亿' || unit === '亿股';
    const minCh = isMoneyLike ? Math.max(7.2, formatted.length + 0.6) : Math.max(widthCh, formatted.length + 0.6);
    return `
      <span class="var-chip tone-${tone}" data-var="${key}" data-step="${step}" data-unit="${unit}" data-label="${label}" style="min-width:${minCh}ch;">
        <span class="var-lbl">${label}</span>
        <span class="var-val-wrap font-mono">
          <span class="var-val">${formatted}</span>
          ${unit ? `<span class="var-unit">${unit}</span>` : ''}
        </span>
      </span>
    `;
  }

  function derivedChipHtml(label, valueText) {
    return `
      <span data-derived="${label}" class="inline-flex flex-col items-center px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 align-middle cursor-help hover:border-blue-400 transition">
        <span class="text-[10px] text-slate-500 dark:text-slate-400 font-semibold leading-tight">${label}</span>
        <span class="font-mono text-[13px] font-bold text-slate-900 dark:text-white leading-tight mt-0.5">${valueText}</span>
      </span>
    `;
  }

  function init(config) {
    const mount = document.getElementById('valuationWorkbenchApp');
    if (!mount) {
      throw new Error('缺少挂载容器 #valuationWorkbenchApp');
    }

    const stockCode = String(config.stockCode || config.code || '000000').replace(/\D/g, '') || config.code;
    const baseDefaults = {
      totalShares: 10.0,
      refPrice: 10.0,
      targetPe: 10.0,
      payoutRatio: 40,
      ...(config.baseDefaults || {})
    };
    const dcfDefaults = {
      ...DEFAULT_FORMULA_BASE,
      ...(config.dcfDefaults || {})
    };
    if (!config.dcfDefaults || config.dcfDefaults.waccDebt === undefined) {
      dcfDefaults.waccDebt = Math.max(0, Number(dcfDefaults.netDebt) || 0);
    }

    const storagePrefix = config.storageKey || `valuation_${stockCode}`;
    const UNIFIED_STORAGE_KEY = `${storagePrefix}_state_v3`;
    const BASE_STORAGE_KEY = `${storagePrefix}_base_v2`;
    const FORMULA_STORAGE_KEY = `${storagePrefix}_formula_v2`;
    const RULER_STORAGE_KEY = `${storagePrefix}_ruler_v1`;
    const VALUATION_EST_KEY = `VALUATION_EST_${stockCode}`;
    const THEME_STORAGE_KEY = 'equity_hub_theme';
    const STATE_API_URL = `/api/valuation/state/${encodeURIComponent(stockCode)}`;

    const formulaState = { ...dcfDefaults };
    let toastTimer = null;
    let lastBumpedVar = null;
    let drumCtx = null;
    let subDrumCtx = null;
    let diskSaveTimer = null;
    let pendingDiskPayload = null;
    let hasUserEdited = false;
    let lastLoadedUpdatedAt = '';
    let activeInspector = null; // { key, kind: 'var'|'derived', label, unit } | null
    let lastRenderContext = null; // { base, val, dcf }
    let rulerPoints = [];
    let nextRulerId = 1;
    let activeRulerModalPoint = null;
    let rulerPerspective = 'me'; // 'me' | 'market'
    const MAX_COMPARE_COUNT = 8;
    const selectedCompareUids = new Set();
    let compareModalOpen = false;
    let compareDiffOnly = false;

    // 1. 渲染完整页面骨架
    const f10Code = config.f10Code || '';
    const f10BarHtml = f10Code ? `
      <div class="bg-slate-100/80 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800">
        <div class="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span class="inline-flex items-center px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30 font-bold">东方财富 F10 直达</span>
            <span class="hidden sm:inline text-slate-400 dark:text-slate-500">|</span>
            <span class="hidden sm:inline text-slate-500 dark:text-slate-400">${escapeHtml(config.code)} 核心资料速查：</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
            ${F10_ITEMS.map(item => `
              <a href="https://emweb.securities.eastmoney.com/pc_hsf10/pages/index.html?type=web&code=${encodeURIComponent(f10Code)}&color=b#/${item.hash}" target="_blank" rel="noopener noreferrer"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200/90 dark:border-slate-700 font-medium transition-colors shadow-2xs">
                <span>${item.label}</span>
                <svg class="w-3 h-3 opacity-60" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path></svg>
              </a>
            `).join('')}
          </div>
        </div>
      </div>
    ` : '';

    const wfCfg = config.waterfallConfig || {};
    const wfTitle = wfCfg.title || '盈利拆解瀑布图';
    const wfSubtitle = wfCfg.subtitle || '从营业收入到归母净利润的分步价值链与总额级瀑布推演';
    const wfStepSectionTitle = wfCfg.stepSectionTitle || 'A. 核心价值链 6 步推演';
    const wfTotalSectionTitle = wfCfg.totalSectionTitle || 'B. 合并利润总额级瀑布拆解（单位：亿元）';
    const wfLegendHtml = wfCfg.legendHtml || `
      <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block"></span>收入/汇总项</span>
      <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block"></span>税费与成本扣除</span>
      <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block"></span>净利增厚与归母净利</span>
    `;

    const matCfg = config.sensitivityMatrix || {};
    const matTitle = matCfg.title || '股价与 PE 双维敏感性热力矩阵';
    const matSubtitle = matCfg.subtitle || '单元格上方加粗为<span class="font-semibold text-slate-700 dark:text-slate-200">对应目标股价 (元)</span>，下方为<span class="font-semibold text-slate-700 dark:text-slate-200">合并归母净利润 (亿元)</span>；点击任意单元格可直达该组参数';

    const customInputsTpl = document.getElementById('companyInputsTemplate');
    const customInputsHtml = customInputsTpl
      ? customInputsTpl.innerHTML
      : (typeof config.renderInputsHtml === 'function' ? config.renderInputsHtml() : '');

    mount.innerHTML = `
      <header class="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div class="max-w-[1600px] mx-auto pl-4 pr-14 sm:pl-6 sm:pr-16 lg:pl-8 lg:pr-16 h-16 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <a href="../index.html"
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors shrink-0"
              title="返回投研估值导航首页">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
              </svg>
              <span class="hidden sm:inline">导航首页</span>
            </a>

            <div class="w-9 h-9 rounded-xl bg-gradient-to-br ${escapeHtml(config.badgeGradient || 'from-blue-600 to-indigo-700')} flex items-center justify-center text-white font-bold shadow-sm shrink-0">
              ${escapeHtml(config.badgeText || '股')}
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h1 class="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  ${escapeHtml(config.pageTitle || `${config.name} (${config.code}) 盈利测算与估值交互模拟器`)}
                </h1>
                ${config.modelBadge ? `
                  <span class="hidden lg:inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200/70 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60">
                    ${escapeHtml(config.modelBadge)}
                  </span>
                ` : ''}
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400 truncate hidden md:block">
                ${escapeHtml(config.subtitle || '')}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button id="themeToggleBtn" type="button"
              class="inline-flex items-center justify-center p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title="切换亮色/暗色模式">
              <svg class="w-4 h-4 hidden dark:block text-amber-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="5"></circle>
                <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"></path>
              </svg>
              <svg class="w-4 h-4 block dark:hidden text-slate-700" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
              </svg>
            </button>
          </div>
        </div>
      </header>

      ${f10BarHtml}

      <div id="toastBanner" class="fixed bottom-5 right-5 z-50 hidden transform transition-all duration-300">
        <div class="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-sm font-medium shadow-lg border border-slate-700">
          <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span id="toastMessage">操作成功</span>
        </div>
      </div>

      <main class="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">

        <!-- 模块 01：核心经营与估值参数调节区（各公司自定义内容插槽） -->
        <section class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div class="px-5 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-slate-50/60 dark:bg-slate-900/60">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-blue-600 text-white">01</span>
              <div>
                <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">${escapeHtml(config.module01Title || '核心经营与估值参数调节区')}</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(config.module01Subtitle || '拖动滑块或直接输入精确数值，所有公式工作台、看板、瀑布图、PE对照表、热力矩阵与股息率曲线实时同步重算')}</p>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <div id="headerBaseChips" class="flex flex-wrap items-center gap-2"></div>

              <button id="resetAllBtn" type="button"
                class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
                </svg>
                <span>重置默认参数</span>
              </button>
            </div>
          </div>

          <div id="companyInputsSlot" class="p-5 sm:p-6 space-y-5">
            ${customInputsHtml}
          </div>
        </section>

        <!-- 隐藏估值基础输入（由顶部芯片、公式工作台和对照表统一读写） -->
        <div class="hidden" aria-hidden="true">
          <input id="totalSharesInput" type="number" step="0.01" min="0.1" max="50000" value="${baseDefaults.totalShares}" />
          <input id="refPriceInput" type="number" step="0.01" min="0.01" max="50000" value="${baseDefaults.refPrice}" />
          <input id="targetPeInput" type="number" value="${baseDefaults.targetPe}" />
          <input id="payoutRatioInput" type="number" value="${baseDefaults.payoutRatio}" />
        </div>

        <!-- 等高三页签「公式即界面」估值卡片（左侧公式交互区 + 右侧固定参数释义面板） -->
        <section class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 sm:p-5 flex flex-col gap-3.5 formula-card-locked">
          <div class="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div class="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl inline-grid grid-cols-3 gap-1 text-xs font-semibold">
              <button type="button" data-val-tab="pe"
                class="py-1.5 px-3.5 sm:px-4 rounded-lg cursor-pointer transition bg-white dark:bg-slate-900 text-indigo-600 shadow-sm whitespace-nowrap">
                净利润估值法 (PE)
              </button>
              <button type="button" data-val-tab="dcf"
                class="py-1.5 px-3.5 sm:px-4 rounded-lg cursor-pointer transition text-slate-500 dark:text-slate-400 hover:opacity-80 whitespace-nowrap">
                自由现金流折现 (DCF)
              </button>
              <button type="button" data-val-tab="rdcf"
                class="py-1.5 px-3.5 sm:px-4 rounded-lg cursor-pointer transition text-slate-500 dark:text-slate-400 hover:opacity-80 whitespace-nowrap">
                反向 DCF (现价反推)
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-xs">
              <div id="formulaPinControls" class="flex flex-wrap items-center gap-2">
                <div id="rulerComboWrap"
                  class="relative flex items-center rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus-within:border-blue-500 transition-colors">
                  <div id="rulerPerspectiveSwitch"
                    class="flex items-center gap-0.5 p-0.5 ml-1 rounded-md bg-slate-200/75 dark:bg-slate-900/80 shrink-0">
                    <button type="button" data-ruler-p="me"
                      class="px-2 py-0.5 rounded text-[11px] font-bold bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs cursor-pointer transition-colors">我</button>
                    <button type="button" data-ruler-p="market"
                      class="px-2 py-0.5 rounded text-[11px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer transition-colors">市场</button>
                  </div>
                  <input id="rulerNoteInput" type="text" placeholder="情景标签（如：偏谨慎测算）"
                    class="w-32 sm:w-40 px-2 py-1.5 bg-transparent text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none text-xs" />
                  <button id="rulerDdToggleBtn" type="button" aria-label="展开内置情景预期" title="选择内置情景预期"
                    class="px-2 py-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border-l border-slate-200/80 dark:border-slate-700/80 transition-colors cursor-pointer shrink-0">
                    ▾
                  </button>
                  <div id="rulerDropdownMenu" class="ruler-dd-menu">
                    <div class="px-2 py-1 text-[10.5px] font-semibold text-slate-400 dark:text-slate-500">内置情景预期</div>
                    <div class="grid grid-cols-2 gap-1">
                      <button type="button" data-ruler-pick="乐观"
                        class="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">乐观</button>
                      <button type="button" data-ruler-pick="中性"
                        class="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">中性</button>
                      <button type="button" data-ruler-pick="谨慎"
                        class="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">谨慎</button>
                      <button type="button" data-ruler-pick="悲观"
                        class="px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">悲观</button>
                    </div>
                  </div>
                </div>
                <button id="formulaPinToRulerBtn" type="button"
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap">
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m0 0l-4-4m4 4l4-4M5 4h14"></path>
                  </svg>
                  <span id="formulaPinBtnLabel">加入估值标尺</span>
                </button>
              </div>
              <button id="resetFormulaBtn" type="button"
                class="text-xs text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 underline cursor-pointer whitespace-nowrap ml-1">
                重置估值公式参数
              </button>
            </div>
          </div>

          <div class="flex-1 flex flex-col lg:flex-row gap-4 min-h-0">
            <div id="formulaBody" class="flex-1 flex flex-col justify-between gap-3 min-w-0 min-h-0"></div>
            <aside id="formulaInspector"
              class="w-full lg:w-[310px] xl:w-[340px] shrink-0 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/80 dark:bg-slate-800/50 p-4 flex flex-col justify-between gap-3"></aside>
          </div>
        </section>

        <!-- 双法交叉验证条 -->
        <div id="crossCheckBar"
          class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm text-xs"></div>

        <!-- 反向 DCF 三视角诊断卡片（切到反向 DCF 页签时展开） -->
        <section id="reverseDcfSection"
          class="hidden bg-white dark:bg-slate-900 rounded-2xl border border-violet-200/80 dark:border-violet-800/60 shadow-sm p-5 sm:p-6">
          <div id="reverseDcfCard" class="space-y-3.5"></div>
        </section>

        <!-- 正向 DCF 专属可视化面板（切到正向 DCF 页签时展开） -->
        <section id="dcfVisualPanel"
          class="hidden bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-amber-800/60 shadow-sm p-5 sm:p-6 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-amber-500 text-white">DCF</span>
              <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">自由现金流折现可视化与敏感性矩阵</h2>
            </div>
            <span class="text-xs font-mono text-slate-500 dark:text-slate-400">基于上方共享净利润假设实时重算</span>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="rounded-xl p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <div class="text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">显性预测期 FCFF 折现柱状图（亿元）</div>
              <div id="dcfBarChart" class="min-h-[210px]"></div>
            </div>
            <div class="rounded-xl p-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <div class="text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">EV 企业价值 → 股权价值桥（亿元）</div>
              <div id="dcfEvBridge" class="space-y-3"></div>
            </div>
          </div>

          <div class="overflow-x-auto">
            <div class="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">WACC × 永续增长率 g∞ 内在股价敏感性矩阵（元/股）</div>
            <table id="dcfSensitivityTable" class="w-full text-center border-collapse"></table>
          </div>
        </section>

        <!-- 一维估值标尺 & 紧凑行式情景快照对比 -->
        <section id="valuationRulerSection"
          class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-600 text-white font-mono">标尺对比</span>
              <h2 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">一维估值标尺 · 多情景结果对比</h2>
              <span class="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">在上方估值公式卡片钉入结果，悬浮看摘要，点击点位或行回填参数</span>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-xs">
              <div id="rulerCompareWrap" class="relative inline-flex items-center gap-1.5">
                <button id="rulerCompareCancelBtn" type="button"
                  class="hidden px-2 py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap">
                  取消勾选
                </button>
                <button id="rulerCompareTriggerBtn" type="button"
                  class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400 font-semibold transition-colors cursor-pointer whitespace-nowrap">
                  <span>对比选中 (0/8)</span>
                  <span class="text-[10px] opacity-75">▾</span>
                </button>
                <div id="rulerComparePopover" class="ruler-cmp-popover">
                  <div class="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                    <span class="text-[11px] font-bold text-slate-700 dark:text-slate-200">选择对比图钉（最多 8 个）</span>
                    <span id="rulerComparePopCount" class="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">0/8</span>
                  </div>
                  <div id="rulerComparePinGrid" class="ruler-cmp-pin-grid"></div>
                  <div class="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800">
                    <button id="rulerComparePopClearBtn" type="button"
                      class="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer">
                      取消勾选
                    </button>
                    <button id="rulerCompareStartBtn" type="button" disabled
                      class="px-3 py-1 rounded-lg text-[11px] font-bold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-white transition-colors cursor-pointer disabled:cursor-not-allowed">
                      开始对比 (0)
                    </button>
                  </div>
                </div>
              </div>
              <button id="rulerClearBtn" type="button"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:border-rose-300 transition-colors cursor-pointer">
                清空
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div id="rulerStatPills" class="flex flex-wrap items-center gap-2"></div>
          </div>

          <div class="w-full overflow-x-auto">
            <svg id="valuationRulerSvg" class="w-full min-w-[640px] h-auto block select-none" viewBox="0 0 980 245"></svg>
          </div>

          <div id="rulerRowsList" class="ruler-rows-list"></div>
        </section>

        <!-- 模块 02：核心测算结果看板 -->
        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-blue-600 text-white">02</span>
              <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">核心测算结果看板</h2>
            </div>
            <span class="text-xs font-mono text-slate-500 dark:text-slate-400">货币单位：人民币 (CNY)</span>
          </div>

          <div id="kpiGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4"></div>
        </section>

        <!-- 模块 03：股息率 × 对应股价估值曲线图 -->
        <section class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div class="px-5 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-emerald-600 text-white">03</span>
              <div>
                <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">股息率 × 对应股价估值曲线图</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  <span class="font-semibold text-slate-700 dark:text-slate-200">X 轴为预期股息率（按现价对应股息率四舍五入居中，从高到低 7 档）</span>，<span class="font-semibold text-slate-700 dark:text-slate-200">Y 轴为对应合理股价 (元/股)</span>；鼠标悬停可实时读取十字坐标
                </p>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                每股股息：<b id="chartDpsLabel">0.00</b> 元/股
              </span>
              <span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                现价 <b id="chartRefPriceLabel">0.00</b>元 对应股息率：<b id="chartRefYieldLabel">0.00%</b>
              </span>
            </div>
          </div>

          <div class="p-5 sm:p-6 space-y-5">
            <div class="w-full overflow-x-auto">
              <div id="dividendChartContainer" class="min-w-[680px]"></div>
            </div>
            <div id="dividendYieldCards" class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800"></div>
          </div>
        </section>

        <!-- 模块 04：盈利拆解瀑布图 -->
        <section class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div class="px-5 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-blue-600 text-white">04</span>
              <div>
                <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">${escapeHtml(wfTitle)}</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(wfSubtitle)}</p>
              </div>
            </div>
            <span id="waterfallRightBadge" class="text-xs font-mono text-slate-500 dark:text-slate-400">${escapeHtml(wfCfg.rightBadge || '')}</span>
          </div>

          <div class="p-5 sm:p-6 space-y-6">
            <div id="stepCardsSection">
              <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">${escapeHtml(wfStepSectionTitle)}</h3>
              <div id="stepCardsGrid" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"></div>
            </div>

            <div class="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div class="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">${escapeHtml(wfTotalSectionTitle)}</h3>
                <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  ${wfLegendHtml}
                </div>
              </div>
              <div id="waterfallContainer" class="space-y-2.5"></div>
            </div>
          </div>
        </section>

        <!-- 模块 05：多档 PE 估值与目标股价对照表 -->
        <section class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div class="px-5 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-blue-600 text-white">05</span>
              <div>
                <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">多档 PE 估值与目标股价对照表</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">覆盖多档估值梯度，同步显示对应股息率，点击任意行可一键同步上方目标 PE</p>
              </div>
            </div>
            <div class="text-xs font-mono text-slate-500 dark:text-slate-400">
              当前基准 EPS：<span id="tableEpsBadge" class="font-bold text-slate-800 dark:text-slate-200">—</span> ·
              参考现价：<span id="tableRefPriceBadge" class="font-bold text-slate-800 dark:text-slate-200">—</span>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  <th class="py-3.5 px-4 sm:px-6">估值倍数 (PE)</th>
                  <th class="py-3.5 px-4 text-right">预测 EPS</th>
                  <th class="py-3.5 px-4 text-right">合理总市值</th>
                  <th class="py-3.5 px-4 text-right">对应目标股价</th>
                  <th class="py-3.5 px-4 text-right">目标价股息率</th>
                  <th class="py-3.5 px-4 text-right">相对参考现价空间</th>
                  <th class="py-3.5 px-4 sm:px-6">估值区间定位参考</th>
                </tr>
              </thead>
              <tbody id="peTableBody" class="divide-y divide-slate-200/80 dark:divide-slate-800 text-sm"></tbody>
            </table>
          </div>
        </section>

        <!-- 模块 06：股价与 PE 双维敏感性热力矩阵 -->
        <section id="sensitivitySection" class="${config.sensitivityMatrix ? '' : 'hidden'} bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div class="px-5 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-xs font-bold font-mono bg-blue-600 text-white">06</span>
              <div>
                <h2 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white">${escapeHtml(matTitle)}</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">${matSubtitle}</p>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                <span class="w-2 h-2 rounded-full bg-emerald-500"></span>高于参考现价（溢价空间）
              </span>
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50">
                <span class="w-2 h-2 rounded-full bg-rose-500"></span>低于参考现价（折价区间）
              </span>
            </div>
          </div>

          <div class="overflow-x-auto">
            <table id="sensitivityMatrixTable" class="w-full text-center border-collapse"></table>
          </div>
        </section>

      </main>

      <footer class="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
        ${escapeHtml(config.disclaimer || `注：本测算模型基于 ${config.name} (${config.code}) 公开经营披露构建，仅供投资研究情景推演参考，不构成具体买卖建议。`)}
      </footer>

      <!-- 居中放大多列 0-9 数字滚轮选数器 -->
      <div id="drumBackdrop" class="drum-backdrop" role="dialog" aria-modal="true" aria-labelledby="drumTitle">
        <div id="drumDialog" class="drum-dialog space-y-4">
          <div class="flex items-start justify-between gap-6">
            <div>
              <div class="flex items-center gap-2">
                <h3 id="drumTitle" class="text-base font-bold">调整数值</h3>
                <span id="drumUnitTag" class="px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-500/10 text-blue-600 font-mono"></span>
              </div>
              <p id="drumDesc" class="text-xs text-slate-500 mt-0.5">每列 0–9 可上下滚动滚轮或点击数字选择，也支持下方直接键盘输入</p>
            </div>
            <button id="drumCloseBtn" type="button" class="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xl leading-none cursor-pointer px-1">×</button>
          </div>

          <div id="drumWaccFormulaBox" class="hidden rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/40 dark:bg-slate-950/60 p-3.5 sm:p-4 space-y-3"></div>

          <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-4 flex items-center justify-center gap-1.5 flex-wrap">
            <button id="drumSignBtn" type="button" class="hidden w-9 h-12 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono text-lg font-extrabold cursor-pointer hover:border-blue-500 transition mt-5" title="切换正负号">+</button>
            <div id="drumCols" class="flex items-center gap-1.5"></div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex items-center gap-2 text-xs">
              <span class="text-slate-500">当前值：</span>
              <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600">
                <input id="drumDirectInput" type="number" step="any" class="w-28 text-right font-mono text-sm font-extrabold text-blue-600 dark:text-blue-400 bg-transparent focus:outline-none" />
                <span id="drumDirectUnit" class="text-xs text-slate-500"></span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button id="drumCancelBtn" type="button" class="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">取消</button>
              <button id="drumConfirmBtn" type="button" class="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer">确定</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 第二层嵌套数字滚轮选数器（用于 WACC 公式内部所有子芯片，保持交互完全统一） -->
      <div id="subDrumBackdrop" class="drum-backdrop drum-backdrop-sub" role="dialog" aria-modal="true" aria-labelledby="subDrumTitle">
        <div id="subDrumDialog" class="drum-dialog space-y-4">
          <div class="flex items-start justify-between gap-6">
            <div>
              <div class="flex items-center gap-2">
                <h3 id="subDrumTitle" class="text-base font-bold">调整数值</h3>
                <span id="subDrumUnitTag" class="px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-500/10 text-blue-600 font-mono"></span>
              </div>
              <p id="subDrumDesc" class="text-xs text-slate-500 mt-0.5">每列 0–9 可上下滚动滚轮或点击数字选择，也支持下方直接键盘输入</p>
            </div>
            <button id="subDrumCloseBtn" type="button" class="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xl leading-none cursor-pointer px-1">×</button>
          </div>

          <div class="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-4 flex items-center justify-center gap-1.5 flex-wrap">
            <button id="subDrumSignBtn" type="button" class="hidden w-9 h-12 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono text-lg font-extrabold cursor-pointer hover:border-blue-500 transition mt-5" title="切换正负号">+</button>
            <div id="subDrumCols" class="flex items-center gap-1.5"></div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div class="flex items-center gap-2 text-xs">
              <span class="text-slate-500">当前值：</span>
              <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600">
                <input id="subDrumDirectInput" type="number" step="any" class="w-28 text-right font-mono text-sm font-extrabold text-blue-600 dark:text-blue-400 bg-transparent focus:outline-none" />
                <span id="subDrumDirectUnit" class="text-xs text-slate-500"></span>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button id="subDrumCancelBtn" type="button" class="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">取消</button>
              <button id="subDrumConfirmBtn" type="button" class="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer">确定</button>
            </div>
          </div>
        </div>
      </div>
      <!-- 标尺悬浮摘要与参数快照弹窗 -->
      <div id="rulerHoverTip"></div>

      <div id="rulerModalBackdrop" class="drum-backdrop" role="dialog" aria-modal="true" aria-labelledby="rulerModalTitle">
        <div class="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-[560px] p-5 space-y-4">
          <div class="flex items-start justify-between gap-3">
            <div class="flex-1 min-w-0">
              <div id="rulerModalBadge" class="mb-1"></div>
              <h3 id="rulerModalTitle" class="text-base font-extrabold"></h3>
              <div class="flex items-center gap-2 mt-2">
                <label for="rulerModalNoteInput" class="text-xs text-slate-500 dark:text-slate-400 shrink-0">情景标签：</label>
                <input id="rulerModalNoteInput" type="text" maxlength="40" placeholder="输入情景标签（回车保存）"
                  class="flex-1 min-w-0 px-2.5 py-1 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500 transition-colors" />
                <button id="rulerModalNoteSaveBtn" type="button"
                  class="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white border border-blue-200/80 dark:border-blue-800/70 transition-colors cursor-pointer">
                  保存
                </button>
              </div>
            </div>
            <button id="rulerModalClose" type="button" class="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xl leading-none cursor-pointer px-1">×</button>
          </div>
          <div id="rulerModalParams" class="space-y-3.5 max-h-[60vh] overflow-y-auto pr-0.5"></div>
          <div class="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button id="rulerModalDeleteBtn" type="button" class="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer">删除此点</button>
            <div class="flex items-center gap-2">
              <button id="rulerModalCancelBtn" type="button" class="px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">关闭</button>
              <button id="rulerModalApplyBtn" type="button" class="px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm cursor-pointer">一键回填这组参数</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 多情景参数差异对比大弹窗（最多 8 个，2x4 卡片网格） -->
      <div id="rulerCompareModalBackdrop" class="drum-backdrop" role="dialog" aria-modal="true" aria-labelledby="rulerCompareModalTitle">
        <div id="rulerCompareModalBox"
          class="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-[1260px] max-h-[88vh] flex flex-col overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div class="flex flex-wrap items-center gap-2.5">
              <h3 id="rulerCompareModalTitle" class="text-base font-extrabold text-slate-900 dark:text-white">多情景参数差异对比</h3>
              <div id="rulerCompareModalMeta" class="flex flex-wrap items-center gap-1.5 text-xs"></div>
            </div>
            <div class="flex items-center gap-3">
              <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input id="rulerCompareDiffOnlyChk" type="checkbox" class="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer" />
                <span>只看差异项</span>
              </label>
              <button id="rulerCompareModalClose" type="button"
                class="text-slate-400 hover:text-slate-700 dark:hover:text-white text-xl leading-none cursor-pointer px-1">×</button>
            </div>
          </div>
          <div id="rulerCompareGrid" class="p-4 sm:p-5 overflow-y-auto grid gap-3.5"></div>
        </div>
      </div>
    `;

    // 2. 公共工具与右侧固定说明面板
    const inspectorEl = document.getElementById('formulaInspector');

    function showToast(msg) {
      const banner = document.getElementById('toastBanner');
      const text = document.getElementById('toastMessage');
      if (!banner || !text) return;
      text.textContent = msg;
      banner.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => banner.classList.add('hidden'), 2600);
    }

    function getInspectorValueText(spec) {
      if (!spec || !lastRenderContext) return '';
      const { val, dcf, rev } = lastRenderContext;
      if (spec.kind === 'var') {
        const raw = getFormulaVarValue(spec.key);
        return `${formatChipValue(spec.key, raw)}${spec.unit || ''}`;
      }
      if (spec.key === '预估归母净利') return `${fmtFixed(val.netProfit, 2)} 亿`;
      if (spec.key === '归母净利') return `${fmtFixed(val.netProfit, 1)} 亿`;
      if (spec.key === '总股本') return `${formatChipValue('totalShares', lastRenderContext.base.totalShares)} 亿股`;
      if (spec.key === 'EPS') return `${fmtFixed(val.eps, 2)} 元`;
      if (spec.key === 'FCFF₀') return `${fmtFixed(dcf.fcff0, 1)} 亿`;
      if (spec.key === 'FCFFₙ₊₁') return `${fmtFixed(dcf.cfN1, 1)} 亿`;
      if (spec.key === 'FCFFₙ₊₁*' && rev && rev.valid) {
        const gTerm = formulaState.termGrowth / 100;
        const t = formulaState.reverseTarget || 'g';
        let cfN1Star = dcf.cfN1;
        if (t === 'g' && rev.impliedGrowthStatus === 'ok') {
          cfN1Star = dcf.fcff0 * Math.pow(1 + rev.impliedGrowthPct / 100, dcf.n) * (1 + gTerm);
        } else if (t === 'fcff0' && rev.impliedFcff0 !== null) {
          cfN1Star = rev.impliedFcff0 * Math.pow(1 + formulaState.fcfGrowth / 100, dcf.n) * (1 + gTerm);
        }
        return `${fmtFixed(cfN1Star, 1)} 亿`;
      }
      if (spec.key === '市场EV' && rev) return `${fmtFixed(rev.marketEv, 1)} 亿`;
      if (spec.key === '隐含增速 g*' && rev) {
        if (!rev.valid) return '无法求解';
        return rev.impliedGrowthStatus === 'low' ? '< -50%' : rev.impliedGrowthStatus === 'high' ? '> +150%' : `${rev.impliedGrowthPct >= 0 ? '+' : ''}${fmtFixed(rev.impliedGrowthPct, 2)}%`;
      }
      if (spec.key === '隐含 WACC*' && rev) {
        if (!rev.valid) return '无法求解';
        return rev.impliedWaccStatus === 'low' ? `< ${fmtFixed(rev.impliedWaccPct, 2)}%` : rev.impliedWaccStatus === 'high' ? '> 60%' : `${fmtFixed(rev.impliedWaccPct, 2)}%`;
      }
      if (spec.key === '隐含 FCFF₀*' && rev) {
        if (!rev.valid || rev.impliedFcff0 === null) return '无法求解';
        return `${fmtFixed(rev.impliedFcff0, 1)} 亿 (${fmtFixed(rev.fcff0RatioPct, 1)}%)`;
      }
      return '';
    }

    function syncInspectingChipHighlight() {
      const body = document.getElementById('formulaBody');
      if (!body) return;
      body.querySelectorAll('.chip-inspecting').forEach(el => el.classList.remove('chip-inspecting'));
      if (!activeInspector) return;
      const selector = activeInspector.kind === 'var'
        ? `[data-var="${activeInspector.key}"]`
        : `[data-derived="${activeInspector.key}"]`;
      body.querySelectorAll(selector).forEach(el => el.classList.add('chip-inspecting'));
    }

    function renderInspectorPanel() {
      if (!inspectorEl) return;

      if (!activeInspector) {
        const tab = formulaState.activeTab;
        const modelLabel = tab === 'dcf' ? '正向 DCF 逻辑：' : tab === 'rdcf' ? '反向 DCF 逻辑：' : 'PE 估值逻辑：';
        const modelBrief = tab === 'dcf'
          ? '通过预测未来 n 年自由现金流（FCFF）与永续终值，按 WACC 折现得到企业价值 EV，扣减净债务后除以总股本即得每股内在价值。'
          : tab === 'rdcf'
            ? '以当前股价算出市场隐含 EV，倒推现价隐含的未来增速 g*、预期回报率 WACC* 或基期现金流 FCFF₀*，直接检验市场定价是否苛刻。'
            : '用上方经营假设测算出的预测归母净利润乘以目标市盈率 PE 得到目标市值，再结合安全边际与股息支付率评估目标股价与股息回报。';

        inspectorEl.innerHTML = `
          <div class="space-y-3">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="9"></circle>
                  <path stroke-linecap="round" d="M12 16v-4m0-4h.01"></path>
                </svg>
              </span>
              <span class="text-sm font-bold text-slate-900 dark:text-white">公式操作指南</span>
            </div>

            <div class="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70">
                <div class="font-bold text-slate-800 dark:text-slate-100">1. 悬停 + 上下滚轮微调</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">按住 <code class="px-1 rounded bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-300 font-mono">Shift</code> 滚轮可 5 倍速调节</div>
              </div>
              <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70">
                <div class="font-bold text-slate-800 dark:text-slate-100">2. 点击参数弹出滚轮选数器</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">支持逐位 0–9 滑动选择或键盘直接精确输入</div>
              </div>
              <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70">
                <div class="font-bold text-slate-800 dark:text-slate-100">3. 点击 WACC 可展开公式推演</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">支持按 CAPM 与有息负债金额自动推导折现率</div>
              </div>
            </div>

            <div class="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/70 text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
              <span class="font-semibold text-slate-700 dark:text-slate-200">${modelLabel}</span>${modelBrief}
            </div>
          </div>

          <div class="text-[11px] text-slate-400 dark:text-slate-500 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
            鼠标移至左侧任意公式参数，即可在此查看通俗释义
          </div>
        `;
        syncInspectingChipHighlight();
        return;
      }

      const info = GLOSSARY[activeInspector.key];
      const title = info ? info.zh : activeInspector.label;
      const meaning = info ? info.meaning : activeInspector.label;
      const tip = info ? info.tip : '';
      const valText = getInspectorValueText(activeInspector);
      const isVar = activeInspector.kind === 'var';
      const badgeCls = isVar
        ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';

      inspectorEl.innerHTML = `
        <div class="space-y-3.5">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-1.5 min-w-0">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-bold ${badgeCls}">
                ${isVar ? '可调参数' : '实时派生指标'}
              </span>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white leading-snug">${escapeHtml(title)}</h3>
            </div>
            <button id="closeInspectorBtn" type="button"
              class="shrink-0 w-7 h-7 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
              title="关闭参数说明，返回默认操作指南" aria-label="关闭参数说明">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>
          </div>

          ${valText ? `
            <div class="px-3 py-2 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70 flex items-center justify-between text-xs">
              <span class="text-slate-500 dark:text-slate-400 font-medium">${isVar ? '当前设定值' : '当前测算值'}</span>
              <span class="font-mono text-sm font-extrabold text-blue-600 dark:text-blue-400">${escapeHtml(valText)}</span>
            </div>
          ` : ''}

          <div class="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
            ${escapeHtml(meaning)}
          </div>

          ${tip ? `
            <div class="p-3 rounded-lg bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200/70 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
              ${escapeHtml(tip)}
            </div>
          ` : ''}
        </div>

        <div class="text-[11px] text-slate-400 dark:text-slate-500 pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2">
          <span>${isVar ? '支持滚轮微调或点击弹出选数器' : '由上方经营参数实时联动计算'}</span>
          <span class="shrink-0">点 × 返回指南</span>
        </div>
      `;

      const closeBtn = document.getElementById('closeInspectorBtn');
      if (closeBtn) {
        closeBtn.onclick = () => {
          activeInspector = null;
          renderInspectorPanel();
        };
      }
      syncInspectingChipHighlight();
    }

    function inspectGlossary(spec) {
      activeInspector = spec;
      renderInspectorPanel();
    }

    function getBaseParams() {
      const payoutRaw = parseFloat(document.getElementById('payoutRatioInput').value);
      return {
        totalShares: Math.max(0.01, parseFloat(document.getElementById('totalSharesInput').value) || baseDefaults.totalShares),
        refPrice: Math.max(0.01, parseFloat(document.getElementById('refPriceInput').value) || baseDefaults.refPrice),
        targetPe: Math.max(0.5, parseFloat(document.getElementById('targetPeInput').value) || baseDefaults.targetPe),
        payoutRatio: isNaN(payoutRaw) ? baseDefaults.payoutRatio : Math.min(200, Math.max(0, payoutRaw))
      };
    }

    function setBaseParams(partial) {
      if (partial.totalShares !== undefined) document.getElementById('totalSharesInput').value = partial.totalShares;
      if (partial.refPrice !== undefined) document.getElementById('refPriceInput').value = partial.refPrice;
      if (partial.targetPe !== undefined) document.getElementById('targetPeInput').value = partial.targetPe;
      if (partial.payoutRatio !== undefined) document.getElementById('payoutRatioInput').value = partial.payoutRatio;
    }

    function applyFormulaState(parsed) {
      if (!parsed || typeof parsed !== 'object') return;
      Object.keys(dcfDefaults).forEach(k => {
        if (parsed[k] === undefined || parsed[k] === null || parsed[k] === '') return;
        if (k === 'activeTab') {
          formulaState[k] = (parsed[k] === 'dcf' || parsed[k] === 'rdcf') ? parsed[k] : 'pe';
        } else if (k === 'reverseTarget') {
          formulaState[k] = (parsed[k] === 'wacc' || parsed[k] === 'fcff0') ? parsed[k] : 'g';
        } else {
          const num = Number(parsed[k]);
          if (Number.isFinite(num)) formulaState[k] = num;
        }
      });
    }

    function buildUnifiedSnapshot() {
      return {
        base: getBaseParams(),
        formula: { ...formulaState },
        custom: typeof config.getCustomParams === 'function' ? (config.getCustomParams(api) || {}) : {},
        updatedAt: new Date().toISOString()
      };
    }

    function persistToDisk(snapshot, immediate = false) {
      if (typeof location !== 'undefined' && location.protocol === 'file:') return;
      pendingDiskPayload = snapshot;
      if (diskSaveTimer) {
        clearTimeout(diskSaveTimer);
        diskSaveTimer = null;
      }
      const flush = () => {
        const body = pendingDiskPayload;
        pendingDiskPayload = null;
        diskSaveTimer = null;
        if (!body) return;
        fetch(STATE_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          keepalive: true
        }).catch(() => {});
      };
      if (immediate) {
        flush();
      } else {
        diskSaveTimer = setTimeout(flush, 250);
      }
    }

    function saveAllState(syncDisk = true) {
      const snapshot = buildUnifiedSnapshot();
      lastLoadedUpdatedAt = snapshot.updatedAt;
      try {
        localStorage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(snapshot));
        localStorage.setItem(BASE_STORAGE_KEY, JSON.stringify(snapshot.base));
        localStorage.setItem(FORMULA_STORAGE_KEY, JSON.stringify(snapshot.formula));
      } catch (e) {}
      if (typeof config.onSaveCustom === 'function') {
        config.onSaveCustom(api);
      }
      if (syncDisk) {
        persistToDisk(snapshot, false);
      }
    }

    function applyUnifiedState(stateObj) {
      if (!stateObj || typeof stateObj !== 'object') return;
      if (stateObj.base && typeof stateObj.base === 'object') {
        setBaseParams(stateObj.base);
      }
      if (stateObj.formula && typeof stateObj.formula === 'object') {
        applyFormulaState(stateObj.formula);
      }
      if (stateObj.custom && typeof stateObj.custom === 'object' && typeof config.applyCustomParams === 'function') {
        config.applyCustomParams(stateObj.custom, api);
      }
      if (stateObj.updatedAt) {
        lastLoadedUpdatedAt = String(stateObj.updatedAt);
      }
    }

    function loadLocalState() {
      // 1. 优先读取统一状态 Key
      try {
        const rawUnified = localStorage.getItem(UNIFIED_STORAGE_KEY);
        if (rawUnified) {
          const parsed = JSON.parse(rawUnified);
          applyUnifiedState(parsed);
          return true;
        }
      } catch (e) {}

      // 2. 兼容读取上一版拆分 Key 或重构前旧 Key（自动平滑迁移，不丢历史参数）
      let foundLegacy = false;
      try {
        const rawBase = localStorage.getItem(BASE_STORAGE_KEY);
        if (rawBase) {
          setBaseParams(JSON.parse(rawBase));
          foundLegacy = true;
        }
      } catch (e) {}
      try {
        const rawF = localStorage.getItem(FORMULA_STORAGE_KEY);
        if (rawF) {
          applyFormulaState(JSON.parse(rawF));
          foundLegacy = true;
        }
      } catch (e) {}

      const legacyKeys = config.legacyStorageKeys || {};
      if (legacyKeys.params) {
        try {
          const rawOld = localStorage.getItem(legacyKeys.params);
          if (rawOld) {
            const oldObj = JSON.parse(rawOld);
            setBaseParams({
              totalShares: oldObj.totalShares,
              refPrice: oldObj.refPrice,
              targetPe: oldObj.targetPe,
              payoutRatio: oldObj.payoutRatio
            });
            if (typeof config.applyCustomParams === 'function') {
              config.applyCustomParams(oldObj, api);
            }
            foundLegacy = true;
          }
        } catch (e) {}
      }
      if (legacyKeys.formula) {
        try {
          const rawOldF = localStorage.getItem(legacyKeys.formula);
          if (rawOldF) {
            applyFormulaState(JSON.parse(rawOldF));
            foundLegacy = true;
          }
        } catch (e) {}
      }
      return foundLegacy;
    }

    async function hydrateFromDiskState(hadLocalState) {
      if (typeof location !== 'undefined' && location.protocol === 'file:') return;
      try {
        const resp = await fetch(STATE_API_URL, { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        if (!data || !data.ok) return;

        if (data.exists && data.state) {
          if (hasUserEdited) return;
          const diskTs = String(data.state.updatedAt || '');
          if (!lastLoadedUpdatedAt || (diskTs && diskTs > lastLoadedUpdatedAt)) {
            applyUnifiedState(data.state);
            try {
              localStorage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(data.state));
            } catch (e) {}
            recalculate({ persist: false });
          }
        } else if (hadLocalState) {
          // 本地浏览器已有参数、但磁盘尚未建立缓存文件时，自动补写一份到磁盘
          persistToDisk(buildUnifiedSnapshot(), true);
        }
      } catch (e) {}
    }

    function getFormulaVarValue(key) {
      const base = getBaseParams();
      if (key === 'totalShares') return base.totalShares;
      if (key === 'refPrice') return base.refPrice;
      if (key === 'targetPe') return base.targetPe;
      if (key === 'payoutRatio') return base.payoutRatio;
      return formulaState[key];
    }

    function setFormulaVarValue(key, nextVal, bump = false) {
      if (!isFinite(nextVal)) return;
      if (key === 'years') nextVal = Math.max(1, Math.min(15, Math.round(nextVal)));
      if (key === 'totalShares') nextVal = Math.max(0.01, nextVal);
      if (key === 'refPrice') nextVal = Math.max(0.01, nextVal);
      if (key === 'safetyMargin') nextVal = Math.max(0, Math.min(90, nextVal));
      if (key === 'payoutRatio') nextVal = Math.max(0, Math.min(200, nextVal));
      if (key === 'targetPe') nextVal = Math.max(0.5, nextVal);
      const rounded = Number(nextVal.toFixed(2));

      if (key === 'totalShares' || key === 'refPrice' || key === 'targetPe' || key === 'payoutRatio') {
        setBaseParams({ [key]: rounded });
      } else {
        formulaState[key] = rounded;
      }
      lastBumpedVar = bump ? key : null;
      recalculate();
    }

    function computeDcfMetrics(base, netProfit, overrideWacc = null, overrideTermG = null) {
      const fcff0 = netProfit + formulaState.da - formulaState.capex - formulaState.nwcChange;
      const w = Math.max(0.01, (overrideWacc !== null ? overrideWacc : formulaState.wacc) / 100);
      const g = formulaState.fcfGrowth / 100;
      const gTermRaw = (overrideTermG !== null ? overrideTermG : formulaState.termGrowth) / 100;
      const gTerm = Math.min(w - 0.004, gTermRaw);
      const n = Math.max(1, Math.min(15, Math.round(formulaState.years)));

      let pvExplicit = 0;
      const yearlyCashflows = [];
      for (let t = 1; t <= n; t++) {
        const cf = fcff0 * Math.pow(1 + g, t);
        const pv = cf / Math.pow(1 + w, t);
        pvExplicit += pv;
        yearlyCashflows.push({ year: t, cf, pv });
      }
      const cfN1 = fcff0 * Math.pow(1 + g, n) * (1 + gTerm);
      const pvTerminal = (cfN1 / (w - gTerm)) / Math.pow(1 + w, n);
      const ev = pvExplicit + pvTerminal;
      const dcfEquity = ev - formulaState.netDebt;
      const dcfPrice = base.totalShares > 0 ? dcfEquity / base.totalShares : 0;
      const dcfUpside = base.refPrice > 0 ? ((dcfPrice - base.refPrice) / base.refPrice) * 100 : 0;

      return { fcff0, n, cfN1, pvExplicit, pvTerminal, ev, dcfEquity, dcfPrice, dcfUpside, yearlyCashflows };
    }

    // 给定参数计算企业价值 EV（供反向 DCF 二分求解复用）
    function _evalDcfEv(fcff0, n, w, g, gTermRaw) {
      const gTerm = Math.min(w - 0.004, gTermRaw);
      let pvExplicit = 0;
      for (let t = 1; t <= n; t++) {
        pvExplicit += (fcff0 * Math.pow(1 + g, t)) / Math.pow(1 + w, t);
      }
      const cfN1 = fcff0 * Math.pow(1 + g, n) * (1 + gTerm);
      const pvTerminal = (cfN1 / (w - gTerm)) / Math.pow(1 + w, n);
      return pvExplicit + pvTerminal;
    }

    // 反向 DCF：由当前市场股价反推 1) 隐含显性期增速 g  2) 隐含要求回报率 WACC(IRR)  3) 隐含基期 FCFF0
    function computeReverseDcfMetrics(base, netProfit, dcf) {
      const marketCap = base.refPrice * base.totalShares;
      const marketEv = marketCap + formulaState.netDebt;
      const fcff0 = dcf.fcff0;
      const n = dcf.n;
      const w = Math.max(0.01, formulaState.wacc / 100);
      const g = formulaState.fcfGrowth / 100;
      const gTermRaw = formulaState.termGrowth / 100;

      const out = {
        marketCap,
        marketEv,
        fcff0,
        valid: fcff0 > 0 && marketEv > 0,
        invalidReason: '',
        impliedGrowthPct: null,
        impliedGrowthStatus: 'ok', // 'ok' | 'low' | 'high'
        impliedWaccPct: null,
        impliedWaccStatus: 'ok',
        impliedFcff0: null,
        fcff0RatioPct: null
      };

      if (fcff0 <= 0) {
        out.invalidReason = '基期 FCFF₀ ≤ 0，暂无法通过反向 DCF 反推市场隐含增速或回报率（可尝试调高净利润/折旧或调低资本开支）。';
        return out;
      }
      if (marketEv <= 0) {
        out.invalidReason = '当前企业价值 EV（市值 + 净债务）≤ 0，说明公司处于深度净现金折价状态，常规正向折现模型不适用。';
        return out;
      }

      // 1) 反推隐含显性期年化增速 g（固定 WACC 与 g∞，EV 关于 g 严格单调递增）
      const gLo = -0.50;
      const gHi = 1.50;
      const evAtGLo = _evalDcfEv(fcff0, n, w, gLo, gTermRaw);
      const evAtGHi = _evalDcfEv(fcff0, n, w, gHi, gTermRaw);
      if (marketEv < evAtGLo) {
        out.impliedGrowthStatus = 'low';
        out.impliedGrowthPct = gLo * 100;
      } else if (marketEv > evAtGHi) {
        out.impliedGrowthStatus = 'high';
        out.impliedGrowthPct = gHi * 100;
      } else {
        let lo = gLo;
        let hi = gHi;
        for (let i = 0; i < 64; i++) {
          const mid = (lo + hi) / 2;
          if (_evalDcfEv(fcff0, n, w, mid, gTermRaw) < marketEv) lo = mid;
          else hi = mid;
        }
        out.impliedGrowthPct = Number((((lo + hi) / 2) * 100).toFixed(2));
      }

      // 2) 反推隐含要求回报率 WACC / IRR（固定 g 与 g∞，EV 关于 WACC 严格单调递减）
      const wLo = Math.max(0.01, gTermRaw + 0.004);
      const wHi = 0.60;
      const evAtWLo = _evalDcfEv(fcff0, n, wLo, g, gTermRaw);
      const evAtWHi = _evalDcfEv(fcff0, n, wHi, g, gTermRaw);
      if (marketEv > evAtWLo) {
        out.impliedWaccStatus = 'low';
        out.impliedWaccPct = wLo * 100;
      } else if (marketEv < evAtWHi) {
        out.impliedWaccStatus = 'high';
        out.impliedWaccPct = wHi * 100;
      } else {
        let lo = wLo;
        let hi = wHi;
        for (let i = 0; i < 64; i++) {
          const mid = (lo + hi) / 2;
          if (_evalDcfEv(fcff0, n, mid, g, gTermRaw) > marketEv) lo = mid;
          else hi = mid;
        }
        out.impliedWaccPct = Number((((lo + hi) / 2) * 100).toFixed(2));
      }

      // 3) 闭式反推隐含基期 FCFF0（EV 与 FCFF0 成正比）
      const evPerUnit = _evalDcfEv(1.0, n, w, g, gTermRaw);
      if (evPerUnit > 0) {
        out.impliedFcff0 = marketEv / evPerUnit;
        out.fcff0RatioPct = (out.impliedFcff0 / fcff0) * 100;
      }

      return out;
    }

    // 3. 各通用模块渲染函数
    function renderHeaderBaseChips(base) {
      const slot = document.getElementById('headerBaseChips');
      if (!slot) return;
      slot.innerHTML = `
        ${varChipHtml('totalShares', '总股本', base.totalShares, 0.01, '亿股', 'blue', 5.4)}
        ${varChipHtml('refPrice', '参考现价', base.refPrice, 0.01, '元', 'blue', 4.8)}
      `;
      slot.querySelectorAll('[data-var]').forEach(chip => {
        const key = chip.dataset.var;
        const step = Number(chip.dataset.step);
        const label = chip.dataset.label;
        const unit = chip.dataset.unit || '';
        chip.addEventListener('wheel', e => {
          e.preventDefault();
          e.stopPropagation();
          const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          if (!rawDelta) return;
          const dir = rawDelta < 0 ? 1 : -1;
          const mult = e.shiftKey ? 5 : 1;
          setFormulaVarValue(key, getFormulaVarValue(key) + dir * step * mult, true);
        }, { passive: false });
        chip.addEventListener('click', () => {
          openDrumPicker(chip, key, label, unit, '#headerBaseChips');
        });
        if (lastBumpedVar && key === lastBumpedVar) chip.classList.add('wheel-bump');
      });
    }

    function renderFormulaWorkbench(base, val, dcf) {
      const isDark = document.documentElement.classList.contains('dark');
      const body = document.getElementById('formulaBody');
      if (!body) return;
      const prevFormulaBox = body.querySelector('.formula-box-clean');
      const prevScrollLeft = prevFormulaBox ? prevFormulaBox.scrollLeft : 0;

      const rev = computeReverseDcfMetrics(base, val.netProfit, dcf);

      document.querySelectorAll('[data-val-tab]').forEach(btn => {
        const active = btn.dataset.valTab === formulaState.activeTab;
        const tone = btn.dataset.valTab === 'pe'
          ? 'text-indigo-600 dark:text-indigo-400'
          : btn.dataset.valTab === 'dcf'
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-violet-600 dark:text-violet-400';
        btn.className = `py-1.5 px-3.5 sm:px-4 rounded-lg cursor-pointer transition whitespace-nowrap ${active ? `bg-white dark:bg-slate-900 shadow-sm ${tone}` : 'text-slate-500 dark:text-slate-400 hover:opacity-80'}`;
      });

      const safePrice = val.targetPrice * (1 - formulaState.safetyMargin / 100);
      const divAmount = Math.max(0, val.netProfit * (base.payoutRatio / 100));

      if (formulaState.activeTab === 'rdcf') {
        const target = formulaState.reverseTarget || 'g';
        const gText = !rev.valid ? 'N/A' : (rev.impliedGrowthStatus === 'low' ? '< -50%' : rev.impliedGrowthStatus === 'high' ? '> +150%' : `${rev.impliedGrowthPct >= 0 ? '+' : ''}${fmtFixed(rev.impliedGrowthPct, 2)}%`);
        const wText = !rev.valid ? 'N/A' : (rev.impliedWaccStatus === 'low' ? `< ${fmtFixed(rev.impliedWaccPct, 2)}%` : rev.impliedWaccStatus === 'high' ? '> 60%' : `${fmtFixed(rev.impliedWaccPct, 2)}%`);
        const fText = (!rev.valid || rev.impliedFcff0 === null) ? 'N/A' : `${fmtFixed(rev.impliedFcff0, 1)}亿`;

        const unknownChip = (glossaryKey, label, text) => `
          <span data-derived="${glossaryKey}" class="inline-flex flex-col items-center px-3 py-1 rounded-xl border-2 border-violet-400 dark:border-violet-500 bg-violet-50 dark:bg-violet-950/60 align-middle cursor-help shadow-2xs">
            <span class="text-[10px] text-violet-700 dark:text-violet-300 font-bold leading-tight">${label}</span>
            <span class="font-mono text-[14px] font-extrabold text-violet-700 dark:text-violet-200 leading-tight mt-0.5">${text}</span>
          </span>
        `;

        const sigmaUpperYearsHtml = `
          <span class="inline-flex flex-col items-center leading-none shrink-0">
            <span class="inline-flex items-center gap-0.5">
              <span class="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">n=</span>
              ${varChipHtml('years', '显性期', formulaState.years, 1, '年', 'slate', 2.6)}
            </span>
            <span class="text-xl font-serif leading-none text-slate-600 dark:text-slate-300 select-none my-0.5">∑</span>
            <span class="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">t = 1</span>
          </span>
        `;

        const gTermVal = formulaState.termGrowth / 100;
        const cfN1ForG = (rev.valid && rev.impliedGrowthStatus === 'ok')
          ? `${fmtFixed(dcf.fcff0 * Math.pow(1 + rev.impliedGrowthPct / 100, dcf.n) * (1 + gTermVal), 1)}亿`
          : 'N/A';
        const cfN1ForFcff0 = (rev.valid && rev.impliedFcff0 !== null)
          ? `${fmtFixed(rev.impliedFcff0 * Math.pow(1 + formulaState.fcfGrowth / 100, dcf.n) * (1 + gTermVal), 1)}亿`
          : 'N/A';

        const rhsEquationHtml = target === 'g'
          ? `
            <span class="math-op" style="font-size:18px;">[</span>
            <span class="inline-flex items-center gap-1.5">
              ${sigmaUpperYearsHtml}
              <span class="frac">
                <span class="frac-num">
                  ${derivedChipHtml('FCFF₀', fmtFixed(dcf.fcff0, 1) + '亿')}
                  <span class="math-op">× (1 +</span>
                  ${unknownChip('隐含增速 g*', '反推 g*', gText)}
                  <span class="math-op">)<sup class="math-exp">t</sup></span>
                </span>
                <span class="frac-den">
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(1 +</span>
                  ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">t</sup></span>
                </span>
              </span>
            </span>
            <span class="math-op">+</span>
            <span class="frac">
              <span class="frac-num">
                ${derivedChipHtml('FCFFₙ₊₁*', cfN1ForG)}
              </span>
              <span class="frac-den">
                <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(</span>
                ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                <span class="math-op">−</span>
                ${varChipHtml('termGrowth', '永续 g∞', formulaState.termGrowth, 0.1, '%', 'amber', 3.6)}
                <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)·(1+</span>
                ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">n</sup></span>
              </span>
            </span>
            <span class="math-op" style="font-size:18px;">]</span>
          `
          : target === 'wacc'
            ? `
              <span class="math-op" style="font-size:18px;">[</span>
              <span class="inline-flex items-center gap-1.5">
                ${sigmaUpperYearsHtml}
                <span class="frac">
                  <span class="frac-num">
                    ${derivedChipHtml('FCFF₀', fmtFixed(dcf.fcff0, 1) + '亿')}
                    <span class="math-op">× (1 +</span>
                    ${varChipHtml('fcfGrowth', '增速 g', formulaState.fcfGrowth, 0.1, '%', 'indigo', 3.6)}
                    <span class="math-op">)<sup class="math-exp">t</sup></span>
                  </span>
                  <span class="frac-den">
                    <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(1 +</span>
                    ${unknownChip('隐含 WACC*', '反推 WACC*', wText)}
                    <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">t</sup></span>
                  </span>
                </span>
              </span>
              <span class="math-op">+</span>
              <span class="frac">
                <span class="frac-num">
                  ${derivedChipHtml('FCFFₙ₊₁', fmtFixed(dcf.cfN1, 1) + '亿')}
                </span>
                <span class="frac-den">
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(</span>
                  ${unknownChip('隐含 WACC*', '反推 WACC*', wText)}
                  <span class="math-op">−</span>
                  ${varChipHtml('termGrowth', '永续 g∞', formulaState.termGrowth, 0.1, '%', 'amber', 3.6)}
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)·(1+</span>
                  ${unknownChip('隐含 WACC*', 'WACC*', wText)}
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">n</sup></span>
                </span>
              </span>
              <span class="math-op" style="font-size:18px;">]</span>
            `
            : `
              <span class="math-op" style="font-size:18px;">[</span>
              <span class="inline-flex items-center gap-1.5">
                ${sigmaUpperYearsHtml}
                <span class="frac">
                  <span class="frac-num">
                    ${unknownChip('隐含 FCFF₀*', '反推 FCFF₀*', fText)}
                    <span class="math-op">× (1 +</span>
                    ${varChipHtml('fcfGrowth', '增速 g', formulaState.fcfGrowth, 0.1, '%', 'indigo', 3.6)}
                    <span class="math-op">)<sup class="math-exp">t</sup></span>
                  </span>
                  <span class="frac-den">
                    <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(1 +</span>
                    ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                    <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">t</sup></span>
                  </span>
                </span>
              </span>
              <span class="math-op">+</span>
              <span class="frac">
                <span class="frac-num">
                  ${derivedChipHtml('FCFFₙ₊₁*', cfN1ForFcff0)}
                </span>
                <span class="frac-den">
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(</span>
                  ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                  <span class="math-op">−</span>
                  ${varChipHtml('termGrowth', '永续 g∞', formulaState.termGrowth, 0.1, '%', 'amber', 3.6)}
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)·(1+</span>
                  ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                  <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">n</sup></span>
                </span>
              </span>
              <span class="math-op" style="font-size:18px;">]</span>
            `;

        const pillCls = active => active
          ? 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-violet-600 text-white shadow-2xs cursor-pointer transition'
          : 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-violet-400 cursor-pointer transition';

        body.innerHTML = `
          <div class="flex-1 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-4 flex flex-col items-center justify-center gap-4 formula-box-clean">
            <div class="flex flex-wrap items-center justify-center gap-2">
              <span class="text-xs text-slate-500 dark:text-slate-400 font-medium">反推目标：</span>
              <button type="button" data-rev-target="g" class="${pillCls(target === 'g')}">隐含增速 g*</button>
              <button type="button" data-rev-target="wacc" class="${pillCls(target === 'wacc')}">隐含回报率 WACC*</button>
              <button type="button" data-rev-target="fcff0" class="${pillCls(target === 'fcff0')}">隐含基期 FCFF₀*</button>
            </div>

            <!-- 行 1：市场现价定价等式 -->
            <div class="math-eq text-slate-900 dark:text-white">
              <span class="text-xs font-bold text-slate-500 dark:text-slate-400">市场定价</span>
              ${varChipHtml('refPrice', '参考现价', base.refPrice, 0.01, '元', 'blue', 4.6)}
              <span class="math-op">×</span>
              ${derivedChipHtml('总股本', formatChipValue('totalShares', base.totalShares) + '亿股')}
              <span class="math-op">+</span>
              ${varChipHtml('netDebt', '净债务', formulaState.netDebt, 0.01, '亿', 'slate', 4.6)}
              <span class="math-op">=</span>
              ${derivedChipHtml('市场EV', fmtFixed(rev.marketEv, 1) + '亿')}
            </div>

            <!-- 行 2：反向折现求解等式 -->
            <div class="math-eq text-slate-900 dark:text-white pt-3.5 border-t border-slate-200 dark:border-slate-700 w-full justify-center">
              ${derivedChipHtml('市场EV', fmtFixed(rev.marketEv, 1) + '亿')}
              <span class="math-op font-bold text-violet-600 dark:text-violet-400">≡</span>
              ${rhsEquationHtml}
            </div>

            ${!rev.valid ? `<div class="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 rounded-lg px-3 py-1.5">${rev.invalidReason}</div>` : ''}
          </div>
          <div class="formula-breakdown-bar rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-slate-500 dark:text-slate-400 font-semibold">基期 FCFF₀ 公式：</span>
              ${derivedChipHtml('归母净利', fmtFixed(val.netProfit, 1) + '亿')}
              <span class="math-op">+</span>
              ${varChipHtml('da', 'D&A 折旧', formulaState.da, 0.1, '亿', 'emerald', 3.8)}
              <span class="math-op">−</span>
              ${varChipHtml('capex', 'CapEx', formulaState.capex, 0.1, '亿', 'emerald', 3.8)}
              <span class="math-op">−</span>
              ${varChipHtml('nwcChange', 'ΔNWC', formulaState.nwcChange, 0.1, '亿', 'emerald', 3.4)}
              <span class="math-op">=</span>
              <span class="font-mono font-extrabold text-amber-600 dark:text-amber-400">${fmtFixed(dcf.fcff0, 1)} 亿</span>
            </div>
            <div class="font-mono text-slate-500 dark:text-slate-400">
              g* <strong class="text-violet-600 dark:text-violet-400">${gText}</strong> · WACC* <strong class="text-amber-600 dark:text-amber-400">${wText}</strong> · FCFF₀* <strong class="text-blue-600 dark:text-blue-400">${fText}</strong>
            </div>
          </div>
        `;
      } else if (formulaState.activeTab === 'dcf') {
        const termWarn = formulaState.termGrowth >= formulaState.wacc - 0.5;
        const equalGrowthHint = !termWarn && Math.abs(formulaState.fcfGrowth - formulaState.termGrowth) < 0.001;
        body.innerHTML = `
          <div class="flex-1 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-5 flex flex-col justify-center gap-4 formula-box-clean">
            <div class="text-xs text-slate-500 dark:text-slate-400 font-medium mx-auto">
              企业自由现金流折现公式（<span class="font-mono">FCFF = 净利 + D&amp;A − CapEx − ΔNWC</span>）
            </div>
            <div class="math-eq text-slate-900 dark:text-white mx-auto">
              <span class="text-sm font-bold text-slate-500 dark:text-slate-400">内在股价</span>
              <span class="math-op">=</span>
              <span class="frac">
                <span class="frac-num">
                  <span class="math-op" style="font-size:20px;">[</span>
                  <span class="inline-flex items-center gap-1.5">
                    <span class="inline-flex flex-col items-center leading-none shrink-0">
                      <span class="inline-flex items-center gap-0.5">
                        <span class="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">n=</span>
                        ${varChipHtml('years', '显性期', formulaState.years, 1, '年', 'slate', 2.6)}
                      </span>
                      <span class="text-xl font-serif leading-none text-slate-600 dark:text-slate-300 select-none my-0.5">∑</span>
                      <span class="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">t = 1</span>
                    </span>
                    <span class="frac">
                      <span class="frac-num">
                        ${derivedChipHtml('FCFF₀', fmtFixed(dcf.fcff0, 1) + '亿')}
                        <span class="math-op">× (1 +</span>
                        ${varChipHtml('fcfGrowth', '增速 g', formulaState.fcfGrowth, 0.1, '%', 'indigo', 3.6)}
                        <span class="math-op">)<sup class="math-exp">t</sup></span>
                      </span>
                      <span class="frac-den">
                        <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(1 +</span>
                        ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                        <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">t</sup></span>
                      </span>
                    </span>
                  </span>
                  <span class="math-op px-1">+</span>
                  <span class="frac">
                    <span class="frac-num">
                      ${derivedChipHtml('FCFFₙ₊₁', fmtFixed(dcf.cfN1, 1) + '亿')}
                    </span>
                    <span class="frac-den">
                      <span class="font-mono text-xs text-slate-500 dark:text-slate-400">(</span>
                      ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                      <span class="math-op">−</span>
                      ${varChipHtml('termGrowth', '永续 g∞', formulaState.termGrowth, 0.1, '%', 'amber', 3.6)}
                      <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)·(1+</span>
                      ${varChipHtml('wacc', 'WACC', formulaState.wacc, 0.1, '%', 'amber', 3.6)}
                      <span class="font-mono text-xs text-slate-500 dark:text-slate-400">)<sup class="math-exp">n</sup></span>
                    </span>
                  </span>
                  <span class="math-op" style="font-size:20px;">]</span>
                  <span class="math-op px-1">−</span>
                  ${varChipHtml('netDebt', '净债务', formulaState.netDebt, 0.01, '亿', 'slate', 4.6)}
                </span>
                <span class="frac-den">
                  ${derivedChipHtml('总股本', formatChipValue('totalShares', base.totalShares) + '亿股')}
                </span>
              </span>
              <span class="math-op">=</span>
              <span class="math-res font-mono ${isDark ? 'bg-amber-950/60 text-amber-300 border border-amber-800/60' : 'bg-amber-50 text-amber-700 border border-amber-200'}">
                <span class="text-xl">${fmtFixed(dcf.dcfPrice, 2)}</span>
                <span class="text-xs font-semibold">元</span>
              </span>
            </div>
            ${termWarn ? '<div class="text-xs text-rose-600 dark:text-rose-400 font-medium">提示：永续增长率 g∞ 已接近或超过 WACC，模型已自动保护分母 ≥ 0.4%。</div>' : ''}
            ${equalGrowthHint ? '<div class="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 rounded-lg px-3 py-1">提示：当前显性期增速 g 与永续增长率 g∞ 相等，调整显性期 n 仅改变两段现值占比，总 EV 与股价数学恒等；将 g 与 g∞ 设为不同值即可观察 n 对股价的影响。</div>' : ''}
          </div>
          <div class="formula-breakdown-bar rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-slate-500 dark:text-slate-400 font-semibold">基期 FCFF₀ 拆解：</span>
              ${derivedChipHtml('归母净利', fmtFixed(val.netProfit, 1) + '亿')}
              <span class="math-op">+</span>
              ${varChipHtml('da', 'D&A 折旧', formulaState.da, 0.1, '亿', 'emerald', 3.8)}
              <span class="math-op">−</span>
              ${varChipHtml('capex', 'CapEx', formulaState.capex, 0.1, '亿', 'emerald', 3.8)}
              <span class="math-op">−</span>
              ${varChipHtml('nwcChange', 'ΔNWC', formulaState.nwcChange, 0.1, '亿', 'emerald', 3.4)}
              <span class="math-op">=</span>
              <span class="font-mono font-extrabold text-amber-600 dark:text-amber-400">${fmtFixed(dcf.fcff0, 1)} 亿</span>
            </div>
            <div class="font-mono text-slate-500 dark:text-slate-400">
              PV(显性) <strong class="text-slate-900 dark:text-white">${fmtFixed(dcf.pvExplicit, 0)}亿</strong> · PV(终值) <strong class="text-slate-900 dark:text-white">${fmtFixed(dcf.pvTerminal, 0)}亿</strong> · 股权 <strong class="text-indigo-600 dark:text-indigo-400">${fmtFixed(dcf.dcfEquity, 0)}亿</strong>
            </div>
          </div>
        `;
      } else {
        body.innerHTML = `
          <div class="flex-1 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-4 flex flex-col items-center justify-center gap-5 formula-box-clean">
            <div class="text-xs text-slate-500 dark:text-slate-400 font-medium">
              净利润相对估值公式（<span class="font-mono">目标市值 = 归母净利润 × 目标PE</span>）
            </div>
            <div class="math-eq text-slate-900 dark:text-white">
              <span class="text-sm font-bold text-slate-500 dark:text-slate-400">目标股价</span>
              <span class="math-op">=</span>
              <span class="frac">
                <span class="frac-num">
                  ${derivedChipHtml('预估归母净利', fmtFixed(val.netProfit, 2) + '亿')}
                  <span class="math-op">×</span>
                  ${varChipHtml('targetPe', '目标 PE', base.targetPe, 0.1, 'x', 'indigo', 3.8)}
                </span>
                <span class="frac-den">
                  ${derivedChipHtml('总股本', formatChipValue('totalShares', base.totalShares) + '亿股')}
                </span>
              </span>
              <span class="math-op">× (1 −</span>
              ${varChipHtml('safetyMargin', '安全边际', formulaState.safetyMargin, 1, '%', 'slate', 3.2)}
              <span class="math-op">) =</span>
              <span class="math-res font-mono ${isDark ? 'bg-indigo-950/60 text-indigo-300 border border-indigo-800/60' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'}">
                <span class="text-xl">${fmtFixed(safePrice, 2)}</span>
                <span class="text-xs font-semibold">元</span>
              </span>
            </div>
            <div class="math-eq text-slate-900 dark:text-white pt-4 border-t border-slate-200 dark:border-slate-700 w-full justify-center">
              <span class="text-xs font-bold text-slate-500 dark:text-slate-400">对应股息率</span>
              <span class="math-op">=</span>
              <span class="frac">
                <span class="frac-num">
                  ${derivedChipHtml('EPS', fmtFixed(val.eps, 2) + '元')}
                  <span class="math-op">×</span>
                  ${varChipHtml('payoutRatio', '股息支付率', base.payoutRatio, 1, '%', 'emerald', 3.8)}
                </span>
                <span class="frac-den">
                  ${varChipHtml('refPrice', '参考现价', base.refPrice, 0.01, '元', 'blue', 4.6)}
                </span>
              </span>
              <span class="math-op">=</span>
              <span class="math-res font-mono ${isDark ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}">
                <span class="text-lg">${fmtFixed(val.divYieldRef, 2)}</span>
                <span class="text-xs font-semibold">%</span>
              </span>
            </div>
          </div>
          <div class="formula-breakdown-bar rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div class="flex flex-wrap items-center gap-3 font-mono">
              <span class="text-slate-500 dark:text-slate-400 font-sans font-semibold">测算拆解：</span>
              <span>折前目标价 <strong class="text-slate-900 dark:text-white">${fmtFixed(val.targetPrice, 2)} 元</strong></span>
              <span>目标总市值 <strong class="text-indigo-600 dark:text-indigo-400">${fmtFixed(val.targetMarketCap, 1)} 亿</strong></span>
              <span>预期现金分红 <strong class="text-emerald-600 dark:text-emerald-400">${fmtFixed(divAmount, 2)} 亿</strong></span>
            </div>
            <div class="font-mono text-slate-500 dark:text-slate-400">
              EPS <strong class="text-slate-900 dark:text-white">${fmtFixed(val.eps, 2)}</strong> · DPS <strong class="text-emerald-600 dark:text-emerald-400">${fmtFixed(val.dps, 2)}</strong>
            </div>
          </div>
        `;
      }

      // 恢复横向滚动位置，防止滚轮微调右侧参数（如净债务）时公式区弹回最左端
      const nextFormulaBox = body.querySelector('.formula-box-clean');
      if (nextFormulaBox && prevScrollLeft > 0) {
        nextFormulaBox.scrollLeft = prevScrollLeft;
      }

      // 绑定变量芯片：悬停切换右侧参数释义（移开保持）+ 滚轮微调 + 点击弹出滚轮选数器
      body.querySelectorAll('[data-var]').forEach(chip => {
        const key = chip.dataset.var;
        const step = Number(chip.dataset.step);
        const label = chip.dataset.label;
        const unit = chip.dataset.unit || '';
        chip.addEventListener('mouseenter', () => {
          inspectGlossary({ key, kind: 'var', label, unit });
        });
        chip.addEventListener('wheel', e => {
          e.preventDefault();
          e.stopPropagation();
          const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          if (!rawDelta) return;
          const dir = rawDelta < 0 ? 1 : -1;
          const mult = e.shiftKey ? 5 : 1;
          setFormulaVarValue(key, getFormulaVarValue(key) + dir * step * mult, true);
        }, { passive: false });
        chip.addEventListener('click', () => {
          openDrumPicker(chip, key, label, unit, '#formulaBody');
        });
        if (lastBumpedVar && key === lastBumpedVar) chip.classList.add('wheel-bump');
      });

      body.querySelectorAll('[data-derived]').forEach(chip => {
        const key = chip.dataset.derived;
        if (!GLOSSARY[key]) return;
        chip.addEventListener('mouseenter', () => {
          inspectGlossary({ key, kind: 'derived', label: key, unit: '' });
        });
      });

      body.querySelectorAll('[data-rev-target]').forEach(btn => {
        btn.onclick = () => {
          formulaState.reverseTarget = btn.dataset.revTarget;
          activeInspector = null;
          recalculate();
        };
      });

      // 同步更新右侧固定说明面板（保持当前已查看的参数释义及其实时取值）
      lastRenderContext = { base, val, dcf, rev };
      renderInspectorPanel();

      // 双法交叉验证条
      const peUpside = base.refPrice > 0 ? ((val.targetPrice - base.refPrice) / base.refPrice) * 100 : 0;
      const forwardPe = val.netProfit > 0 ? (base.refPrice * base.totalShares) / val.netProfit : null;
      const avg = (val.targetPrice + dcf.dcfPrice) / 2;
      const crossBar = document.getElementById('crossCheckBar');
      if (crossBar) {
        crossBar.innerHTML = `
          <div class="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono">
            <span>当前前瞻 PE <strong class="text-blue-600 dark:text-blue-400">${forwardPe === null ? '—' : fmtFixed(forwardPe, 2) + 'x'}</strong></span>
            <span>PE 法目标价 <strong class="text-indigo-600 dark:text-indigo-400">${fmtFixed(val.targetPrice, 2)} 元</strong> <span class="${peUpside >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">(${peUpside >= 0 ? '+' : ''}${fmtFixed(peUpside, 1)}%)</span></span>
            <span>DCF 内在价 <strong class="text-amber-600 dark:text-amber-400">${fmtFixed(dcf.dcfPrice, 2)} 元</strong> <span class="${dcf.dcfUpside >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">(${dcf.dcfUpside >= 0 ? '+' : ''}${fmtFixed(dcf.dcfUpside, 1)}%)</span></span>
          </div>
          <span class="font-mono font-bold text-slate-900 dark:text-white">两法均值：${fmtFixed(avg, 2)} 元</span>
        `;
      }

      // 反向 DCF 专属三视角诊断区（切到 rdcf 页签时展开）
      const revSection = document.getElementById('reverseDcfSection');
      if (revSection) {
        revSection.classList.toggle('hidden', formulaState.activeTab !== 'rdcf');
        if (formulaState.activeTab === 'rdcf') {
          renderReverseDcfCard(base, val.netProfit, dcf);
        }
      }

      // 正向 DCF 专属可视化面板（切到 dcf 页签时展开）
      const dcfPanel = document.getElementById('dcfVisualPanel');
      if (dcfPanel) {
        dcfPanel.classList.toggle('hidden', formulaState.activeTab !== 'dcf');
        if (formulaState.activeTab === 'dcf') {
          renderDcfVisuals(base, val.netProfit, dcf);
        }
      }
    }

    function renderReverseDcfCard(base, netProfit, dcf) {
      const cardEl = document.getElementById('reverseDcfCard');
      if (!cardEl) return;
      const rev = computeReverseDcfMetrics(base, netProfit, dcf);

      if (!rev.valid) {
        cardEl.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-600 text-white font-mono">反向 DCF</span>
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">市场当前股价隐含预期反推</h3>
            </div>
            <span class="text-xs font-mono text-slate-500 dark:text-slate-400">现价 ${fmtFixed(base.refPrice, 2)} 元 · 市值 ${fmtFixed(rev.marketCap, 1)} 亿</span>
          </div>
          <div class="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 rounded-lg px-3 py-2">
            ${rev.invalidReason}
          </div>
        `;
        return;
      }

      const gText = rev.impliedGrowthStatus === 'low'
        ? '< -50.00%'
        : rev.impliedGrowthStatus === 'high'
          ? '> +150.00%'
          : `${rev.impliedGrowthPct >= 0 ? '+' : ''}${fmtFixed(rev.impliedGrowthPct, 2)}%`;
      const gDiff = rev.impliedGrowthStatus === 'ok' ? rev.impliedGrowthPct - formulaState.fcfGrowth : null;
      const gTone = gDiff === null
        ? 'text-slate-700 dark:text-slate-200'
        : (gDiff <= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
      const gCompare = gDiff === null
        ? '超出求解区间 [−50%, +150%]'
        : (Math.abs(gDiff) < 0.05
          ? '与你的公式假设基本一致'
          : `比你的假设 (${fmtFixed(formulaState.fcfGrowth, 2)}%) ${gDiff > 0 ? '高 +' : '低 '}${fmtFixed(Math.abs(gDiff), 2)}pct · ${gDiff > 0 ? '市场更乐观' : '市场定价偏保守'}`);

      const wText = rev.impliedWaccStatus === 'low'
        ? `< ${fmtFixed(rev.impliedWaccPct, 2)}%`
        : rev.impliedWaccStatus === 'high'
          ? '> 60.00%'
          : `${fmtFixed(rev.impliedWaccPct, 2)}%`;
      const wDiff = rev.impliedWaccStatus === 'ok' ? rev.impliedWaccPct - formulaState.wacc : null;
      const wTone = wDiff === null
        ? 'text-slate-700 dark:text-slate-200'
        : (wDiff >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
      const wCompare = wDiff === null
        ? `超出求解区间 [${fmtFixed(Math.max(1, formulaState.termGrowth + 0.4), 1)}%, 60%]`
        : (Math.abs(wDiff) < 0.05
          ? '与你的 WACC 假设基本一致'
          : `比你的 WACC (${fmtFixed(formulaState.wacc, 2)}%) ${wDiff > 0 ? '高 +' : '低 '}${fmtFixed(Math.abs(wDiff), 2)}pct · ${wDiff > 0 ? '有安全边际' : '预期回报偏薄'}`);

      const fcffRatioText = rev.fcff0RatioPct !== null ? `${fmtFixed(rev.fcff0RatioPct, 1)}%` : '—';
      const fcffImpliedText = rev.impliedFcff0 !== null ? `${fmtFixed(rev.impliedFcff0, 1)} 亿` : '—';

      cardEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-600 text-white font-mono">反向 DCF</span>
            <h3 class="text-sm font-bold text-slate-900 dark:text-white">市场当前股价隐含预期反推</h3>
            <span class="text-[11px] text-slate-500 dark:text-slate-400">不用主观拍回报率或增速，直接看现价计价了什么预期</span>
          </div>
          <span class="text-xs font-mono text-slate-500 dark:text-slate-400">
            现价 <strong class="text-slate-900 dark:text-white">${fmtFixed(base.refPrice, 2)}</strong> 元 · 隐含 EV <strong class="text-indigo-600 dark:text-indigo-400">${fmtFixed(rev.marketEv, 1)} 亿</strong>
          </span>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <!-- 视角 1：隐含显性期增速 g -->
          <div class="rounded-xl p-3.5 bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between gap-2">
            <div class="flex items-start justify-between gap-2">
              <div class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">隐含显性期增速 g（未来 ${dcf.n} 年）</div>
              ${rev.impliedGrowthStatus === 'ok'
                ? `<button type="button" data-apply-rev="g" data-val="${rev.impliedGrowthPct}"
                    class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-600 dark:hover:text-white border border-indigo-200 dark:border-indigo-800 transition cursor-pointer shrink-0">一键填入 g</button>`
                : ''}
            </div>
            <div class="text-2xl font-extrabold font-mono ${gTone}">${gText}</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">${gCompare}</div>
            <div class="text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">固定 WACC ${fmtFixed(formulaState.wacc, 2)}% · g∞ ${fmtFixed(formulaState.termGrowth, 2)}%</div>
          </div>

          <!-- 视角 2：隐含要求回报率 WACC / IRR -->
          <div class="rounded-xl p-3.5 bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between gap-2">
            <div class="flex items-start justify-between gap-2">
              <div class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">隐含预期回报率（IRR / WACC）</div>
              ${rev.impliedWaccStatus === 'ok'
                ? `<button type="button" data-apply-rev="wacc" data-val="${rev.impliedWaccPct}"
                    class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 hover:bg-amber-500 text-amber-700 hover:text-white dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-500 dark:hover:text-white border border-amber-200 dark:border-amber-800 transition cursor-pointer shrink-0">一键填入 WACC</button>`
                : ''}
            </div>
            <div class="text-2xl font-extrabold font-mono ${wTone}">${wText}</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">${wCompare}</div>
            <div class="text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">固定 g ${fmtFixed(formulaState.fcfGrowth, 2)}% · g∞ ${fmtFixed(formulaState.termGrowth, 2)}%</div>
          </div>

          <!-- 视角 3：隐含基期自由现金流 FCFF0 -->
          <div class="rounded-xl p-3.5 bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between gap-2">
            <div class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">隐含基期 FCFF₀（当前盈利水平计价）</div>
            <div class="flex items-baseline gap-2">
              <span class="text-2xl font-extrabold font-mono text-slate-900 dark:text-white">${fcffImpliedText}</span>
              <span class="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">${fcffRatioText}</span>
            </div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">当前模型测算 FCFF₀ 为 <strong class="font-mono text-slate-700 dark:text-slate-200">${fmtFixed(rev.fcff0, 1)} 亿</strong>，现价相当于计价了其 <strong class="font-mono text-blue-600 dark:text-blue-400">${fcffRatioText}</strong>。</div>
            <div class="text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">固定 WACC / g / g∞ 闭式反推</div>
          </div>
        </div>
      `;

      cardEl.querySelectorAll('[data-apply-rev]').forEach(btn => {
        btn.onclick = () => {
          const val = parseFloat(btn.dataset.val);
          if (!isFinite(val)) return;
          if (btn.dataset.applyRev === 'g') {
            setFormulaVarValue('fcfGrowth', val, true);
            showToast(`已将市场隐含增速 g = ${fmtFixed(val, 2)}% 填入 DCF 公式`);
          } else {
            setFormulaVarValue('wacc', val, true);
            showToast(`已将市场隐含回报率 WACC = ${fmtFixed(val, 2)}% 填入 DCF 公式`);
          }
        };
      });
    }

    function renderDcfVisuals(base, netProfit, dcf) {
      const barEl = document.getElementById('dcfBarChart');
      const bridgeEl = document.getElementById('dcfEvBridge');
      const tblEl = document.getElementById('dcfSensitivityTable');
      if (!barEl || !bridgeEl || !tblEl) return;

      const maxVal = Math.max(1, ...dcf.yearlyCashflows.map(r => Math.abs(r.cf)));
      barEl.innerHTML = `
        <div class="flex items-end gap-2 h-44 pt-4">
          ${dcf.yearlyCashflows.map(r => {
            const hCf = Math.max(4, Math.round((Math.abs(r.cf) / maxVal) * 100));
            const hPv = Math.max(4, Math.round((Math.abs(r.pv) / maxVal) * 100));
            return `
              <div class="flex-1 flex flex-col items-center gap-1 min-w-[34px]">
                <span class="text-[10px] font-mono text-slate-500 dark:text-slate-400">${fmtFixed(r.pv, 0)}</span>
                <div class="w-full flex items-end justify-center gap-1 h-28">
                  <div class="w-3 sm:w-4 rounded-t bg-slate-300 dark:bg-slate-600" style="height:${hCf}%" title="名义 FCFF: ${fmtFixed(r.cf, 1)}亿"></div>
                  <div class="w-3 sm:w-4 rounded-t bg-amber-500" style="height:${hPv}%" title="折现 PV: ${fmtFixed(r.pv, 1)}亿"></div>
                </div>
                <span class="text-[10px] font-mono text-slate-600 dark:text-slate-300">Y${r.year}</span>
              </div>
            `;
          }).join('')}
        </div>
        <div class="flex items-center justify-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 mt-2">
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-slate-300 dark:bg-slate-600"></span>名义 FCFF</span>
          <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500"></span>折现现值 PV</span>
        </div>
      `;

      const scaleBase = Math.max(1, Math.abs(dcf.ev), Math.abs(dcf.dcfEquity), Math.abs(dcf.pvTerminal));
      const bridgeRow = (label, value, cls) => {
        const w = Math.min(100, Math.max(4, Math.round((Math.abs(value) / scaleBase) * 100)));
        return `
          <div class="space-y-1 text-xs">
            <div class="flex justify-between font-mono">
              <span class="font-sans text-slate-600 dark:text-slate-300">${label}</span>
              <span class="font-bold text-slate-900 dark:text-white">${fmtFixed(value, 1)} 亿</span>
            </div>
            <div class="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div class="h-full rounded-full ${cls}" style="width:${w}%"></div>
            </div>
          </div>
        `;
      };
      bridgeEl.innerHTML = [
        bridgeRow('显性预测期现值 PV(显性)', dcf.pvExplicit, 'bg-amber-500'),
        bridgeRow('永续终值现值 PV(终值)', dcf.pvTerminal, 'bg-orange-400'),
        bridgeRow('企业总价值 EV', dcf.ev, 'bg-indigo-500'),
        bridgeRow('扣减净债务 (−Net Debt)', -formulaState.netDebt, 'bg-rose-400'),
        bridgeRow('归属股东股权价值', dcf.dcfEquity, 'bg-emerald-500')
      ].join('');

      const waccSteps = [-1.0, -0.5, 0, 0.5, 1.0].map(d => Number(Math.max(2.0, formulaState.wacc + d).toFixed(1)));
      const gSteps = [-1.0, -0.5, 0, 0.5, 1.0].map(d => Number((formulaState.termGrowth + d).toFixed(1)));
      tblEl.innerHTML = `
        <thead>
          <tr class="text-[11px] font-mono text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
            <th class="py-2 px-2 text-left">WACC \\ g∞</th>
            ${gSteps.map(g => `<th class="py-2 px-2">${fmtFixed(g, 1)}%</th>`).join('')}
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs font-mono">
          ${waccSteps.map(w => `
            <tr>
              <td class="py-2 px-2 text-left font-bold text-slate-700 dark:text-slate-200">${fmtFixed(w, 1)}%</td>
              ${gSteps.map(g => {
                const isCenter = Math.abs(w - formulaState.wacc) < 0.05 && Math.abs(g - formulaState.termGrowth) < 0.05;
                const res = computeDcfMetrics(base, netProfit, w, g);
                const above = res.dcfPrice >= base.refPrice;
                const cls = isCenter
                  ? 'bg-amber-500 text-white font-extrabold'
                  : (above
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold');
                return `<td class="py-2 px-2 rounded-sm ${cls}">${fmtFixed(res.dcfPrice, 2)}</td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      `;
    }

    function renderCustomKpiCard(card, fallbackTitle) {
      const c = card || {
        title: fallbackTitle,
        dotColor: 'bg-slate-400',
        value: '—',
        unit: '',
        valueColor: 'text-slate-900 dark:text-white',
        rows: []
      };
      return `
        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">${escapeHtml(c.title)}</span>
              <span class="w-2 h-2 rounded-full ${c.dotColor || 'bg-emerald-500'}"></span>
            </div>
            <div class="mt-2 flex items-baseline gap-1">
              <span class="text-2xl font-extrabold font-mono tracking-tight ${c.valueColor || 'text-emerald-600 dark:text-emerald-400'}">${escapeHtml(c.value)}</span>
              ${c.unit ? `<span class="text-xs font-semibold text-slate-500 dark:text-slate-400">${escapeHtml(c.unit)}</span>` : ''}
            </div>
          </div>
          <div class="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
            ${(c.rows || []).map(r => `
              <div class="flex justify-between gap-2">
                <span class="text-slate-500 dark:text-slate-400">${escapeHtml(r.label)}</span>
                <span class="font-mono font-semibold ${r.cls || 'text-slate-700 dark:text-slate-300'}">${escapeHtml(r.value)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    function renderKpiBoard(base, val, earnings) {
      const currentMarketCap = base.refPrice * base.totalShares;
      const capDiff = val.targetMarketCap - currentMarketCap;
      const priceDiff = val.targetPrice - base.refPrice;
      const upsidePct = base.refPrice > 0 ? (priceDiff / base.refPrice) * 100 : 0;
      const impliedPe = val.netProfit > 0 ? currentMarketCap / val.netProfit : 0;
      const upsideSign = upsidePct >= 0 ? '+' : '';
      const diffSign = priceDiff >= 0 ? '+' : '';

      const profitDigits = config.profitDecimals !== undefined ? config.profitDecimals : 2;
      const capFmt = config.marketCapInt ? fmtInt : (v => fmtFixed(v, 1));
      const npSub = earnings.netProfitSub || { label: '归母净利润', value: `${fmtFixed(val.netProfit, profitDigits)} 亿` };

      const kpiGrid = document.getElementById('kpiGrid');
      kpiGrid.innerHTML = `
        <!-- KPI 1: 合并归母净利 -->
        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">预计合并归母净利</span>
              <span class="w-2 h-2 rounded-full bg-blue-600"></span>
            </div>
            <div class="mt-2 flex items-baseline gap-1">
              <span class="text-2xl font-extrabold font-mono tracking-tight text-slate-900 dark:text-white">${fmtFixed(val.netProfit, profitDigits)}</span>
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">亿元</span>
            </div>
          </div>
          <div class="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
            <div class="flex justify-between">
              <span class="text-slate-500 dark:text-slate-400">摊薄 EPS</span>
              <span class="font-mono font-bold text-blue-600 dark:text-blue-400">${fmtFixed(val.eps, 2)} 元</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500 dark:text-slate-400">${escapeHtml(npSub.label)}</span>
              <span class="font-mono font-semibold text-slate-700 dark:text-slate-300">${escapeHtml(npSub.value)}</span>
            </div>
          </div>
        </div>

        <!-- KPI 2: 公司特色核心经营指标（自定义插槽） -->
        ${renderCustomKpiCard(earnings.unitKpiCard, '核心单位盈利')}

        <!-- KPI 3: 对应股息率 -->
        <div class="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 dark:from-emerald-950/40 dark:to-teal-950/30 rounded-2xl p-4 border border-emerald-200 dark:border-emerald-800/70 shadow-sm flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-emerald-800 dark:text-emerald-300">对应股息率 (现价)</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-600 text-white">${fmtFixed(base.payoutRatio, 0)}% 分红</span>
            </div>
            <div class="mt-2 flex items-baseline gap-1">
              <span class="text-2xl font-extrabold font-mono tracking-tight text-emerald-700 dark:text-emerald-400">${fmtFixed(val.divYieldRef, 2)}%</span>
              <span class="text-xs font-semibold text-emerald-700/80 dark:text-emerald-400/80">年化</span>
            </div>
          </div>
          <div class="mt-3.5 pt-2.5 border-t border-emerald-200/60 dark:border-emerald-800/50 space-y-1 text-xs">
            <div class="flex justify-between">
              <span class="text-emerald-800/80 dark:text-emerald-300/80">每股股息 (DPS)</span>
              <span class="font-mono font-bold text-emerald-700 dark:text-emerald-300">${fmtFixed(val.dps, 2)} 元</span>
            </div>
            <div class="flex justify-between">
              <span class="text-emerald-800/80 dark:text-emerald-300/80">目标PE价股息率</span>
              <span class="font-mono font-semibold text-emerald-800 dark:text-emerald-200">${fmtFixed(val.divYieldTarget, 2)}%</span>
            </div>
          </div>
        </div>

        <!-- KPI 4: 公司特色核心弹性指标（自定义插槽） -->
        ${renderCustomKpiCard(earnings.elasticityKpiCard, '核心变量弹性')}

        <!-- KPI 5: 目标 PE 总市值 -->
        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">目标 PE 总市值</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">${fmtFixed(base.targetPe, 1)}x PE</span>
            </div>
            <div class="mt-2 flex items-baseline gap-1">
              <span class="text-2xl font-extrabold font-mono tracking-tight text-indigo-600 dark:text-indigo-400">${capFmt(val.targetMarketCap)}</span>
              <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">亿元</span>
            </div>
          </div>
          <div class="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
            <div class="flex justify-between">
              <span class="text-slate-500 dark:text-slate-400">参考总市值</span>
              <span class="font-mono font-semibold text-slate-700 dark:text-slate-300">${capFmt(currentMarketCap)} 亿</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500 dark:text-slate-400">市值增量</span>
              <span class="font-mono font-bold ${capDiff >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${capDiff >= 0 ? '+' : ''}${capFmt(capDiff)} 亿</span>
            </div>
          </div>
        </div>

        <!-- KPI 6: 目标 PE 对应股价 -->
        <div class="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-2xl p-4 shadow-md flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-blue-100">目标 PE 对应股价</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/20 text-white">${upsideSign}${fmtFixed(upsidePct, 1)}%</span>
            </div>
            <div class="mt-2 flex items-baseline gap-1">
              <span class="text-2xl font-extrabold font-mono tracking-tight text-white">${fmtFixed(val.targetPrice, 2)}</span>
              <span class="text-xs font-semibold text-blue-100">元/股</span>
            </div>
          </div>
          <div class="mt-3.5 pt-2.5 border-t border-white/15 space-y-1 text-xs">
            <div class="flex justify-between">
              <span class="text-blue-100">潜在空间</span>
              <span class="font-mono font-bold text-white">${upsideSign}${fmtFixed(upsidePct, 1)}% (${diffSign}${fmtFixed(priceDiff, 2)}元)</span>
            </div>
            <div class="flex justify-between">
              <span class="text-blue-100">现价隐含 PE</span>
              <span class="font-mono font-semibold text-blue-100">${impliedPe > 0 ? fmtFixed(impliedPe, 1) + 'x' : 'N/A'}</span>
            </div>
          </div>
        </div>
      `;
    }

    function renderDividendChart(base, val) {
      document.getElementById('chartDpsLabel').textContent = fmtFixed(val.dps, 2);
      document.getElementById('chartRefPriceLabel').textContent = fmtFixed(base.refPrice, 2);
      document.getElementById('chartRefYieldLabel').textContent = fmtFixed(val.divYieldRef, 2) + '%';

      const container = document.getElementById('dividendChartContainer');
      const cardsContainer = document.getElementById('dividendYieldCards');
      const isDark = document.documentElement.classList.contains('dark');

      // 自适应 7 档股息率：以当前现价对应股息率四舍五入为原点，左 3 档高股息、右 3 档低股息（X 轴从高到低）
      let tickStep = 1.0;
      let centerYield = Math.round(val.divYieldRef);
      if (!isFinite(val.divYieldRef) || val.divYieldRef <= 0) {
        centerYield = 6.0;
      } else if (val.divYieldRef < 3.5) {
        tickStep = 0.5;
        centerYield = Math.max(2.0, Math.round(val.divYieldRef * 2) / 2);
      } else {
        centerYield = Math.max(4, Math.round(val.divYieldRef));
      }

      const yieldTicks = [3, 2, 1, 0, -1, -2, -3].map(offset => Number((centerYield + offset * tickStep).toFixed(1)));
      const fmtTick = tick => (tickStep === 1.0 ? `${Math.round(tick)}%` : `${fmtFixed(tick, 1)}%`);

      const points = yieldTicks.map((y, idx) => {
        const price = val.dps > 0 ? val.dps / (y / 100) : 0;
        const impliedPe = val.eps > 0 ? price / val.eps : 0;
        return { yieldPct: y, price, impliedPe, isCenter: idx === 3 };
      });

      cardsContainer.innerHTML = points.map(pt => {
        const diffPct = base.refPrice > 0 ? ((pt.price - base.refPrice) / base.refPrice) * 100 : 0;
        const diffCls = diffPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
        const clickablePe = Math.min(30.0, Math.max(2.0, Number(pt.impliedPe.toFixed(1))));
        const cardStyle = pt.isCenter
          ? 'bg-emerald-50/70 hover:bg-emerald-100/70 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700/80 ring-1 ring-emerald-500/20'
          : 'bg-slate-50 hover:bg-emerald-50/70 dark:bg-slate-800/60 dark:hover:bg-emerald-950/40 border-slate-200/80 dark:border-slate-700/70';
        return `
          <button type="button" data-select-pe="${clickablePe}" class="p-2.5 rounded-xl border text-left transition-colors group cursor-pointer ${cardStyle}">
            <div class="flex items-center justify-between text-[11px] font-mono gap-1">
              <span class="font-bold text-emerald-700 dark:text-emerald-400">
                股息率 ${fmtTick(pt.yieldPct)}${pt.isCenter ? ' · 中枢' : ''}
              </span>
              <span class="text-slate-400">${fmtFixed(pt.impliedPe, 1)}x</span>
            </div>
            <div class="text-sm sm:text-base font-extrabold font-mono text-slate-900 dark:text-white mt-1">
              ${fmtFixed(pt.price, 2)} <span class="text-[11px] font-normal text-slate-400">元</span>
            </div>
            <div class="text-[11px] font-mono font-semibold ${diffCls} mt-0.5">
              ${diffPct >= 0 ? '+' : ''}${fmtFixed(diffPct, 1)}%
            </div>
          </button>
        `;
      }).join('');

      cardsContainer.querySelectorAll('[data-select-pe]').forEach(btn => {
        btn.onclick = () => selectTargetPe(Number(btn.dataset.selectPe));
      });

      if (val.dps <= 0) {
        container.innerHTML = `
          <div class="h-56 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-sm text-slate-500">
            当前每股股息为 0 元（请调高归母净利润或将股息支付率调至大于 0%）
          </div>
        `;
        return;
      }

      const width = 920;
      const height = 344;
      const padLeft = 32;
      const padRight = 92;
      const padTop = 58;
      const padBottom = 50;
      const plotW = width - padLeft - padRight;
      const plotH = height - padTop - padBottom;
      const axisRightX = padLeft + plotW;
      const innerPadX = 40;
      const xStart = padLeft + innerPadX;
      const xEnd = axisRightX - innerPadX;
      const curveSpanW = xEnd - xStart;

      const xLeft = yieldTicks[0];
      const xRight = yieldTicks[yieldTicks.length - 1];
      const maxCurvePrice = Math.max(...points.map(p => p.price));
      const rawYMax = Math.max(maxCurvePrice * 1.12, base.refPrice * 1.15, 5);
      const yStepUnit = rawYMax <= 20 ? 2 : rawYMax <= 60 ? 5 : rawYMax <= 150 ? 10 : 25;
      const yMax = Math.ceil(rawYMax / (yStepUnit * 5)) * (yStepUnit * 5);
      const yMin = 0;

      // X 轴从高股息到低股息（左高右低），左右对称留白避免最右侧股价胶囊与右侧 Y 轴重叠
      const toX = yieldPct => xStart + ((xLeft - yieldPct) / Math.max(0.01, xLeft - xRight)) * curveSpanW;
      const toY = price => padTop + plotH - ((price - yMin) / Math.max(0.01, yMax - yMin)) * plotH;

      const curveCoords = [];
      const samples = 120;
      for (let i = 0; i <= samples; i++) {
        const yPct = xLeft - ((xLeft - xRight) * i) / samples;
        const p = val.dps / (yPct / 100);
        curveCoords.push(`${toX(yPct).toFixed(1)},${toY(p).toFixed(1)}`);
      }
      const linePath = 'M ' + curveCoords.join(' L ');
      const areaPath = `${linePath} L ${toX(xRight).toFixed(1)},${toY(0).toFixed(1)} L ${toX(xLeft).toFixed(1)},${toY(0).toFixed(1)} Z`;

      let yGridHtml = '';
      for (let i = 0; i <= 5; i++) {
        const v = (yMax / 5) * i;
        const yPos = toY(v);
        yGridHtml += `
          <line x1="${padLeft}" y1="${yPos}" x2="${axisRightX}" y2="${yPos}" stroke="${isDark ? '#1e293b' : '#e2e8f0'}" stroke-dasharray="4 4" stroke-width="1" />
          <text x="${axisRightX + 10}" y="${yPos + 4}" text-anchor="start" fill="${isDark ? '#94a3b8' : '#64748b'}" font-size="11" font-family="JetBrains Mono, monospace">${fmtFixed(v, 1)}</text>
        `;
      }

      let xGridHtml = '';
      yieldTicks.forEach((tick, idx) => {
        const xPos = toX(tick);
        const isCenter = idx === 3;
        xGridHtml += `
          <line x1="${xPos}" y1="${padTop}" x2="${xPos}" y2="${padTop + plotH}" stroke="${isDark ? '#1e293b' : '#f1f5f9'}" stroke-width="1" />
          <text x="${xPos}" y="${padTop + plotH + 20}" text-anchor="middle" fill="${isCenter ? (isDark ? '#34d399' : '#059669') : (isDark ? '#94a3b8' : '#475569')}" font-size="${isCenter ? '11.5' : '11'}" font-weight="bold" font-family="JetBrains Mono, monospace">${fmtTick(tick)}</text>
        `;
      });

      const refY = toY(base.refPrice);
      const refInRange = val.divYieldRef <= xLeft && val.divYieldRef >= xRight;
      const refX = toX(Math.min(xLeft, Math.max(xRight, val.divYieldRef)));
      const legendBg = isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
      const legendBorder = isDark ? '#334155' : '#e2e8f0';
      const legendText = isDark ? '#e2e8f0' : '#334155';
      const refLegendText = `现价标点 ¥${fmtFixed(base.refPrice, 2)} (${fmtFixed(val.divYieldRef, 2)}%)`;
      const legendW = Math.max(176, refLegendText.length * 7.6 + 26);
      const refLegendHtml = `
        <g pointer-events="none">
          <rect x="${padLeft}" y="12" width="${legendW}" height="24" rx="12" fill="${legendBg}" stroke="${legendBorder}" stroke-width="1" />
          <circle cx="${padLeft + 14}" cy="24" r="5" fill="#f59e0b" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.8" />
          <text x="${padLeft + 25}" y="28" fill="${legendText}" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace">${refLegendText}</text>
        </g>
      `;
      const refPointHtml = (base.refPrice <= yMax && refInRange)
        ? `<circle cx="${refX}" cy="${refY}" r="6.2" fill="#f59e0b" stroke="#ffffff" stroke-width="2.2" />`
        : '';

      let nodesHtml = '';
      points.forEach(pt => {
        const cx = toX(pt.yieldPct);
        const cy = toY(pt.price);
        const labelOffsetY = -11;
        const priceStr = fmtFixed(pt.price, 2);
        const pillW = Math.max(46, priceStr.length * 7.2 + 12);
        const pillX = Math.min(axisRightX - pillW - 6, Math.max(padLeft + 4, cx - pillW / 2));
        nodesHtml += `
          <g>
            <circle cx="${cx}" cy="${cy}" r="${pt.isCenter ? '5.5' : '4.5'}" fill="#059669" stroke="#ffffff" stroke-width="2" />
            <rect x="${pillX.toFixed(1)}" y="${cy + labelOffsetY - 11}" width="${pillW.toFixed(1)}" height="15" rx="4" fill="${isDark ? '#064e3b' : '#ecfdf5'}" stroke="${isDark ? '#059669' : '#a7f3d0'}" stroke-width="1" />
            <text x="${(pillX + pillW / 2).toFixed(1)}" y="${cy + labelOffsetY}" text-anchor="middle" fill="${isDark ? '#6ee7b7' : '#065f46'}" font-size="10.5" font-weight="bold" font-family="JetBrains Mono, monospace">${priceStr}</text>
          </g>
        `;
      });

      const crossLineColor = isDark ? '#38bdf8' : '#0f172a';
      const crossTagFill = isDark ? '#0284c7' : '#0f172a';
      const crossCardBg = isDark ? 'rgba(15,23,42,0.96)' : 'rgba(255,255,255,0.97)';
      const crossCardBorder = isDark ? '#334155' : '#cbd5e1';
      const crossCardText = isDark ? '#f8fafc' : '#0f172a';
      const crossCardMuted = isDark ? '#94a3b8' : '#64748b';
      const cardW = 158;
      const cardH = 38;

      container.innerHTML = `
        <svg id="dividendCurveSvg" viewBox="0 0 ${width} ${height}" class="w-full h-auto select-none">
          <defs>
            <linearGradient id="divAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#10b981" stop-opacity="0.28" />
              <stop offset="100%" stop-color="#10b981" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          ${yGridHtml}
          ${xGridHtml}
          <line x1="${axisRightX}" y1="${padTop}" x2="${axisRightX}" y2="${padTop + plotH}" stroke="${isDark ? '#475569' : '#94a3b8'}" stroke-width="1.5" />
          <line x1="${padLeft}" y1="${padTop + plotH}" x2="${axisRightX}" y2="${padTop + plotH}" stroke="${isDark ? '#475569' : '#94a3b8'}" stroke-width="1.5" />
          <text x="${width - 12}" y="${padTop + plotH / 2}" transform="rotate(90, ${width - 12}, ${padTop + plotH / 2})" text-anchor="middle" fill="${isDark ? '#cbd5e1' : '#334155'}" font-size="11" font-weight="bold">对应合理股价 (元/股)</text>
          <text x="${padLeft + plotW / 2}" y="${height - 8}" text-anchor="middle" fill="${isDark ? '#cbd5e1' : '#334155'}" font-size="11" font-weight="bold">预期股息率 X 轴（由高到低 % · 中枢 ${fmtTick(centerYield)}）</text>
          <path d="${areaPath}" fill="url(#divAreaGrad)" />
          <path d="${linePath}" fill="none" stroke="#059669" stroke-width="3" stroke-linecap="round" />
          ${nodesHtml}
          ${refPointHtml}
          ${refLegendHtml}

          <!-- 交互投影坐标层（仅保留曲线向下的纵向虚线与向右的横向虚线，小号摘要卡紧跟曲线股价卡片上方且严禁越界） -->
          <g id="divCrosshairLayer" style="display:none; pointer-events:none;">
            <line id="divCrossVLine" x1="${xStart}" y1="${padTop}" x2="${xStart}" y2="${padTop + plotH}" stroke="${crossLineColor}" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.72" />
            <line id="divCrossHLine" x1="${xStart}" y1="${padTop}" x2="${axisRightX}" y2="${padTop}" stroke="${crossLineColor}" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.72" />
            <circle id="divCrossHalo" cx="${xStart}" cy="${padTop}" r="11" fill="#10b981" opacity="0.22" />
            <circle id="divCrossDot" cx="${xStart}" cy="${padTop}" r="5.5" fill="#10b981" stroke="#ffffff" stroke-width="2.2" />

            <!-- X 轴实时读数胶囊 -->
            <rect id="divCrossXRect" x="0" y="${padTop + plotH + 4}" width="58" height="20" rx="5" fill="${crossTagFill}" />
            <text id="divCrossXText" x="0" y="${padTop + plotH + 17.5}" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="800" font-family="JetBrains Mono, monospace">0.00%</text>

            <!-- 右侧 Y 轴实时读数胶囊 -->
            <rect id="divCrossYRect" x="${axisRightX + 4}" y="0" width="64" height="20" rx="5" fill="${crossTagFill}" />
            <text id="divCrossYText" x="${axisRightX + 36}" y="0" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="800" font-family="JetBrains Mono, monospace">¥0.00</text>

            <!-- 紧贴曲线点股价胶囊上方的紧凑摘要浮窗（左右严格限定在坐标轴边界内） -->
            <g id="divCrossCard">
              <rect x="0" y="0" width="${cardW}" height="${cardH}" rx="7" fill="${crossCardBg}" stroke="${crossCardBorder}" stroke-width="1.1" />
              <text id="divCrossCardMain" x="${cardW / 2}" y="15" text-anchor="middle" fill="${crossCardText}" font-size="10" font-weight="800" font-family="JetBrains Mono, monospace"></text>
              <text id="divCrossCardMeta" x="${cardW / 2}" y="29.5" text-anchor="middle" fill="${crossCardMuted}" font-size="9.5" font-weight="600" font-family="JetBrains Mono, monospace"></text>
            </g>
          </g>

          <!-- 透明交互热区 -->
          <rect id="divHitOverlay" x="${padLeft}" y="${padTop}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair;" />
        </svg>
      `;

      const svgEl = container.querySelector('#dividendCurveSvg');
      const hitOverlay = container.querySelector('#divHitOverlay');
      const crossLayer = container.querySelector('#divCrosshairLayer');
      if (svgEl && hitOverlay && crossLayer) {
        const vLine = container.querySelector('#divCrossVLine');
        const hLine = container.querySelector('#divCrossHLine');
        const halo = container.querySelector('#divCrossHalo');
        const dot = container.querySelector('#divCrossDot');
        const xRect = container.querySelector('#divCrossXRect');
        const xText = container.querySelector('#divCrossXText');
        const yRect = container.querySelector('#divCrossYRect');
        const yText = container.querySelector('#divCrossYText');
        const card = container.querySelector('#divCrossCard');
        const cardMain = container.querySelector('#divCrossCardMain');
        const cardMeta = container.querySelector('#divCrossCardMeta');

        const updateCrosshair = clientX => {
          const rect = svgEl.getBoundingClientRect();
          if (!rect.width) return;
          const svgX = ((clientX - rect.left) / rect.width) * width;
          const cx = Math.max(xStart, Math.min(xEnd, svgX));
          const ratio = (cx - xStart) / curveSpanW;
          const yPct = xLeft - ratio * (xLeft - xRight);
          const curvePrice = val.dps / (yPct / 100);
          const cy = Math.max(padTop, Math.min(padTop + plotH, toY(curvePrice)));
          const impliedPe = val.eps > 0 ? curvePrice / val.eps : 0;
          const diffPct = base.refPrice > 0 ? ((curvePrice - base.refPrice) / base.refPrice) * 100 : 0;

          // 仅保留曲线下方（到 X 轴）和曲线右方（到右侧 Y 轴）的直角投影虚线
          vLine.setAttribute('x1', cx.toFixed(1));
          vLine.setAttribute('y1', cy.toFixed(1));
          vLine.setAttribute('x2', cx.toFixed(1));
          vLine.setAttribute('y2', (padTop + plotH).toFixed(1));

          hLine.setAttribute('x1', cx.toFixed(1));
          hLine.setAttribute('y1', cy.toFixed(1));
          hLine.setAttribute('x2', axisRightX.toFixed(1));
          hLine.setAttribute('y2', cy.toFixed(1));

          halo.setAttribute('cx', cx.toFixed(1));
          halo.setAttribute('cy', cy.toFixed(1));
          dot.setAttribute('cx', cx.toFixed(1));
          dot.setAttribute('cy', cy.toFixed(1));

          const xTagW = 58;
          const xTagX = Math.max(padLeft, Math.min(axisRightX - xTagW, cx - xTagW / 2));
          xRect.setAttribute('x', xTagX.toFixed(1));
          xText.setAttribute('x', (xTagX + xTagW / 2).toFixed(1));
          xText.textContent = `${fmtFixed(yPct, 2)}%`;

          const yTagY = Math.max(padTop - 4, Math.min(padTop + plotH - 16, cy - 10));
          yRect.setAttribute('y', yTagY.toFixed(1));
          yText.setAttribute('y', (yTagY + 13.5).toFixed(1));
          yText.textContent = `¥${fmtFixed(curvePrice, 2)}`;

          // 紧贴节点上方股价小方框（cy - 22）之上 6px 显示，且水平严格锁定在 [padLeft, axisRightX] 内不越界
          const cardX = Math.max(padLeft, Math.min(axisRightX - cardW, cx - cardW / 2));
          const cardY = Math.max(4, cy - 28 - cardH);
          card.setAttribute('transform', `translate(${cardX.toFixed(1)}, ${cardY.toFixed(1)})`);
          cardMain.textContent = `股息 ${fmtFixed(yPct, 2)}% · ¥${fmtFixed(curvePrice, 2)}`;
          cardMeta.textContent = `较现价 ${diffPct >= 0 ? '+' : ''}${fmtFixed(diffPct, 1)}% · PE ${fmtFixed(impliedPe, 1)}x`;

          crossLayer.style.display = '';
        };

        hitOverlay.addEventListener('mousemove', e => updateCrosshair(e.clientX));
        hitOverlay.addEventListener('mouseenter', e => updateCrosshair(e.clientX));
        hitOverlay.addEventListener('mouseleave', () => {
          crossLayer.style.display = 'none';
        });
      }
    }

    function renderWaterfall(earnings) {
      const rightBadgeEl = document.getElementById('waterfallRightBadge');
      if (rightBadgeEl && earnings.waterfallRightBadge !== undefined) {
        rightBadgeEl.textContent = earnings.waterfallRightBadge;
      }

      const stepSection = document.getElementById('stepCardsSection');
      const stepGrid = document.getElementById('stepCardsGrid');
      const steps = earnings.stepCards || [];
      if (stepSection && stepGrid) {
        stepSection.classList.toggle('hidden', steps.length === 0);
        stepGrid.innerHTML = steps.map(s => {
          const isHighlight = s.highlight;
          const cardCls = isHighlight
            ? 'p-3.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70'
            : 'p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70';
          const titleCls = isHighlight ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400';
          const valCls = s.valCls || (isHighlight ? 'text-blue-700 dark:text-blue-300' : 'text-slate-900 dark:text-white');
          const subCls = s.subCls || (isHighlight ? 'text-blue-600/80 dark:text-blue-400' : 'text-slate-400');
          return `
            <div class="${cardCls}">
              <div class="text-[11px] font-semibold ${titleCls}">${escapeHtml(s.title)}</div>
              <div class="text-base sm:text-lg font-extrabold font-mono ${valCls} mt-1">${escapeHtml(s.value)}</div>
              <div class="text-[11px] font-mono ${subCls} mt-0.5">${escapeHtml(s.sub || '')}</div>
            </div>
          `;
        }).join('');
      }

      const rows = earnings.waterfallRows || [];
      const maxScale = Math.max(Number(earnings.waterfallMaxScale) || 1, 1);
      const container = document.getElementById('waterfallContainer');
      container.innerHTML = rows.map(row => {
        const leftPct = Math.min(100, Math.max(0, (row.start / maxScale) * 100));
        const widthPct = Math.min(100 - leftPct, Math.max(row.width > 0 ? 0.8 : 0, (row.width / maxScale) * 100));

        let barColor = 'bg-blue-600';
        let textColor = 'text-slate-800 dark:text-slate-200';
        let rowBg = '';
        if (row.type === 'gas' || row.type === 'cyan') {
          barColor = 'bg-cyan-500';
          textColor = 'text-cyan-600 dark:text-cyan-400';
        } else if (row.type === 'minus') {
          barColor = 'bg-rose-500';
          textColor = 'text-rose-600 dark:text-rose-400';
        } else if (row.type === 'plus') {
          barColor = 'bg-emerald-500';
          textColor = 'text-emerald-600 dark:text-emerald-400';
        } else if (row.type === 'final') {
          barColor = 'bg-gradient-to-r from-emerald-500 to-teal-500';
          textColor = 'text-emerald-600 dark:text-emerald-400 font-extrabold';
          rowBg = 'bg-emerald-50/60 dark:bg-emerald-950/25 rounded-xl px-2.5 py-1.5 -mx-2.5';
        }

        return `
          <div class="grid grid-cols-12 items-center gap-2 sm:gap-4 ${rowBg}">
            <div class="col-span-5 sm:col-span-4 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 truncate" title="${escapeHtml(row.label)}">
              ${escapeHtml(row.label)}
            </div>
            <div class="col-span-4 sm:col-span-6 h-5 bg-slate-100 dark:bg-slate-800 rounded-md relative overflow-hidden">
              <div class="h-full ${barColor} rounded-md transition-all duration-300" style="margin-left: ${leftPct.toFixed(2)}%; width: ${widthPct.toFixed(2)}%;"></div>
            </div>
            <div class="col-span-3 sm:col-span-2 text-right font-mono text-xs sm:text-sm font-bold ${textColor}">
              ${escapeHtml(row.valText)}
            </div>
          </div>
        `;
      }).join('');
    }

    function renderPeTable(base, val) {
      document.getElementById('tableEpsBadge').textContent = fmtFixed(val.eps, 2) + ' 元';
      document.getElementById('tableRefPriceBadge').textContent = fmtFixed(base.refPrice, 2) + ' 元';

      const peLevels = (Array.isArray(config.peValuationBands) && config.peValuationBands.length > 0)
        ? config.peValuationBands
        : DEFAULT_PE_BANDS;
      const capFmt = config.marketCapInt ? fmtInt : (v => fmtFixed(v, 1));

      const tbody = document.getElementById('peTableBody');
      tbody.innerHTML = peLevels.map(item => {
        const cap = val.netProfit * item.pe;
        const price = base.totalShares > 0 ? cap / base.totalShares : 0;
        const yieldAtTarget = price > 0 ? (val.dps / price) * 100 : 0;
        const upside = base.refPrice > 0 ? ((price - base.refPrice) / base.refPrice) * 100 : 0;
        const isCurrent = Math.abs(base.targetPe - item.pe) < 0.01;

        const rowClass = isCurrent
          ? 'bg-blue-50/90 dark:bg-blue-950/40 border-l-4 border-l-blue-600 cursor-pointer transition-colors'
          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors';
        const upsideClass = upside >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
        const badgeHtml = isCurrent
          ? '<span class="ml-2 inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-600 text-white">当前选中</span>'
          : '';

        return `
          <tr data-pe-row="${item.pe}" class="${rowClass}">
            <td class="py-3.5 px-4 sm:px-6 font-mono font-bold ${isCurrent ? 'text-blue-700 dark:text-blue-300' : 'text-slate-800 dark:text-slate-200'}">
              ${fmtFixed(item.pe, 1)}x${badgeHtml}
            </td>
            <td class="py-3.5 px-4 text-right font-mono text-slate-600 dark:text-slate-400">${fmtFixed(val.eps, 2)} 元</td>
            <td class="py-3.5 px-4 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">${capFmt(cap)} 亿</td>
            <td class="py-3.5 px-4 text-right font-mono font-extrabold ${isCurrent ? 'text-blue-700 dark:text-blue-300 text-base' : 'text-slate-900 dark:text-white'}">${fmtFixed(price, 2)} 元</td>
            <td class="py-3.5 px-4 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">${fmtFixed(yieldAtTarget, 2)}%</td>
            <td class="py-3.5 px-4 text-right font-mono font-bold ${upsideClass}">${upside >= 0 ? '+' : ''}${fmtFixed(upside, 1)}%</td>
            <td class="py-3.5 px-4 sm:px-6 text-xs sm:text-sm ${isCurrent ? 'font-semibold text-blue-800 dark:text-blue-200' : 'text-slate-500 dark:text-slate-400'}">${escapeHtml(item.desc)}</td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('[data-pe-row]').forEach(tr => {
        tr.onclick = () => selectTargetPe(Number(tr.dataset.peRow));
      });
    }

    function renderSensitivityMatrix(base, earnings) {
      const mCfg = config.sensitivityMatrix;
      if (!mCfg) return;
      const table = document.getElementById('sensitivityMatrixTable');
      if (!table) return;

      const basePeList = mCfg.peCols || [5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0];
      const peSet = new Set(basePeList);
      peSet.add(Number(base.targetPe.toFixed(1)));
      const peCols = Array.from(peSet).sort((a, b) => a - b);

      const curRowVal = typeof mCfg.getCurrentRowValue === 'function' ? mCfg.getCurrentRowValue(base, earnings) : null;
      const rowTol = mCfg.rowMatchTolerance !== undefined ? mCfg.rowMatchTolerance : 0.01;
      const rowValues = mCfg.getRows(base, earnings, curRowVal);
      const isDark = document.documentElement.classList.contains('dark');
      const fmtProfit = mCfg.formatProfit || (v => `${fmtFixed(v, 1)}亿`);

      let theadHtml = `
        <thead>
          <tr class="bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">
            <th class="py-3 px-3 sm:px-4 text-left sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700 min-w-[125px]">
              ${escapeHtml(mCfg.rowAxisLabel || '核心变量 \\ PE倍数')}
            </th>
      `;
      peCols.forEach(pe => {
        const isSelectedPe = Math.abs(pe - base.targetPe) < 0.01;
        theadHtml += `<th class="py-3 px-2.5 font-mono min-w-[86px] ${isSelectedPe ? 'bg-blue-600 text-white' : ''}">${fmtFixed(pe, 1)}x</th>`;
      });
      theadHtml += '</tr></thead>';

      let tbodyHtml = '<tbody class="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">';
      rowValues.forEach((rowVal, rIdx) => {
        const isSelectedRow = curRowVal !== null && Math.abs(rowVal - curRowVal) <= rowTol;
        const rowHeaderBg = isSelectedRow
          ? 'bg-blue-600 text-white font-extrabold'
          : 'bg-slate-50/95 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 font-bold';
        const rowLabel = mCfg.formatRowHeader ? mCfg.formatRowHeader(rowVal) : String(rowVal);

        tbodyHtml += `
          <tr>
            <td class="py-2.5 px-3 sm:px-4 text-left font-mono sticky left-0 z-10 border-r border-slate-200 dark:border-slate-700 ${rowHeaderBg}">
              ${escapeHtml(rowLabel)}
            </td>
        `;

        peCols.forEach(pe => {
          const cellProfit = mCfg.evalNetProfit(base, rowVal);
          const cellPrice = base.totalShares > 0 ? (cellProfit * pe) / base.totalShares : 0;
          const upsideRatio = base.refPrice > 0 ? (cellPrice - base.refPrice) / base.refPrice : 0;
          const isIntersection = isSelectedRow && Math.abs(pe - base.targetPe) < 0.01;

          let cellStyle = '';
          let priceTextClass = 'text-slate-900 dark:text-white';
          let profitTextClass = 'text-slate-500 dark:text-slate-400';

          if (isIntersection) {
            cellStyle = 'background-color: #2563eb;';
            priceTextClass = 'text-white';
            profitTextClass = 'text-blue-100';
          } else if (upsideRatio >= 0) {
            const alpha = Math.min(0.42, 0.06 + upsideRatio * 0.28);
            cellStyle = isDark
              ? `background-color: rgba(16, 185, 129, ${alpha.toFixed(3)});`
              : `background-color: rgba(16, 185, 129, ${(alpha * 0.85).toFixed(3)});`;
            priceTextClass = isDark ? 'text-emerald-200' : 'text-emerald-950';
            profitTextClass = isDark ? 'text-emerald-300/80' : 'text-emerald-800/80';
          } else {
            const alpha = Math.min(0.42, 0.06 + Math.abs(upsideRatio) * 0.45);
            cellStyle = isDark
              ? `background-color: rgba(244, 63, 94, ${alpha.toFixed(3)});`
              : `background-color: rgba(244, 63, 94, ${(alpha * 0.85).toFixed(3)});`;
            priceTextClass = isDark ? 'text-rose-200' : 'text-rose-950';
            profitTextClass = isDark ? 'text-rose-300/80' : 'text-rose-800/80';
          }

          const ringClass = isIntersection ? 'ring-2 ring-inset ring-white shadow-inner' : 'hover:opacity-85';
          tbodyHtml += `
            <td data-m-row="${rIdx}" data-m-pe="${pe}" style="${cellStyle}" class="py-2 px-2 font-mono cursor-pointer transition-all ${ringClass}" title="点击切换至 ${escapeHtml(rowLabel)} · ${fmtFixed(pe, 1)}x PE">
              <div class="text-xs sm:text-sm font-extrabold leading-tight ${priceTextClass}">${fmtFixed(cellPrice, 2)}</div>
              <div class="text-[11px] leading-tight mt-0.5 ${profitTextClass}">${escapeHtml(fmtProfit(cellProfit))}</div>
            </td>
          `;
        });
        tbodyHtml += '</tr>';
      });
      tbodyHtml += '</tbody>';
      table.innerHTML = theadHtml + tbodyHtml;

      table.querySelectorAll('[data-m-row]').forEach(td => {
        td.onclick = () => {
          const rowVal = rowValues[Number(td.dataset.mRow)];
          const pe = Number(td.dataset.mPe);
          setBaseParams({ targetPe: pe });
          if (typeof mCfg.onSelectCell === 'function') {
            mCfg.onSelectCell(rowVal, pe, api);
          }
          recalculate();
          const label = mCfg.formatRowHeader ? mCfg.formatRowHeader(rowVal) : String(rowVal);
          showToast(`已切换至：${label} · ${fmtFixed(pe, 1)}x PE`);
        };
      });
    }

    function selectTargetPe(pe) {
      setBaseParams({ targetPe: pe });
      recalculate();
    }

    // 4. 数字滚轮选数器（FLIP 动画）
    const drumBackdrop = document.getElementById('drumBackdrop');
    const drumDialog = document.getElementById('drumDialog');
    const drumTitleEl = document.getElementById('drumTitle');
    const drumUnitTagEl = document.getElementById('drumUnitTag');
    const drumDescEl = document.getElementById('drumDesc');
    const drumColsEl = document.getElementById('drumCols');
    const drumSignBtn = document.getElementById('drumSignBtn');
    const drumDirectInput = document.getElementById('drumDirectInput');
    const drumDirectUnit = document.getElementById('drumDirectUnit');
    const drumWaccFormulaBox = document.getElementById('drumWaccFormulaBox');

    const subDrumBackdrop = document.getElementById('subDrumBackdrop');
    const subDrumDialog = document.getElementById('subDrumDialog');
    const subDrumTitleEl = document.getElementById('subDrumTitle');
    const subDrumUnitTagEl = document.getElementById('subDrumUnitTag');
    const subDrumDescEl = document.getElementById('subDrumDesc');
    const subDrumColsEl = document.getElementById('subDrumCols');
    const subDrumSignBtn = document.getElementById('subDrumSignBtn');
    const subDrumDirectInput = document.getElementById('subDrumDirectInput');
    const subDrumDirectUnit = document.getElementById('subDrumDirectUnit');

    const WACC_SUB_SPECS = {
      waccRf:   { label: '无风险 Rf',   unit: '%',  step: 0.1,  min: 0,   max: 20,    dec: 2, intDigits: 2, decDigits: 2, allowNeg: false, tone: 'blue' },
      waccBeta: { label: 'Beta β',     unit: '',   step: 0.05, min: 0.1, max: 3.5,   dec: 2, intDigits: 1, decDigits: 2, allowNeg: false, tone: 'indigo' },
      waccErp:  { label: '风险溢价 ERP', unit: '%',  step: 0.1,  min: 0,   max: 20,    dec: 2, intDigits: 2, decDigits: 2, allowNeg: false, tone: 'indigo' },
      waccSrp:  { label: '特定风险溢价', unit: '%',  step: 0.1,  min: 0,   max: 20,    dec: 2, intDigits: 2, decDigits: 2, allowNeg: false, tone: 'indigo' },
      waccDebt: { label: '有息负债 D',   unit: '亿', step: 0.1,  min: 0,   max: 50000, dec: 2, intDigits: 5, decDigits: 2, allowNeg: false, tone: 'slate' },
      waccKd:   { label: '债务成本 Kd',  unit: '%',  step: 0.1,  min: 0,   max: 25,    dec: 2, intDigits: 2, decDigits: 2, allowNeg: false, tone: 'amber' },
      waccTax:  { label: '所得税率 T',   unit: '%',  step: 1,    min: 0,   max: 60,    dec: 1, intDigits: 2, decDigits: 1, allowNeg: false, tone: 'emerald' }
    };

    function computeWaccBreakdown(draft) {
      const base = getBaseParams();
      const equityVal = Math.max(0, base.refPrice * base.totalShares);
      const debtVal = Math.max(0, Number(draft.waccDebt) || 0);
      const totalCap = equityVal + debtVal;
      const we = totalCap > 0 ? equityVal / totalCap : 1;
      const wd = totalCap > 0 ? debtVal / totalCap : 0;
      const rf = Number(draft.waccRf) || 0;
      const beta = Number(draft.waccBeta) || 0;
      const erp = Number(draft.waccErp) || 0;
      const srp = Number(draft.waccSrp) || 0;
      const kd = Number(draft.waccKd) || 0;
      const tax = Math.min(100, Math.max(0, Number(draft.waccTax) || 0));
      const ke = rf + beta * erp + srp;
      const kdAfter = kd * (1 - tax / 100);
      const rawWacc = we * ke + wd * kdAfter;
      const wacc = Number(Math.max(0.5, Math.min(99.99, rawWacc)).toFixed(2));
      return { equityVal, debtVal, totalCap, we, wd, ke, kdAfter, wacc };
    }

    function fmtWaccSub(val, dec) {
      return Number(val || 0).toFixed(dec).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    }

    function waccSubChipHtml(subKey, val) {
      const s = WACC_SUB_SPECS[subKey];
      const formatted = fmtWaccSub(val, s.dec);
      return `
        <span class="var-chip wacc-sub-chip tone-${s.tone}" data-wsub="${subKey}" data-step="${s.step}" title="悬停滚轮微调 / 点击弹出滚轮选数器">
          <span class="var-lbl">${s.label}</span>
          <span class="var-val-wrap font-mono">
            <span class="var-val">${formatted}</span>
            ${s.unit ? `<span class="var-unit">${s.unit}</span>` : ''}
          </span>
        </span>
      `;
    }

    function syncDrumDigitsFromValue(val) {
      if (!drumCtx) return;
      const { sign, digits } = valueToDigits(val, drumCtx.cfg);
      drumCtx.sign = sign;
      drumCtx.digits = digits;
      renderDrumColumns();
    }

    function updateWaccSubDraft(subKey, nextVal) {
      if (!drumCtx || !drumCtx.waccDraft || !isFinite(nextVal)) return;
      const s = WACC_SUB_SPECS[subKey];
      if (!s) return;
      const clamped = Math.min(s.max, Math.max(s.min, nextVal));
      drumCtx.waccDraft[subKey] = Number(clamped.toFixed(s.dec));
      const nextCalc = computeWaccBreakdown(drumCtx.waccDraft);
      syncDrumDigitsFromValue(nextCalc.wacc);
      renderWaccFormulaPanel();
    }

    function stepSubDrumDigit(idx, delta) {
      if (!subDrumCtx) return;
      const { cfg, digits } = subDrumCtx;
      const totalDigits = digits.length;
      const maxUnits = Math.pow(10, totalDigits) - 1;
      let curUnits = 0;
      for (let i = 0; i < totalDigits; i++) {
        curUnits = curUnits * 10 + digits[i];
      }
      const placeUnit = Math.pow(10, totalDigits - 1 - idx);
      let nextUnits = curUnits + delta * placeUnit;
      if (nextUnits < 0) {
        if (cfg.allowNeg) {
          subDrumCtx.sign *= -1;
          nextUnits = Math.min(maxUnits, -nextUnits);
        } else {
          nextUnits = 0;
        }
      } else if (nextUnits > maxUnits) {
        nextUnits = maxUnits;
      }
      const nextStr = String(nextUnits).padStart(totalDigits, '0');
      subDrumCtx.digits = [...nextStr].map(Number);
      if (nextUnits === 0 && !cfg.allowNeg) subDrumCtx.sign = 1;
      renderSubDrumColumns();
    }

    function renderSubDrumColumns() {
      if (!subDrumCtx) return;
      const { cfg, digits, sign } = subDrumCtx;
      subDrumSignBtn.classList.toggle('hidden', !cfg.allowNeg);
      subDrumSignBtn.textContent = sign < 0 ? '−' : '+';
      let html = '';
      digits.forEach((d, idx) => {
        const isInt = idx < cfg.intDigits;
        const lbl = isInt ? (PLACE_LABELS_INT[cfg.intDigits - 1 - idx] || '') : (PLACE_LABELS_DEC[idx - cfg.intDigits] || '');
        const topVal = (d + 1) % 10;
        const botVal = (d + 9) % 10;
        if (cfg.decDigits > 0 && idx === cfg.intDigits) html += '<span class="drum-dot">.</span>';
        html += `
          <div class="drum-col" data-sdcol="${idx}">
            <span class="drum-col-lbl">${lbl}</span>
            <button type="button" class="drum-arrow" data-sdarrow="${idx}" data-dir="1" aria-label="加一">▲</button>
            <div class="drum-wheel font-mono" data-sdwheel="${idx}">
              <div class="drum-slot adj" data-sdstep="${idx}" data-dir="1">${topVal}</div>
              <div class="drum-slot cur">${d}</div>
              <div class="drum-slot adj" data-sdstep="${idx}" data-dir="-1">${botVal}</div>
            </div>
            <button type="button" class="drum-arrow" data-sdarrow="${idx}" data-dir="-1" aria-label="减一">▼</button>
          </div>
        `;
      });
      subDrumColsEl.innerHTML = html;
      const curVal = digitsToValue(sign, digits, cfg);
      if (document.activeElement !== subDrumDirectInput) subDrumDirectInput.value = curVal;

      subDrumColsEl.querySelectorAll('[data-sdwheel]').forEach(w => {
        w.addEventListener('wheel', e => {
          e.preventDefault();
          e.stopPropagation();
          const idx = Number(w.dataset.sdwheel);
          const dir = e.deltaY < 0 ? 1 : -1;
          stepSubDrumDigit(idx, dir);
        }, { passive: false });
      });
      subDrumColsEl.querySelectorAll('[data-sdarrow]').forEach(b => {
        b.onclick = () => stepSubDrumDigit(Number(b.dataset.sdarrow), Number(b.dataset.dir));
      });
      subDrumColsEl.querySelectorAll('[data-sdstep]').forEach(s => {
        s.onclick = () => stepSubDrumDigit(Number(s.dataset.sdstep), Number(s.dataset.dir));
      });
    }

    function openSubDrumPicker(chipEl, subKey) {
      if (!drumCtx || !drumCtx.waccDraft) return;
      const spec = WACC_SUB_SPECS[subKey];
      if (!spec) return;
      const cfg = { intDigits: spec.intDigits, decDigits: spec.decDigits, allowNeg: spec.allowNeg };
      const originRect = chipEl.getBoundingClientRect();
      const { sign, digits } = valueToDigits(drumCtx.waccDraft[subKey], cfg);
      subDrumCtx = { subKey, spec, cfg, sign, digits, originRect };
      subDrumTitleEl.textContent = spec.label;
      subDrumUnitTagEl.textContent = spec.unit || '数值';
      subDrumDirectUnit.textContent = spec.unit || '';
      subDrumDescEl.textContent = `共 ${cfg.intDigits} 位整数${cfg.decDigits ? ` + ${cfg.decDigits} 位小数` : ''}，每列 0–9 可滚轮滑动或下方直接键盘输入`;
      renderSubDrumColumns();
      subDrumBackdrop.classList.add('open');
      subDrumDialog.style.transition = 'none';
      const targetRect = subDrumDialog.getBoundingClientRect();
      const dx = (originRect.left + originRect.width / 2) - (targetRect.left + targetRect.width / 2);
      const dy = (originRect.top + originRect.height / 2) - (targetRect.top + targetRect.height / 2);
      const scale = Math.max(0.18, Math.min(0.45, originRect.width / Math.max(1, targetRect.width)));
      subDrumDialog.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      subDrumDialog.style.opacity = '0.2';
      subDrumDialog.getBoundingClientRect();
      subDrumDialog.style.transition = '';
      subDrumBackdrop.classList.add('visible');
      subDrumDialog.style.transform = 'translate3d(0, 0, 0) scale(1)';
      subDrumDialog.style.opacity = '1';
    }

    function closeSubDrumPicker(commit = false) {
      if (!subDrumCtx) return;
      const ctx = subDrumCtx;
      subDrumCtx = null;
      if (commit) {
        const directParsed = parseFloat(subDrumDirectInput.value);
        const finalVal = !isNaN(directParsed) ? directParsed : digitsToValue(ctx.sign, ctx.digits, ctx.cfg);
        updateWaccSubDraft(ctx.subKey, finalVal);
      }
      const targetRect = subDrumDialog.getBoundingClientRect();
      const latestChip = drumWaccFormulaBox && drumWaccFormulaBox.querySelector(`[data-wsub="${ctx.subKey}"]`);
      const rect = latestChip ? latestChip.getBoundingClientRect() : ctx.originRect;
      const dx = (rect.left + rect.width / 2) - (targetRect.left + targetRect.width / 2);
      const dy = (rect.top + rect.height / 2) - (targetRect.top + targetRect.height / 2);
      const scale = Math.max(0.16, Math.min(0.4, rect.width / Math.max(1, targetRect.width)));
      subDrumBackdrop.classList.remove('visible');
      subDrumDialog.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      subDrumDialog.style.opacity = '0';
      setTimeout(() => {
        if (!subDrumCtx) {
          subDrumBackdrop.classList.remove('open');
          subDrumDialog.style.transform = '';
          subDrumDialog.style.opacity = '';
        }
      }, 240);
    }

    subDrumSignBtn.onclick = () => { if (!subDrumCtx) return; subDrumCtx.sign *= -1; renderSubDrumColumns(); };
    subDrumDirectInput.addEventListener('input', () => {
      if (!subDrumCtx) return;
      const parsed = parseFloat(subDrumDirectInput.value);
      if (isNaN(parsed)) return;
      const { sign, digits } = valueToDigits(parsed, subDrumCtx.cfg);
      subDrumCtx.sign = sign;
      subDrumCtx.digits = digits;
      renderSubDrumColumns();
    });
    subDrumDirectInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); closeSubDrumPicker(true); }
    });
    document.getElementById('subDrumConfirmBtn').onclick = () => closeSubDrumPicker(true);
    document.getElementById('subDrumCancelBtn').onclick = () => closeSubDrumPicker(false);
    document.getElementById('subDrumCloseBtn').onclick = () => closeSubDrumPicker(false);
    subDrumBackdrop.addEventListener('click', e => { if (e.target === subDrumBackdrop) closeSubDrumPicker(false); });

    function renderWaccFormulaPanel() {
      if (!drumWaccFormulaBox) return;
      if (!drumCtx || drumCtx.key !== 'wacc' || !drumCtx.waccDraft) {
        drumWaccFormulaBox.classList.add('hidden');
        drumWaccFormulaBox.innerHTML = '';
        return;
      }
      drumWaccFormulaBox.classList.remove('hidden');
      const d = drumCtx.waccDraft;
      const calc = computeWaccBreakdown(d);
      const curDrumVal = digitsToValue(drumCtx.sign, drumCtx.digits, drumCtx.cfg);
      const isSynced = Math.abs(curDrumVal - calc.wacc) < 0.015;
      const isDark = document.documentElement.classList.contains('dark');

      const roChip = (lbl, txt) => `
        <span class="inline-flex flex-col items-center px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/80 align-middle">
          <span class="text-[9.5px] text-slate-500 dark:text-slate-400 font-semibold leading-tight">${lbl}</span>
          <span class="font-mono text-[12px] font-bold text-slate-800 dark:text-slate-100 leading-tight mt-0.5">${txt}</span>
        </span>
      `;

      drumWaccFormulaBox.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-bold font-mono bg-amber-500 text-white">WACC 公式推演</span>
            <span class="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              权重：股权 <strong class="text-blue-600 dark:text-blue-400">${fmtFixed(calc.we * 100, 1)}%</strong> · 债务 <strong class="text-amber-600 dark:text-amber-400">${fmtFixed(calc.wd * 100, 1)}%</strong>
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${isSynced
              ? '<span class="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">已同步下方滚轮</span>'
              : `<button type="button" id="waccApplyCalcBtn" class="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-500 hover:bg-amber-600 text-white transition-colors cursor-pointer">回填公式值 (${fmtFixed(calc.wacc, 2)}%)</button>`}
            <button type="button" id="waccResetDraftBtn" class="text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 underline cursor-pointer">恢复默认</button>
          </div>
        </div>

        <!-- 行 1：CAPM 股权成本公式（含特定风险溢价） -->
        <div class="overflow-x-auto pb-0.5">
          <div class="math-eq text-slate-900 dark:text-white mx-auto" style="gap:6px;">
            <span class="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono">Kₑ =</span>
            ${waccSubChipHtml('waccRf', d.waccRf)}
            <span class="math-op">+</span>
            ${waccSubChipHtml('waccBeta', d.waccBeta)}
            <span class="math-op">×</span>
            ${waccSubChipHtml('waccErp', d.waccErp)}
            <span class="math-op">+</span>
            ${waccSubChipHtml('waccSrp', d.waccSrp)}
            <span class="math-op">=</span>
            <span class="px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold ${isDark ? 'bg-indigo-950/60 text-indigo-300 border border-indigo-800/60' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'}">
              ${fmtFixed(calc.ke, 2)}%
            </span>
          </div>
        </div>

        <!-- 行 2：加权平均资本成本 WACC 分式公式 -->
        <div class="overflow-x-auto pt-2.5 border-t border-amber-200/70 dark:border-slate-700/70 pb-0.5">
          <div class="math-eq text-slate-900 dark:text-white mx-auto" style="gap:6px;">
            <span class="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono">WACC =</span>
            <span class="frac">
              <span class="frac-num" style="padding:2px 6px 6px;">${roChip('股权市值 E', fmtFixed(calc.equityVal, 1) + '亿')}</span>
              <span class="frac-den" style="padding:6px 6px 2px;"><span class="font-mono text-[11px] text-slate-500 dark:text-slate-400">E+D (${fmtFixed(calc.totalCap, 1)}亿)</span></span>
            </span>
            <span class="math-op">×</span>
            ${roChip('股权成本 Kₑ', fmtFixed(calc.ke, 2) + '%')}
            <span class="math-op">+</span>
            <span class="frac">
              <span class="frac-num" style="padding:2px 6px 6px;">${waccSubChipHtml('waccDebt', d.waccDebt)}</span>
              <span class="frac-den" style="padding:6px 6px 2px;"><span class="font-mono text-[11px] text-slate-500 dark:text-slate-400">E+D (${fmtFixed(calc.totalCap, 1)}亿)</span></span>
            </span>
            <span class="math-op">×</span>
            ${waccSubChipHtml('waccKd', d.waccKd)}
            <span class="math-op">× (1 −</span>
            ${waccSubChipHtml('waccTax', d.waccTax)}
            <span class="math-op">) =</span>
            <span class="px-2.5 py-1 rounded-lg font-mono text-sm font-extrabold ${isDark ? 'bg-amber-950/70 text-amber-300 border border-amber-700/70' : 'bg-amber-100/90 text-amber-800 border border-amber-300'}">
              ${fmtFixed(calc.wacc, 2)}%
            </span>
          </div>
        </div>
        <div class="text-[11px] text-slate-400 dark:text-slate-500 text-center">
          股权市值 E 自动联动顶部现价 × 总股本；上方所有子芯片均支持悬停滚轮微调或点击弹出统一数字滚轮选数器
        </div>
      `;

      const applyCalcBtn = drumWaccFormulaBox.querySelector('#waccApplyCalcBtn');
      if (applyCalcBtn) {
        applyCalcBtn.onclick = () => {
          syncDrumDigitsFromValue(calc.wacc);
          renderWaccFormulaPanel();
        };
      }
      const resetDraftBtn = drumWaccFormulaBox.querySelector('#waccResetDraftBtn');
      if (resetDraftBtn) {
        resetDraftBtn.onclick = () => {
          drumCtx.waccDraft = {
            waccRf: dcfDefaults.waccRf,
            waccBeta: dcfDefaults.waccBeta,
            waccErp: dcfDefaults.waccErp,
            waccSrp: dcfDefaults.waccSrp,
            waccKd: dcfDefaults.waccKd,
            waccTax: dcfDefaults.waccTax,
            waccDebt: dcfDefaults.waccDebt
          };
          const nextCalc = computeWaccBreakdown(drumCtx.waccDraft);
          syncDrumDigitsFromValue(nextCalc.wacc);
          renderWaccFormulaPanel();
        };
      }

      drumWaccFormulaBox.querySelectorAll('[data-wsub]').forEach(chip => {
        const subKey = chip.dataset.wsub;
        const step = Number(chip.dataset.step);
        chip.addEventListener('wheel', e => {
          e.preventDefault();
          e.stopPropagation();
          const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
          if (!rawDelta) return;
          const dir = rawDelta < 0 ? 1 : -1;
          const mult = e.shiftKey ? 5 : 1;
          updateWaccSubDraft(subKey, Number(drumCtx.waccDraft[subKey]) + dir * step * mult);
        }, { passive: false });

        chip.addEventListener('click', e => {
          e.stopPropagation();
          openSubDrumPicker(chip, subKey);
        });
      });
    }

    function valueToDigits(val, cfg) {
      const sign = (cfg.allowNeg && val < 0) ? -1 : 1;
      const abs = Math.abs(Number(val) || 0);
      const maxAbs = Math.pow(10, cfg.intDigits) - Math.pow(10, -cfg.decDigits);
      const fixed = Math.min(maxAbs, abs).toFixed(cfg.decDigits);
      const [intRaw, decRaw = ''] = fixed.split('.');
      const intPart = intRaw.padStart(cfg.intDigits, '0').slice(-cfg.intDigits);
      const decPart = decRaw.padEnd(cfg.decDigits, '0').slice(0, cfg.decDigits);
      return { sign, digits: [...intPart, ...decPart].map(Number) };
    }

    function digitsToValue(sign, digits, cfg) {
      const intStr = digits.slice(0, cfg.intDigits).join('');
      const decStr = cfg.decDigits > 0 ? '.' + digits.slice(cfg.intDigits).join('') : '';
      return Number((parseFloat(intStr + decStr) * sign).toFixed(cfg.decDigits));
    }

    function stepDrumDigit(idx, delta) {
      if (!drumCtx) return;
      const { cfg, digits } = drumCtx;
      const totalDigits = digits.length;
      const maxUnits = Math.pow(10, totalDigits) - 1;
      let curUnits = 0;
      for (let i = 0; i < totalDigits; i++) {
        curUnits = curUnits * 10 + digits[i];
      }
      const placeUnit = Math.pow(10, totalDigits - 1 - idx);
      let nextUnits = curUnits + delta * placeUnit;

      if (nextUnits < 0) {
        if (cfg.allowNeg) {
          drumCtx.sign *= -1;
          nextUnits = Math.min(maxUnits, -nextUnits);
        } else {
          nextUnits = 0;
        }
      } else if (nextUnits > maxUnits) {
        nextUnits = maxUnits;
      }

      const nextStr = String(nextUnits).padStart(totalDigits, '0');
      drumCtx.digits = [...nextStr].map(Number);
      if (nextUnits === 0 && !cfg.allowNeg) drumCtx.sign = 1;
      renderDrumColumns();
      if (drumCtx.key === 'wacc') renderWaccFormulaPanel();
    }

    function renderDrumColumns() {
      if (!drumCtx) return;
      const { cfg, digits, sign } = drumCtx;
      drumSignBtn.classList.toggle('hidden', !cfg.allowNeg);
      drumSignBtn.textContent = sign < 0 ? '−' : '+';
      let html = '';
      digits.forEach((d, idx) => {
        const isInt = idx < cfg.intDigits;
        const lbl = isInt ? (PLACE_LABELS_INT[cfg.intDigits - 1 - idx] || '') : (PLACE_LABELS_DEC[idx - cfg.intDigits] || '');
        // 上大下小排布：上方为 d+1，中间为 d，下方为 d-1（与外部芯片悬停滚轮“上大下小”完全一致）
        const topVal = (d + 1) % 10;
        const botVal = (d + 9) % 10;
        if (cfg.decDigits > 0 && idx === cfg.intDigits) html += '<span class="drum-dot">.</span>';
        html += `
          <div class="drum-col" data-dcol="${idx}">
            <span class="drum-col-lbl">${lbl}</span>
            <button type="button" class="drum-arrow" data-darrow="${idx}" data-dir="1" aria-label="加一">▲</button>
            <div class="drum-wheel font-mono" data-dwheel="${idx}">
              <div class="drum-slot adj" data-dstep="${idx}" data-dir="1">${topVal}</div>
              <div class="drum-slot cur">${d}</div>
              <div class="drum-slot adj" data-dstep="${idx}" data-dir="-1">${botVal}</div>
            </div>
            <button type="button" class="drum-arrow" data-darrow="${idx}" data-dir="-1" aria-label="减一">▼</button>
          </div>
        `;
      });
      drumColsEl.innerHTML = html;
      const curVal = digitsToValue(sign, digits, cfg);
      if (document.activeElement !== drumDirectInput) drumDirectInput.value = curVal;

      drumColsEl.querySelectorAll('[data-dwheel]').forEach(w => {
        w.addEventListener('wheel', e => {
          e.preventDefault();
          const idx = Number(w.dataset.dwheel);
          // 鼠标滚轮向上拨（deltaY < 0）→ 数值变大（+1 并自动进位）；向下拨（deltaY > 0）→ 数值变小（-1 并自动借位）
          const dir = e.deltaY < 0 ? 1 : -1;
          stepDrumDigit(idx, dir);
        }, { passive: false });
      });
      drumColsEl.querySelectorAll('[data-darrow]').forEach(b => {
        b.onclick = () => {
          stepDrumDigit(Number(b.dataset.darrow), Number(b.dataset.dir));
        };
      });
      drumColsEl.querySelectorAll('[data-dstep]').forEach(s => {
        s.onclick = () => {
          stepDrumDigit(Number(s.dataset.dstep), Number(s.dataset.dir));
        };
      });
    }

    function openDrumPicker(chipEl, key, label, unit, scopeSelector = '') {
      const cfg = VAR_CONFIG[key] || { intDigits: 5, decDigits: 2, allowNeg: false };
      const originRect = chipEl.getBoundingClientRect();
      const { sign, digits } = valueToDigits(getFormulaVarValue(key), cfg);
      const isWacc = key === 'wacc';
      const waccDraft = isWacc ? {
        waccRf: Number(formulaState.waccRf ?? dcfDefaults.waccRf),
        waccBeta: Number(formulaState.waccBeta ?? dcfDefaults.waccBeta),
        waccErp: Number(formulaState.waccErp ?? dcfDefaults.waccErp),
        waccSrp: Number(formulaState.waccSrp ?? dcfDefaults.waccSrp),
        waccKd: Number(formulaState.waccKd ?? dcfDefaults.waccKd),
        waccTax: Number(formulaState.waccTax ?? dcfDefaults.waccTax),
        waccDebt: Number(formulaState.waccDebt ?? dcfDefaults.waccDebt)
      } : null;
      drumCtx = { key, cfg, sign, digits, originRect, scopeSelector, waccDraft };
      drumDialog.classList.toggle('drum-dialog-wacc', isWacc);
      drumTitleEl.textContent = isWacc ? 'WACC 加权平均资本成本' : label;
      drumUnitTagEl.textContent = unit || '数值';
      drumDirectUnit.textContent = unit || '';
      drumDescEl.textContent = isWacc
        ? '上方可通过 CAPM 与资本结构公式实时推演 WACC，下方也可直接通过滚轮或键盘手动指定'
        : `共 ${cfg.intDigits} 位整数${cfg.decDigits ? ` + ${cfg.decDigits} 位小数` : ''}，每列 0–9 可滚轮滑动或下方直接键盘输入`;
      renderDrumColumns();
      renderWaccFormulaPanel();
      drumBackdrop.classList.add('open');
      drumDialog.style.transition = 'none';
      const targetRect = drumDialog.getBoundingClientRect();
      const dx = (originRect.left + originRect.width / 2) - (targetRect.left + targetRect.width / 2);
      const dy = (originRect.top + originRect.height / 2) - (targetRect.top + targetRect.height / 2);
      const scale = Math.max(0.18, Math.min(0.45, originRect.width / Math.max(1, targetRect.width)));
      drumDialog.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      drumDialog.style.opacity = '0.2';
      drumDialog.getBoundingClientRect();
      drumDialog.style.transition = '';
      drumBackdrop.classList.add('visible');
      drumDialog.style.transform = 'translate3d(0, 0, 0) scale(1)';
      drumDialog.style.opacity = '1';
    }

    function closeDrumPicker(commit = false) {
      if (!drumCtx) return;
      const ctx = drumCtx;
      drumCtx = null;
      if (commit) {
        if (ctx.key === 'wacc' && ctx.waccDraft) {
          Object.assign(formulaState, ctx.waccDraft);
        }
        const directParsed = parseFloat(drumDirectInput.value);
        const finalVal = !isNaN(directParsed) ? directParsed : digitsToValue(ctx.sign, ctx.digits, ctx.cfg);
        setFormulaVarValue(ctx.key, finalVal, true);
      }
      const targetRect = drumDialog.getBoundingClientRect();
      const scopeRoot = ctx.scopeSelector ? document.querySelector(ctx.scopeSelector) : document;
      const latestChip = (scopeRoot && scopeRoot.querySelector(`[data-var="${ctx.key}"]`))
        || document.querySelector(`[data-var="${ctx.key}"]`);
      const rect = latestChip ? latestChip.getBoundingClientRect() : ctx.originRect;
      const dx = (rect.left + rect.width / 2) - (targetRect.left + targetRect.width / 2);
      const dy = (rect.top + rect.height / 2) - (targetRect.top + targetRect.height / 2);
      const scale = Math.max(0.16, Math.min(0.4, rect.width / Math.max(1, targetRect.width)));
      drumBackdrop.classList.remove('visible');
      drumDialog.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      drumDialog.style.opacity = '0';
      setTimeout(() => {
        if (!drumCtx) {
          drumBackdrop.classList.remove('open');
          drumDialog.style.transform = '';
          drumDialog.style.opacity = '';
        }
      }, 240);
    }

    drumSignBtn.onclick = () => { if (!drumCtx) return; drumCtx.sign *= -1; renderDrumColumns(); };
    drumDirectInput.addEventListener('input', () => {
      if (!drumCtx) return;
      const parsed = parseFloat(drumDirectInput.value);
      if (isNaN(parsed)) return;
      const { sign, digits } = valueToDigits(parsed, drumCtx.cfg);
      drumCtx.sign = sign;
      drumCtx.digits = digits;
      renderDrumColumns();
      if (drumCtx.key === 'wacc') renderWaccFormulaPanel();
    });
    drumDirectInput.addEventListener('keydown', e => { if (e.key === 'Enter') closeDrumPicker(true); });
    document.getElementById('drumConfirmBtn').onclick = () => closeDrumPicker(true);
    document.getElementById('drumCancelBtn').onclick = () => closeDrumPicker(false);
    document.getElementById('drumCloseBtn').onclick = () => closeDrumPicker(false);
    drumBackdrop.addEventListener('click', e => { if (e.target === drumBackdrop) closeDrumPicker(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (subDrumCtx) closeSubDrumPicker(false);
        else if (drumCtx) closeDrumPicker(false);
      }
    });

    // 5. 主重算链路
    function recalculate(options = {}) {
      const shouldPersist = options.persist !== false;
      if (shouldPersist) {
        hasUserEdited = true;
      }

      const base = getBaseParams();
      const earnings = config.computeEarnings(base, api) || { netProfit: 0 };
      const netProfit = Number(earnings.netProfit) || 0;
      const eps = base.totalShares > 0 ? netProfit / base.totalShares : 0;
      const targetMarketCap = netProfit * base.targetPe;
      const targetPrice = base.totalShares > 0 ? targetMarketCap / base.totalShares : 0;
      const payoutDecimal = Math.max(0, base.payoutRatio) / 100;
      const dps = Math.max(0, eps * payoutDecimal);
      const divYieldRef = base.refPrice > 0 ? (dps / base.refPrice) * 100 : 0;
      const divYieldTarget = targetPrice > 0 ? (dps / targetPrice) * 100 : 0;

      const val = {
        netProfit,
        eps,
        targetMarketCap,
        targetPrice,
        dps,
        divYieldRef,
        divYieldTarget
      };
      const dcf = computeDcfMetrics(base, netProfit);

      renderHeaderBaseChips(base);
      renderFormulaWorkbench(base, val, dcf);
      lastBumpedVar = null;
      renderValuationRuler(base, val, dcf);
      renderKpiBoard(base, val, earnings);
      renderDividendChart(base, val);
      renderWaterfall(earnings);
      renderPeTable(base, val);
      renderSensitivityMatrix(base, earnings);

      if (shouldPersist) {
        saveAllState(true);
      }

      try {
        const currentMarketCap = base.refPrice * base.totalShares;
        const forwardPe = netProfit > 0 ? currentMarketCap / netProfit : null;
        localStorage.setItem(VALUATION_EST_KEY, JSON.stringify({
          code: stockCode,
          netProfit: Number(netProfit.toFixed(4)),
          totalShares: Number(base.totalShares.toFixed(4)),
          refPrice: Number(base.refPrice.toFixed(4)),
          forwardPe: forwardPe === null ? null : Number(forwardPe.toFixed(3)),
          peTargetPrice: Number(targetPrice.toFixed(3)),
          dcfPrice: Number(dcf.dcfPrice.toFixed(3)),
          updatedAt: new Date().toISOString()
        }));
      } catch (e) {}
    }

    // 6. 一维估值标尺 & 紧凑行式情景快照对比
    function createRulerUid() {
      return `rp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    }

    function pruneCompareSelection() {
      const validUids = new Set(rulerPoints.map(p => p.uid));
      Array.from(selectedCompareUids).forEach(uid => {
        if (!validUids.has(uid)) selectedCompareUids.delete(uid);
      });
    }

    function normalizeRulerPointIds() {
      let changed = false;
      rulerPoints.forEach((pt, idx) => {
        if (!pt.uid) {
          pt.uid = createRulerUid();
          changed = true;
        }
        const oldId = Number(pt.id);
        const newId = idx + 1;
        if (oldId !== newId) {
          changed = true;
          pt.id = newId;
          if (typeof pt.note === 'string' && oldId) {
            pt.note = pt.note.replace(new RegExp(`^((?:市场 · )?(?:PE 法|DCF 法))情景 #${oldId}$`), `$1情景 #${newId}`);
          }
        }
      });
      nextRulerId = rulerPoints.length + 1;
      pruneCompareSelection();
      return changed;
    }

    function deleteRulerPoint(delId) {
      const idx = rulerPoints.findIndex(p => Number(p.id) === Number(delId));
      if (idx === -1) return;
      const removed = rulerPoints[idx];
      rulerPoints.splice(idx, 1);
      if (removed && removed.uid) selectedCompareUids.delete(removed.uid);
      normalizeRulerPointIds();
      saveRulerPoints();
      if (activeRulerModalPoint && Number(activeRulerModalPoint.id) === Number(delId)) {
        closeRulerModal();
      }
      if (lastRenderContext) renderValuationRuler(lastRenderContext.base, lastRenderContext.val, lastRenderContext.dcf);
      if (compareModalOpen) {
        if (selectedCompareUids.size < 2) closeCompareModal();
        else renderCompareModal();
      }
      showToast(`已删除 #${delId} 号对比点`);
    }

    function loadRulerPoints() {
      try {
        const raw = localStorage.getItem(RULER_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          rulerPoints = parsed.sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
          if (normalizeRulerPointIds()) {
            saveRulerPoints();
          }
        }
      } catch (e) {}
    }

    function saveRulerPoints() {
      try {
        localStorage.setItem(RULER_STORAGE_KEY, JSON.stringify(rulerPoints));
      } catch (e) {}
    }

    function addRulerPoint(method) {
      if (!lastRenderContext) return;
      const { base, val, dcf } = lastRenderContext;
      const isPe = method === 'PE';
      const safePePrice = val.targetPrice * (1 - formulaState.safetyMargin / 100);
      const price = Number((isPe ? safePePrice : dcf.dcfPrice).toFixed(2));
      const newId = rulerPoints.length + 1;
      const isMarket = rulerPerspective === 'market';
      const noteEl = document.getElementById('rulerNoteInput');
      const rawNote = noteEl ? noteEl.value.trim() : '';
      const note = rawNote || `${isMarket ? '市场 · ' : ''}${isPe ? 'PE 法' : 'DCF 法'}情景 #${newId}`;

      const snapshot = buildUnifiedSnapshot();
      const operatingParams = (typeof config.formatScenarioParams === 'function')
        ? (config.formatScenarioParams(snapshot.custom, api) || {})
        : {};
      const formulaParams = {
        '预估归母净利': `${fmtFixed(val.netProfit, 2)} 亿`
      };
      if (isPe) {
        formulaParams['目标 PE'] = `${fmtFixed(base.targetPe, 2)}x`;
        formulaParams['安全边际'] = `${fmtFixed(formulaState.safetyMargin, 1)}%`;
      } else {
        formulaParams['基期 FCFF₀'] = `${fmtFixed(dcf.fcff0, 1)} 亿`;
        formulaParams['D&A 折旧 / CapEx'] = `${fmtFixed(formulaState.da, 1)} / ${fmtFixed(formulaState.capex, 1)} 亿`;
        formulaParams['营运资金 ΔNWC'] = `${fmtFixed(formulaState.nwcChange, 1)} 亿`;
        formulaParams['显性期 n'] = `${dcf.n} 年`;
        formulaParams['显性增速 g'] = `${fmtFixed(formulaState.fcfGrowth, 2)}%`;
        formulaParams['WACC 折现率'] = `${fmtFixed(formulaState.wacc, 2)}%`;
        formulaParams['永续增速 g∞'] = `${fmtFixed(formulaState.termGrowth, 2)}%`;
        formulaParams['净债务'] = `${fmtFixed(formulaState.netDebt, 2)} 亿`;
      }

      const highlights = isPe
        ? [`净利 ${fmtFixed(val.netProfit, 1)}亿`, `PE ${fmtFixed(base.targetPe, 1)}x`]
        : [`WACC ${fmtFixed(formulaState.wacc, 1)}%`, `g ${fmtFixed(formulaState.fcfGrowth, 1)}%`];

      rulerPoints.push({
        uid: createRulerUid(),
        id: newId,
        method,
        isMarket,
        price,
        note,
        highlights,
        operatingParams,
        formulaParams,
        snapshot,
        createdAt: new Date().toISOString()
      });
      normalizeRulerPointIds();
      if (noteEl) noteEl.value = '';
      saveRulerPoints();
      if (lastRenderContext) renderValuationRuler(lastRenderContext.base, lastRenderContext.val, lastRenderContext.dcf);
      showToast(`已将 #${newId} (${isMarket ? '市场 · ' : ''}${method} ¥${fmtFixed(price, 2)}) 加入估值标尺`);
    }

    function posRulerTip(cx, cy) {
      const tip = document.getElementById('rulerHoverTip');
      if (!tip) return;
      const rect = tip.getBoundingClientRect();
      let x = cx + 14;
      let y = cy + 14;
      if (x + rect.width > window.innerWidth - 12) x = cx - rect.width - 14;
      if (y + rect.height > window.innerHeight - 12) y = cy - rect.height - 14;
      tip.style.transform = `translate3d(${Math.max(8, x)}px, ${Math.max(8, y)}px, 0)`;
    }

    function extractPointParamSections(pt) {
      const isPe = pt.method === 'PE';
      let opParams = pt.operatingParams;
      if ((!opParams || Object.keys(opParams).length === 0) && pt.snapshot && pt.snapshot.custom && typeof config.formatScenarioParams === 'function') {
        opParams = config.formatScenarioParams(pt.snapshot.custom, api) || {};
      }

      let fParams = pt.formulaParams;
      if (!fParams || Object.keys(fParams).length === 0) {
        fParams = {};
        const legacy = pt.params || {};
        const sf = (pt.snapshot && pt.snapshot.formula) || {};
        const sb = (pt.snapshot && pt.snapshot.base) || {};
        if (legacy['预估归母净利']) fParams['预估归母净利'] = legacy['预估归母净利'];
        if (isPe) {
          if (sb.targetPe !== undefined) fParams['目标 PE'] = `${fmtFixed(sb.targetPe, 2)}x`;
          else if (legacy['目标 PE']) fParams['目标 PE'] = legacy['目标 PE'];
          if (sf.safetyMargin !== undefined) fParams['安全边际'] = `${fmtFixed(sf.safetyMargin, 1)}%`;
          else if (legacy['安全边际']) fParams['安全边际'] = legacy['安全边际'];
        } else {
          if (legacy['基期 FCFF₀']) fParams['基期 FCFF₀'] = legacy['基期 FCFF₀'];
          if (sf.da !== undefined && sf.capex !== undefined) fParams['D&A 折旧 / CapEx'] = `${fmtFixed(sf.da, 1)} / ${fmtFixed(sf.capex, 1)} 亿`;
          if (sf.nwcChange !== undefined) fParams['营运资金 ΔNWC'] = `${fmtFixed(sf.nwcChange, 1)} 亿`;
          if (sf.years !== undefined) fParams['显性期 n'] = `${Math.round(sf.years)} 年`;
          if (sf.fcfGrowth !== undefined) fParams['显性增速 g'] = `${fmtFixed(sf.fcfGrowth, 2)}%`;
          if (sf.wacc !== undefined) fParams['WACC 折现率'] = `${fmtFixed(sf.wacc, 2)}%`;
          if (sf.termGrowth !== undefined) fParams['永续增速 g∞'] = `${fmtFixed(sf.termGrowth, 2)}%`;
          if (sf.netDebt !== undefined) fParams['净债务'] = `${fmtFixed(sf.netDebt, 2)} 亿`;
        }
      }
      return {
        opParams: opParams || {},
        formulaParams: fParams || {}
      };
    }

    function renderMiniPinSvg(pt, isDark) {
      const isPe = pt.method === 'PE';
      const isMkt = !!pt.isMarket;
      const color = isPe ? '#2563eb' : '#d97706';
      const mktStroke = '#dc2626';
      const mktFill = isDark ? 'rgba(127,29,29,0.65)' : '#fef2f2';
      const mktText = isDark ? '#fca5a5' : '#dc2626';
      const shapeHtml = !isMkt
        ? (isPe
          ? `<circle cx="16" cy="16" r="11" fill="${color}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.8" />`
          : `<rect x="7" y="7" width="18" height="18" rx="3.5" fill="${color}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="1.8" transform="rotate(45 16 16)" />`)
        : (isPe
          ? `<circle cx="16" cy="16" r="10.5" fill="${mktFill}" stroke="${mktStroke}" stroke-width="2.4" />`
          : `<rect x="7.5" y="7.5" width="17" height="17" rx="3.2" fill="${mktFill}" stroke="${mktStroke}" stroke-width="2.4" transform="rotate(45 16 16)" />`);
      const textFill = isMkt ? mktText : '#ffffff';
      return `
        <svg viewBox="0 0 32 32" width="26" height="26" class="block pointer-events-none select-none">
          ${shapeHtml}
          <text x="16" y="19.8" text-anchor="middle" fill="${textFill}" font-size="10.5" font-weight="800" class="font-mono">${pt.id}</text>
        </svg>
      `;
    }

    function renderCompareSelectorUI() {
      pruneCompareSelection();
      const count = selectedCompareUids.size;
      const triggerBtn = document.getElementById('rulerCompareTriggerBtn');
      const cancelBtn = document.getElementById('rulerCompareCancelBtn');
      const popCount = document.getElementById('rulerComparePopCount');
      const pinGrid = document.getElementById('rulerComparePinGrid');
      const startBtn = document.getElementById('rulerCompareStartBtn');
      const isDark = document.documentElement.classList.contains('dark');

      if (triggerBtn) {
        const ready = count >= 2;
        triggerBtn.className = ready
          ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-600 bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap'
          : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400 font-semibold transition-colors cursor-pointer whitespace-nowrap';
        triggerBtn.innerHTML = `<span>对比选中 (${count}/${MAX_COMPARE_COUNT})</span><span class="text-[10px] opacity-75">▾</span>`;
      }
      if (cancelBtn) {
        cancelBtn.classList.toggle('hidden', count === 0);
      }
      if (popCount) {
        popCount.textContent = `${count}/${MAX_COMPARE_COUNT}`;
      }
      if (startBtn) {
        startBtn.disabled = count < 2;
        startBtn.textContent = count >= 2 ? `开始对比 (${count})` : '至少选 2 个';
      }
      if (pinGrid) {
        if (rulerPoints.length === 0) {
          pinGrid.innerHTML = '<div class="col-span-6 py-4 text-center text-[11px] text-slate-400 dark:text-slate-500">暂无可对比图钉，请先在上方公式卡片钉入情景</div>';
        } else {
          pinGrid.innerHTML = rulerPoints.map(pt => {
            const selected = selectedCompareUids.has(pt.uid);
            const tipTitle = `#${pt.id} · ${pt.isMarket ? '[市场观点] ' : ''}${pt.note} (${pt.method} ¥${fmtFixed(pt.price, 2)})`;
            return `
              <button type="button" data-cmp-uid="${pt.uid}" title="${escapeHtml(tipTitle)}" aria-label="${escapeHtml(tipTitle)}"
                class="ruler-cmp-pin-btn ${selected ? 'is-selected' : ''}">
                ${renderMiniPinSvg(pt, isDark)}
                ${selected ? '<span class="ruler-cmp-pin-check">✓</span>' : ''}
              </button>
            `;
          }).join('');
          pinGrid.querySelectorAll('[data-cmp-uid]').forEach(btn => {
            btn.onclick = e => {
              e.stopPropagation();
              const uid = btn.dataset.cmpUid;
              if (selectedCompareUids.has(uid)) {
                selectedCompareUids.delete(uid);
              } else {
                if (selectedCompareUids.size >= MAX_COMPARE_COUNT) {
                  showToast(`最多同时对比 ${MAX_COMPARE_COUNT} 个情景`);
                  return;
                }
                selectedCompareUids.add(uid);
              }
              renderCompareSelectorUI();
            };
          });
        }
      }
    }

    function openCompareModal() {
      pruneCompareSelection();
      if (selectedCompareUids.size < 2) {
        showToast('请至少勾选 2 个图钉进行对比');
        return;
      }
      const popover = document.getElementById('rulerComparePopover');
      if (popover) popover.classList.remove('open');
      compareModalOpen = true;
      renderCompareModal();
      const backdrop = document.getElementById('rulerCompareModalBackdrop');
      if (!backdrop) return;
      backdrop.classList.add('open');
      requestAnimationFrame(() => backdrop.classList.add('visible'));
    }

    function closeCompareModal() {
      compareModalOpen = false;
      const backdrop = document.getElementById('rulerCompareModalBackdrop');
      if (!backdrop) return;
      backdrop.classList.remove('visible');
      setTimeout(() => {
        if (!compareModalOpen) backdrop.classList.remove('open');
      }, 180);
    }

    function renderCompareModal() {
      const selectedPts = rulerPoints.filter(p => selectedCompareUids.has(p.uid));
      if (selectedPts.length < 2) return;

      const refPrice = lastRenderContext ? lastRenderContext.base.refPrice : (selectedPts[0].snapshot?.base?.refPrice || 0);
      const getUp = p => (refPrice > 0 ? ((p - refPrice) / refPrice) * 100 : 0);

      const extracted = selectedPts.map(pt => ({
        pt,
        ...extractPointParamSections(pt)
      }));

      // 计算核心经营假设的差异键（全部参与对比的情景横向比对）
      const allOpKeys = [];
      extracted.forEach(item => {
        Object.keys(item.opParams).forEach(k => {
          if (!allOpKeys.includes(k)) allOpKeys.push(k);
        });
      });
      const opDiffKeys = new Set();
      allOpKeys.forEach(k => {
        const vals = new Set(extracted.map(item => String(item.opParams[k] ?? '—')));
        if (vals.size > 1) opDiffKeys.add(k);
      });

      // 计算估值公式参数的差异键（同方法内比对；跨方法共享「预估归母净利」也参与比对）
      const peItems = extracted.filter(x => x.pt.method === 'PE');
      const dcfItems = extracted.filter(x => x.pt.method === 'DCF');
      const computeFormulaDiffs = items => {
        const diffSet = new Set();
        if (items.length < 2) return diffSet;
        const keys = [];
        items.forEach(it => Object.keys(it.formulaParams).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
        keys.forEach(k => {
          const vals = new Set(items.map(it => String(it.formulaParams[k] ?? '—')));
          if (vals.size > 1) diffSet.add(k);
        });
        return diffSet;
      };
      const peFormulaDiffKeys = computeFormulaDiffs(peItems);
      const dcfFormulaDiffKeys = computeFormulaDiffs(dcfItems);
      if (peItems.length > 0 && dcfItems.length > 0) {
        const npVals = new Set(extracted.map(it => String(it.formulaParams['预估归母净利'] ?? '—')));
        if (npVals.size > 1) {
          peFormulaDiffKeys.add('预估归母净利');
          dcfFormulaDiffKeys.add('预估归母净利');
        }
      }

      const totalDiffCount = new Set([...opDiffKeys, ...peFormulaDiffKeys, ...dcfFormulaDiffKeys]).size;
      const modeLabel = peItems.length > 0 && dcfItems.length === 0
        ? { text: 'PE 净利润法对比', cls: 'bg-blue-500/15 text-blue-600 dark:text-blue-400' }
        : (dcfItems.length > 0 && peItems.length === 0
          ? { text: 'DCF 折现法对比', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' }
          : { text: 'PE + DCF 混合对比', cls: 'bg-violet-500/15 text-violet-600 dark:text-violet-400' });

      const metaEl = document.getElementById('rulerCompareModalMeta');
      if (metaEl) {
        metaEl.innerHTML = `
          <span class="px-2 py-0.5 rounded-full font-bold ${modeLabel.cls}">${modeLabel.text} · ${selectedPts.length} 组</span>
          <span class="px-2 py-0.5 rounded-full font-semibold ${totalDiffCount > 0 ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200' : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'}">
            ${totalDiffCount > 0 ? `高亮 ${totalDiffCount} 项差异参数` : '全部参数完全一致'}
          </span>
        `;
      }

      const modalBox = document.getElementById('rulerCompareModalBox');
      const gridEl = document.getElementById('rulerCompareGrid');
      if (!gridEl) return;
      if (modalBox) {
        modalBox.classList.remove('max-w-[780px]', 'max-w-[1040px]', 'max-w-[1260px]');
        modalBox.classList.add(selectedPts.length <= 2 ? 'max-w-[780px]' : (selectedPts.length === 3 ? 'max-w-[1040px]' : 'max-w-[1260px]'));
      }
      gridEl.className = `p-4 sm:p-5 overflow-y-auto grid gap-3.5 ${
        selectedPts.length <= 2
          ? 'grid-cols-1 sm:grid-cols-2'
          : (selectedPts.length === 3
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4')
      }`;

      const prices = selectedPts.map(p => p.price);
      const maxP = Math.max(...prices);
      const minP = Math.min(...prices);
      const hasPriceSpread = maxP - minP >= 0.01;

      gridEl.innerHTML = extracted.map(({ pt, opParams, formulaParams }) => {
        const isPe = pt.method === 'PE';
        const isMkt = !!pt.isMarket;
        const diffCls = isPe ? 'diff-pe' : 'diff-dcf';
        const formulaDiffKeys = isPe ? peFormulaDiffKeys : dcfFormulaDiffKeys;
        const up = getUp(pt.price);
        const upCls = up >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
        const isHighest = hasPriceSpread && pt.price === maxP;
        const isLowest = hasPriceSpread && pt.price === minP;

        const opRows = Object.entries(opParams)
          .filter(([k]) => !compareDiffOnly || opDiffKeys.has(k))
          .map(([k, v]) => `
            <div class="cmp-param-row ${opDiffKeys.has(k) ? diffCls : ''}">
              <span class="text-slate-500 dark:text-slate-400 truncate">${escapeHtml(k)}</span>
              <strong class="cmp-param-val font-mono text-slate-900 dark:text-white shrink-0">${escapeHtml(String(v))}</strong>
            </div>
          `).join('');

        const fRows = Object.entries(formulaParams)
          .filter(([k]) => !compareDiffOnly || formulaDiffKeys.has(k))
          .map(([k, v]) => `
            <div class="cmp-param-row ${formulaDiffKeys.has(k) ? diffCls : ''}">
              <span class="text-slate-500 dark:text-slate-400 truncate">${escapeHtml(k)}</span>
              <strong class="cmp-param-val font-mono text-slate-900 dark:text-white shrink-0">${escapeHtml(String(v))}</strong>
            </div>
          `).join('');

        const hasAnyRow = Boolean(opRows || fRows);
        const cardBorder = isMkt
          ? 'border-red-200/90 dark:border-red-900/70'
          : (isPe ? 'border-slate-200 dark:border-slate-700/80' : 'border-amber-200/80 dark:border-amber-900/60');

        return `
          <div class="rounded-2xl border ${cardBorder} bg-white dark:bg-slate-900/90 p-3.5 flex flex-col justify-between gap-3 shadow-2xs">
            <div class="space-y-3">
              <!-- 卡头 -->
              <div class="pb-2.5 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <div class="flex flex-wrap items-center gap-1">
                    <span class="font-mono text-xs font-extrabold ${isMkt ? 'text-red-600 dark:text-red-400' : (isPe ? 'text-blue-600 dark:text-blue-400' : 'text-amber-600 dark:text-amber-400')}">#${pt.id}</span>
                    <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono ${isPe ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}">${pt.method}</span>
                    ${isMkt ? '<span class="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-[10px] font-extrabold text-red-600 dark:text-red-400">市场观点</span>' : ''}
                  </div>
                  ${isHighest ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">最高</span>' : ''}
                  ${isLowest ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400">最低</span>' : ''}
                </div>
                <div class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate" title="${escapeHtml(pt.note)}">${escapeHtml(pt.note)}</div>
                <div class="flex items-baseline justify-between gap-2 pt-0.5">
                  <span class="font-mono text-lg font-extrabold text-slate-900 dark:text-white">¥${fmtFixed(pt.price, 2)}</span>
                  <span class="font-mono text-xs font-bold ${upCls}">${up >= 0 ? '+' : ''}${fmtFixed(up, 1)}%</span>
                </div>
              </div>

              <!-- 参数差异区 -->
              ${!hasAnyRow ? '<div class="py-6 text-center text-xs text-slate-400 dark:text-slate-500">与其他情景无差异项</div>' : ''}
              ${opRows ? `
                <div class="space-y-1">
                  <div class="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-400 dark:text-slate-500">
                    <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                    <span>核心经营假设</span>
                  </div>
                  <div class="space-y-1">${opRows}</div>
                </div>
              ` : ''}
              ${fRows ? `
                <div class="space-y-1">
                  <div class="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-400 dark:text-slate-500">
                    <span class="w-1.5 h-1.5 rounded-full ${isPe ? 'bg-indigo-500' : 'bg-amber-500'}"></span>
                    <span>${isPe ? 'PE 公式参数' : 'DCF 公式参数'}</span>
                  </div>
                  <div class="space-y-1">${fRows}</div>
                </div>
              ` : ''}
            </div>

            <button type="button" data-cmp-apply="${pt.uid}"
              class="w-full py-1.5 rounded-xl text-[11.5px] font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-600 hover:border-blue-600 hover:text-white transition-colors cursor-pointer">
              回填此情景参数
            </button>
          </div>
        `;
      }).join('');

      gridEl.querySelectorAll('[data-cmp-apply]').forEach(btn => {
        btn.onclick = () => {
          const pt = rulerPoints.find(x => x.uid === btn.dataset.cmpApply);
          if (!pt || !pt.snapshot) return;
          closeCompareModal();
          applyUnifiedState(pt.snapshot);
          if (pt.method === 'DCF') formulaState.activeTab = 'dcf';
          else if (pt.method === 'PE') formulaState.activeTab = 'pe';
          recalculate();
          showToast(`已回填 #${pt.id}（${pt.method} ¥${fmtFixed(pt.price, 2)}）的参数快照`);
        };
      });
    }

    function openRulerModal(pt) {
      activeRulerModalPoint = pt;
      const backdrop = document.getElementById('rulerModalBackdrop');
      if (!backdrop) return;
      const refPrice = lastRenderContext ? lastRenderContext.base.refPrice : pt.snapshot.base.refPrice;
      const up = refPrice > 0 ? ((pt.price - refPrice) / refPrice) * 100 : 0;
      const isPe = pt.method === 'PE';
      document.getElementById('rulerModalBadge').innerHTML = `
        <div class="flex flex-wrap items-center gap-1.5">
          ${pt.isMarket ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400">市场观点</span>' : ''}
          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold font-mono ${isPe ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}">
            #${pt.id} · ${isPe ? 'PE 净利润估值法' : 'DCF 自由现金流折现'}
          </span>
        </div>
      `;
      document.getElementById('rulerModalTitle').textContent = `目标价 ¥${fmtFixed(pt.price, 2)}（相对现价 ${up >= 0 ? '+' : ''}${fmtFixed(up, 1)}%）`;
      const modalNoteInput = document.getElementById('rulerModalNoteInput');
      if (modalNoteInput) modalNoteInput.value = pt.note || '';

      const { opParams, formulaParams } = extractPointParamSections(pt);
      const opEntries = Object.entries(opParams);
      const formulaEntries = Object.entries(formulaParams);

      const renderParamSection = (title, dotCls, entries) => {
        if (!entries.length) return '';
        return `
          <div class="space-y-1.5">
            <div class="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span class="w-1.5 h-1.5 rounded-full ${dotCls}"></span>
              <span>${escapeHtml(title)}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              ${entries.map(([k, v]) => `
                <div class="rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span class="text-slate-500 dark:text-slate-400 truncate">${escapeHtml(k)}</span>
                  <strong class="font-mono text-slate-900 dark:text-white shrink-0">${escapeHtml(String(v))}</strong>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      };

      document.getElementById('rulerModalParams').innerHTML = [
        renderParamSection('核心经营假设（模块 01）', 'bg-blue-500', opEntries),
        renderParamSection(isPe ? '估值公式参数（PE 净利润法）' : '估值公式参数（DCF 折现法）', isPe ? 'bg-indigo-500' : 'bg-amber-500', formulaEntries)
      ].join('');
      backdrop.classList.add('open');
      requestAnimationFrame(() => backdrop.classList.add('visible'));
    }

    function closeRulerModal() {
      activeRulerModalPoint = null;
      const backdrop = document.getElementById('rulerModalBackdrop');
      if (!backdrop) return;
      backdrop.classList.remove('visible');
      setTimeout(() => {
        if (!activeRulerModalPoint) backdrop.classList.remove('open');
      }, 180);
    }

    function renderValuationRuler(base, val, dcf) {
      const refPrice = base.refPrice;
      const safePePrice = val.targetPrice * (1 - formulaState.safetyMargin / 100);

      // 同步公式卡片右上角「情景标签 + 加入估值标尺」上下文按钮（PE / DCF 页签展示，反向 DCF 隐藏）
      const pinControls = document.getElementById('formulaPinControls');
      const pinBtn = document.getElementById('formulaPinToRulerBtn');
      const pinLabel = document.getElementById('formulaPinBtnLabel');
      const activeTab = formulaState.activeTab;
      if (pinControls && pinBtn && pinLabel) {
        const showPin = activeTab === 'pe' || activeTab === 'dcf';
        pinControls.classList.toggle('hidden', !showPin);
        if (showPin) {
          const isDcfTab = activeTab === 'dcf';
          const livePrice = isDcfTab ? dcf.dcfPrice : safePePrice;
          pinBtn.className = isDcfTab
            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap'
            : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap';
          pinLabel.textContent = `加入估值标尺 (${isDcfTab ? 'DCF' : 'PE'} ¥${fmtFixed(livePrice, 2)})`;
        }
      }

      const clearBtn = document.getElementById('rulerClearBtn');
      if (clearBtn) {
        clearBtn.textContent = rulerPoints.length > 0 ? `清空 (${rulerPoints.length})` : '清空';
        clearBtn.classList.toggle('opacity-50', rulerPoints.length === 0);
      }
      renderCompareSelectorUI();

      const pillsEl = document.getElementById('rulerStatPills');
      const svg = document.getElementById('valuationRulerSvg');
      const listEl = document.getElementById('rulerRowsList');
      if (!pillsEl || !svg || !listEl) return;

      const isDark = document.documentElement.classList.contains('dark');
      const getUp = p => (refPrice > 0 ? ((p - refPrice) / refPrice) * 100 : 0);

      if (rulerPoints.length === 0) {
        pillsEl.innerHTML = '<span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">尚未加入对比情景 · 在上方 PE / DCF 公式卡片右上角输入情景标签并点击「加入估值标尺」即可打点对比</span>';
      } else {
        const prices = rulerPoints.map(p => p.price);
        const minP = Math.min(...prices);
        const maxP = Math.max(...prices);
        const avgP = prices.reduce((a, b) => a + b, 0) / prices.length;
        const avgUp = getUp(avgP);
        const span = maxP - minP;
        const refPos = span > 0 ? Math.max(0, Math.min(100, ((refPrice - minP) / span) * 100)) : 50;
        pillsEl.innerHTML = `
          <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 font-mono">估值区间 <strong>¥${fmtFixed(minP, 2)} ~ ¥${fmtFixed(maxP, 2)}</strong></span>
          <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 font-mono">均值 <strong class="text-blue-600 dark:text-blue-400">¥${fmtFixed(avgP, 2)}</strong> <span class="${avgUp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">(${avgUp >= 0 ? '+' : ''}${fmtFixed(avgUp, 1)}%)</span></span>
          <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 font-mono">现价处于区间 <strong>${fmtFixed(refPos, 0)}%</strong> 分位</span>
        `;
      }

      // Render SVG Ruler（同价聚合串珠 + 邻价水平防重叠 + 短实线定位脚 + 动态高度防溢出）
      const W = 980, padL = 48, padR = 48, plotW = W - padL - padR;
      const allVals = [refPrice, ...rulerPoints.map(p => p.price)];
      const rawMin = Math.min(...allVals);
      const rawMax = Math.max(...allVals);
      const padVal = Math.max(2.0, (rawMax - rawMin) * 0.18);
      const minX = Math.max(0, Math.floor(rawMin - padVal));
      const maxX = Math.ceil(rawMax + padVal);
      const toX = v => padL + ((v - minX) / Math.max(0.01, maxX - minX)) * plotW;

      const refX = toX(refPrice);
      const textMuted = isDark ? '#94a3b8' : '#64748b';
      const textStrong = isDark ? '#f8fafc' : '#0f172a';

      // 1) 将完全同价（保留2位小数）的点位聚合为同一组，共用顶部一个价格标签，避免重复文案和虚线遮挡
      const sortedPts = [...rulerPoints].sort((a, b) => (a.price - b.price) || (a.id - b.id));
      const groups = [];
      sortedPts.forEach(p => {
        const priceKey = fmtFixed(p.price, 2);
        const last = groups[groups.length - 1];
        if (last && last.priceKey === priceKey) {
          last.points.push(p);
        } else {
          const tx = toX(p.price);
          groups.push({
            priceKey,
            price: p.price,
            trueX: tx,
            drawX: tx,
            points: [p]
          });
        }
      });

      const BEAD_R = 11;
      const ROW_STEP = 25;
      const COL_DX = 25;
      const FOOT_GAP = 25; // X 轴到最底层珠子中心的距离
      const PILL_OFFSET = 21; // 最顶层珠子中心到价格胶囊中心的距离
      const MIN_COL_GAP = 62;
      const minDrawX = padL + 30;
      const maxDrawX = padL + plotW - 30;

      // 2) 相近但不同价格的组先水平轻度推开，保证价格标签和珠子互不遮挡
      for (let iter = 0; iter < 18; iter++) {
        let moved = false;
        for (let i = 1; i < groups.length; i++) {
          const prev = groups[i - 1];
          const curr = groups[i];
          const gap = curr.drawX - prev.drawX;
          if (gap < MIN_COL_GAP) {
            const push = (MIN_COL_GAP - gap) / 2;
            prev.drawX -= push;
            curr.drawX += push;
            moved = true;
          }
        }
        for (let i = 0; i < groups.length; i++) {
          groups[i].drawX = Math.max(minDrawX, Math.min(maxDrawX, groups[i].drawX));
        }
        for (let i = 1; i < groups.length; i++) {
          if (groups[i].drawX < groups[i - 1].drawX + MIN_COL_GAP) {
            groups[i].drawX = Math.min(maxDrawX, groups[i - 1].drawX + MIN_COL_GAP);
          }
        }
        for (let i = groups.length - 2; i >= 0; i--) {
          if (groups[i].drawX > groups[i + 1].drawX - MIN_COL_GAP) {
            groups[i].drawX = Math.max(minDrawX, groups[i + 1].drawX - MIN_COL_GAP);
          }
        }
        if (!moved) break;
      }

      // 3) 计算每组尺寸（>=5 个同价点自动双列紧凑排布）；若极端密集（超过~14个不同价格）才自动抬升到上层
      const tierOccupancy = [];
      groups.forEach(g => {
        g.cols = g.points.length >= 5 ? 2 : 1;
        g.rows = Math.ceil(g.points.length / g.cols);
        g.stackHeight = (g.rows - 1) * ROW_STEP + BEAD_R + PILL_OFFSET + 12;

        let baseAboveAxis = FOOT_GAP;
        for (let i = 0; i < tierOccupancy.length; i++) {
          const occ = tierOccupancy[i];
          if (Math.abs(g.drawX - occ.x) < 54) {
            baseAboveAxis = Math.max(baseAboveAxis, occ.top + 18);
          }
        }
        g.baseAboveAxis = baseAboveAxis;
        g.topAboveAxis = baseAboveAxis + g.stackHeight;
        tierOccupancy.push({ x: g.drawX, top: g.topAboveAxis });
      });

      // 4) 顶部固定留给「现价胶囊」与「涨跌区间标题」，画布高度随点数自适应伸展，彻底杜绝遮挡或裁切
      const ZONE_TOP = 34;
      const PLOT_TOP_SAFE = 68;
      const maxContentAbove = groups.reduce((mx, g) => Math.max(mx, g.topAboveAxis), 92);
      const axisY = Math.max(175, Math.ceil(PLOT_TOP_SAFE + maxContentAbove));
      const H = axisY + 56;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

      const refBadgeX = Math.max(padL + 48, Math.min(padL + plotW - 48, refX));

      let svgHtml = `
        <rect x="${padL}" y="${ZONE_TOP}" width="${Math.max(0, refX - padL)}" height="${axisY - ZONE_TOP}" fill="rgba(225,29,72,0.04)" rx="6" />
        <rect x="${refX}" y="${ZONE_TOP}" width="${Math.max(0, padL + plotW - refX)}" height="${axisY - ZONE_TOP}" fill="rgba(5,150,105,0.05)" rx="6" />
        <text x="${padL + 10}" y="${ZONE_TOP + 18}" fill="#e11d48" font-size="11" font-weight="700" opacity="0.78">低于现价</text>
        <text x="${padL + plotW - 10}" y="${ZONE_TOP + 18}" text-anchor="end" fill="#059669" font-size="11" font-weight="700" opacity="0.82">高于现价</text>
      `;

      if (rulerPoints.length >= 2) {
        const prices = rulerPoints.map(p => p.price);
        const x1 = toX(Math.min(...prices));
        const x2 = toX(Math.max(...prices));
        const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
        const xAvg = toX(avg);
        svgHtml += `
          <rect x="${x1}" y="${axisY - 6}" width="${Math.max(4, x2 - x1)}" height="12" rx="6" fill="rgba(37,99,235,0.18)" stroke="rgba(37,99,235,0.4)" stroke-width="1" />
          <line x1="${xAvg}" y1="${axisY - 12}" x2="${xAvg}" y2="${axisY + 12}" stroke="#2563eb" stroke-width="2" />
          <text x="${xAvg}" y="${axisY + 25}" text-anchor="middle" fill="#2563eb" font-size="10.5" font-weight="700" class="font-mono">均值 ¥${fmtFixed(avg, 2)}</text>
        `;
      }

      svgHtml += `<line x1="${padL}" y1="${axisY}" x2="${padL + plotW}" y2="${axisY}" stroke="${isDark ? '#475569' : '#94a3b8'}" stroke-width="2" />`;
      const step = Math.max(1, Math.round((maxX - minX) / 8));
      for (let v = minX; v <= maxX; v += step) {
        const x = toX(v);
        svgHtml += `<line x1="${x}" y1="${axisY - 4}" x2="${x}" y2="${axisY + 4}" stroke="${textMuted}" stroke-width="1.2" />`;
        svgHtml += `<text x="${x}" y="${axisY + 43}" text-anchor="middle" fill="${textMuted}" font-size="11" class="font-mono">¥${v}</text>`;
      }

      svgHtml += `
        <line x1="${refX}" y1="28" x2="${refX}" y2="${axisY + 12}" stroke="${textStrong}" stroke-width="1.8" stroke-dasharray="5 4" opacity="0.85" />
        <rect x="${refBadgeX - 48}" y="6" width="96" height="22" rx="11" fill="${textStrong}" />
        <text x="${refBadgeX}" y="21" text-anchor="middle" fill="${isDark ? '#0f172a' : '#ffffff'}" font-size="11" font-weight="800" class="font-mono">现价 ¥${fmtFixed(refPrice, 2)}</text>
      `;

      // 分层绘制：底层为无虚线的短实线定位脚，上层为圆珠/菱形及共享价格胶囊
      let stemsLayer = '';
      let nodesLayer = '';
      const pillBg = isDark ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.94)';

      const mktStroke = '#dc2626';
      const mktFill = isDark ? 'rgba(127,29,29,0.55)' : '#fef2f2';
      const mktText = isDark ? '#fca5a5' : '#dc2626';

      groups.forEach(g => {
        const hasPe = g.points.some(p => p.method === 'PE');
        const hasDcf = g.points.some(p => p.method === 'DCF');
        const allMarket = g.points.every(p => !!p.isMarket);
        const groupColor = allMarket
          ? mktText
          : (hasPe && !hasDcf
            ? (isDark ? '#60a5fa' : '#2563eb')
            : (!hasPe && hasDcf ? (isDark ? '#fbbf24' : '#d97706') : (isDark ? '#e2e8f0' : '#334155')));
        const stemColor = allMarket
          ? mktStroke
          : (hasPe && !hasDcf ? '#2563eb' : (!hasPe && hasDcf ? '#d97706' : '#64748b'));

        const bottomCenterY = axisY - g.baseAboveAxis;
        const footStartY = bottomCenterY + BEAD_R + 1;

        // 仅画一根从最底端到 X 轴的平滑实线短脚，绝不穿过任何圆标或价格文案
        if (Math.abs(g.drawX - g.trueX) < 1.5) {
          stemsLayer += `<line x1="${g.drawX}" y1="${footStartY}" x2="${g.trueX}" y2="${axisY}" stroke="${stemColor}" stroke-width="1.6" stroke-linecap="round" opacity="0.55" />`;
        } else {
          const midY = footStartY + (axisY - footStartY) * 0.55;
          stemsLayer += `<path d="M ${g.drawX} ${footStartY} C ${g.drawX} ${midY}, ${g.trueX} ${midY}, ${g.trueX} ${axisY}" fill="none" stroke="${stemColor}" stroke-width="1.5" stroke-linecap="round" opacity="0.5" />`;
        }
        stemsLayer += `<circle cx="${g.trueX}" cy="${axisY}" r="3.2" fill="${stemColor}" />`;

        // 绘制组内点位（1~4个单列紧堆，>=5个双列紧凑排布）
        g.points.forEach((p, idx) => {
          const row = Math.floor(idx / g.cols);
          const col = idx % g.cols;
          const itemsInThisRow = (row === g.rows - 1) ? (g.points.length - row * g.cols) : g.cols;
          const xOff = itemsInThisRow === 2 ? (col === 0 ? -COL_DX / 2 : COL_DX / 2) : 0;
          const px = g.drawX + xOff;
          const py = bottomCenterY - row * ROW_STEP;
          const isPe = p.method === 'PE';
          const isMkt = !!p.isMarket;
          const color = isPe ? '#2563eb' : '#d97706';

          nodesLayer += `<g class="ruler-pt-node" data-rptid="${p.id}">`;
          if (!isMkt) {
            if (isPe) {
              nodesLayer += `<circle cx="${px}" cy="${py}" r="${BEAD_R}" fill="${color}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="2" />`;
            } else {
              nodesLayer += `<rect x="${px - 9}" y="${py - 9}" width="18" height="18" rx="3.5" fill="${color}" stroke="${isDark ? '#0f172a' : '#ffffff'}" stroke-width="2" transform="rotate(45 ${px} ${py})" />`;
            }
            nodesLayer += `<text x="${px}" y="${py + 3.8}" text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="800" class="font-mono" pointer-events="none">${p.id}</text>`;
          } else {
            if (isPe) {
              nodesLayer += `<circle cx="${px}" cy="${py}" r="${BEAD_R}" fill="${mktFill}" stroke="${mktStroke}" stroke-width="2.5" />`;
            } else {
              nodesLayer += `<rect x="${px - 9}" y="${py - 9}" width="18" height="18" rx="3.5" fill="${mktFill}" stroke="${mktStroke}" stroke-width="2.5" transform="rotate(45 ${px} ${py})" />`;
            }
            nodesLayer += `<text x="${px}" y="${py + 3.8}" text-anchor="middle" fill="${mktText}" font-size="10.5" font-weight="800" class="font-mono" pointer-events="none">${p.id}</text>`;
          }
          nodesLayer += `</g>`;
        });

        // 同价组仅在顶端绘制 1 枚带浅底胶囊的价格标签，清爽不重复
        const topCenterY = bottomCenterY - (g.rows - 1) * ROW_STEP;
        const pillY = topCenterY - PILL_OFFSET;
        const priceText = `¥${g.priceKey}`;
        const pillW = Math.max(48, priceText.length * 7.4 + 12);
        const curPillBg = allMarket ? mktFill : pillBg;
        const curPillStrokeOp = allMarket ? '0.85' : '0.32';
        const curPillStrokeW = allMarket ? '1.3' : '1';
        nodesLayer += `
          <g pointer-events="none">
            <rect x="${g.drawX - pillW / 2}" y="${pillY - 9.5}" width="${pillW}" height="19" rx="9.5" fill="${curPillBg}" stroke="${stemColor}" stroke-opacity="${curPillStrokeOp}" stroke-width="${curPillStrokeW}" />
            <text x="${g.drawX}" y="${pillY + 4}" text-anchor="middle" fill="${groupColor}" font-size="11" font-weight="800" class="font-mono">${priceText}</text>
          </g>
        `;
      });

      svgHtml += `<g class="ruler-stems-layer">${stemsLayer}</g><g class="ruler-nodes-layer">${nodesLayer}</g>`;
      svg.innerHTML = svgHtml;

      const tip = document.getElementById('rulerHoverTip');
      svg.querySelectorAll('[data-rptid]').forEach(g => {
        const pt = rulerPoints.find(x => x.id === Number(g.dataset.rptid));
        if (!pt) return;
        g.addEventListener('mouseenter', e => {
          if (!tip) return;
          const up = getUp(pt.price);
          tip.innerHTML = `
            <div style="font-weight:800; margin-bottom:4px;">#${pt.id} · ${pt.isMarket ? '<span style="color:#f87171;">[市场观点]</span> ' : ''}${pt.method === 'PE' ? 'PE 净利润法' : 'DCF 折现法'} · ¥${fmtFixed(pt.price, 2)}</div>
            <div style="color:#cbd5e1; line-height:1.5;">
              <div>相对现价：<strong style="color:${up >= 0 ? '#34d399' : '#fb7185'}">${up >= 0 ? '+' : ''}${fmtFixed(up, 1)}%</strong></div>
              <div>${escapeHtml(pt.note)}（${escapeHtml((pt.highlights || []).join(' · '))}）</div>
              <div style="color:#93c5fd; margin-top:4px; font-size:11px;">点击查看完整参数快照 →</div>
            </div>
          `;
          tip.classList.add('show');
          posRulerTip(e.clientX, e.clientY);
        });
        g.addEventListener('mousemove', e => posRulerTip(e.clientX, e.clientY));
        g.addEventListener('mouseleave', () => tip && tip.classList.remove('show'));
        g.addEventListener('click', () => {
          if (tip) tip.classList.remove('show');
          openRulerModal(pt);
        });
      });

      // Render Compact Row List: [序号 情景标签 估值方法对应的2个tag 目标价 现价差额 删除]
      if (rulerPoints.length === 0) {
        listEl.innerHTML = '<div class="px-4 py-3 text-center text-xs text-slate-400 dark:text-slate-500">暂无对比情景，在上方 PE / DCF 公式卡片右上角输入情景标签并点击「加入估值标尺」即可留存快照对比</div>';
      } else {
        const head = `
          <div class="ruler-row ruler-row-head">
            <span>序号</span>
            <span>情景标签</span>
            <span>估值方法 &amp; 核心参数</span>
            <span class="text-right">目标价</span>
            <span class="text-right">现价差额</span>
            <span class="text-center">操作</span>
          </div>
        `;
        const rows = rulerPoints.map(pt => {
          const diff = pt.price - refPrice;
          const up = getUp(pt.price);
          const sign = diff >= 0 ? '+' : '';
          const isPe = pt.method === 'PE';
          const isMkt = !!pt.isMarket;
          const badgeCls = isPe
            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
          const diffCls = up >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
          const idCls = isMkt ? 'text-red-600 dark:text-red-400' : (isPe ? 'text-blue-600 dark:text-blue-400' : 'text-amber-600 dark:text-amber-400');
          return `
            <div class="ruler-row" data-rrowid="${pt.id}">
              <span class="font-mono font-extrabold ${idCls}">#${pt.id}</span>
              <span class="flex items-center gap-1.5 min-w-0">
                ${isMkt ? '<span class="shrink-0 px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-[10px] font-extrabold text-red-600 dark:text-red-400">市场</span>' : ''}
                <span class="font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(pt.note)}</span>
              </span>
              <div class="ruler-col-tags flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span class="px-2 py-0.5 rounded-full font-bold ${badgeCls}">${pt.method}</span>
                ${(pt.highlights || []).map(h => `<span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300">${escapeHtml(h)}</span>`).join('')}
              </div>
              <span class="font-mono text-right font-extrabold text-slate-900 dark:text-white">¥${fmtFixed(pt.price, 2)}</span>
              <span class="font-mono text-right font-bold ${diffCls}">${sign}${fmtFixed(diff, 2)} (${sign}${fmtFixed(up, 1)}%)</span>
              <div class="flex justify-center">
                <button type="button" data-rdelid="${pt.id}" class="ruler-del-btn" title="删除 #${pt.id}" aria-label="删除 #${pt.id}">删除</button>
              </div>
            </div>
          `;
        }).join('');
        listEl.innerHTML = head + rows;
        listEl.querySelectorAll('[data-rdelid]').forEach(btn => {
          btn.onclick = e => {
            e.stopPropagation();
            deleteRulerPoint(Number(btn.dataset.rdelid));
          };
        });
        listEl.querySelectorAll('[data-rrowid]').forEach(el => {
          el.onclick = () => {
            const pt = rulerPoints.find(x => x.id === Number(el.dataset.rrowid));
            if (pt) openRulerModal(pt);
          };
        });
      }
    }

    // 7. 绑定公共事件
    document.getElementById('themeToggleBtn').onclick = () => {
      const htmlEl = document.documentElement;
      const nextTheme = htmlEl.classList.contains('dark') ? 'light' : 'dark';
      htmlEl.classList.remove('dark', 'light');
      htmlEl.classList.add(nextTheme);
      try { localStorage.setItem(THEME_STORAGE_KEY, nextTheme); } catch (e) {}
      recalculate({ persist: false });
    };

    document.getElementById('totalSharesInput').addEventListener('input', () => recalculate());
    document.getElementById('refPriceInput').addEventListener('input', () => recalculate());

    document.querySelectorAll('[data-val-tab]').forEach(btn => {
      btn.onclick = () => {
        activeInspector = null;
        const t = btn.dataset.valTab;
        formulaState.activeTab = (t === 'dcf' || t === 'rdcf') ? t : 'pe';
        recalculate();
      };
    });

    document.getElementById('resetFormulaBtn').onclick = () => {
      Object.assign(formulaState, dcfDefaults);
      setBaseParams({ targetPe: baseDefaults.targetPe, payoutRatio: baseDefaults.payoutRatio });
      recalculate();
      showToast('已重置估值公式参数');
    };

    document.getElementById('resetAllBtn').onclick = () => {
      if (diskSaveTimer) {
        clearTimeout(diskSaveTimer);
        diskSaveTimer = null;
      }
      pendingDiskPayload = null;
      hasUserEdited = true;
      lastLoadedUpdatedAt = '';
      try {
        localStorage.removeItem(UNIFIED_STORAGE_KEY);
        localStorage.removeItem(BASE_STORAGE_KEY);
        localStorage.removeItem(FORMULA_STORAGE_KEY);
      } catch (e) {}
      if (typeof location === 'undefined' || location.protocol !== 'file:') {
        fetch(STATE_API_URL, { method: 'DELETE', keepalive: true }).catch(() => {});
      }
      setBaseParams(baseDefaults);
      Object.assign(formulaState, dcfDefaults);
      if (typeof config.onResetCustom === 'function') {
        config.onResetCustom(api);
      }
      recalculate({ persist: false });
      showToast('已重置为基准默认参数并清空本地缓存');
    };

    const formulaPinBtn = document.getElementById('formulaPinToRulerBtn');
    const rulerNoteInput = document.getElementById('rulerNoteInput');
    const rulerClearBtn = document.getElementById('rulerClearBtn');
    const pinActiveTabToRuler = () => {
      if (formulaState.activeTab === 'dcf') addRulerPoint('DCF');
      else if (formulaState.activeTab === 'pe') addRulerPoint('PE');
    };
    if (formulaPinBtn) formulaPinBtn.onclick = pinActiveTabToRuler;
    if (rulerNoteInput) {
      rulerNoteInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          pinActiveTabToRuler();
        }
      });
    }
    const rulerPerspectiveSwitch = document.getElementById('rulerPerspectiveSwitch');
    const rulerDdToggleBtn = document.getElementById('rulerDdToggleBtn');
    const rulerDropdownMenu = document.getElementById('rulerDropdownMenu');
    if (rulerPerspectiveSwitch) {
      const syncRulerPerspectiveUI = () => {
        rulerPerspectiveSwitch.querySelectorAll('[data-ruler-p]').forEach(btn => {
          const isMe = btn.dataset.rulerP === 'me';
          const active = btn.dataset.rulerP === rulerPerspective;
          if (active) {
            btn.className = isMe
              ? 'px-2 py-0.5 rounded text-[11px] font-bold bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-2xs cursor-pointer transition-colors'
              : 'px-2 py-0.5 rounded text-[11px] font-bold bg-red-600 text-white shadow-2xs cursor-pointer transition-colors';
          } else {
            btn.className = 'px-2 py-0.5 rounded text-[11px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer transition-colors';
          }
        });
      };
      rulerPerspectiveSwitch.querySelectorAll('[data-ruler-p]').forEach(btn => {
        btn.onclick = () => {
          rulerPerspective = btn.dataset.rulerP === 'market' ? 'market' : 'me';
          syncRulerPerspectiveUI();
        };
      });
    }
    if (rulerDdToggleBtn && rulerDropdownMenu) {
      rulerDdToggleBtn.onclick = e => {
        e.stopPropagation();
        rulerDropdownMenu.classList.toggle('open');
      };
      rulerDropdownMenu.querySelectorAll('[data-ruler-pick]').forEach(btn => {
        btn.onclick = () => {
          if (rulerNoteInput) rulerNoteInput.value = btn.dataset.rulerPick || '';
          rulerDropdownMenu.classList.remove('open');
        };
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('#rulerComboWrap')) {
          rulerDropdownMenu.classList.remove('open');
        }
      });
    }
    const rulerCompareTriggerBtn = document.getElementById('rulerCompareTriggerBtn');
    const rulerCompareCancelBtn = document.getElementById('rulerCompareCancelBtn');
    const rulerComparePopover = document.getElementById('rulerComparePopover');
    const rulerComparePopClearBtn = document.getElementById('rulerComparePopClearBtn');
    const rulerCompareStartBtn = document.getElementById('rulerCompareStartBtn');
    const rulerCompareModalBackdrop = document.getElementById('rulerCompareModalBackdrop');
    const rulerCompareModalClose = document.getElementById('rulerCompareModalClose');
    const rulerCompareDiffOnlyChk = document.getElementById('rulerCompareDiffOnlyChk');

    const clearCompareSelection = () => {
      if (selectedCompareUids.size === 0) return;
      selectedCompareUids.clear();
      renderCompareSelectorUI();
    };
    if (rulerCompareTriggerBtn && rulerComparePopover) {
      rulerCompareTriggerBtn.onclick = e => {
        e.stopPropagation();
        renderCompareSelectorUI();
        rulerComparePopover.classList.toggle('open');
      };
      document.addEventListener('click', e => {
        if (!e.target.closest('#rulerCompareWrap')) {
          rulerComparePopover.classList.remove('open');
        }
      });
    }
    if (rulerCompareCancelBtn) rulerCompareCancelBtn.onclick = clearCompareSelection;
    if (rulerComparePopClearBtn) rulerComparePopClearBtn.onclick = e => { e.stopPropagation(); clearCompareSelection(); };
    if (rulerCompareStartBtn) rulerCompareStartBtn.onclick = e => { e.stopPropagation(); openCompareModal(); };
    if (rulerCompareModalClose) rulerCompareModalClose.onclick = closeCompareModal;
    if (rulerCompareModalBackdrop) {
      rulerCompareModalBackdrop.addEventListener('click', e => {
        if (e.target === rulerCompareModalBackdrop) closeCompareModal();
      });
    }
    if (rulerCompareDiffOnlyChk) {
      rulerCompareDiffOnlyChk.onchange = () => {
        compareDiffOnly = !!rulerCompareDiffOnlyChk.checked;
        if (compareModalOpen) renderCompareModal();
      };
    }

    if (rulerClearBtn) {
      rulerClearBtn.onclick = () => {
        if (rulerPoints.length === 0) return;
        rulerPoints = [];
        nextRulerId = 1;
        selectedCompareUids.clear();
        if (rulerComparePopover) rulerComparePopover.classList.remove('open');
        if (compareModalOpen) closeCompareModal();
        saveRulerPoints();
        if (lastRenderContext) renderValuationRuler(lastRenderContext.base, lastRenderContext.val, lastRenderContext.dcf);
        showToast('已清空估值标尺对比点');
      };
    }

    const rulerModalBackdrop = document.getElementById('rulerModalBackdrop');
    const rulerModalClose = document.getElementById('rulerModalClose');
    const rulerModalCancelBtn = document.getElementById('rulerModalCancelBtn');
    const rulerModalDeleteBtn = document.getElementById('rulerModalDeleteBtn');
    const rulerModalApplyBtn = document.getElementById('rulerModalApplyBtn');
    const rulerModalNoteInput = document.getElementById('rulerModalNoteInput');
    const rulerModalNoteSaveBtn = document.getElementById('rulerModalNoteSaveBtn');

    const saveModalNote = (silentIfSame = false) => {
      if (!activeRulerModalPoint || !rulerModalNoteInput) return;
      const nextNote = rulerModalNoteInput.value.trim();
      if (!nextNote) {
        rulerModalNoteInput.value = activeRulerModalPoint.note || '';
        return;
      }
      if (nextNote === activeRulerModalPoint.note) {
        if (!silentIfSame) showToast('情景标签未发生变化');
        return;
      }
      activeRulerModalPoint.note = nextNote;
      saveRulerPoints();
      if (lastRenderContext) renderValuationRuler(lastRenderContext.base, lastRenderContext.val, lastRenderContext.dcf);
      if (compareModalOpen) renderCompareModal();
      showToast(`已更新 #${activeRulerModalPoint.id} 情景标签`);
    };

    if (rulerModalNoteSaveBtn) rulerModalNoteSaveBtn.onclick = () => saveModalNote(false);
    if (rulerModalNoteInput) {
      rulerModalNoteInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveModalNote(true);
          rulerModalNoteInput.blur();
        }
      });
      rulerModalNoteInput.addEventListener('blur', () => saveModalNote(true));
    }
    if (rulerModalClose) rulerModalClose.onclick = closeRulerModal;
    if (rulerModalCancelBtn) rulerModalCancelBtn.onclick = closeRulerModal;
    if (rulerModalBackdrop) {
      rulerModalBackdrop.addEventListener('click', e => {
        if (e.target === rulerModalBackdrop) closeRulerModal();
      });
    }
    if (rulerModalDeleteBtn) {
      rulerModalDeleteBtn.onclick = () => {
        if (!activeRulerModalPoint) return;
        deleteRulerPoint(activeRulerModalPoint.id);
      };
    }
    if (rulerModalApplyBtn) {
      rulerModalApplyBtn.onclick = () => {
        if (!activeRulerModalPoint) return;
        const pt = activeRulerModalPoint;
        closeRulerModal();
        if (pt.snapshot) {
          applyUnifiedState(pt.snapshot);
          if (pt.method === 'DCF') formulaState.activeTab = 'dcf';
          else if (pt.method === 'PE') formulaState.activeTab = 'pe';
          recalculate();
          showToast(`已回填 #${pt.id}（${pt.method} ¥${fmtFixed(pt.price, 2)}）的参数快照`);
        }
      };
    }
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (compareModalOpen) closeCompareModal();
        if (activeRulerModalPoint) closeRulerModal();
        if (rulerDropdownMenu) rulerDropdownMenu.classList.remove('open');
        if (rulerComparePopover) rulerComparePopover.classList.remove('open');
      }
    });

    // 页面离开或关闭前，若有尚未刷盘的防抖参数，立即通过 sendBeacon 落盘
    window.addEventListener('beforeunload', () => {
      if (pendingDiskPayload && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        try {
          const blob = new Blob([JSON.stringify(pendingDiskPayload)], { type: 'application/json' });
          navigator.sendBeacon(STATE_API_URL, blob);
          pendingDiskPayload = null;
        } catch (e) {}
      }
    });

    // 对公司适配脚本暴露的简洁 API
    const api = {
      fmtInt,
      fmtFixed,
      showToast,
      recalculate,
      selectTargetPe,
      getBaseParams,
      setBaseParams,
      bindSliderPair(key, onAfterChange) {
        const inp = document.getElementById(`${key}Input`);
        const sld = document.getElementById(`${key}Slider`);
        if (sld && inp) {
          sld.addEventListener('input', () => {
            inp.value = sld.value;
            if (onAfterChange) onAfterChange(parseFloat(sld.value));
            recalculate();
          });
          inp.addEventListener('input', () => {
            const v = parseFloat(inp.value);
            if (!isNaN(v)) {
              sld.value = Math.min(parseFloat(sld.max), Math.max(parseFloat(sld.min), v));
              if (onAfterChange) onAfterChange(v);
            }
            recalculate();
          });
        }
      },
      setSliderPairValue(key, val) {
        const inp = document.getElementById(`${key}Input`);
        const sld = document.getElementById(`${key}Slider`);
        if (inp) inp.value = val;
        if (sld) {
          const v = parseFloat(val);
          if (!isNaN(v)) sld.value = Math.min(parseFloat(sld.max), Math.max(parseFloat(sld.min), v));
        }
      }
    };

    // 8. 启动初始化（先恢复主题与本地缓存，再异步核对磁盘持久化文件）
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === 'dark' || savedTheme === 'light') {
        document.documentElement.classList.remove('dark', 'light');
        document.documentElement.classList.add(savedTheme);
      }
    } catch (e) {}

    if (typeof config.onInitCustom === 'function') {
      config.onInitCustom(api);
    }
    const hadLocalState = loadLocalState();
    loadRulerPoints();
    recalculate({ persist: false });
    hydrateFromDiskState(hadLocalState);

    global.wb = api;
    return api;
  }

  global.ValuationWorkbench = { init, fmtInt, fmtFixed };
})(window);
