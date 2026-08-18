<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import {
  startRun,
  stopRun,
  fetchRunStatus,
  fetchArtifactMetadata,
  streamRunEvents,
  uploadAttachment,
  fetchWebConversations,
  saveWebConversations,
  exportWebConversation,
  fetchRankedExperts,
  recordExpertUse,
  fetchSkills,
  fetchMySkills,
  saveMySkills,
  fetchUserPreferences,
  saveUserPreferences,
  submitUserFeedback,
  fetchModels,
  listJobs,
  fetchJobDatabaseOptions,
  createJob,
  updateJob,
  deleteJob,
  setJobPaused,
  runJobNowSync,
  fetchJobOutput,
  deleteJobRuns,
  fetchJobRunConversation,
  downloadJobOutputArchive,
  loginWebUser,
  fetchCurrentWebUser,
  logoutWebUser,
  saveBusinessWorkflowSkill,
  deleteBusinessWorkflowSkill,
  fetchBusinessWorkflowCategories,
  createBusinessWorkflowCategory,
  renameBusinessWorkflowCategory,
  deleteBusinessWorkflowCategory,
  updateBusinessWorkflowCategory
} from "./api/runsClient";
import { disposeAnswerCharts, exportAnswerChartPngs, renderAnswerCharts, renderAnswerMarkdown } from "./answerCharts";
import { composeExpertInstructions, composeTeamInstructions, defaultBrandSettings, fetchAdminCatalog, mergeByName, SYSTEM_SKILL_CATEGORY } from "./catalogStore";
import { seedExperts } from "./catalogSeeds";
import { SUPPORTED_LOCALES, translate } from "./i18n";
import { localizedSkillDescription, localizedSkillName } from "./resourceLocalization";
import { localizedSkillSummary } from "./skillSummaries";
import ArtifactCards from "./components/ArtifactCards.vue";
import WorkspaceInspector from "./components/WorkspaceInspector.vue";
import DatabaseScopeGroup from "./components/DatabaseScopeGroup.vue";
import { useApprovalFlow } from "./features/approval/useApprovalFlow";
import { useConversationShare } from "./features/share/useConversationShare";
import workbuddyMark from "./assets/workbuddy-mark.svg";
import deleteIcon from "./assets/icon-delete.png";

const storedLocale = localStorage.getItem("hermes_locale");
const currentLocale = ref(SUPPORTED_LOCALES.some((item) => item.code === storedLocale) ? storedLocale : "zh-CN");
const t = (key, params) => translate(currentLocale.value, key, params);
const currentLocaleLabel = computed(
  () => SUPPORTED_LOCALES.find((item) => item.code === currentLocale.value)?.nativeLabel || "简体中文"
);

const sections = computed(() => [
  { key: "home", label: t("newTask"), icon: "checkSquare" },
  { key: "experts", label: t("experts"), icon: "expert" },
  { key: "skills", label: t("skills"), icon: "skills" },
  { key: "automation", label: t("automation"), icon: "automation" }
]);

function localizedField(item, field) {
  if (currentLocale.value === "en-US") return item[`${field}En`] || item[field];
  return item[field];
}

const categoryTranslationKeys = {
  "全部": "all",
  "污水运营": "categoryOperations",
  "污水管网": "categoryNetwork",
  "水质化验": "categoryLaboratory",
  "设备维保": "categoryMaintenance",
  "环保合规": "categoryCompliance",
  "综合办公": "categoryOffice",
  "数据分析": "categoryAnalytics",
  "系统/内置": "categoryBuiltIn"
};

function localizedCategory(category) {
  return categoryTranslationKeys[category] ? t(categoryTranslationKeys[category]) : category;
}

const legacyDemoTaskTitles = new Set([
  "污水厂运行日报",
  "出水总磷异常分析",
  "提标改造汇报 PPT",
  "污泥处置台账核对",
  "泵站液位报警复盘"
]);

function isLegacyDemoTask(task) {
  return legacyDemoTaskTitles.has(String(task?.title || ""))
    && !String(task?.conversation?.sessionId || "").trim();
}

const taskFilterOptions = computed(() => [
  { key: "all", label: t("allTasks") },
  { key: "processing", label: t("processing") },
  { key: "done", label: t("completed") },
  { key: "paused", label: t("paused") },
  { key: "recent", label: t("todayTasks") },
  { key: "yesterday", label: t("yesterday") },
  { key: "earlier", label: t("earlier") }
]);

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
const skillCatalogError = ref("");
const skillStatusError = ref("");
const skillActionError = ref("");
const skillPageError = computed(() => skillCatalogError.value || skillStatusError.value || skillActionError.value);
const selectedSkillInputs = ref({});
const workflowSkillDialog = ref(null);
const workflowSkillForm = ref({});
const workflowSkillDialogError = ref("");
const workflowSkillCommandPending = ref(null);
const workflowSkillDialogSource = ref("selector");
const workflowSaveDialog = ref(null);
const workflowSaveForm = ref({ name: "", categoryId: "", days: 7, output: "table" });
const workflowSaveError = ref("");
const workflowSaving = ref(false);
const workflowReplayDialog = ref(null);
const workflowCategories = ref([]);
const workflowDefaultCategoryId = ref("");
const workflowCategoryDialogOpen = ref(false);
const workflowCategoryNewName = ref("");
const workflowCategoryError = ref("");
const workflowCategoryBusy = ref(false);
const workflowCategoryRenamingId = ref("");
const workflowCategoryRenameName = ref("");
const workflowSkillCategoryId = ref("");
const workflowSkillCategoryBusy = ref(false);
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
  const displayName = String(skill.display_name || "").trim() || localizedSkillName(skill);
  return {
    name,
    description: String(skill.description || "暂无描述").trim(),
    displayName,
    displayDescription: localizedSkillDescription(skill),
    category: String(skill.category || "").trim() || "未分类",
    categoryId: String(skill.category_id || "").trim(),
    version: String(skill.version || "").trim(),
    source: String(skill.source || "").trim(),
    workflowId: String(skill.workflow_id || "").trim(),
    inputSchema: Array.isArray(skill.input_schema) ? skill.input_schema : [],
    instructionsMarkdown: String(skill.instructions_markdown || "").trim(),
    summary: localizedSkillSummary(skill),
    command: String(skill.command || name).trim(),
    initials: Array.from(displayName)[0] || "技",
    color: _skillPalette[_hashStr(name) % _skillPalette.length]
  };
}

function skillObjectDisplayName(skill) {
  const internalName = String(skill?.name || "");
  const current = allSkills.value.find((item) => item.name === internalName);
  return current?.displayName
    || String(skill?.displayName || skill?.display_name || "").trim()
    || localizedSkillName(skill);
}

async function refreshSkills(sessionKey = "") {
  try {
    const [list, categoryData] = await Promise.all([
      fetchSkills(sessionKey),
      sessionKey
        ? fetchBusinessWorkflowCategories(sessionKey).catch(() => null)
        : Promise.resolve(null)
    ]); // GET /v1/skills(全局 + 当前用户个人技能)
    allSkills.value = list.map(enrichSkill);
    skillCatalogError.value = "";
    if (categoryData) {
      workflowCategories.value = categoryData.categories;
      workflowDefaultCategoryId.value = categoryData.defaultCategoryId;
    } else if (!sessionKey) {
      workflowCategories.value = [];
      workflowDefaultCategoryId.value = "";
    }
  } catch (error) {
    skillCatalogError.value = `技能目录加载失败：${String(error?.message || error)}`;
  }
}
async function refreshMySkills() {
  if (!currentUserId.value) {
    mySkillNames.value = [];
    skillStatusError.value = "";
    return;
  }
  try {
    mySkillNames.value = await fetchMySkills(currentUserId.value);
    skillStatusError.value = "";
  } catch (error) {
    skillStatusError.value = `安装状态加载失败：${String(error?.message || error)}`;
  }
}

async function retrySkillData() {
  skillActionError.value = "";
  await Promise.all([refreshSkills(currentUserId.value), refreshMySkills()]);
}
// 安装/卸载一个技能(opt-in 切换);乐观更新 + 落盘,失败回滚。
async function toggleInstallSkill(name) {
  if (!currentUserId.value || skillStatusError.value) return;
  const has = mySkillNames.value.includes(name);
  const previousSkillNames = [...mySkillNames.value];
  const previousSelectedSkillNames = [...selectedSkillNames.value];
  skillActionError.value = "";
  workflowSkillDialogError.value = "";
  mySkillNames.value = has
    ? mySkillNames.value.filter((n) => n !== name)
    : [...mySkillNames.value, name];
  // 卸载时,同步把聊天框里已选的该技能清掉
  if (has) selectedSkillNames.value = selectedSkillNames.value.filter((n) => n !== name);
  try {
    await saveMySkills(currentUserId.value, mySkillNames.value);
  } catch (error) {
    mySkillNames.value = previousSkillNames;
    selectedSkillNames.value = previousSelectedSkillNames;
    const message = `${has ? "卸载" : "安装"}失败：${String(error?.message || error)}`;
    skillActionError.value = message;
    if (workflowSkillDialog.value?.name === name) workflowSkillDialogError.value = message;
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
const expertRanking = ref(experts.value.slice(0, 10));
const expertSortMode = ref("hot");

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

function applyHotExpertRanking(rankedExperts = null) {
  const enabledByName = new Map(
    experts.value.map((expert) => [String(expert.name || "").trim().toLowerCase(), expert])
  );
  const source = Array.isArray(rankedExperts) ? rankedExperts : expertRanking.value;
  const next = mergeByName(
    source
      .map((expert) => enabledByName.get(String(expert?.name || "").trim().toLowerCase()))
      .filter(Boolean)
  );
  expertRanking.value = (next.length ? next : experts.value).slice(0, 10);
}

async function refreshExpertRanking() {
  try {
    applyHotExpertRanking(await fetchRankedExperts("hot"));
  } catch {
    applyHotExpertRanking();
  }
}

async function refreshManagedCatalog() {
  const managedCatalog = await fetchAdminCatalog(); // 全局目录(后端);失败返回空,种子兜底
  brandSettings.value = managedCatalog.brand;
  let rankedExperts = null;
  try {
    rankedExperts = await fetchRankedExperts(expertSortMode.value);
  } catch {
    // 目录仍使用后台发布顺序；右侧榜单保留上次成功结果。
  }
  experts.value = mergeByName([...(rankedExperts || []), ...managedCatalog.experts, ...baseExperts]).filter(
    (expert) => expert.enabled !== false
  );
  if (expertSortMode.value === "hot") applyHotExpertRanking(rankedExperts);
  else await refreshExpertRanking();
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
    .filter((model) => !model.type || model.type === "chat")
    .map(normalizeModelOption)
    .filter((model) => model.enabled);
  const nextModels = enabledModels.length ? enabledModels : defaultModelOptions.map(normalizeModelOption);
  modelOptions.value = nextModels;
  if (activeSection.value === "task" && activeTaskItem.value) syncSelectedModelForTask(activeTaskItem.value);
  else if (!nextModels.some((model) => model.id === selectedModel.value.id)) selectedModel.value = autoModelOption();
}

function refreshManagedCatalogOnFocus() {
  refreshManagedCatalog();
  refreshSkills(currentUserId.value);
  refreshModelOptions();
}

refreshManagedCatalog();
refreshSkills(); // 真实技能(市场源),不依赖登录
refreshModelOptions(); // 模型源来自后台模型管理;失败时用内置兜底

function onGlobalClick(event) {
  if (taskMenuFor.value) taskMenuFor.value = null;
  closeAnswerDetail();
  const target = event.target;
  const inModelSelect = modelSelectRoot.value?.contains(target) || followupModelSelectRoot.value?.contains(target);
  if (!inModelSelect) modelSelectOpen.value = false;
  if (!skillSelectRoot.value?.contains(target) && !followupSkillSelectRoot.value?.contains(target)) skillSelectOpen.value = false;
  if (!knowledgeSelectRoot.value?.contains(target) && !followupKnowledgeSelectRoot.value?.contains(target)) knowledgeSelectOpen.value = false;
  if (!followupExpertSelectRoot.value?.contains(target)) followupExpertSelectOpen.value = false;
}

function onGlobalKeydown(event) {
  if (event.key !== "Escape") return;
  closeAnswerDetail({ restoreFocus: true });
  if (workflowSkillDialog.value) closeWorkflowSkillDialog();
}

// ---- 登录 / 退出(工号 + 密码；后端 HttpOnly cookie 维护 session) ----
async function doLogin() {
  const uid = loginInput.value.uid.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(uid)) {
    loginError.value = t("invalidEmployeeId");
    return;
  }
  const password = loginInput.value.password;
  if (!password) {
    loginError.value = t("nameRequired");
    return;
  }
  loginBusy.value = true;
  loginError.value = "";
  try {
    const user = await loginWebUser(uid, password);
    currentUserId.value = user.employee_id;
    currentUserName.value = user.name;
    skillActionError.value = "";
    loginInput.value.password = "";
    await loadUserTasks();
    loadJobs();
    refreshMySkills();
    refreshSkills(currentUserId.value);
    refreshUserPreferences();
  } catch (error) {
    loginError.value = String(error?.message || error);
  } finally {
    loginBusy.value = false;
  }
}

async function validateStoredLogin() {
  try {
    const user = await fetchCurrentWebUser();
    currentUserId.value = user.employee_id;
    currentUserName.value = user.name;
    await loadUserTasks();
    refreshMySkills();
    refreshSkills(currentUserId.value);
    refreshUserPreferences();
  } catch {
    currentUserId.value = "";
    currentUserName.value = "";
    tasks.value = [];
    taskFolders.value = [];
    activateTask(null);
    mySkillNames.value = [];
  }
}

async function doLogout() {
  // 退出前确保当前工号的任务已存到服务端
  clearPendingTaskSave();
  const userId = currentUserId.value;
  if (userId && tasksOwnerId === userId && tasksReadyToSave) {
    try {
      await saveUserTasks();
    } catch {
      /* 存储失败不阻塞退出 */
    }
  }
  tasksLoadRequestId += 1;
  tasksOwnerId = "";
  tasksReadyToSave = false;
  tasksRevision = "";
  deletedTaskFolderIds.clear();
  taskFolderMutations.clear();
  taskSaveError.value = "";
  await logoutWebUser();
  currentUserId.value = "";
  currentUserName.value = "";
  loginInput.value = { uid: "", password: "" };
  tasks.value = []; // 清内存,避免残留到下一个登录用户
  activateTask(null);
  jobs.value = []; // 同上:清定时任务残留,避免跨工号串
  mySkillNames.value = []; // 清已安装技能,避免跨工号串
  selectedSkillNames.value = []; // 清聊天已选技能
  selectedSkillInputs.value = {};
  skillStatusError.value = "";
  skillActionError.value = "";
  accountMenuOpen.value = false;
  languageDialogOpen.value = false;
  supportDialogOpen.value = false;
}

const sidebarWidthStorageKey = "hermes_workspace_sidebar_width_v3";
const sidebarCollapsedStorageKey = "hermes_workspace_sidebar_collapsed_v1";
const storedSidebarWidth = Number(localStorage.getItem(sidebarWidthStorageKey));
const sidebarWidth = ref(Number.isFinite(storedSidebarWidth) && storedSidebarWidth >= 180
  ? Math.min(360, storedSidebarWidth)
  : 288);
const sidebarCollapsed = ref(localStorage.getItem(sidebarCollapsedStorageKey) === "1");
const inspectorOpen = ref(localStorage.getItem("hermes_inspector_open") !== "0");
let resizingSidebar = false;

function setInspectorOpen(open) {
  inspectorOpen.value = open;
  localStorage.setItem("hermes_inspector_open", open ? "1" : "0");
}

function setSidebarCollapsed(collapsed) {
  sidebarCollapsed.value = collapsed;
  localStorage.setItem(sidebarCollapsedStorageKey, collapsed ? "1" : "0");
}

function toggleSidebarCollapsed() {
  setSidebarCollapsed(!sidebarCollapsed.value);
}

function startSidebarResize(event) {
  if (sidebarCollapsed.value) {
    setSidebarCollapsed(false);
    sidebarWidth.value = Math.min(360, Math.max(180, event.clientX || sidebarWidth.value));
  }
  resizingSidebar = true;
  document.body.classList.add("is-resizing-sidebar");
  event.preventDefault();
}

function resizeSidebar(event) {
  if (!resizingSidebar) return;
  if (sidebarCollapsed.value) setSidebarCollapsed(false);
  sidebarWidth.value = Math.min(360, Math.max(180, event.clientX));
  scheduleAnswerDetailPosition();
}

function stopSidebarResize() {
  if (!resizingSidebar) return;
  resizingSidebar = false;
  document.body.classList.remove("is-resizing-sidebar");
  localStorage.setItem(sidebarWidthStorageKey, String(sidebarWidth.value));
}

function resizeSidebarByKeyboard(event) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  if (sidebarCollapsed.value) setSidebarCollapsed(false);
  const delta = event.key === "ArrowRight" ? 10 : -10;
  sidebarWidth.value = Math.min(360, Math.max(180, sidebarWidth.value + delta));
  localStorage.setItem(sidebarWidthStorageKey, String(sidebarWidth.value));
  scheduleAnswerDetailPosition();
}

onMounted(() => {
  window.addEventListener("focus", refreshVisibleUserContext);
  document.addEventListener("visibilitychange", handleDocumentVisibilityChange);
  document.addEventListener("click", onGlobalClick);
  document.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("resize", scheduleAnswerDetailPosition);
  window.addEventListener("scroll", scheduleAnswerDetailPosition, true);
  window.addEventListener("pointermove", resizeSidebar);
  window.addEventListener("pointerup", stopSidebarResize);
  window.addEventListener("mousemove", resizeSidebar);
  window.addEventListener("mouseup", stopSidebarResize);
});

onBeforeUnmount(() => {
  window.removeEventListener("focus", refreshVisibleUserContext);
  document.removeEventListener("visibilitychange", handleDocumentVisibilityChange);
  document.removeEventListener("click", onGlobalClick);
  document.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("resize", scheduleAnswerDetailPosition);
  window.removeEventListener("scroll", scheduleAnswerDetailPosition, true);
  window.removeEventListener("pointermove", resizeSidebar);
  window.removeEventListener("pointerup", stopSidebarResize);
  window.removeEventListener("mousemove", resizeSidebar);
  window.removeEventListener("mouseup", stopSidebarResize);
  if (answerDetailPositionFrame) cancelAnimationFrame(answerDetailPositionFrame);
  flushInactiveRunOutput({ all: true });
  saveUserTasks().catch(() => {});
  runStatusPollers.forEach((timer) => {
    if (timer !== null) clearTimeout(timer);
  });
  runStatusPollers.clear();
  runEventStreamAborts.forEach((abort) => abort());
  runEventStreamAborts.clear();
  document.body.classList.remove("is-resizing-sidebar");
});

const expertTeams = ref([]); // 专家团:来自后端全局目录(catalog.teams),由 refreshManagedCatalog 填充
const _seedExpertTeams = [
  {
    name: "运行日报角色团",
    owner: "TL-Agent 团队",
    categories: ["污水运营", "综合办公"],
    description: "组合中控、工艺和报告能力，自动汇总运行日报、异常事项、药剂投加和班组交接信息。",
    color: "teal",
    initials: "日",
    members: ["中控值守", "工艺管家", "报告匠"],
    tags: ["运行日报", "班组交接", "异常汇总"]
  },
  {
    name: "工艺调参角色团",
    owner: "TL-Agent 团队",
    categories: ["污水运营", "水质化验", "数据分析"],
    description: "围绕进水冲击、总磷波动、曝气控制和药剂投加做联合研判，输出调参建议。",
    color: "blue",
    initials: "艺",
    members: ["工艺管家", "进水预警员", "药剂优化师", "数析师"],
    tags: ["工艺调参", "冲击负荷", "药剂优化"]
  },
  {
    name: "管网泵站角色团",
    owner: "TL-Agent 团队",
    categories: ["污水管网", "设备维保"],
    description: "结合泵站液位、格栅堵塞、管网巡检和降雨信息，形成清淤、巡检和溢流风险清单。",
    color: "amber",
    initials: "管",
    members: ["管网巡检员", "泵站管家", "设备卫士"],
    tags: ["管网巡检", "泵站运行", "溢流风险"]
  },
  {
    name: "化验达标角色团",
    owner: "TL-Agent 团队",
    categories: ["水质化验", "环保合规"],
    description: "关注出水在线监测、实验室化验、质控复测和达标风险，输出异常复核与处置建议。",
    color: "green",
    initials: "验",
    members: ["化验质控", "达标卫士", "合规哨兵"],
    tags: ["化验质控", "出水达标", "异常复测"]
  },
  {
    name: "污泥合规角色团",
    owner: "TL-Agent 团队",
    categories: ["环保合规", "数据分析"],
    description: "核对污泥产量、含水率、药耗、转运联单和处置去向，确保污泥台账闭环。",
    color: "rose",
    initials: "泥",
    members: ["污泥管家", "合规哨兵", "数析师"],
    tags: ["污泥台账", "联单核对", "合规闭环"]
  },
  {
    name: "设备维保角色团",
    owner: "TL-Agent 团队",
    categories: ["设备维保", "污水运营"],
    description: "围绕鼓风机、提升泵、脱泥机、加药系统和除臭设备，生成巡检维保和备件建议。",
    color: "violet",
    initials: "设",
    members: ["设备卫士", "除臭顾问", "中控值守"],
    tags: ["设备巡检", "维保计划", "故障诊断"]
  },
  {
    name: "环保合规角色团",
    owner: "TL-Agent 团队",
    categories: ["环保合规", "综合办公"],
    description: "围绕排污许可、自行监测、环保检查和整改闭环，生成自查清单和报送材料。",
    color: "teal",
    initials: "规",
    members: ["合规哨兵", "报告匠", "数析师"],
    tags: ["排污许可", "自行监测", "整改闭环"]
  },
  {
    name: "提标改造角色团",
    owner: "TL-Agent 团队",
    categories: ["综合办公", "数据分析", "污水运营"],
    description: "整合调试记录、设备投运、出水指标和验收资料，生成提标改造汇报和风险清单。",
    color: "amber",
    initials: "汇",
    members: ["报告匠", "工艺管家", "数析师"],
    tags: ["提标改造", "调试记录", "验收汇报"]
  }
];

const automationTemplates = [
  {
    title: "每日运行日报",
    description: "每天汇总污水厂运行数据、设备状态和异常事项。",
    titleEn: "Daily operating report",
    descriptionEn: "Summarize plant data, equipment status, and exceptions each day.",
    icon: "newspaper",
    prompt:
      "每天 09:00 汇总昨日污水厂进出水指标、工艺参数、设备运行、药剂投加、污泥处置和异常事项，生成运行日报。",
    promptEn: "At 09:00 every day, summarize yesterday's influent and effluent indicators, process parameters, equipment operation, chemical dosing, sludge disposal, and exceptions into an operating report."
  },
  {
    title: "在线监测复核",
    description: "每日复核 COD、氨氮、总氮、总磷在线监测异常。",
    titleEn: "Online monitoring review",
    descriptionEn: "Review COD, ammonia, TN, and TP monitoring anomalies each day.",
    icon: "chart",
    prompt: "每天 08:30 检查在线监测平台 COD、氨氮、总氮、总磷、流量和 pH 数据，识别异常波动并生成复核清单。",
    promptEn: "At 08:30 every day, review online COD, ammonia, TN, TP, flow, and pH data, identify anomalies, and create a verification checklist."
  },
  {
    title: "每周污泥台账",
    description: "每周核对污泥产量、含水率、联单和处置去向。",
    titleEn: "Weekly sludge ledger",
    descriptionEn: "Reconcile sludge output, moisture, manifests, and destinations weekly.",
    icon: "clipboard",
    prompt: "每周五汇总污泥产量、含水率、药耗、转运联单和处置去向，标记缺失联单和异常单耗。",
    promptEn: "Every Friday, summarize sludge output, moisture content, chemical use, transfer manifests, and disposal destinations, highlighting missing manifests and abnormal consumption."
  },
  {
    title: "每周设备巡检复盘",
    description: "复盘鼓风机、提升泵、脱泥机和在线仪表巡检记录。",
    titleEn: "Weekly inspection review",
    descriptionEn: "Review inspection records for major equipment each week.",
    icon: "clipboard",
    prompt: "每周五汇总设备巡检、维修工单、备件更换和报警记录，输出设备维保复盘和下周点检重点。",
    promptEn: "Every Friday, summarize inspections, maintenance orders, spare-part replacements, and alarms, then identify next week's inspection priorities."
  },
  {
    title: "月度合规自查",
    description: "每月核对排污许可、自行监测和环保台账要求。",
    titleEn: "Monthly compliance review",
    descriptionEn: "Review permit, monitoring, and environmental ledger requirements monthly.",
    icon: "checklist",
    prompt: "每月 25 日根据排污许可证、自行监测、在线监测比对和环保检查要求，生成合规自查清单。",
    promptEn: "On the 25th of each month, create a compliance checklist covering discharge permits, self-monitoring, online-monitoring comparison, and environmental inspections."
  },
  {
    title: "暴雨前泵站巡检",
    description: "降雨预警前提醒检查泵站液位、格栅和备用泵。",
    titleEn: "Pre-storm pump-station inspection",
    descriptionEn: "Check levels, screens, and standby pumps before heavy rain.",
    icon: "alarm",
    prompt: "收到暴雨预警时提醒班组检查泵站液位、格栅堵塞、备用泵状态和应急发电设备，并生成巡检清单。",
    promptEn: "When a heavy-rain warning arrives, remind the team to inspect pump-station levels, screen blockage, standby pumps, and emergency generators, then create a checklist."
  },
  {
    title: "药剂库存提醒",
    description: "跟踪 PAC、PAM、碳源库存和单耗变化。",
    titleEn: "Chemical inventory reminder",
    descriptionEn: "Track PAC, PAM, carbon-source inventory, and consumption.",
    icon: "alarm",
    prompt: "每天检查 PAC、PAM、碳源库存和近 7 天单耗，低于安全库存时提醒采购和运营负责人。",
    promptEn: "Check PAC, PAM, and carbon-source inventory plus seven-day consumption each day, and alert procurement and operations when stock is below the safety level."
  },
  {
    title: "除臭系统巡检",
    description: "定期检查除臭设备、硫化氢监测和投诉记录。",
    titleEn: "Odor-control inspection",
    descriptionEn: "Review odor-control equipment, H2S monitoring, and complaints.",
    icon: "hospital",
    prompt: "每周一提醒检查除臭设备运行、药剂更换、硫化氢监测和厂界投诉记录，输出治理建议。",
    promptEn: "Every Monday, review odor-control operation, chemical replacement, H2S monitoring, and boundary complaints, then recommend actions."
  },
  {
    title: "提标改造周报",
    description: "每周汇总提标改造施工、调试、验收和风险事项。",
    titleEn: "Upgrade project weekly report",
    descriptionEn: "Summarize construction, commissioning, acceptance, and risks weekly.",
    icon: "calendar",
    prompt: "每周五汇总提标改造项目施工进展、设备到货、调试数据、验收资料和待协调事项，生成项目周报。",
    promptEn: "Every Friday, summarize upgrade-project progress, equipment delivery, commissioning data, acceptance materials, and coordination items into a weekly report."
  },
  {
    title: "化验复测提醒",
    description: "对异常化验数据自动生成复测和留样提醒。",
    titleEn: "Lab retest reminder",
    descriptionEn: "Create retest and sample-retention reminders for abnormal results.",
    icon: "message",
    prompt: "当 COD、氨氮、总氮、总磷、SS 或 pH 数据超出内控范围时，提醒化验室复测并记录留样信息。",
    promptEn: "When COD, ammonia, TN, TP, SS, or pH exceeds internal limits, remind the laboratory to retest and record retained-sample information."
  },
  {
    title: "班组交接提醒",
    description: "交接班前整理未闭环报警、维修工单和运行注意事项。",
    titleEn: "Shift handover reminder",
    descriptionEn: "Collect open alarms, maintenance orders, and operating notes before handover.",
    icon: "checklist",
    prompt: "每天交接班前汇总未闭环报警、设备维修工单、药剂库存、化验复测和重点关注事项。",
    promptEn: "Before each daily shift handover, summarize open alarms, maintenance orders, chemical inventory, lab retests, and priority items."
  },
  {
    title: "环保报送提醒",
    description: "提醒整理月度环保报送材料和整改闭环证明。",
    titleEn: "Environmental reporting reminder",
    descriptionEn: "Prepare monthly environmental submissions and corrective-action evidence.",
    icon: "file",
    prompt: "每月提醒整理环保报送材料、在线监测比对、自行监测报告、整改闭环证明和排污许可执行记录。",
    promptEn: "Each month, prepare environmental submissions, online-monitoring comparisons, self-monitoring reports, corrective-action evidence, and discharge-permit implementation records."
  }
];

const defaultModelOptions = [
  { id: "auto", name: "Auto", model: "", icon: "layers", tone: "neutral", enabled: true }
];

function normalizeModelOption(model) {
  const id = String(model.id || model.model || model.name || "").trim();
  const name = String(model.name || id || "Auto").trim();
  return {
    id: id || "auto",
    name,
    model: String(model.model || "").trim(),
    icon: String(model.icon || (id === "auto" ? "layers" : "square")).trim(),
    tone: String(model.tone || (id === "auto" ? "neutral" : "slate")).trim(),
    credentialConfigured: model.credential_configured === true,
    enabled: model.enabled !== false,
    source: model.source || "system"
  };
}

const modelOptions = ref(defaultModelOptions.map(normalizeModelOption));

const activeSection = ref("home");
const activeTask = ref("");
const activeTaskId = ref("");
const activeResult = ref("preview");
const processExpanded = ref(false);
const prompt = ref("");
const taskSearch = ref("");
const activeTaskFilter = ref("all");
const taskFilterOpen = ref(false);
const skillSearch = ref("");
const expertSearch = ref("");
const activeSkillView = ref("market");
const activeSkillCategory = ref("全部");
const activeExpertCategory = ref("全部");
const activeExpertView = ref("experts");
const selectedFiles = ref([]);
const attachmentUploading = ref(false);
const attachmentError = ref("");
const attachmentPage = ref(1);
const attachmentPageSize = 10;
const pendingAttachmentSessionId = ref("");
const attachmentPageCount = computed(() => Math.max(1, Math.ceil(selectedFiles.value.length / attachmentPageSize)));
const visibleSelectedFiles = computed(() => {
  const start = (attachmentPage.value - 1) * attachmentPageSize;
  return selectedFiles.value.slice(start, start + attachmentPageSize);
});
const isDark = ref(false);
const modelSelectOpen = ref(false);
const skillSelectOpen = ref(false);
const skillSelectSearch = ref("");
const knowledgeSelectOpen = ref(false);
const modelSelectRoot = ref(null);
const followupModelSelectRoot = ref(null);
const answerDetailTurn = ref(null);
const answerDetailAnchor = ref(null);
const answerDetailPopover = ref(null);
const answerDetailPosition = ref({ visibility: "hidden" });
let answerDetailPositionFrame = 0;
const skillSelectRoot = ref(null);
const knowledgeSelectRoot = ref(null);
const knowledgeSelectSearch = ref("");
const followupExpertSelectRoot = ref(null);
const followupSkillSelectRoot = ref(null);
const followupKnowledgeSelectRoot = ref(null);
const followupExpertSelectOpen = ref(false);
const selectedModel = ref(modelOptions.value[0]);

function autoModelOption() {
  return modelOptions.value.find((model) => model.id === "auto") || normalizeModelOption(defaultModelOptions[0]);
}

function conversationModelOption(conversation) {
  const modelId = String(conversation?.model || "").trim();
  if (!modelId) return autoModelOption();
  const available = modelOptions.value.find((model) => model.id === modelId);
  if (available) return available;
  const label = String(conversation?.modelLabel || modelId).trim() || modelId;
  return {
    id: modelId,
    name: `${label}（已不可用）`,
    model: modelId,
    icon: "alert",
    tone: "slate",
    enabled: false,
    unavailable: true
  };
}

