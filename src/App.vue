<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import {
  startRun,
  streamRunEvents,
  fetchWebConversations,
  saveWebConversations,
  fetchSkills,
  fetchMySkills,
  saveMySkills,
  fetchModels,
  listJobs,
  createJob,
  deleteJob,
  setJobPaused,
  runJobNow,
  runJobNowSync,
  fetchJobOutput
} from "./api/runsClient";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { composeExpertInstructions, composeTeamInstructions, defaultBrandSettings, fetchAdminCatalog, mergeByName, SYSTEM_SKILL_CATEGORY } from "./catalogStore";
import { seedExperts, seedKnowledgeBases } from "./catalogSeeds";
import workbuddyMark from "./assets/workbuddy-mark.svg";

const sections = [
  { key: "home", label: "新建任务", icon: "checkSquare" },
  { key: "experts", label: "专家", icon: "expert" },
  { key: "skills", label: "技能", icon: "skills" },
  { key: "automation", label: "自动化", icon: "automation" }
];

const scenarios = [
  {
    title: "运行日报",
    description: "生成污水厂日报",
    tone: "cyan",
    icon: "book",
    template: "汇总今日进出水指标、设备运行、药剂投加、污泥处置和异常事项，生成污水厂运行日报。"
  },
  {
    title: "化验分析",
    description: "识别水质异常",
    tone: "amber",
    icon: "chart",
    template: "分析本周 COD、氨氮、总氮、总磷、SS 和 pH 数据，找出异常波动并给出处置建议。"
  },
  {
    title: "设备巡检",
    description: "整理维保计划",
    tone: "blue",
    icon: "file",
    template: "整理提升泵、鼓风机、脱泥机、加药系统和在线仪表巡检记录，输出维保计划和风险清单。"
  },
  {
    title: "合规自查",
    description: "排污许可检查",
    tone: "rose",
    icon: "checklist",
    template: "根据排污许可证、自行监测和在线监测要求，生成本月环保合规自查清单。"
  },
  {
    title: "污泥台账",
    description: "核对处置联单",
    tone: "green",
    icon: "clipboard",
    template: "核对本月污泥产量、含水率、药耗、转运联单和处置去向，生成污泥处置台账摘要。"
  }
];

const initialTasks = [
  {
    title: "污水厂运行日报",
    summary: "汇总进出水指标、设备状态和异常事项",
    time: "10:24",
    status: "processing"
  },
  {
    title: "出水总磷异常分析",
    summary: "定位总磷波动原因并给出药剂建议",
    time: "昨天",
    status: "done"
  },
  {
    title: "提标改造汇报 PPT",
    summary: "整理调试记录和验收资料",
    time: "周五",
    status: "paused"
  },
  {
    title: "污泥处置台账核对",
    summary: "核对含水率、联单和处置去向",
    time: "周四",
    status: "done"
  },
  {
    title: "泵站液位报警复盘",
    summary: "分析启停频次和格栅堵塞记录",
    time: "周三",
    status: "done"
  }
];

const taskFilterOptions = [
  { key: "all", label: "全部任务" },
  { key: "processing", label: "进行中" },
  { key: "done", label: "已完成" },
  { key: "paused", label: "已暂停" },
  { key: "recent", label: "今日任务" },
  { key: "yesterday", label: "昨天" },
  { key: "earlier", label: "更早" }
];

const taskConversations = {
  "污水厂运行日报": {
    prompt: "汇总今日进出水指标、设备运行、药剂投加、污泥处置和异常事项，生成污水厂运行日报。",
    tools: 12,
    messages: 7,
    process: [
      { kind: "think", text: "深度思考" },
      { kind: "msg", text: "我先读取运行台账、化验记录和设备巡检表，按日报结构汇总。" },
      { kind: "skill", text: "process-daily-report" },
      { kind: "step", text: "读取进出水指标与运行日报底稿" },
      { kind: "cmd", text: "read ./plant/daily/*.xlsx ./lab/today.csv" },
      { kind: "skill", text: "equipment-patrol" },
      { kind: "step", text: "核对鼓风机、提升泵、脱泥机和加药系统巡检记录" },
      { kind: "skill", text: "sludge-ledger" },
      { kind: "step", text: "汇总污泥产量、含水率和外运联单" },
      { kind: "cmd", text: "summarize --template wastewater-daily --output run-daily.md" }
    ],
    summary: {
      intro: "运行日报已整理完成，今天整体运行平稳，重点如下：",
      title: "污水厂运行日报",
      sections: [
        {
          heading: "运行概况",
          items: [
            "今日处理水量 4.82 万吨，进水 COD 与氨氮处于正常波动区间。",
            "出水 COD、氨氮、总磷均低于内控值，达标风险较低。"
          ]
        },
        {
          heading: "异常提醒",
          items: ["2# 鼓风机振动值连续两班偏高，建议安排点检。", "脱泥间 PAM 投加量较昨日上升 8%，需关注泥饼含水率。"]
        },
        {
          heading: "下一步",
          items: ["复核夜间 DO 控制曲线，优化鼓风曝气。", "跟踪明日早班进水总磷变化，必要时微调 PAC 投加。"]
        }
      ]
    }
  },
  "出水总磷异常分析": {
    prompt: "分析本周总磷数据和药剂投加记录，判断出水总磷波动原因。",
    tools: 9,
    messages: 6,
    process: [
      { kind: "think", text: "深度思考" },
      { kind: "msg", text: "我会同时看进水总磷、PAC 投加、污泥回流和二沉池运行记录。" },
      { kind: "skill", text: "influent-anomaly-watch" },
      { kind: "step", text: "读取进出水总磷和在线监测数据" },
      { kind: "cmd", text: "read ./lab/tp-week.xlsx ./online/tp.csv" },
      { kind: "skill", text: "chemical-dosing-advisor" },
      { kind: "step", text: "关联 PAC 投加量、污泥浓度和二沉池出水趋势" },
      { kind: "msg", text: "检测到周二晚间进水总磷抬升，PAC 投加调整滞后约 2 小时。" }
    ],
    summary: {
      intro: "总磷波动分析完成，主要原因更像是进水冲击叠加投加滞后：",
      title: "出水总磷异常分析",
      sections: [
        {
          heading: "判断依据",
          items: [
            "进水总磷在周二 20:00 至 23:00 明显升高，出水总磷约 3 小时后抬升。",
            "PAC 投加量在异常初期未同步增加，后续加药后出水逐步回落。"
          ]
        },
        {
          heading: "建议动作",
          items: [
            "将进水总磷高位预警阈值前移，触发 PAC 投加复核。",
            "连续 3 天跟踪二沉池出水 SS，排除悬浮物夹带导致的总磷波动。"
          ]
        }
      ]
    }
  },
  "提标改造汇报 PPT": {
    prompt: "整理提标改造调试记录、设备到货和验收资料，形成汇报 PPT 大纲。",
    tools: 15,
    messages: 8,
    process: [
      { kind: "think", text: "深度思考" },
      { kind: "msg", text: "我先汇总改造节点、调试数据和待验收问题，再组织 PPT 结构。" },
      { kind: "skill", text: "file-tools" },
      { kind: "step", text: "读取调试记录、会议纪要和验收清单" },
      { kind: "cmd", text: "read ./upgrade/**/*.docx ./upgrade/**/*.xlsx" },
      { kind: "skill", text: "data-insight" },
      { kind: "step", text: "提炼出水指标改善、设备投运和遗留问题" },
      { kind: "msg", text: "反硝化滤池已完成联调，在线仪表比对仍需补充第三方检测记录。" }
    ],
    summary: {
      intro: "提标改造汇报大纲已生成，适合直接给管理层汇报：",
      title: "提标改造项目汇报 PPT 大纲",
      sections: [
        {
          heading: "汇报结构",
          items: [
            "项目背景 → 改造范围 → 关键节点 → 调试效果 → 验收准备 → 风险与请求。",
            "重点呈现总氮、总磷稳定达标效果和新增设备运行状态。"
          ]
        },
        {
          heading: "待补材料",
          items: ["补充在线仪表比对报告。", "完善反硝化滤池反冲洗记录和药剂投加优化说明。"]
        }
      ]
    }
  },
  "污泥处置台账核对": {
    prompt: "核对本月污泥产量、含水率、药耗、转运联单和处置去向。",
    tools: 8,
    messages: 5,
    process: [
      { kind: "think", text: "深度思考" },
      { kind: "skill", text: "sludge-ledger" },
      { kind: "step", text: "读取污泥脱水记录和转运联单" },
      { kind: "cmd", text: "read ./sludge/ledger.xlsx ./sludge/manifests/*.pdf" },
      { kind: "msg", text: "发现 6/11 联单编号缺少处置单位回执，已列为待补项。" }
    ],
    summary: {
      intro: "污泥处置台账已核对，发现 1 个待补材料：",
      title: "污泥处置台账核对",
      sections: [
        {
          heading: "核对结果",
          items: ["本月累计外运污泥 426 吨，平均含水率 78.6%。", "PAM 单耗较上月下降 4.2%，脱水运行较稳定。"]
        },
        {
          heading: "待补项",
          items: ["6/11 第三车转运联单缺少处置单位回执，需联系处置单位补传。"]
        }
      ]
    }
  },
  "泵站液位报警复盘": {
    prompt: "复盘昨晚泵站液位报警，分析启停频次、格栅堵塞和降雨影响。",
    tools: 7,
    messages: 5,
    process: [
      { kind: "think", text: "深度思考" },
      { kind: "skill", text: "equipment-patrol" },
      { kind: "step", text: "读取泵站液位曲线和设备启停记录" },
      { kind: "cmd", text: "read ./pump-station/level.csv ./pump-station/events.log" },
      { kind: "msg", text: "报警前格栅压差升高，且短时降雨导致来水量快速上升。" }
    ],
    summary: {
      intro: "泵站报警复盘完成，主要触发因素为格栅堵塞叠加短时降雨：",
      title: "泵站液位报警复盘",
      sections: [
        {
          heading: "原因判断",
          items: ["格栅压差在报警前 40 分钟持续升高，疑似杂物堵塞。", "降雨后进水量短时增加，提升泵启停频次提高 32%。"]
        },
        {
          heading: "改进建议",
          items: ["雨前增加格栅清捞频次。", "将液位高高报警联动短信扩展到维保班组。"]
        }
      ]
    }
  }
};

// ── 技能(真实):市场源 = GET /v1/skills;"已安装" = 当前工号的 opt-in 集合 ──
// 真实技能(name/description/category),enrich 出展示用 initials/color。
const allSkills = ref([]);
// 当前工号已安装的技能名集合(GET /api/my-skills)。装了才进"已安装"+聊天可选。
const mySkillNames = ref([]);
// 统一技能分类表(来自全局目录 catalog.skillCategories,与后台一致)。
const managedSkillCategories = ref([]);
// 已安装 = 真实技能里、名字在"我的安装集合"中的那些。
const installedSkills = computed(() =>
  allSkills.value.filter((skill) => mySkillNames.value.includes(skill.name))
);
const isSkillInstalled = (name) => mySkillNames.value.includes(name);

const _skillPalette = ["purple", "orange", "rose", "green", "blue", "teal", "amber", "indigo"];
function _hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
// 把后端真实技能补上展示用字段(首字母图标 + 稳定配色)。
function enrichSkill(skill) {
  const name = String(skill.name || "").trim();
  return {
    name,
    description: String(skill.description || "暂无描述").trim(),
    category: String(skill.category || "").trim() || "未分类",
    initials: (Array.from(name)[0] || "S").toUpperCase(),
    color: _skillPalette[_hashStr(name) % _skillPalette.length]
  };
}

async function refreshSkills() {
  const list = await fetchSkills(); // GET /v1/skills(真实,已排除平台禁用)
  allSkills.value = Array.isArray(list) ? list.map(enrichSkill) : [];
}
async function refreshMySkills() {
  if (!currentUserId.value) {
    mySkillNames.value = [];
    return;
  }
  mySkillNames.value = await fetchMySkills(currentUserId.value);
}
// 安装/卸载一个技能(opt-in 切换);乐观更新 + 落盘,失败回滚。
async function toggleInstallSkill(name) {
  if (!currentUserId.value) return;
  const has = mySkillNames.value.includes(name);
  mySkillNames.value = has
    ? mySkillNames.value.filter((n) => n !== name)
    : [...mySkillNames.value, name];
  // 卸载时,同步把聊天框里已选的该技能清掉
  if (has) selectedSkillNames.value = selectedSkillNames.value.filter((n) => n !== name);
  try {
    await saveMySkills(currentUserId.value, mySkillNames.value);
  } catch {
    await refreshMySkills(); // 落盘失败:回到服务端真实状态
  }
}

const expertCategoryKeys = [
  "全部",
  "污水运营",
  "污水管网",
  "水质化验",
  "设备维保",
  "环保合规",
  "综合办公",
  "数据分析"
];

const expertColors = ["teal", "blue", "violet", "green", "amber", "rose"];

const experts = ref(seedExperts.map((expert) => ({ ...expert, tags: [...expert.tags] })));

const knowledgeBases = ref([]); // 真实知识库来自后端 catalog;不再预填演示种子(避免前台出现假库)

const baseExperts = experts.value.map((expert) => ({
  ...expert,
  tags: [...(expert.tags ?? [])]
}));
const baseKnowledgeBases = knowledgeBases.value.map((knowledgeBase) => ({ ...knowledgeBase }));
const brandSettings = ref({ ...defaultBrandSettings });

function applyBrowserBrand() {
  const faviconHref = brandSettings.value.faviconDataUrl || brandSettings.value.logoDataUrl || workbuddyMark;
  document.title = brandSettings.value.pageTitle || defaultBrandSettings.pageTitle;

  let favicon = document.querySelector("link[rel='icon']");
  if (!favicon) {
    favicon = document.createElement("link");
    favicon.rel = "icon";
    document.head.appendChild(favicon);
  }
  favicon.href = faviconHref;
}

