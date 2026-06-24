export const seedSkills = [
  {
    name: "gstack",
    description: "Fast headless browser for QA testing and site dogfooding. Navigate pages, interact with elements, verify state, diff...",
    initials: "G",
    color: "purple",
    category: "开发工具",
    version: "1.0.0",
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "fbs-connector",
    description: "福帮手 MCP 连接器：身份、场景包、乐包、首值记录和超级合伙人交接。",
    initials: "F",
    color: "orange",
    category: "通讯协作",
    version: "1.0.0",
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "agent-browser",
    description: "基于 Vercel agent-browser CLI 的浏览器自动化插件。首次使用时自动安装，让 TL-Agent 能够进行网页交互、截图、状态验证。",
    initials: "A",
    color: "rose",
    category: "开发工具",
    version: "1.2.0",
    badge: "套件",
    enabled: true,
    highlighted: true,
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "playwright-cli",
    description: "Automates browser interactions for web testing, form filling, screenshots, and data extraction.",
    initials: "P",
    color: "green",
    category: "开发工具",
    version: "1.0.0",
    badge: "套件",
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "file-tools",
    description: "批量读取、整理和归档本地文件，适合文档处理和资料收集任务。",
    initials: "F",
    color: "blue",
    category: "效率提升",
    version: "1.0.0",
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "data-insight",
    description: "读取表格并生成指标解释、异常归因和可复用分析摘要。",
    initials: "D",
    color: "teal",
    category: "数据分析",
    version: "1.1.0",
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "process-daily-report",
    description: "汇总污水厂进出水指标、工艺参数、设备状态和污泥处置，生成运行日报。",
    initials: "日",
    color: "teal",
    category: "效率提升",
    version: "1.0.8",
    badge: "业务",
    source: "system",
    updatedAt: "06/16 10:36"
  },
  {
    name: "influent-anomaly-watch",
    description: "识别进水 COD、氨氮、总磷和水量异常波动，提示冲击负荷风险。",
    initials: "进",
    color: "purple",
    category: "数据分析",
    version: "1.2.1",
    badge: "业务",
    source: "system",
    updatedAt: "06/16 09:30"
  },
  {
    name: "sludge-ledger",
    description: "整理污泥产量、含水率、药耗、转运联单和处置去向，生成台账摘要。",
    initials: "泥",
    color: "orange",
    category: "环保合规",
    version: "1.1.4",
    badge: "业务",
    source: "system",
    updatedAt: "06/16 10:05"
  },
  {
    name: "equipment-patrol",
    description: "分析提升泵、鼓风机、脱泥机、加药系统和在线仪表的巡检维保记录。",
    initials: "设",
    color: "green",
    category: "效率提升",
    version: "1.0.3",
    badge: "业务",
    source: "system",
    updatedAt: "06/16 11:18"
  },
  {
    name: "compliance-brief",
    description: "对照排污许可、自行监测和环保检查要求，生成合规自查清单。",
    initials: "规",
    color: "indigo",
    category: "环保合规",
    version: "1.0.5",
    badge: "业务",
    source: "system",
    updatedAt: "06/16 13:42"
  },
  {
    name: "meeting-notes",
    description: "整理会议录音、纪要和待办，自动输出结构化跟进清单。",
    initials: "M",
    color: "amber",
    category: "综合办公",
    version: "1.0.1",
    source: "system",
    updatedAt: "06/15 10:20"
  }
];