function syncSelectedModelForTask(task) {
  selectedModel.value = conversationModelOption(task?.conversation);
}
const selectedSkillNames = ref([]); // 聊天框手选的技能(多选,技能名);随 run 透传
const selectedKnowledgeBases = ref([]); // 聊天框手选的知识库(多选);新任务创建后固定到当前对话
const selectedExpert = ref(null); // 当前召唤的专家(为新任务注入人设/方法论)
const selectedTeam = ref(null); // 当前召唤的专家团(团长编排 + 成员委派)
// 从追问输入区打开专家/技能目录时，选择完成后返回当前对话，而不是创建新任务。
const capabilitySelectionReturnSection = ref("");
const accountMenuOpen = ref(false);
const tasks = ref([]); // 当前登录用户的任务列表(按工号隔离,见 loadUserTasks)
const taskFolders = ref([]);
const taskSaveError = ref("");
const draggingTask = ref(null);
const dragOverFolderId = ref("");
let taskFolderSequence = 0;
let tasksRevision = "";
const deletedTaskFolderIds = new Set();
const taskFolderMutations = new Map();
const fallbackTaskIds = new WeakMap();
let fallbackTaskIdSequence = 0;

function taskRunningTurn(task) {
  const turns = task?.conversation?.turns || [];
  return [...turns].reverse().find((turn) => turn.status === "running" || Boolean(turn.answerQueue)) || null;
}

function taskPendingApproval(task) {
  const turn = taskRunningTurn(task);
  return Boolean(
    turn?.backendStatus?.pending_approval
    || (turn?.backendStatus?.pending_approvals || []).length
  );
}

const hasRunningRun = computed(() => tasks.value.some((task) => Boolean(taskRunningTurn(task))));

function taskIdentity(task) {
  if (!task || typeof task !== "object") return "";
  const sessionId = String(task.conversation?.sessionId || "").trim();
  if (sessionId) return `session:${sessionId}`;
  const storedId = String(task.id || "").trim();
  if (storedId) return `task:${storedId}`;
  if (!fallbackTaskIds.has(task)) fallbackTaskIds.set(task, `local:${++fallbackTaskIdSequence}`);
  return fallbackTaskIds.get(task);
}

function taskFolderIdentity(folder) {
  return String(folder?.id || "").trim();
}

function rememberTaskFolderMutation(folder) {
  const folderId = taskFolderIdentity(folder);
  if (folderId) taskFolderMutations.set(folderId, JSON.parse(JSON.stringify(folder)));
}

function createTaskFolderId() {
  taskFolderSequence += 1;
  return `folder_${Date.now().toString(36)}_${taskFolderSequence.toString(36)}`;
}

function normalizeTaskFolder(folder) {
  if (!folder || typeof folder !== "object") return null;
  const name = String(folder.name || "").trim();
  if (!name) return null;
  return {
    __tlTaskFolder: true,
    id: taskFolderIdentity(folder) || createTaskFolderId(),
    name: name.slice(0, 80),
    collapsed: folder.collapsed === true
  };
}

const visibleTaskFolders = computed(() => taskFolders.value.filter((folder) => folder && folder.id && folder.name));
const taskGroups = computed(() => {
  const groups = visibleTaskFolders.value.map((folder) => ({
    folder,
    tasks: filteredTasks.value.filter((task) => task.folderId === folder.id)
  }));
  const uncategorized = filteredTasks.value.filter((task) => !task.folderId || !taskFolders.value.some((folder) => folder.id === task.folderId));
  if (uncategorized.length) groups.push({ folder: null, tasks: uncategorized });
  return groups;
});

function isTaskFolderExpanded(folder) {
  if (!folder) return true;
  return folder.collapsed !== true;
}

function toggleTaskFolder(folder) {
  if (!folder) return;
  const nextExpanded = !isTaskFolderExpanded(folder);
  folder.collapsed = !nextExpanded;
  rememberTaskFolderMutation(folder);
  saveUserTasks().catch(() => {});
}

function createTaskFolder() {
  const name = window.prompt(t("newFolderPrompt"), "");
  const normalized = String(name || "").trim();
  if (!normalized) return;
  const folder = normalizeTaskFolder({ name: normalized });
  taskFolders.value.push(folder);
  rememberTaskFolderMutation(folder);
  saveUserTasks().catch(() => {});
}

function renameTaskFolder(folder) {
  const name = window.prompt(t("renameFolderPrompt"), folder.name);
  const normalized = String(name || "").trim();
  if (!normalized || normalized === folder.name) return;
  folder.name = normalized.slice(0, 80);
  rememberTaskFolderMutation(folder);
  saveUserTasks().catch(() => {});
}

function deleteTaskFolder(folder) {
  if (!window.confirm(t("deleteFolderPrompt", { name: folder.name }))) return;
  tasks.value.forEach((task) => {
    if (task.folderId === folder.id) task.folderId = "";
  });
  deletedTaskFolderIds.add(folder.id);
  taskFolderMutations.delete(folder.id);
  taskFolders.value = taskFolders.value.filter((item) => item !== folder);
  saveUserTasks().catch(() => {});
}

function moveTaskToFolder(task, folderId) {
  task.folderId = folderId || "";
  taskMenuFor.value = null;
  dragOverFolderId.value = "";
  saveUserTasks().catch(() => {});
}

function handleTaskDragStart(task, event) {
  draggingTask.value = task;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", taskIdentity(task));
}

function handleTaskDragEnd() {
  draggingTask.value = null;
  dragOverFolderId.value = "";
}

function handleFolderDragOver(folder, event) {
  if (!draggingTask.value || !folder) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  dragOverFolderId.value = folder.id;
  if (!isTaskFolderExpanded(folder)) toggleTaskFolder(folder);
}

function handleFolderDrop(folder, event) {
  if (!draggingTask.value || !folder) return;
  event.preventDefault();
  moveTaskToFolder(draggingTask.value, folder.id);
  draggingTask.value = null;
}

function handleUncategorizedDragOver(event) {
  if (!draggingTask.value) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  dragOverFolderId.value = "__uncategorized__";
}

function handleUncategorizedDrop(event) {
  if (!draggingTask.value) return;
  event.preventDefault();
  moveTaskToFolder(draggingTask.value, "");
  draggingTask.value = null;
}

const activeTaskItem = computed(() => {
  return tasks.value.find((task) => taskIdentity(task) === activeTaskId.value) || null;
});

function activateTask(task) {
  activeTaskId.value = taskIdentity(task);
  activeTask.value = task?.title || "";
  if (!task) selectedModel.value = autoModelOption();
  else if (activeSection.value === "task") syncSelectedModelForTask(task);
}

function syncComposerSelectionsForTask(task) {
  const conversation = task?.conversation;
  if (!conversation) {
    selectedExpert.value = null;
    selectedTeam.value = null;
    selectedSkillNames.value = [];
    selectedSkillInputs.value = {};
    selectedKnowledgeBases.value = [];
    return;
  }
  const expertName = String(conversation.expert?.name || "").trim();
  const teamName = String(conversation.expert?.name || "").trim();
  selectedTeam.value = expertTeams.value.find((item) => item.name === teamName)
    || (Array.isArray(conversation.teamMembers) && conversation.teamMembers.length
      ? expertTeams.value.find((item) => item.name === teamName)
      : null);
  selectedExpert.value = selectedTeam.value ? null : (experts.value.find((item) => item.name === expertName) || null);
  selectedSkillNames.value = Array.isArray(conversation.skills) ? [...conversation.skills] : [];
  selectedSkillInputs.value = conversation.skillInputs && typeof conversation.skillInputs === "object"
    ? { ...conversation.skillInputs }
    : {};
  const knowledgeNames = Array.isArray(conversation.knowledgeBases) ? conversation.knowledgeBases : [];
  selectedKnowledgeBases.value = knowledgeNames.map((name) => {
    const item = knowledgeBases.value.find((candidate) => candidate.name === name);
    return item || { name, description: "", category: "", owner: "", documentCount: 0 };
  });
}

function openCapabilitySelection(section) {
  const task = activeTaskItem.value;
  const isFollowup = activeSection.value === "task" && task?.conversation === liveConversation.value;
  capabilitySelectionReturnSection.value = isFollowup ? "task" : "";
  if (isFollowup) syncComposerSelectionsForTask(task);
  selectSection(section);
}

function returnFromCapabilitySelection() {
  const section = capabilitySelectionReturnSection.value;
  capabilitySelectionReturnSection.value = "";
  if (section && activeTaskItem.value) {
    selectSection(section);
    requestAnimationFrame(() => document.querySelector("#followupInput")?.focus());
    return true;
  }
  return false;
}

function applyComposerSelectionsToConversation(conversation) {
  if (!conversation) return;
  let instructions = "";
  let expert = null;
  let teamMembers = [];
  let expertSkills = [];
  let expertKnowledgeBases = [];
  if (selectedTeam.value) {
    const team = selectedTeam.value;
    expert = { name: team.name, role: `角色团 · ${(team.members || []).length} 名成员` };
    instructions = composeTeamInstructions(team);
    const members = (team.members || [])
      .map((name) => experts.value.find((item) => item.name === name))
      .filter(Boolean);
    teamMembers = members.map((member) => ({
      name: member.name,
      role: member.role,
      instructions: composeExpertInstructions(member),
      toolsets: Array.isArray(member.toolsets) ? member.toolsets : [],
      skills: Array.isArray(member.skills) ? member.skills : []
    }));
    expertKnowledgeBases = members.flatMap((member) => Array.isArray(member.knowledgeBases) ? member.knowledgeBases : []);
  } else if (selectedExpert.value) {
    expert = { name: selectedExpert.value.name, role: selectedExpert.value.role };
    instructions = composeExpertInstructions(selectedExpert.value);
    expertSkills = Array.isArray(selectedExpert.value.skills) ? [...selectedExpert.value.skills] : [];
    expertKnowledgeBases = Array.isArray(selectedExpert.value.knowledgeBases) ? [...selectedExpert.value.knowledgeBases] : [];
  }
  const skills = Array.from(new Set([...expertSkills, ...selectedSkillNames.value]));
  conversation.expert = expert;
  conversation.instructions = instructions;
  conversation.toolsets = selectedExpert.value && !selectedTeam.value && Array.isArray(selectedExpert.value.toolsets)
    ? [...selectedExpert.value.toolsets]
    : [];
  conversation.skills = skills;
  conversation.skillInputs = Object.fromEntries(
    skills.filter((name) => selectedSkillInputs.value[name]).map((name) => [name, { ...selectedSkillInputs.value[name] }])
  );
  conversation.skillObjects = skills.map((name) => {
    const skill = installedSkills.value.find((item) => item.name === name) || allSkills.value.find((item) => item.name === name);
    return skill
      ? { name: skill.name, displayName: skill.displayName, description: skill.description, color: skill.color, initials: skill.initials }
      : { name, displayName: "", description: "", color: "purple", initials: String(name || "?").slice(0, 1).toUpperCase() };
  });
  conversation.teamMembers = teamMembers;
  conversation.knowledgeBases = Array.from(new Set([
    ...expertKnowledgeBases,
    ...selectedKnowledgeBases.value.map((item) => item.name)
  ]));
  conversation.knowledgeBase = selectedKnowledgeBases.value[0] || null;
}

function taskIsActive(task) {
  return activeSection.value === "task"
    && Boolean(activeTaskId.value)
    && taskIdentity(task) === activeTaskId.value;
}

// 当前登录用户工号。身份由后端 session cookie 决定；工号只作为 UI 展示和记忆 scope 传参。
const currentUserId = ref("");
const currentUserName = ref("");
const loginInput = ref({ uid: "", password: "" });
const loginError = ref("");
const loginBusy = ref(false);
const languageDialogOpen = ref(false);
const preferenceMessage = ref("");
const supportDialogOpen = ref(false);
const supportView = ref("menu");
const supportEmail = "tsingluo@163.com";
const feedbackForm = ref({ category: "suggestion", message: "", contact: "" });
const feedbackSubmitting = ref(false);
const feedbackError = ref("");
const feedbackSuccess = ref(false);
const mailtoUrl = computed(() => {
  const subject = currentLocale.value === "en-US" ? "TL-Agent support" : "TL-Agent 使用咨询";
  return `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`;
});

watch(
  currentLocale,
  (locale) => {
    localStorage.setItem("hermes_locale", locale);
    document.documentElement.lang = locale;
  },
  { immediate: true }
);

async function refreshUserPreferences() {
  if (!currentUserId.value) return;
  try {
    const preferences = await fetchUserPreferences(currentUserId.value);
    if (SUPPORTED_LOCALES.some((item) => item.code === preferences.locale)) {
      currentLocale.value = preferences.locale;
    }
  } catch {
    // 服务端暂不可用时保留本机语言，不阻塞登录。
  }
}

function openLanguageDialog() {
  preferenceMessage.value = "";
  accountMenuOpen.value = false;
  languageDialogOpen.value = true;
}

async function chooseLocale(locale) {
  if (!SUPPORTED_LOCALES.some((item) => item.code === locale)) return;
  currentLocale.value = locale;
  preferenceMessage.value = "";
  if (!currentUserId.value) return;
  try {
    await saveUserPreferences(currentUserId.value, { locale });
    preferenceMessage.value = t("languageSaved");
  } catch {
    preferenceMessage.value = t("preferenceSaveFailed");
  }
}

async function copyAccountId() {
  if (!currentUserId.value) return;
  try {
    await navigator.clipboard.writeText(currentUserId.value);
    preferenceMessage.value = t("copied");
  } catch {
    preferenceMessage.value = currentUserId.value;
  }
}

function openSupportDialog(view = "menu") {
  accountMenuOpen.value = false;
  supportView.value = view;
  feedbackError.value = "";
  feedbackSuccess.value = false;
  supportDialogOpen.value = true;
}

function closeSupportDialog() {
  supportDialogOpen.value = false;
  supportView.value = "menu";
}

async function sendFeedback() {
  const message = feedbackForm.value.message.trim();
  if (!message || feedbackSubmitting.value || !currentUserId.value) return;
  feedbackSubmitting.value = true;
  feedbackError.value = "";
  feedbackSuccess.value = false;
  try {
    await submitUserFeedback(currentUserId.value, {
      category: feedbackForm.value.category,
      message,
      contact: feedbackForm.value.contact.trim(),
      locale: currentLocale.value
    });
    feedbackForm.value = { category: "suggestion", message: "", contact: "" };
    feedbackSuccess.value = true;
  } catch {
    feedbackError.value = t("feedbackSubmitFailed");
  } finally {
    feedbackSubmitting.value = false;
  }
}