async function refreshManagedCatalog() {
  const managedCatalog = await fetchAdminCatalog(); // 全局目录(后端);失败返回空,种子兜底
  brandSettings.value = managedCatalog.brand;
  experts.value = mergeByName([...managedCatalog.experts, ...baseExperts]).filter(
    (expert) => expert.enabled !== false
  );
  knowledgeBases.value = mergeByName([...managedCatalog.knowledgeBases, ...baseKnowledgeBases]).filter(
    (knowledgeBase) => knowledgeBase.enabled !== false
  );
  expertTeams.value = (managedCatalog.teams || []).filter((team) => team.enabled !== false); // 专家团:后台发布,无种子
  managedSkillCategories.value = managedCatalog.skillCategories || []; // 统一技能分类(市场筛选用)
  applyBrowserBrand();
}

async function refreshModelOptions() {
  const remoteModels = await fetchModels();
  const enabledModels = (remoteModels.length ? remoteModels : defaultModelOptions)
    .map(normalizeModelOption)
    .filter((model) => model.enabled);
  const nextModels = enabledModels.length ? enabledModels : defaultModelOptions.map(normalizeModelOption);
  modelOptions.value = nextModels;
  if (!nextModels.some((model) => model.id === selectedModel.value.id)) {
    selectedModel.value = nextModels[0];
  }
}

function refreshManagedCatalogOnFocus() {
  refreshManagedCatalog();
  refreshModelOptions();
}

refreshManagedCatalog();
refreshSkills(); // 真实技能(市场源),不依赖登录
refreshModelOptions(); // 模型源来自后台模型管理;失败时用内置兜底

function onGlobalClick() {
  if (taskMenuFor.value) taskMenuFor.value = null;
}

// ---- 登录 / 退出(轻量:工号即身份,存本地) ----
function doLogin() {
  const uid = loginInput.value.uid.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(uid)) {
    loginError.value = "工号格式不对:仅限字母、数字、下划线、连字符(1-64 位)";
    return;
  }
  const name = loginInput.value.name.trim() || uid;
  currentUserId.value = uid;
  currentUserName.value = name;
  localStorage.setItem("hermes_uid", uid);
  localStorage.setItem("hermes_uname", name);
  loadUserTasks(); // 加载该工号自己的任务列表
  loadJobs(); // 加载该工号自己的定时任务
  refreshMySkills(); // 加载该工号已安装的技能
  loginError.value = "";
}

async function doLogout() {
  // 退出前确保当前工号的任务已存到服务端
  if (currentUserId.value) {
    try {
      await saveWebConversations(currentUserId.value, tasks.value);
    } catch {
      /* 存储失败不阻塞退出 */
    }
  }
  localStorage.removeItem("hermes_uid");
  localStorage.removeItem("hermes_uname");
  currentUserId.value = "";
  currentUserName.value = "";
  loginInput.value = { uid: "", name: "" };
  tasks.value = []; // 清内存,避免残留到下一个登录用户
  jobs.value = []; // 同上:清定时任务残留,避免跨工号串
  mySkillNames.value = []; // 清已安装技能,避免跨工号串
  selectedSkillNames.value = []; // 清聊天已选技能
  accountMenuOpen.value = false;
}

onMounted(() => {
  window.addEventListener("focus", refreshManagedCatalogOnFocus);
  document.addEventListener("visibilitychange", refreshManagedCatalogOnFocus);
  document.addEventListener("click", onGlobalClick);
});

onBeforeUnmount(() => {
  window.removeEventListener("focus", refreshManagedCatalogOnFocus);
  document.removeEventListener("visibilitychange", refreshManagedCatalogOnFocus);
  document.removeEventListener("click", onGlobalClick);
});

const expertTeams = ref([]); // 专家团:来自后端全局目录(catalog.teams),由 refreshManagedCatalog 填充
const _seedExpertTeams = [
  {
    name: "运行日报专家团",
    owner: "TL-Agent 团队",
    categories: ["污水运营", "综合办公"],
    description: "组合中控、工艺和报告能力，自动汇总运行日报、异常事项、药剂投加和班组交接信息。",
    color: "teal",
    initials: "日",
    members: ["中控值守", "工艺管家", "报告匠"],
    tags: ["运行日报", "班组交接", "异常汇总"]
  },
  {
    name: "工艺调参专家团",
    owner: "TL-Agent 团队",
    categories: ["污水运营", "水质化验", "数据分析"],
    description: "围绕进水冲击、总磷波动、曝气控制和药剂投加做联合研判，输出调参建议。",
    color: "blue",
    initials: "艺",
    members: ["工艺管家", "进水预警员", "药剂优化师", "数析师"],
    tags: ["工艺调参", "冲击负荷", "药剂优化"]
  },
  {
    name: "管网泵站专家团",
    owner: "TL-Agent 团队",
    categories: ["污水管网", "设备维保"],
    description: "结合泵站液位、格栅堵塞、管网巡检和降雨信息，形成清淤、巡检和溢流风险清单。",
    color: "amber",
    initials: "管",
    members: ["管网巡检员", "泵站管家", "设备卫士"],
    tags: ["管网巡检", "泵站运行", "溢流风险"]
  },
  {
    name: "化验达标专家团",
    owner: "TL-Agent 团队",
    categories: ["水质化验", "环保合规"],
    description: "关注出水在线监测、实验室化验、质控复测和达标风险，输出异常复核与处置建议。",
    color: "green",
    initials: "验",
    members: ["化验质控", "达标卫士", "合规哨兵"],
    tags: ["化验质控", "出水达标", "异常复测"]
  },
  {
    name: "污泥合规专家团",
    owner: "TL-Agent 团队",
    categories: ["环保合规", "数据分析"],
    description: "核对污泥产量、含水率、药耗、转运联单和处置去向，确保污泥台账闭环。",
    color: "rose",
    initials: "泥",
    members: ["污泥管家", "合规哨兵", "数析师"],
    tags: ["污泥台账", "联单核对", "合规闭环"]
  },
  {
    name: "设备维保专家团",
    owner: "TL-Agent 团队",
    categories: ["设备维保", "污水运营"],
    description: "围绕鼓风机、提升泵、脱泥机、加药系统和除臭设备，生成巡检维保和备件建议。",
    color: "violet",
    initials: "设",
    members: ["设备卫士", "除臭顾问", "中控值守"],
    tags: ["设备巡检", "维保计划", "故障诊断"]
  },
  {
    name: "环保合规专家团",
    owner: "TL-Agent 团队",
    categories: ["环保合规", "综合办公"],
    description: "围绕排污许可、自行监测、环保检查和整改闭环，生成自查清单和报送材料。",
    color: "teal",
    initials: "规",
    members: ["合规哨兵", "报告匠", "数析师"],
    tags: ["排污许可", "自行监测", "整改闭环"]
  },
  {
    name: "提标改造专家团",
    owner: "TL-Agent 团队",
    categories: ["综合办公", "数据分析", "污水运营"],
    description: "整合调试记录、设备投运、出水指标和验收资料，生成提标改造汇报和风险清单。",
    color: "amber",
    initials: "汇",
    members: ["报告匠", "工艺管家", "数析师"],
    tags: ["提标改造", "调试记录", "验收汇报"]
  }
];

const expertRanking = [
  ["工艺管家", "污水工艺专家", "艺", "gold"],
  ["化验质控", "水质化验质控专家", "验", "teal"],
  ["中控值守", "污水厂中控专家", "控", "blue"],
  ["污泥管家", "污泥处置专家", "泥", "rose"],
  ["设备卫士", "设备维保专家", "设", "amber"],
  ["合规哨兵", "环保合规专员", "规", "violet"],
  ["泵站管家", "污水泵站运维专家", "泵", "green"],
  ["达标卫士", "出水达标分析师", "达", "teal"],
  ["药剂优化师", "药剂投加优化专家", "药", "blue"],
  ["报告匠", "运行报告生成专家", "报", "amber"]
];

const integrations = [
  ["企业微信", "班组通知、巡检群和知识库协作", true],
  ["飞书", "运行日报、会议纪要和整改待办", false],
  ["钉钉", "设备报修、审批流和项目群汇总", false],
  ["在线监测平台", "出水指标、报警事件和历史曲线", false]
];

const automationTemplates = [
  {
    title: "每日运行日报",
    description: "每天汇总污水厂运行数据、设备状态和异常事项。",
    icon: "newspaper",
    prompt:
      "每天 09:00 汇总昨日污水厂进出水指标、工艺参数、设备运行、药剂投加、污泥处置和异常事项，生成运行日报。"
  },
  {
    title: "在线监测复核",
    description: "每日复核 COD、氨氮、总氮、总磷在线监测异常。",
    icon: "chart",
    prompt: "每天 08:30 检查在线监测平台 COD、氨氮、总氮、总磷、流量和 pH 数据，识别异常波动并生成复核清单。"
  },
  {
    title: "每周污泥台账",
    description: "每周核对污泥产量、含水率、联单和处置去向。",
    icon: "clipboard",
    prompt: "每周五汇总污泥产量、含水率、药耗、转运联单和处置去向，标记缺失联单和异常单耗。"
  },
  {
    title: "每周设备巡检复盘",
    description: "复盘鼓风机、提升泵、脱泥机和在线仪表巡检记录。",
    icon: "clipboard",
    prompt: "每周五汇总设备巡检、维修工单、备件更换和报警记录，输出设备维保复盘和下周点检重点。"
  },
  {
    title: "月度合规自查",
    description: "每月核对排污许可、自行监测和环保台账要求。",
    icon: "checklist",
    prompt: "每月 25 日根据排污许可证、自行监测、在线监测比对和环保检查要求，生成合规自查清单。"
  },
  {
    title: "暴雨前泵站巡检",
    description: "降雨预警前提醒检查泵站液位、格栅和备用泵。",
    icon: "alarm",
    prompt: "收到暴雨预警时提醒班组检查泵站液位、格栅堵塞、备用泵状态和应急发电设备，并生成巡检清单。"
  },
  {
    title: "药剂库存提醒",
    description: "跟踪 PAC、PAM、碳源库存和单耗变化。",
    icon: "alarm",
    prompt: "每天检查 PAC、PAM、碳源库存和近 7 天单耗，低于安全库存时提醒采购和运营负责人。"
  },
  {
    title: "除臭系统巡检",
    description: "定期检查除臭设备、硫化氢监测和投诉记录。",
    icon: "hospital",
    prompt: "每周一提醒检查除臭设备运行、药剂更换、硫化氢监测和厂界投诉记录，输出治理建议。"
  },
  {
    title: "提标改造周报",
    description: "每周汇总提标改造施工、调试、验收和风险事项。",
    icon: "calendar",
    prompt: "每周五汇总提标改造项目施工进展、设备到货、调试数据、验收资料和待协调事项，生成项目周报。"
  },
  {
    title: "化验复测提醒",
    description: "对异常化验数据自动生成复测和留样提醒。",
    icon: "message",
    prompt: "当 COD、氨氮、总氮、总磷、SS 或 pH 数据超出内控范围时，提醒化验室复测并记录留样信息。"
  },
  {
    title: "班组交接提醒",
    description: "交接班前整理未闭环报警、维修工单和运行注意事项。",
    icon: "checklist",
    prompt: "每天交接班前汇总未闭环报警、设备维修工单、药剂库存、化验复测和重点关注事项。"
  },
  {
    title: "环保报送提醒",
    description: "提醒整理月度环保报送材料和整改闭环证明。",
    icon: "file",
    prompt: "每月提醒整理环保报送材料、在线监测比对、自行监测报告、整改闭环证明和排污许可执行记录。"
  }
];

const workspaces = [
  "/Users/nding/Downloads/output",
  "/Users/nding/Desktop/WorkBuddy",
  "C:/Users/nding/Documents/Projects"
];

const defaultModelOptions = [
  { id: "auto", name: "Auto", model: "", rate: "", icon: "layers", tone: "neutral", enabled: true },
  { id: "hy3-preview", name: "Hy3 preview", model: "Hy3 preview", rate: "0.04x", icon: "spark", tone: "blue", badge: "限时折扣", enabled: true },
  { id: "glm-5.1", name: "GLM-5.1", model: "GLM-5.1", rate: "1.06x", icon: "square", tone: "slate", enabled: true },
  { id: "glm-5v-turbo", name: "GLM-5v-Turbo", model: "GLM-5v-Turbo", rate: "0.95x", icon: "square", tone: "slate", enabled: true },
  { id: "minimax-m3", name: "MiniMax-M3", model: "MiniMax-M3", rate: "0.25x", icon: "wave", tone: "rose", enabled: true },
  { id: "kimi-k2.6", name: "Kimi-K2.6", model: "Kimi-K2.6", rate: "0.59x", icon: "kimi", tone: "gray", enabled: true },
  { id: "deepseek-v4-flash", name: "Deepseek-V4-Flash", model: "Deepseek-V4-Flash", rate: "0.06x", icon: "deepseek", tone: "sky", enabled: true },
  { id: "deepseek-v4-pro", name: "Deepseek-V4-Pro", model: "Deepseek-V4-Pro", rate: "0.16x", icon: "deepseek", tone: "sky", enabled: true }
];

function normalizeModelOption(model) {
  const id = String(model.id || model.model || model.name || "").trim();
  const name = String(model.name || id || "Auto").trim();
  return {
    id: id || "auto",
    name,
    model: String(model.model || "").trim(),
    rate: String(model.rate || "").trim(),
    icon: String(model.icon || (id === "auto" ? "layers" : "square")).trim(),
    tone: String(model.tone || (id === "auto" ? "neutral" : "slate")).trim(),
    badge: String(model.badge || "").trim(),
    enabled: model.enabled !== false,
    source: model.source || "system"
  };
}

const modelOptions = ref(defaultModelOptions.map(normalizeModelOption));