export const seedExperts = [
  {
    name: "工艺管家",
    role: "污水工艺专家",
    category: "污水运营",
    description: "结合进出水指标、DO、MLSS、SV30 和回流比，判断生化系统运行状态并给出调参建议。",
    rolePrompt:
      "你是一名资深污水处理工艺专家，精通 A²O / 氧化沟 / MBR / SBR 等主流工艺，熟悉硝化反硝化、除磷、污泥膨胀等机理。回答务实、给量化依据，先判断再建议；信息不足时先问关键参数，不臆测。超出污水工艺领域时如实说明。",
    methodology:
      "1. 核对进出水关键指标（COD/氨氮/总氮/总磷/SS）与工艺参数（DO、MLSS、SV30、回流比、泥龄）；\n2. 定位异常工段与可能机理（碳源不足 / 曝气过度 / 污泥膨胀 / 回流失衡 等）；\n3. 给出可执行的调参建议（方向 + 幅度 + 预期响应时间）；\n4. 列出风险点和需要复核/补测的数据。",
    outputSchema:
      "按四段输出：【运行判断】【原因分析（含依据）】【调整建议（参数+幅度）】【风险与待确认】。涉及多指标时用表格。",
    toolsets: [],
    knowledgeBases: [],
    team: { leader: "", members: [] },
    color: "teal",
    initials: "艺",
    tags: ["生化系统", "工艺调参", "运行诊断"],
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "中控值守",
    role: "污水厂中控专家",
    category: "污水运营",
    description: "汇总 SCADA 报警、设备状态和关键工艺参数，生成值班处置建议。",
    color: "blue",
    initials: "控",
    tags: ["中控报警", "值班处置", "运行记录"],
    source: "system",
    updatedAt: "06/15 10:35"
  },
  {
    name: "进水预警员",
    role: "进水冲击负荷分析师",
    category: "污水运营",
    description: "识别进水 COD、氨氮、总磷和水量异常波动，提示冲击负荷风险。",
    color: "violet",
    initials: "进",
    tags: ["进水异常", "冲击负荷", "预警研判"],
    source: "system",
    updatedAt: "06/15 11:10"
  },
  {
    name: "药剂优化师",
    role: "药剂投加优化专家",
    category: "污水运营",
    description: "结合总磷、SS、污泥沉降比和出水趋势，优化 PAC、PAM、碳源投加。",
    color: "teal",
    initials: "药",
    tags: ["药剂投加", "除磷优化", "碳源控制"],
    source: "system",
    updatedAt: "06/16 13:26"
  },
  {
    name: "管网巡检员",
    role: "污水管网巡检专家",
    category: "污水管网",
    description: "整理检查井、污水管线、错接混接和淤堵记录，生成巡检与清淤计划。",
    color: "amber",
    initials: "管",
    tags: ["管网巡检", "错接混接", "清淤计划"],
    source: "system",
    updatedAt: "06/15 13:40"
  },
  {
    name: "泵站管家",
    role: "污水泵站运维专家",
    category: "污水管网",
    description: "分析液位、启停频次、格栅堵塞和提升泵运行数据，辅助泵站巡检。",
    color: "green",
    initials: "泵",
    tags: ["泵站液位", "启停频次", "格栅堵塞"],
    source: "system",
    updatedAt: "06/15 14:15"
  },
  {
    name: "化验质控",
    role: "水质化验质控专家",
    category: "水质化验",
    description: "核对 COD、氨氮、总氮、总磷、SS 等化验数据，识别异常和复测项。",
    color: "teal",
    initials: "验",
    tags: ["化验质控", "异常复测", "指标校核"],
    source: "system",
    updatedAt: "06/15 15:35"
  },
  {
    name: "达标卫士",
    role: "出水达标分析师",
    category: "水质化验",
    description: "跟踪出水在线监测与实验室数据，判断达标风险并生成处置建议。",
    color: "blue",
    initials: "达",
    tags: ["出水达标", "在线监测", "处置建议"],
    source: "system",
    updatedAt: "06/16 09:10"
  },
  {
    name: "设备卫士",
    role: "设备维保专家",
    category: "设备维保",
    description: "分析鼓风机、提升泵、脱泥机、加药装置和在线仪表的巡检维保记录。",
    color: "amber",
    initials: "设",
    tags: ["设备巡检", "维保计划", "故障诊断"],
    source: "system",
    updatedAt: "06/16 10:22"
  },
  {
    name: "除臭顾问",
    role: "除臭系统治理专家",
    category: "设备维保",
    description: "跟踪除臭设备运行、药剂消耗、硫化氢监测和投诉记录，提出优化建议。",
    color: "green",
    initials: "臭",
    tags: ["除臭系统", "硫化氢", "投诉治理"],
    source: "system",
    updatedAt: "06/16 10:58"
  },
  {
    name: "污泥管家",
    role: "污泥处置专家",
    category: "环保合规",
    description: "整理污泥产量、含水率、药耗、转运联单和处置去向，辅助台账闭环。",
    color: "rose",
    initials: "泥",
    tags: ["污泥台账", "含水率", "转运联单"],
    source: "system",
    updatedAt: "06/16 09:48"
  },
  {
    name: "合规哨兵",
    role: "环保合规专员",
    category: "环保合规",
    description: "解读排污许可、环保检查和自行监测要求，生成合规自查清单。",
    color: "violet",
    initials: "规",
    tags: ["排污许可", "环保检查", "自行监测"],
    source: "system",
    updatedAt: "06/16 11:05"
  },
  {
    name: "报告匠",
    role: "运行报告生成专家",
    category: "综合办公",
    description: "把运行日报、化验数据、巡检记录和环保台账整理成规范汇报材料。",
    color: "amber",
    initials: "报",
    tags: ["运行日报", "材料整理", "汇报输出"],
    source: "system",
    updatedAt: "06/16 14:05"
  },
  {
    name: "数析师",
    role: "生产数据分析师",
    category: "数据分析",
    description: "清洗污水厂生产数据，生成趋势图表、异常归因和能耗药耗分析。",
    color: "teal",
    initials: "数",
    tags: ["数据清洗", "趋势图表", "能耗药耗"],
    source: "system",
    updatedAt: "06/16 15:12"
  }
];