// 任务列表按工号隔离,持久化到【服务端】(换设备也能看到自己的历史)。
// 收尾历史里残留的"进行中"状态(流早已结束,避免一直显示"正在执行")。
function normalizeArtifactList(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : []).filter((item) => {
    const id = String(item?.id || "");
    if (!/^[a-f0-9]{32}$/.test(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function legacyArtifactsFromAnswer(answer) {
  const artifacts = [];
  const pattern = /\[([^\]]+)\]\((\/api\/(?:business-)?artifacts\/([a-f0-9]{32})\/download)\)/g;
  for (const match of String(answer || "").matchAll(pattern)) {
    artifacts.push({
      schema_version: 1,
      id: match[3],
      filename: String(match[1] || "文件").replace(/^下载\s*/i, "").trim() || "文件",
      extension: String(match[1] || "").split(".").pop().toLowerCase(),
      bytes: 0,
      download_url: match[2],
      preview: { kind: "none", available: false },
      legacy: true
    });
  }
  return normalizeArtifactList(artifacts);
}

function rebuildConversationHistory(conversation) {
  if (!conversation || (Array.isArray(conversation.history) && conversation.history.length)) return;
  const history = [];
  for (const turn of Array.isArray(conversation.turns) ? conversation.turns : []) {
    if (turn?.historyRecorded !== true && turn?.status !== "done") continue;
    const user = String(turn?.user || "");
    const answer = String(turn?.answer || "");
    if (user) history.push({ role: "user", content: user });
    if (answer) history.push({ role: "assistant", content: answer });
  }
  conversation.history = history;
}

function mergeTurnArtifacts(turn, items) {
  if (!turn) return;
  const merged = normalizeArtifactList([...(turn.artifacts || []), ...(Array.isArray(items) ? items : [])]);
  turn.artifacts = merged;
}

async function hydrateLegacyArtifacts(parsed, userId) {
  const requests = [];
  for (const task of parsed) {
    const turns = task?.conversation?.turns;
    if (!Array.isArray(turns)) continue;
    for (const turn of turns) {
      for (const artifact of turn.artifacts || []) {
        if (!artifact?.legacy) continue;
        requests.push(
          fetchArtifactMetadata(artifact.id, userId)
            .then((metadata) => {
              if (metadata) mergeTurnArtifacts(turn, [metadata]);
              turn.artifacts = (turn.artifacts || []).map((item) => (
                item.id === artifact.id && metadata ? metadata : item
              ));
            })
            .catch(() => {})
        );
      }
    }
  }
  await Promise.all(requests);
}

function _normalizeLoadedTasks(parsed) {
  for (const t of parsed) {
    const turns = t.conversation && t.conversation.turns;
    let hasRecoverableRun = false;
    if (Array.isArray(turns)) {
      for (const turn of turns) {
        if (turn.answerQueue) turn.answer = `${turn.answer || ""}${turn.answerQueue}`;
        if (turn.reasoningQueue) turn.reasoningText = `${turn.reasoningText || ""}${turn.reasoningQueue}`;
        turn.answerQueue = "";
        turn.reasoningQueue = "";
        if (turn.status === "running") {
          if (turn.runId) {
            hasRecoverableRun = true;
          } else {
            turn.status = "failed";
            turn.error = turn.error || "运行标识缺失，无法恢复";
          }
        }
        turn.artifacts = normalizeArtifactList([
          ...(Array.isArray(turn.artifacts) ? turn.artifacts : []),
          ...legacyArtifactsFromAnswer(turn.answer)
        ]);
      }
    }
    rebuildConversationHistory(t.conversation);
    if (hasRecoverableRun) t.status = "processing";
    else if (t.status === "processing") t.status = "done";
  }
  return parsed;
}
async function loadUserTasks() {
  const userId = currentUserId.value;
  const requestId = ++tasksLoadRequestId;
  clearPendingTaskSave();
  pendingTaskSave = false;
  tasksOwnerId = "";
  tasksReadyToSave = false;
  tasksRevision = "";
  deletedTaskFolderIds.clear();
  taskFolderMutations.clear();
  taskSaveError.value = "";
  tasks.value = [];
  taskFolders.value = [];
  activateTask(null);
  if (!userId) return;
  let data = [];
  try {
    const response = await fetchWebConversations(userId);
    data = response.data;
    tasksRevision = response.revision;
  } catch {
    data = [];
    tasksRevision = "";
  }
  if (requestId !== tasksLoadRequestId || currentUserId.value !== userId) return;
  const persistedFolders = Array.isArray(data) ? data.filter((item) => item?.__tlTaskFolder === true).map(normalizeTaskFolder).filter(Boolean) : [];
  taskFolders.value = persistedFolders;
  const userTasks = Array.isArray(data)
    ? data.filter((task) => task?.__tlTaskFolder !== true && !isLegacyDemoTask(task))
    : [];
  tasks.value = _normalizeLoadedTasks(userTasks);
  await hydrateLegacyArtifacts(tasks.value, userId);
  if (requestId !== tasksLoadRequestId || currentUserId.value !== userId) return;
  activateTask(tasks.value[0] || null);
  await nextTick();
  if (requestId !== tasksLoadRequestId || currentUserId.value !== userId) return;
  tasksOwnerId = userId;
  tasksReadyToSave = true;
  if (pendingTaskSave) {
    pendingTaskSave = false;
    saveUserTasks().catch(() => {});
  }
  resumePersistedRuns(userId).catch(() => {});
}
let tasksLoadRequestId = 0;
let tasksOwnerId = "";
let tasksReadyToSave = false;
let pendingTaskSave = false;
let _tasksSaveTimer = null;
let tasksSaveChain = Promise.resolve();

function clearPendingTaskSave() {
  if (_tasksSaveTimer !== null) {
    clearTimeout(_tasksSaveTimer);
    _tasksSaveTimer = null;
  }
}

let userIdentityRefreshInFlight = false;

function clearLocalUserSessionAfterIdentityChange() {
  clearPendingTaskSave();
  tasksLoadRequestId += 1;
  tasksOwnerId = "";
  tasksReadyToSave = false;
  tasksRevision = "";
  deletedTaskFolderIds.clear();
  taskFolderMutations.clear();
  taskSaveError.value = "";
  runStatusPollers.forEach((timer) => clearTimeout(timer));
  runStatusPollers.clear();
  runEventStreamAborts.forEach((abort) => abort());
  runEventStreamAborts.clear();
  currentUserId.value = "";
  currentUserName.value = "";
  tasks.value = [];
  activateTask(null);
  jobs.value = [];
  mySkillNames.value = [];
  selectedSkillNames.value = [];
  selectedSkillInputs.value = {};
  loginError.value = "登录账号已在其他标签页切换，请重新登录。";
}

async function revalidateVisibleUserSession() {
  if (document.hidden || !currentUserId.value || userIdentityRefreshInFlight) return;
  const expectedUserId = currentUserId.value;
  userIdentityRefreshInFlight = true;
  try {
    const user = await fetchCurrentWebUser();
    if (currentUserId.value === expectedUserId && user?.employee_id !== expectedUserId) {
      clearLocalUserSessionAfterIdentityChange();
    }
  } catch {
    // 短暂网络错误不清空本地状态；后端仍会拒绝身份不一致的关键请求。
  } finally {
    userIdentityRefreshInFlight = false;
  }
}

function refreshVisibleUserContext() {
  refreshManagedCatalogOnFocus();
  revalidateVisibleUserSession();
  if (!document.hidden && currentUserId.value) {
    resumePersistedRuns(currentUserId.value, { refreshTracked: true }).catch(() => {});
  }
}

function handleDocumentVisibilityChange() {
  if (document.hidden) {
    flushInactiveRunOutput({ all: true });
    saveUserTasks().catch(() => {});
    return;
  }
  refreshVisibleUserContext();
}

function queueUserTasksSave(userId, data, deletedFolderIds = []) {
  const snapshot = JSON.parse(JSON.stringify(data));
  // The prompt history is derived from completed turns and can be rebuilt on
  // load; keeping it in every full-list save needlessly pushes large users
  // over the public proxy's 1 MB request-body limit.
  snapshot.forEach((item) => {
    if (item?.__tlTaskFolder === true || !item?.conversation) return;
    delete item.conversation.history;
  });
  const deletedSnapshot = [...new Set(deletedFolderIds)].filter(Boolean);
  const operation = tasksSaveChain.catch(() => {}).then(async () => {
    if (currentUserId.value !== userId || tasksOwnerId !== userId || !tasksReadyToSave) return {};
    try {
      const response = await saveWebConversations(userId, snapshot, tasksRevision, deletedSnapshot);
      const nextRevision = String(response?.revision || "").trim();
      if (nextRevision) tasksRevision = nextRevision;
      deletedSnapshot.forEach((folderId) => deletedTaskFolderIds.delete(folderId));
      snapshot.filter((item) => item?.__tlTaskFolder === true).forEach((folder) => {
        const folderId = taskFolderIdentity(folder);
        if (folderId) taskFolderMutations.delete(folderId);
      });
      taskSaveError.value = "";
      return response;
    } catch (error) {
      taskSaveError.value = error?.status === 409 || error?.code === "conversation_revision_conflict"
        || error?.code === "conversation_revision_required"
        ? t("taskSaveConflict")
        : t("taskSaveFailed");
      throw error;
    }
  });
  tasksSaveChain = operation;
  return operation;
}

function isTaskRevisionConflict(error) {
  return error?.status === 409
    && ["conversation_revision_conflict", "conversation_revision_required"].includes(error?.code);
}

async function reloadTaskRevisionAfterConflict(userId, localSnapshot) {
  const latest = await fetchWebConversations(userId);
  const latestData = Array.isArray(latest.data) ? latest.data : [];
  tasksRevision = latest.revision || "";
  const latestFolders = latestData.filter((item) => item?.__tlTaskFolder === true);
  const localFolders = localSnapshot.filter((item) => item?.__tlTaskFolder === true);
  const latestFolderIds = new Set(latestFolders.map((folder) => taskFolderIdentity(folder)).filter(Boolean));
  const mergedFolders = [
    ...latestFolders
      .filter((folder) => !deletedTaskFolderIds.has(taskFolderIdentity(folder)))
      .map((folder) => taskFolderMutations.get(taskFolderIdentity(folder)) || folder),
    ...localFolders.filter((folder) => {
      const folderId = taskFolderIdentity(folder);
      return folderId && !latestFolderIds.has(folderId) && !deletedTaskFolderIds.has(folderId);
    })
  ];
  const taskById = new Map(localSnapshot.filter((item) => item?.__tlTaskFolder !== true).map((task) => [taskIdentity(task), task]));
  latestData.filter((item) => item?.__tlTaskFolder !== true).forEach((task) => {
    const key = taskIdentity(task);
    if (key && !taskById.has(key)) taskById.set(key, task);
  });
  return [...mergedFolders, ...taskById.values()];
}

async function saveUserTasks({ retryOnConflict = true } = {}) {
  const userId = currentUserId.value;
  if (!userId) return Promise.resolve();
  if (tasksOwnerId !== userId || !tasksReadyToSave) {
    pendingTaskSave = true;
    return Promise.resolve();
  }
  pendingTaskSave = false;
  const snapshot = [...taskFolders.value, ...tasks.value];
  try {
    return await queueUserTasksSave(userId, snapshot, [...deletedTaskFolderIds]);
  } catch (error) {
    if (!retryOnConflict || !isTaskRevisionConflict(error)) throw error;
    try {
      const mergedSnapshot = await reloadTaskRevisionAfterConflict(userId, snapshot);
      return await queueUserTasksSave(userId, mergedSnapshot, [...deletedTaskFolderIds]);
    } catch (retryError) {
      taskSaveError.value = isTaskRevisionConflict(retryError)
        ? t("taskSaveConflict")
        : t("taskSaveFailed");
      throw retryError;
    }
  }
}
// 任务任何变化(新建/流式回复/删除/重命名/置顶)→ 防抖保存到服务端(按工号)
const taskPersistenceSignature = computed(() => tasks.value.map((task) => {
  const conversation = task?.conversation || {};
  return {
    id: taskIdentity(task),
    title: task?.title || "",
    folderId: task?.folderId || "",
    pinned: task?.pinned === true,
    status: task?.status || "",
    model: conversation.model || "",
    modelLabel: conversation.modelLabel || "",
    expert: conversation.expert?.name || "",
    skills: Array.isArray(conversation.skills) ? [...conversation.skills] : [],
    knowledgeBases: Array.isArray(conversation.knowledgeBases) ? [...conversation.knowledgeBases] : []
  };
}));

watch(
  [taskFolders, taskPersistenceSignature],
  () => {
    const userId = currentUserId.value;
    if (!userId || tasksOwnerId !== userId || !tasksReadyToSave) return;
    clearPendingTaskSave();
    _tasksSaveTimer = setTimeout(() => {
      _tasksSaveTimer = null;
      if (currentUserId.value !== userId || tasksOwnerId !== userId || !tasksReadyToSave) return;
      saveUserTasks().catch(() => {});
    }, 1200);
  },
  { deep: true }
);
// 页面打开时若已是登录态,异步加载该工号的任务 + 已安装技能
validateStoredLogin();
// 任务台追问输入框
const followupPrompt = ref("");
// 历史任务操作菜单 / 重命名状态
const taskMenuFor = ref(null);
const renamingTask = ref(null);
const renameText = ref("");
const showAllInstalled = ref(false);
const expertFormOpen = ref(false);
const automationFormOpen = ref(false);
const automationError = ref("");
const automationPageError = ref("");
const editingAutomationJob = ref(null);
const automationSaving = ref(false);
const automationFormStep = ref(1);
const automationDatabaseOptions = ref([]);
const automationDatabaseLoading = ref(false);
const automationDatabaseExpanded = ref([]);
const jobs = ref([]); // 当前工号的定时任务(按工号隔离)
const jobOutputOpen = ref(false);
const jobOutputJob = ref(null);
const jobOutputRuns = ref([]);
const jobOutputLoading = ref(false);
const jobOutputView = ref("list");
const jobOutputRun = ref(null);
const jobConversationLoading = ref(false);
const jobConversationError = ref("");
const jobDownloadSelectionMode = ref(false);
const jobSelectedRunIds = ref([]);
const jobDownloadBusy = ref(false);
const jobDownloadError = ref("");
const jobDownloadSuccess = ref("");
const jobDownloadWarning = ref(null);
const jobDeleteSelectionMode = ref(false);
const jobSelectedDeleteRunIds = ref([]);
const jobDeleteBusy = ref(false);
const jobRunningId = ref(null); // 正在"立即运行"的任务 id
const deleteConfirm = ref(null);
const deleteConfirmBusy = ref(false);
// run-now 的 SSE 实时流状态(复用 /v1/runs/{run_id}/events)
const jobLiveRunning = ref(false); // 实时流进行中
const jobLiveProcess = ref([]); // 过程步骤 {kind,text}:think/step/cmd/msg
const jobLiveAnswer = ref(""); // 实时累积的最终回复
const jobLiveArtifacts = ref([]); // 本次运行生成的结构化文件
const jobLiveStatus = ref("idle"); // idle | running | done | failed
const jobLiveError = ref("");
const jobLiveAbort = ref(null); // 调用即断开 SSE(不影响后端继续跑)
const jobLiveElapsed = ref(0); // 已执行秒数:首个事件到达前给"存活感",避免看起来卡死
const jobLiveRunId = ref("");
let jobLiveTimer = null; // 秒表 interval id
const automationForm = ref({
  name: "每日运行日报",
  workspace: "",
  prompt:
    "每天 09:00 汇总昨日污水厂进出水指标、工艺参数、设备运行、药剂投加、污泥处置和异常事项，生成运行日报。",
  frequency: "每天",
  time: "09:00",
  onceAt: "",
  days: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
  intervalValue: 1,
  intervalUnit: "小时",
  dateRange: "",
  databaseScopes: [],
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
  return taskFilterOptions.value.find((option) => option.key === activeTaskFilter.value)?.label || t("allTasks");
});

function matchesTaskFilter(task) {
  if (activeTaskFilter.value === "all") return true;
  if (["processing", "done", "paused"].includes(activeTaskFilter.value)) {
    return task.status === activeTaskFilter.value;
  }

  const timeBucket = taskTimeBucket(task);
  if (activeTaskFilter.value === "recent") return timeBucket === "recent";
  if (activeTaskFilter.value === "yesterday") return timeBucket === "yesterday";
  if (activeTaskFilter.value === "earlier") return timeBucket === "earlier";
  return true;
}

const filteredTasks = computed(() => {
  const keyword = taskSearch.value.trim().toLowerCase();
  return tasks.value.filter((task) => {
    const inKeyword = !keyword || `${task.title} ${task.summary}`.toLowerCase().includes(keyword);
    return inKeyword && matchesTaskFilter(task);
  });
});

const skillSelectItems = computed(() => {
  const keyword = skillSelectSearch.value.trim().toLowerCase();
  if (!keyword) return installedSkills.value;
  return installedSkills.value.filter((skill) =>
    `${skill.name} ${skill.description} ${skill.displayName} ${skill.displayDescription}`.toLowerCase().includes(keyword)
  );
});

const filteredInstalledSkills = computed(() => {
  const keyword = skillSearch.value.trim().toLowerCase();
  if (!keyword) return installedSkills.value;
  return installedSkills.value.filter((skill) => {
    return `${skill.name} ${skill.description} ${skill.displayName} ${skill.displayDescription}`.toLowerCase().includes(keyword);
  });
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

// 技能展示分类:在受管分类表里就用本身分类,否则(内置英文分类 apple/mlops…)归到"系统/内置"。
function skillDisplayCat(skill) {
  const c = String(skill.category || "").trim();
  if (skill.source === "business_workflow") return c || "业务工作流";
  return c && managedSkillCategories.value.includes(c) ? c : SYSTEM_SKILL_CATEGORY;
}

// 个人业务工作流只属于当前用户，不进入公共技能市场。
const marketSkills = computed(() => allSkills.value.filter((skill) => skill.source !== "business_workflow"));
const ownedWorkflowSkills = computed(() => allSkills.value.filter((skill) => skill.source === "business_workflow"));
const visibleSkillCatalog = computed(() => activeSkillView.value === "mine" ? ownedWorkflowSkills.value : marketSkills.value);

function setSkillView(view) {
  activeSkillView.value = view;
  activeSkillCategory.value = "全部";
}

// 当前页签分类:统一分类表(与后台一致) + 当前列表需要的个人工作流/系统内置分类。
const skillMarketCategories = computed(() => {
  if (activeSkillView.value === "mine") {
    return ["全部", ...workflowCategories.value.map((category) => category.name)];
  }
  const cats = ["全部", ...managedSkillCategories.value];
  if (visibleSkillCatalog.value.some((s) => s.source !== "business_workflow" && !managedSkillCategories.value.includes(String(s.category || "").trim()))) {
    cats.push(SYSTEM_SKILL_CATEGORY);
  }
  return cats;
});

// 当前页签列表:市场仅公共技能；我的技能仅当前用户安装集合。
const currentSkillItems = computed(() => {
  const keyword = skillSearch.value.trim().toLowerCase();
  return visibleSkillCatalog.value.filter((skill) => {
    const inCategory =
      activeSkillCategory.value === "全部" || skillDisplayCat(skill) === activeSkillCategory.value;
    const inKeyword =
      !keyword || `${skill.name} ${skill.description} ${skill.displayName} ${skill.displayDescription} ${skill.category}`.toLowerCase().includes(keyword);
    return inCategory && inKeyword;
  });
});

const visibleInstalledSkills = computed(() => {
  if (showAllInstalled.value) return filteredInstalledSkills.value;
  return filteredInstalledSkills.value.slice(0, 4);
});

// 聊天框已选技能对象(展示用);并提供多选切换。
const selectedSkillObjects = computed(() =>
  installedSkills.value.filter((s) => selectedSkillNames.value.includes(s.name))
);
function toggleSelectedSkill(name) {
  const selected = selectedSkillNames.value.includes(name);
  selectedSkillNames.value = selected
    ? selectedSkillNames.value.filter((n) => n !== name)
    : [...selectedSkillNames.value, name];
  if (selected) {
    const next = { ...selectedSkillInputs.value };
    delete next[name];
    selectedSkillInputs.value = next;
  }
}

function chooseSkill(skill, commandRemainder = null, source = "selector") {
  if (!skill?.name) return;
  if (selectedSkillNames.value.includes(skill.name) && source !== "catalog") {
    toggleSelectedSkill(skill.name);
    return;
  }
  if (skill.source !== "business_workflow") {
    toggleSelectedSkill(skill.name);
    return;
  }
  const values = { ...(selectedSkillInputs.value[skill.name] || {}) };
  for (const input of skill.inputSchema || []) {
    if (values[input.name] === undefined) {
      values[input.name] = input.default ?? (input.type === "boolean" ? false : "");
    }
  }
  workflowSkillForm.value = values;
  workflowSkillDialogError.value = "";
  workflowSkillCategoryId.value = skill.categoryId || workflowDefaultCategoryId.value;
  workflowSkillCommandPending.value = commandRemainder;
  workflowSkillDialogSource.value = source;
  workflowSkillDialog.value = skill;
  skillSelectOpen.value = false;
}

function openSkillDetail(skill) {
  if (!skill?.name) return;
  if (skill.source === "business_workflow") {
    chooseSkill(skill, null, "catalog");
    return;
  }
  workflowSkillForm.value = {};
  workflowSkillDialogError.value = "";
  workflowSkillCategoryId.value = "";
  workflowSkillCommandPending.value = null;
  workflowSkillDialogSource.value = "catalog";
  workflowSkillDialog.value = skill;
}

function useSkillFromDetail() {
  const skill = workflowSkillDialog.value;
  if (!skill?.name) return;
  if (!selectedSkillNames.value.includes(skill.name)) {
    selectedSkillNames.value = [...selectedSkillNames.value, skill.name];
  }
  closeWorkflowSkillDialog();
  if (!returnFromCapabilitySelection()) activeSection.value = "home";
}

async function toggleSkillInstallationFromDetail() {
  const skill = workflowSkillDialog.value;
  if (!skill?.name) return;
  await toggleInstallSkill(skill.name);
}

function closeWorkflowSkillDialog() {
  workflowSkillDialog.value = null;
  workflowSkillDialogError.value = "";
  workflowSkillCommandPending.value = null;
  workflowSkillDialogSource.value = "selector";
  workflowSkillCategoryId.value = "";
}

function applyWorkflowCategoryResponse(result) {
  workflowCategories.value = Array.isArray(result?.categories) ? result.categories : [];
  workflowDefaultCategoryId.value = String(result?.default_category_id || "");
  if (
    activeSkillView.value === "mine"
    && activeSkillCategory.value !== "全部"
    && !workflowCategories.value.some((category) => category.name === activeSkillCategory.value)
  ) {
    activeSkillCategory.value = "全部";
  }
}

function openWorkflowCategoryManager() {
  workflowCategoryNewName.value = "";
  workflowCategoryError.value = "";
  workflowCategoryRenamingId.value = "";
  workflowCategoryDialogOpen.value = true;
}

function closeWorkflowCategoryManager() {
  if (workflowCategoryBusy.value) return;
  workflowCategoryDialogOpen.value = false;
  workflowCategoryRenamingId.value = "";
  workflowCategoryError.value = "";
}

async function addWorkflowCategory() {
  const name = String(workflowCategoryNewName.value || "").trim();
  if (!name) {
    workflowCategoryError.value = "请输入分类名称";
    return;
  }
  workflowCategoryBusy.value = true;
  workflowCategoryError.value = "";
  try {
    applyWorkflowCategoryResponse(await createBusinessWorkflowCategory(currentUserId.value, name));
    workflowCategoryNewName.value = "";
  } catch (error) {
    workflowCategoryError.value = String(error?.message || error);
  } finally {
    workflowCategoryBusy.value = false;
  }
}

function startWorkflowCategoryRename(category) {
  workflowCategoryRenamingId.value = category.id;
  workflowCategoryRenameName.value = category.name;
  workflowCategoryError.value = "";
}

async function confirmWorkflowCategoryRename(category) {
  const name = String(workflowCategoryRenameName.value || "").trim();
  if (!name) {
    workflowCategoryError.value = "请输入分类名称";
    return;
  }
  workflowCategoryBusy.value = true;
  workflowCategoryError.value = "";
  try {
    applyWorkflowCategoryResponse(
      await renameBusinessWorkflowCategory(currentUserId.value, category.id, name)
    );
    workflowCategoryRenamingId.value = "";
    await refreshSkills(currentUserId.value);
  } catch (error) {
    workflowCategoryError.value = String(error?.message || error);
  } finally {
    workflowCategoryBusy.value = false;
  }
}

function removeWorkflowCategory(category) {
  const skillCount = Number(category?.skill_count || 0);
  workflowCategoryError.value = "";
  if (skillCount > 0) {
    workflowCategoryError.value = `该分类下还有 ${skillCount} 个技能，不能删除分类`;
    return;
  }
  if (workflowCategories.value.length <= 1) {
    workflowCategoryError.value = "至少需要保留一个个人 Skill 分类";
    return;
  }
  deleteConfirm.value = {
    type: "workflow_category",
    title: "删除个人 Skill 分类",
    message: `确定删除分类「${category.name}」吗？删除后无法恢复。`,
    target: category,
    error: ""
  };
}

async function changeWorkflowSkillCategory() {
  const skill = workflowSkillDialog.value;
  if (!skill?.workflowId || !workflowSkillCategoryId.value) return;
  const previousCategoryId = skill.categoryId;
  workflowSkillCategoryBusy.value = true;
  workflowSkillDialogError.value = "";
  try {
    await updateBusinessWorkflowCategory(
      currentUserId.value,
      skill.workflowId,
      workflowSkillCategoryId.value
    );
    await refreshSkills(currentUserId.value);
    workflowSkillDialog.value = allSkills.value.find((item) => item.name === skill.name) || skill;
  } catch (error) {
    workflowSkillCategoryId.value = previousCategoryId;
    workflowSkillDialogError.value = String(error?.message || error);
  } finally {
    workflowSkillCategoryBusy.value = false;
  }
}

function confirmWorkflowSkill() {
  const skill = workflowSkillDialog.value;
  if (!skill) return;
  const values = { ...workflowSkillForm.value };
  for (const input of skill.inputSchema || []) {
    const value = values[input.name];
    if (input.required && (value === "" || value === null || value === undefined)) {
      workflowSkillDialogError.value = `${input.label || input.name}不能为空`;
      return;
    }
    if (input.type === "integer") {
      const number = Number(value);
      if (!Number.isInteger(number) || number < Number(input.minimum) || number > Number(input.maximum)) {
        workflowSkillDialogError.value = `${input.label || input.name}超出允许范围`;
        return;
      }
      values[input.name] = number;
    }
  }
  selectedSkillInputs.value = { ...selectedSkillInputs.value, [skill.name]: values };
  if (!selectedSkillNames.value.includes(skill.name)) {
    selectedSkillNames.value = [...selectedSkillNames.value, skill.name];
  }
  const commandRemainder = workflowSkillCommandPending.value;
  const source = workflowSkillDialogSource.value;
  closeWorkflowSkillDialog();
  if ((source === "catalog" || source === "selector") && !returnFromCapabilitySelection()) activeSection.value = "home";
  if (commandRemainder !== null) {
    prompt.value = commandRemainder;
    nextTick(() => submitPrompt());
  }
}

function workflowSkillSummary(skill) {
  const values = selectedSkillInputs.value[skill.name] || {};
  const parts = [];
  if (values.days) parts.push(`近${values.days}天`);
  if (values.output === "xlsx") parts.push("Excel");
  if (values.output === "table") parts.push("表格");
  return parts.join(" · ");
}

function requestsWorkflowSave(text) {
  const value = String(text || "");
  return /(保存|生成|创建|总结|制作|做成|存为|存成).{0,12}(skill|技能|工作流)|(skill|技能|工作流).{0,12}(保存|生成|创建|总结|制作|做成|存为|存成)/i.test(value);
}

function workflowCandidateIsFresh(candidate) {
  const expiresAt = Number(candidate?.expires_at || 0);
  return !expiresAt || expiresAt * 1000 > Date.now();
}

function openWorkflowReplayDialog(sourceTurn, conversation, task, reason = "") {
  workflowReplayDialog.value = {
    sourceTurn: sourceTurn || null,
    conversation: conversation || null,
    task: task || null,
    reason: String(reason || "临时工作流候选不可用，需要重新执行并录制。")
  };
}

function closeWorkflowReplayDialog() {
  workflowReplayDialog.value = null;
}

function confirmWorkflowReplay() {
  const replay = workflowReplayDialog.value;
  if (!replay?.sourceTurn || !replay.conversation || !replay.task) return;
  const sourceQuery = String(replay.sourceTurn.user || "").trim();
  closeWorkflowReplayDialog();
  if (!sourceQuery) return;
  runTurn(replay.conversation, replay.task, sourceQuery, {
    captureWorkflow: true,
    requestWorkflowSave: true
  });
  saveUserTasks().catch(() => {});
}

function maybeOpenRequestedWorkflowSave(turn, conversation = null, task = null) {
  if (
    turn?.workflowSaveRequested
    && turn.workflowCandidate?.eligible
    && workflowCandidateIsFresh(turn.workflowCandidate)
    && !turn.workflowSavedSkill
    && !workflowSaveDialog.value
  ) {
    nextTick(() => openWorkflowSaveDialog(turn));
    return;
  }
  if (
    turn?.workflowSaveRequested
    && turn.workflowCandidate
    && !turn.workflowCandidate.eligible
    && !workflowReplayDialog.value
  ) {
    nextTick(() => openWorkflowReplayDialog(
      turn,
      conversation || activeTaskItem.value?.conversation,
      task || activeTaskItem.value,
      turn.workflowCandidate.reason
    ));
  }
}

function openWorkflowSaveDialog(turn) {
  const candidate = turn?.workflowCandidate;
  if (!candidate?.eligible) return;
  if (!workflowCandidateIsFresh(candidate)) {
    openWorkflowReplayDialog(
      turn,
      activeTaskItem.value?.conversation,
      activeTaskItem.value,
      "临时工作流候选已过期，需要重新执行并录制。"
    );
    return;
  }
  workflowSaveForm.value = {
    name: String(candidate.suggested_name || "业务数据查询"),
    categoryId: workflowDefaultCategoryId.value || workflowCategories.value[0]?.id || "",
    days: Number(candidate.default_inputs?.days || 7),
    output: String(candidate.default_inputs?.output || "table")
  };
  workflowSaveError.value = "";
  workflowSaveDialog.value = turn;
}

function closeWorkflowSaveDialog() {
  if (workflowSaving.value) return;
  workflowSaveDialog.value = null;
  workflowSaveError.value = "";
}

async function confirmWorkflowSave() {
  const turn = workflowSaveDialog.value;
  const name = workflowSaveForm.value.name.trim();
  const days = Number(workflowSaveForm.value.days);
  if (!name) {
    workflowSaveError.value = "Skill 名称不能为空";
    return;
  }
  if (!workflowSaveForm.value.categoryId) {
    workflowSaveError.value = "请选择 Skill 分类";
    return;
  }
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    workflowSaveError.value = "查询天数必须在 1 到 366 之间";
    return;
  }
  workflowSaving.value = true;
  workflowSaveError.value = "";
  try {
    const saved = await saveBusinessWorkflowSkill(currentUserId.value, {
      run_id: turn.runId,
      name,
      category_id: workflowSaveForm.value.categoryId,
      default_inputs: { days, output: workflowSaveForm.value.output }
    });
    turn.workflowSavedSkill = saved.skill || null;
    await Promise.all([refreshSkills(currentUserId.value), refreshMySkills()]);
    setSkillView("mine");
    workflowSaveDialog.value = null;
  } catch (error) {
    workflowSaveError.value = String((error && error.message) || error);
  } finally {
    workflowSaving.value = false;
  }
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
const conversationExporting = ref(false);
const conversationWorkbench = ref(null);
const visibleTurnStart = ref(0);
const CONVERSATION_TURN_BATCH_SIZE = 10;
let conversationScrollRequestId = 0;
let loadingEarlierTurns = false;
// 当前任务对应的真实多轮对话(通过网页发起的);历史 mock 任务返回 null
const liveConversation = computed(() => {
  const conv = activeTaskItem.value?.conversation;
  return conv && conv.live ? conv : null;
});
const {
  state: conversationShare,
  selectedCount: conversationShareSelectedCount,
  allSelected: conversationShareAllSelected,
  open: openConversationShare,
  close: closeConversationShare,
  isSelected: conversationShareTurnSelected,
  toggle: toggleConversationShareTurn,
  toggleAll: toggleAllConversationShareTurns,
  copyLink: copyConversationShareLink,
  revoke: revokeActiveConversationShare
} = useConversationShare({
  currentUserId,
  liveConversation,
  clearPendingTaskSave,
  saveUserTasks,
  revealAllTurns: () => { visibleTurnStart.value = 0; }
});
const visibleConversationTurns = computed(() => {
  const turns = liveConversation.value?.turns || [];
  const start = Math.min(visibleTurnStart.value, Math.max(0, turns.length - 1));
  return turns.slice(start).map((turn, offset) => ({ turn, index: start + offset }));
});
const activeStoppableTurn = computed(() => {
  const turns = liveConversation.value?.turns || [];
  return [...turns].reverse().find((turn) => (
    (turn.status === "running" && turn.runId) || Boolean(turn.answerQueue)
  )) || null;
});
const stoppingRunId = ref("");
const {
  allowedApprovalChoices,
  approvalBusy,
  approvalError,
  approvalSummary,
  clearApprovalsForRun,
  dismissApprovalAsDenied,
  handleApprovalResponded,
  pendingApproval,
  respondToApproval,
  showPendingApproval,
  syncRunApprovals,
} = useApprovalFlow({ currentUserId });

async function stopActiveRun() {
  const turn = activeStoppableTurn.value;
  if (!turn || stoppingRunId.value) return;
  const backendRunning = turn.status === "running" && Boolean(turn.runId);
  const runId = turn.runId;

  stopAnswerTypewriter(turn);
  stopReasoningTypewriter(turn);
  if (!backendRunning) return;
  if (!currentUserId.value) return;
  stoppingRunId.value = runId;
  runEventStreamAborts.get(turn)?.();
  runEventStreamAborts.delete(turn);
  turn.status = "cancelled";
  turn.backendStatus = {
    ...(turn.backendStatus || {}),
    status: "cancelled",
    error: ""
  };
  turn.error = "";
  turn.cancelledAt = Date.now();
  clearApprovalsForRun(runId);
  const task = activeTaskItem.value;
  if (task) task.status = "paused";

  try {
    await stopRun(runId, currentUserId.value);
  } catch (error) {
    turn.error = String(error?.message || error);
  } finally {
    if (stoppingRunId.value === runId) stoppingRunId.value = "";
  }
}

// 把 Agent 回复的 markdown 渲染为安全的 HTML(dompurify 防 XSS)
function renderMarkdown(text) {
  return renderAnswerMarkdown(text);
}

function answerWithoutArtifactLinks(turn) {
  const text = String(turn?.answer || "");
  if (!Array.isArray(turn?.artifacts) || !turn.artifacts.length) return text;
  const artifactIds = new Set(turn.artifacts.map((item) => String(item?.id || "")));
  return text
    .replace(
      /\[[^\]]+\]\(\/api\/(?:business-)?artifacts\/([a-f0-9]{32})\/download\)/g,
      (match, artifactId) => artifactIds.has(artifactId) ? "" : match
    )
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}

const vAnswerCharts = {
  mounted(element, binding) {
    if (binding.value !== false) renderAnswerCharts(element);
  },
  updated(element, binding) {
    if (binding.value !== false) renderAnswerCharts(element);
    else disposeAnswerCharts(element);
  },
  beforeUnmount(element) {
    disposeAnswerCharts(element);
  }
};

const answerCopyTimers = new WeakMap();

async function copyTurnAnswer(turn) {
  const text = String(turn?.answer || "");
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  turn.copyState = "copied";
  const previousTimer = answerCopyTimers.get(turn);
  if (previousTimer) window.clearTimeout(previousTimer);
  const timer = window.setTimeout(() => {
    turn.copyState = "";
    answerCopyTimers.delete(turn);
  }, 1600);
  answerCopyTimers.set(turn, timer);
}

function setTurnReaction(turn, reaction) {
  if (!turn) return;
  turn.reaction = turn.reaction === reaction ? "" : reaction;
}

function closeAnswerDetail(options = {}) {
  const trigger = answerDetailAnchor.value;
  answerDetailTurn.value = null;
  answerDetailAnchor.value = null;
  answerDetailPosition.value = { visibility: "hidden" };
  if (answerDetailPositionFrame) {
    cancelAnimationFrame(answerDetailPositionFrame);
    answerDetailPositionFrame = 0;
  }
  if (options.restoreFocus && trigger?.isConnected) {
    nextTick(() => trigger.focus({ preventScroll: true }));
  }
}

function setAnswerDetailPopover(element) {
  answerDetailPopover.value = element;
  if (element) scheduleAnswerDetailPosition();
}

function positionAnswerDetail() {
  answerDetailPositionFrame = 0;
  const anchor = answerDetailAnchor.value;
  const popover = answerDetailPopover.value;
  if (!answerDetailTurn.value || !anchor?.isConnected || !popover) return;

  const viewportPadding = 16;
  const anchorGap = 8;
  const anchorRect = anchor.getBoundingClientRect();
  const workbenchRect = conversationWorkbench.value?.getBoundingClientRect();
  const contentLeft = Math.max(viewportPadding, Math.ceil((workbenchRect?.left || 0) + viewportPadding));
  const availableWidth = Math.max(0, window.innerWidth - contentLeft - viewportPadding);
  const width = Math.min(248, availableWidth);
  const maxLeft = Math.max(contentLeft, window.innerWidth - viewportPadding - width);
  const rightOpeningLeft = anchorRect.left;
  const leftOpeningLeft = anchorRect.right - width;
  const left = Math.min(
    maxLeft,
    Math.max(contentLeft, rightOpeningLeft + width <= window.innerWidth - viewportPadding ? rightOpeningLeft : leftOpeningLeft)
  );

  const naturalHeight = Math.min(320, Math.max(popover.scrollHeight, popover.offsetHeight));
  const spaceAbove = Math.max(0, anchorRect.top - anchorGap - viewportPadding);
  const spaceBelow = Math.max(0, window.innerHeight - anchorRect.bottom - anchorGap - viewportPadding);
  const openAbove = spaceAbove >= naturalHeight || spaceAbove >= spaceBelow;
  const maxHeight = Math.max(0, Math.min(320, openAbove ? spaceAbove : spaceBelow));
  const renderedHeight = Math.min(naturalHeight, maxHeight);
  const top = openAbove
    ? Math.max(viewportPadding, anchorRect.top - anchorGap - renderedHeight)
    : Math.min(window.innerHeight - viewportPadding - renderedHeight, anchorRect.bottom + anchorGap);

  answerDetailPosition.value = {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${Math.round(width)}px`,
    maxHeight: `${Math.round(maxHeight)}px`,
    visibility: "visible"
  };
}

function scheduleAnswerDetailPosition() {
  if (!answerDetailTurn.value || answerDetailPositionFrame) return;
  answerDetailPositionFrame = requestAnimationFrame(positionAnswerDetail);
}

async function toggleAnswerDetail(turn, event) {
  if (answerDetailTurn.value === turn) {
    closeAnswerDetail({ restoreFocus: true });
    return;
  }
  answerDetailAnchor.value = event?.currentTarget || null;
  answerDetailPosition.value = { visibility: "hidden" };
  answerDetailTurn.value = turn;
  await nextTick();
  positionAnswerDetail();
  answerDetailPopover.value?.focus({ preventScroll: true });
}

function answerModelLabel(turn) {
  const model = String(turn?.responseModel || turn?.requestedModel || "").trim();
  if (!model) return "暂无记录";
  return modelOptions.value.find((item) => item.id === model || item.model === model)?.name || model;
}

function answerDetailIsLegacy(turn) {
  return turn?.status === "done" && (!turn?.responseModel || !turn?.completedAt);
}

function timestampMilliseconds(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
}

function shanghaiDateParts(value) {
  const milliseconds = timestampMilliseconds(value);
  if (!milliseconds) return null;
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(date).map((part) => [part.type, part.value]));
}

function latestTerminalTurn(task) {
  const turns = task?.conversation?.turns;
  if (!Array.isArray(turns)) return null;
  return [...turns].reverse().find((turn) => ["done", "failed", "cancelled"].includes(turn?.status)) || null;
}

function taskTerminalTimestamp(task) {
  const turn = latestTerminalTurn(task);
  if (!turn) return null;
  if (turn.status === "failed") return turn.failedAt;
  if (turn.status === "cancelled") return turn.cancelledAt;
  return turn.completedAt;
}

function shanghaiDayNumber(parts) {
  if (!parts) return null;
  return Math.floor(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000);
}

function taskTimeBucket(task) {
  if (task?.status === "processing" || taskRunningTurn(task)) return "recent";
  const completedDay = shanghaiDayNumber(shanghaiDateParts(taskTerminalTimestamp(task)));
  const today = shanghaiDayNumber(shanghaiDateParts(Date.now()));
  if (completedDay === null || today === null) return "earlier";
  const daysAgo = today - completedDay;
  if (daysAgo <= 0) return "recent";
  if (daysAgo === 1) return "yesterday";
  return "earlier";
}

function taskTimeLabel(task) {
  if (task?.status === "processing" || taskRunningTurn(task)) return "进行中";
  const completed = shanghaiDateParts(taskTerminalTimestamp(task));
  if (!completed) return "未记录";
  const today = shanghaiDateParts(Date.now());
  const time = `${completed.hour}:${completed.minute}`;
  const completedDay = shanghaiDayNumber(completed);
  const todayDay = shanghaiDayNumber(today);
  if (completedDay !== null && todayDay !== null && completedDay >= todayDay) return time;
  if (completedDay !== null && todayDay !== null && completedDay === todayDay - 1) return "昨天";
  const monthDay = `${String(completed.month).padStart(2, "0")}/${String(completed.day).padStart(2, "0")}`;
  return completed.year === today?.year ? monthDay : `${completed.year}/${monthDay}`;
}

function taskTimeDatetime(task) {
  if (task?.status === "processing" || taskRunningTurn(task)) return undefined;
  const milliseconds = timestampMilliseconds(taskTerminalTimestamp(task));
  return milliseconds ? new Date(milliseconds).toISOString() : undefined;
}

function taskTimeTitle(task) {
  if (task?.status === "processing" || taskRunningTurn(task)) return "任务正在执行";
  const turn = latestTerminalTurn(task);
  const completed = shanghaiDateParts(taskTerminalTimestamp(task));
  if (!turn || !completed) return "未记录真实完成时间";
  const prefix = turn.status === "done" ? "完成于" : turn.status === "cancelled" ? "中断于" : "失败于";
  const date = [completed.year, completed.month, completed.day].map((part) => String(part).padStart(2, "0")).join("-");
  return `${prefix} ${date} ${completed.hour}:${completed.minute}:${completed.second}`;
}

function answerCompletedTimeLabel(value) {
  const completed = shanghaiDateParts(value);
  if (!completed) return "暂无记录";
  const today = shanghaiDateParts(Date.now());
  const time = `${completed.hour}:${completed.minute}`;
  if (
    today
    && completed.year === today.year
    && completed.month === today.month
    && completed.day === today.day
  ) return `今天 ${time}`;
  return `${completed.year}年${completed.month}月${completed.day}日 ${time}`;
}

function answerTerminalTimeLabel(turn) {
  const timestamp = turn?.status === "failed"
    ? turn?.failedAt
    : (turn?.status === "cancelled" ? turn?.cancelledAt : turn?.completedAt);
  return answerCompletedTimeLabel(timestamp);
}

function answerTerminalTimeTitle(turn) {
  if (turn?.status === "failed") return "失败时间";
  if (turn?.status === "cancelled") return "中断时间";
  return "完成时间";
}

function applyRunFailure(target, source, fallback = "运行失败") {
  target.error = String(source?.error_message || source?.error || source?.message || fallback);
  target.errorCode = String(source?.error_code || source?.code || "unknown");
  target.errorAction = String(source?.action || "retry");
  target.retryable = source?.retryable !== false;
  target.supportId = String(source?.support_id || source?.run_id || target.runId || "");
}

function turnCanRetry(turn) {
  if (!turn) return false;
  if (turn.status === "done" || turn.status === "cancelled") return true;
  return turn.status === "failed" && turn.retryable !== false;
}

function retryTurn(conversation, turn) {
  if (!conversation || !turn?.user || hasRunningRun.value || selectedModel.value?.unavailable) return;
  const task = tasks.value.find((item) => item.conversation?.sessionId === conversation.sessionId);
  if (!task) return;
  runTurn(conversation, task, turn.user);
}

function requestConversationShareRevoke() {
  if (!conversationShare.active || !conversationShare.sessionId) return;
  deleteConfirm.value = {
    type: "conversation_share",
    title: "撤销对话分享",
    message: "撤销后链接将立即失效，对应的对话与文件快照也会从服务器删除。确定继续吗？",
    target: conversationShare.sessionId,
    error: ""
  };
}

async function exportActiveConversation() {
  const conversation = liveConversation.value;
  if (!conversation || !currentUserId.value || conversationExporting.value) return;
  conversationExporting.value = true;
  try {
    // 先把最后一轮防抖写入提前落盘，保证服务端导出内容是最新的。
    clearPendingTaskSave();
    await saveUserTasks();
    const { blob, filename } = await exportWebConversation(currentUserId.value, conversation.sessionId);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  } finally {
    conversationExporting.value = false;
  }
}

const activeConversation = computed(() => {
  const currentTask = activeTaskItem.value;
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

// 右侧工作面板只投影现有任务状态，不创建新的业务数据或执行链路。
const workspacePanelTurn = computed(() => {
  const turns = liveConversation.value?.turns || [];
  return turns.length ? turns[turns.length - 1] : null;
});
const workspacePanelBackend = computed(() => workspacePanelTurn.value?.backendStatus || null);

function workspaceToolStep(toolName) {
  const tool = String(toolName || "").trim().toLowerCase();
  if (tool.includes("web_search") || tool.includes("search_web")) {
    return { key: "public-search", label: "检索公开资料" };
  }
  if (tool.includes("web_extract") || tool.includes("browser") || tool.includes("crawl")) {
    return { key: "web-review", label: "提取并核对网页信息" };
  }
  if (tool.includes("kb_search") || tool.includes("knowledge")) {
    return { key: "knowledge-search", label: "查询知识库资料" };
  }
  if (["database", "mysql", "postgres", "oracle", "sqlite", "sql_", "query_db"].some((name) => tool.includes(name))) {
    return { key: "database-query", label: "查询业务数据" };
  }
  if (["attachment", "document", "file_", "read_file"].some((name) => tool.includes(name))) {
    return { key: "file-analysis", label: "读取并分析任务文件" };
  }
  return { key: "other-tools", label: "调用所需工具完成处理" };
}

function workspaceToolStatus(calls) {
  if (calls.some((item) => item.status === "running")) return "running";
  if (calls.some((item) => item.status === "failed")) return "failed";
  return "completed";
}

function summarizeWorkspaceToolSteps(calls) {
  const grouped = new Map();
  for (const call of calls) {
    const step = workspaceToolStep(call?.tool);
    const group = grouped.get(step.key) || { ...step, calls: [] };
    group.calls.push(call);
    grouped.set(step.key, group);
  }
  return [...grouped.values()].map((step) => ({
    key: step.key,
    label: step.label,
    status: workspaceToolStatus(step.calls)
  }));
}

function workspaceStepStatusLabel(status) {
  if (status === "completed") return "已完成";
  if (status === "failed") return "失败";
  if (status === "pending") return "等待执行";
  return "进行中";
}

const workspacePanelSteps = computed(() => {
  if (activeSection.value !== "task") return [];
  const turn = workspacePanelTurn.value;
  if (!turn) return [];
  const backend = workspacePanelBackend.value || {};
  const calls = Array.isArray(backend.tool_calls) ? backend.tool_calls : [];
  const runStatus = String(backend.status || turn.status || "running");
  const failed = ["failed", "cancelled"].includes(runStatus);
  const done = ["completed", "done"].includes(runStatus);
  const hasAnswer = Boolean(turn.answer || turn.answerQueue);
  const toolSteps = summarizeWorkspaceToolSteps(calls);
  const toolsSettled = calls.length > 0 && !calls.some((item) => item.status === "running");
  const includeSynthesis = calls.length > 0 && (toolsSettled || hasAnswer || done || failed);
  const includeAnswer = hasAnswer || done;
  const reservedSlots = Number(includeSynthesis) + Number(includeAnswer);
  const visibleTools = toolSteps.slice(0, Math.max(0, 5 - reservedSlots));
  const steps = [{
    key: "analysis",
    label: "分析任务要求并确定处理方式",
    status: failed && !calls.length && !hasAnswer
      ? "failed"
      : (calls.length || hasAnswer || done ? "completed" : "running")
  }, ...visibleTools];

  if (includeSynthesis) {
    const researchTask = toolSteps.some((step) => ["public-search", "web-review", "knowledge-search"].includes(step.key));
    steps.push({
      key: "synthesis",
      label: researchTask ? "整理并核对检索结果" : "整理并核对执行结果",
      status: failed && !hasAnswer ? "failed" : (hasAnswer || done ? "completed" : "running")
    });
  }
  if (includeAnswer) {
    steps.push({
      key: "answer",
      label: "组织并生成最终回答",
      status: failed ? "failed" : (done && !turn.answerQueue ? "completed" : "running")
    });
  }
  return steps.slice(0, 6);
});
const workspacePanelTools = computed(() => {
  if (activeSection.value !== "task") return [];
  const calls = workspacePanelBackend.value?.tool_calls || [];
  if (calls.length) return calls.slice(-4).map((item) => ({
    text: `${item.tool} · ${item.status === "running" ? "执行中" : item.status === "failed" ? "失败" : "已完成"}${item.duration != null ? ` · ${item.duration}s` : ""}`
  }));
  const process = workspacePanelTurn.value?.process || activeConversation.value?.process || [];
  return process.filter((item) => item && (item.kind === "cmd" || item.kind === "step")).slice(-3);
});
const workspacePanelKnowledge = computed(() => {
  if (workspacePanelBackend.value?.knowledge_bases?.length) return workspacePanelBackend.value.knowledge_bases;
  if (liveConversation.value?.knowledgeBases?.length) return liveConversation.value.knowledgeBases;
  return selectedKnowledgeBases.value.map((knowledgeBase) => knowledgeBase.name);
});
const workspacePanelStatus = computed(() => {
  const turn = workspacePanelTurn.value;
  if (!turn) return t("newTask");
  const status = workspacePanelBackend.value?.status || turn.status;
  if (status === "failed") return t("executionFailed", { error: workspacePanelBackend.value?.error || turn.error || t("unknownError") });
  if (status === "completed" || status === "done") return "已完成";
  if (status === "cancelled") return "已中断";
  if (status === "waiting_for_approval") return "等待审批";
  if (status === "queued") return "排队中";
  return "执行中";
});
const runtimeDefaultModelName = computed(() => modelOptions.value.find((model) =>
  model.id !== "auto" && model.enabled && model.credentialConfigured
)?.id || "deepseek-v4-pro");
const workspacePanelModel = computed(() => {
  const value = workspacePanelBackend.value?.model || liveConversation.value?.modelLabel || selectedModel.value.name;
  return ["hermes agent", "hermes-agent", "auto"].includes(String(value || "").trim().toLowerCase())
    ? runtimeDefaultModelName.value
    : value;
});
const workspacePanelAttachments = computed(() => liveConversation.value?.attachments || []);
function workspaceArtifactDownloadUrl(artifact) {
  const url = String(artifact?.download_url || "");
  return /^\/api\/(?:business-)?artifacts\/[a-f0-9]{32}\/download(?:[?#].*)?$/.test(url) ? url : "";
}
const workspacePanelGeneratedFiles = computed(() => {
  const files = [];
  const seen = new Set();
  for (const turn of liveConversation.value?.turns || []) {
    for (const artifact of turn?.artifacts || []) {
      const id = String(artifact?.id || "");
      const downloadUrl = workspaceArtifactDownloadUrl(artifact);
      if (!id || !downloadUrl || seen.has(id)) continue;
      seen.add(id);
      files.push({
        id,
        filename: String(artifact?.filename || "下载文件"),
        downloadUrl
      });
    }
  }
  return files;
});

function selectSection(section) {
  closeAnswerDetail();
  taskFilterOpen.value = false;
  activeSection.value = section;
  flushInactiveRunOutput();
  if (section === "skills") refreshSkills(currentUserId.value);
  if (section === "automation") loadJobs();
}

async function selectTask(task) {
  const requestId = ++conversationScrollRequestId;
  const selectedTaskId = taskIdentity(task);
  loadingEarlierTurns = false;
  taskFilterOpen.value = false;
  const turns = task.conversation?.turns || [];
  visibleTurnStart.value = Math.max(0, turns.length - CONVERSATION_TURN_BATCH_SIZE);
  activateTask(task);
  syncComposerSelectionsForTask(task);
  syncSelectedModelForTask(task);
  flushInactiveRunOutput();
  processExpanded.value = false;
  selectSection("task");
  await nextTick();
  if (requestId !== conversationScrollRequestId || activeTaskId.value !== selectedTaskId) return;
  const workbench = conversationWorkbench.value;
  if (!workbench) return;
  workbench.scrollTop = workbench.scrollHeight;
  requestAnimationFrame(() => {
    if (requestId === conversationScrollRequestId && conversationWorkbench.value === workbench) {
      workbench.scrollTop = workbench.scrollHeight;
    }
  });
}

async function onConversationScroll(event) {
  const workbench = event.currentTarget;
  if (workbench.scrollTop > 80 || visibleTurnStart.value <= 0 || loadingEarlierTurns) return;
  const requestId = conversationScrollRequestId;
  loadingEarlierTurns = true;
  const previousHeight = workbench.scrollHeight;
  const previousTop = workbench.scrollTop;
  visibleTurnStart.value = Math.max(0, visibleTurnStart.value - CONVERSATION_TURN_BATCH_SIZE);
  await nextTick();
  if (requestId === conversationScrollRequestId && conversationWorkbench.value === workbench) {
    workbench.scrollTop = previousTop + workbench.scrollHeight - previousHeight;
  }
  loadingEarlierTurns = false;
}

function startNewTask() {
  taskFilterOpen.value = false;
  prompt.value = "";
  selectedFiles.value = [];
  pendingAttachmentSessionId.value = "";
  attachmentPage.value = 1;
  selectedModel.value = autoModelOption();
  selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

function workflowSkillCommand(text) {
  const value = String(text || "").trim();
  if (!value.startsWith("/")) return null;
  const workflows = installedSkills.value.filter((skill) => skill.source === "business_workflow");
  for (const skill of workflows) {
    const commands = [skill.command, skill.name, skill.displayName]
      .map((item) => `/${String(item || "").trim()}`)
      .filter((item) => item !== "/");
    const command = commands.find((item) => value === item || value.startsWith(`${item} `));
    if (command) return { skill, remainder: value.slice(command.length).trim() };
  }
  return null;
}

async function submitPrompt() {
  if (hasRunningRun.value) return;
  const typedPrompt = prompt.value.trim();
  const command = workflowSkillCommand(typedPrompt);
  if (command && !selectedSkillNames.value.includes(command.skill.name)) {
    chooseSkill(command.skill, command.remainder);
    return;
  }
  const selectedWorkflowSkills = selectedSkillObjects.value.filter(
    (skill) => skill.source === "business_workflow"
  );
  const title = typedPrompt || (
    selectedWorkflowSkills.length
      ? `执行${selectedWorkflowSkills.map((skill) => `「${skill.displayName}」`).join("、")}`
      : ""
  );
  if (!title) {
    document.querySelector("#promptInput")?.focus();
    return;
  }
  if (attachmentUploading.value) return;

  const displayTitle = title.length > 18 ? `${title.slice(0, 18)}...` : title;
  const sessionId = pendingAttachmentSessionId.value || `web-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  pendingAttachmentSessionId.value = sessionId;
  let uploadedAttachments = [];
  if (selectedFiles.value.length) {
    attachmentUploading.value = true;
    attachmentError.value = "";
    let cursor = 0;
    const uploadWorker = async () => {
      while (cursor < selectedFiles.value.length) {
        const item = selectedFiles.value[cursor++];
        if (item.attachmentId) continue;
        item.status = "uploading";
        item.progress = 0;
        try {
          const uploaded = await uploadAttachment({
            sessionKey: currentUserId.value,
            sessionId,
            file: item.file,
            onProgress: (progress) => { item.progress = progress; }
          });
          item.status = "uploaded";
          item.progress = 100;
          item.attachmentId = uploaded.id;
          item.uploaded = uploaded;
        } catch (error) {
          item.status = "failed";
          item.error = String((error && error.message) || error);
        }
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(3, selectedFiles.value.length) }, uploadWorker));
      const failed = selectedFiles.value.filter((item) => item.status === "failed");
      if (failed.length) {
        attachmentError.value = `${failed.length} 个附件上传或解析失败，可再次点击发送重试。`;
        return;
      }
      uploadedAttachments = selectedFiles.value.map((item) => item.uploaded).filter(Boolean);
    } catch (error) {
      attachmentError.value = String((error && error.message) || error);
      return;
    } finally {
      attachmentUploading.value = false;
    }
  }
  const knowledgeBasesForTask = selectedKnowledgeBases.value.map((knowledgeBase) => ({
    name: knowledgeBase.name,
    description: knowledgeBase.description,
    category: knowledgeBase.category,
    owner: knowledgeBase.owner,
    documentCount: knowledgeBase.documentCount,
    scope: knowledgeBase.scope
  }));
  const knowledgeBaseForTask = knowledgeBasesForTask[0] || null;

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
    agentLabel = { name: team.name, role: `角色团 · ${(team.members || []).length} 名成员` };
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
  const mergedSkillInputs = Object.fromEntries(
    mergedSkills
      .filter((name) => selectedSkillInputs.value[name])
      .map((name) => [name, { ...selectedSkillInputs.value[name] }])
  );
  const mergedSkillObjects = mergedSkills.map((name) => {
    const skill = installedSkills.value.find((item) => item.name === name) || allSkills.value.find((item) => item.name === name);
    return skill
      ? { name: skill.name, displayName: skill.displayName, description: skill.description, color: skill.color, initials: skill.initials }
      : { name, displayName: "", description: "", color: "purple", initials: String(name || "?").slice(0, 1).toUpperCase() };
  });
  const selectedRunModel = selectedModel.value?.id && selectedModel.value.id !== "auto" ? selectedModel.value.id : "";
  // 专家/团绑定的库 + 用户在聊天框手选的库,合并去重透传(后端据此授权 kb_search 检索范围)。
  const userKnowledgeBases = knowledgeBasesForTask.map((knowledgeBase) => knowledgeBase.name);
  const mergedKnowledgeBases = Array.from(new Set([...agentKnowledgeBases, ...userKnowledgeBases]));

  // 每个新任务 = 一个独立对话(session_id),用 turns 承接多轮消息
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
    skillInputs: mergedSkillInputs,
    skillObjects: mergedSkillObjects,
    teamMembers: agentTeamMembers, // 专家团成员完整配置(阶段4)
    knowledgeBases: mergedKnowledgeBases, // 专家/团绑库 + 用户手选库(阶段3a)
    attachments: uploadedAttachments,
    attachmentIds: uploadedAttachments.map((item) => item.id)
  });

  const summaryParts = [];
  if (agentLabel) summaryParts.push(`${agentLabel.role}`);
  if (knowledgeBaseForTask) {
    const knowledgeSummary = knowledgeBasesForTask.length > 1
      ? `${knowledgeBaseForTask.name} 等 ${knowledgeBasesForTask.length} 个`
      : knowledgeBaseForTask.name;
    summaryParts.push(`知识来源：${knowledgeSummary}`);
  }

  const task = reactive({
    title: displayTitle,
    summary: summaryParts.length ? summaryParts.join(" · ") : "正在执行…",
    knowledgeBase: knowledgeBaseForTask,
    knowledgeBases: knowledgeBasesForTask,
    expert: agentLabel,
    status: "processing",
    conversation
  });

  tasks.value = [task, ...tasks.value];
  visibleTurnStart.value = 0;
  activateTask(task);
  prompt.value = "";
  selectedFiles.value = [];
  pendingAttachmentSessionId.value = "";
  attachmentPage.value = 1;
  activeResult.value = "preview";
  taskFilterOpen.value = false;
  selectSection("task");

  runTurn(conversation, task, title);
  saveUserTasks().catch(() => {});
}

// 在当前任务里继续追问(多轮)
function sendFollowup() {
  if (hasRunningRun.value && !taskRunningTurn(activeTaskItem.value)) return;
  if (selectedModel.value?.unavailable) return;
  const text = followupPrompt.value.trim();
  if (!text) return;
  const currentTask = activeTaskItem.value;
  const conv = currentTask?.conversation;
  if (!conv || !conv.live) return;
  const last = conv.turns[conv.turns.length - 1];
  if (last && (last.status === "running" || last.answerQueue)) return;
  if (requestsWorkflowSave(text)) {
    const candidateTurn = [...conv.turns].reverse().find(
      (turn) => turn.workflowCandidate?.eligible
        && workflowCandidateIsFresh(turn.workflowCandidate)
        && !turn.workflowSavedSkill
    );
    if (candidateTurn) {
      followupPrompt.value = "";
      openWorkflowSaveDialog(candidateTurn);
      return;
    }
    const sourceTurn = [...conv.turns].reverse().find(
      (turn) => turn.status === "done" && String(turn.user || "").trim() && !requestsWorkflowSave(turn.user)
    );
    const latestCandidate = [...conv.turns].reverse().find((turn) => turn.workflowCandidate)?.workflowCandidate;
    followupPrompt.value = "";
    openWorkflowReplayDialog(
      sourceTurn,
      conv,
      currentTask,
      latestCandidate?.reason || (
        latestCandidate && !workflowCandidateIsFresh(latestCandidate)
          ? "临时工作流候选已过期，需要重新执行并录制。"
          : "刚才的操作没有形成可用的临时工作流，需要重新执行并录制。"
      )
    );
    return;
  }
  const selectedRunModel = selectedModel.value?.id && selectedModel.value.id !== "auto" ? selectedModel.value.id : "";
  applyComposerSelectionsToConversation(conv);
  conv.model = selectedRunModel;
  conv.modelLabel = selectedModel.value?.name || "Auto";
  followupPrompt.value = "";
  runTurn(conv, currentTask, text);
  saveUserTasks().catch(() => {});
}

function onFollowupKeydown(event) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  sendFollowup();
}