const activeSection = ref("home");
const activeTask = ref("污水厂运行日报");
const activeResult = ref("preview");
const processExpanded = ref(false);
const prompt = ref("");
const taskSearch = ref("");
const activeTaskFilter = ref("all");
const taskFilterOpen = ref(false);
const skillSearch = ref("");
const expertSearch = ref("");
const activeSkillCategory = ref("全部");
const activeExpertCategory = ref("全部");
const activeExpertView = ref("experts");
const selectedFiles = ref([]);
const isDark = ref(false);
const workspaceIndex = ref(0);
const workspacePanelOpen = ref(false);
const modelSelectOpen = ref(false);
const skillSelectOpen = ref(false);
const skillSelectSearch = ref("");
const knowledgeSelectOpen = ref(false);
const knowledgeSelectSearch = ref("");
const selectedModel = ref(modelOptions.value[0]);
const selectedSkillNames = ref([]); // 聊天框手选的技能(多选,技能名);随 run 透传
const selectedKnowledgeBase = ref(null);
const selectedExpert = ref(null); // 当前召唤的专家(为新任务注入人设/方法论)
const selectedTeam = ref(null); // 当前召唤的专家团(团长编排 + 成员委派)
const accountMenuOpen = ref(false);
const tasks = ref([]); // 当前登录用户的任务列表(按工号隔离,见 loadUserTasks)
// 当前登录用户工号(= X-Hermes-Session-Key)。从本地存储恢复"记住的登录"。
const currentUserId = ref(localStorage.getItem("hermes_uid") || "");
const currentUserName = ref(localStorage.getItem("hermes_uname") || "");
const loginInput = ref({ uid: "", name: "" });
const loginError = ref("");

// 任务列表按工号隔离,持久化到【服务端】(换设备也能看到自己的历史)。
// 收尾历史里残留的"进行中"状态(流早已结束,避免一直显示"正在执行")。
function _normalizeLoadedTasks(parsed) {
  for (const t of parsed) {
    if (t.status === "processing") t.status = "done";
    const turns = t.conversation && t.conversation.turns;
    if (Array.isArray(turns)) {
      for (const turn of turns) {
        if (turn.status === "running") turn.status = turn.answer ? "done" : "failed";
      }
    }
  }
  return parsed;
}
async function loadUserTasks() {
  if (!currentUserId.value) {
    tasks.value = [];
    return;
  }
  let data = [];
  try {
    data = await fetchWebConversations(currentUserId.value);
  } catch {
    data = [];
  }
  if (Array.isArray(data) && data.length) {
    tasks.value = _normalizeLoadedTasks(data);
  } else {
    // 新工号(服务端无记录):给一份示例任务副本便于上手
    tasks.value = initialTasks.map((t) => ({ ...t }));
  }
  activeTask.value = tasks.value[0] ? tasks.value[0].title : "";
}
let _tasksSaveTimer = null;
function saveUserTasks() {
  if (!currentUserId.value) return;
  saveWebConversations(currentUserId.value, tasks.value).catch(() => {});
}
// 任务任何变化(新建/流式回复/删除/重命名/置顶)→ 防抖保存到服务端(按工号)
watch(
  tasks,
  () => {
    if (!currentUserId.value) return;
    clearTimeout(_tasksSaveTimer);
    _tasksSaveTimer = setTimeout(saveUserTasks, 600);
  },
  { deep: true }
);
// 清理旧版遗留的本地任务存储(已改为服务端存储,这些 key 不再使用)
try {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && k.startsWith("hermes_tasks_")) localStorage.removeItem(k);
  }
} catch {
  /* 忽略 */
}
// 页面打开时若已是登录态,异步加载该工号的任务 + 已安装技能
if (currentUserId.value) {
  loadUserTasks();
  refreshMySkills();
}
// 任务台追问输入框
const followupPrompt = ref("");
// 历史任务操作菜单 / 重命名状态
const taskMenuFor = ref(null);
const renamingTask = ref(null);
const renameText = ref("");
const showAllInstalled = ref(false);
const mcpPanelOpen = ref(false);
const mcpMode = ref("list");
const expertFormOpen = ref(false);
const automationFormOpen = ref(false);
const automationError = ref("");
const jobs = ref([]); // 当前工号的定时任务(按工号隔离)
const jobOutputOpen = ref(false);
const jobOutputJob = ref(null);
const jobOutputRuns = ref([]);
const jobOutputLoading = ref(false);
const jobRunningId = ref(null); // 正在"立即运行"的任务 id
// run-now 的 SSE 实时流状态(复用 /v1/runs/{run_id}/events)
const jobLiveRunning = ref(false); // 实时流进行中
const jobLiveProcess = ref([]); // 过程步骤 {kind,text}:think/step/cmd/msg
const jobLiveAnswer = ref(""); // 实时累积的最终回复
const jobLiveStatus = ref("idle"); // idle | running | done | failed
const jobLiveError = ref("");
const jobLiveAbort = ref(null); // 调用即断开 SSE(不影响后端继续跑)
const jobLiveElapsed = ref(0); // 已执行秒数:首个事件到达前给"存活感",避免看起来卡死
let jobLiveTimer = null; // 秒表 interval id
const automationForm = ref({
  name: "每日运行日报",
  workspace: "",
  prompt:
    "每天 09:00 汇总昨日污水厂进出水指标、工艺参数、设备运行、药剂投加、污泥处置和异常事项，生成运行日报。",
  frequency: "每天",
  time: "09:00",
  days: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
  intervalValue: 1,
  intervalUnit: "小时",
  dateRange: "",
  pushMiniProgram: false
});
const expertForm = ref({
  name: "",
  role: "",
  category: "污水运营",
  description: "",
  color: "teal"
});

const activeTaskFilterLabel = computed(() => {
  return taskFilterOptions.find((option) => option.key === activeTaskFilter.value)?.label || "全部任务";
});

function matchesTaskFilter(task) {
  if (activeTaskFilter.value === "all") return true;
  if (["processing", "done", "paused"].includes(activeTaskFilter.value)) {
    return task.status === activeTaskFilter.value;
  }

  const time = String(task.time || "");
  const isRecent = time === "现在" || /^\d{1,2}:\d{2}$/.test(time);
  if (activeTaskFilter.value === "recent") return isRecent;
  if (activeTaskFilter.value === "yesterday") return time === "昨天";
  if (activeTaskFilter.value === "earlier") return !isRecent && time !== "昨天";
  return true;
}

const filteredTasks = computed(() => {
  const keyword = taskSearch.value.trim().toLowerCase();
  return tasks.value.filter((task) => {
    const inKeyword = !keyword || `${task.title} ${task.summary}`.toLowerCase().includes(keyword);
    return inKeyword && matchesTaskFilter(task);
  });
});

const filteredInstalledSkills = computed(() => {
  const keyword = skillSearch.value.trim().toLowerCase();
  if (!keyword) return installedSkills.value;
  return installedSkills.value.filter((skill) => {
    return `${skill.name} ${skill.description}`.toLowerCase().includes(keyword);
  });
});

const skillSelectItems = computed(() => {
  const keyword = skillSelectSearch.value.trim().toLowerCase();
  if (!keyword) return installedSkills.value;
  return installedSkills.value.filter((skill) =>
    `${skill.name} ${skill.description}`.toLowerCase().includes(keyword)
  );
});

const knowledgeSelectItems = computed(() => {
  const keyword = knowledgeSelectSearch.value.trim().toLowerCase();
  if (!keyword) return knowledgeBases.value;
  return knowledgeBases.value.filter((knowledgeBase) =>
    `${knowledgeBase.name} ${knowledgeBase.description} ${knowledgeBase.category} ${knowledgeBase.owner} ${knowledgeBase.scope}`
      .toLowerCase()
      .includes(keyword)
  );
});

const visibleInstalledSkills = computed(() => {
  if (showAllInstalled.value) return filteredInstalledSkills.value;
  return filteredInstalledSkills.value.slice(0, 4);
});

// 技能展示分类:在受管分类表里就用本身分类,否则(内置英文分类 apple/mlops…)归到"系统/内置"。
function skillDisplayCat(skill) {
  const c = String(skill.category || "").trim();
  return c && managedSkillCategories.value.includes(c) ? c : SYSTEM_SKILL_CATEGORY;
}

// 技能市场分类:统一分类表(与后台一致) + 有内置技能时追加"系统/内置"桶。
const skillMarketCategories = computed(() => {
  const cats = ["全部", ...managedSkillCategories.value];
  if (allSkills.value.some((s) => !managedSkillCategories.value.includes(String(s.category || "").trim()))) {
    cats.push(SYSTEM_SKILL_CATEGORY);
  }
  return cats;
});

// 技能市场列表:真实技能,按(展示)分类 + 关键词过滤。
const currentSkillItems = computed(() => {
  const keyword = skillSearch.value.trim().toLowerCase();
  return allSkills.value.filter((skill) => {
    const inCategory =
      activeSkillCategory.value === "全部" || skillDisplayCat(skill) === activeSkillCategory.value;
    const inKeyword =
      !keyword || `${skill.name} ${skill.description} ${skill.category}`.toLowerCase().includes(keyword);
    return inCategory && inKeyword;
  });
});

// 聊天框已选技能对象(展示用);并提供多选切换。
const selectedSkillObjects = computed(() =>
  installedSkills.value.filter((s) => selectedSkillNames.value.includes(s.name))
);
function toggleSelectedSkill(name) {
  selectedSkillNames.value = selectedSkillNames.value.includes(name)
    ? selectedSkillNames.value.filter((n) => n !== name)
    : [...selectedSkillNames.value, name];
}

const expertCategories = computed(() =>
  expertCategoryKeys.map((key) => ({
    key,
    count:
      key === "全部"
        ? null
        : activeExpertView.value === "teams"
          ? expertTeams.value.filter((team) => team.category === key).length
          : experts.value.filter((expert) => expert.category === key).length
  }))
);

const filteredExperts = computed(() => {
  const keyword = expertSearch.value.trim().toLowerCase();
  return experts.value.filter((expert) => {
    const inCategory =
      activeExpertCategory.value === "全部" || expert.category === activeExpertCategory.value;
    const inKeyword =
      !keyword ||
      `${expert.name} ${expert.role} ${expert.description}`.toLowerCase().includes(keyword);
    return inCategory && inKeyword;
  });
});

const filteredExpertTeams = computed(() => {
  const keyword = expertSearch.value.trim().toLowerCase();
  return expertTeams.value.filter((team) => {
    const inCategory =
      activeExpertCategory.value === "全部" || team.category === activeExpertCategory.value;
    const inKeyword =
      !keyword ||
      `${team.name} ${team.owner} ${team.description} ${(team.members || []).join(" ")} ${(team.tags || []).join(" ")}`
        .toLowerCase()
        .includes(keyword);
    return inCategory && inKeyword;
  });
});

const installedCount = computed(() => installedSkills.value.length);
const workspacePath = computed(() => workspaces[workspaceIndex.value]);

// 当前任务对应的真实多轮对话(通过网页发起的);历史 mock 任务返回 null
const liveConversation = computed(() => {
  const currentTask = tasks.value.find((task) => task.title === activeTask.value);
  const conv = currentTask?.conversation;
  return conv && conv.live ? conv : null;
});

// 把 Agent 回复的 markdown 渲染为安全的 HTML(dompurify 防 XSS)
function renderMarkdown(text) {
  const html = marked.parse(text || "", { gfm: true, breaks: true });
  return DOMPurify.sanitize(html);
}

const activeConversation = computed(() => {
  const currentTask = tasks.value.find((task) => task.title === activeTask.value);
  const currentKnowledgeBase = currentTask?.knowledgeBase;

  return (
    taskConversations[activeTask.value] || {
      prompt: activeTask.value,
      tools: 0,
      messages: 0,
      process: [
        { kind: "think", text: "深度思考" },
        { kind: "msg", text: "正在规划执行步骤，请稍候…" }
      ],
      summary: {
        intro: currentKnowledgeBase
          ? `任务已创建，将优先使用「${currentKnowledgeBase.name}」作为知识来源。`
          : "任务已创建，正在规划执行步骤。",
        title: activeTask.value,
        sections: currentKnowledgeBase
          ? [
              {
                heading: "知识库范围",
                items: [
                  currentKnowledgeBase.scope ||
                    currentKnowledgeBase.description ||
                    `${currentKnowledgeBase.category}资料`
                ]
              }
            ]
          : []
      }
    }
  );
});

function selectSection(section) {
  taskFilterOpen.value = false;
  activeSection.value = section;
  if (section === "automation") loadJobs();
}

function selectTask(task) {
  taskFilterOpen.value = false;
  activeTask.value = task.title;
  processExpanded.value = false;
  selectSection("task");
}

