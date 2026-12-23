/**
 * 个股盈利测算与估值模拟器 - 导航注册表 (Registry)
 * 
 * 【如何添加新研究的公司？】
 * 1. 将新公司的独立 HTML 模拟器放入 `companies/` 目录（例如 `companies/000807_yunlv.html` 或 `companies/601899_zijin.html`）。
 * 2. 在下方 `COMPANY_REGISTRY` 数组中复制一个对象并修改字段即可，首页会自动渲染卡片、搜索、市场筛选与返回导航栏！
 */
window.COMPANY_REGISTRY = [
  {
    id: "002532",
    code: "002532.SZ",
    name: "天山铝业",
    market: "A股 · 深交所",
    sector: "有色金属 / 电解铝",
    badgeText: "铝",
    themeColor: "blue",
    path: "./companies/002532_tianshan.html",
    summary: "140万吨合规电解铝产能 · 90%自备电厂低成本护城河 · 全产业链成本拆解与双维PE敏感性矩阵",
    highlights: [
      { label: "核心产能", value: "140 万吨/年" },
      { label: "成本优势", value: "90% 自备电" },
      { label: "模型版本", value: "v1.0 完整版" }
    ],
    tags: ["民营", "有色金属", "全产业链一体化", "低成本护城河"],
    updatedAt: "2026-12-09",
    status: "已完成"
  },
  {
    id: "600938",
    code: "600938.SH",
    name: "中国海油",
    market: "A股 · 上交所",
    sector: "石油石化 / 油气开采",
    badgeText: "油",
    themeColor: "indigo",
    path: "./companies/600938_zghaiyou.html",
    summary: "石油液体与天然气分离核算 · 65美元5级累进特别收益金 · 实时盈利弹性与PE/股息率双维估值",
    highlights: [
      { label: "基准油产量", value: "619 百万桶/年" },
      { label: "基准气产量", value: "1,007 bcf/年" },
      { label: "模型版本", value: "v1.0 油气分离版" }
    ],
    tags: ["央企", "高股息", "海上油气巨头", "低成本护城河"],
    updatedAt: "2026-12-18",
    status: "已完成"
  }
  /* 
  // 示例模板（取消注释并修改即可添加新公司）：
  ,{
    id: "601899",
    code: "601899.SH",
    name: "紫金矿业",
    market: "A股 · 上交所",
    sector: "有色金属 / 铜金矿采选",
    badgeText: "矿",
    themeColor: "amber",
    path: "./companies/601899_zijin.html",
    summary: "铜金双轮驱动 · 矿产铜/矿产金产量与金属价格弹性测算 · 分部估值模型",
    highlights: [
      { label: "核心品种", value: "矿产铜 / 矿产金" },
      { label: "估值方法", value: "PE / SOTP" },
      { label: "模型版本", value: "待添加" }
    ],
    tags: ["铜金双轮", "全球化资源", "产量弹性"],
    updatedAt: "2026-12-10",
    status: "研究中"
  }
  */
];