const runStatusPollers = new Map();
const runEventStreamAborts = new Map();

function turnIsForeground(conversation, task) {
  return !document.hidden
    && activeSection.value === "task"
    && activeTaskItem.value === task
    && liveConversation.value === conversation;
}

function recordCompletedTurnHistory(conversation, turn, output) {
  if (!conversation || !turn || turn.historyRecorded === true) return;
  const user = String(turn.user || "");
  const answer = String(output || "");
  const history = Array.isArray(conversation.history) ? conversation.history : [];
  history.push({ role: "user", content: user });
  history.push({ role: "assistant", content: answer });
  conversation.history = history;
  turn.historyRecorded = true;
}

function applyPolledRunStatus(turn, runId, conversation, task, status, options = {}) {
  if (turn.status !== "running") return true;
  turn.backendStatus = {
    status: status.status,
    error: status.error || "",
    model: status.model || "",
    active_tool: status.active_tool || null,
    activity: Array.isArray(status.activity) ? status.activity : [],
    tool_calls: Array.isArray(status.tool_calls) ? status.tool_calls : [],
    knowledge_bases: Array.isArray(status.knowledge_bases) ? status.knowledge_bases : [],
    toolsets: Array.isArray(status.toolsets) ? status.toolsets : [],
    skills: Array.isArray(status.skills) ? status.skills : [],
    team_members: Array.isArray(status.team_members) ? status.team_members : [],
    attachment_count: Number(status.attachment_count) || 0,
    pending_approval: status.pending_approval ? {
      approval_id: String(status.pending_approval.approval_id || ""),
      tool: String(status.pending_approval.tool || ""),
    } : null,
    pending_approvals: (Array.isArray(status.pending_approvals) ? status.pending_approvals : [])
      .map((item) => ({
        approval_id: String(item?.approval_id || ""),
        tool: String(item?.tool || ""),
      })),
  };
  if (status.model) turn.responseModel = String(status.model);
  syncRunApprovals(turn, { ...status, run_id: runId });
  if (status.business_workflow_candidate) turn.workflowCandidate = status.business_workflow_candidate;
  if (Array.isArray(status.artifacts)) mergeTurnArtifacts(turn, status.artifacts);

  if (status.status === "completed") {
    const output = String(status.output || "");
    turn.completedAt = Number(status.completed_at || status.updated_at || 0) || null;
    reconcileAnswerOutput(turn, output, {
      instant: options.instant === true || !turnIsForeground(conversation, task),
    });
    turn.llmOutput = String(status.llm_output || "");
    turn.llmOutputRecorded = status.llm_output_recorded === true;
    stopReasoningTypewriter(turn, { flush: true });
    turn.status = "done";
    task.status = "done";
    recordCompletedTurnHistory(conversation, turn, output);
    clearApprovalsForRun(runId);
    maybeOpenRequestedWorkflowSave(turn, conversation, task);
    saveUserTasks().catch(() => {});
    return true;
  }
  if (status.status === "failed") {
    stopAnswerTypewriter(turn, { flush: true });
    stopReasoningTypewriter(turn, { flush: true });
    turn.status = "failed";
    turn.failedAt = Number(status.failed_at || status.updated_at || 0) || null;
    applyRunFailure(turn, status);
    clearApprovalsForRun(runId);
    task.status = "paused";
    saveUserTasks().catch(() => {});
    return true;
  }
  if (status.status === "cancelled") {
    stopAnswerTypewriter(turn, { flush: true });
    stopReasoningTypewriter(turn, { flush: true });
    turn.status = "cancelled";
    turn.cancelledAt = Number(status.cancelled_at || status.updated_at || 0) || null;
    turn.error = "";
    clearApprovalsForRun(runId);
    task.status = "paused";
    saveUserTasks().catch(() => {});
    return true;
  }
  return false;
}

async function refreshRunStatus(turn, runId, conversation, task, options = {}) {
  try {
    const status = await fetchRunStatus(runId, currentUserId.value);
    return applyPolledRunStatus(turn, runId, conversation, task, status, options);
  } catch (error) {
    if (error?.status !== 404 || turn.status !== "running") return false;
    stopAnswerTypewriter(turn, { flush: true });
    stopReasoningTypewriter(turn, { flush: true });
    turn.status = "failed";
    turn.error = "运行记录已过期或服务已重启，无法继续恢复";
    turn.failedAt = Date.now();
    task.status = "paused";
    clearApprovalsForRun(runId);
    saveUserTasks().catch(() => {});
    return true;
  }
}

function pollRunStatus(turn, runId, conversation, task, options = {}) {
  if (!runId || runStatusPollers.has(runId)) return;
  runStatusPollers.set(runId, null);
  const poll = async () => {
    const existingTimer = runStatusPollers.get(runId);
    if (existingTimer !== null && existingTimer !== undefined) window.clearTimeout(existingTimer);
    runStatusPollers.set(runId, null);
    if (turn.status !== "running") {
      runStatusPollers.delete(runId);
      return;
    }
    const terminal = await refreshRunStatus(turn, runId, conversation, task, options);
    if (terminal || turn.status !== "running") {
      runStatusPollers.delete(runId);
      return;
    }
    const timer = window.setTimeout(poll, 1000);
    runStatusPollers.set(runId, timer);
  };
  poll();
}

async function resumePersistedRuns(userId, options = {}) {
  if (!userId || currentUserId.value !== userId) return;
  const refreshes = [];
  for (const task of tasks.value) {
    const conversation = task?.conversation;
    if (!conversation?.live) continue;
    for (const turn of conversation.turns || []) {
      if (turn.status !== "running" || !turn.runId) continue;
      if (runStatusPollers.has(turn.runId)) {
        if (options.refreshTracked) {
          refreshes.push(refreshRunStatus(turn, turn.runId, conversation, task, { instant: true }));
        }
        continue;
      }
      pollRunStatus(turn, turn.runId, conversation, task, { instant: true });
    }
  }
  await Promise.all(refreshes);
}

// 发起一轮:新增一个 turn,调用后端,把流式事件灌进这个 turn
function runTurn(conversation, task, userMessage, options = {}) {
  const workflowSaveRequested = options.requestWorkflowSave === true || requestsWorkflowSave(userMessage);
  const captureWorkflow = options.captureWorkflow === true || workflowSaveRequested;
  const ownsInitialAttachments = conversation.turns.length === 0;
  const turn = reactive({
    user: userMessage,
    process: [],
    reasoningText: "",
    reasoningQueue: "",
    answer: "",
    answerQueue: "",
    llmOutput: "",
    llmOutputRecorded: false,
    status: "running", // running | done | failed | cancelled
    error: "",
    errorCode: "",
    errorAction: "",
    retryable: null,
    supportId: "",
    expanded: false,
    runId: "",
    backendStatus: null,
    artifacts: [],
    attachmentIds: ownsInitialAttachments ? [...(conversation.attachmentIds || [])] : [],
    attachments: ownsInitialAttachments ? [...(conversation.attachments || [])] : [],
    workflowCandidate: null,
    workflowSavedSkill: null,
    workflowSaveRequested,
    responseModel: "",
    requestedModel: String(conversation.model || ""),
    completedAt: null,
    failedAt: null,
    cancelledAt: null,
    historyRecorded: false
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
        skillInputs: conversation.skillInputs,
        teamMembers: conversation.teamMembers, // 专家团成员(空则后端忽略)
        knowledgeBases: conversation.knowledgeBases, // 知识库(空则后端忽略,阶段3a)
        attachmentIds: conversation.attachmentIds,
        captureWorkflow
      });
      turn.runId = runId;
      await saveUserTasks().catch(() => {});
      pollRunStatus(turn, runId, conversation, task);
      const abortEventStream = streamRunEvents(runId, {
        sessionKey: currentUserId.value,
        onEvent: (evt) => applyTurnEvent(conversation, task, turn, evt),
        onError: (err) => {
          runEventStreamAborts.delete(turn);
          if (turn.status === "running") {
            turn.process.push({ kind: "msg", text: `事件流已断开，正在通过运行状态恢复：${String((err && err.message) || err)}` });
          }
        },
        onDone: () => {
          runEventStreamAborts.delete(turn);
          if (turn.status === "running") {
            turn.process.push({ kind: "msg", text: "事件流已结束，正在通过运行状态恢复" });
          }
        }
      });
      runEventStreamAborts.set(turn, abortEventStream);
    } catch (err) {
      stopAnswerTypewriter(turn, { flush: true });
      stopReasoningTypewriter(turn, { flush: true });
      turn.status = "failed";
      applyRunFailure(turn, err, "运行启动失败");
      turn.responseModel = turn.responseModel || turn.requestedModel;
      turn.failedAt = Date.now();
      task.status = "paused";
    }
  })();
}

function appendReasoningProcess(process, text) {
  if (!Array.isArray(process) || !text) return;
  const last = process[process.length - 1];
  if (last && last.kind === "think") {
    last.text = `${last.text || ""}${text}`;
    return;
  }
  process.push({ kind: "think", text });
}

const reasoningTypeTimers = new WeakMap();

function takeQueuePrefix(queue, count) {
  if (!queue || count <= 0) return ["", queue || ""];
  let codeUnits = 0;
  let taken = 0;
  for (const char of queue) {
    codeUnits += char.length;
    taken += 1;
    if (taken >= count) break;
  }
  return [queue.slice(0, codeUnits), queue.slice(codeUnits)];
}

function adaptiveReasoningBatch(queue) {
  const size = queue.length;
  if (size >= 800) return 16;
  if (size >= 320) return 10;
  if (size >= 120) return 5;
  if (size >= 40) return 2;
  return 1;
}

function stopReasoningTypewriter(turn, options = {}) {
  if (!turn) return;
  const timer = reasoningTypeTimers.get(turn);
  if (timer) window.cancelAnimationFrame(timer);
  reasoningTypeTimers.delete(turn);
  if (options.flush && turn.reasoningQueue) {
    turn.reasoningText = `${turn.reasoningText || ""}${turn.reasoningQueue}`;
  }
  turn.reasoningQueue = "";
}

function startReasoningTypewriter(turn) {
  if (!turn || reasoningTypeTimers.has(turn)) return;
  const tick = () => {
    if (!turn.reasoningQueue || turn.answer || turn.status !== "running") {
      stopReasoningTypewriter(turn);
      return;
    }
    const [next, remaining] = takeQueuePrefix(
      turn.reasoningQueue,
      adaptiveReasoningBatch(turn.reasoningQueue)
    );
    turn.reasoningText = `${turn.reasoningText || ""}${next}`;
    turn.reasoningQueue = remaining;
    reasoningTypeTimers.set(turn, window.requestAnimationFrame(tick));
  };
  reasoningTypeTimers.set(turn, window.requestAnimationFrame(tick));
}

function enqueueReasoningText(turn, text) {
  if (!turn || !text) return;
  turn.reasoningQueue = `${turn.reasoningQueue || ""}${text}`;
  startReasoningTypewriter(turn);
}

const answerTypeTimers = new WeakMap();
const ANSWER_TYPE_INTERVAL_MS = 28;

function stopAnswerTypewriter(turn, options = {}) {
  if (!turn) return;
  const timer = answerTypeTimers.get(turn);
  if (timer !== undefined) window.clearTimeout(timer);
  answerTypeTimers.delete(turn);
  if (options.flush && turn.answerQueue) {
    turn.answer = `${turn.answer || ""}${turn.answerQueue}`;
  }
  turn.answerQueue = "";
}

function reconcileAnswerOutput(turn, output, options = {}) {
  if (!turn) return;
  const authoritative = String(output || "");
  if (!authoritative) {
    if (options.instant) stopAnswerTypewriter(turn, { flush: true });
    return;
  }
  if (options.instant || !authoritative.startsWith(String(turn.answer || ""))) {
    stopAnswerTypewriter(turn);
    turn.answer = authoritative;
    return;
  }
  stopAnswerTypewriter(turn);
  turn.answerQueue = authoritative.slice(String(turn.answer || "").length);
  startAnswerTypewriter(turn);
}

function flushInactiveRunOutput(options = {}) {
  for (const task of tasks.value) {
    const conversation = task?.conversation;
    if (!conversation?.live) continue;
    const shouldFlush = options.all === true || !turnIsForeground(conversation, task);
    if (!shouldFlush) continue;
    for (const turn of conversation.turns || []) {
      stopAnswerTypewriter(turn, { flush: true });
      stopReasoningTypewriter(turn, { flush: true });
    }
  }
}

function startAnswerTypewriter(turn) {
  if (!turn || answerTypeTimers.has(turn)) return;
  const tick = () => {
    if (!turn.answerQueue) {
      stopAnswerTypewriter(turn);
      return;
    }
    const [next, remaining] = takeQueuePrefix(turn.answerQueue, 1);
    turn.answer = `${turn.answer || ""}${next}`;
    turn.answerQueue = remaining;
    answerTypeTimers.set(turn, window.setTimeout(tick, ANSWER_TYPE_INTERVAL_MS));
  };
  answerTypeTimers.set(turn, window.setTimeout(tick, ANSWER_TYPE_INTERVAL_MS));
}

function enqueueAnswerText(turn, text) {
  if (!turn || !text) return;
  turn.answerQueue = `${turn.answerQueue || ""}${text}`;
  startAnswerTypewriter(turn);
}