function startNewTask() {
  taskFilterOpen.value = false;
  prompt.value = "";
  selectedFiles.value = [];
  selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

function useTemplate(text) {
  prompt.value = text;
  selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

async function submitPrompt() {
  const title = prompt.value.trim();
  if (!title) {
    document.querySelector("#promptInput")?.focus();
    return;
  }

  const displayTitle = title.length > 18 ? `${title.slice(0, 18)}...` : title;
  const knowledgeBaseForTask = selectedKnowledgeBase.value
    ? {
        name: selectedKnowledgeBase.value.name,
        description: selectedKnowledgeBase.value.description,
        category: selectedKnowledgeBase.value.category,
        owner: selectedKnowledgeBase.value.owner,
        documentCount: selectedKnowledgeBase.value.documentCount,
        scope: selectedKnowledgeBase.value.scope
      }
    : null;

  // 召唤的"智能体"：专家 或 专家团(二选一)，整段对话粘住。
  //  - 专家:   instructions=人设/方法论, toolsets/skills=本专家
  //  - 专家团: instructions=团长编排说明, teamMembers=成员完整配置(后端据此组装团长套件 + delegate_task 委派)
  let agentLabel = null; // 展示用 {name, role}
  let agentInstructions = "";
  let agentToolsets = [];
  let agentSkills = [];
  let agentTeamMembers = [];
  let agentKnowledgeBases = []; // 专家/团绑定的知识库名(阶段3a)
  if (selectedTeam.value) {
    const team = selectedTeam.value;
    agentLabel = { name: team.name, role: `专家团 · ${(team.members || []).length} 名成员` };
    agentInstructions = composeTeamInstructions(team);
    const teamMemberExperts = (team.members || [])
      .map((mn) => experts.value.find((e) => e.name === mn))
      .filter(Boolean);
    agentTeamMembers = teamMemberExperts.map((m) => ({
      name: m.name,
      role: m.role,
      instructions: composeExpertInstructions(m),
      toolsets: Array.isArray(m.toolsets) ? m.toolsets : [],
      skills: Array.isArray(m.skills) ? m.skills : []
    }));
    // 团员各自绑定的知识库合并(团长统一可检索)
    agentKnowledgeBases = teamMemberExperts.flatMap((m) => (Array.isArray(m.knowledgeBases) ? m.knowledgeBases : []));
  } else if (selectedExpert.value) {
    agentLabel = { name: selectedExpert.value.name, role: selectedExpert.value.role };
    agentInstructions = composeExpertInstructions(selectedExpert.value);
    agentToolsets = Array.isArray(selectedExpert.value.toolsets) ? [...selectedExpert.value.toolsets] : [];
    agentSkills = Array.isArray(selectedExpert.value.skills) ? [...selectedExpert.value.skills] : [];
    agentKnowledgeBases = Array.isArray(selectedExpert.value.knowledgeBases) ? [...selectedExpert.value.knowledgeBases] : [];
  }

  // 用户在聊天框手选的技能(从已安装),与专家技能合并去重,一并透传 /v1/runs。
  // 这样无专家的普通对话也能用上技能,有专家时叠加。
  const mergedSkills = Array.from(new Set([...agentSkills, ...selectedSkillNames.value]));
  const mergedSkillObjects = mergedSkills.map((name) => {
    const skill = installedSkills.value.find((item) => item.name === name) || allSkills.value.find((item) => item.name === name);
    return skill ? { name: skill.name, description: skill.description, color: skill.color, initials: skill.initials } : { name, description: "", color: "purple", initials: String(name || "?").slice(0, 1).toUpperCase() };
  });
  const selectedRunModel = selectedModel.value?.id && selectedModel.value.id !== "auto" ? selectedModel.value.id : "";
  // 专家/团绑定的库 + 用户在聊天框手选的库,合并去重透传(后端据此授权 kb_search 检索范围)。
  const userKnowledgeBases = selectedKnowledgeBase.value ? [selectedKnowledgeBase.value.name] : [];
  const mergedKnowledgeBases = Array.from(new Set([...agentKnowledgeBases, ...userKnowledgeBases]));

  // 每个新任务 = 一个独立对话(session_id),用 turns 承接多轮消息
  const sessionId = `web-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const conversation = reactive({
    live: true,
    sessionId,
    history: [], // 发给后端的多轮历史 [{role, content}]
    turns: [], // UI 渲染:每轮 { user, process, answer, status, error, expanded }
    knowledgeBase: knowledgeBaseForTask,
    expert: agentLabel, // 当前对话绑定的专家/团(展示用)
    instructions: agentInstructions, // 每轮透传给 /v1/runs 的 system prompt
    model: selectedRunModel,
    modelLabel: selectedModel.value?.name || "Auto",
    toolsets: agentToolsets, // 专家工具链(阶段2)
    skills: mergedSkills, // 专家技能 + 用户手选技能(合并去重)
    skillObjects: mergedSkillObjects,
    teamMembers: agentTeamMembers, // 专家团成员完整配置(阶段4)
    knowledgeBases: mergedKnowledgeBases // 专家/团绑库 + 用户手选库(阶段3a)
  });

  const summaryParts = [];
  if (agentLabel) summaryParts.push(`${agentLabel.role}`);
  if (knowledgeBaseForTask) summaryParts.push(`知识来源：${knowledgeBaseForTask.name}`);

  const task = reactive({
    title: displayTitle,
    summary: summaryParts.length ? summaryParts.join(" · ") : "正在执行…",
    knowledgeBase: knowledgeBaseForTask,
    expert: agentLabel,
    time: "现在",
    status: "processing",
    conversation
  });

  tasks.value = [task, ...tasks.value];
  activeTask.value = displayTitle;
  prompt.value = "";
  selectedFiles.value = [];
  activeResult.value = "preview";
  taskFilterOpen.value = false;
  selectSection("task");

  runTurn(conversation, task, title);
}

// 在当前任务里继续追问(多轮)
function sendFollowup() {
  const text = followupPrompt.value.trim();
  if (!text) return;
  const currentTask = tasks.value.find((t) => t.title === activeTask.value);
  const conv = currentTask?.conversation;
  if (!conv || !conv.live) return;
  // 上一轮还在跑时,不允许并发发送
  const last = conv.turns[conv.turns.length - 1];
  if (last && last.status === "running") return;
  followupPrompt.value = "";
  runTurn(conv, currentTask, text);
}

function onFollowupKeydown(event) {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    sendFollowup();
  }
}

// 发起一轮:新增一个 turn,调用后端,把流式事件灌进这个 turn
function runTurn(conversation, task, userMessage) {
  const turn = reactive({
    user: userMessage,
    process: [],
    answer: "",
    status: "running", // running | done | failed
    error: "",
    expanded: false,
    runId: ""
  });
  conversation.turns.push(turn);
  task.status = "processing";

  (async () => {
    try {
      const runId = await startRun({
        input: userMessage,
        sessionId: conversation.sessionId,
        conversationHistory: conversation.history,
        sessionKey: currentUserId.value,
        model: conversation.model,
        instructions: conversation.instructions, // 专家人设/方法论(无专家时为空,后端忽略)
        toolsets: conversation.toolsets, // 专家工具链(空则后端用平台默认)
        skills: conversation.skills, // 专家技能(空则后端忽略)
        teamMembers: conversation.teamMembers, // 专家团成员(空则后端忽略)
        knowledgeBases: conversation.knowledgeBases // 知识库(空则后端忽略,阶段3a)
      });
      turn.runId = runId;
      streamRunEvents(runId, {
        sessionKey: currentUserId.value,
        onEvent: (evt) => applyTurnEvent(conversation, task, turn, evt, userMessage),
        onError: (err) => {
          turn.status = "failed";
          turn.error = String((err && err.message) || err);
          task.status = "paused";
        },
        onDone: () => {
          if (turn.status === "running") {
            turn.status = "done";
            task.status = "done";
          }
        }
      });
    } catch (err) {
      turn.status = "failed";
      turn.error = String((err && err.message) || err);
      task.status = "paused";
    }
  })();
}

// 把后端 SSE 事件映射到「当前这一轮」
function applyTurnEvent(conversation, task, turn, evt, userMessage) {
  switch (evt.event) {
    case "message.delta":
      turn.answer += evt.delta || "";
      break;
    case "reasoning.available":
      if (evt.text) turn.process.push({ kind: "think", text: evt.text });
      break;
    case "tool.started":
      turn.process.push({ kind: "step", text: `调用工具 ${evt.tool || ""}`.trim() });
      if (evt.preview) turn.process.push({ kind: "cmd", text: evt.preview });
      break;
    case "tool.completed":
      if (evt.error) {
        turn.process.push({ kind: "msg", text: `工具 ${evt.tool || ""} 执行出错` });
      }
      break;
    case "run.completed":
      if (evt.output) turn.answer = evt.output;
      turn.status = "done";
      task.status = "done";
      conversation.history.push({ role: "user", content: userMessage });
      conversation.history.push({ role: "assistant", content: turn.answer });
      break;
    case "run.failed":
      turn.status = "failed";
      turn.error = evt.error || "运行失败";
      task.status = "paused";
      break;
    case "run.cancelled":
      turn.status = "failed";
      turn.error = "已中断";
      task.status = "paused";
      break;
    case "approval.request":
      turn.process.push({ kind: "msg", text: "需要审批一个操作(联调阶段暂未接入审批 UI)" });
      break;
    default:
      break;
  }
}

// ---- 历史任务操作:重命名 / 置顶 / 删除 ----
function toggleTaskMenu(task, event) {
  if (event) event.stopPropagation();
  taskMenuFor.value = taskMenuFor.value === task ? null : task;
}

function startRename(task) {
  renamingTask.value = task;
  renameText.value = task.title;
  taskMenuFor.value = null;
  requestAnimationFrame(() => {
    document.querySelector("#renameInput")?.focus();
  });
}

function commitRename(task) {
  const next = renameText.value.trim();
  if (next && next !== task.title) {
    const wasActive = activeTask.value === task.title;
    task.title = next;
    if (wasActive) activeTask.value = next;
  }
  renamingTask.value = null;
}

function pinTask(task) {
  taskMenuFor.value = null;
  const idx = tasks.value.indexOf(task);
  if (idx > 0) {
    tasks.value.splice(idx, 1);
    tasks.value.unshift(task);
  }
}

function deleteTask(task) {
  taskMenuFor.value = null;
  const idx = tasks.value.indexOf(task);
  if (idx !== -1) tasks.value.splice(idx, 1);
  if (activeTask.value === task.title) {
    activeTask.value = tasks.value[0]?.title || "";
    selectSection("home");
  }
}

function selectTaskFilter(filterKey) {
  activeTaskFilter.value = filterKey;
  taskFilterOpen.value = false;
}

function onPromptKeydown(event) {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    submitPrompt();
  }
}

function onFilesChange(event) {
  selectedFiles.value = Array.from(event.target.files).map((file) => ({
    name: file.name,
    size: file.size
  }));
}

function openMcpPanel(mode = "list") {
  mcpMode.value = mode;
  mcpPanelOpen.value = true;
}

function closeMcpPanel() {
  mcpPanelOpen.value = false;
  mcpMode.value = "list";
}

function switchWorkspace() {
  workspaceIndex.value = (workspaceIndex.value + 1) % workspaces.length;
}

function pickModel(model) {
  selectedModel.value = model;
  modelSelectOpen.value = false;
}

function pickKnowledgeBase(knowledgeBase) {
  selectedKnowledgeBase.value = knowledgeBase;
  knowledgeSelectOpen.value = false;
}

// 召唤专家:设为当前专家并回到输入框,下一个任务即以该专家身份执行。
// 再次召唤同一专家则取消(toggle)。
function summonExpert(expert) {
  if (selectedExpert.value && selectedExpert.value.name === expert.name) {
    selectedExpert.value = null;
    return;
  }
  selectedExpert.value = expert;
  selectedTeam.value = null; // 专家与团互斥
  selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

function clearExpert() {
  selectedExpert.value = null;
}

// 召唤专家团:团长拆解任务、委派成员、整合。与单专家互斥。
function summonTeam(team) {
  if (selectedTeam.value && selectedTeam.value.name === team.name) {
    selectedTeam.value = null;
    return;
  }
  selectedTeam.value = team;
  selectedExpert.value = null;
  selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

function clearTeam() {
  selectedTeam.value = null;
}

function openAutomationForm(template = automationTemplates[0]) {
  automationForm.value = {
    name: template.title,
    workspace: "",
    prompt: template.prompt,
    frequency: "每天",
    time: template.title === "在线监测复核" ? "08:30" : "09:00",
    days: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
    intervalValue: 1,
    intervalUnit: "小时",
    dateRange: "",
    pushMiniProgram: false
  };
  automationError.value = "";
  automationFormOpen.value = true;
}

function closeAutomationForm() {
  automationFormOpen.value = false;
}

function toggleAutomationDay(day) {
  const selected = automationForm.value.days;
  automationForm.value.days = selected.includes(day)
    ? selected.filter((item) => item !== day)
    : [...selected, day];
}

function parseAutomationDateRange(text) {
  const raw = String(text || "").trim();
  if (!raw) return {};
  const parts = raw
    .split(/\s*(?:至|到|~|—|-{2,})\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!parts.length || parts.length > 2 || parts.some((item) => !dateRe.test(item))) {
    throw new Error("生效日期区间格式应为 2026-07-01 至 2026-12-31");
  }
  const [activeFrom, activeUntil] = parts;
  if (activeUntil && activeFrom > activeUntil) {
    throw new Error("生效日期区间的开始日期不能晚于结束日期");
  }
  return {
    active_from: activeFrom,
    ...(activeUntil ? { active_until: activeUntil } : {})
  };
}

// 把前端"频率 + 时间 + 周几/间隔"转成后端 schedule 字符串
const WEEKDAY_CRON = { 周日: 0, 周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6 };
function buildSchedule(f) {
  const [hh, mm] = String(f.time || "09:00").split(":");
  const H = String(parseInt(hh, 10) || 0);
  const M = String(parseInt(mm, 10) || 0);
  if (f.frequency === "按间隔") {
    const n = Math.max(1, parseInt(f.intervalValue, 10) || 1);
    return f.intervalUnit === "分钟" ? `every ${n}m` : `every ${n}h`;
  }
  if (f.frequency === "单次") {
    // 下一个该时刻(今天若已过则明天)执行一次
    const now = new Date();
    const t = new Date();
    t.setHours(parseInt(hh, 10) || 0, parseInt(mm, 10) || 0, 0, 0);
    if (t <= now) t.setDate(t.getDate() + 1);
    const p = (x) => String(x).padStart(2, "0");
    return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`;
  }
  // 每天:全选/空 = 每天;否则按所选周几
  const days = f.days || [];
  if (!days.length || days.length === 7) return `${M} ${H} * * *`;
  const dow = days
    .map((d) => WEEKDAY_CRON[d])
    .filter((n) => n !== undefined)
    .sort((a, b) => a - b)
    .join(",");
  return `${M} ${H} * * ${dow}`;
}

async function submitAutomationForm() {
  const f = automationForm.value;
  if (!f.name.trim() || !f.prompt.trim()) return;
  if (!currentUserId.value) {
    automationError.value = "请先登录";
    return;
  }
  let activeRange = {};
  try {
    activeRange = parseAutomationDateRange(f.dateRange);
  } catch (e) {
    automationError.value = String((e && e.message) || e);
    return;
  }
  const payload = { name: f.name.trim(), prompt: f.prompt, schedule: buildSchedule(f), ...activeRange };
  if (f.frequency === "单次") payload.repeat = 1;
  try {
    await createJob(currentUserId.value, payload);
    automationFormOpen.value = false;
    await loadJobs();
  } catch (e) {
    automationError.value = String((e && e.message) || e);
  }
}

async function loadJobs() {
  if (!currentUserId.value) {
    jobs.value = [];
    return;
  }
  try {
    jobs.value = await listJobs(currentUserId.value);
  } catch {
    jobs.value = [];
  }
}

function jobIsPaused(job) {
  return job.enabled === false || !!job.paused_at || job.state === "paused";
}

async function removeJob(job) {
  if (!currentUserId.value) return;
  await deleteJob(currentUserId.value, job.id);
  await loadJobs();
}

async function toggleJobPaused(job) {
  if (!currentUserId.value) return;
  await setJobPaused(currentUserId.value, job.id, !jobIsPaused(job));
  await loadJobs();
}

// 把 run-now 的 SSE 事件映射到实时区(与主聊天的 applyTurnEvent 同构)
function applyJobLiveEvent(evt) {
  switch (evt.event) {
    case "message.delta":
      jobLiveAnswer.value += evt.delta || "";
      break;
    case "reasoning.available":
      if (evt.text) jobLiveProcess.value.push({ kind: "think", text: evt.text });
      break;
    case "tool.started":
      jobLiveProcess.value.push({ kind: "step", text: `调用工具 ${evt.tool || ""}`.trim() });
      if (evt.preview) jobLiveProcess.value.push({ kind: "cmd", text: evt.preview });
      break;
    case "tool.completed":
      if (evt.error) jobLiveProcess.value.push({ kind: "msg", text: `工具 ${evt.tool || ""} 执行出错` });
      break;
    case "run.completed":
      if (evt.output) jobLiveAnswer.value = evt.output;
      jobLiveStatus.value = "done";
      break;
    case "run.failed":
      jobLiveStatus.value = "failed";
      jobLiveError.value = evt.error || "运行失败";
      break;
    case "run.cancelled":
      jobLiveStatus.value = "failed";
      jobLiveError.value = "已中断";
      break;
    case "approval.request":
      jobLiveProcess.value.push({ kind: "msg", text: "需要审批一个操作(联调阶段暂未接入审批 UI)" });
      break;
    default:
      break;
  }
}

function stopLiveTimer() {
  if (jobLiveTimer) {
    clearInterval(jobLiveTimer);
    jobLiveTimer = null;
  }
}

function resetJobLive() {
  stopLiveTimer();
  jobLiveElapsed.value = 0;
  if (jobLiveAbort.value) {
    try { jobLiveAbort.value(); } catch { /* 忽略 */ }
    jobLiveAbort.value = null;
  }
  jobLiveRunning.value = false;
  jobLiveProcess.value = [];
  jobLiveAnswer.value = "";
  jobLiveError.value = "";
  jobLiveStatus.value = "idle";
}

// 后端旧版(无 run_id、无 run-now SSE)时的兜底:沿用轮询。
async function legacyPollJobOutput(job, beforeLatest) {
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, i === 0 ? 1000 : 2000));
    let runs = [];
    try {
      runs = await fetchJobOutput(currentUserId.value, job.id);
    } catch {
      /* 忽略,继续轮询 */
    }
    if (runs[0] && runs[0].timestamp !== beforeLatest) {
      jobOutputRuns.value = runs;
      jobLiveStatus.value = "done";
      break;
    }
  }
}