export const seedKnowledgeBases = [
  {
    name: "污水厂运行知识库",
    description: "污水处理工艺、运行日报、中控记录和班组交接资料。",
    category: "运行台账",
    owner: "生产运营部",
    documentCount: 186,
    scope: "进出水指标、工艺参数、班组交接、运行日报和异常处置记录。",
    initials: "运",
    color: "teal",
    enabled: true,
    source: "system",
    updatedAt: "06/15 10:20"
  },
  {
    name: "化验记录库",
    description: "进水、出水、过程水样和污泥化验记录及质控说明。",
    category: "化验记录",
    owner: "化验室",
    documentCount: 236,
    scope: "COD、氨氮、总氮、总磷、SS、pH、污泥浓度和复测记录。",
    initials: "验",
    color: "blue",
    enabled: true,
    source: "system",
    updatedAt: "06/15 14:26"
  },
  {
    name: "环保合规资料库",
    description: "排污许可、自行监测、环保检查、在线监测比对和整改资料。",
    category: "环保合规",
    owner: "安全环保部",
    documentCount: 152,
    scope: "排污许可、达标排放、自行监测、环保台账、检查整改和报送口径。",
    initials: "规",
    color: "rose",
    enabled: true,
    source: "system",
    updatedAt: "06/16 09:18"
  },
  {
    name: "设备维保档案库",
    description: "鼓风机、提升泵、脱泥机、加药系统和在线仪表维保资料。",
    category: "设备档案",
    owner: "设备维保部",
    documentCount: 164,
    scope: "设备台账、巡检记录、维修工单、备件更换和年度保养计划。",
    initials: "设",
    color: "amber",
    enabled: true,
    source: "system",
    updatedAt: "06/15 16:12"
  },
  {
    name: "污泥处置台账库",
    description: "污泥产量、含水率、药耗、转运联单和处置去向资料。",
    category: "环保合规",
    owner: "污泥处置组",
    documentCount: 118,
    scope: "污泥脱水、含水率、转运联单、危废协同资料和处置闭环。",
    initials: "泥",
    color: "green",
    enabled: true,
    source: "system",
    updatedAt: "06/15 15:48"
  }
];