// 把后端 SSE 事件映射到「当前这一轮」
function applyTurnEvent(conversation, task, turn, evt) {
  if (turn.status !== "running") return;
  switch (evt.event) {
    case "message.delta":
      stopReasoningTypewriter(turn, { flush: !turnIsForeground(conversation, task) });
      if (turnIsForeground(conversation, task)) enqueueAnswerText(turn, evt.delta);
      else turn.answer = `${turn.answer || ""}${evt.delta || ""}`;
      break;
    case "reasoning.available":
      if (turnIsForeground(conversation, task)) enqueueReasoningText(turn, evt.text);
      else turn.reasoningText = `${turn.reasoningText || ""}${evt.text || ""}`;
      appendReasoningProcess(turn.process, evt.text);
      break;
    case "tool.started":
      turn.process.push({ kind: "step", text: `调用工具 ${evt.tool || ""}`.trim() });
      if (evt.preview) turn.process.push({ kind: "cmd", text: evt.preview });
      break;
    case "tool.completed":
      if (evt.approval_id) handleApprovalResponded(evt);
      if (evt.workflow_candidate) turn.workflowCandidate = evt.workflow_candidate;
      if (evt.error) {
        const detail = String(evt.error_detail || "").trim();
        const message = detail ? `工具 ${evt.tool || ""} 执行出错：${detail}` : `工具 ${evt.tool || ""} 执行出错`;
        turn.process.push({ kind: "msg", text: message });
        if (!turn.error) turn.error = message;
      }
      break;
    case "artifact.created":
      if (evt.artifact) mergeTurnArtifacts(turn, [evt.artifact]);
      break;
    case "run.completed":
      stopReasoningTypewriter(turn, { flush: true });
      reconcileAnswerOutput(turn, evt.output, { instant: !turnIsForeground(conversation, task) });
      turn.llmOutput = String(evt.llm_output || "");
      turn.llmOutputRecorded = evt.llm_output_recorded === true;
      if (evt.workflow_candidate) turn.workflowCandidate = evt.workflow_candidate;
      if (Array.isArray(evt.artifacts)) mergeTurnArtifacts(turn, evt.artifacts);
      turn.responseModel = String(evt.model || turn.backendStatus?.model || "");
      turn.completedAt = Number(evt.completed_at || evt.timestamp || 0) || null;
      turn.status = "done";
      task.status = "done";
      recordCompletedTurnHistory(conversation, turn, evt.output || `${turn.answer || ""}${turn.answerQueue || ""}`);
      clearApprovalsForRun(turn.runId);
      maybeOpenRequestedWorkflowSave(turn, conversation, task);
      saveUserTasks().catch(() => {});
      break;
    case "run.failed":
      stopAnswerTypewriter(turn, { flush: true });
      stopReasoningTypewriter(turn, { flush: true });
      turn.status = "failed";
      turn.responseModel = String(evt.model || turn.backendStatus?.model || turn.requestedModel || "");
      turn.failedAt = Number(evt.failed_at || evt.timestamp || 0) || null;
      applyRunFailure(turn, evt);
      clearApprovalsForRun(turn.runId);
      task.status = "paused";
      saveUserTasks().catch(() => {});
      break;
    case "run.cancelled":
      stopAnswerTypewriter(turn, { flush: true });
      stopReasoningTypewriter(turn, { flush: true });
      turn.status = "cancelled";
      turn.responseModel = String(evt.model || turn.backendStatus?.model || turn.requestedModel || "");
      turn.cancelledAt = Number(evt.cancelled_at || evt.timestamp || 0) || null;
      turn.error = "";
      clearApprovalsForRun(turn.runId);
      task.status = "paused";
      saveUserTasks().catch(() => {});
      break;
    case "approval.request":
      showPendingApproval(turn, evt);
      break;
    case "approval.responded":
      handleApprovalResponded(evt);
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
    const wasActive = taskIsActive(task);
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

function performDeleteTask(task) {
  const wasActive = taskIsActive(task);
  const idx = tasks.value.indexOf(task);
  if (idx !== -1) tasks.value.splice(idx, 1);
  if (wasActive) {
    activateTask(tasks.value[0] || null);
    selectSection("home");
  }
}

function deleteTask(task) {
  taskMenuFor.value = null;
  deleteConfirm.value = {
    type: "task",
    title: "删除历史任务",
    message: `确定删除任务「${task.title}」吗？删除后无法恢复。`,
    target: task
  };
}

function closeDeleteConfirm() {
  if (deleteConfirmBusy.value) return;
  deleteConfirm.value = null;
}

async function confirmDelete() {
  const current = deleteConfirm.value;
  if (!current) return;
  deleteConfirmBusy.value = true;
  try {
    if (current.type === "task") {
      performDeleteTask(current.target);
    } else if (current.type === "job" && currentUserId.value) {
      await deleteJob(currentUserId.value, current.target.id);
      const sessionId = `cron_${current.target.id}`;
      const linkedTasks = tasks.value.filter((task) => (
        task?.automationJobId === current.target.id
        || task?.conversation?.sessionId === sessionId
      ));
      for (const linkedTask of linkedTasks) performDeleteTask(linkedTask);
      if (jobOutputJob.value?.id === current.target.id) closeJobOutput();
      await loadJobs();
    } else if (current.type === "job_runs" && currentUserId.value && jobOutputJob.value) {
      jobDeleteBusy.value = true;
      const result = await deleteJobRuns(
        currentUserId.value,
        jobOutputJob.value.id,
        current.runIds
      );
      const deletedRunIds = Array.isArray(result.deleted_run_ids) ? result.deleted_run_ids : current.runIds;
      const deletedSessionIds = new Set(Array.isArray(result.deleted_session_ids) ? result.deleted_session_ids : []);
      jobOutputRuns.value = jobOutputRuns.value.filter((run) => !deletedRunIds.includes(run.id));
      for (const linkedTask of tasks.value.filter((task) => deletedSessionIds.has(task?.conversation?.sessionId))) {
        performDeleteTask(linkedTask);
      }
      jobSelectedDeleteRunIds.value = [];
      jobDeleteSelectionMode.value = false;
      jobDownloadSuccess.value = Array.isArray(result.cleanup_warnings) && result.cleanup_warnings.length
        ? `已删除 ${deletedRunIds.length} 条执行记录，但部分关联数据清理失败`
        : `已删除 ${deletedRunIds.length} 条执行记录`;
    } else if (current.type === "workflow_skill" && currentUserId.value) {
      const skill = current.target;
      await deleteBusinessWorkflowSkill(currentUserId.value, skill.workflowId);
      selectedSkillNames.value = selectedSkillNames.value.filter((name) => name !== skill.name);
      const nextInputs = { ...selectedSkillInputs.value };
      delete nextInputs[skill.name];
      selectedSkillInputs.value = nextInputs;
      if (workflowSkillDialog.value?.name === skill.name) closeWorkflowSkillDialog();
      await Promise.all([refreshSkills(currentUserId.value), refreshMySkills()]);
    } else if (current.type === "workflow_category" && currentUserId.value) {
      applyWorkflowCategoryResponse(
        await deleteBusinessWorkflowCategory(currentUserId.value, current.target.id)
      );
    } else if (current.type === "conversation_share") {
      const revoked = await revokeActiveConversationShare();
      if (!revoked) {
        current.error = conversationShare.error || "撤销分享失败";
        return;
      }
    }
    deleteConfirm.value = null;
  } catch (error) {
    current.error = String(error?.message || error);
  } finally {
    jobDeleteBusy.value = false;
    deleteConfirmBusy.value = false;
  }
}

function requestWorkflowSkillDelete(skill) {
  if (!skill?.workflowId || isSkillInstalled(skill.name)) return;
  deleteConfirm.value = {
    type: "workflow_skill",
    title: "删除个人 Skill",
    message: `确定删除个人 Skill「${skill.displayName}」吗？删除后无法恢复。`,
    target: skill,
    error: ""
  };
}

function selectTaskFilter(filterKey) {
  activeTaskFilter.value = filterKey;
  taskFilterOpen.value = false;
}

function onPromptKeydown(event) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  submitPrompt();
}

function onFilesChange(event) {
  const allowed = new Set(["txt", "md", "markdown", "csv", "pdf", "docx", "xlsx", "png", "jpg", "jpeg", "webp"]);
  const incoming = Array.from(event.target.files || []);
  attachmentError.value = "";
  const invalid = incoming.find((file) => {
    const ext = String(file.name).split(".").pop().toLowerCase();
    return !allowed.has(ext);
  });
  if (invalid) {
    attachmentError.value = `不支持「${invalid.name}」的文件格式。`;
    event.target.value = "";
    return;
  }
  const known = new Set(selectedFiles.value.map((item) => `${item.name}:${item.size}:${item.lastModified}`));
  const additions = incoming.filter((file) => !known.has(`${file.name}:${file.size}:${file.lastModified}`)).map((file) => ({
    file,
    name: file.name,
    size: file.size,
    lastModified: file.lastModified,
    status: "pending",
    progress: 0,
    attachmentId: ""
  }));
  selectedFiles.value.push(...additions);
  attachmentPage.value = attachmentPageCount.value;
  event.target.value = "";
}

function removeSelectedFile(name, size) {
  if (attachmentUploading.value) return;
  selectedFiles.value = selectedFiles.value.filter((item) => item.name !== name || item.size !== size);
  attachmentPage.value = Math.min(attachmentPage.value, attachmentPageCount.value);
  if (!selectedFiles.value.length) pendingAttachmentSessionId.value = "";
  attachmentError.value = "";
}

function pickModel(model) {
  selectedModel.value = model;
  if (activeSection.value === "task" && activeTaskItem.value?.conversation) {
    const conversation = activeTaskItem.value.conversation;
    conversation.model = model.id === "auto" ? "" : model.id;
    conversation.modelLabel = model.name || "Auto";
    saveUserTasks().catch(() => {});
  }
  modelSelectOpen.value = false;
}

function isKnowledgeBaseSelected(name) {
  return selectedKnowledgeBases.value.some((knowledgeBase) => knowledgeBase.name === name);
}

function toggleKnowledgeBase(knowledgeBase) {
  selectedKnowledgeBases.value = isKnowledgeBaseSelected(knowledgeBase.name)
    ? selectedKnowledgeBases.value.filter((item) => item.name !== knowledgeBase.name)
    : [...selectedKnowledgeBases.value, knowledgeBase];
}

function clearSelectedKnowledgeBases() {
  selectedKnowledgeBases.value = [];
}

// 召唤专家:设为当前专家并回到输入框,下一个任务即以该专家身份执行。
// 再次召唤同一专家则取消(toggle)。
function summonExpert(expert) {
  if (selectedExpert.value && selectedExpert.value.name === expert.name) {
    selectedExpert.value = null;
    return;
  }
  selectedExpert.value = expert;
  recordExpertUse(currentUserId.value, expert.name)
    .then(() => refreshExpertRanking())
    .catch(() => {});
  selectedTeam.value = null; // 专家与团互斥
  followupExpertSelectOpen.value = false;
  if (activeSection.value !== "task" && !returnFromCapabilitySelection()) selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

async function setExpertSort(mode) {
  if (!['hot', 'latest'].includes(mode) || expertSortMode.value === mode) return;
  expertSortMode.value = mode;
  try {
    const ranked = await fetchRankedExperts(mode);
    experts.value = mergeByName([...ranked, ...experts.value]).filter((expert) => expert.enabled !== false);
    if (mode === "hot") applyHotExpertRanking(ranked);
  } catch {
    // 保留当前顺序；网络恢复后刷新页面会再次从服务端加载。
  }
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
  followupExpertSelectOpen.value = false;
  if (activeSection.value !== "task" && !returnFromCapabilitySelection()) selectSection("home");
  requestAnimationFrame(() => {
    document.querySelector("#promptInput")?.focus();
  });
}

function clearTeam() {
  selectedTeam.value = null;
}

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

function beijingParts(date = new Date()) {
  const shifted = new Date(date.getTime() + BEIJING_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes()
  };
}

function formatBeijingDateTime(date) {
  const parts = beijingParts(date);
  const pad = (value) => String(value).padStart(2, "0");
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}`;
}

function beijingInputValue(date) {
  return formatBeijingDateTime(date).replace(" ", "T");
}

function beijingDateFromInput(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const result = new Date(Date.UTC(year, month - 1, day, hour - 8, minute));
  const roundTrip = beijingInputValue(result);
  return roundTrip === value ? result : null;
}

function defaultAutomationOnceAt(time = "09:00") {
  const now = new Date();
  const current = beijingParts(now);
  const [hour, minute] = String(time || "09:00").split(":").map(Number);
  let result = new Date(Date.UTC(current.year, current.month - 1, current.day, hour - 8, minute));
  if (result <= now) result = new Date(result.getTime() + 24 * 60 * 60 * 1000);
  return beijingInputValue(result);
}

function automationScheduleFields(job) {
  const rawSchedule = job?.schedule;
  const schedule = rawSchedule && typeof rawSchedule === "object" ? rawSchedule : {};
  const kind = schedule.kind;
  if (kind === "interval") {
    const minutes = Number(schedule.minutes);
    if (!Number.isInteger(minutes) || minutes < MIN_AUTOMATION_INTERVAL_MINUTES) {
      throw new Error(t("unsupportedAutomationSchedule"));
    }
    return {
      frequency: "按间隔",
      intervalValue: minutes % 60 === 0 ? minutes / 60 : minutes,
      intervalUnit: minutes % 60 === 0 ? "小时" : "分钟"
    };
  }
  if (kind === "once") {
    const runAt = new Date(schedule.run_at);
    if (Number.isNaN(runAt.getTime())) throw new Error(t("unsupportedAutomationSchedule"));
    return { frequency: "单次", onceAt: beijingInputValue(runAt) };
  }

  const expression = String(schedule.expr || (typeof rawSchedule === "string" ? rawSchedule : job?.schedule_display) || "").trim();
  const fields = expression.split(/\s+/);
  if (kind !== "cron" || fields.length !== 5) throw new Error(t("unsupportedAutomationSchedule"));
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields;
  if (!/^\d+$/.test(minute) || !/^\d+$/.test(hour) || dayOfMonth !== "*" || month !== "*") {
    throw new Error(t("unsupportedAutomationSchedule"));
  }
  const cronDays = dayOfWeek === "*" ? [0, 1, 2, 3, 4, 5, 6] : dayOfWeek.split(",").map(Number);
  if (cronDays.some((day) => !Number.isInteger(day) || day < 0 || day > 7)) {
    throw new Error(t("unsupportedAutomationSchedule"));
  }
  const dayLabels = { 0: "周日", 1: "周一", 2: "周二", 3: "周三", 4: "周四", 5: "周五", 6: "周六", 7: "周日" };
  return {
    frequency: "每天",
    time: `${String(Number(hour)).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`,
    days: [...new Set(cronDays.map((day) => dayLabels[day]))]
  };
}

function automationFormFromTemplate(template = null) {
  const time = template?.title === "在线监测复核" ? "08:30" : "09:00";
  return {
    name: template ? localizedField(template, "title") : "",
    workspace: "",
    prompt: template ? localizedField(template, "prompt") : "",
    frequency: "每天",
    time,
    onceAt: defaultAutomationOnceAt(time),
    days: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
    intervalValue: 1,
    intervalUnit: "小时",
    dateRange: "",
    databaseScopes: [],
    pushMiniProgram: false
  };
}

async function loadAutomationDatabaseOptions() {
  if (!currentUserId.value) {
    automationDatabaseOptions.value = [];
    return;
  }
  automationDatabaseLoading.value = true;
  try {
    automationDatabaseOptions.value = await fetchJobDatabaseOptions(currentUserId.value);
    if (editingAutomationJob.value) {
      const allowed = new Map(
        automationDatabaseOptions.value.map((profile) => [
          profile.id,
          new Set((profile.tables || []).map(automationDatabaseTableKey))
        ])
      );
      const current = automationForm.value.databaseScopes || [];
      const next = current.map((scope) => ({
        profile_id: scope.profile_id,
        tables: (scope.tables || []).filter((table) => allowed.get(scope.profile_id)?.has(automationDatabaseTableKey(table)))
      })).filter((scope) => scope.tables.length);
      if (JSON.stringify(next) !== JSON.stringify(current)) {
        automationForm.value.databaseScopes = next;
        automationDatabaseExpanded.value = next.map((scope) => scope.profile_id);
        automationError.value = "部分原数据权限已被管理员撤回，请确认当前表范围并保存后再恢复任务。";
      }
    }
  } catch (error) {
    automationDatabaseOptions.value = [];
    automationError.value = String(error?.message || error);
  } finally {
    automationDatabaseLoading.value = false;
  }
}

function automationScopeForProfile(profileId) {
  return (automationForm.value.databaseScopes || []).find((scope) => scope.profile_id === profileId);
}

function automationDatabaseSelectedCount(profileId) {
  return automationScopeForProfile(profileId)?.tables?.length || 0;
}

function automationDatabaseTableKey(table) {
  return [table.database || "", table.schema || "", table.table || ""].join("\u0000");
}

function automationDatabaseGroups(profile) {
  const groups = new Map();
  for (const table of profile?.tables || []) {
    const key = `${table.database || ""}\u0000${table.schema || ""}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        database: String(table.database || ""),
        schema: String(table.schema || ""),
        tables: []
      });
    }
    groups.get(key).tables.push(table);
  }
  return [...groups.values()];
}

function isAutomationDatabaseTableSelected(profileId, table) {
  const key = automationDatabaseTableKey(table);
  return (automationScopeForProfile(profileId)?.tables || []).some(
    (item) => automationDatabaseTableKey(item) === key
  );
}

function toggleAutomationDatabase(profileId) {
  if (automationDatabaseExpanded.value.includes(profileId)) {
    automationDatabaseExpanded.value = automationDatabaseExpanded.value.filter((id) => id !== profileId);
    automationForm.value.databaseScopes = (automationForm.value.databaseScopes || []).filter(
      (scope) => scope.profile_id !== profileId
    );
  } else {
    automationDatabaseExpanded.value = [...automationDatabaseExpanded.value, profileId];
  }
}

function toggleAutomationDatabaseTable(profileId, table) {
  const scopes = [...(automationForm.value.databaseScopes || [])];
  const index = scopes.findIndex((scope) => scope.profile_id === profileId);
  const current = index >= 0
    ? { ...scopes[index], tables: [...(scopes[index].tables || [])] }
    : { profile_id: profileId, tables: [] };
  const selected = isAutomationDatabaseTableSelected(profileId, table);
  current.tables = selected
    ? current.tables.filter((item) => automationDatabaseTableKey(item) !== automationDatabaseTableKey(table))
    : [...current.tables, { ...table }];
  if (index >= 0) scopes.splice(index, 1);
  if (current.tables.length) scopes.push(current);
  automationForm.value.databaseScopes = scopes;
}

function isAutomationDatabaseGroupSelected(profileId, group) {
  return group.tables.length > 0 && group.tables.every(
    (table) => isAutomationDatabaseTableSelected(profileId, table)
  );
}

function toggleAutomationDatabaseGroup(profileId, group) {
  const select = !isAutomationDatabaseGroupSelected(profileId, group);
  for (const table of group.tables) {
    if (isAutomationDatabaseTableSelected(profileId, table) !== select) {
      toggleAutomationDatabaseTable(profileId, table);
    }
  }
}

function openAutomationForm() {
  editingAutomationJob.value = null;
  automationForm.value = automationFormFromTemplate();
  automationFormStep.value = 1;
  automationDatabaseExpanded.value = [];
  automationError.value = "";
  automationPageError.value = "";
  automationFormOpen.value = true;
  void loadAutomationDatabaseOptions();
}

function selectAutomationTemplate(template = null) {
  automationForm.value = automationFormFromTemplate(template);
  automationError.value = "";
  automationFormStep.value = 2;
  nextTick(() => document.querySelector("#automationNameInput")?.focus());
}

function openAutomationEdit(job) {
  try {
    const scheduleFields = automationScheduleFields(job);
    editingAutomationJob.value = job;
    automationForm.value = {
      name: String(job.name || ""),
      workspace: "",
      prompt: String(job.prompt || ""),
      frequency: "每天",
      time: "09:00",
      onceAt: defaultAutomationOnceAt(),
      days: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
      intervalValue: 1,
      intervalUnit: "小时",
      dateRange: [job.active_from, job.active_until].filter(Boolean).join(" 至 "),
      databaseScopes: JSON.parse(JSON.stringify(job.database_scopes || [])),
      pushMiniProgram: false,
      ...scheduleFields
    };
    automationError.value = "";
    automationPageError.value = "";
    automationFormStep.value = 2;
    automationDatabaseExpanded.value = (job.database_scopes || []).map((scope) => scope.profile_id);
    if (jobOutputOpen.value) closeJobOutput();
    automationFormOpen.value = true;
    void loadAutomationDatabaseOptions();
  } catch (error) {
    automationPageError.value = String((error && error.message) || error);
  }
}