async function triggerJob(job) {
  if (!currentUserId.value || jobRunningId.value) return;
  jobRunningId.value = job.id;
  // 打开"运行记录"弹窗并进入实时模式
  resetJobLive();
  jobOutputJob.value = job;
  jobOutputRuns.value = [];
  jobOutputLoading.value = false;
  jobLiveStatus.value = "running";
  jobLiveRunning.value = true;
  jobLiveElapsed.value = 0;
  stopLiveTimer();
  jobLiveTimer = setInterval(() => { jobLiveElapsed.value += 1; }, 1000);
  jobOutputOpen.value = true;
  const finish = () => {
    stopLiveTimer();
    jobLiveRunning.value = false;
    jobRunningId.value = null;
  };
  // 兜底用:记录触发前最新记录时间戳
  let beforeLatest = "";
  try {
    const before = await fetchJobOutput(currentUserId.value, job.id);
    beforeLatest = before[0] ? before[0].timestamp : "";
  } catch {
    /* 忽略 */
  }
  try {
    const res = await runJobNowSync(currentUserId.value, job.id); // {run_id, status}
    const runId = res && res.run_id;
    if (!runId) {
      // 后端旧版:退回轮询
      await legacyPollJobOutput(job, beforeLatest);
      finish();
      return;
    }
    // 订阅既有的 /v1/runs/{run_id}/events,实时渲染过程
    jobLiveAbort.value = streamRunEvents(runId, {
      sessionKey: currentUserId.value,
      onEvent: (evt) => applyJobLiveEvent(evt),
      onError: (err) => {
        jobLiveStatus.value = "failed";
        jobLiveError.value = String((err && err.message) || err);
        finish();
      },
      onDone: () => {
        if (jobLiveStatus.value === "running") jobLiveStatus.value = "done";
        finish();
      }
    });
  } catch (e) {
    jobLiveStatus.value = "failed";
    jobLiveError.value = String((e && e.message) || e);
    finish();
  }
}

async function openJobOutput(job) {
  resetJobLive(); // 纯查看历史,清掉实时区
  jobOutputJob.value = job;
  jobOutputRuns.value = [];
  jobOutputOpen.value = true;
  jobOutputLoading.value = true;
  try {
    jobOutputRuns.value = await fetchJobOutput(currentUserId.value, job.id);
  } catch {
    jobOutputRuns.value = [];
  }
  jobOutputLoading.value = false;
}

function closeJobOutput() {
  resetJobLive(); // 断开 SSE(后端仍会跑完并落盘)
  jobOutputOpen.value = false;
  jobOutputJob.value = null;
  jobOutputRuns.value = [];
}