function closeAutomationForm() {
  if (automationSaving.value) return;
  automationFormOpen.value = false;
  editingAutomationJob.value = null;
  automationFormStep.value = 1;
  automationError.value = "";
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
const MIN_AUTOMATION_INTERVAL_MINUTES = 30;
const automationFrequencyOptions = computed(() => [
  { value: "每天", label: t("daily") },
  { value: "按间隔", label: t("byInterval") },
  { value: "单次", label: t("once") }
]);
const automationDayOptions = computed(() => [
  { value: "周一", label: t("monday") },
  { value: "周二", label: t("tuesday") },
  { value: "周三", label: t("wednesday") },
  { value: "周四", label: t("thursday") },
  { value: "周五", label: t("friday") },
  { value: "周六", label: t("saturday") },
  { value: "周日", label: t("sunday") }
]);

function normalizeAutomationInterval() {
  const minimum = automationForm.value.intervalUnit === "分钟" ? MIN_AUTOMATION_INTERVAL_MINUTES : 1;
  const value = parseInt(automationForm.value.intervalValue, 10);
  if (!Number.isInteger(value) || value < minimum) {
    automationForm.value.intervalValue = minimum;
  }
}

function buildSchedule(f) {
  const [hh, mm] = String(f.time || "09:00").split(":");
  const H = String(parseInt(hh, 10) || 0);
  const M = String(parseInt(mm, 10) || 0);
  if (f.frequency === "按间隔") {
    const n = parseInt(f.intervalValue, 10);
    const minimum = f.intervalUnit === "分钟" ? MIN_AUTOMATION_INTERVAL_MINUTES : 1;
    if (!Number.isInteger(n) || n < minimum) {
      throw new Error("自动化任务最短执行间隔为 30 分钟");
    }
    return f.intervalUnit === "分钟" ? `every ${n}m` : `every ${n}h`;
  }
  if (f.frequency === "单次") {
    const runAt = beijingDateFromInput(f.onceAt);
    if (!runAt || runAt <= new Date()) throw new Error(t("onceTimeMustBeFuture"));
    return `${f.onceAt}:00+08:00`;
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

function automationNextRunDate(f) {
  const now = new Date();
  if (f.frequency === "单次") {
    const runAt = beijingDateFromInput(f.onceAt);
    return runAt && runAt > now ? runAt : null;
  }
  if (f.frequency === "按间隔") {
    const value = parseInt(f.intervalValue, 10);
    const minutes = f.intervalUnit === "分钟" ? value : value * 60;
    if (!Number.isInteger(minutes) || minutes < MIN_AUTOMATION_INTERVAL_MINUTES) return null;
    return new Date(now.getTime() + minutes * 60 * 1000);
  }

  const [hour, minute] = String(f.time || "").split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  const selectedDays = f.days?.length ? f.days : ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const cronDayByLabel = { 周日: 0, 周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6 };
  const allowedDays = new Set(selectedDays.map((day) => cronDayByLabel[day]));
  const current = beijingParts(now);
  for (let offset = 0; offset <= 7; offset += 1) {
    const wallDay = new Date(Date.UTC(current.year, current.month - 1, current.day + offset));
    if (!allowedDays.has(wallDay.getUTCDay())) continue;
    const candidate = new Date(Date.UTC(
      wallDay.getUTCFullYear(),
      wallDay.getUTCMonth(),
      wallDay.getUTCDate(),
      hour - 8,
      minute
    ));
    if (candidate > now) return candidate;
  }
  return null;
}

const automationNextRunPreview = computed(() => {
  const date = automationNextRunDate(automationForm.value);
  return date ? t("nextRunPreview", { time: formatBeijingDateTime(date) }) : "";
});

async function submitAutomationForm() {
  const f = automationForm.value;
  if (!f.name.trim() || !f.prompt.trim()) return;
  if (!currentUserId.value) {
    automationError.value = "请先登录";
    return;
  }
  let activeRange = {};
  let schedule = "";
  try {
    activeRange = parseAutomationDateRange(f.dateRange);
    schedule = buildSchedule(f);
  } catch (e) {
    automationError.value = String((e && e.message) || e);
    return;
  }
  const payload = {
    name: f.name.trim(),
    prompt: f.prompt,
    schedule,
    database_scopes: f.databaseScopes || [],
    ...activeRange
  };
  if (editingAutomationJob.value) {
    payload.active_from = activeRange.active_from || null;
    payload.active_until = activeRange.active_until || null;
  } else if (f.frequency === "单次") {
    payload.repeat = 1;
  }
  automationSaving.value = true;
  try {
    if (editingAutomationJob.value) {
      await updateJob(currentUserId.value, editingAutomationJob.value.id, payload);
    } else {
      await createJob(currentUserId.value, payload);
    }
    automationFormOpen.value = false;
    editingAutomationJob.value = null;
    await loadJobs();
  } catch (e) {
    automationError.value = String((e && e.message) || e);
  } finally {
    automationSaving.value = false;
  }
}

async function loadJobs() {
  if (!currentUserId.value) {
    jobs.value = [];
    automationPageError.value = "";
    return;
  }
  try {
    jobs.value = await listJobs(currentUserId.value);
    automationPageError.value = "";
  } catch (error) {
    automationPageError.value = String((error && error.message) || error);
  }
}

function jobIsPaused(job) {
  return job.enabled === false || !!job.paused_at || job.state === "paused";
}

function formatJobNextRun(job) {
  if (jobIsPaused(job)) return t("paused");
  const date = new Date(job?.next_run_at || "");
  return Number.isNaN(date.getTime()) ? "—" : formatBeijingDateTime(date);
}

function jobActiveScope(job) {
  const from = String(job?.active_from || "").trim();
  const until = String(job?.active_until || "").trim();
  if (!from && !until) return t("alwaysActive");
  return [from || "…", until || "…"].join(" 至 ");
}

async function removeJob(job) {
  if (!currentUserId.value) return;
  deleteConfirm.value = {
    type: "job",
    title: "删除自动化任务",
    message: `确定删除自动化任务「${job.name || job.id}」吗？删除后无法恢复。`,
    target: job
  };
}

async function toggleJobPaused(job) {
  if (!currentUserId.value) return;
  await setJobPaused(currentUserId.value, job.id, !jobIsPaused(job));
  await loadJobs();
}

const jobLiveAnswerQueue = ref("");
let jobLiveAnswerTypeTimer = null;

function stopJobLiveAnswerTypewriter(options = {}) {
  if (jobLiveAnswerTypeTimer !== null) {
    window.clearTimeout(jobLiveAnswerTypeTimer);
    jobLiveAnswerTypeTimer = null;
  }
  if (options.flush && jobLiveAnswerQueue.value) {
    jobLiveAnswer.value = `${jobLiveAnswer.value || ""}${jobLiveAnswerQueue.value}`;
  }
  jobLiveAnswerQueue.value = "";
}

function startJobLiveAnswerTypewriter() {
  if (jobLiveAnswerTypeTimer !== null) return;
  const tick = () => {
    jobLiveAnswerTypeTimer = null;
    if (!jobLiveAnswerQueue.value) return;
    const [next, remaining] = takeQueuePrefix(jobLiveAnswerQueue.value, 1);
    jobLiveAnswer.value = `${jobLiveAnswer.value || ""}${next}`;
    jobLiveAnswerQueue.value = remaining;
    if (jobLiveAnswerQueue.value) {
      jobLiveAnswerTypeTimer = window.setTimeout(tick, ANSWER_TYPE_INTERVAL_MS);
    }
  };
  jobLiveAnswerTypeTimer = window.setTimeout(tick, ANSWER_TYPE_INTERVAL_MS);
}

function enqueueJobLiveAnswerText(text) {
  if (!text) return;
  jobLiveAnswerQueue.value = `${jobLiveAnswerQueue.value || ""}${text}`;
  startJobLiveAnswerTypewriter();
}

// 把 run-now 的 SSE 事件映射到实时区(与主聊天的 applyTurnEvent 同构)
function applyJobLiveEvent(evt) {
  switch (evt.event) {
    case "message.delta":
      enqueueJobLiveAnswerText(evt.delta);
      break;
    case "reasoning.available":
      appendReasoningProcess(jobLiveProcess.value, evt.text);
      break;
    case "tool.started":
      jobLiveProcess.value.push({ kind: "step", text: `调用工具 ${evt.tool || ""}`.trim() });
      if (evt.preview) jobLiveProcess.value.push({ kind: "cmd", text: evt.preview });
      break;
    case "tool.completed":
      if (evt.error) jobLiveProcess.value.push({ kind: "msg", text: `工具 ${evt.tool || ""} 执行出错` });
      break;
    case "artifact.created":
      jobLiveArtifacts.value = normalizeArtifactList([
        ...jobLiveArtifacts.value,
        ...(evt.artifact ? [evt.artifact] : [])
      ]);
      break;
    case "run.completed":
      if (evt.output && !jobLiveAnswer.value && !jobLiveAnswerQueue.value) {
        enqueueJobLiveAnswerText(evt.output);
      }
      jobLiveArtifacts.value = normalizeArtifactList([
        ...jobLiveArtifacts.value,
        ...(Array.isArray(evt.artifacts) ? evt.artifacts : [])
      ]);
      jobLiveStatus.value = "done";
      if (jobOutputJob.value) jobOutputJob.value.conversation_ready = true;
      break;
    case "run.failed":
      stopJobLiveAnswerTypewriter({ flush: true });
      jobLiveStatus.value = "failed";
      jobLiveError.value = evt.error_message || evt.error || "运行失败";
      break;
    case "run.cancelled":
      stopJobLiveAnswerTypewriter({ flush: true });
      jobLiveStatus.value = "cancelled";
      jobLiveError.value = "";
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
  stopJobLiveAnswerTypewriter();
  jobLiveElapsed.value = 0;
  if (jobLiveAbort.value) {
    try { jobLiveAbort.value(); } catch { /* 忽略 */ }
    jobLiveAbort.value = null;
  }
  jobLiveRunning.value = false;
  jobLiveProcess.value = [];
  jobLiveAnswer.value = "";
  jobLiveArtifacts.value = [];
  jobLiveError.value = "";
  jobLiveStatus.value = "idle";
  jobLiveRunId.value = "";
}

const liveJobRun = computed(() => {
  if (jobLiveStatus.value === "idle") return null;
  const status = jobLiveStatus.value === "done" ? "completed" : jobLiveStatus.value;
  return {
    id: `live:${jobLiveRunId.value || jobOutputJob.value?.id || "pending"}`,
    timestamp: "本次立即运行",
    status,
    content: jobLiveAnswer.value || jobLiveError.value,
    prompt: jobOutputJob.value?.prompt || "",
    artifacts: jobLiveArtifacts.value,
    downloadable: status === "completed",
    live: true
  };
});
const activeJobRun = computed(() => (
  jobOutputView.value === "live" ? liveJobRun.value : jobOutputRun.value
));

const selectedJobRuns = computed(() => jobSelectedRunIds.value
  .map((runId) => (
    jobOutputRuns.value.find((run) => run.id === runId)
    || (liveJobRun.value?.id === runId ? liveJobRun.value : null)
  ))
  .filter(Boolean));

const selectableJobRuns = computed(() => jobOutputRuns.value
  .filter((run) => jobRunDownloadable(run)));
const allJobRunsSelected = computed(() => (
  selectableJobRuns.value.length > 0
  && selectableJobRuns.value.every((run) => jobSelectedRunIds.value.includes(run.id))
));
const deletableJobRuns = computed(() => jobOutputRuns.value.filter((run) => jobRunDeletable(run)));
const allDeleteJobRunsSelected = computed(() => (
  deletableJobRuns.value.length > 0
  && deletableJobRuns.value.every((run) => jobSelectedDeleteRunIds.value.includes(run.id))
));

function jobRunStatusLabel(run) {
  const labels = {
    completed: "执行成功",
    failed: "执行失败",
    cancelled: "已取消",
    running: "执行中"
  };
  return labels[run?.status] || "执行中";
}

function jobRunSummary(run) {
  return String(run?.content || "")
    .replace(/\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/[#*_>`~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || jobRunStatusLabel(run);
}

function jobRunDownloadable(run) {
  return run?.status === "completed" && !run?.artifacts_expired && run?.downloadable !== false;
}

function jobRunDeletable(run) {
  return ["completed", "failed", "cancelled"].includes(run?.status) && !run?.live;
}

function jobRunSelectionState(run) {
  return jobSelectedRunIds.value.includes(run?.id) ? "all" : "none";
}

function toggleJobRunSelection(run) {
  if (!run?.id || jobDownloadBusy.value || !jobRunDownloadable(run)) return;
  const selected = jobSelectedRunIds.value.includes(run.id);
  jobSelectedRunIds.value = selected
    ? jobSelectedRunIds.value.filter((runId) => runId !== run.id)
    : [...jobSelectedRunIds.value, run.id];
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
}

function toggleJobRunDeleteSelection(run) {
  if (!run?.id || jobDeleteBusy.value || !jobRunDeletable(run)) return;
  const selected = jobSelectedDeleteRunIds.value.includes(run.id);
  jobSelectedDeleteRunIds.value = selected
    ? jobSelectedDeleteRunIds.value.filter((runId) => runId !== run.id)
    : [...jobSelectedDeleteRunIds.value, run.id];
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
}

function clearJobDownloadSelection() {
  jobSelectedRunIds.value = [];
  jobDownloadWarning.value = null;
}

function enterJobDownloadSelectionMode() {
  if (!selectableJobRuns.value.length || jobDownloadBusy.value || jobDeleteBusy.value) return;
  exitJobDeleteSelectionMode();
  jobDownloadSelectionMode.value = true;
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
}

function enterJobDeleteSelectionMode() {
  if (!deletableJobRuns.value.length || jobDeleteBusy.value || jobDownloadBusy.value) return;
  if (jobDownloadSelectionMode.value) exitJobDownloadSelectionMode();
  jobDeleteSelectionMode.value = true;
  jobSelectedDeleteRunIds.value = [];
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
}

function exitJobDeleteSelectionMode() {
  if (jobDeleteBusy.value) return;
  jobDeleteSelectionMode.value = false;
  jobSelectedDeleteRunIds.value = [];
  jobDownloadError.value = "";
}

function toggleJobDeleteSelectionMode() {
  if (jobDeleteSelectionMode.value) exitJobDeleteSelectionMode();
  else enterJobDeleteSelectionMode();
}

function toggleAllDeleteJobRuns() {
  jobSelectedDeleteRunIds.value = allDeleteJobRunsSelected.value
    ? []
    : deletableJobRuns.value.map((run) => run.id);
}

function requestJobRunsDelete(runIds) {
  const ids = [...new Set(runIds)].filter((runId) => (
    jobOutputRuns.value.some((run) => run.id === runId && jobRunDeletable(run))
  ));
  if (!ids.length || jobDeleteBusy.value) return;
  deleteConfirm.value = {
    type: "job_runs",
    title: ids.length === 1 ? "删除执行记录" : `删除 ${ids.length} 条执行记录`,
    message: ids.length === 1
      ? "确定删除本次执行记录吗？结果文件和本次追问会话也会被删除，且无法恢复。"
      : `确定删除所选 ${ids.length} 条执行记录吗？结果文件和对应追问会话也会被删除，且无法恢复。`,
    runIds: ids,
    error: ""
  };
}

function exitJobDownloadSelectionMode() {
  if (jobDownloadBusy.value) return;
  jobDownloadSelectionMode.value = false;
  clearJobDownloadSelection();
  jobDownloadError.value = "";
}

function toggleJobDownloadSelectionMode() {
  if (jobDownloadSelectionMode.value) exitJobDownloadSelectionMode();
  else enterJobDownloadSelectionMode();
}

function toggleAllJobRuns() {
  if (allJobRunsSelected.value) {
    clearJobDownloadSelection();
    return;
  }
  jobSelectedRunIds.value = selectableJobRuns.value.map((run) => run.id);
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
}

function openJobRun(run) {
  if (!run) return;
  jobOutputRun.value = run;
  jobOutputView.value = run.live ? "live" : "run";
  jobConversationError.value = "";
}

function backToJobRuns() {
  jobOutputView.value = "list";
  jobOutputRun.value = null;
  jobConversationError.value = "";
}

function triggerBrowserDownload(url, filename) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename || "file";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function jobDownloadSelections(runs) {
  const selections = [];
  let encodedChartBytes = 0;
  for (const run of runs) {
    const charts = await exportAnswerChartPngs(run.content);
    encodedChartBytes += charts.reduce((total, chart) => total + chart.data_url.length, 0);
    if (encodedChartBytes > 8_000_000) throw new Error("所选图表总大小超过 8 MB，请减少选择的执行记录");
    selections.push({ run_id: run.id, charts });
  }
  return selections;
}

async function performJobDownload(ignoreUnsupported = false) {
  if (!jobOutputJob.value || jobDownloadBusy.value || !jobSelectedRunIds.value.length) return;
  const unsupported = selectedJobRuns.value.filter((run) => run.status !== "completed");
  const supported = selectedJobRuns.value.filter((run) => run.status === "completed");
  if (unsupported.length && !ignoreUnsupported) {
    jobDownloadWarning.value = {
      unsupportedCount: unsupported.length,
      supportedCount: supported.length
    };
    return;
  }
  jobDownloadWarning.value = null;
  if (!supported.length) {
    jobDownloadError.value = "没有可下载的成功执行结果";
    return;
  }
  jobDownloadBusy.value = true;
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
  try {
    const selections = await jobDownloadSelections(supported);
    const archive = await downloadJobOutputArchive(currentUserId.value, jobOutputJob.value.id, selections);
    const url = URL.createObjectURL(archive.blob);
    triggerBrowserDownload(url, archive.filename);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    jobDownloadSuccess.value = `已生成 ${supported.length} 次执行的完整 ZIP`;
    clearJobDownloadSelection();
    jobDownloadSelectionMode.value = false;
  } catch (error) {
    jobDownloadError.value = String(error?.message || error);
  } finally {
    jobDownloadBusy.value = false;
  }
}

async function refreshCompletedLiveRun(sourceRunId, previousLiveId) {
  try {
    const runs = await fetchJobOutput(currentUserId.value, jobOutputJob.value.id);
    jobOutputRuns.value = runs;
    const persisted = runs.find((run) => run.source_run_id === sourceRunId);
    if (!persisted) return;
    if (jobSelectedRunIds.value.includes(previousLiveId)) {
      jobSelectedRunIds.value = jobSelectedRunIds.value
        .filter((runId) => runId !== previousLiveId)
        .concat(persisted.id);
    }
    openJobRun(persisted);
  } catch {
    // 历史记录仍可在下次打开任务详情时加载。
  }
}

async function triggerJob(job) {
  if (!currentUserId.value || jobRunningId.value) return;
  jobRunningId.value = job.id;
  // 打开任务详情并进入实时模式
  resetJobLive();
  jobOutputJob.value = job;
  jobOutputLoading.value = false;
  jobOutputView.value = "live";
  jobOutputRun.value = null;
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
  try {
    const res = await runJobNowSync(currentUserId.value, job.id); // {run_id, status}
    const runId = res && res.run_id;
    if (!runId) {
      throw new Error("运行接口未返回 run_id");
    }
    const pendingLiveId = liveJobRun.value?.id;
    jobLiveRunId.value = runId;
    const currentLiveId = liveJobRun.value?.id;
    if (pendingLiveId && currentLiveId && pendingLiveId !== currentLiveId && jobSelectedRunIds.value.includes(pendingLiveId)) {
      jobSelectedRunIds.value = jobSelectedRunIds.value.map((id) => id === pendingLiveId ? currentLiveId : id);
    }
    // 订阅既有的 /v1/runs/{run_id}/events,实时渲染过程
    jobLiveAbort.value = streamRunEvents(runId, {
      sessionKey: currentUserId.value,
      onEvent: (evt) => applyJobLiveEvent(evt),
      onError: (err) => {
        stopJobLiveAnswerTypewriter({ flush: true });
        jobLiveStatus.value = "failed";
        jobLiveError.value = String((err && err.message) || err);
        finish();
      },
      onDone: () => {
        if (jobLiveStatus.value === "running") jobLiveStatus.value = "done";
        if (jobLiveStatus.value === "done") job.conversation_ready = true;
        const previousLiveId = liveJobRun.value?.id;
        finish();
        refreshCompletedLiveRun(runId, previousLiveId);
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
  jobConversationError.value = "";
  jobConversationLoading.value = false;
  jobOutputView.value = "list";
  jobOutputRun.value = null;
  jobDownloadSelectionMode.value = false;
  jobDeleteSelectionMode.value = false;
  jobSelectedDeleteRunIds.value = [];
  clearJobDownloadSelection();
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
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
  jobOutputView.value = "list";
  jobOutputRun.value = null;
  jobConversationLoading.value = false;
  jobConversationError.value = "";
  jobDownloadBusy.value = false;
  jobDownloadError.value = "";
  jobDownloadSuccess.value = "";
  jobDownloadSelectionMode.value = false;
  jobDeleteSelectionMode.value = false;
  jobSelectedDeleteRunIds.value = [];
  clearJobDownloadSelection();
}

async function continueJobRunConversation(run) {
  if (!currentUserId.value || !jobOutputJob.value || !run?.id || run.live || jobConversationLoading.value) return;
  jobConversationLoading.value = true;
  jobConversationError.value = "";
  try {
    const loadedTask = await fetchJobRunConversation(
      currentUserId.value,
      jobOutputJob.value.id,
      run.id
    );
    if (!loadedTask?.conversation?.sessionId) throw new Error("任务对话数据不完整");
    const task = _normalizeLoadedTasks([loadedTask])[0];
    const index = tasks.value.findIndex(
      (item) => item?.conversation?.sessionId === task.conversation.sessionId
    );
    if (index >= 0) tasks.value.splice(index, 1, task);
    else tasks.value.unshift(task);
    await saveUserTasks().catch(() => {});
    closeJobOutput();
    await selectTask(task);
  } catch (error) {
    jobConversationError.value = String(error?.message || error);
  } finally {
    jobConversationLoading.value = false;
  }
}

// 运行记录文件名(如 20260618_173120)格式化成可读时间
function formatRunTime(ts) {
  const m = String(ts).match(/^(\d{4})-?(\d{2})-?(\d{2})[_T]?(\d{2})-?(\d{2})-?(\d{2})?/);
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
    share: ["m15 17 5-5-5-5", "M4 18v-2a4 4 0 0 1 4-4h12"],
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
    play: ["M8 5v14l11-7-11-7Z"],
    pause: ["M8 5v14M16 5v14"],
    trash: ["M4 7h16", "M9 7V4h6v3", "m7 7 1 13h8l1-13", "M10 11v5M14 11v5"],
    stop: ["M7 7h10v10H7z"],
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
    thumbUp: ["M7 10v11H3V10h4Z", "M7 19h10.2a2 2 0 0 0 2-1.6l1.4-7A2 2 0 0 0 18.6 8H14l.7-3.1A2.4 2.4 0 0 0 12.3 2L7 10v9Z"],
    thumbDown: ["M7 14V3H3v11h4Z", "M7 5h10.2a2 2 0 0 1 2 1.6l1.4 7a2 2 0 0 1-2 2.4H14l.7 3.1a2.4 2.4 0 0 1-2.4 2.9L7 14V5Z"],
    refresh: ["M20 11a8 8 0 1 0-2.3 5.7", "M20 4v7h-7"],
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
      <p class="login-sub">{{ t("loginSubtitle") }}</p>
      <label class="login-field">
        <span>{{ t("employeeId") }}</span>
        <input v-model="loginInput.uid" type="text" :placeholder="t('employeeIdPlaceholder')" autocomplete="username" />
      </label>
      <label class="login-field">
        <span>{{ t("displayNameOptional") }}</span>
        <input v-model="loginInput.password" type="password" :placeholder="t('displayNamePlaceholder')" autocomplete="current-password" />
      </label>
      <p v-if="loginError" class="login-error">{{ loginError }}</p>
      <button class="login-button" type="submit" :disabled="loginBusy">{{ loginBusy ? t("loggingIn") : t("login") }}</button>
      <p class="login-hint">{{ t("loginHint") }}</p>
    </form>
  </div>

  <div
    v-else
    class="app-shell"
    :class="{
      'inspector-collapsed': !inspectorOpen || (activeSection !== 'home' && activeSection !== 'task'),
      'sidebar-collapsed': sidebarCollapsed
    }"
    :data-theme="isDark ? 'dark' : 'light'"
    :style="{ '--sidebar-width': `${sidebarWidth}px` }"
  >
    <aside class="sidebar">
      <div class="sidebar-brand-row">
        <div class="sidebar-brand">
          <img :src="brandSettings.logoDataUrl || workbuddyMark" alt="" />
          <span class="sidebar-brand-copy">
            <strong>{{ brandSettings.companyName }}</strong>
            <small>智能工作空间</small>
          </span>
        </div>
        <button
          class="sidebar-brand-collapse"
          type="button"
          :aria-label="sidebarCollapsed ? '展开侧栏' : '收起侧栏'"
          :aria-expanded="!sidebarCollapsed"
          @click="toggleSidebarCollapsed"
        >
          <span aria-hidden="true">{{ sidebarCollapsed ? '»' : '«' }}</span>
        </button>
      </div>

      <div class="sidebar-search-row">
        <label class="search-box">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-for="path in iconPath('search')" :key="path" :d="path" />
          </svg>
          <input v-model="taskSearch" type="search" :placeholder="t('searchTasks')" autocomplete="off" />
        </label>
        <div class="task-filter">
          <button
            class="icon-button filter-button"
            :class="{ active: taskFilterOpen || activeTaskFilter !== 'all' }"
            type="button"
            :aria-label="t('filterTasks', { filter: activeTaskFilterLabel })"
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

      <nav class="sidebar-nav" :aria-label="t('mainNavigation')">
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

      <div v-if="filteredTasks.length || taskFolders.length" class="history-section" :aria-label="t('taskHistory')">
        <div class="history-heading">
          <h2>{{ t("tasks") }}</h2>
          <button class="history-add-folder" type="button" :aria-label="t('newFolder')" @click="createTaskFolder">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('folder')" :key="path" :d="path" /></svg>
          </button>
        </div>
        <p v-if="taskSaveError" class="history-save-error" role="status">{{ taskSaveError }}</p>
        <div class="history-list">
          <template v-for="group in taskGroups" :key="group.folder?.id || 'uncategorized'">
            <div v-if="group.folder" class="history-folder" :class="{ 'drag-over': dragOverFolderId === group.folder.id }" @dragover="handleFolderDragOver(group.folder, $event)" @dragleave="dragOverFolderId = ''" @drop="handleFolderDrop(group.folder, $event)">
              <button class="history-folder-toggle" type="button" :aria-expanded="isTaskFolderExpanded(group.folder)" @click="toggleTaskFolder(group.folder)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(isTaskFolderExpanded(group.folder) ? 'chevronDown' : 'chevronRight')" :key="path" :d="path" /></svg>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('folder')" :key="path" :d="path" /></svg>
                <span>{{ group.folder.name }}</span>
                <small>{{ group.tasks.length }}</small>
              </button>
              <div class="history-folder-actions">
                <button type="button" :aria-label="t('renameFolder')" @click.stop="renameTaskFolder(group.folder)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 9.5-9.5a2.1 2.1 0 0 1 3 3L7 19H4v-3Z" /></svg>
                </button>
                <button type="button" :aria-label="t('deleteFolder')" @click.stop="deleteTaskFolder(group.folder)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('trash')" :key="path" :d="path" /></svg>
                </button>
              </div>
            </div>
            <div v-else class="history-folder history-folder-uncategorized" :class="{ 'drag-over': dragOverFolderId === '__uncategorized__' }" @dragover="handleUncategorizedDragOver" @dragleave="dragOverFolderId = ''" @drop="handleUncategorizedDrop">
              <span class="history-folder-label">{{ t("uncategorized") }}</span>
              <small>{{ group.tasks.length }}</small>
            </div>
            <template v-if="!group.folder || isTaskFolderExpanded(group.folder)">
              <div
                v-for="task in group.tasks"
                :key="taskIdentity(task)"
                class="history-item"
                :class="{ active: taskIsActive(task), dragging: draggingTask === task }"
                draggable="true"
                @dragstart="handleTaskDragStart(task, $event)"
                @dragend="handleTaskDragEnd"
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
            <span v-if="taskPendingApproval(task)" class="history-pending-approval">待审批</span>
            <time v-else :datetime="taskTimeDatetime(task)" :title="taskTimeTitle(task)">{{ taskTimeLabel(task) }}</time>
            <button
              class="history-more"
              type="button"
              :aria-label="t('moreActions')"
              @click.stop="toggleTaskMenu(task, $event)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="5" cy="12" r="1.7" fill="currentColor" />
                <circle cx="12" cy="12" r="1.7" fill="currentColor" />
                <circle cx="19" cy="12" r="1.7" fill="currentColor" />
              </svg>
            </button>
            <div v-if="taskMenuFor === task" class="history-menu" @click.stop>
              <button type="button" @click="startRename(task)">{{ t("rename") }}</button>
              <button type="button" @click="pinTask(task)">{{ t("pin") }}</button>
              <div class="history-move-label">{{ t("moveToFolder") }}</div>
              <button type="button" :class="{ active: !task.folderId }" @click="moveTaskToFolder(task, '')">{{ t("uncategorized") }}</button>
              <button v-for="folder in taskFolders" :key="folder.id" type="button" :class="{ active: task.folderId === folder.id }" @click="moveTaskToFolder(task, folder.id)">{{ folder.name }}</button>
              <button type="button" class="danger" @click="deleteTask(task)">{{ t("delete") }}</button>
            </div>
              </div>
            </template>
          </template>
        </div>
      </div>

      <div v-else class="empty-state">
        <span>{{ t("noTasks") }}</span>
        <p>{{ t("startTaskHint") }}</p>
      </div>

      <div class="account-control">
        <div v-if="accountMenuOpen" class="account-menu" role="menu">
          <div class="account-menu-header">
            <svg class="user-avatar-icon" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="29" />
              <circle cx="32" cy="24" r="10" />
              <path d="M14 51c3.5-10 10-15 18-15s14.5 5 18 15" />
            </svg>
            <span>{{ currentUserName || currentUserId }}</span>
            <button class="account-copy" type="button" :aria-label="t('copyAccount')" @click="copyAccountId">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('copy')" :key="path" :d="path" />
              </svg>
            </button>
          </div>

          <div class="account-menu-list">
            <button class="account-menu-item" type="button" role="menuitem" @click="openLanguageDialog">
              <span>{{ t("language") }}</span>
              <span class="account-menu-value">
                {{ currentLocaleLabel }}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
                </svg>
              </span>
            </button>

            <div class="account-menu-item">
              <span>{{ t("darkTheme") }}</span>
              <label class="switch" :aria-label="t('darkTheme')">
                <input v-model="isDark" type="checkbox" />
                <span></span>
              </label>
            </div>

            <button class="account-menu-item" type="button" role="menuitem" @click="openSupportDialog()">
              <span>{{ t("helpFeedback") }}</span>
            </button>
          </div>

          <button class="account-logout" type="button" @click="doLogout">
            {{ t("logout") }}
          </button>
        </div>

        <button
          class="account-card"
          type="button"
          :aria-label="t('account')"
          :aria-expanded="accountMenuOpen"
          @click="accountMenuOpen = !accountMenuOpen"
        >
          <svg class="user-avatar-icon" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="29" />
            <circle cx="32" cy="24" r="10" />
            <path d="M14 51c3.5-10 10-15 18-15s14.5 5 18 15" />
          </svg>
          <span>{{ currentUserName || currentUserId }}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
          </svg>
        </button>
      </div>
      <div
        class="sidebar-resize-handle"
        role="separator"
        tabindex="0"
        aria-label="拖动调整侧栏宽度"
        aria-orientation="vertical"
        :aria-valuenow="sidebarWidth"
        aria-valuemin="180"
        aria-valuemax="360"
        @pointerdown="startSidebarResize"
        @mousedown="startSidebarResize"
        @keydown="resizeSidebarByKeyboard"
      ></div>
    </aside>

    <main class="workspace">
      <header v-if="activeSection === 'home' || activeSection === 'task'" class="workspace-chatbar">
        <div class="workspace-chatbar-title">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path v-for="path in iconPath('message')" :key="path" :d="path" />
          </svg>
          <strong>Chat</strong>
        </div>
        <div class="workspace-chatbar-actions">
          <button
            v-if="!inspectorOpen"
            class="inspector-reopen-button"
            type="button"
            aria-label="展开 Agent 工作面板"
            @click="setInspectorOpen(true)"
          >
            <svg viewBox="0 0 24 24"><path v-for="path in iconPath('panelLeft')" :key="path" :d="path" /></svg>
          </button>
        </div>
      </header>
      <section v-show="activeSection === 'home'" class="screen home-screen active">
        <div class="home-hero">
          <img class="hero-mark" :src="workbuddyMark" alt="" />
          <p class="hello">{{ t("hello", { name: currentUserName || currentUserId }) }}</p>
          <h2>{{ t("describeTask") }}</h2>
        </div>

        <section class="composer-panel" :aria-label="t('taskInput')">
          <textarea
            id="promptInput"
            v-model="prompt"
            rows="3"
            :placeholder="t('promptPlaceholder')"
            @keydown="onPromptKeydown"
          ></textarea>
          <div v-if="selectedSkillObjects.length || selectedKnowledgeBases.length" class="composer-selected-skills" :aria-label="t('selectedSkills')">
            <span
              v-for="skill in selectedSkillObjects"
              :key="skill.name"
              class="composer-skill-chip"
              :title="skill.displayDescription || skill.displayName"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('skills')" :key="path" :d="path" />
              </svg>
              <span>{{ skill.displayName }}<template v-if="workflowSkillSummary(skill)"> · {{ workflowSkillSummary(skill) }}</template></span>
              <button
                class="composer-chip-remove"
                type="button"
                :aria-label="`取消选择 ${skill.displayName}`"
                       @click="chooseSkill(skill)"
              >
                ×
              </button>
            </span>
            <span
              v-for="knowledgeBase in selectedKnowledgeBases"
              :key="knowledgeBase.name"
              class="composer-skill-chip composer-knowledge-chip"
              :title="knowledgeBase.description || knowledgeBase.name"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('database')" :key="path" :d="path" />
              </svg>
              <span>{{ knowledgeBase.name }}</span>
              <button
                class="composer-chip-remove"
                type="button"
                :aria-label="`取消选择 ${knowledgeBase.name}`"
                @click="toggleKnowledgeBase(knowledgeBase)"
              >
                ×
              </button>
            </span>
          </div>
          <div v-if="selectedFiles.length" class="file-strip">
            <span v-for="file in visibleSelectedFiles" :key="`${file.name}-${file.size}-${file.lastModified}`" class="file-pill" :class="file.status" :title="file.error || file.name">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('file')" :key="path" :d="path" />
              </svg>
              <span>{{ file.name }}</span>
              <small v-if="file.status === 'uploading'">{{ file.progress < 95 ? `上传 ${file.progress}%` : '解析中…' }}</small>
              <small v-else-if="file.status === 'failed'">失败</small>
              <button type="button" :aria-label="`移除 ${file.name}`" :disabled="attachmentUploading" @click="removeSelectedFile(file.name, file.size)">×</button>
            </span>
            <span v-if="attachmentPageCount > 1" class="attachment-pager">
              <button type="button" :disabled="attachmentPage <= 1 || attachmentUploading" @click="attachmentPage--">‹</button>
              <small>{{ attachmentPage }}/{{ attachmentPageCount }}（共 {{ selectedFiles.length }} 个）</small>
              <button type="button" :disabled="attachmentPage >= attachmentPageCount || attachmentUploading" @click="attachmentPage++">›</button>
            </span>
          </div>
          <p v-if="attachmentError" class="attachment-error">{{ attachmentError }}</p>
          <div class="composer-footer">
            <div class="composer-tools">
              <div ref="modelSelectRoot" class="model-select">
                <button
                  class="model-select-trigger"
                  type="button"
                  :aria-expanded="modelSelectOpen"
                  @click="modelSelectOpen = !modelSelectOpen; skillSelectOpen = false; knowledgeSelectOpen = false"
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
                  <header class="model-select-header">{{ t("availableModels") }}</header>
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
                <span>{{ selectedTeam ? t("teamPrefix", { name: selectedTeam.name }) : (selectedExpert ? selectedExpert.role : t("selectExpert")) }}</span>
                <span
                  v-if="selectedExpert || selectedTeam"
                  class="expert-pick-clear"
                  role="button"
                  :aria-label="t('clear')"
                  @click.stop="selectedTeam ? clearTeam() : clearExpert()"
                >✕</span>
              </button>
              <div ref="skillSelectRoot" class="skill-select">
                <button
                  class="skill-select-trigger"
                  type="button"
                  :class="{ 'has-selection': selectedSkillNames.length }"
                  :aria-expanded="skillSelectOpen"
                  @click="skillSelectOpen = !skillSelectOpen; modelSelectOpen = false; knowledgeSelectOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('skills')" :key="path" :d="path" />
                  </svg>
                  <span>{{ selectedSkillNames.length ? t("selectedSkillCount", { count: selectedSkillNames.length }) : t("selectSkill") }}</span>
                  <svg class="skill-select-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('chevronDown')" :key="path" :d="path" />
                  </svg>
                </button>
                <div v-if="skillSelectOpen" class="skill-select-popover">
                  <label class="skill-select-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('search')" :key="path" :d="path" />
                    </svg>
                    <input v-model="skillSelectSearch" type="search" :placeholder="t('searchInstalledSkills')" />
                  </label>
                  <div class="skill-select-list">
                    <div v-if="skillStatusError" class="skill-select-load-error" role="alert">
                      <span>已安装技能加载失败</span>
                      <button type="button" @click="retrySkillData">重试</button>
                    </div>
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
                        <strong>{{ skill.displayName }}</strong>
                        <span>{{ skill.displayDescription }}</span>
                      </span>
                      <span v-if="selectedSkillNames.includes(skill.name)" class="skill-select-tick">✓</span>
                    </button>
                    <p v-if="!skillSelectItems.length && !skillStatusError" class="skill-select-empty">
                      {{ t("noInstalledSkillsShort") }}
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
                    {{ t("manageSkills") }}
                  </button>
                </div>
              </div>
              <div ref="knowledgeSelectRoot" class="knowledge-select">
                <button
                  class="knowledge-select-trigger"
                  type="button"
                  :class="{ 'has-selection': selectedKnowledgeBases.length }"
                  :aria-expanded="knowledgeSelectOpen"
                  @click="knowledgeSelectOpen = !knowledgeSelectOpen; modelSelectOpen = false; skillSelectOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('database')" :key="path" :d="path" />
                  </svg>
                  <span>{{ selectedKnowledgeBases.length ? t("selectedKnowledgeBaseCount", { count: selectedKnowledgeBases.length }) : t("knowledgeBase") }}</span>
                  <svg class="knowledge-select-caret" viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('chevronDown')" :key="path" :d="path" />
                  </svg>
                </button>
                <div v-if="knowledgeSelectOpen" class="knowledge-select-popover">
                  <label class="knowledge-select-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('search')" :key="path" :d="path" />
                    </svg>
                    <input v-model="knowledgeSelectSearch" type="search" :placeholder="t('searchKnowledgeBase')" />
                  </label>
                  <div v-if="selectedKnowledgeBases.length" class="knowledge-select-summary">
                    <span>{{ t("selectedKnowledgeBaseCount", { count: selectedKnowledgeBases.length }) }}</span>
                    <button type="button" @click="clearSelectedKnowledgeBases">{{ t("clear") }}</button>
                  </div>
                  <div class="knowledge-select-list">
                    <button
                      v-for="knowledgeBase in knowledgeSelectItems"
                      :key="knowledgeBase.name"
                      type="button"
                      class="knowledge-select-item"
                      :class="{ active: isKnowledgeBaseSelected(knowledgeBase.name) }"
                      :aria-pressed="isKnowledgeBaseSelected(knowledgeBase.name)"
                      @click="toggleKnowledgeBase(knowledgeBase)"
                    >
                      <span class="skill-logo" :class="knowledgeBase.color">{{ knowledgeBase.initials }}</span>
                      <span class="knowledge-select-meta">
                        <strong>{{ knowledgeBase.name }}</strong>
                        <span>{{ knowledgeBase.category }} · {{ t("sourceCount", { count: knowledgeBase.documentCount }) }} · {{ knowledgeBase.owner }}</span>
                        <em>{{ knowledgeBase.description }}</em>
                      </span>
                      <span v-if="isKnowledgeBaseSelected(knowledgeBase.name)" class="knowledge-select-tick">✓</span>
                    </button>
                    <p v-if="!knowledgeSelectItems.length" class="knowledge-select-empty">{{ t("noKnowledgeBase") }}</p>
                  </div>
                  <button class="knowledge-refresh-button" type="button" @click="refreshManagedCatalog">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('switch')" :key="path" :d="path" />
                    </svg>
                    {{ t("refreshKnowledgeBase") }}
                  </button>
                </div>
              </div>
              <label class="icon-button file-button" :aria-label="t('selectFile')">
                <input type="file" multiple accept=".txt,.md,.markdown,.csv,.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp" @change="onFilesChange" />
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('paperclip')" :key="path" :d="path" />
                </svg>
                <span>{{ currentLocale === "en-US" ? "Attach" : "附件" }}</span>
              </label>
            </div>
            <button class="send-button" type="button" :aria-label="t('send')" :disabled="attachmentUploading || hasRunningRun" @click="submitPrompt">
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
            <span class="eyebrow">{{ t("taskConsole") }}</span>
            <h1>{{ activeTask }}</h1>
          </div>
          <div class="header-actions">
            <button v-if="activeStoppableTurn" class="ghost-button" type="button" @click="stopActiveRun">{{ t("pause") }}</button>
          </div>
        </header>

        <div ref="conversationWorkbench" class="workbench" @scroll.passive="onConversationScroll">
          <section class="conversation">
            <!-- 真实多轮对话 -->
            <template v-if="liveConversation">
              <section
                v-for="{ turn, index: ti } in visibleConversationTurns"
                :key="`${liveConversation.sessionId}:${ti}`"
                class="conversation-turn"
                :class="{
                  'share-selecting': conversationShare.open
                }"
              >
                <div class="conversation-turn-content">
                  <article
                    class="message user"
                    :class="{
                      'share-item-selecting': conversationShare.open,
                      'share-item-selected': conversationShare.open && conversationShareTurnSelected(ti, 'question')
                    }"
                  >
                  <button
                    v-if="conversationShare.open && turn.status === 'done' && turn.answer && !turn.answerQueue"
                    class="share-item-checkbox"
                    type="button"
                    :class="{ checked: conversationShareTurnSelected(ti, 'question') }"
                    :aria-label="conversationShareTurnSelected(ti, 'question') ? `取消选择第 ${ti + 1} 轮问题` : `选择第 ${ti + 1} 轮问题`"
                    :aria-pressed="conversationShareTurnSelected(ti, 'question')"
                    @click.stop="toggleConversationShareTurn(ti, 'question')"
                  >
                    <svg v-if="conversationShareTurnSelected(ti, 'question')" viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('checkmark')" :key="path" :d="path" />
                    </svg>
                  </button>
                  <div v-if="liveConversation.skillObjects && liveConversation.skillObjects.length" class="message-skill-strip">
                    <span v-for="skill in liveConversation.skillObjects" :key="skill.name">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path v-for="path in iconPath('skills')" :key="path" :d="path" />
                      </svg>
                      {{ skillObjectDisplayName(skill) }}
                    </span>
                  </div>
                  <p>{{ turn.user }}</p>
                  </article>
                  <article
                    class="message assistant"
                    :class="{
                      'share-item-selecting': conversationShare.open,
                      'share-item-selected': conversationShare.open && conversationShareTurnSelected(ti, 'answer')
                    }"
                  >
                  <button
                    v-if="conversationShare.open && turn.status === 'done' && turn.answer && !turn.answerQueue"
                    class="share-item-checkbox"
                    type="button"
                    :class="{ checked: conversationShareTurnSelected(ti, 'answer') }"
                    :aria-label="conversationShareTurnSelected(ti, 'answer') ? `取消选择第 ${ti + 1} 轮回答` : `选择第 ${ti + 1} 轮回答`"
                    :aria-pressed="conversationShareTurnSelected(ti, 'answer')"
                    @click.stop="toggleConversationShareTurn(ti, 'answer')"
                  >
                    <svg v-if="conversationShareTurnSelected(ti, 'answer')" viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('checkmark')" :key="path" :d="path" />
                    </svg>
                  </button>
                  <div class="message-head">
                    <img :src="brandSettings.logoDataUrl || workbuddyMark" alt="" />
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
                      {{ t("toolCalls", { count: turn.process.filter((s) => s.kind === 'step').length }) }}，
                      {{ t("processMessages", { count: turn.process.length }) }}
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
                    <p v-if="turn.status === 'failed'" class="answer-intro" role="alert" aria-live="assertive">{{ t("executionFailed", { error: turn.error || t("unknownError") }) }}</p>
                    <template v-else>
                      <p v-if="turn.status === 'cancelled'" class="answer-cancelled" role="status" aria-live="polite">已中断</p>
                      <div
                        v-if="turn.answer"
                        v-answer-charts="turn.status === 'done' && !turn.answerQueue"
                        class="answer-md"
                        v-html="renderMarkdown(answerWithoutArtifactLinks(turn))"
                      ></div>
                      <div v-else-if="turn.status === 'running'" class="live-reasoning">
                        <div class="live-reasoning-title">正在思考</div>
                        <div class="live-reasoning-text">{{ turn.reasoningText || "等待模型输出思考过程..." }}</div>
                      </div>
                      <p v-else-if="turn.status !== 'cancelled'" class="answer-intro">{{ t("executingWait") }}</p>
                    </template>
                  </div>
                  <ArtifactCards
                    v-if="turn.status === 'done' && !turn.answerQueue && turn.artifacts?.length"
                    :artifacts="turn.artifacts"
                  />
                  <div v-if="['failed', 'cancelled'].includes(turn.status) || (turn.status === 'done' && turn.answer && !turn.answerQueue)" class="answer-actions" role="toolbar" :aria-label="t('answerActions')">
                    <template v-if="turn.status === 'done'">
                    <button type="button" :class="{ active: turn.copyState === 'copied' }" :title="turn.copyState === 'copied' ? t('answerCopied') : t('copyAnswer')" :aria-label="turn.copyState === 'copied' ? t('answerCopied') : t('copyAnswer')" @click="copyTurnAnswer(turn)">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(turn.copyState === 'copied' ? 'checkmark' : 'copy')" :key="path" :d="path" /></svg>
                    </button>
                    <button type="button" :class="{ active: turn.reaction === 'like' }" :title="t('likeAnswer')" :aria-label="t('likeAnswer')" :aria-pressed="turn.reaction === 'like'" @click="setTurnReaction(turn, 'like')">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('thumbUp')" :key="path" :d="path" /></svg>
                    </button>
                    <button type="button" :class="{ active: turn.reaction === 'dislike' }" :title="t('dislikeAnswer')" :aria-label="t('dislikeAnswer')" :aria-pressed="turn.reaction === 'dislike'" @click="setTurnReaction(turn, 'dislike')">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('thumbDown')" :key="path" :d="path" /></svg>
                    </button>
                    <button type="button" :disabled="conversationExporting" :title="conversationExporting ? t('exportingResult') : t('exportResult')" :aria-label="conversationExporting ? t('exportingResult') : t('exportResult')" @click="exportActiveConversation">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('download')" :key="path" :d="path" /></svg>
                    </button>
                    <button type="button" title="分享对话" aria-label="分享对话" @click="openConversationShare">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('share')" :key="path" :d="path" /></svg>
                    </button>
                    <button
                      v-if="turn.workflowCandidate?.eligible"
                      type="button"
                      class="answer-workflow-save"
                      :class="{ active: turn.workflowSavedSkill }"
                      :disabled="Boolean(turn.workflowSavedSkill)"
                      :title="turn.workflowSavedSkill ? '已保存为 Skill' : '保存为 Skill'"
                      :aria-label="turn.workflowSavedSkill ? '已保存为 Skill' : '保存为 Skill'"
                      @click="openWorkflowSaveDialog(turn)"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(turn.workflowSavedSkill ? 'checkmark' : 'skills')" :key="path" :d="path" /></svg>
                      <span>{{ turn.workflowSavedSkill ? '已保存' : '保存为 Skill' }}</span>
                    </button>
                    </template>
                    <button v-if="turnCanRetry(turn)" type="button" :disabled="hasRunningRun || selectedModel.unavailable" :title="t('retryAnswer')" :aria-label="t('retryAnswer')" @click="retryTurn(liveConversation, turn)">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('refresh')" :key="path" :d="path" /></svg>
                    </button>
                    <div class="answer-detail-control">
                      <button
                        type="button"
                        :class="{ active: answerDetailTurn === turn }"
                        title="详情"
                        aria-label="详情"
                        aria-haspopup="dialog"
                        :aria-expanded="answerDetailTurn === turn"
                        :aria-controls="answerDetailTurn === turn ? 'answer-detail-popover' : undefined"
                        @click.stop="toggleAnswerDetail(turn, $event)"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('more')" :key="path" :d="path" /></svg>
                      </button>
                      <Teleport to="body">
                        <div
                          v-if="answerDetailTurn === turn"
                          id="answer-detail-popover"
                          :ref="setAnswerDetailPopover"
                          class="answer-detail-popover"
                          role="dialog"
                          aria-label="回答详情"
                          tabindex="-1"
                          :style="answerDetailPosition"
                          @click.stop
                        >
                          <p v-if="answerDetailIsLegacy(turn)" class="answer-detail-empty">历史回答未采集详情</p>
                          <dl v-else>
                            <div><dt>模型</dt><dd>{{ answerModelLabel(turn) }}</dd></div>
                            <div><dt>{{ answerTerminalTimeTitle(turn) }}</dt><dd>{{ answerTerminalTimeLabel(turn) }}</dd></div>
                            <div v-if="turn.status === 'failed'"><dt>错误原因</dt><dd>{{ turn.error || '运行失败' }}</dd></div>
                            <div v-if="turn.status === 'failed' && turn.supportId"><dt>运行编号</dt><dd>{{ turn.supportId }}</dd></div>
                          </dl>
                        </div>
                      </Teleport>
                    </div>
                  </div>
                  </article>
                </div>
              </section>
            </template>

            <!-- 历史 / 示例任务(mock) -->
            <template v-else>
              <article class="message user">
                <p>{{ activeConversation.prompt }}</p>
              </article>
              <article class="message assistant">
                <div class="message-head">
                  <img :src="brandSettings.logoDataUrl || workbuddyMark" alt="" />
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
                    {{ t("toolCalls", { count: activeConversation.tools }) }}，
                    {{ t("processMessages", { count: activeConversation.messages }) }}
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
        <div v-if="liveConversation && conversationShare.open" class="conversation-share-bar" role="region" aria-label="分享对话">
          <button
            class="conversation-share-select-all"
            type="button"
            :class="{ checked: conversationShareAllSelected }"
            :aria-pressed="conversationShareAllSelected"
            @click="toggleAllConversationShareTurns"
          >
            <span class="share-checkbox-box" aria-hidden="true">
              <svg v-if="conversationShareAllSelected" viewBox="0 0 24 24">
                <path v-for="path in iconPath('checkmark')" :key="path" :d="path" />
              </svg>
            </span>
            全选
          </button>
          <p v-if="conversationShare.error" class="conversation-share-error">{{ conversationShare.error }}</p>
          <span v-else class="conversation-share-count">已选择 {{ conversationShareSelectedCount }} 项</span>
          <button
            v-if="conversationShare.active"
            class="conversation-share-revoke"
            type="button"
            :disabled="conversationShare.busy"
            @click="requestConversationShareRevoke"
          >
            撤销分享
          </button>
          <button
            class="conversation-share-copy"
            type="button"
            :disabled="conversationShare.busy || conversationShareSelectedCount === 0"
            @click="copyConversationShareLink"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in iconPath(conversationShare.copied ? 'checkmark' : 'link')" :key="path" :d="path" />
            </svg>
            {{ conversationShare.busy ? '正在生成…' : (conversationShare.copied ? '链接已复制' : '复制链接') }}
          </button>
          <button class="conversation-share-close" type="button" title="退出分享" aria-label="退出分享" :disabled="conversationShare.busy" @click="closeConversationShare">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
          </button>
        </div>
        <p v-if="liveConversation && !conversationShare.open && selectedModel.unavailable" class="followup-model-error">当前会话模型已停用或删除，请重新选择模型。</p>
        <div v-if="liveConversation && !conversationShare.open" class="followup-composer">
          <div v-if="selectedExpert || selectedTeam || selectedSkillObjects.length || selectedKnowledgeBases.length" class="composer-selected-skills followup-selected-skills" :aria-label="t('selectedSkills')">
            <span v-if="selectedExpert || selectedTeam" class="composer-skill-chip composer-expert-chip">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('cap')" :key="path" :d="path" /></svg>
              <span>{{ selectedTeam ? selectedTeam.name : selectedExpert.role }}</span>
              <button class="composer-chip-remove" type="button" aria-label="取消专家选择" @click="selectedTeam ? clearTeam() : clearExpert()">×</button>
            </span>
            <span v-for="skill in selectedSkillObjects" :key="skill.name" class="composer-skill-chip">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('skills')" :key="path" :d="path" /></svg>
              <span>{{ skill.displayName }}<template v-if="workflowSkillSummary(skill)"> · {{ workflowSkillSummary(skill) }}</template></span>
              <button class="composer-chip-remove" type="button" :aria-label="`取消选择 ${skill.displayName}`" @click="chooseSkill(skill)">×</button>
            </span>
            <span v-for="knowledgeBase in selectedKnowledgeBases" :key="knowledgeBase.name" class="composer-skill-chip composer-knowledge-chip">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('database')" :key="path" :d="path" /></svg>
              <span>{{ knowledgeBase.name }}</span>
              <button class="composer-chip-remove" type="button" :aria-label="`取消选择 ${knowledgeBase.name}`" @click="toggleKnowledgeBase(knowledgeBase)">×</button>
            </span>
          </div>
          <textarea
            v-model="followupPrompt"
            class="followup-input"
            rows="1"
            :placeholder="t('followupPlaceholder')"
            @keydown="onFollowupKeydown"
          ></textarea>
          <div class="followup-toolbar">
            <div class="composer-tools">
              <div ref="followupModelSelectRoot" class="model-select">
                <button
                  class="model-select-trigger"
                  type="button"
                  :aria-expanded="modelSelectOpen"
                  @click="modelSelectOpen = !modelSelectOpen; skillSelectOpen = false; knowledgeSelectOpen = false"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(selectedModel.icon)" :key="path" :d="path" /></svg>
                  <span>{{ selectedModel.name }}</span>
                  <svg class="model-select-caret" viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('chevronDown')" :key="path" :d="path" /></svg>
                </button>
                <div v-if="modelSelectOpen" class="model-select-popover">
                  <header class="model-select-header">{{ t("availableModels") }}</header>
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
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(model.icon)" :key="path" :d="path" /></svg>
                      </span>
                      <span class="model-name">{{ model.name }}</span>
                    </button>
                  </div>
                </div>
              </div>
              <div ref="followupExpertSelectRoot" class="followup-capability-select">
              <button class="expert-pick-button" :class="{ active: selectedExpert || selectedTeam }" type="button" :aria-expanded="followupExpertSelectOpen" @click="followupExpertSelectOpen = !followupExpertSelectOpen; skillSelectOpen = false; knowledgeSelectOpen = false">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('cap')" :key="path" :d="path" /></svg>
                <span>{{ selectedTeam ? selectedTeam.name : (selectedExpert ? selectedExpert.role : t("selectExpert")) }}</span>
                <svg class="model-select-caret" viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('chevronDown')" :key="path" :d="path" /></svg>
              </button>
              <div v-if="followupExpertSelectOpen" class="model-select-popover followup-inline-popover">
                <header class="model-select-header"><button type="button" @click="activeExpertView = 'experts'">{{ t("experts") }}</button><button type="button" @click="activeExpertView = 'teams'">{{ t("expertTeams") }}</button></header>
                <div class="model-select-list"><template v-if="activeExpertView === 'experts'"><button v-for="expert in filteredExperts" :key="expert.name" class="model-select-item" type="button" @click="summonExpert(expert)"><span class="model-name">{{ expert.role }}</span></button></template><template v-else><button v-for="team in filteredExpertTeams" :key="team.name" class="model-select-item" type="button" @click="summonTeam(team)"><span class="model-name">{{ team.name }}</span></button></template></div>
              </div>
              </div>
              <div ref="followupSkillSelectRoot" class="followup-capability-select">
              <button class="skill-select-trigger" :class="{ 'has-selection': selectedSkillNames.length }" type="button" :aria-expanded="skillSelectOpen" @click="skillSelectOpen = !skillSelectOpen; followupExpertSelectOpen = false; knowledgeSelectOpen = false">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('skills')" :key="path" :d="path" /></svg>
                <span>{{ selectedSkillNames.length ? t("selectedSkillCount", { count: selectedSkillNames.length }) : t("selectSkill") }}</span>
              </button>
              <div v-if="skillSelectOpen" class="skill-select-popover followup-inline-popover"><div class="skill-select-list"><button v-for="skill in skillSelectItems" :key="skill.name" class="skill-select-item" type="button" @click="toggleSelectedSkill(skill.name)"><span class="skill-select-meta"><strong>{{ skill.displayName }}</strong><span>{{ skill.displayDescription }}</span></span><span v-if="selectedSkillNames.includes(skill.name)" class="skill-select-tick">✓</span></button></div></div>
              </div>
              <div ref="followupKnowledgeSelectRoot" class="followup-capability-select">
              <button class="knowledge-select-trigger" :class="{ 'has-selection': selectedKnowledgeBases.length }" type="button" :aria-expanded="knowledgeSelectOpen" @click="knowledgeSelectOpen = !knowledgeSelectOpen; followupExpertSelectOpen = false; skillSelectOpen = false">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('database')" :key="path" :d="path" /></svg>
                <span>{{ selectedKnowledgeBases.length ? t("selectedKnowledgeBaseCount", { count: selectedKnowledgeBases.length }) : t("knowledgeBase") }}</span>
              </button>
              <div v-if="knowledgeSelectOpen" class="knowledge-select-popover followup-inline-popover"><div class="skill-select-list"><button v-for="knowledgeBase in knowledgeSelectItems" :key="knowledgeBase.name" class="knowledge-select-item" type="button" @click="toggleKnowledgeBase(knowledgeBase)"><span class="knowledge-select-meta"><strong>{{ knowledgeBase.name }}</strong><span>{{ knowledgeBase.category }} · {{ knowledgeBase.owner }}</span></span><span v-if="isKnowledgeBaseSelected(knowledgeBase.name)" class="knowledge-select-tick">✓</span></button></div></div>
              </div>
              <label class="icon-button file-button" :aria-label="t('selectFile')">
                <input type="file" multiple accept=".txt,.md,.markdown,.csv,.pdf,.docx,.xlsx,.png,.jpg,.jpeg,.webp" @change="onFilesChange" />
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('paperclip')" :key="path" :d="path" /></svg>
                <span>{{ currentLocale === "en-US" ? "Attach" : "附件" }}</span>
              </label>
            </div>
            <button
              class="send-button followup-send"
              :class="{ 'is-stop': activeStoppableTurn || stoppingRunId }"
              type="button"
              :aria-label="activeStoppableTurn || stoppingRunId ? t('stopGenerating') : t('send')"
              :title="activeStoppableTurn || stoppingRunId ? t('stopGenerating') : t('send')"
              :disabled="Boolean(stoppingRunId) || selectedModel.unavailable || (hasRunningRun && !activeStoppableTurn)"
              @click="activeStoppableTurn ? stopActiveRun() : sendFollowup()"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(activeStoppableTurn || stoppingRunId ? 'stop' : 'send')" :key="path" :d="path" /></svg>
            </button>
          </div>
        </div>
      </section>

      <section v-show="activeSection === 'experts'" class="screen experts-screen active">
        <div class="experts-layout">
          <section class="experts-main">
            <div class="experts-topbar">
              <nav class="experts-mode-tabs" :aria-label="t('capabilityType')">
                <button class="active" type="button">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('expert')" :key="path" :d="path" />
                  </svg>
                  {{ t("experts") }}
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
                    :placeholder="activeExpertView === 'teams' ? t('searchTeam') : t('searchExpert')"
                  />
                </label>
                <span class="catalog-readonly-badge">{{ t("publishedByAdmin") }}</span>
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
                    {{ t("experts") }}
                  </button>
                  <button
                    type="button"
                    :class="{ active: activeExpertView === 'teams' }"
                    @click="activeExpertView = 'teams'"
                  >
                    {{ t("expertTeams") }}
                  </button>
                </h1>
              </div>
            </header>

            <div class="expert-filter-row">
              <nav class="expert-tabs" :aria-label="t('expertCategory')">
                <button
                  v-for="category in expertCategories"
                  :key="category.key"
                  type="button"
                  :class="{ active: activeExpertCategory === category.key }"
                  @click="activeExpertCategory = category.key"
                >
                  {{ localizedCategory(category.key) }}
                  <span v-if="category.count">({{ category.count }})</span>
                </button>
              </nav>
              <div class="expert-sort-tabs" :aria-label="t('expertSort')">
                <button :class="{ active: expertSortMode === 'hot' }" type="button" @click="setExpertSort('hot')">{{ t("hottest") }}</button>
                <button :class="{ active: expertSortMode === 'latest' }" type="button" @click="setExpertSort('latest')">{{ t("latest") }}</button>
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
                    {{ selectedExpert && selectedExpert.name === expert.name ? t("summoned") : t("summon") }}
                  </button>
                </header>
                <p>{{ expert.description }}</p>
                <div class="expert-tag-row" :aria-label="t('expertTags')">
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
                    {{ selectedTeam && selectedTeam.name === team.name ? t("summoned") : t("summon") }}
                  </button>
                </header>
                <p>{{ team.description }}</p>
                <div class="expert-member-line">{{ t("members", { members: team.members.join(currentLocale === 'en-US' ? ', ' : '、') }) }}</div>
                <div class="expert-tag-row" :aria-label="t('teamTags')">
                  <span v-for="tag in team.tags" :key="tag">{{ tag }}</span>
                </div>
              </article>
            </div>
            <div v-else class="expert-empty">
              <p>{{ activeExpertView === "teams" ? t("noTeamMatch") : t("noExpertMatch") }}</p>
            </div>
          </section>

          <aside class="ranking-panel">
            <div class="ranking-title">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('trophy')" :key="path" :d="path" />
              </svg>
              <div>
                <h2>{{ t("expertRanking") }}</h2>
                <p>{{ t("expertRankingDesc") }}</p>
              </div>
            </div>

            <div class="ranking-list">
              <article
                v-for="(expert, index) in expertRanking"
                :key="expert.name"
                class="ranking-item"
                :class="{ podium: index < 3 }"
              >
                <strong>No.{{ index + 1 }}</strong>
                <span class="ranking-avatar" :class="expert.color">{{ expert.initials }}</span>
                <div>
                  <h3>{{ expert.name }}</h3>
                  <p>{{ expert.role }}</p>
                </div>
              </article>
            </div>
          </aside>
        </div>
      </section>

      <section v-show="activeSection === 'skills'" class="screen skill-screen active">
        <header class="skill-page-header">
          <div>
            <h1>{{ t("skills") }}</h1>
            <p>{{ t("skillsSubtitle", { company: brandSettings.companyName }) }}</p>
          </div>

          <div class="skill-header-actions">
            <label class="skill-search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('search')" :key="path" :d="path" />
              </svg>
              <input v-model="skillSearch" type="search" :placeholder="t('searchSkills')" />
            </label>
          </div>
        </header>

        <section class="skill-installed-block" :aria-label="t('installed')">
          <div v-if="skillPageError" class="skill-data-error" role="alert">
            <span>{{ skillPageError }}</span>
            <button type="button" @click="retrySkillData">重试</button>
          </div>
          <div class="skill-section-title">
            <h2>{{ t("installed") }} <span>{{ installedCount }}</span></h2>
          </div>

          <div v-if="installedSkills.length" class="installed-skill-grid">
            <article
              v-for="skill in visibleInstalledSkills"
              :key="skill.name"
              class="installed-skill-card workflow-card-clickable"
              tabindex="0"
              @click="openSkillDetail(skill)"
              @keydown.enter.self.prevent="openSkillDetail(skill)"
              @keydown.space.self.prevent="openSkillDetail(skill)"
            >
              <span class="skill-logo" :class="skill.color">{{ skill.initials }}</span>
              <div>
                <h3>
                  {{ skill.displayName }}
                  <span v-if="skill.category">{{ localizedCategory(skillDisplayCat(skill)) }}</span>
                  <span v-if="skill.version">v{{ skill.version }}</span>
                </h3>
                <p>{{ skill.displayDescription }}</p>
              </div>
              <button class="skill-uninstall-btn" type="button" :disabled="!!skillStatusError" @click.stop="toggleInstallSkill(skill.name)">
                {{ t("uninstall") }}
              </button>
            </article>
          </div>
          <p v-else-if="!skillCatalogError && !skillStatusError" class="skill-empty-hint">
            {{ t("noInstalledSkills") }}
          </p>

          <button
            v-if="filteredInstalledSkills.length > 4"
            class="show-more-skills"
            type="button"
            @click="showAllInstalled = !showAllInstalled"
          >
            {{ showAllInstalled ? t("collapse") : t("showMore") }}
          </button>
        </section>

        <section class="skill-market-block" :aria-label="activeSkillView === 'mine' ? t('mySkills') : t('skillMarket')">
          <div class="skill-section-title">
            <h2 class="skill-view-tabs">
              <button
                type="button"
                :class="{ active: activeSkillView === 'market' }"
                @click="setSkillView('market')"
              >
                {{ t("skillMarket") }} <span>{{ marketSkills.length }}</span>
              </button>
              <button
                type="button"
                :class="{ active: activeSkillView === 'mine' }"
                @click="setSkillView('mine')"
              >
                {{ t("mySkills") }} <span>{{ ownedWorkflowSkills.length }}</span>
              </button>
            </h2>
          </div>

          <div class="skill-filter-panel">
            <div class="skill-category-row" :aria-label="t('skillCategories')">
              <button
                v-for="category in skillMarketCategories"
                :key="category"
                type="button"
                :class="{ active: activeSkillCategory === category }"
                @click="activeSkillCategory = category"
              >
                {{ localizedCategory(category) }}
              </button>
              <button
                v-if="activeSkillView === 'mine'"
                class="skill-category-manage-button"
                type="button"
                title="分类管理"
                aria-label="分类管理"
                @click="openWorkflowCategoryManager"
              >+</button>
            </div>
          </div>

          <div class="skill-directory-grid">
            <article
              v-for="skill in currentSkillItems"
              :key="skill.name"
              class="skill-directory-item workflow-card-clickable"
              tabindex="0"
              @click="openSkillDetail(skill)"
              @keydown.enter.self.prevent="openSkillDetail(skill)"
              @keydown.space.self.prevent="openSkillDetail(skill)"
            >
              <span class="skill-logo" :class="skill.color">{{ skill.initials }}</span>
              <div>
                <h3>{{ skill.displayName }}</h3>
                <p>{{ skill.displayDescription }}</p>
                <span class="skill-cat-tag">{{ localizedCategory(skillDisplayCat(skill)) }}<template v-if="skill.version"> · v{{ skill.version }}</template></span>
              </div>
              <div class="skill-card-actions">
                <button
                  v-if="activeSkillView === 'mine' && skill.source === 'business_workflow' && !isSkillInstalled(skill.name)"
                  class="skill-delete-btn"
                  type="button"
                  title="删除技能"
                  :aria-label="`删除技能 ${skill.displayName}`"
                  @click.stop="requestWorkflowSkillDelete(skill)"
                >
                  <img :src="deleteIcon" alt="" aria-hidden="true" />
                </button>
                <button
                  class="skill-install-btn"
                  type="button"
                  :class="{ installed: isSkillInstalled(skill.name) }"
                  :disabled="!!skillStatusError"
                  @click.stop="toggleInstallSkill(skill.name)"
                >
                  {{ activeSkillView === 'mine' && isSkillInstalled(skill.name) ? t("uninstall") : isSkillInstalled(skill.name) ? t("installed") : t("install") }}
                </button>
              </div>
            </article>
            <p v-if="!currentSkillItems.length && !skillCatalogError" class="skill-empty-hint">
              {{ activeSkillView === "mine" ? t("noMySkills") : t("noSkillMatch") }}
            </p>
          </div>
        </section>
      </section>

      <section v-show="activeSection === 'automation'" class="screen automation-screen active">
        <header class="automation-header">
          <div>
            <h1>{{ t("automation") }}</h1>
            <p>{{ t("automationSubtitle") }}</p>
          </div>
          <button class="automation-add-button" type="button" @click="openAutomationForm()">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-for="path in iconPath('plus')" :key="path" :d="path" />
            </svg>
            {{ t("newScheduledTask") }}
          </button>
        </header>

        <p v-if="automationPageError" class="automation-error automation-page-error">{{ automationPageError }}</p>

        <section class="automation-jobs-section" :aria-label="t('myScheduledTasks')">
          <div class="automation-section-heading">
            <h2>{{ t("myScheduledTasks") }}</h2>
            <span>{{ jobs.length }}</span>
          </div>
          <div v-if="jobs.length" class="automation-jobs-list">
            <article
              v-for="job in jobs"
              :key="job.id"
              class="automation-job-card"
              :class="{ paused: jobIsPaused(job) }"
              role="button"
              tabindex="0"
              :aria-label="`${job.name}，${t('automationDetails')}`"
              @click="openJobOutput(job)"
              @keydown.enter.prevent="openJobOutput(job)"
              @keydown.space.prevent="openJobOutput(job)"
            >
              <div class="automation-job-main">
                <span class="automation-job-status-dot" :class="{ paused: jobIsPaused(job) }" aria-hidden="true"></span>
                <span class="automation-job-copy">
                  <strong>{{ job.name }}</strong>
                  <small>{{ job.schedule_display || job.schedule }}</small>
                </span>
              </div>
              <div class="automation-job-meta">
                <span :class="{ paused: jobIsPaused(job) }">{{ jobIsPaused(job) ? t("paused") : t("enabled") }}</span>
                <small>{{ t("nextRun") }}：{{ formatJobNextRun(job) }}</small>
              </div>
              <svg class="automation-job-chevron" viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
              </svg>
            </article>
          </div>
          <div v-else class="automation-empty-state">
            <span class="automation-empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path v-for="path in iconPath('automation')" :key="path" :d="path" /></svg>
            </span>
            <h2>{{ t("noScheduledTasks") }}</h2>
            <p>{{ t("noScheduledTasksHint") }}</p>
            <button class="automation-submit-button" type="button" @click="openAutomationForm()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>
              {{ t("newScheduledTask") }}
            </button>
          </div>
        </section>
      </section>
    </main>

    <WorkspaceInspector
      v-if="inspectorOpen && (activeSection === 'home' || activeSection === 'task')"
      :task-name="activeSection === 'task' ? activeTask : ''"
      :status="workspacePanelStatus"
      :steps="workspacePanelSteps"
      :tools="workspacePanelTools"
      :knowledge="workspacePanelKnowledge"
      :model-name="workspacePanelModel"
      :model-icon="selectedModel.icon"
      :attachments="workspacePanelAttachments"
      :backend="workspacePanelBackend"
      :generated-files="workspacePanelGeneratedFiles"
      :icon-path="iconPath"
      :step-status-label="workspaceStepStatusLabel"
      @close="setInspectorOpen(false)"
    />

    <Teleport to="body">
      <div v-if="workflowSkillDialog" class="automation-form-overlay" @click.self="closeWorkflowSkillDialog">
        <section class="workflow-skill-modal" role="dialog" aria-modal="true" aria-labelledby="workflowSkillTitle">
          <header>
            <div>
              <span>{{ workflowSkillDialog.source === "business_workflow" ? "个人业务 Skill" : "Skill 详情" }}</span>
              <h2 id="workflowSkillTitle">{{ workflowSkillDialog.displayName }}</h2>
            </div>
            <button type="button" title="关闭" aria-label="关闭" @click="closeWorkflowSkillDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>
          <form v-if="workflowSkillDialog.source === 'business_workflow'" @submit.prevent="confirmWorkflowSkill">
            <div
              v-if="workflowSkillDialog.instructionsMarkdown"
              class="workflow-skill-instructions answer-md"
              v-html="renderMarkdown(workflowSkillDialog.instructionsMarkdown)"
            ></div>
            <p v-else class="workflow-skill-description">
              {{ workflowSkillDialog.displayDescription || workflowSkillDialog.description }}
            </p>
            <label>
              <span>所属分类</span>
              <select
                v-model="workflowSkillCategoryId"
                :disabled="workflowSkillCategoryBusy"
                @change="changeWorkflowSkillCategory"
              >
                <option v-for="category in workflowCategories" :key="category.id" :value="category.id">
                  {{ category.name }}
                </option>
              </select>
            </label>
            <label v-for="input in workflowSkillDialog.inputSchema" :key="input.name">
              <span>{{ input.label || input.name }}</span>
              <input
                v-if="input.type === 'integer'"
                v-model.number="workflowSkillForm[input.name]"
                type="number"
                :min="input.minimum"
                :max="input.maximum"
                :required="input.required"
              />
              <select v-else-if="input.type === 'enum'" v-model="workflowSkillForm[input.name]" :required="input.required">
                <option v-for="option in input.options || []" :key="option" :value="option">
                  {{ option === 'table' ? '合并表格' : option === 'xlsx' ? 'Excel 文件' : option }}
                </option>
              </select>
              <input v-else v-model="workflowSkillForm[input.name]" type="text" :required="input.required" />
            </label>
            <p v-if="workflowSkillDialogError" class="workflow-dialog-error">{{ workflowSkillDialogError }}</p>
            <footer>
              <button type="button" class="app-confirm-cancel" @click="closeWorkflowSkillDialog">取消</button>
              <button type="submit" class="solid-button">确认使用</button>
            </footer>
          </form>
          <div v-else class="skill-detail-content">
            <p class="skill-detail-lead">{{ workflowSkillDialog.displayDescription || workflowSkillDialog.description }}</p>
            <section v-if="workflowSkillDialog.summary" class="skill-detail-summary" aria-labelledby="skillDetailSummaryTitle">
              <h3 id="skillDetailSummaryTitle">技能说明</h3>
              <p>{{ workflowSkillDialog.summary }}</p>
            </section>
            <p v-if="workflowSkillDialogError" class="workflow-dialog-error">{{ workflowSkillDialogError }}</p>
            <footer>
              <button type="button" class="app-confirm-cancel" @click="closeWorkflowSkillDialog">关闭</button>
              <button
                type="button"
                class="app-confirm-cancel"
                :class="{ 'skill-detail-uninstall': isSkillInstalled(workflowSkillDialog.name) }"
                :disabled="!!skillStatusError"
                @click="toggleSkillInstallationFromDetail"
              >
                {{ isSkillInstalled(workflowSkillDialog.name) ? t("uninstall") : t("install") }}
              </button>
              <button
                v-if="isSkillInstalled(workflowSkillDialog.name)"
                type="button"
                class="solid-button"
                :disabled="!!skillStatusError"
                @click="useSkillFromDetail"
              >使用</button>
            </footer>
          </div>
        </section>
      </div>

      <div v-if="workflowSaveDialog" class="automation-form-overlay" @click.self="closeWorkflowSaveDialog">
        <section class="workflow-skill-modal" role="dialog" aria-modal="true" aria-labelledby="workflowSaveTitle">
          <header>
            <div>
              <span>保存个人 Skill</span>
              <h2 id="workflowSaveTitle">保存已验证的查询流程</h2>
            </div>
            <button type="button" title="关闭" aria-label="关闭" :disabled="workflowSaving" @click="closeWorkflowSaveDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>
          <form @submit.prevent="confirmWorkflowSave">
            <label>
              <span>Skill 名称</span>
              <input v-model="workflowSaveForm.name" type="text" maxlength="120" required />
            </label>
            <label>
              <span>分类</span>
              <select v-model="workflowSaveForm.categoryId" required>
                <option v-for="category in workflowCategories" :key="category.id" :value="category.id">
                  {{ category.name }}
                </option>
              </select>
            </label>
            <label>
              <span>查询天数</span>
              <input v-model.number="workflowSaveForm.days" type="number" min="1" max="366" required />
            </label>
            <label>
              <span>输出方式</span>
              <select v-model="workflowSaveForm.output">
                <option value="table">合并表格</option>
                <option value="xlsx">Excel 文件</option>
              </select>
            </label>
            <div v-if="workflowSaveDialog.workflowCandidate?.systems?.length" class="workflow-system-list">
              <span v-for="system in workflowSaveDialog.workflowCandidate.systems" :key="system.id">{{ system.name }}</span>
            </div>
            <p v-if="workflowSaveError" class="workflow-dialog-error">{{ workflowSaveError }}</p>
            <footer>
              <button type="button" class="app-confirm-cancel" :disabled="workflowSaving" @click="closeWorkflowSaveDialog">取消</button>
              <button type="submit" class="solid-button" :disabled="workflowSaving">{{ workflowSaving ? '正在保存' : '保存' }}</button>
            </footer>
          </form>
        </section>
      </div>

      <div v-if="workflowReplayDialog" class="automation-form-overlay" @click.self="closeWorkflowReplayDialog">
        <section class="workflow-skill-modal workflow-replay-modal" role="dialog" aria-modal="true" aria-labelledby="workflowReplayTitle">
          <header>
            <div>
              <span>重新录制个人 Skill</span>
              <h2 id="workflowReplayTitle">需要再次执行业务查询</h2>
            </div>
            <button type="button" title="关闭" aria-label="关闭" @click="closeWorkflowReplayDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>
          <div class="workflow-replay-content">
            <p>{{ workflowReplayDialog.reason }}</p>
            <div v-if="workflowReplayDialog.sourceTurn" class="workflow-replay-query">
              <span>将重新执行</span>
              <strong>{{ workflowReplayDialog.sourceTurn.user }}</strong>
            </div>
            <p v-else class="workflow-dialog-error">当前对话中没有可以重新执行的业务查询。</p>
            <footer>
              <button type="button" class="app-confirm-cancel" @click="closeWorkflowReplayDialog">取消</button>
              <button
                v-if="workflowReplayDialog.sourceTurn"
                type="button"
                class="solid-button"
                @click="confirmWorkflowReplay"
              >重新执行并录制</button>
            </footer>
          </div>
        </section>
      </div>

      <div v-if="workflowCategoryDialogOpen" class="automation-form-overlay" @click.self="closeWorkflowCategoryManager">
        <section class="workflow-skill-modal workflow-category-modal" role="dialog" aria-modal="true" aria-labelledby="workflowCategoryTitle">
          <header>
            <div>
              <span>我的技能</span>
              <h2 id="workflowCategoryTitle">分类管理</h2>
            </div>
            <button type="button" title="关闭" aria-label="关闭" :disabled="workflowCategoryBusy" @click="closeWorkflowCategoryManager">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>
          <div class="workflow-category-content">
            <form class="workflow-category-create" @submit.prevent="addWorkflowCategory">
              <label>
                <span>新增分类</span>
                <input v-model="workflowCategoryNewName" type="text" maxlength="32" placeholder="输入分类名称" required />
              </label>
              <button type="submit" class="solid-button" :disabled="workflowCategoryBusy">添加</button>
            </form>
            <p v-if="workflowCategoryError" class="workflow-dialog-error">{{ workflowCategoryError }}</p>
            <ul class="workflow-category-list">
              <li v-for="category in workflowCategories" :key="category.id">
                <template v-if="workflowCategoryRenamingId === category.id">
                  <input v-model="workflowCategoryRenameName" type="text" maxlength="32" @keyup.enter="confirmWorkflowCategoryRename(category)" />
                  <button type="button" :disabled="workflowCategoryBusy" @click="confirmWorkflowCategoryRename(category)">确定</button>
                  <button type="button" :disabled="workflowCategoryBusy" @click="workflowCategoryRenamingId = ''">取消</button>
                </template>
                <template v-else>
                  <span><strong>{{ category.name }}</strong><small>{{ category.skill_count }} 个技能</small></span>
                  <button type="button" :disabled="workflowCategoryBusy" @click="startWorkflowCategoryRename(category)">改名</button>
                  <button class="danger" type="button" :disabled="workflowCategoryBusy" @click="removeWorkflowCategory(category)">删除</button>
                </template>
              </li>
            </ul>
          </div>
        </section>
      </div>

      <div v-if="pendingApproval" class="app-confirm-overlay" @click.self="dismissApprovalAsDenied">
        <section class="app-confirm-dialog app-approval-dialog" role="dialog" aria-modal="true" aria-labelledby="appApprovalTitle">
          <button
            class="app-confirm-close"
            type="button"
            aria-label="关闭并拒绝本次请求"
            @click="dismissApprovalAsDenied"
          >
            ×
          </button>
          <span class="app-confirm-icon app-approval-icon">审</span>
          <h2 id="appApprovalTitle">确认执行操作</h2>
          <p>TL-Agent 请求执行以下受保护操作，请确认是否允许。</p>
          <pre>{{ approvalSummary }}</pre>
          <p v-if="approvalError" class="app-approval-error">{{ approvalError }}</p>
          <footer>
            <button v-if="allowedApprovalChoices.includes('deny')" class="app-confirm-cancel" type="button" @click="dismissApprovalAsDenied">拒绝</button>
            <button v-if="allowedApprovalChoices.includes('session')" class="app-approval-session" type="button" :disabled="approvalBusy" @click="respondToApproval('session')">本次任务允许</button>
            <button v-if="allowedApprovalChoices.includes('once')" class="app-approval-once" type="button" :disabled="approvalBusy" @click="respondToApproval('once')">
              {{ approvalBusy ? "处理中…" : "仅本次允许" }}
            </button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="deleteConfirm" class="app-confirm-overlay" @click.self="closeDeleteConfirm">
        <section class="app-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="appDeleteConfirmTitle">
          <button
            class="app-confirm-close"
            type="button"
            aria-label="关闭删除确认"
            :disabled="deleteConfirmBusy"
            @click="closeDeleteConfirm"
          >
            ×
          </button>
          <span class="app-confirm-icon"><img class="app-raster-icon app-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></span>
          <h2 id="appDeleteConfirmTitle">{{ deleteConfirm.title }}</h2>
          <p>{{ deleteConfirm.message }}</p>
          <p v-if="deleteConfirm.error" class="workflow-dialog-error" role="alert">{{ deleteConfirm.error }}</p>
          <footer>
            <button class="app-confirm-cancel" type="button" :disabled="deleteConfirmBusy" @click="closeDeleteConfirm">
              取消
            </button>
            <button class="app-confirm-danger" type="button" :disabled="deleteConfirmBusy" @click="confirmDelete">
              {{ deleteConfirmBusy ? (deleteConfirm.type === 'conversation_share' ? '撤销中…' : '删除中…') : (deleteConfirm.type === 'conversation_share' ? '确认撤销' : '确认删除') }}
            </button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="automationFormOpen" class="automation-form-overlay" @click.self="closeAutomationForm">
        <section class="automation-form-modal" role="dialog" aria-modal="true" aria-labelledby="automationFormTitle">
          <header class="automation-form-header">
            <div>
              <span>{{ editingAutomationJob ? t("editAutomation") : t("newScheduledTask") }}</span>
              <h2 id="automationFormTitle">
                {{ editingAutomationJob || automationFormStep === 2 ? t("automationStepConfigure") : t("chooseAutomationStart") }}
              </h2>
            </div>
            <button type="button" :aria-label="t('close')" :disabled="automationSaving" @click="closeAutomationForm">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>

          <ol v-if="!editingAutomationJob" class="automation-form-steps" aria-label="创建步骤">
            <li :class="{ active: automationFormStep === 1, done: automationFormStep > 1 }">
              <span>1</span>{{ t("automationStepStart") }}
            </li>
            <li :class="{ active: automationFormStep === 2 }">
              <span>2</span>{{ t("automationStepConfigure") }}
            </li>
          </ol>

          <div v-if="automationFormStep === 1 && !editingAutomationJob" class="automation-template-picker">
            <p>{{ t("chooseAutomationStartHint") }}</p>
            <div class="automation-template-grid">
              <button class="automation-template-card automation-template-blank" type="button" @click="selectAutomationTemplate()">
                <span class="automation-template-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>
                </span>
                <span><strong>{{ t("blankAutomation") }}</strong><em>{{ t("blankAutomationHint") }}</em></span>
              </button>
              <button
                v-for="template in automationTemplates"
                :key="template.title"
                class="automation-template-card"
                type="button"
                @click="selectAutomationTemplate(template)"
              >
                <span class="automation-template-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath(template.icon)" :key="path" :d="path" />
                  </svg>
                </span>
                <span><strong>{{ localizedField(template, "title") }}</strong><em>{{ localizedField(template, "description") }}</em></span>
              </button>
            </div>
          </div>

          <div v-else class="automation-form-body">
            <label class="automation-field">
              <span>{{ t("name") }}</span>
              <input id="automationNameInput" v-model="automationForm.name" type="text" maxlength="200" :placeholder="t('automationNamePlaceholder')" />
            </label>

            <label class="automation-field">
              <span>{{ t("prompt") }}</span>
              <div class="automation-prompt-box">
                <textarea v-model="automationForm.prompt" rows="6" maxlength="5000" :placeholder="t('automationPromptPlaceholder')"></textarea>
              </div>
            </label>

            <div class="automation-field automation-database-field">
              <span>数据库数据 <em>可选</em></span>
              <p v-if="automationDatabaseLoading" class="automation-database-empty">正在加载授权范围…</p>
              <p v-else-if="!automationDatabaseOptions.length" class="automation-database-empty">当前账号没有自动化数据权限</p>
              <div v-else class="automation-database-list">
                <section
                  v-for="profile in automationDatabaseOptions"
                  :key="`automation-db-${profile.id}`"
                  class="automation-database-source"
                  :class="{
                    active: automationDatabaseExpanded.includes(profile.id),
                    selected: automationDatabaseSelectedCount(profile.id) > 0
                  }"
                >
                  <label class="automation-database-source-title">
                    <input
                      type="checkbox"
                      :checked="automationDatabaseExpanded.includes(profile.id)"
                      :aria-label="`${automationDatabaseExpanded.includes(profile.id) ? '收起' : '展开'}数据库连接 ${profile.label || profile.id}`"
                      @change="toggleAutomationDatabase(profile.id)"
                    />
                    <span class="automation-database-source-copy">
                      <strong>{{ profile.label || profile.id }}</strong>
                      <small>{{ profile.id }}</small>
                    </span>
                    <em>{{ profile.type || "mysql" }}</em>
                    <span v-if="automationDatabaseSelectedCount(profile.id)" class="automation-database-selected-count">
                      已选 {{ automationDatabaseSelectedCount(profile.id) }} 张表
                    </span>
                  </label>
                  <div v-if="automationDatabaseExpanded.includes(profile.id)" class="automation-database-tree">
                    <DatabaseScopeGroup
                      v-for="group in automationDatabaseGroups(profile)"
                      :key="group.key"
                      :group="group"
                      :selected="isAutomationDatabaseGroupSelected(profile.id, group)"
                      table-class="automation-database-tables"
                      :table-key="automationDatabaseTableKey"
                      :is-table-selected="(table) => isAutomationDatabaseTableSelected(profile.id, table)"
                      :table-label="(table) => table.table"
                      @toggle-group="toggleAutomationDatabaseGroup(profile.id, group)"
                      @toggle-table="toggleAutomationDatabaseTable(profile.id, $event)"
                    />
                  </div>
                </section>
              </div>
            </div>

            <div class="automation-field">
              <span>{{ t("executionFrequency") }}</span>
              <div class="automation-frequency-tabs" role="group" :aria-label="t('executionFrequency')">
                <button
                  v-for="frequency in automationFrequencyOptions"
                  :key="frequency.value"
                  type="button"
                  :class="{ active: automationForm.frequency === frequency.value }"
                  :aria-pressed="automationForm.frequency === frequency.value"
                  @click="automationForm.frequency = frequency.value"
                >
                  <span class="automation-selection-check" aria-hidden="true"></span>
                  {{ frequency.label }}
                </button>
              </div>
            </div>

            <div class="automation-schedule-panel">
              <div class="automation-schedule-row">
                <div v-if="automationForm.frequency === '每天'" class="automation-schedule-control">
                  <span>{{ t("executionTime") }}</span>
                  <label class="automation-time-input" :aria-label="t('executionTime')">
                    <input v-model="automationForm.time" type="time" />
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('alarm')" :key="path" :d="path" />
                    </svg>
                  </label>
                </div>

                <div v-if="automationForm.frequency === '每天'" class="automation-schedule-control">
                  <span>{{ t("executionDays") }}</span>
                  <div class="automation-day-buttons" role="group" :aria-label="t('executionDays')">
                    <button
                      v-for="day in automationDayOptions"
                      :key="day.value"
                      type="button"
                      :class="{ active: automationForm.days.includes(day.value) }"
                      :aria-pressed="automationForm.days.includes(day.value)"
                      @click="toggleAutomationDay(day.value)"
                    >
                      <span class="automation-selection-check" aria-hidden="true"></span>
                      {{ day.label }}
                    </button>
                  </div>
                </div>

                <div v-else-if="automationForm.frequency === '按间隔'" class="automation-schedule-control">
                  <span>{{ t("executionInterval") }}</span>
                  <div class="automation-interval-input">
                    <span>{{ t("every") }}</span>
                    <input
                      v-model.number="automationForm.intervalValue"
                      type="number"
                      :min="automationForm.intervalUnit === '分钟' ? MIN_AUTOMATION_INTERVAL_MINUTES : 1"
                      step="1"
                      @blur="normalizeAutomationInterval"
                    />
                    <select v-model="automationForm.intervalUnit" @change="normalizeAutomationInterval">
                      <option value="分钟">{{ t("minute") }}</option>
                      <option value="小时">{{ t("hour") }}</option>
                    </select>
                    <span>{{ t("runOnce") }}</span>
                    <small>{{ t("minimum30Minutes") }}</small>
                  </div>
                </div>

                <div v-else class="automation-schedule-control">
                  <span>{{ t("executionTime") }}</span>
                  <label class="automation-time-input automation-once-input" :aria-label="t('executionTime')">
                    <input v-model="automationForm.onceAt" type="datetime-local" />
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('alarm')" :key="path" :d="path" />
                    </svg>
                  </label>
                  <small class="automation-once-hint">{{ t("nextTimeOnce") }}</small>
                </div>
              </div>

              <p v-if="automationNextRunPreview" class="automation-next-run">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('alarm')" :key="path" :d="path" />
                </svg>
                {{ automationNextRunPreview }}
              </p>
            </div>

            <label class="automation-field">
              <span>{{ t("activeDateRange") }} <em>{{ t("optionalAlwaysActive") }}</em></span>
              <input v-model="automationForm.dateRange" type="text" :placeholder="t('dateRangePlaceholder')" />
            </label>
          </div>

          <p v-if="automationError && automationFormStep === 2" class="automation-error" role="alert">{{ automationError }}</p>

          <footer class="automation-form-footer">
            <button class="automation-cancel-button" type="button" :disabled="automationSaving" @click="closeAutomationForm">{{ t("cancel") }}</button>
            <button
              v-if="!editingAutomationJob && automationFormStep === 2"
              class="automation-back-button"
              type="button"
              :disabled="automationSaving"
              @click="automationFormStep = 1"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('arrowLeft')" :key="path" :d="path" /></svg>
              {{ t("backToTemplates") }}
            </button>
            <button
              v-if="automationFormStep === 2"
              class="automation-submit-button"
              type="button"
              :disabled="automationSaving || !automationForm.name.trim() || !automationForm.prompt.trim() || !automationNextRunPreview"
              @click="submitAutomationForm"
            >
              {{ automationSaving ? t("saving") : (editingAutomationJob ? t("save") : t("add")) }}
            </button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="jobOutputOpen" class="job-detail-overlay" @click.self="closeJobOutput">
        <section class="job-detail-drawer" role="dialog" aria-modal="true" aria-labelledby="jobDetailTitle">
          <header class="job-detail-header">
            <button
              v-if="jobOutputView !== 'list'"
              class="job-run-back"
              type="button"
              aria-label="返回执行记录"
              @click="backToJobRuns"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('arrowLeft')" :key="path" :d="path" /></svg>
            </button>
            <div class="job-detail-heading">
              <span>{{ jobOutputView === "list" ? t("automationDetails") : "本次执行详情" }}</span>
              <h2 id="jobDetailTitle">{{ jobOutputJob?.name }}</h2>
            </div>
            <button class="job-output-close" type="button" :aria-label="t('close')" @click="closeJobOutput">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>

          <div v-if="jobOutputJob" class="job-detail-body">
            <template v-if="jobOutputView === 'list'">
              <div class="job-detail-actions">
                <button type="button" :disabled="jobRunningId === jobOutputJob.id" @click="triggerJob(jobOutputJob)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('play')" :key="path" :d="path" /></svg>
                  {{ jobRunningId === jobOutputJob.id ? t("running") : t("runNow") }}
                </button>
                <button type="button" @click="openAutomationEdit(jobOutputJob)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('pen')" :key="path" :d="path" /></svg>
                  {{ t("edit") }}
                </button>
                <button type="button" @click="toggleJobPaused(jobOutputJob)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(jobIsPaused(jobOutputJob) ? 'play' : 'pause')" :key="path" :d="path" /></svg>
                  {{ jobIsPaused(jobOutputJob) ? t("resume") : t("pause") }}
                </button>
              </div>

              <dl class="job-detail-meta">
                <div><dt>{{ t("schedule") }}</dt><dd>{{ jobOutputJob.schedule_display || jobOutputJob.schedule }}</dd></div>
                <div><dt>{{ t("nextRun") }}</dt><dd>{{ formatJobNextRun(jobOutputJob) }}</dd></div>
                <div><dt>{{ t("activeScope") }}</dt><dd>{{ jobActiveScope(jobOutputJob) }}</dd></div>
                <div><dt>{{ t("prompt") }}</dt><dd>{{ jobOutputJob.prompt }}</dd></div>
                <div v-if="jobOutputJob.last_status === 'error'"><dt>最近异常</dt><dd role="alert">{{ jobOutputJob.last_error_message || jobOutputJob.last_error || '运行失败' }}</dd></div>
              </dl>

              <section class="job-detail-history" :aria-label="t('viewRecords')">
                <div class="job-detail-history-header">
                  <h3>{{ t("viewRecords") }}</h3>
                  <div v-if="jobOutputRuns.length" class="job-history-actions">
                    <button
                      type="button"
                      :class="{ active: jobDownloadSelectionMode }"
                      :disabled="jobDownloadBusy || jobDeleteBusy || (!jobDownloadSelectionMode && !selectableJobRuns.length)"
                      :aria-pressed="jobDownloadSelectionMode"
                      :title="!selectableJobRuns.length ? '当前没有可下载记录' : ''"
                      @click="toggleJobDownloadSelectionMode"
                    >
                      <svg v-if="!jobDownloadSelectionMode" viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('download')" :key="path" :d="path" /></svg>
                      {{ jobDownloadSelectionMode ? "取消" : "批量下载" }}
                    </button>
                    <button
                      class="danger"
                      type="button"
                      :class="{ active: jobDeleteSelectionMode }"
                      :disabled="jobDownloadBusy || jobDeleteBusy || (!jobDeleteSelectionMode && !deletableJobRuns.length)"
                      :aria-pressed="jobDeleteSelectionMode"
                      :title="!deletableJobRuns.length ? '当前没有可删除记录' : ''"
                      @click="toggleJobDeleteSelectionMode"
                    >
                      <svg v-if="!jobDeleteSelectionMode" viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('trash')" :key="path" :d="path" /></svg>
                      {{ jobDeleteSelectionMode ? "取消" : "批量删除" }}
                    </button>
                  </div>
                </div>
                <p v-if="jobOutputLoading" class="job-output-empty">{{ t("loading") }}</p>
                <p v-else-if="!jobOutputRuns.length" class="job-output-empty">{{ t("noRunRecords") }}</p>
                <div class="job-run-list">
                  <div
                    v-for="run in jobOutputRuns"
                    :key="run.id"
                    class="job-run-row"
                    :class="{
                      selecting: jobDownloadSelectionMode || jobDeleteSelectionMode,
                      selected: jobRunSelectionState(run) !== 'none' || jobSelectedDeleteRunIds.includes(run.id),
                      deleting: jobDeleteSelectionMode,
                      unavailable: (jobDownloadSelectionMode && !jobRunDownloadable(run)) || (jobDeleteSelectionMode && !jobRunDeletable(run))
                    }"
                  >
                    <button
                      class="job-run-open"
                      type="button"
                      :disabled="(jobDownloadSelectionMode && !jobRunDownloadable(run)) || (jobDeleteSelectionMode && !jobRunDeletable(run))"
                      :aria-label="jobDownloadSelectionMode && jobRunDownloadable(run)
                        ? `${jobRunSelectionState(run) === 'none' ? '选择' : '取消选择'} ${formatRunTime(run.timestamp)}`
                        : jobDeleteSelectionMode && jobRunDeletable(run)
                          ? `${jobSelectedDeleteRunIds.includes(run.id) ? '取消选择' : '选择删除'} ${formatRunTime(run.timestamp)}`
                          : undefined"
                      @click="jobDownloadSelectionMode
                        ? toggleJobRunSelection(run)
                        : jobDeleteSelectionMode
                          ? toggleJobRunDeleteSelection(run)
                          : openJobRun(run)"
                    >
                      <span class="job-run-status-dot" :class="run.status" aria-hidden="true"></span>
                      <span class="job-run-copy">
                        <strong>{{ formatRunTime(run.timestamp) }}</strong>
                        <small>{{ jobRunStatusLabel(run) }} · {{ run.artifacts_expired ? "文件已过期" : (run.file_count ? `${run.file_count} 个文件` : "无可下载文件") }}</small>
                        <span>{{ jobRunSummary(run) }}</span>
                      </span>
                      <svg v-if="!jobDownloadSelectionMode && !jobDeleteSelectionMode" viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('chevronRight')" :key="path" :d="path" /></svg>
                    </button>
                    <button
                      v-if="jobDownloadSelectionMode && jobRunDownloadable(run)"
                      class="job-run-select"
                      type="button"
                      :aria-pressed="jobRunSelectionState(run) !== 'none'"
                      :aria-label="jobRunSelectionState(run) === 'none' ? '选择本次执行' : '取消选择本次执行'"
                      @click="toggleJobRunSelection(run)"
                    >
                      <span class="automation-selection-check" :class="jobRunSelectionState(run)" aria-hidden="true"></span>
                    </button>
                    <button
                      v-else-if="jobDeleteSelectionMode && jobRunDeletable(run)"
                      class="job-run-select danger"
                      type="button"
                      :aria-pressed="jobSelectedDeleteRunIds.includes(run.id)"
                      :aria-label="jobSelectedDeleteRunIds.includes(run.id) ? '取消删除本次执行' : '选择删除本次执行'"
                      @click="toggleJobRunDeleteSelection(run)"
                    >
                      <span class="automation-selection-check" :class="jobSelectedDeleteRunIds.includes(run.id) ? 'all' : 'none'" aria-hidden="true"></span>
                    </button>
                    <button
                      v-else-if="!jobDownloadSelectionMode && !jobDeleteSelectionMode && jobRunDeletable(run)"
                      class="job-run-delete"
                      type="button"
                      title="删除本次执行"
                      :aria-label="`删除 ${formatRunTime(run.timestamp)} 的执行记录`"
                      @click="requestJobRunsDelete([run.id])"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('trash')" :key="path" :d="path" /></svg>
                    </button>
                    <span v-else-if="jobDownloadSelectionMode || jobDeleteSelectionMode" class="job-run-unavailable">
                      {{ jobDeleteSelectionMode ? "不可删除" : "不可下载" }}
                    </span>
                  </div>
                </div>
              </section>

              <button class="job-detail-delete" type="button" @click="removeJob(jobOutputJob)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('trash')" :key="path" :d="path" /></svg>
                {{ t("delete") }}
              </button>
            </template>

            <template v-else-if="activeJobRun">
              <div class="job-run-detail-actions">
                <button
                  class="job-detail-primary"
                  type="button"
                  :disabled="activeJobRun.live || activeJobRun.status === 'running' || jobConversationLoading"
                  @click="continueJobRunConversation(activeJobRun)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('message')" :key="path" :d="path" /></svg>
                  {{ jobConversationLoading ? t("conversationLoading") : t("continueFollowup") }}
                </button>
              </div>

              <p v-if="activeJobRun.status === 'running'" class="job-conversation-note">执行完成后才能继续追问或下载。</p>
              <p v-else-if="activeJobRun.artifacts_expired" class="job-conversation-note">本次数据库自动化文件已超过 30 天保留期，记录仍可查看，但文件不可下载。</p>
              <p v-if="jobConversationError" class="automation-error" role="alert">{{ jobConversationError }}</p>

              <div class="job-run-detail-meta">
                <span class="job-run-status" :class="activeJobRun.status">{{ jobRunStatusLabel(activeJobRun) }}</span>
                <time>{{ activeJobRun.live ? activeJobRun.timestamp : formatRunTime(activeJobRun.timestamp) }}</time>
              </div>

              <div v-if="jobOutputView === 'live'" class="job-live" :class="jobLiveStatus">
                <div class="job-live-status">
                  <span v-if="jobLiveRunning" class="job-live-dot" aria-hidden="true"></span>
                  <span>{{ jobLiveRunning ? t("currentRunElapsed", { seconds: jobLiveElapsed }) : jobRunStatusLabel(activeJobRun) }}</span>
                </div>
                <div v-if="jobLiveProcess.length" class="job-live-process">
                  <div v-for="(p, i) in jobLiveProcess" :key="i" class="job-live-step" :class="p.kind">{{ p.text }}</div>
                </div>
                <div
                  v-if="jobLiveAnswer"
                  v-answer-charts="jobLiveStatus === 'done' && !jobLiveAnswerQueue"
                  class="job-live-answer answer-md"
                  v-html="renderMarkdown(answerWithoutArtifactLinks({ answer: jobLiveAnswer, artifacts: jobLiveArtifacts }))"
                ></div>
                <p v-if="jobLiveError" class="job-live-error" role="alert" aria-live="assertive">{{ jobLiveError }}</p>
                <p v-else-if="jobLiveRunning && !jobLiveProcess.length && !jobLiveAnswer" class="job-output-empty">
                  {{ t("runSubmitted", { seconds: jobLiveElapsed }) }}
                </p>
              </div>
              <div
                v-else
                v-answer-charts
                class="job-run-detail-content answer-md"
                v-html="renderMarkdown(answerWithoutArtifactLinks({ answer: activeJobRun.content, artifacts: activeJobRun.artifacts }))"
              ></div>

            </template>

            <p v-if="jobDownloadError" class="automation-error" role="alert">{{ jobDownloadError }}</p>
            <p v-if="jobDownloadSuccess" class="job-download-success" role="status">{{ jobDownloadSuccess }}</p>
          </div>

          <footer v-if="jobDownloadSelectionMode" class="job-download-bar">
            <div aria-live="polite">
              <strong>{{ jobSelectedRunIds.length ? `已选 ${jobSelectedRunIds.length} 次执行` : "请选择执行记录" }}</strong>
              <span>{{ jobSelectedRunIds.length ? "包含 Markdown、附件和图表" : `共 ${selectableJobRuns.length} 条可下载` }}</span>
            </div>
            <button type="button" @click="toggleAllJobRuns">{{ allJobRunsSelected ? "取消全选" : "全选" }}</button>
            <button class="job-download-submit" type="button" :disabled="jobDownloadBusy || !jobSelectedRunIds.length" @click="performJobDownload()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('download')" :key="path" :d="path" /></svg>
              {{ jobDownloadBusy ? "处理中" : "下载" }}
            </button>
          </footer>
          <footer v-else-if="jobDeleteSelectionMode" class="job-download-bar job-delete-bar">
            <div aria-live="polite">
              <strong>{{ jobSelectedDeleteRunIds.length ? `已选 ${jobSelectedDeleteRunIds.length} 次执行` : "请选择执行记录" }}</strong>
              <span>{{ jobSelectedDeleteRunIds.length ? "将同时删除结果文件和本次追问会话" : `共 ${deletableJobRuns.length} 条可删除` }}</span>
            </div>
            <button type="button" @click="toggleAllDeleteJobRuns">{{ allDeleteJobRunsSelected ? "取消全选" : "全选" }}</button>
            <button class="job-delete-submit" type="button" :disabled="jobDeleteBusy || !jobSelectedDeleteRunIds.length" @click="requestJobRunsDelete(jobSelectedDeleteRunIds)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('trash')" :key="path" :d="path" /></svg>
              {{ jobDeleteBusy ? "删除中" : "删除" }}
            </button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="jobDownloadWarning" class="app-confirm-overlay" @click.self="jobDownloadWarning = null">
        <section class="app-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="jobDownloadWarningTitle">
          <h2 id="jobDownloadWarningTitle">部分执行结果无法下载</h2>
          <p>已选记录中有 {{ jobDownloadWarning.unsupportedCount }} 条失败或执行中的记录，将只下载其中 {{ jobDownloadWarning.supportedCount }} 条成功记录。</p>
          <footer>
            <button class="app-confirm-cancel" type="button" @click="jobDownloadWarning = null">返回调整</button>
            <button class="job-download-confirm" type="button" :disabled="!jobDownloadWarning.supportedCount" @click="performJobDownload(true)">继续下载</button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="expertFormOpen" class="mcp-overlay" @click.self="closeExpertForm">
        <section class="expert-modal" role="dialog" aria-modal="true" aria-labelledby="expertFormTitle">
          <header class="expert-modal-header">
            <span class="expert-avatar preview" :class="expertForm.color">
              {{ expertForm.name.trim().slice(0, 1) || "+" }}
            </span>
            <div>
              <h2 id="expertFormTitle">{{ t("addExpert") }}</h2>
              <p>{{ t("addExpertDescription") }}</p>
            </div>
            <button class="mcp-close-button" type="button" :aria-label="t('close')" @click="closeExpertForm">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <div class="expert-form">
            <label class="expert-field">
              <span>{{ t("expertNickname") }} <em>*</em></span>
              <input v-model="expertForm.name" type="text" maxlength="12" :placeholder="t('expertNicknamePlaceholder')" />
            </label>
            <label class="expert-field">
              <span>{{ t("expertRole") }} <em>*</em></span>
              <input v-model="expertForm.role" type="text" maxlength="20" :placeholder="t('expertRolePlaceholder')" />
            </label>
            <label class="expert-field">
              <span>{{ t("category") }}</span>
              <select v-model="expertForm.category">
                <option v-for="key in expertCategoryKeys.slice(1)" :key="key" :value="key">{{ key }}</option>
              </select>
            </label>
            <label class="expert-field">
              <span>{{ t("shortDescription") }}</span>
              <textarea
                v-model="expertForm.description"
                rows="3"
                maxlength="80"
                :placeholder="t('expertDescriptionPlaceholder')"
              ></textarea>
            </label>
            <div class="expert-field">
              <span>{{ t("avatarColor") }}</span>
              <div class="expert-color-picker">
                <button
                  v-for="color in expertColors"
                  :key="color"
                  type="button"
                  class="expert-color-dot"
                  :class="[color, { active: expertForm.color === color }]"
                  :aria-label="t('colorLabel', { color })"
                  @click="expertForm.color = color"
                ></button>
              </div>
            </div>
          </div>

          <footer class="expert-modal-footer">
            <button class="mcp-cancel-button" type="button" @click="closeExpertForm">{{ t("cancel") }}</button>
            <button
              class="expert-save-button"
              type="button"
              :disabled="!expertForm.name.trim() || !expertForm.role.trim()"
              @click="submitExpertForm"
            >
              {{ t("addExpert") }}
            </button>
          </footer>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="languageDialogOpen"
        class="support-overlay"
        :data-theme="isDark ? 'dark' : 'light'"
        @click.self="languageDialogOpen = false"
      >
        <section class="support-modal language-modal" role="dialog" aria-modal="true" aria-labelledby="languageDialogTitle">
          <header class="support-header">
            <h2 id="languageDialogTitle">{{ t("chooseLanguage") }}</h2>
            <button type="button" :aria-label="t('close')" @click="languageDialogOpen = false">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>
          <div class="language-options">
            <button
              v-for="locale in SUPPORTED_LOCALES"
              :key="locale.code"
              type="button"
              :class="{ active: currentLocale === locale.code }"
              @click="chooseLocale(locale.code)"
            >
              <span>{{ locale.nativeLabel }}</span>
              <svg v-if="currentLocale === locale.code" viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('checkmark')" :key="path" :d="path" />
              </svg>
            </button>
          </div>
          <p v-if="preferenceMessage" class="support-inline-message">{{ preferenceMessage }}</p>
        </section>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="supportDialogOpen"
        class="support-overlay"
        :data-theme="isDark ? 'dark' : 'light'"
        @click.self="closeSupportDialog"
      >
        <section class="support-modal" role="dialog" aria-modal="true" aria-labelledby="supportDialogTitle">
          <header class="support-header">
            <button v-if="supportView !== 'menu'" class="support-back" type="button" @click="supportView = 'menu'">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('arrowLeft')" :key="path" :d="path" />
              </svg>
              {{ t("back") }}
            </button>
            <h2 id="supportDialogTitle">{{ t("helpTitle") }}</h2>
            <button class="support-close" type="button" :aria-label="t('close')" @click="closeSupportDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <div v-if="supportView === 'menu'" class="support-menu">
            <button type="button" @click="supportView = 'docs'">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('clipboard')" :key="path" :d="path" />
              </svg>
              <span>{{ t("helpDocs") }}</span>
              <svg class="support-trailing" viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
              </svg>
            </button>
            <button type="button" @click="supportView = 'feedback'; feedbackSuccess = false; feedbackError = ''">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('message')" :key="path" :d="path" />
              </svg>
              <span>{{ t("feedback") }}</span>
              <svg class="support-trailing" viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
              </svg>
            </button>
            <button type="button" @click="supportView = 'contact'">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('link')" :key="path" :d="path" />
              </svg>
              <span>{{ t("contactUs") }}</span>
              <svg class="support-trailing" viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('chevronRight')" :key="path" :d="path" />
              </svg>
            </button>
          </div>

          <article v-else-if="supportView === 'docs'" class="support-docs">
            <h1>{{ t("helpIntroTitle") }}</h1>
            <p>{{ t("helpIntro") }}</p>
            <section>
              <h3>{{ t("coreCapabilities") }}</h3>
              <ul>
                <li>{{ t("capabilityNaturalLanguage") }}</li>
                <li>{{ t("capabilityPlanning") }}</li>
                <li>{{ t("capabilityKnowledge") }}</li>
                <li>{{ t("capabilityAutomation") }}</li>
              </ul>
            </section>
            <section>
              <h3>{{ t("commonScenarios") }}</h3>
              <ul>
                <li>{{ t("scenarioDocs") }}</li>
                <li>{{ t("scenarioAnalysis") }}</li>
                <li>{{ t("scenarioCompliance") }}</li>
                <li>{{ t("scenarioMaintenance") }}</li>
              </ul>
            </section>
            <section>
              <h3>{{ t("gettingStarted") }}</h3>
              <p>{{ t("gettingStartedText") }}</p>
            </section>
          </article>

          <form v-else-if="supportView === 'feedback'" class="feedback-form" @submit.prevent="sendFeedback">
            <div class="support-view-intro">
              <h3>{{ t("feedbackTitle") }}</h3>
              <p>{{ t("feedbackDescription") }}</p>
            </div>
            <label>
              <span>{{ t("feedbackCategory") }}</span>
              <select v-model="feedbackForm.category">
                <option value="issue">{{ t("issue") }}</option>
                <option value="suggestion">{{ t("suggestion") }}</option>
                <option value="other">{{ t("other") }}</option>
              </select>
            </label>
            <label>
              <span>{{ t("feedbackContent") }}</span>
              <textarea v-model="feedbackForm.message" rows="7" maxlength="4000" :placeholder="t('feedbackPlaceholder')"></textarea>
              <em>{{ feedbackForm.message.length }} / 4000</em>
            </label>
            <label>
              <span>{{ t("contactOptional") }}</span>
              <input v-model="feedbackForm.contact" type="text" maxlength="200" :placeholder="t('contactPlaceholder')" />
            </label>
            <p v-if="feedbackSuccess" class="feedback-success">{{ t("feedbackSuccess") }}</p>
            <p v-if="feedbackError" class="feedback-error">{{ feedbackError }}</p>
            <button class="feedback-submit" type="submit" :disabled="!feedbackForm.message.trim() || feedbackSubmitting">
              {{ feedbackSubmitting ? t("submitting") : t("submitFeedback") }}
            </button>
          </form>

          <div v-else class="support-contact">
            <span class="support-contact-icon">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('message')" :key="path" :d="path" />
              </svg>
            </span>
            <h3>{{ t("contactTitle") }}</h3>
            <p>{{ t("contactDescription") }}</p>
            <a :href="mailtoUrl">{{ supportEmail }}</a>
            <a class="support-email-button" :href="mailtoUrl">{{ t("emailUs") }}</a>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>