// 运行记录文件名(如 20260618_173120)格式化成可读时间
function formatRunTime(ts) {
  const m = String(ts).match(/^(\d{4})(\d{2})(\d{2})[_T]?(\d{2})(\d{2})(\d{2})?/);
  if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}${m[6] ? ":" + m[6] : ""}`;
  return String(ts);
}

function openExpertForm() {
  expertForm.value = {
    name: "",
    role: "",
    category: activeExpertCategory.value === "全部" ? "污水运营" : activeExpertCategory.value,
    description: "",
    color: "teal"
  };
  expertFormOpen.value = true;
}

function closeExpertForm() {
  expertFormOpen.value = false;
}

function submitExpertForm() {
  const name = expertForm.value.name.trim();
  const role = expertForm.value.role.trim();
  if (!name || !role) return;

  experts.value = [
    {
      name,
      role,
      category: expertForm.value.category,
      description: expertForm.value.description.trim() || "暂无描述，可稍后补充。",
      color: expertForm.value.color,
      initials: name.slice(0, 1),
      tags: [expertForm.value.category, role]
    },
    ...experts.value
  ];

  activeExpertCategory.value = expertForm.value.category;
  expertFormOpen.value = false;
}

function iconPath(name) {
  const paths = {
    tasks: ["M4 7h16M4 12h10M4 17h7"],
    checkSquare: ["M9 11l2 2 4-4", "M5 4h14v16H5z"],
    expert: ["M4 12h16", "M12 4v16", "M7 7l10 10M17 7 7 17"],
    skills: ["M14 4 20 10", "M5 19l9-9", "M13 5l6 6", "M4 20l4-1 11-11-3-3L5 16l-1 4Z"],
    plugins: ["M8 6V4a2 2 0 0 1 4 0v2h4v4h2a2 2 0 0 1 0 4h-2v6H8v-6H6a2 2 0 0 1 0-4h2V6Z"],
    automation: ["M12 6v6l4 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"],
    plus: ["M12 5v14M5 12h14"],
    search: ["m21 21-4.4-4.4M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4Z"],
    user: ["M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z"],
    folder: ["M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"],
    switch: ["M17 1v6h6M7 23v-6H1M20.5 9a9 9 0 0 0-15.4-3.7L1 9M3.5 15a9 9 0 0 0 15.4 3.7L23 15"],
    book: ["M4 19.5V4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5", "M8 7h8M8 11h6"],
    code: ["m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14"],
    file: ["M6 2h9l5 5v15H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z", "M14 2v6h6M8 13h8M8 17h6"],
    chart: ["M4 19V5M4 19h16M8 16v-5M12 16V8M16 16v-9"],
    mail: ["M4 4h16v16H4z", "m4 7 8 6 8-6"],
    link: ["M10 13a5 5 0 0 0 7.1 0l2.8-2.8a5 5 0 0 0-7.1-7.1L11 4.9", "M14 11a5 5 0 0 0-7.1 0l-2.8 2.8a5 5 0 0 0 7.1 7.1L13 19.1"],
    sliders: ["M4 7h8M16 7h4M14 5v4M4 17h4M12 17h8M10 15v4"],
    panelLeft: ["M4 5h16v14H4z", "M9 5v14"],
    spark: ["M12 3v4M12 17v4M5 12h4M15 12h4"],
    desktop: ["M4 5h16v11H4z", "M8 20h8M12 16v4"],
    trophy: ["M8 4h8v4a4 4 0 0 1-8 0V4Z", "M6 4H4v3a4 4 0 0 0 4 4M18 4h2v3a4 4 0 0 1-4 4", "M12 12v5M9 21h6M8 17h8"],
    at: ["M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8", "M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z"],
    terminal: ["M4 5h16v14H4z", "m7 9 3 3-3 3M12 15h5"],
    layers: ["M12 2 3 7l9 5 9-5-9-5Z", "M3 12l9 5 9-5M3 17l9 5 9-5"],
    grid: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
    palette: ["M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h3a6 6 0 0 0 0-12h-3Z", "M7 10h.01M9 6h.01M15 6h.01"],
    chevronRight: ["m9 6 6 6-6 6"],
    chevronDown: ["m6 9 6 6 6-6"],
    arrowLeft: ["m15 18-6-6 6-6", "M9 12h12"],
    paperclip: ["M21.4 11.6 12 21a6 6 0 1 1-8.5-8.5l10-10a4 4 0 1 1 5.7 5.7L9.7 17.7a2 2 0 0 1-2.8-2.8L15 6.8"],
    send: ["m22 2-7 20-4-9-9-4 20-7Z", "M22 2 11 13"],
    historyCheck: ["m6 12 4 4 8-8"],
    check: ["M9 11l2 2 4-4M5 7h.01M5 12h.01M5 17h.01M9 7h10M9 17h10"],
    github: ["M9 19c-5 1.5-5-2.5-7-3M15 22v-3.9a3.4 3.4 0 0 0-.9-2.6c3-.3 6.1-1.5 6.1-6.7a5.2 5.2 0 0 0-1.4-3.6 4.8 4.8 0 0 0-.1-3.6s-1.1-.3-3.7 1.4a12.8 12.8 0 0 0-6.7 0C5.7.3 4.6.6 4.6.6a4.8 4.8 0 0 0-.1 3.6 5.2 5.2 0 0 0-1.4 3.6c0 5.2 3.1 6.4 6.1 6.7a3.4 3.4 0 0 0-1 2.6V22"],
    heart: ["M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"],
    pen: ["M4 20h16M6 16l8-8 4 4-8 8H6v-4Z", "m14 8 2-2 4 4-2 2"],
    server: ["M5 4h14v6H5z", "M5 14h14v6H5z", "M8 7h.01M8 17h.01"],
    external: ["M14 3h7v7", "M10 14 21 3", "M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"],
    more: ["M12 5h.01M12 12h.01M12 19h.01"],
    star: ["M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9L7.5 14 3 9.6l6.2-.9L12 3Z"],
    download: ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"],
    gear: ["M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z", "M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2 3.5-.2-.1a1.7 1.7 0 0 0-1.9.3l-.4.2a1.7 1.7 0 0 0-1 1.6V23h-4v-.5a1.7 1.7 0 0 0-1-1.6l-.4-.2a1.7 1.7 0 0 0-1.9-.3l-.2.1-2-3.5.1-.1a1.7 1.7 0 0 0 .3-1.9l-.2-.5a1.7 1.7 0 0 0-1.4-1H3v-4h.4a1.7 1.7 0 0 0 1.4-1l.2-.5a1.7 1.7 0 0 0-.3-1.9L4.6 6l2-3.5.2.1a1.7 1.7 0 0 0 1.9-.3l.4-.2a1.7 1.7 0 0 0 1-1.6V1h4v.5a1.7 1.7 0 0 0 1 1.6l.4.2a1.7 1.7 0 0 0 1.9.3l.2-.1 2 3.5-.1.1a1.7 1.7 0 0 0-.3 1.9l.2.5a1.7 1.7 0 0 0 1.4 1h.4v4h-.4a1.7 1.7 0 0 0-1.4 1Z"],
    close: ["M6 6l12 12", "M18 6 6 18"],
    moon: ["M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z"],
    newspaper: ["M4 5h12v14H4z", "M16 8h4v9a2 2 0 0 1-2 2h-2", "M7 9h6M7 13h6M7 16h3"],
    language: ["M5 5h8M9 3v2M7 13c2.5-2.2 4-5 4.5-8", "M4 17l4-9 4 9M5.5 14h5", "M15 11h5M17.5 8v3M15 19c2.5-1.5 4.1-4 4.5-8"],
    clipboard: ["M8 4h8v4H8z", "M6 6H5v15h14V6h-1", "M9 13h6M9 17h4"],
    film: ["M5 4h14v16H5z", "M8 4v16M16 4v16M5 9h14M5 15h14"],
    calendar: ["M7 3v4M17 3v4M4 8h16M5 5h14v16H5z"],
    lightbulb: ["M9 18h6M10 22h4", "M8 14a6 6 0 1 1 8 0c-.8.7-1.4 1.7-1.5 3h-5c-.1-1.3-.7-2.3-1.5-3Z"],
    alarm: ["M6 4 3 7M18 4l3 3", "M12 8v5l3 2", "M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z"],
    hospital: ["M4 21V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14", "M9 21v-5h6v5", "M12 8v5M9.5 10.5h5"],
    message: ["M4 5h16v12H8l-4 4V5Z"],
    checklist: ["M9 6h11M9 12h11M9 18h11", "M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"],
    image: ["M4 5h16v14H4z", "m4 16 5-5 4 4 2-2 5 5", "M15 9h.01"],
    info: ["M12 11v5", "M12 8h.01", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"],
    cap: ["M22 9 12 4 2 9l10 5 10-5Z", "M6 11.5V16c0 1.6 2.7 3 6 3s6-1.4 6-3v-4.5", "M22 9v5"],
    copy: ["M9 9h10v10H9z", "M15 5H5v10"],
    spark: ["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"],
    square: ["M5 5h14v14H5z", "M8 16l8-8"],
    wave: ["M4 12c1.2-3 2.4-3 3.6 0s2.4 3 3.6 0 2.4-3 3.6 0 2.4 3 3.6 0"],
    kimi: ["M5 5h14v14H5z", "M15 8l-5 4 5 4"],
    deepseek: ["M5 7c4 1 8 1 14-2-2 4-6 7-11 7", "M5 17c4 1 8 1 14-2"],
    checkmark: ["M5 12l4 4 10-10"],
    database: ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z", "M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6", "M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"]
  };
  return paths[name] ?? paths.tasks;
}
</script>

<template>
  <div v-if="!currentUserId" class="login-screen" :data-theme="isDark ? 'dark' : 'light'">
    <form class="login-card" @submit.prevent="doLogin">
      <img class="login-logo" :src="brandSettings.logoDataUrl || workbuddyMark" alt="" />
      <h1>{{ brandSettings.companyName || 'TL-Agent' }}</h1>
      <p class="login-sub">请输入工号登录</p>
      <label class="login-field">
        <span>工号</span>
        <input v-model="loginInput.uid" type="text" placeholder="如 u1001" autocomplete="username" />
      </label>
      <label class="login-field">
        <span>显示名（可选）</span>
        <input v-model="loginInput.name" type="text" placeholder="如 张三" />
      </label>
      <p v-if="loginError" class="login-error">{{ loginError }}</p>
      <button class="login-button" type="submit">登 录</button>
      <p class="login-hint">工号将作为你的独立工作空间标识，仅限字母 / 数字 / 下划线 / 连字符</p>
    </form>
  </div>

  <div v-else class="app-shell" :data-theme="isDark ? 'dark' : 'light'">
    <aside class="sidebar">
      <div class="sidebar-brand-row">
        <div class="sidebar-brand">
          <strong>{{ brandSettings.companyName }}</strong>
        </div>
      </div>

      <div class="sidebar-search-row">
        <label class="search-box">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-for="path in iconPath('search')" :key="path" :d="path" />
          </svg>
          <input v-model="taskSearch" type="search" placeholder="搜索任务" autocomplete="off" />
        </label>
        <div class="task-filter">
          <button
            class="icon-button filter-button"
            :class="{ active: taskFilterOpen || activeTaskFilter !== 'all' }"
            type="button"
            :aria-label="`筛选任务：${activeTaskFilterLabel}`"
            :aria-expanded="taskFilterOpen"
            @click="taskFilterOpen = !taskFilterOpen"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in iconPath('sliders')" :key="path" :d="path" />
            </svg>
          </button>
          <div v-if="taskFilterOpen" class="task-filter-menu">
            <button
              v-for="option in taskFilterOptions"
              :key="option.key"
              type="button"
              :class="{ active: activeTaskFilter === option.key }"
              @click="selectTaskFilter(option.key)"
            >
              <span>{{ option.label }}</span>
              <svg v-if="activeTaskFilter === option.key" viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('checkmark')" :key="path" :d="path" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <nav class="sidebar-nav" aria-label="主导航">
        <button
          v-for="section in sections"
          :key="section.key"
          class="sidebar-nav-item"
          :class="{ active: activeSection === section.key }"
          type="button"
          @click="section.key === 'home' ? startNewTask() : selectSection(section.key)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-for="path in iconPath(section.icon)" :key="path" :d="path" />
          </svg>
          <span>{{ section.label }}</span>
        </button>
      </nav>

      <div v-if="filteredTasks.length" class="history-section" aria-label="历史任务">
        <h2>任务</h2>
        <div class="history-list">
          <div
            v-for="task in filteredTasks"
            :key="`${task.title}-${task.time}`"
            class="history-item"
            :class="{ active: activeTask === task.title }"
          >
            <button class="history-item-main" type="button" @click="selectTask(task)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('historyCheck')" :key="path" :d="path" />
              </svg>
              <input
                v-if="renamingTask === task"
                id="renameInput"
                v-model="renameText"
                class="history-rename-input"
                type="text"
                @click.stop
                @keydown.enter="commitRename(task)"
                @keydown.esc="renamingTask = null"
                @blur="commitRename(task)"
              />
              <span v-else>{{ task.title }}</span>
            </button>
            <time>{{ task.time }}</time>
            <button
              class="history-more"
              type="button"
              aria-label="更多操作"
              @click.stop="toggleTaskMenu(task, $event)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="5" cy="12" r="1.7" fill="currentColor" />
                <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                <circle cx="19" cy="12" r="1.7" fill="currentColor" />
              </svg>
            </button>
            <div v-if="taskMenuFor === task" class="history-menu" @click.stop>
              <button type="button" @click="startRename(task)">重命名</button>
              <button type="button" @click="pinTask(task)">置顶</button>
              <button type="button" class="danger" @click="deleteTask(task)">删除</button>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="empty-state">
        <span>暂无任务</span>
        <p>点击上方按钮开始新任务</p>
      </div>

      <div class="account-control">
        <div v-if="accountMenuOpen" class="account-menu" role="menu">
          <div class="account-menu-header">
            <img :src="workbuddyMark" alt="" />
            <span>{{ currentUserName || currentUserId }}</span>
            <button class="account-copy" type="button" aria-label="复制账号">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('copy')" :key="path" :d="path" />
              </svg>
            </button>
          </div>

          <div class="account-menu-list">
            <button class="account-menu-item" type="button" role="menuitem">
              <span>语言</span>
              <span class="account-menu-value">
                中文
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
                </svg>
              </span>
            </button>

            <div class="account-menu-item">
              <span>深色主题</span>
              <label class="switch" aria-label="深色主题开关">
                <input v-model="isDark" type="checkbox" />
                <span></span>
              </label>
            </div>

            <button class="account-menu-item" type="button" role="menuitem">
              <span>帮助与反馈</span>
            </button>
          </div>

          <button class="account-logout" type="button" @click="doLogout">
            退出登录
          </button>
        </div>

        <button
          class="account-card"
          type="button"
          aria-label="账号"
          :aria-expanded="accountMenuOpen"
          @click="accountMenuOpen = !accountMenuOpen"
        >
          <img :src="workbuddyMark" alt="" />
          <span>{{ currentUserName || currentUserId }}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
          </svg>
        </button>
      </div>
    </aside>

    <main class="workspace">
      <section v-show="activeSection === 'home'" class="screen home-screen active">
        <div class="home-hero">
          <img class="hero-mark" :src="workbuddyMark" alt="" />
          <p class="hello">你好，nding</p>
          <h2>开始描述你想要完成的任务</h2>
        </div>

        <div class="scenario-grid" aria-label="推荐场景">
          <button
            v-for="scenario in scenarios"
            :key="scenario.title"
            class="scenario-card"
            type="button"
            @click="useTemplate(scenario.template)"
          >
            <span class="scenario-icon" :class="scenario.tone">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath(scenario.icon)" :key="path" :d="path" />
              </svg>
            </span>
            <span class="scenario-body">
              <strong>{{ scenario.title }}</strong>
              <span class="scenario-desc">{{ scenario.description }}</span>
            </span>
          </button>
        </div>

        <section class="composer-panel" aria-label="任务输入">
          <textarea
            id="promptInput"
            v-model="prompt"
            rows="3"
            placeholder="输入消息，描述你的任务"
            @keydown="onPromptKeydown"
          ></textarea>
          <div v-if="selectedSkillObjects.length" class="composer-selected-skills" aria-label="已选择技能">
            <button
              v-for="skill in selectedSkillObjects"
              :key="skill.name"
              class="composer-skill-chip"
              type="button"
              :title="skill.description || skill.name"
              @click="toggleSelectedSkill(skill.name)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('skills')" :key="path" :d="path" />
              </svg>
              <span>{{ skill.name }}</span>
            </button>
          </div>
          <div v-if="selectedFiles.length" class="file-strip">
            <span v-for="file in selectedFiles" :key="`${file.name}-${file.size}`" class="file-pill">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('file')" :key="path" :d="path" />
              </svg>
              <span>{{ file.name }}</span>
            </span>
          </div>
          <div class="composer-footer">
            <div class="composer-tools">
              <div class="model-select">
                <button
                  class="model-select-trigger"
                  type="button"
                  :aria-expanded="modelSelectOpen"
                  @click="modelSelectOpen = !modelSelectOpen; skillSelectOpen = false; knowledgeSelectOpen = false; workspacePanelOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath(selectedModel.icon)" :key="path" :d="path" />
                  </svg>
                  <span>{{ selectedModel.name }}</span>
                  <svg class="model-select-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('chevronDown')" :key="path" :d="path" />
                  </svg>
                </button>

                <div v-if="modelSelectOpen" class="model-select-popover">
                  <header class="model-select-header">可选模型</header>
                  <div class="model-select-list">
                    <button
                      v-for="model in modelOptions"
                      :key="model.id"
                      class="model-select-item"
                      :class="{ active: selectedModel.id === model.id }"
                      type="button"
                      @click="pickModel(model)"
                    >
                      <span class="model-mark" :class="model.tone">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path v-for="path in iconPath(model.icon)" :key="path" :d="path" />
                        </svg>
                      </span>
                      <span class="model-name">{{ model.name }}</span>
                      <span v-if="model.badge" class="model-badge">{{ model.badge }}</span>
                      <span class="model-rate">{{ model.rate }}</span>
                      <svg v-if="selectedModel.id === model.id" class="model-check" viewBox="0 0 24 24" aria-hidden="true">
                        <path v-for="path in iconPath('checkmark')" :key="path" :d="path" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>

              <button
                class="expert-pick-button"
                :class="{ active: selectedExpert || selectedTeam }"
                type="button"
                @click="selectSection('experts')"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('cap')" :key="path" :d="path" />
                </svg>
                <span>{{ selectedTeam ? `团队：${selectedTeam.name}` : (selectedExpert ? selectedExpert.role : "选择专家") }}</span>
                <span
                  v-if="selectedExpert || selectedTeam"
                  class="expert-pick-clear"
                  role="button"
                  aria-label="清除"
                  @click.stop="selectedTeam ? clearTeam() : clearExpert()"
                >✕</span>
              </button>
              <div class="skill-select">
                <button
                  class="skill-select-trigger"
                  type="button"
                  :class="{ 'has-selection': selectedSkillNames.length }"
                  :aria-expanded="skillSelectOpen"
                  @click="skillSelectOpen = !skillSelectOpen; modelSelectOpen = false; knowledgeSelectOpen = false; workspacePanelOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('skills')" :key="path" :d="path" />
                  </svg>
                  <span>{{ selectedSkillNames.length ? `已选 ${selectedSkillNames.length} 个技能` : "选择技能" }}</span>
                  <svg class="skill-select-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('chevronDown')" :key="path" :d="path" />
                  </svg>
                </button>
                <div v-if="skillSelectOpen" class="skill-select-popover">
                  <label class="skill-select-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('search')" :key="path" :d="path" />
                    </svg>
                    <input v-model="skillSelectSearch" type="search" placeholder="搜索已安装技能" />
                  </label>
                  <div class="skill-select-list">
                    <button
                      v-for="skill in skillSelectItems"
                      :key="skill.name"
                      type="button"
                      class="skill-select-item"
                      :class="{ active: selectedSkillNames.includes(skill.name) }"
                      @click="toggleSelectedSkill(skill.name)"
                    >
                      <span class="skill-logo" :class="skill.color">{{ skill.initials }}</span>
                      <span class="skill-select-meta">
                        <strong>{{ skill.name }}</strong>
                        <span>{{ skill.description }}</span>
                      </span>
                      <span v-if="selectedSkillNames.includes(skill.name)" class="skill-select-tick">✓</span>
                    </button>
                    <p v-if="!skillSelectItems.length" class="skill-select-empty">
                      还没有已安装技能,去技能市场安装
                    </p>
                  </div>
                  <button
                    class="skill-select-import"
                    type="button"
                    @click="skillSelectOpen = false; selectSection('skills')"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('download')" :key="path" :d="path" />
                    </svg>
                    管理技能
                  </button>
                </div>
              </div>
              <div class="knowledge-select">
                <button
                  class="knowledge-select-trigger"
                  type="button"
                  :aria-expanded="knowledgeSelectOpen"
                  @click="knowledgeSelectOpen = !knowledgeSelectOpen; modelSelectOpen = false; skillSelectOpen = false; workspacePanelOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('database')" :key="path" :d="path" />
                  </svg>
                  <span>{{ selectedKnowledgeBase ? selectedKnowledgeBase.name : "知识库" }}</span>
                  <svg class="knowledge-select-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('chevronDown')" :key="path" :d="path" />
                  </svg>
                </button>
                <div v-if="knowledgeSelectOpen" class="knowledge-select-popover">
                  <label class="knowledge-select-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('search')" :key="path" :d="path" />
                    </svg>
                    <input v-model="knowledgeSelectSearch" type="search" placeholder="搜索知识库" />
                  </label>
                  <div class="knowledge-select-list">
                    <button
                      v-for="knowledgeBase in knowledgeSelectItems"
                      :key="knowledgeBase.name"
                      type="button"
                      class="knowledge-select-item"
                      :class="{ active: selectedKnowledgeBase && selectedKnowledgeBase.name === knowledgeBase.name }"
                      @click="pickKnowledgeBase(knowledgeBase)"
                    >
                      <span class="skill-logo" :class="knowledgeBase.color">{{ knowledgeBase.initials }}</span>
                      <span class="knowledge-select-meta">
                        <strong>{{ knowledgeBase.name }}</strong>
                        <span>{{ knowledgeBase.category }} · {{ knowledgeBase.documentCount }} 份资料 · {{ knowledgeBase.owner }}</span>
                        <em>{{ knowledgeBase.description }}</em>
                      </span>
                    </button>
                    <p v-if="!knowledgeSelectItems.length" class="knowledge-select-empty">没有匹配的知识库</p>
                  </div>
                  <button class="knowledge-refresh-button" type="button" @click="refreshManagedCatalog">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('switch')" :key="path" :d="path" />
                    </svg>
                    刷新后台知识库
                  </button>
                </div>
              </div>
              <div class="workspace-control">
                <button
                  class="icon-button workspace-toggle"
                  :class="{ active: workspacePanelOpen }"
                  type="button"
                  aria-label="工作目录"
                  :aria-expanded="workspacePanelOpen"
                  @click="workspacePanelOpen = !workspacePanelOpen; modelSelectOpen = false; skillSelectOpen = false; knowledgeSelectOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('folder')" :key="path" :d="path" />
                  </svg>
                </button>
                <div v-if="workspacePanelOpen" class="workspace-popover">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('folder')" :key="path" :d="path" />
                  </svg>
                  <span>{{ workspacePath }}</span>
                  <button type="button" @click="switchWorkspace">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('switch')" :key="path" :d="path" />
                    </svg>
                    切换
                  </button>
                </div>
              </div>
              <label class="icon-button file-button" aria-label="选择文件">
                <input type="file" multiple @change="onFilesChange" />
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('paperclip')" :key="path" :d="path" />
                </svg>
              </label>
            </div>
            <button class="send-button" type="button" aria-label="发送" @click="submitPrompt">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('send')" :key="path" :d="path" />
              </svg>
            </button>
          </div>
        </section>
      </section>

      <section v-show="activeSection === 'task'" class="screen task-screen active">
        <header class="workspace-header">
          <div>
            <span class="eyebrow">任务执行台</span>
            <h1>{{ activeTask }}</h1>
          </div>
          <div class="header-actions">
            <button class="ghost-button" type="button">暂停</button>
            <button class="solid-button" type="button">导出结果</button>
          </div>
        </header>

        <div class="workbench">
          <section class="conversation">
            <!-- 真实多轮对话 -->
            <template v-if="liveConversation">
              <template v-for="(turn, ti) in liveConversation.turns" :key="ti">
                <article class="message user">
                  <div v-if="liveConversation.skillObjects && liveConversation.skillObjects.length" class="message-skill-strip">
                    <span v-for="skill in liveConversation.skillObjects" :key="skill.name">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path v-for="path in iconPath('skills')" :key="path" :d="path" />
                      </svg>
                      {{ skill.name }}
                    </span>
                  </div>
                  <p>{{ turn.user }}</p>
                </article>
                <article class="message assistant">
                  <div class="message-head">
                    <img :src="workbuddyMark" alt="" />
                    <span class="message-name">{{ brandSettings.companyName }}</span>
                  </div>

                  <button
                    v-if="turn.process.length"
                    class="process-toggle"
                    type="button"
                    :class="{ open: turn.expanded }"
                    :aria-expanded="turn.expanded"
                    @click="turn.expanded = !turn.expanded"
                  >
                    <svg class="process-caret" viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
                    </svg>
                    <span>
                      <strong>{{ turn.process.filter((s) => s.kind === 'step').length }}</strong> 个工具调用，
                      <strong>{{ turn.process.length }}</strong> 条过程消息
                    </span>
                  </button>

                  <div v-if="turn.expanded" class="process-detail">
                    <template v-for="(step, index) in turn.process" :key="index">
                      <div v-if="step.kind === 'think'" class="process-think">{{ step.text }}</div>
                      <p v-else-if="step.kind === 'msg'" class="process-msg">{{ step.text }}</p>
                      <div v-else-if="step.kind === 'skill'" class="process-skill">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path v-for="path in iconPath('skills')" :key="path" :d="path" />
                        </svg>
                        {{ step.text }}
                      </div>
                      <div v-else-if="step.kind === 'step'" class="process-step">{{ step.text }}</div>
                      <div v-else-if="step.kind === 'cmd'" class="process-cmd">
                        <span>&gt;_</span>{{ step.text }}
                      </div>
                    </template>
                  </div>

                  <div class="answer">
                    <p v-if="turn.status === 'failed'" class="answer-intro">执行失败：{{ turn.error || "未知错误" }}</p>
                    <div v-else-if="turn.answer" class="answer-md" v-html="renderMarkdown(turn.answer)"></div>
                    <p v-else class="answer-intro">正在执行，请稍候…</p>
                  </div>
                </article>
              </template>
            </template>

            <!-- 历史 / 示例任务(mock) -->
            <template v-else>
              <article class="message user">
                <p>{{ activeConversation.prompt }}</p>
              </article>
              <article class="message assistant">
                <div class="message-head">
                  <img :src="workbuddyMark" alt="" />
                  <span class="message-name">{{ brandSettings.companyName }}</span>
                </div>

                <button
                  class="process-toggle"
                  type="button"
                  :class="{ open: processExpanded }"
                  :aria-expanded="processExpanded"
                  @click="processExpanded = !processExpanded"
                >
                  <svg class="process-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
                  </svg>
                  <span>
                    <strong>{{ activeConversation.tools }}</strong> 个工具调用，
                    <strong>{{ activeConversation.messages }}</strong> 条过程消息
                  </span>
                </button>

                <div v-if="processExpanded" class="process-detail">
                  <template v-for="(step, index) in activeConversation.process" :key="index">
                    <div v-if="step.kind === 'think'" class="process-think">{{ step.text }}</div>
                    <p v-else-if="step.kind === 'msg'" class="process-msg">{{ step.text }}</p>
                    <div v-else-if="step.kind === 'skill'" class="process-skill">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path v-for="path in iconPath('skills')" :key="path" :d="path" />
                      </svg>
                      {{ step.text }}
                    </div>
                    <div v-else-if="step.kind === 'step'" class="process-step">{{ step.text }}</div>
                    <div v-else-if="step.kind === 'cmd'" class="process-cmd">
                      <span>&gt;_</span>{{ step.text }}
                    </div>
                  </template>
                </div>

                <div class="answer">
                  <p class="answer-intro">{{ activeConversation.summary.intro }}</p>
                  <h2 v-if="activeConversation.summary.title">{{ activeConversation.summary.title }}</h2>
                  <template v-for="section in activeConversation.summary.sections" :key="section.heading">
                    <h3>{{ section.heading }}</h3>
                    <ul>
                      <li v-for="item in section.items" :key="item">{{ item }}</li>
                    </ul>
                  </template>
                </div>
              </article>
            </template>
          </section>
        </div>
        <div v-if="liveConversation" class="followup-composer">
          <textarea
            v-model="followupPrompt"
            class="followup-input"
            rows="1"
            placeholder="继续追问…（Ctrl+Enter 发送）"
            @keydown="onFollowupKeydown"
          ></textarea>
          <button class="send-button followup-send" type="button" aria-label="发送" @click="sendFollowup">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in iconPath('send')" :key="path" :d="path" />
            </svg>
          </button>
        </div>
      </section>

      <section v-show="activeSection === 'experts'" class="screen experts-screen active">
        <div class="experts-layout">
          <section class="experts-main">
            <div class="experts-topbar">
              <nav class="experts-mode-tabs" aria-label="能力类型">
                <button class="active" type="button">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('expert')" :key="path" :d="path" />
                  </svg>
                  专家
                </button>
              </nav>

              <div class="experts-header-actions">
                <label class="expert-search">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('search')" :key="path" :d="path" />
                  </svg>
                  <input
                    v-model="expertSearch"
                    type="search"
                    :placeholder="activeExpertView === 'teams' ? '搜索专家团名称或描述' : '搜索专家职称或描述'"
                  />
                </label>
                <span class="catalog-readonly-badge">后台发布</span>
              </div>
            </div>

            <header class="experts-header">
              <div>
                <h1>
                  <button
                    type="button"
                    :class="{ active: activeExpertView === 'experts' }"
                    @click="activeExpertView = 'experts'"
                  >
                    专家
                  </button>
                  <button
                    type="button"
                    :class="{ active: activeExpertView === 'teams' }"
                    @click="activeExpertView = 'teams'"
                  >
                    专家团
                  </button>
                </h1>
              </div>
            </header>

            <div class="expert-filter-row">
              <nav class="expert-tabs" aria-label="专家分类">
                <button
                  v-for="category in expertCategories"
                  :key="category.key"
                  type="button"
                  :class="{ active: activeExpertCategory === category.key }"
                  @click="activeExpertCategory = category.key"
                >
                  {{ category.key }}
                  <span v-if="category.count">({{ category.count }})</span>
                </button>
              </nav>
              <div class="expert-sort-tabs" aria-label="专家排序">
                <button class="active" type="button">最热</button>
                <button type="button">最新</button>
              </div>
            </div>

            <div
              v-if="activeExpertView === 'experts' && filteredExperts.length"
              class="expert-card-grid"
            >
              <article v-for="expert in filteredExperts" :key="expert.name" class="expert-card">
                <header class="expert-card-header">
                  <span class="expert-avatar" :class="expert.color">{{ expert.initials }}</span>
                  <span class="expert-title-group">
                    <h2>{{ expert.role }}</h2>
                    <em>{{ expert.name }}</em>
                  </span>
                  <button
                    class="expert-summon-button"
                    :class="{ active: selectedExpert && selectedExpert.name === expert.name }"
                    type="button"
                    @click="summonExpert(expert)"
                  >
                    {{ selectedExpert && selectedExpert.name === expert.name ? "已召唤" : "召唤" }}
                  </button>
                </header>
                <p>{{ expert.description }}</p>
                <div class="expert-tag-row" aria-label="专家标签">
                  <span v-for="tag in expert.tags ?? [expert.category, expert.role]" :key="tag">{{ tag }}</span>
                </div>
              </article>
            </div>
            <div
              v-else-if="activeExpertView === 'teams' && filteredExpertTeams.length"
              class="expert-card-grid expert-team-grid"
            >
              <article v-for="team in filteredExpertTeams" :key="team.name" class="expert-card expert-team-card">
                <header class="expert-card-header">
                  <span class="expert-avatar" :class="team.color">{{ team.initials }}</span>
                  <span class="expert-title-group">
                    <h2>{{ team.name }}</h2>
                    <em>{{ team.owner }}</em>
                  </span>
                  <button
                    class="expert-summon-button"
                    :class="{ active: selectedTeam && selectedTeam.name === team.name }"
                    type="button"
                    @click="summonTeam(team)"
                  >
                    {{ selectedTeam && selectedTeam.name === team.name ? "已召唤" : "召唤" }}
                  </button>
                </header>
                <p>{{ team.description }}</p>
                <div class="expert-member-line">成员：{{ team.members.join("、") }}</div>
                <div class="expert-tag-row" aria-label="专家团标签">
                  <span v-for="tag in team.tags" :key="tag">{{ tag }}</span>
                </div>
              </article>
            </div>
            <div v-else class="expert-empty">
              <p>{{ activeExpertView === "teams" ? "没有匹配的专家团，换个关键词或分类试试。" : "没有匹配的专家，换个关键词试试。" }}</p>
            </div>
          </section>

          <aside class="ranking-panel">
            <div class="ranking-title">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('trophy')" :key="path" :d="path" />
              </svg>
              <div>
                <h2>专家排行榜</h2>
                <p>基于专家使用频率与好评率排名</p>
              </div>
            </div>

            <div class="ranking-list">
              <article
                v-for="([name, role, initials, color], index) in expertRanking"
                :key="name"
                class="ranking-item"
                :class="{ podium: index < 3 }"
              >
                <strong>No.{{ index + 1 }}</strong>
                <span class="ranking-avatar" :class="color">{{ initials }}</span>
                <div>
                  <h3>{{ name }}</h3>
                  <p>{{ role }}</p>
                </div>
              </article>
            </div>
          </aside>
        </div>
      </section>

      <section v-show="activeSection === 'skills'" class="screen skill-screen active">
        <header class="skill-page-header">
          <div>
            <h1>技能</h1>
            <p>赋予 {{ brandSettings.companyName }} 更强大的能力</p>
          </div>

          <div class="skill-header-actions">
            <label class="skill-search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('search')" :key="path" :d="path" />
              </svg>
              <input v-model="skillSearch" type="search" placeholder="搜索技能" />
            </label>
          </div>
        </header>

        <section class="skill-installed-block" aria-label="已安装技能">
          <div class="skill-section-title">
            <h2>已安装 <span>{{ installedCount }}</span></h2>
          </div>

          <div v-if="installedSkills.length" class="installed-skill-grid">
            <article
              v-for="skill in visibleInstalledSkills"
              :key="skill.name"
              class="installed-skill-card"
            >
              <span class="skill-logo" :class="skill.color">{{ skill.initials }}</span>
              <div>
                <h3>
                  {{ skill.name }}
                  <span v-if="skill.category">{{ skill.category }}</span>
                </h3>
                <p>{{ skill.description }}</p>
              </div>
              <button class="skill-uninstall-btn" type="button" @click="toggleInstallSkill(skill.name)">
                移除
              </button>
            </article>
          </div>
          <p v-else class="skill-empty-hint">
            还没有安装技能。在下方「技能市场」挑选并安装，安装后即可在聊天框「选择技能」里随时调用。
          </p>

          <button
            v-if="filteredInstalledSkills.length > 4"
            class="show-more-skills"
            type="button"
            @click="showAllInstalled = !showAllInstalled"
          >
            {{ showAllInstalled ? "收起" : "显示更多" }}
          </button>
        </section>

        <section class="skill-market-block" aria-label="技能市场">
          <div class="skill-section-title">
            <h2>技能市场 <span>{{ allSkills.length }}</span></h2>
          </div>

          <div class="skill-filter-panel">
            <div class="skill-category-row" aria-label="技能分类">
              <button
                v-for="category in skillMarketCategories"
                :key="category"
                type="button"
                :class="{ active: activeSkillCategory === category }"
                @click="activeSkillCategory = category"
              >
                {{ category }}
              </button>
            </div>
          </div>

          <div class="skill-directory-grid">
            <article v-for="skill in currentSkillItems" :key="skill.name" class="skill-directory-item">
              <span class="skill-logo" :class="skill.color">{{ skill.initials }}</span>
              <div>
                <h3>{{ skill.name }}</h3>
                <p>{{ skill.description }}</p>
                <span class="skill-cat-tag">{{ skillDisplayCat(skill) }}</span>
              </div>
              <button
                class="skill-install-btn"
                type="button"
                :class="{ installed: isSkillInstalled(skill.name) }"
                @click="toggleInstallSkill(skill.name)"
              >
                {{ isSkillInstalled(skill.name) ? "已安装" : "安装" }}
              </button>
            </article>
            <p v-if="!currentSkillItems.length" class="skill-empty-hint">没有匹配的技能</p>
          </div>
        </section>
      </section>

      <section v-show="activeSection === 'plugins'" class="screen active">
        <header class="workspace-header">
          <div>
            <span class="eyebrow">Connectors</span>
            <h1>插件</h1>
          </div>
          <button class="solid-button" type="button">添加插件</button>
        </header>
        <div class="integration-grid">
          <article v-for="[name, description, connected] in integrations" :key="name" class="integration-card">
            <strong>{{ name }}</strong>
            <p>{{ description }}</p>
            <span :class="{ connected }">{{ connected ? "已连接" : "未连接" }}</span>
          </article>
        </div>
      </section>

      <section v-show="activeSection === 'automation'" class="screen automation-screen active">
        <header class="automation-header">
          <div>
            <h1>自动化</h1>
            <p>管理自动化任务并查看近期运行记录。</p>
          </div>
          <button class="automation-add-button" type="button" @click="openAutomationForm()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in iconPath('plus')" :key="path" :d="path" />
            </svg>
            添加
          </button>
        </header>

        <section v-if="jobs.length" class="automation-jobs-section" aria-label="我的定时任务">
          <h2>我的定时任务</h2>
          <div class="automation-jobs-list">
            <div
              v-for="job in jobs"
              :key="job.id"
              class="automation-job-card"
              :class="{ paused: jobIsPaused(job) }"
            >
              <div class="automation-job-main">
                <strong>{{ job.name }}</strong>
                <span class="automation-job-sched">{{ job.schedule_display || job.schedule }}</span>
                <em v-if="jobIsPaused(job)" class="automation-job-paused">已暂停</em>
              </div>
              <div class="automation-job-actions">
                <button type="button" @click="openJobOutput(job)">查看记录</button>
                <button type="button" :disabled="jobRunningId === job.id" @click="triggerJob(job)">
                  {{ jobRunningId === job.id ? "执行中…" : "立即运行" }}
                </button>
                <button type="button" @click="toggleJobPaused(job)">{{ jobIsPaused(job) ? "恢复" : "暂停" }}</button>
                <button type="button" class="danger" @click="removeJob(job)">删除</button>
              </div>
            </div>
          </div>
        </section>

        <section class="automation-template-section" aria-label="自动化模板">
          <h2>从模板入手</h2>
          <div class="automation-template-grid">
            <button
              v-for="template in automationTemplates"
              :key="template.title"
              class="automation-template-card"
              type="button"
              @click="openAutomationForm(template)"
            >
              <span class="automation-template-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath(template.icon)" :key="path" :d="path" />
                </svg>
              </span>
              <span>
                <strong>{{ template.title }}</strong>
                <em>{{ template.description }}</em>
              </span>
            </button>
          </div>
        </section>
      </section>
    </main>

    <Teleport to="body">
      <div v-if="mcpPanelOpen" class="mcp-overlay" @click.self="closeMcpPanel">
        <section class="mcp-modal" role="dialog" aria-modal="true" aria-labelledby="mcpTitle">
          <header class="mcp-modal-header">
            <span class="mcp-header-icon">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('server')" :key="path" :d="path" />
              </svg>
            </span>
            <div>
              <h2 id="mcpTitle">MCP 服务管理</h2>
              <p>安装 MCP 服务，为 AI 扩展更多工具能力</p>
            </div>
            <button v-if="mcpMode === 'list'" class="mcp-config-button" type="button" @click="openMcpPanel('editor')">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('gear')" :key="path" :d="path" />
              </svg>
              配置 MCP
            </button>
            <button class="mcp-close-button" type="button" aria-label="关闭 MCP 服务管理" @click="closeMcpPanel">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <div v-if="mcpMode === 'list'" class="mcp-list-view">
            <div class="mcp-search-row">
              <label class="mcp-search">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('search')" :key="path" :d="path" />
                </svg>
                <input type="search" placeholder="搜索服务器..." />
              </label>
              <button class="mcp-hub-button" type="button">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('external')" :key="path" :d="path" />
                </svg>
                MCP Hub
              </button>
            </div>

            <div class="mcp-empty-state">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('server')" :key="path" :d="path" />
              </svg>
              <h3>暂无 MCP 服务器</h3>
              <p>点击配置按钮添加 MCP 服务器</p>
              <button type="button" @click="openMcpPanel('editor')">配置</button>
            </div>
          </div>

          <div v-else class="mcp-editor-view">
            <div class="mcp-editor-toolbar">
              <button class="mcp-back-button" type="button" @click="openMcpPanel('list')">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('arrowLeft')" :key="path" :d="path" />
                </svg>
                返回 MCP 列表
              </button>
              <div>
                <button class="mcp-cancel-button" type="button" @click="openMcpPanel('list')">取消</button>
                <button class="mcp-save-button" type="button">保存</button>
              </div>
            </div>

            <div class="mcp-config-path">配置文件路径：C:\Users\15475\.workbuddy\mcp.json</div>
            <div class="mcp-code-editor" aria-label="MCP 配置预览">
              <ol>
                <li><span>{</span></li>
                <li><span>  "mcpServers": {}</span></li>
                <li><span>}</span></li>
              </ol>
            </div>
          </div>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="automationFormOpen" class="automation-form-overlay" @click.self="closeAutomationForm">
        <section class="automation-form-modal" role="dialog" aria-modal="true" aria-labelledby="automationFormTitle">
          <h2 id="automationFormTitle">添加自动化任务</h2>

          <div class="automation-form-body">
            <label class="automation-field">
              <span>名称</span>
              <input v-model="automationForm.name" type="text" placeholder="自动化任务名称" />
            </label>

            <label class="automation-field">
              <span>提示词</span>
              <div class="automation-prompt-box">
                <textarea v-model="automationForm.prompt" rows="6" placeholder="输入自动化任务提示词"></textarea>
              </div>
            </label>

            <div class="automation-field">
              <span>执行频率</span>
              <div class="automation-frequency-tabs">
                <button
                  v-for="frequency in ['每天', '按间隔', '单次']"
                  :key="frequency"
                  type="button"
                  :class="{ active: automationForm.frequency === frequency }"
                  @click="automationForm.frequency = frequency"
                >
                  {{ frequency }}
                </button>
              </div>
            </div>

            <div class="automation-schedule-row">
              <label v-if="automationForm.frequency !== '按间隔'" class="automation-time-input" aria-label="执行时间">
                <input v-model="automationForm.time" type="time" />
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('alarm')" :key="path" :d="path" />
                </svg>
              </label>
              <div v-if="automationForm.frequency === '每天'" class="automation-day-buttons" aria-label="执行日期">
                <button
                  v-for="day in ['周一', '周二', '周三', '周四', '周五', '周六', '周日']"
                  :key="day"
                  type="button"
                  :class="{ active: automationForm.days.includes(day) }"
                  @click="toggleAutomationDay(day)"
                >
                  {{ day }}
                </button>
              </div>
              <div v-else-if="automationForm.frequency === '按间隔'" class="automation-interval-input">
                <span>每隔</span>
                <input v-model.number="automationForm.intervalValue" type="number" min="1" />
                <select v-model="automationForm.intervalUnit">
                  <option value="分钟">分钟</option>
                  <option value="小时">小时</option>
                </select>
                <span>执行一次</span>
              </div>
              <span v-else-if="automationForm.frequency === '单次'" class="automation-once-hint">将在下一个该时刻执行一次</span>
            </div>

            <label class="automation-field">
              <span>生效日期区间 <em>（可选，留空表示始终生效。）</em></span>
              <input v-model="automationForm.dateRange" type="text" placeholder="例：2026-07-01 至 2026-12-31" />
            </label>
          </div>

          <p v-if="automationError" class="automation-error">{{ automationError }}</p>

          <footer class="automation-form-footer">
            <button class="automation-cancel-button" type="button" @click="closeAutomationForm">取消</button>
            <button
              class="automation-submit-button"
              type="button"
              :disabled="!automationForm.name.trim() || !automationForm.prompt.trim()"
              @click="submitAutomationForm"
            >
              添加
            </button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="jobOutputOpen" class="automation-form-overlay" @click.self="closeJobOutput">
        <section class="job-output-modal" role="dialog" aria-modal="true">
          <header class="job-output-header">
            <h2>运行记录 · {{ jobOutputJob ? jobOutputJob.name : "" }}</h2>
            <button class="job-output-close" type="button" aria-label="关闭" @click="closeJobOutput">✕</button>
          </header>
          <div class="job-output-body">
            <!-- 实时执行区(点「立即运行」后,经 /v1/runs/{run_id}/events 流式渲染) -->
            <div v-if="jobLiveStatus !== 'idle'" class="job-live" :class="jobLiveStatus">
              <div class="job-live-status">
                <span v-if="jobLiveRunning" class="job-live-dot" aria-hidden="true"></span>
                <span>{{ jobLiveRunning ? `执行中…（已 ${jobLiveElapsed}s）` : (jobLiveStatus === "done" ? "本次完成" : "本次失败") }}</span>
              </div>
              <div v-if="jobLiveProcess.length" class="job-live-process">
                <div v-for="(p, i) in jobLiveProcess" :key="i" class="job-live-step" :class="p.kind">{{ p.text }}</div>
              </div>
              <div v-if="jobLiveAnswer" class="job-live-answer answer-md" v-html="renderMarkdown(jobLiveAnswer)"></div>
              <p v-if="jobLiveError" class="job-live-error">{{ jobLiveError }}</p>
              <p v-else-if="jobLiveRunning && !jobLiveProcess.length && !jobLiveAnswer" class="job-output-empty">
                已提交，正在执行…（已 {{ jobLiveElapsed }} 秒；首步要等模型首个响应，复杂任务可能 1–2 分钟）
              </p>
            </div>

            <!-- 历史记录(点「查看记录」时显示) -->
            <template v-if="jobLiveStatus === 'idle'">
              <p v-if="jobOutputLoading" class="job-output-empty">加载中…</p>
              <p v-else-if="!jobOutputRuns.length" class="job-output-empty">
                还没有运行记录。任务到点、或点「立即运行」后会产生记录。
              </p>
              <div v-for="(run, i) in jobOutputRuns" :key="i" class="job-output-run">
                <div class="job-output-time">{{ formatRunTime(run.timestamp) }}</div>
                <div class="job-output-content answer-md" v-html="renderMarkdown(run.content)"></div>
              </div>
            </template>
          </div>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="expertFormOpen" class="mcp-overlay" @click.self="closeExpertForm">
        <section class="expert-modal" role="dialog" aria-modal="true" aria-labelledby="expertFormTitle">
          <header class="expert-modal-header">
            <span class="expert-avatar preview" :class="expertForm.color">
              {{ expertForm.name.trim().slice(0, 1) || "新" }}
            </span>
            <div>
              <h2 id="expertFormTitle">新增专家</h2>
              <p>为团队添加一个新的智能体专家</p>
            </div>
            <button class="mcp-close-button" type="button" aria-label="关闭新增专家" @click="closeExpertForm">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <div class="expert-form">
            <label class="expert-field">
              <span>专家昵称 <em>*</em></span>
              <input v-model="expertForm.name" type="text" maxlength="12" placeholder="例如：工艺管家" />
            </label>
            <label class="expert-field">
              <span>职位 / 角色 <em>*</em></span>
              <input v-model="expertForm.role" type="text" maxlength="20" placeholder="例如：污水工艺专家" />
            </label>
            <label class="expert-field">
              <span>所属分类</span>
              <select v-model="expertForm.category">
                <option v-for="key in expertCategoryKeys.slice(1)" :key="key" :value="key">{{ key }}</option>
              </select>
            </label>
            <label class="expert-field">
              <span>一句话描述</span>
              <textarea
                v-model="expertForm.description"
                rows="3"
                maxlength="80"
                placeholder="描述这位专家擅长的工作..."
              ></textarea>
            </label>
            <div class="expert-field">
              <span>头像配色</span>
              <div class="expert-color-picker">
                <button
                  v-for="color in expertColors"
                  :key="color"
                  type="button"
                  class="expert-color-dot"
                  :class="[color, { active: expertForm.color === color }]"
                  :aria-label="`配色 ${color}`"
                  @click="expertForm.color = color"
                ></button>
              </div>
            </div>
          </div>

          <footer class="expert-modal-footer">
            <button class="mcp-cancel-button" type="button" @click="closeExpertForm">取消</button>
            <button
              class="expert-save-button"
              type="button"
              :disabled="!expertForm.name.trim() || !expertForm.role.trim()"
              @click="submitExpertForm"
            >
              添加专家
            </button>
          </footer>
        </section>
      </div>
    </Teleport>
  </div>
</template>
