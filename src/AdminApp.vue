<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  defaultBrandSettings,
  expertCategoryOptions,
  fetchAdminCatalog,
  makeInitials,
  mergeByName,
  normalizeBrandSettings,
  normalizeCatalog,
  normalizeExpert,
  normalizeKnowledgeBase,
  normalizeTeam,
  saveAdminCatalog,
  SYSTEM_SKILL_CATEGORY,
  todayLabel
} from "./catalogStore";
import { seedExperts as sharedSeedExperts, seedSkills as sharedSeedSkills } from "./catalogSeeds";
import {
  addMcpServer,
  createDbProfile,
  createPublishLog,
  createSkill,
  createWebUser,
  deleteDbProfile,
  deleteKbDocument,
  deleteMcpServer,
  deleteSkill,
  deleteWebUser,
  fetchAgentCallTrend,
  fetchAdminBusinessWorkflows,
  fetchAdminUserConversation,
  fetchAdminUserConversations,
  fetchCommandMcpAccessRequests,
  fetchDashboardSummary,
  fetchDbProfiles,
  fetchDbProfileSchema,
  fetchKbDocumentFile,
  fetchKbDocuments,
  fetchKbStats,
  fetchKnowledgeHitRates,
  fetchManagedSkills,
  fetchMcpServers,
  fetchMcpReferences,
  fetchModelUsageShare,
  fetchPlugins,
  fetchPublishLogs,
  fetchSkillVersions,
  fetchSkills,
  fetchToolsets,
  fetchUserFeedback,
  fetchWebUsers,
  fetchCurrentAdminUser,
  grantCommandMcpAccess,
  importCommandMcps,
  loginAdminUser,
  logoutAdminUser,
  purgeKb,
  previewCommandMcps,
  reindexKb,
  resetWebUserPassword,
  reloadPlugins,
  rollbackSkill,
  updateDbProfile,
  updateSkill,
  updateUserFeedbackStatus,
  updateWebUser,
  uploadKbDocument
} from "./api/runsClient";
import workbuddyMark from "./assets/workbuddy-mark.svg";
import detailIcon from "./assets/icon-detail.png";
import deleteIcon from "./assets/icon-delete.png";
import uploadIcon from "./assets/icon-upload.png";
import BusinessSystemsAdmin from "./BusinessSystemsAdmin.vue";
import MonitoringAdmin from "./MonitoringAdmin.vue";
import { useModelManagement } from "./features/admin/useModelManagement";
import {
  localizedPluginDescription,
  localizedPluginName,
  localizedSkillDescription,
  localizedSkillName
} from "./resourceLocalization";

const skillColors = ["purple", "orange", "rose", "green", "blue", "teal", "amber", "indigo"];
const expertColors = ["teal", "blue", "violet", "green", "amber", "rose"];
const tabs = [
  { key: "overview", label: "概览", icon: "spark" },
  { key: "monitoring", label: "监控管理", icon: "chart" },
  { key: "brand", label: "基础设置", icon: "palette" },
  { key: "models", label: "模型管理", icon: "bot" },
  { key: "databases", label: "数据库管理", icon: "database" },
  { key: "business", label: "业务系统", icon: "database" },
  { key: "skills", label: "技能管理", icon: "box" },
  { key: "tools", label: "工具管理", icon: "bot" },
  { key: "experts", label: "角色管理", icon: "user" },
  { key: "teams", label: "角色团", icon: "user" },
  { key: "knowledge", label: "知识库", icon: "database" },
  { key: "users", label: "用户管理", icon: "user" },
  { key: "conversations", label: "会话管理", icon: "message" },
  { key: "feedback", label: "意见反馈", icon: "message" }
];

const ADMIN_TAB_PATHS = Object.freeze({
  overview: "/admin/overview",
  monitoring: "/admin/monitoring",
  brand: "/admin/settings",
  models: "/admin/models",
  databases: "/admin/databases",
  business: "/admin/business-systems",
  skills: "/admin/skills",
  tools: "/admin/tools",
  experts: "/admin/experts",
  teams: "/admin/teams",
  knowledge: "/admin/knowledge",
  users: "/admin/users",
  conversations: "/admin/conversations",
  feedback: "/admin/feedback"
});
const ADMIN_MODEL_PATHS = Object.freeze({
  chat: "/admin/models/chat",
  embedding: "/admin/models/embedding",
  rerank: "/admin/models/rerank"
});
const ADMIN_PATH_TABS = Object.freeze({
  ...Object.fromEntries(Object.entries(ADMIN_TAB_PATHS).map(([tab, path]) => [path, tab])),
  ...Object.fromEntries(Object.values(ADMIN_MODEL_PATHS).map((path) => [path, "models"]))
});

function normalizeAdminPath(pathname = window.location.pathname) {
  const normalized = String(pathname || "/").replace(/\/+$/, "") || "/";
  if (normalized === "/" || normalized === "/admin") return "/admin/overview";
  return normalized;
}

function adminTabFromLocation() {
  return ADMIN_PATH_TABS[normalizeAdminPath()] || "overview";
}

function modelCategoryFromLocation() {
  const path = normalizeAdminPath();
  return Object.entries(ADMIN_MODEL_PATHS).find(([, modelPath]) => modelPath === path)?.[0] || "chat";
}

const adminCatalog = ref(normalizeCatalog()); // 先空,onMounted 从后端拉取
const adminId = ref(""); // 管理员身份来自后端 session cookie
const TABLE_PAGE_SIZE = 10;
const catalogError = ref(""); // 保存到后端的错误提示
const catalogLoading = ref(true);
const availableToolsets = ref([]); // 后端可用工具集(给专家工具链选择器)
const availableSkills = ref([]); // 后端真实技能(给专家技能选择器 + 技能管理只读列表)
const managedSkills = ref([]); // 网页建技能(web_managed,含正文),可编辑/删除
const skillListLoading = ref(true);
const skillListError = computed(() =>
  catalogError.value.startsWith("技能列表加载失败：") ? catalogError.value : ""
);
const webSkillSaving = ref(false); // 新建/编辑技能保存中
const webSkillError = ref(""); // 技能表单错误提示
const skillVersions = ref([]); // 当前网页技能的不可变历史快照
const activeSkillVersion = ref("");
const skillVersionsLoading = ref(false);
const skillRollbackBusy = ref("");
const skillRollbackConfirmItem = ref(null);
const skillRenameConfirm = ref(null);
const skillNameConflict = ref("");
const selectedSkillVersionPreview = ref(null);
const ADMIN_WORKFLOW_PAGE_SIZE = 24;
const adminUserWorkflows = ref([]);
const adminUserWorkflowTotal = ref(0);
const adminUserWorkflowTotalAll = ref(0);
const adminUserWorkflowPage = ref(1);
const adminUserWorkflowPageCount = ref(1);
const adminUserWorkflowCategories = ref([]);
const adminUserWorkflowLoading = ref(false);
const adminUserWorkflowError = ref("");
const adminUserWorkflowName = ref("");
const adminUserWorkflowEmployee = ref("");
let adminUserWorkflowRequestId = 0;
let adminUserWorkflowFilterTimer = null;
const availableMcpServers = ref([]); // 已接入的 MCP(并进工具链选择器)
const availablePlugins = ref([]); // 服务器已发现插件(插件管理展示)
const {
  availableModels,
  closeModelForm,
  currentModelCategoryCount,
  currentModelPage,
  filteredModels,
  modelCategory,
  modelCategoryTabs,
  modelEditingId,
  modelEndpoint,
  modelError,
  modelDefaultSavingId,
  modelForm,
  modelFormOpen,
  modelPage,
  modelPageCount,
  modelSaving,
  modelSearch,
  modelStatusFilter,
  modelSubnavOpen,
  modelTypeLabel,
  modelVendorFilter,
  modelVendorOptions,
  modelVisibleEnd,
  modelVisibleStart,
  openModelCreator,
  openModelEditor,
  paginatedModels,
  refreshModelList,
  removeModel,
  setDefaultModel,
  setModelPage,
  submitModelForm,
  toggleModelEnabled,
} = useModelManagement({
  adminId,
  pageSize: TABLE_PAGE_SIZE,
  onDeleteConfirm: (options) => openDeleteConfirm(options),
  onEditorClose: () => {
    if (activeEditorDialog.value === "model") activeEditorDialog.value = "";
  },
  onEditorOpen: () => {
    activeEditorDialog.value = "model";
  },
  onLog: (title, detail) => pushLog(title, detail),
});

// 前台用户白名单:工号 + 密码登录，密码由管理员设置/重置。
const webUsers = ref([]);
const userPage = ref(1);
const userTotal = ref(0);
const userPageCount = ref(1);
const userLoading = ref(false);
const userSearch = ref("");
const userNameSearch = ref("");
const userEmployeeSearch = ref("");
const userDepartmentSearch = ref("");
const userStatusFilter = ref("all");
const userEditorOpen = ref(false);
const userEditingId = ref("");
const userSaving = ref(false);
const userError = ref("");
const userDeleteTarget = ref(null);
const userDeleteBusy = ref(false);
const userPasswordTarget = ref(null);
const userPasswordInput = ref("");
const userPasswordBusy = ref(false);
const userPasswordError = ref("");
const genericDeleteTarget = ref(null);
const genericDeleteBusy = ref(false);
const userForm = ref(createEmptyWebUser());

const conversationUsers = ref([]);
const conversationUserPage = ref(1);
const conversationUserTotal = ref(0);
const conversationUserPageCount = ref(1);
const conversationUserLoading = ref(false);
const conversationUserError = ref("");
const conversationUserSearch = ref("");
const conversationUserNameSearch = ref("");
const conversationUserEmployeeSearch = ref("");
const conversationUserDepartmentSearch = ref("");
const conversationUserStatusFilter = ref("all");
const conversationViewerUser = ref(null);
const conversationSummaries = ref([]);
const conversationListLoading = ref(false);
const selectedConversationId = ref("");
const selectedConversationDetail = ref(null);
const conversationDetailLoading = ref(false);
const conversationViewerError = ref("");
const conversationSyncing = ref(false);
let conversationListRequestId = 0;
let conversationDetailRequestId = 0;
let conversationSyncTimer = null;
const CONVERSATION_SYNC_INTERVAL_MS = 5000;

// 数据库管理:中心注册表(技能按 ID 引用)。密码只随请求进后端凭据池,响应恒脱敏。
const availableDbProfiles = ref([]); // 后台配置的数据库连接(给技能选择器 + 数据库管理列表)
const dbSearch = ref("");
const dbTypeFilter = ref("all");
const dbStatusFilter = ref("all");
const dbEditingId = ref("");
const dbSaving = ref(false);
const dbError = ref("");
const dbForm = ref(createEmptyDbProfile());
const dbPage = ref(1);
const dbSchemaDialog = ref(false); // 查看表结构弹窗
const dbSchemaLoading = ref(false);
const dbSchemaData = ref(null);
const dbSchemaError = ref("");
const dbSchemaProfileId = ref("");
const skillDbSchemas = ref({});
const skillDbLoading = ref({});
const skillDbErrors = ref({});

// 新增工具(MCP / 自写插件)的内联 UI 状态
const toolAddMode = ref(""); // "" | "choice" | "mcp" | "plugin"
const toolTypeFilter = ref("all");
const toolStatusFilter = ref("all");
const mcpForm = ref({ name: "", url: "", auth: "" });
const mcpAddError = ref("");
const mcpAdding = ref(false);
const mcpCommandJson = ref("");
const mcpCommandPreview = ref([]);
const mcpCommandParseErrors = ref([]);
const mcpCommandConfirmations = ref({});
const mcpCommandPassword = ref("");
const mcpCommandResults = ref([]);
const mcpCommandPreviewing = ref(false);
const mcpCommandImporting = ref(false);
const mcpAccessRequests = ref([]);
const mcpAccessTarget = ref(null);
const mcpAccessForm = ref({ password: "", typedName: "", mode: "ro", acceptRisk: false, acceptWriteRisk: false });
const mcpAccessBusy = ref(false);
const mcpDeleteTarget = ref(null);
const mcpDeleteBusy = ref(false);
const mcpDeleteReferences = ref([]);
const mcpDeleteReferencesLoading = ref(false);
const mcpDeleteForm = ref({ password: "", typedName: "", acceptRisk: false });
const pluginReloadMsg = ref("");
const pluginReloading = ref(false);

// 知识库文档(阶段3a):真实入库的文档,按库现拉;文档数走后端 /api/kb/stats。
const kbStats = ref({}); // {kbName: 文档数},卡片/明细展示真实数量
const knowledgeDocs = ref([]); // 当前查看库的真实文档列表
const knowledgeStatusFilter = ref("all");
const knowledgeDocsLoading = ref(false);
const knowledgeDocBusy = ref(false); // 上传/删除进行中
const knowledgeDocError = ref("");
const knowledgeDocSearch = ref("");
const selectedKnowledgeDocId = ref(null);
const knowledgeDocPreviewUrl = ref("");
const knowledgeDocPreviewLoading = ref(false);
const knowledgeDocPreviewError = ref("");
let knowledgePreviewRequestId = 0;

const dashboardRange = ref("7d");
const dashboardSummary = ref(null);
const dashboardTrend = ref([]);
const dashboardModelShare = ref([]);
const dashboardKnowledgeRates = ref([]);

function normalizeDashboardKnowledgeRates(items) {
  return (Array.isArray(items) ? items : []).map((item, index) => {
    const rawLabel = String(item?.label || "").trim();
    const fallbackName = knowledgeBases.value[index]?.name || `知识库 ${index + 1}`;
    const label = !rawLabel || /^\?+$/.test(rawLabel) ? fallbackName : rawLabel;
    const value = Math.max(0, Math.min(100, Math.round(Number(item?.value) || 0)));
    return { ...item, label, value };
  });
}

async function refreshDashboardAnalytics() {
  const [summary, trend, models, knowledge] = await Promise.all([
    fetchDashboardSummary(),
    fetchAgentCallTrend(dashboardRange.value),
    fetchModelUsageShare(),
    fetchKnowledgeHitRates()
  ]);
  dashboardSummary.value = summary && typeof summary === "object" ? summary : null;
  dashboardTrend.value = Array.isArray(trend?.points) ? trend.points : [];
  dashboardModelShare.value = Array.isArray(models?.items) ? models.items : [];
  dashboardKnowledgeRates.value = normalizeDashboardKnowledgeRates(knowledge?.items);
}

async function setDashboardRange(range) {
  dashboardRange.value = range;
  await refreshDashboardAnalytics();
}

onMounted(async () => {
  const initialTab = adminTabFromLocation();
  if (initialTab === "models") modelCategory.value = modelCategoryFromLocation();
  modelSubnavOpen.value = initialTab === "models";
  activeTab.value = initialTab;
  const currentPath = String(window.location.pathname || "/").replace(/\/+$/, "") || "/";
  const initialPath = initialTab === "models" ? ADMIN_MODEL_PATHS[modelCategory.value] : ADMIN_TAB_PATHS[initialTab];
  if (currentPath !== initialPath) {
    window.history.replaceState({ adminTab: initialTab }, "", initialPath);
  }
  rememberAdminPage(initialTab);
  window.addEventListener("popstate", syncAdminTabFromHistory);
  window.addEventListener("focus", refreshVisibleAdminConversation);
  document.addEventListener("visibilitychange", refreshVisibleAdminConversation);
  adminCatalog.value = await fetchAdminCatalog();
  await refreshAdminSession();
  brandForm.value = { ...adminCatalog.value.brand };
  catalogLoading.value = false;
  await Promise.all([
    fetchToolsets().then((toolsets) => { availableToolsets.value = toolsets; }),
    refreshSkillLists()
  ]);
  await refreshModelList();
  await refreshDbProfiles();
  availableMcpServers.value = await fetchMcpServers();
  mcpAccessRequests.value = adminId.value ? await fetchCommandMcpAccessRequests(adminId.value).catch(() => []) : [];
  availablePlugins.value = await fetchPlugins();
  publishLogs.value = await fetchPublishLogs();
  kbStats.value = await fetchKbStats();
  await refreshDashboardAnalytics();
  if (adminId.value) await refreshFeedbackList();
  if (adminId.value) await refreshWebUsers();
  if (adminId.value && initialTab === "conversations") await refreshConversationUsers();
});

onBeforeUnmount(() => {
  window.removeEventListener("popstate", syncAdminTabFromHistory);
  window.removeEventListener("focus", refreshVisibleAdminConversation);
  document.removeEventListener("visibilitychange", refreshVisibleAdminConversation);
  stopConversationAutoSync();
  releaseKnowledgePreview();
  if (adminUserWorkflowFilterTimer) window.clearTimeout(adminUserWorkflowFilterTimer);
});

function createEmptyWebUser() {
  return { employee_id: "", name: "", department: "", role: "普通用户", enabled: true, password: "" };
}

async function refreshWebUsers() {
  if (!adminId.value) {
    webUsers.value = [];
    userTotal.value = 0;
    userPageCount.value = 1;
    return;
  }
  userLoading.value = true;
  try {
    const result = await fetchWebUsers(adminId.value, {
      page: userPage.value,
      page_size: TABLE_PAGE_SIZE,
      q: userSearch.value,
      name: userNameSearch.value,
      employee: userEmployeeSearch.value,
      department: userDepartmentSearch.value,
      status: userStatusFilter.value
    });
    webUsers.value = result.data;
    userPage.value = result.page;
    userTotal.value = result.total;
    userPageCount.value = Math.max(1, result.pageCount);
    userError.value = "";
  } catch (error) {
    webUsers.value = [];
    userTotal.value = 0;
    userPageCount.value = 1;
    userError.value = String(error?.message || error);
  } finally {
    userLoading.value = false;
  }
}

const userVisibleStart = computed(() => userTotal.value ? (userPage.value - 1) * TABLE_PAGE_SIZE + 1 : 0);
const userVisibleEnd = computed(() => Math.min(userPage.value * TABLE_PAGE_SIZE, userTotal.value));

function setUserPage(page) {
  const next = Math.min(Math.max(1, page), userPageCount.value);
  if (next === userPage.value) return;
  userPage.value = next;
  refreshWebUsers();
}

watch([userSearch, userNameSearch, userEmployeeSearch, userDepartmentSearch, userStatusFilter], () => {
  userPage.value = 1;
  refreshWebUsers();
});

function resetUserFilters() {
  userSearch.value = "";
  userNameSearch.value = "";
  userEmployeeSearch.value = "";
  userDepartmentSearch.value = "";
  userStatusFilter.value = "all";
}

async function refreshConversationUsers() {
  if (!adminId.value) {
    conversationUsers.value = [];
    conversationUserTotal.value = 0;
    conversationUserPageCount.value = 1;
    return;
  }
  conversationUserLoading.value = true;
  try {
    const result = await fetchWebUsers(adminId.value, {
      page: conversationUserPage.value,
      page_size: TABLE_PAGE_SIZE,
      q: conversationUserSearch.value,
      name: conversationUserNameSearch.value,
      employee: conversationUserEmployeeSearch.value,
      department: conversationUserDepartmentSearch.value,
      status: conversationUserStatusFilter.value
    });
    conversationUsers.value = result.data;
    conversationUserPage.value = result.page;
    conversationUserTotal.value = result.total;
    conversationUserPageCount.value = Math.max(1, result.pageCount);
    conversationUserError.value = "";
  } catch (error) {
    conversationUsers.value = [];
    conversationUserTotal.value = 0;
    conversationUserPageCount.value = 1;
    conversationUserError.value = String(error?.message || error);
  } finally {
    conversationUserLoading.value = false;
  }
}

const conversationUserVisibleStart = computed(() => conversationUserTotal.value
  ? (conversationUserPage.value - 1) * TABLE_PAGE_SIZE + 1
  : 0);
const conversationUserVisibleEnd = computed(() => Math.min(
  conversationUserPage.value * TABLE_PAGE_SIZE,
  conversationUserTotal.value
));

function setConversationUserPage(page) {
  const next = Math.min(Math.max(1, page), conversationUserPageCount.value);
  if (next === conversationUserPage.value) return;
  conversationUserPage.value = next;
  refreshConversationUsers();
}

watch([
  conversationUserSearch,
  conversationUserNameSearch,
  conversationUserEmployeeSearch,
  conversationUserDepartmentSearch,
  conversationUserStatusFilter
], () => {
  conversationUserPage.value = 1;
  if (activeTab.value === "conversations") refreshConversationUsers();
});

function resetConversationUserFilters() {
  conversationUserSearch.value = "";
  conversationUserNameSearch.value = "";
  conversationUserEmployeeSearch.value = "";
  conversationUserDepartmentSearch.value = "";
  conversationUserStatusFilter.value = "all";
}

function conversationStatusLabel(status) {
  return {
    processing: "进行中",
    done: "已完成",
    paused: "已暂停",
    failed: "失败"
  }[String(status || "").toLowerCase()] || "已保存";
}

async function selectAdminConversation(summary) {
  if (!conversationViewerUser.value || !summary?.session_id) return;
  const requestId = ++conversationDetailRequestId;
  selectedConversationId.value = summary.session_id;
  selectedConversationDetail.value = null;
  conversationDetailLoading.value = true;
  conversationViewerError.value = "";
  try {
    const detail = await fetchAdminUserConversation(
      adminId.value,
      conversationViewerUser.value.employee_id,
      summary.session_id
    );
    if (requestId !== conversationDetailRequestId) return;
    selectedConversationDetail.value = detail;
  } catch (error) {
    if (requestId !== conversationDetailRequestId) return;
    conversationViewerError.value = String(error?.message || error);
  } finally {
    if (requestId === conversationDetailRequestId) conversationDetailLoading.value = false;
  }
}

async function openUserConversations(user) {
  const requestId = ++conversationListRequestId;
  conversationDetailRequestId += 1;
  conversationViewerUser.value = { ...user };
  conversationSummaries.value = [];
  selectedConversationId.value = "";
  selectedConversationDetail.value = null;
  conversationViewerError.value = "";
  conversationListLoading.value = true;
  try {
    const summaries = await fetchAdminUserConversations(adminId.value, user.employee_id);
    if (requestId !== conversationListRequestId) return;
    conversationSummaries.value = summaries;
    if (summaries.length) await selectAdminConversation(summaries[0]);
  } catch (error) {
    if (requestId !== conversationListRequestId) return;
    conversationViewerError.value = String(error?.message || error);
  } finally {
    if (requestId === conversationListRequestId) conversationListLoading.value = false;
    if (requestId === conversationListRequestId) startConversationAutoSync();
  }
}

function conversationSummaryChanged(previous, next) {
  if (!previous || !next) return true;
  return previous.status !== next.status
    || previous.turn_count !== next.turn_count
    || previous.time !== next.time;
}

async function refreshOpenUserConversations(showError = false) {
  const user = conversationViewerUser.value;
  if (
    !user
    || !adminId.value
    || activeTab.value !== "conversations"
    || document.hidden
    || conversationListLoading.value
    || conversationSyncing.value
  ) return;

  const employeeId = user.employee_id;
  conversationSyncing.value = true;
  try {
    const summaries = await fetchAdminUserConversations(adminId.value, employeeId);
    if (conversationViewerUser.value?.employee_id !== employeeId) return;

    const selectedId = selectedConversationId.value;
    const previousSelected = conversationSummaries.value.find((item) => item.session_id === selectedId);
    const nextSelected = summaries.find((item) => item.session_id === selectedId);
    conversationSummaries.value = summaries;

    if (!summaries.length) {
      conversationDetailRequestId += 1;
      selectedConversationId.value = "";
      selectedConversationDetail.value = null;
    } else if (!nextSelected) {
      await selectAdminConversation(summaries[0]);
    } else if (conversationSummaryChanged(previousSelected, nextSelected)) {
      await selectAdminConversation(nextSelected);
    }
    if (showError) conversationViewerError.value = "";
  } catch (error) {
    if (showError && conversationViewerUser.value?.employee_id === employeeId) {
      conversationViewerError.value = String(error?.message || error);
    }
  } finally {
    conversationSyncing.value = false;
  }
}

function startConversationAutoSync() {
  stopConversationAutoSync();
  conversationSyncTimer = window.setInterval(() => {
    refreshOpenUserConversations(false);
  }, CONVERSATION_SYNC_INTERVAL_MS);
}

function stopConversationAutoSync() {
  if (conversationSyncTimer !== null) {
    window.clearInterval(conversationSyncTimer);
    conversationSyncTimer = null;
  }
}

function refreshVisibleAdminConversation() {
  if (document.hidden) return;
  refreshOpenUserConversations(false);
}

function closeUserConversations() {
  stopConversationAutoSync();
  conversationListRequestId += 1;
  conversationDetailRequestId += 1;
  conversationViewerUser.value = null;
  conversationSummaries.value = [];
  selectedConversationId.value = "";
  selectedConversationDetail.value = null;
  conversationViewerError.value = "";
  conversationListLoading.value = false;
  conversationDetailLoading.value = false;
  conversationSyncing.value = false;
}

function openUserCreator() {
  userEditingId.value = "";
  userForm.value = createEmptyWebUser();
  userError.value = "";
  userEditorOpen.value = true;
}

function openUserEditor(user) {
  userEditingId.value = user.employee_id;
  userForm.value = { ...user };
  userError.value = "";
  userEditorOpen.value = true;
}

function closeUserEditor() {
  if (userSaving.value) return;
  userEditorOpen.value = false;
  userEditingId.value = "";
  userError.value = "";
}

async function saveWebUserAccount() {
  if (userSaving.value) return;
  userSaving.value = true;
  userError.value = "";
  try {
    if (userEditingId.value) {
      await updateWebUser(adminId.value, userEditingId.value, userForm.value);
      pushLog("用户资料已更新", `${userForm.value.name} · ${userEditingId.value}`);
    } else {
      await createWebUser(adminId.value, userForm.value);
      pushLog("用户账号已创建", `${userForm.value.name} · ${userForm.value.employee_id}`);
    }
    await refreshWebUsers();
    userEditorOpen.value = false;
    userEditingId.value = "";
  } catch (error) {
    userError.value = String(error?.message || error);
  } finally {
    userSaving.value = false;
  }
}

async function toggleWebUser(user) {
  userError.value = "";
  try {
    await updateWebUser(adminId.value, user.employee_id, { ...user, enabled: user.enabled === false });
    await refreshWebUsers();
    pushLog(user.enabled === false ? "用户账号已启用" : "用户账号已停用", `${user.name} · ${user.employee_id}`);
  } catch (error) {
    userError.value = String(error?.message || error);
  }
}

function removeWebUser(user) {
  userDeleteTarget.value = user;
  userError.value = "";
}

function openUserPasswordReset(user) {
  userPasswordTarget.value = user;
  userPasswordInput.value = "";
  userPasswordError.value = "";
}

async function confirmResetWebUserPassword() {
  const user = userPasswordTarget.value;
  if (!user || userPasswordBusy.value) return;
  if (!userPasswordInput.value) {
    userPasswordError.value = "请输入新密码";
    return;
  }
  userPasswordBusy.value = true;
  userPasswordError.value = "";
  try {
    await resetWebUserPassword(adminId.value, user.employee_id, userPasswordInput.value);
    userPasswordTarget.value = null;
    userPasswordInput.value = "";
    await refreshWebUsers();
    pushLog("用户密码已重置", `${user.name} · ${user.employee_id}`);
  } catch (error) {
    userPasswordError.value = String(error?.message || error);
  } finally {
    userPasswordBusy.value = false;
  }
}

async function confirmRemoveWebUser() {
  const user = userDeleteTarget.value;
  if (!user || userDeleteBusy.value) return;
  userDeleteBusy.value = true;
  try {
    await deleteWebUser(adminId.value, user.employee_id);
    userDeleteTarget.value = null;
    await refreshWebUsers();
    pushLog("用户账号已删除", `${user.name} · ${user.employee_id}`);
  } catch (error) {
    userError.value = String(error?.message || error);
  } finally {
    userDeleteBusy.value = false;
  }
}

// 刷新技能两份数据:全部真实技能(/v1/skills,只读展示) + 网页建技能(/api/skills,可编辑)。
async function refreshSkillLists() {
  skillListLoading.value = true;
  try {
    const [available, managed] = await Promise.all([
      fetchSkills(),
      adminId.value ? fetchManagedSkills(adminId.value) : Promise.resolve([])
    ]);
    availableSkills.value = available.filter((skill) => skill?.source !== "business_workflow");
    managedSkills.value = managed;
    if (catalogError.value.startsWith("技能列表加载失败：")) catalogError.value = "";
  } catch (error) {
    catalogError.value = `技能列表加载失败：${String(error?.message || error)}`;
  } finally {
    skillListLoading.value = false;
  }
  await refreshAdminUserWorkflows();
}

async function refreshAdminUserWorkflows({ resetPage = false } = {}) {
  if (!adminId.value) {
    adminUserWorkflows.value = [];
    adminUserWorkflowTotal.value = 0;
    adminUserWorkflowTotalAll.value = 0;
    adminUserWorkflowPage.value = 1;
    adminUserWorkflowPageCount.value = 1;
    adminUserWorkflowCategories.value = [];
    adminUserWorkflowError.value = "";
    return;
  }
  if (resetPage) adminUserWorkflowPage.value = 1;
  const requestId = ++adminUserWorkflowRequestId;
  adminUserWorkflowLoading.value = true;
  try {
    const result = await fetchAdminBusinessWorkflows(adminId.value, {
      page: adminUserWorkflowPage.value,
      page_size: ADMIN_WORKFLOW_PAGE_SIZE,
      name: adminUserWorkflowName.value,
      employee: adminUserWorkflowEmployee.value,
      category: adminSkillDomainFilter.value === SKILL_DOMAIN_USER
        && adminSkillCategory.value !== "全部"
        ? adminSkillCategory.value
        : ""
    });
    if (requestId !== adminUserWorkflowRequestId) return;
    adminUserWorkflows.value = result.data;
    adminUserWorkflowTotal.value = result.total;
    adminUserWorkflowTotalAll.value = result.totalAll;
    adminUserWorkflowPage.value = result.page;
    adminUserWorkflowPageCount.value = Math.max(1, result.pageCount);
    adminUserWorkflowCategories.value = result.categories;
    adminUserWorkflowError.value = "";
  } catch (error) {
    if (requestId !== adminUserWorkflowRequestId) return;
    adminUserWorkflowError.value = String(error?.message || error);
  } finally {
    if (requestId === adminUserWorkflowRequestId) adminUserWorkflowLoading.value = false;
  }
}

function applyAdminUserWorkflowFilters() {
  if (adminUserWorkflowFilterTimer) window.clearTimeout(adminUserWorkflowFilterTimer);
  adminUserWorkflowFilterTimer = null;
  refreshAdminUserWorkflows({ resetPage: true });
}

function resetAdminUserWorkflowFilters() {
  adminUserWorkflowName.value = "";
  adminUserWorkflowEmployee.value = "";
}

function setAdminUserWorkflowPage(page) {
  const next = Math.min(Math.max(1, page), adminUserWorkflowPageCount.value);
  if (next === adminUserWorkflowPage.value) return;
  adminUserWorkflowPage.value = next;
  refreshAdminUserWorkflows();
}

async function refreshToolLists() {
  availableToolsets.value = await fetchToolsets();
  availableMcpServers.value = await fetchMcpServers();
  availablePlugins.value = await fetchPlugins();
  mcpAccessRequests.value = adminId.value ? await fetchCommandMcpAccessRequests(adminId.value).catch(() => []) : [];
}

// ── 数据库管理 ─────────────────────────────────────────────────
async function refreshDbProfiles() {
  availableDbProfiles.value = adminId.value ? await fetchDbProfiles(adminId.value) : [];
}

function createEmptyDbProfile() {
  return {
    id: "",
    label: "",
    type: "mysql",
    host: "127.0.0.1",
    port: 3306,
    defaultDatabase: "",
    databasePath: "",
    serviceName: "",
    sid: "",
    sslMode: "prefer",
    username: "",
    password: "",
    passwordConfigured: false
  };
}

const filteredDbProfiles = computed(() => {
  const q = String(dbSearch.value || "").trim().toLowerCase();
  const list = availableDbProfiles.value.filter((profile) => {
    if (dbTypeFilter.value !== "all" && profile.type !== dbTypeFilter.value) return false;
    const tone = dbProfileStatus(profile).tone;
    if (dbStatusFilter.value === "configured" && tone !== "success") return false;
    if (dbStatusFilter.value === "warning" && tone === "success") return false;
    return true;
  });
  if (!q) return list;
  return list.filter((p) =>
    [p.id, p.label, p.type, p.host, p.default_database, p.database_path, p.service_name, p.sid, p.username].some((v) => String(v || "").toLowerCase().includes(q))
  );
});

const dbPageCount = computed(() => Math.max(1, Math.ceil(filteredDbProfiles.value.length / TABLE_PAGE_SIZE)));
const currentDbPage = computed(() => Math.min(dbPage.value, dbPageCount.value));
const paginatedDbProfiles = computed(() => {
  const start = (currentDbPage.value - 1) * TABLE_PAGE_SIZE;
  return filteredDbProfiles.value.slice(start, start + TABLE_PAGE_SIZE);
});
const dbVisibleStart = computed(() => filteredDbProfiles.value.length ? (currentDbPage.value - 1) * TABLE_PAGE_SIZE + 1 : 0);
const dbVisibleEnd = computed(() => Math.min(currentDbPage.value * TABLE_PAGE_SIZE, filteredDbProfiles.value.length));

function setDbPage(page) {
  dbPage.value = Math.min(Math.max(1, page), dbPageCount.value);
}

watch([dbSearch, dbTypeFilter, dbStatusFilter], () => {
  dbPage.value = 1;
});

function onDbTypeChange() {
  const ports = { mysql: 3306, postgres: 5432, timescaledb: 5432, oracle: 1521, sqlite: 0 };
  dbForm.value.port = ports[dbForm.value.type] || 0;
}

const DB_TYPE_LABELS = { mysql: "MySQL", postgres: "PostgreSQL", sqlite: "SQLite", oracle: "Oracle", timescaledb: "TimescaleDB" };
function dbTypeLabel(type) { return DB_TYPE_LABELS[type] || type; }
function dbProfileStatus(profile) {
  if (profile.type === "sqlite") {
    return profile.password_configured ? { label: "Encrypted", tone: "success" } : { label: "Read Only", tone: "info" };
  }
  return profile.password_configured ? { label: "Connected", tone: "success" } : { label: "Need Secret", tone: "warning" };
}
function dbProfileLocation(profile) {
  if (profile.type === "sqlite") return profile.database_path || "-";
  const suffix = profile.service_name || profile.sid || profile.default_database || profile.database || "";
  return `${profile.host || "-"}:${profile.port || "-"}${suffix ? ` / ${suffix}` : ""}`;
}

function openDbCreator() {
  dbForm.value = createEmptyDbProfile();
  dbEditingId.value = "";
  dbError.value = "";
  activeEditorDialog.value = "database";
}

function openDbEditor(profile) {
  dbForm.value = {
    id: profile.id || "",
    label: profile.label || "",
    type: profile.type || "mysql",
    host: profile.host || "127.0.0.1",
    port: Number(profile.port) || ({ postgres: 5432, timescaledb: 5432, oracle: 1521, mysql: 3306 }[profile.type] || 0),
    defaultDatabase: profile.default_database || profile.database || "",
    databasePath: profile.database_path || "",
    serviceName: profile.service_name || "",
    sid: profile.sid || "",
    sslMode: profile.ssl_mode || "prefer",
    username: profile.username || "",
    password: "",
    passwordConfigured: profile.password_configured === true
  };
  dbEditingId.value = profile.id || "";
  dbError.value = "";
  activeEditorDialog.value = "database";
}

function closeDbForm() {
  dbEditingId.value = "";
  dbError.value = "";
  if (activeEditorDialog.value === "database") activeEditorDialog.value = "";
}

async function submitDbForm() {
  dbError.value = "";
  const form = dbForm.value;
  const payload = {
    id: String(form.id || "").trim(),
    label: String(form.label || "").trim(),
    type: String(form.type || "mysql"),
    host: String(form.host || "").trim(),
    port: Number(form.port) || 0,
    default_database: String(form.defaultDatabase || "").trim(),
    database_path: String(form.databasePath || "").trim(),
    service_name: String(form.serviceName || "").trim(),
    sid: String(form.sid || "").trim(),
    ssl_mode: ["postgres", "timescaledb"].includes(form.type) ? String(form.sslMode || "prefer") : "",
    username: String(form.username || "").trim(),
    password: String(form.password || "").trim()
  };
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(payload.id)) {
    dbError.value = "连接 ID 仅限字母 / 数字 / 下划线 / 连字符，≤48。";
    return;
  }
  if (payload.type !== "sqlite" && (!payload.host || !payload.username)) {
    dbError.value = "请填写 Host 与用户名。";
    return;
  }
  if (["postgres", "timescaledb"].includes(payload.type) && !payload.default_database) {
    dbError.value = "PostgreSQL / TimescaleDB 连接必须填写默认数据库。";
    return;
  }
  if (payload.type === "sqlite" && (!payload.database_path || !/^(?:[A-Za-z]:[\\/]|\/)/.test(payload.database_path))) {
    dbError.value = "SQLite 必须填写服务器上的绝对文件路径。";
    return;
  }
  if (payload.type === "oracle" && !payload.service_name && !payload.sid) {
    dbError.value = "Oracle 至少填写 Service Name 或 SID。";
    return;
  }
  if (payload.type !== "sqlite" && (payload.port < 1 || payload.port > 65535)) {
    dbError.value = "端口需在 1–65535 之间。";
    return;
  }
  if (!dbEditingId.value && payload.type !== "sqlite" && !payload.password) {
    dbError.value = "请填写数据库密码。";
    return;
  }
  dbSaving.value = true;
  try {
    const res = dbEditingId.value
      ? await updateDbProfile(adminId.value, dbEditingId.value, payload)
      : await createDbProfile(adminId.value, payload);
    availableDbProfiles.value = Array.isArray(res.data) ? res.data : await fetchDbProfiles(adminId.value);
    pushLog(dbEditingId.value ? "数据库连接已更新" : "数据库连接已新增", `${payload.label || payload.id} · ${dbTypeLabel(payload.type)}`);
    closeDbForm();
  } catch (e) {
    dbError.value = String((e && e.message) || e);
  } finally {
    dbSaving.value = false;
  }
}

function removeDbProfile(profile) {
  dbDeleteTarget.value = profile;
}

function closeDbDeleteConfirm() {
  if (!dbDeleteBusy.value) dbDeleteTarget.value = null;
}

async function confirmRemoveDbProfile() {
  const profile = dbDeleteTarget.value;
  if (!profile || dbDeleteBusy.value) return;
  dbDeleteBusy.value = true;
  try {
    const res = await deleteDbProfile(adminId.value, profile.id);
    availableDbProfiles.value = Array.isArray(res.data) ? res.data : await fetchDbProfiles(adminId.value);
    pushLog("数据库连接已删除", profile.label || profile.id);
    dbDeleteTarget.value = null;
  } catch (e) {
    dbError.value = String((e && e.message) || e);
  } finally {
    dbDeleteBusy.value = false;
  }
}

async function viewDbSchema(profile) {
  dbSchemaProfileId.value = profile.id;
  dbSchemaDialog.value = true;
  dbSchemaError.value = "";
  dbSchemaData.value = null;
  dbSchemaLoading.value = true;
  try {
    const res = await fetchDbProfileSchema(adminId.value, profile.id);
    dbSchemaData.value = res.data;
  } catch (e) {
    dbSchemaError.value = String((e && e.message) || e);
  } finally {
    dbSchemaLoading.value = false;
  }
}

function closeDbSchemaDialog() {
  dbSchemaDialog.value = false;
  dbSchemaData.value = null;
  dbSchemaError.value = "";
  dbSchemaProfileId.value = "";
}

// 各库真实文档数(后端 /api/kb/stats);未入库的库显示 0。
function knowledgeDocCount(kbName) {
  return kbStats.value[kbName] || 0;
}

function configuredModelName(modelId) {
  return availableModels.value.find((model) => model.id === modelId)?.name || modelId || "未配置";
}

// 拉某库真实文档列表(进入"文件明细"时调用)。
async function loadKnowledgeDocs(kbName) {
  knowledgeDocError.value = "";
  knowledgeDocsLoading.value = true;
  let selected = null;
  try {
    knowledgeDocs.value = await fetchKbDocuments(adminId.value, kbName);
    selected = knowledgeDocs.value.find((doc) => doc.id === selectedKnowledgeDocId.value)
      || knowledgeDocs.value[0]
      || null;
  } finally {
    knowledgeDocsLoading.value = false;
  }
  await selectKnowledgeDoc(selected);
}

function knowledgeDocumentExtension(doc) {
  const filename = String(doc?.filename || "").toLowerCase();
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot) : "";
}

function knowledgeDocumentPreviewMode(doc) {
  const ext = knowledgeDocumentExtension(doc);
  if (ext === ".pdf" || doc?.mime === "application/pdf") return "pdf";
  if ([".txt", ".md", ".markdown", ".csv"].includes(ext) || String(doc?.mime || "").startsWith("text/")) {
    return "text";
  }
  return "download";
}

function releaseKnowledgePreview() {
  if (knowledgeDocPreviewUrl.value) URL.revokeObjectURL(knowledgeDocPreviewUrl.value);
  knowledgeDocPreviewUrl.value = "";
}

async function selectKnowledgeDoc(doc) {
  const requestId = ++knowledgePreviewRequestId;
  releaseKnowledgePreview();
  knowledgeDocPreviewError.value = "";
  selectedKnowledgeDocId.value = doc?.id ?? null;
  if (!doc || knowledgeDocumentPreviewMode(doc) === "download") {
    knowledgeDocPreviewLoading.value = false;
    return;
  }
  knowledgeDocPreviewLoading.value = true;
  try {
    const sourceBlob = await fetchKbDocumentFile(adminId.value, selectedKnowledgeName.value, doc.id);
    if (requestId !== knowledgePreviewRequestId) return;
    const previewType = knowledgeDocumentPreviewMode(doc) === "pdf"
      ? "application/pdf"
      : "text/plain;charset=utf-8";
    const blob = new Blob([sourceBlob], { type: previewType });
    knowledgeDocPreviewUrl.value = URL.createObjectURL(blob);
  } catch (error) {
    if (requestId === knowledgePreviewRequestId) {
      knowledgeDocPreviewError.value = String(error?.message || error);
    }
  } finally {
    if (requestId === knowledgePreviewRequestId) knowledgeDocPreviewLoading.value = false;
  }
}

async function downloadKnowledgeDoc(doc) {
  if (!doc) return;
  knowledgeDocError.value = "";
  try {
    const blob = await fetchKbDocumentFile(adminId.value, selectedKnowledgeName.value, doc.id, true);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = doc.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    knowledgeDocError.value = String(error?.message || error);
  }
}

// 上传文档入当前查看的库(真实 multipart → 后端解析/切块/建索引)。
async function onKnowledgeDocUpload(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = "";
  const kbName = selectedKnowledgeName.value;
  if (!files.length || !kbName) return;
  knowledgeDocError.value = "";
  knowledgeDocBusy.value = true;
  try {
    for (const file of files) {
      const r = await uploadKbDocument(adminId.value, kbName, file, selectedKnowledgeForFiles.value || {});
      pushLog("知识库文档已入库", `${kbName} · ${file.name} · ${r.chunks || 0} 个分段`);
    }
    await loadKnowledgeDocs(kbName);
    kbStats.value = await fetchKbStats();
  } catch (err) {
    knowledgeDocError.value = String((err && err.message) || err);
  } finally {
    knowledgeDocBusy.value = false;
  }
}

// 删一篇真实文档及其索引块。
function removeKnowledgeDoc(doc) {
  const kbName = selectedKnowledgeName.value;
  if (!kbName || !doc) return;
  openDeleteConfirm({
    title: "删除知识库文档",
    name: doc.filename,
    detail: `将从「${kbName}」中删除该文档及其索引块，不可恢复。`,
    action: async () => {
      knowledgeDocError.value = "";
      knowledgeDocBusy.value = true;
      try {
        await deleteKbDocument(adminId.value, kbName, doc.id);
        await loadKnowledgeDocs(kbName);
        kbStats.value = await fetchKbStats();
        pushLog("知识库文档已删除", `${kbName} · ${doc.filename}`);
      } finally {
        knowledgeDocBusy.value = false;
      }
    }
  });
}

// 重建该库的语义向量(回填老文档/换 embedding 模型后重嵌)。
async function reindexKnowledge() {
  const kbName = selectedKnowledgeName.value;
  if (!kbName) return;
  knowledgeDocError.value = "";
  knowledgeDocBusy.value = true;
  try {
    const r = await reindexKb(adminId.value, kbName);
    if (r && r.skipped) {
      knowledgeDocError.value = `未重建：${r.skipped}`;
    } else {
      pushLog("知识库已重建语义索引", `${kbName} · ${(r && r.reindexed) || 0} 个分段已向量化`);
    }
  } catch (err) {
    knowledgeDocError.value = String((err && err.message) || err);
  } finally {
    knowledgeDocBusy.value = false;
  }
}

function openToolAdd() {
  mcpForm.value = { name: "", url: "", auth: "" };
  mcpAddError.value = "";
  pluginReloadMsg.value = "";
  toolAddMode.value = "choice";
}
function openMcpCreator() {
  mcpForm.value = { name: "", url: "", auth: "" };
  mcpAddError.value = "";
  pluginReloadMsg.value = "";
  toolAddMode.value = "mcp";
}
function openCommandMcpCreator() {
  mcpAddError.value = "";
  mcpCommandJson.value = "";
  mcpCommandPreview.value = [];
  mcpCommandParseErrors.value = [];
  mcpCommandConfirmations.value = {};
  mcpCommandPassword.value = "";
  mcpCommandResults.value = [];
  toolAddMode.value = "mcp-command";
}
function closeToolAdd() {
  if (mcpCommandPreviewing.value || mcpCommandImporting.value) return;
  toolAddMode.value = "";
}

function scrollEditorSection(sectionId) {
  requestAnimationFrame(() => {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

async function submitMcp() {
  mcpAddError.value = "";
  const name = mcpForm.value.name.trim();
  const url = mcpForm.value.url.trim();
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(name)) {
    mcpAddError.value = "名称仅限字母/数字/下划线/连字符，≤48";
    return;
  }
  if (!/^https?:\/\//.test(url)) {
    mcpAddError.value = "仅支持 http(s) 的 MCP 服务地址";
    return;
  }
  const payload = { name, url };
  if (mcpForm.value.auth.trim()) payload.headers = { Authorization: mcpForm.value.auth.trim() };
  mcpAdding.value = true;
  try {
    const res = await addMcpServer(adminId.value, payload);
    await refreshToolLists();
    toolAddMode.value = "";
    if (!res.tools_total) {
      pluginReloadMsg.value = `已接入「${name}」，但暂未发现工具（服务可能未就绪，可稍后在角色里确认）。`;
    }
  } catch (e) {
    mcpAddError.value = String((e && e.message) || e);
  } finally {
    mcpAdding.value = false;
  }
}

async function previewMcpCommandJson() {
  mcpAddError.value = "";
  mcpCommandResults.value = [];
  if (!mcpCommandJson.value.trim()) {
    mcpAddError.value = "请粘贴包含 mcpServers 的 JSON 配置";
    return;
  }
  mcpCommandPreviewing.value = true;
  try {
    const response = await previewCommandMcps(adminId.value, mcpCommandJson.value);
    mcpCommandPreview.value = Array.isArray(response.data) ? response.data : [];
    mcpCommandParseErrors.value = Array.isArray(response.errors) ? response.errors : [];
    const confirmations = {};
    for (const item of mcpCommandPreview.value) {
      const pathModes = {};
      for (const path of item.requested_paths || []) pathModes[path] = "deny";
      confirmations[item.name] = { typedName: "", acceptRisk: false, acceptWriteRisk: false, pathModes };
    }
    mcpCommandConfirmations.value = confirmations;
  } catch (error) {
    mcpAddError.value = String(error?.message || error);
  } finally {
    mcpCommandPreviewing.value = false;
  }
}

async function submitCommandMcps() {
  mcpAddError.value = "";
  const confirmations = {};
  for (const item of mcpCommandPreview.value) {
    const form = mcpCommandConfirmations.value[item.name] || {};
    const fileGrants = Object.entries(form.pathModes || {})
      .filter(([, mode]) => mode === "ro" || mode === "rw")
      .map(([path, mode]) => ({ path, mode }));
    confirmations[item.name] = {
      typed_name: form.typedName,
      fingerprint: item.fingerprint,
      accept_risk: form.acceptRisk === true,
      accept_write_risk: form.acceptWriteRisk === true,
      file_grants: fileGrants
    };
  }
  if (!mcpCommandPassword.value) {
    mcpAddError.value = "请输入管理员密码重新验证";
    return;
  }
  mcpCommandImporting.value = true;
  try {
    const response = await importCommandMcps(adminId.value, {
      config: mcpCommandJson.value,
      password: mcpCommandPassword.value,
      confirmations
    });
    mcpCommandResults.value = Array.isArray(response.data) ? response.data : [];
    await refreshToolLists();
  } catch (error) {
    mcpAddError.value = String(error?.message || error);
  } finally {
    mcpCommandPassword.value = "";
    mcpCommandImporting.value = false;
  }
}

async function doReloadPlugins() {
  pluginReloadMsg.value = "";
  pluginReloading.value = true;
  try {
    await reloadPlugins(adminId.value);
    // 重载后刷新可选项(插件可能注册了新工具集/技能)
    await refreshToolLists();
    availableSkills.value = await fetchSkills();
    pluginReloadMsg.value = "已重载。若你的插件已放到 ~/.hermes/plugins/，其工具会出现在上方列表。";
  } catch (e) {
    pluginReloadMsg.value = `重载失败：${String((e && e.message) || e)}`;
  } finally {
    pluginReloading.value = false;
  }
}

function isMcpDeletable(mcp) {
  if (!mcp || mcp.managed_by === "database_profile" || mcp.deletable === false) return false;
  return mcp.deletable === true || mcp.transport === "url";
}

async function openMcpDeleteConfirm(mcp) {
  if (!isMcpDeletable(mcp)) return;
  mcpAddError.value = "";
  mcpDeleteReferences.value = [];
  mcpDeleteForm.value = { password: "", typedName: "", acceptRisk: false };
  mcpDeleteTarget.value = mcp;
  mcpDeleteReferencesLoading.value = true;
  try {
    mcpDeleteReferences.value = await fetchMcpReferences(adminId.value, mcp.name);
  } catch (error) {
    mcpAddError.value = String(error?.message || error);
  } finally {
    mcpDeleteReferencesLoading.value = false;
  }
}

function closeMcpDeleteConfirm() {
  if (!mcpDeleteBusy.value) mcpDeleteTarget.value = null;
}

async function confirmRemoveMcp() {
  const target = mcpDeleteTarget.value;
  const name = target && target.name;
  if (!name || mcpDeleteBusy.value) return;
  mcpDeleteBusy.value = true;
  try {
    const commandPayload = target.managed_by === "web_command" ? {
      password: mcpDeleteForm.value.password,
      typed_name: mcpDeleteForm.value.typedName,
      accept_risk: mcpDeleteForm.value.acceptRisk
    } : null;
    await deleteMcpServer(adminId.value, name, commandPayload);
    await refreshToolLists();
    mcpDeleteTarget.value = null;
  } catch (e) {
    mcpAddError.value = String((e && e.message) || e);
  } finally {
    mcpDeleteBusy.value = false;
  }
}

function openMcpAccessConfirm(request) {
  mcpAddError.value = "";
  mcpAccessTarget.value = request;
  mcpAccessForm.value = { password: "", typedName: "", mode: "ro", acceptRisk: false, acceptWriteRisk: false };
}

function closeMcpAccessConfirm() {
  if (!mcpAccessBusy.value) mcpAccessTarget.value = null;
}

async function confirmMcpAccess() {
  const target = mcpAccessTarget.value;
  if (!target || mcpAccessBusy.value) return;
  mcpAccessBusy.value = true;
  mcpAddError.value = "";
  try {
    await grantCommandMcpAccess(adminId.value, target.name, {
      path: target.path,
      mode: mcpAccessForm.value.mode,
      password: mcpAccessForm.value.password,
      typed_name: mcpAccessForm.value.typedName,
      accept_risk: mcpAccessForm.value.acceptRisk,
      accept_write_risk: mcpAccessForm.value.acceptWriteRisk
    });
    await refreshToolLists();
    mcpAccessTarget.value = null;
  } catch (error) {
    mcpAddError.value = String(error?.message || error);
  } finally {
    mcpAccessForm.value.password = "";
    mcpAccessBusy.value = false;
  }
}

// 只让管理员从"平台已启用"的工具集里选(未启用的会被后端交集丢弃=无效)
const expertToolsetOptions = computed(() => availableToolsets.value.filter((ts) => ts.enabled));

function toggleExpertToolset(name) {
  const arr = Array.isArray(expertForm.value.toolsets) ? expertForm.value.toolsets : [];
  expertForm.value.toolsets = arr.includes(name) ? arr.filter((t) => t !== name) : [...arr, name];
}

function toggleExpertSkill(name) {
  const arr = Array.isArray(expertForm.value.skills) ? expertForm.value.skills : [];
  expertForm.value.skills = arr.includes(name) ? arr.filter((s) => s !== name) : [...arr, name];
}

// ── 专家团(一等实体,独立 tab):团长 + 成员专家 ───────────────────
const teamSearch = ref("");
const selectedTeamName = ref("");
const activeTeamName = ref("");
const teamForm = ref(createEmptyTeam());
const teams = computed(() => adminCatalog.value.teams || []);
function teamMemberProfile(name) {
  return experts.value.find((expert) => sameName(expert.name, name)) || {
    name,
    role: "成员角色",
    initials: makeInitials(name),
    color: "blue",
    enabled: true,
    model: "Auto"
  };
}
const filteredTeams = computed(() => {
  const kw = teamSearch.value.trim().toLowerCase();
  if (!kw) return teams.value;
  return teams.value.filter((t) =>
    `${t.name} ${t.description || ""} ${t.category || ""} ${(t.members || []).join(" ")}`.toLowerCase().includes(kw)
  );
});
// 成员可选范围 = 全部专家
const teamMemberOptions = computed(() => experts.value);
function toggleTeamMember(name) {
  const members = Array.isArray(teamForm.value.members) ? teamForm.value.members : [];
  teamForm.value.members = members.includes(name) ? members.filter((n) => n !== name) : [...members, name];
}

function createEmptyTeam() {
  return {
    name: "",
    description: "",
    category: "综合办公",
    owner: "后台管理员",
    leaderPrompt: "",
    members: [],
    color: "teal",
    initials: "",
    enabled: true,
    updatedAt: todayLabel(),
    source: "admin"
  };
}
function cloneTeam(team) {
  return { ...team, members: [...(team.members || [])], initials: team.initials || makeInitials(team.name) };
}
function openTeamCreator() {
  teamForm.value = createEmptyTeam();
  selectedTeamName.value = "";
  activeEditorDialog.value = "team";
}
function openTeamEditor(team) {
  teamForm.value = cloneTeam(team);
  selectedTeamName.value = team.name;
  activeEditorDialog.value = "team";
}
function saveTeam() {
  const saved = normalizeTeam({
    ...teamForm.value,
    initials: teamForm.value.initials || makeInitials(teamForm.value.name),
    updatedAt: todayLabel(),
    source: "admin"
  });
  if (!saved) return;
  if (!saved.members.length) {
    catalogError.value = "角色团至少要选 1 名成员角色";
    return;
  }
  const nextTeams = (adminCatalog.value.teams || []).filter(
    (t) => !sameName(t.name, selectedTeamName.value) && !sameName(t.name, saved.name)
  );
  saveCatalog({
    skills: adminCatalog.value.skills,
    experts: adminCatalog.value.experts,
    knowledgeBases: adminCatalog.value.knowledgeBases,
    teams: [saved, ...nextTeams]
  });
  pushLog("角色团已发布", `${saved.name} · ${saved.members.length} 名成员`);
  activeEditorDialog.value = "";
}
function removeTeam(team) {
  openDeleteConfirm({
    title: "删除角色团",
    name: team.name,
    detail: "删除后，前台将无法再召唤该角色团；成员角色本身不会被删除。",
    action: async () => {
      const nextTeams = (adminCatalog.value.teams || []).filter((t) => !sameName(t.name, team.name));
      saveCatalog({
        skills: adminCatalog.value.skills,
        experts: adminCatalog.value.experts,
        knowledgeBases: adminCatalog.value.knowledgeBases,
        teams: nextTeams
      });
      if (sameName(activeTeamName.value, team.name)) activeTeamName.value = nextTeams[0]?.name || "";
      pushLog("角色团已删除", team.name);
    }
  });
}

// 专家表单里"技能"勾选器的搜索(技能多,需快速定位)
const expertSkillSearch = ref("");
const filteredExpertSkills = computed(() => {
  const kw = expertSkillSearch.value.trim().toLowerCase();
  if (!kw) return availableSkills.value;
  return availableSkills.value.filter((sk) =>
    adminSkillSearchText(sk).includes(kw)
  );
});

// 专家知识库选择器(阶段3a):勾选该专家可检索的库,召唤时随 run 透传授权范围。
const expertKnowledgeSearch = ref("");
const filteredExpertKnowledge = computed(() => {
  const kw = expertKnowledgeSearch.value.trim().toLowerCase();
  if (!kw) return knowledgeBases.value;
  return knowledgeBases.value.filter((kb) =>
    `${kb.name} ${kb.description || ""} ${kb.category || ""}`.toLowerCase().includes(kw)
  );
});
function toggleExpertKnowledge(name) {
  const arr = Array.isArray(expertForm.value.knowledgeBases) ? expertForm.value.knowledgeBases : [];
  expertForm.value.knowledgeBases = arr.includes(name) ? arr.filter((n) => n !== name) : [...arr, name];
}

function setAdminId(value) {
  adminId.value = String(value || "").trim();
  refreshSkillLists(); // 登录/登出后刷新可编辑技能(/api/skills 需管理员)
  refreshModelList();
  refreshDbProfiles();
  if (adminId.value) {
    refreshFeedbackList();
    refreshWebUsers();
    if (activeTab.value === "conversations") refreshConversationUsers();
  } else {
    feedbackItems.value = [];
    webUsers.value = [];
    conversationUsers.value = [];
    conversationUserTotal.value = 0;
    closeUserConversations();
  }
}

const adminLoginInput = ref("");
const adminPasswordInput = ref("");
const adminLoginError = ref("");

async function refreshAdminSession() {
  try {
    const user = await fetchCurrentAdminUser();
    adminId.value = user?.is_admin ? user.employee_id : "";
  } catch {
    adminId.value = "";
  }
}

// 管理端登录:复用服务端 session 登录，且必须是管理员白名单账号。
async function doAdminLogin() {
  const uid = adminLoginInput.value.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(uid)) {
    adminLoginError.value = "工号仅限字母 / 数字 / 下划线 / 连字符";
    return;
  }
  if (!adminPasswordInput.value) {
    adminLoginError.value = "请输入密码";
    return;
  }
  adminLoginError.value = "";
  try {
    const user = await loginAdminUser(uid, adminPasswordInput.value);
    adminLoginInput.value = "";
    adminPasswordInput.value = "";
    setAdminId(user.employee_id);
  } catch (error) {
    adminLoginError.value = String(error?.message || error);
  }
}

async function adminLogout() {
  await logoutAdminUser();
  setAdminId("");
  catalogError.value = "";
}

function openDeleteConfirm(options) {
  genericDeleteTarget.value = {
    title: options.title || "删除确认",
    name: options.name || "",
    message: options.message || "",
    detail: options.detail || "删除后不可恢复，请确认是否继续。",
    busyText: options.busyText || "删除中…",
    confirmText: options.confirmText || "确认删除",
    error: "",
    action: options.action
  };
}

function closeGenericDeleteConfirm() {
  if (!genericDeleteBusy.value) genericDeleteTarget.value = null;
}

async function confirmGenericDelete() {
  const target = genericDeleteTarget.value;
  if (!target || genericDeleteBusy.value || typeof target.action !== "function") return;
  genericDeleteBusy.value = true;
  target.error = "";
  try {
    await target.action();
    genericDeleteTarget.value = null;
  } catch (e) {
    target.error = String((e && e.message) || e);
  } finally {
    genericDeleteBusy.value = false;
  }
}

const activeTab = ref(adminTabFromLocation());
const skillSearch = ref("");
const skillStatusFilter = ref("all");
const toolSearch = ref("");
const activeToolModule = ref("system");
const expertSearch = ref("");
const knowledgeSearch = ref("");
const selectedSkillName = ref("");
const selectedExpertName = ref("");
const selectedKnowledgeName = ref("");
const activeEditorDialog = ref("");
const dbDeleteTarget = ref(null);
const dbDeleteBusy = ref(false);
const knowledgeDeleteTarget = ref(null);
const knowledgeDeleteBusy = ref(false);
const knowledgeDeleteError = ref("");
const openKnowledgeMenuName = ref("");
const knowledgeCreateStep = ref("upload");
const knowledgeUploadSource = ref("file");
const brandNotice = ref("");
const publishLogs = ref([]);
const feedbackItems = ref([]);
const feedbackPage = ref(1);
const feedbackTotal = ref(0);
const feedbackPageCount = ref(1);
const feedbackServerCounts = ref(null);
const feedbackLoading = ref(false);
const feedbackError = ref("");
const feedbackSearch = ref("");
const feedbackUserSearch = ref("");
const feedbackMessageSearch = ref("");
const feedbackContactSearch = ref("");
const feedbackCategory = ref("all");
const selectedFeedbackId = ref("");
const feedbackResolveTarget = ref(null);
const feedbackResolveBusy = ref(false);
const feedbackResolveError = ref("");
const overviewSearch = ref("");
const brandSearch = ref("");

function activeAdminSearchRef() {
  return {
    overview: overviewSearch,
    brand: brandSearch,
    models: modelSearch,
    databases: dbSearch,
    skills: skillSearch,
    tools: toolSearch,
    experts: expertSearch,
    teams: teamSearch,
    knowledge: knowledgeSearch,
    users: userSearch,
    conversations: conversationUserSearch,
    feedback: feedbackSearch
  }[activeTab.value] || null;
}

const adminGlobalSearch = computed({
  get: () => activeAdminSearchRef()?.value || "",
  set: (value) => {
    const target = activeAdminSearchRef();
    if (target) target.value = value;
  }
});

const filteredPublishLogs = computed(() => {
  const keyword = overviewSearch.value.trim().toLowerCase();
  if (!keyword) return publishLogs.value;
  return publishLogs.value.filter((item) => `${item.title || ""} ${item.detail || ""} ${item.time || ""}`.toLowerCase().includes(keyword));
});

function brandCardMatches(type) {
  const keyword = brandSearch.value.trim().toLowerCase();
  if (!keyword) return true;
  const text = type === "company"
    ? `公司 系统 名称 侧栏 logo ${brandForm.value.companyName || ""}`
    : `浏览器 标题 网页 logo favicon 图标 ${brandForm.value.pageTitle || ""}`;
  return text.toLowerCase().includes(keyword);
}

const feedbackCategoryLabels = {
  issue: "问题反馈",
  suggestion: "功能建议",
  other: "其他"
};

const feedbackCounts = computed(() => ({
  all: feedbackServerCounts.value?.all ?? feedbackTotal.value,
  issue: feedbackServerCounts.value?.issue ?? 0,
  suggestion: feedbackServerCounts.value?.suggestion ?? 0,
  other: feedbackServerCounts.value?.other ?? 0
}));

const feedbackVisibleStart = computed(() => feedbackTotal.value ? (feedbackPage.value - 1) * TABLE_PAGE_SIZE + 1 : 0);
const feedbackVisibleEnd = computed(() => Math.min(feedbackPage.value * TABLE_PAGE_SIZE, feedbackTotal.value));

function setFeedbackPage(page) {
  const next = Math.min(Math.max(1, page), feedbackPageCount.value);
  if (next === feedbackPage.value) return;
  feedbackPage.value = next;
  refreshFeedbackList();
}

watch([feedbackSearch, feedbackUserSearch, feedbackMessageSearch, feedbackContactSearch, feedbackCategory], () => {
  feedbackPage.value = 1;
  refreshFeedbackList();
});

function resetFeedbackFilters() {
  feedbackSearch.value = "";
  feedbackUserSearch.value = "";
  feedbackMessageSearch.value = "";
  feedbackContactSearch.value = "";
  feedbackCategory.value = "all";
}

const selectedFeedback = computed(() =>
  feedbackItems.value.find((item) => item.id === selectedFeedbackId.value)
    || null
);

async function refreshFeedbackList() {
  if (!adminId.value) return;
  feedbackLoading.value = true;
  feedbackError.value = "";
  try {
    const result = await fetchUserFeedback(adminId.value, {
      page: feedbackPage.value,
      page_size: TABLE_PAGE_SIZE,
      status: "pending",
      category: feedbackCategory.value,
      q: feedbackSearch.value,
      user: feedbackUserSearch.value,
      message: feedbackMessageSearch.value,
      contact: feedbackContactSearch.value
    });
    let pageItems = result.data.filter((item) => (item.status || "new") !== "resolved");
    if (!result.counts) {
      const keyword = feedbackSearch.value.trim().toLowerCase();
      const userKeyword = feedbackUserSearch.value.trim().toLowerCase();
      const messageKeyword = feedbackMessageSearch.value.trim().toLowerCase();
      const contactKeyword = feedbackContactSearch.value.trim().toLowerCase();
      pageItems = pageItems.filter((item) => {
        if (feedbackCategory.value !== "all" && item.category !== feedbackCategory.value) return false;
        if (userKeyword && !String(item.user_id || "").toLowerCase().includes(userKeyword)) return false;
        if (messageKeyword && !String(item.message || "").toLowerCase().includes(messageKeyword)) return false;
        if (contactKeyword && !String(item.contact || "").toLowerCase().includes(contactKeyword)) return false;
        if (keyword && !`${item.id || ""} ${item.user_id || ""} ${item.message || ""} ${item.contact || ""}`.toLowerCase().includes(keyword)) return false;
        return true;
      });
    }
    feedbackItems.value = pageItems;
    feedbackPage.value = result.page;
    feedbackTotal.value = result.counts ? result.total : pageItems.length;
    feedbackPageCount.value = result.counts ? Math.max(1, result.pageCount) : 1;
    feedbackServerCounts.value = result.counts;
    if (!feedbackItems.value.some((item) => item.id === selectedFeedbackId.value)) selectedFeedbackId.value = "";
  } catch (error) {
    feedbackItems.value = [];
    feedbackTotal.value = 0;
    feedbackPageCount.value = 1;
    feedbackServerCounts.value = null;
    selectedFeedbackId.value = "";
    feedbackError.value = String((error && error.message) || error);
  } finally {
    feedbackLoading.value = false;
  }
}

function feedbackCategoryLabel(category) {
  return feedbackCategoryLabels[category] || "其他";
}

function formatFeedbackTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "—";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

const brandForm = ref({ ...adminCatalog.value.brand });
const skillForm = ref(createEmptySkill());
const expertForm = ref(createEmptyExpert());
const knowledgeForm = ref(createEmptyKnowledgeBase());
const knowledgeCreateFiles = ref([]);     // 新建流程里选中的真实文件(待批量上传)
const knowledgeCreateBusy = ref(false);   // 创建+上传进行中
const knowledgeCreateError = ref("");     // 创建/上传错误提示
const knowledgeCreateResult = ref(null);  // 入库结果 {doc_id, chunks, vectors}
const embeddingModels = computed(() => {
  const items = availableModels.value.filter((model) => model.type === "embedding" && model.enabled !== false);
  return items.length ? items : [{ id: "bge-m3", name: "BGE-M3", model: "BAAI/bge-m3", dim: 1024, type: "embedding" }];
});
const rerankModels = computed(() => {
  const items = availableModels.value.filter((model) => model.type === "rerank" && model.enabled !== false);
  return items.length ? items : [{ id: "bge-reranker-v2-m3", name: "BGE Reranker V2 M3", model: "BAAI/bge-reranker-v2-m3", type: "rerank" }];
});

const skills = computed(() => mergeByName([...adminCatalog.value.skills, ...sharedSeedSkills]));
const experts = computed(() => mergeByName([...adminCatalog.value.experts, ...sharedSeedExperts]));
// 后台 KB 列表 = catalog 卡片 ∪ 服务器中真实有文档的库(/api/kb/stats)。
// 即便某库只有服务器文档、没有目录卡片(后端直灌 / 卡片被整本覆盖等),也一定显示、可管理 → 杜绝"有文档没卡片"的隐形库。
// 仍不混入演示种子;catalog 卡片优先(mergeByName 取首个),server-only 库合成临时卡片(编辑保存后即落 catalog)。
const knowledgeBases = computed(() => {
  const fromCatalog = adminCatalog.value.knowledgeBases || [];
  const catalogNames = new Set(fromCatalog.map((k) => String(k.name || "").trim().toLowerCase()));
  const serverOnly = Object.keys(kbStats.value || {})
    .filter((name) => name && !catalogNames.has(name.trim().toLowerCase()))
    .map((name) =>
      normalizeKnowledgeBase({
        name,
        category: "通用知识",
        description: "（服务器中存在文档、尚无目录卡片；点「编辑」可补全分类与描述）",
        owner: "服务器",
        source: "server"
      })
    )
    .filter(Boolean);
  return mergeByName([...fromCatalog, ...serverOnly]);
});
const selectedKnowledgeForFiles = computed(
  () => knowledgeBases.value.find((knowledgeBase) => sameName(knowledgeBase.name, selectedKnowledgeName.value)) || null
);
const selectedKnowledgeDoc = computed(
  () => knowledgeDocs.value.find((doc) => doc.id === selectedKnowledgeDocId.value) || null
);
const filteredKnowledgeDocs = computed(() => {
  const keyword = knowledgeDocSearch.value.trim().toLowerCase();
  if (!keyword) return knowledgeDocs.value;
  return knowledgeDocs.value.filter((doc) => String(doc.filename || "").toLowerCase().includes(keyword));
});

// 统一技能分类表(来自全局目录);后台建技能/筛选与前台市场共用同一套。
const managedSkillCategories = computed(() => adminCatalog.value.skillCategories || []);

const SKILL_DOMAIN_ALL = "全部领域";
const SKILL_DOMAIN_WATER = "水务业务";
const SKILL_DOMAIN_GENERAL = "通用能力";
const SKILL_DOMAIN_PLATFORM = "平台工具";
const SKILL_DOMAIN_USER = "用户自建";
const SKILL_DOMAIN_UNCLASSIFIED = "待分类";
const SKILL_MANAGEABLE_DOMAINS = [SKILL_DOMAIN_WATER, SKILL_DOMAIN_GENERAL, SKILL_DOMAIN_PLATFORM];
const SKILL_CATEGORY_ORDER = [
  "工艺运行", "水质监测", "环保合规", "设备运维", "报告交接",
  "内容创作", "文档办公", "信息研究", "沟通协作", "数据分析",
  "开发工具", "AI 与自动化", "AI 与模型", "自动化编排", "待确认"
];
// 当前生产技能逐项核对后的水务映射；不根据旧 category 名称猜测领域。
const WATER_SKILL_CLASSIFICATION = {
  "aeration-do-optimization": "工艺运行",
  "influent-shock-load-response": "工艺运行",
  "sludge-bulking-diagnosis": "工艺运行",
  "lab-sampling-qc": "水质监测",
  "water-quality-trend-analysis": "水质监测",
  "online-monitoring-anomaly-check": "水质监测",
  "effluent-compliance-check": "环保合规",
  "pump-station-inspection": "设备运维",
  "daily-ops-report-writer": "报告交接",
  "daily-operations-report": "报告交接",
  "shift-handover-brief": "报告交接"
};
// 内置技能的目录本身就是稳定能力边界，按目录映射到通用或平台领域。
const SKILL_DIRECTORY_CLASSIFICATION = {
  "autonomous-ai-agents": [SKILL_DOMAIN_PLATFORM, "AI 与自动化"],
  creative: [SKILL_DOMAIN_GENERAL, "内容创作"],
  "data-science": [SKILL_DOMAIN_GENERAL, "数据分析"],
  devops: [SKILL_DOMAIN_PLATFORM, "自动化编排"],
  email: [SKILL_DOMAIN_GENERAL, "沟通协作"],
  github: [SKILL_DOMAIN_PLATFORM, "开发工具"],
  media: [SKILL_DOMAIN_GENERAL, "内容创作"],
  mlops: [SKILL_DOMAIN_PLATFORM, "AI 与模型"],
  "note-taking": [SKILL_DOMAIN_GENERAL, "文档办公"],
  productivity: [SKILL_DOMAIN_GENERAL, "文档办公"],
  research: [SKILL_DOMAIN_GENERAL, "信息研究"],
  "social-media": [SKILL_DOMAIN_GENERAL, "沟通协作"],
  "software-development": [SKILL_DOMAIN_PLATFORM, "开发工具"]
};
const SKILL_NAME_CLASSIFICATION = {
  "daily-news-briefing": [SKILL_DOMAIN_GENERAL, "信息研究"],
  dogfood: [SKILL_DOMAIN_PLATFORM, "开发工具"],
  github: [SKILL_DOMAIN_PLATFORM, "开发工具"],
  "software-engineering-methodology": [SKILL_DOMAIN_PLATFORM, "开发工具"],
  yuanbao: [SKILL_DOMAIN_GENERAL, "沟通协作"],
  "11": [SKILL_DOMAIN_UNCLASSIFIED, "待确认"]
};

const skillCategoryDomains = computed(() => adminCatalog.value.skillCategoryDomains || {});
const skillClassificationOverrides = computed(() => adminCatalog.value.skillClassificationOverrides || {});

function skillCategoriesForDomain(domain) {
  return Object.entries(skillCategoryDomains.value)
    .filter(([, assignedDomain]) => assignedDomain === domain)
    .map(([category]) => category)
    .sort((a, b) => {
      const aIndex = SKILL_CATEGORY_ORDER.indexOf(a);
      const bIndex = SKILL_CATEGORY_ORDER.indexOf(b);
      if (aIndex === -1 && bIndex === -1) return a.localeCompare(b, "zh-CN");
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
}

function adminSkillClassification(skill) {
  const name = String(skill.name || "").trim();
  const category = String(skill.category || "").trim();
  if (skill?.source === "business_workflow") {
    return [SKILL_DOMAIN_USER, category || "业务工作流"];
  }
  const override = skillClassificationOverrides.value[name];
  if (override) return [override.domain, override.category];
  if (WATER_SKILL_CLASSIFICATION[name]) {
    return [SKILL_DOMAIN_WATER, WATER_SKILL_CLASSIFICATION[name]];
  }
  return SKILL_NAME_CLASSIFICATION[name]
    || (skillCategoryDomains.value[category] ? [skillCategoryDomains.value[category], category] : null)
    || SKILL_DIRECTORY_CLASSIFICATION[category.toLowerCase()]
    || [SKILL_DOMAIN_UNCLASSIFIED, "待确认"];
}

function adminSkillDomain(skill) {
  return adminSkillClassification(skill)[0];
}

function adminSkillDisplayCat(skill) {
  return adminSkillClassification(skill)[1];
}

const adminSkillDomainFilter = ref(SKILL_DOMAIN_ALL);
const adminSkillCategory = ref("全部");
const adminSkillDomainTabs = computed(() => {
  const tabs = [
    SKILL_DOMAIN_ALL,
    SKILL_DOMAIN_WATER,
    SKILL_DOMAIN_GENERAL,
    SKILL_DOMAIN_PLATFORM,
    SKILL_DOMAIN_USER
  ];
  if (availableSkills.value.some((skill) => adminSkillDomain(skill) === SKILL_DOMAIN_UNCLASSIFIED)) {
    tabs.push(SKILL_DOMAIN_UNCLASSIFIED);
  }
  return tabs;
});
const adminSkillCategoryTabs = computed(() => {
  if (adminSkillDomainFilter.value === SKILL_DOMAIN_ALL) return ["全部"];
  if (adminSkillDomainFilter.value === SKILL_DOMAIN_USER) {
    const categories = adminUserWorkflowCategories.value.map((item) => item.name);
    if (adminSkillCategory.value !== "全部" && !categories.includes(adminSkillCategory.value)) {
      categories.push(adminSkillCategory.value);
    }
    return ["全部", ...categories];
  }
  const categories = availableSkills.value
    .filter((skill) => adminSkillDomainFilter.value === SKILL_DOMAIN_ALL || adminSkillDomain(skill) === adminSkillDomainFilter.value)
    .map(adminSkillDisplayCat);
  const configured = skillCategoriesForDomain(adminSkillDomainFilter.value);
  const unique = [...new Set([...configured, ...categories])];
  unique.sort((a, b) => {
    const aIndex = SKILL_CATEGORY_ORDER.indexOf(a);
    const bIndex = SKILL_CATEGORY_ORDER.indexOf(b);
    if (aIndex === -1 && bIndex === -1) return a.localeCompare(b, "zh-CN");
    if (aIndex === -1) return 1;
    if (bIndex === -1) return -1;
    return aIndex - bIndex;
  });
  return ["全部", ...unique];
});

function countSkillsInDomain(domain) {
  if (domain === SKILL_DOMAIN_USER) return adminUserWorkflowTotalAll.value;
  if (domain === SKILL_DOMAIN_ALL) return availableSkills.value.length;
  return availableSkills.value.filter((skill) => adminSkillDomain(skill) === domain).length;
}

function countSkillsInDisplayCategory(category) {
  if (adminSkillDomainFilter.value === SKILL_DOMAIN_USER) {
    return adminUserWorkflowCategories.value.find((item) => item.name === category)?.count || 0;
  }
  return availableSkills.value.filter((skill) => {
    const inDomain = adminSkillDomainFilter.value === SKILL_DOMAIN_ALL || adminSkillDomain(skill) === adminSkillDomainFilter.value;
    return inDomain && adminSkillDisplayCat(skill) === category;
  }).length;
}

watch(adminSkillDomainFilter, (domain) => {
  const categoryChanged = adminSkillCategory.value !== "全部";
  adminSkillCategory.value = "全部";
  if (domain === SKILL_DOMAIN_USER && !categoryChanged) {
    refreshAdminUserWorkflows({ resetPage: true });
  }
});

watch(adminSkillCategory, () => {
  if (adminSkillDomainFilter.value === SKILL_DOMAIN_USER) {
    refreshAdminUserWorkflows({ resetPage: true });
  }
});

watch([adminUserWorkflowName, adminUserWorkflowEmployee], () => {
  if (adminSkillDomainFilter.value !== SKILL_DOMAIN_USER) return;
  if (adminUserWorkflowFilterTimer) window.clearTimeout(adminUserWorkflowFilterTimer);
  adminUserWorkflowFilterTimer = window.setTimeout(() => {
    adminUserWorkflowFilterTimer = null;
    refreshAdminUserWorkflows({ resetPage: true });
  }, 300);
});

const ADMIN_SKILL_CN_DESCRIPTIONS = {
  "daily-news-briefing": "汇总每日全球热点并生成 TOP 10 新闻简报，覆盖百度热搜、Hacker News 和备用来源。",
  github: "整合 GitHub 鉴权、合并请求、问题、代码审查和仓库管理工作流。",
  kanban: "编排看板工作流：拆分任务、分派执行者、管理交接并恢复停滞任务。",
  documents: "提取 PDF 和办公文档文字，支持 PDF 编辑与扫描件 OCR。",
  "code-quality": "执行提交前检查、代码清理和代码库质量分析。",
  debugging: "调试 Node.js 与 Python 程序，支持断点、远程连接和事后分析。",
  dogfood: "用于网页应用探索式验收：像真实用户一样试流程、截证据、整理缺陷报告。",
  "software-engineering-methodology": "提供软件工程方法论：探索验证、测试先行、系统化定位根因后再修复。",
  yuanbao: "用于元宝群组协作：按需 @ 成员、查询群信息与成员列表。",
  "ai-coding-agents": "编排 Claude Code、Codex、OpenCode 等第三方 AI 编码助手完成开发任务。",
  "cron-job-workflows": "编写可靠的 Hermes 定时任务提示词，处理 cron 场景下的工具限制与审批绕行。",
  "hermes-agent": "配置、扩展和排查 Hermes Agent，本地开发与贡献时使用。",
  "architecture-diagram": "生成深色风格的架构图、云资源图和基础设施流程图。",
  "ascii-art": "制作 ASCII 字符画、终端横幅、字符盒子和图片转字符效果。",
  "ascii-video": "把视频或音频转换为彩色 ASCII 风格的 MP4/GIF。",
  "baoyu-infographic": "生成中文信息图和可视化版式，适合汇报、科普和运营材料。",
  "claude-design": "快速制作单页 HTML 作品，如落地页、演示页、原型和视觉稿。",
  comfyui: "使用 ComfyUI 生成图片、视频或音频，并管理节点、模型和工作流参数。",
  "design-md": "编写、校验和导出 Google DESIGN.md 设计令牌规范文件。",
  excalidraw: "生成手绘风格 Excalidraw 图，如架构图、流程图和时序图。",
  humanizer: "把生硬文本改得更像真人表达，去掉 AI 腔和模板感。",
  "manim-video": "用 Manim 制作数学、算法和工程逻辑动画视频。",
  p5js: "生成 p5.js 创意编程草图，包括交互、3D、shader 和生成艺术。",
  "popular-web-designs": "参考 Stripe、Linear、Vercel 等真实产品风格制作 HTML/CSS 界面。",
  pretext: "制作基于文字排版和 ASCII 几何的浏览器创意演示。",
  "songwriting-and-ai-music": "辅助歌词创作与 Suno 等 AI 音乐提示词编写。",
  "touchdesigner-mcp": "通过 MCP 控制 TouchDesigner，搭建实时视觉、节点网络和参数联动。",
  "jupyter-live-kernel": "连接实时 Jupyter 内核，迭代运行 Python 分析、绘图和实验代码。",
  himalaya: "通过 Himalaya CLI 在终端处理 IMAP/SMTP 邮件收发。",
  "codebase-inspection": "统计代码库语言、行数、文件占比和结构，用于快速摸底。",
  "github-auth": "配置 GitHub 鉴权，包括 HTTPS token、SSH key 和 gh CLI 登录。",
  "github-code-review": "审查 GitHub PR，读取 diff、提出问题并生成行内评论。",
  "github-issues": "创建、分派、打标签和梳理 GitHub Issue。",
  "github-pr-workflow": "处理 GitHub PR 全流程：分支、提交、开 PR、看 CI、合并。",
  "github-repo-management": "管理 GitHub 仓库：克隆、创建、fork、远端与 release。",
  "gif-search": "从 Tenor 搜索并下载 GIF，用于聊天、文档或演示素材。",
  heartmula: "基于歌词和标签生成 Suno 类音乐作品。",
  songsee: "提取音频频谱和特征，如 mel、chroma、MFCC。",
  "youtube-content": "把 YouTube 字幕整理成摘要、长文、帖子或脚本。",
  "audiocraft-audio-generation": "使用 AudioCraft/MusicGen 进行文本生成音乐和声音效果。",
  "evaluating-llms-harness": "用 lm-eval-harness 评测大模型在 MMLU、GSM8K 等基准上的表现。",
  "huggingface-hub": "通过 HuggingFace CLI 搜索、下载和上传模型或数据集。",
  "llama-cpp": "运行 llama.cpp 本地 GGUF 推理，并查找 HuggingFace 模型。",
  "segment-anything-model": "使用 SAM 按点、框或掩码做零样本图像分割。",
  "serving-llms-vllm": "使用 vLLM 部署高吞吐大模型服务、OpenAI API 和量化推理。",
  "weights-and-biases": "用 W&B 记录实验、参数扫描、模型注册和仪表盘。",
  obsidian: "读取、搜索、创建和编辑 Obsidian 知识库笔记。",
  airtable: "通过 Airtable REST API 进行记录增删改查、过滤和批量更新。",
  "google-workspace": "对接 Gmail、日历、Drive、Docs、Sheets 等 Google Workspace 工具。",
  maps: "进行地理编码、POI 查询、路线规划和时区查询。",
  "nano-pdf": "用自然语言编辑 PDF 文本、标题和小错别字。",
  notion: "通过 Notion API 管理页面、数据库、Markdown 和 Workers。",
  "ocr-and-documents": "从 PDF、扫描件和图片中提取文字，辅助文档处理。",
  powerpoint: "创建、读取和编辑 PPTX 演示文稿、幻灯片、备注与模板。",
  "teams-meeting-pipeline": "运行 Teams 会议纪要流水线：摘要、状态检查、任务重放和订阅管理。",
  arxiv: "按关键词、作者、分类或论文 ID 检索 arXiv 论文。",
  blogwatcher: "监控博客和 RSS/Atom 订阅源，跟踪内容更新。",
  "llm-wiki": "构建和查询 Karpathy LLM Wiki 风格的互链 Markdown 知识库。",
  polymarket: "查询 Polymarket 市场、价格、订单簿和历史数据。",
  "research-paper-writing": "辅助撰写机器学习论文，从实验设计到 NeurIPS/ICML/ICLR 投稿。",
  openhue: "控制 Philips Hue 灯光、房间和场景。",
  xurl: "通过 X/Twitter API 发帖、搜索、私信和管理媒体。",
  "hermes-agent-skill-authoring": "编写 Hermes 仓库内 SKILL.md，处理 frontmatter、结构和校验。",
  "node-inspect-debugger": "使用 Node.js inspect 与 Chrome DevTools Protocol 调试程序。",
  plan: "进入计划模式，只写可执行 Markdown 计划，不直接动手执行。",
  "python-debugpy": "使用 pdb 和 debugpy 远程调试 Python 程序。",
  "requesting-code-review": "提交前做安全扫描、质量检查和自动修复建议。",
  "simplify-code": "并行清理近期代码改动，压缩复杂度并去掉不必要实现。"
};

const ADMIN_SKILL_CN_NAMES = {
  "daily-news-briefing": "每日新闻简报",
  github: "GitHub 综合工作流",
  kanban: "看板任务编排",
  documents: "文档与 PDF 处理",
  "code-quality": "代码质量检查",
  debugging: "程序调试",
  dogfood: "网页验收测试",
  "software-engineering-methodology": "软件工程方法论",
  yuanbao: "元宝群组协作",
  "ai-coding-agents": "AI 编码助手编排",
  "cron-job-workflows": "定时任务工作流",
  "hermes-agent": "Hermes 配置与排障",
  "architecture-diagram": "架构图生成",
  "ascii-art": "字符画制作",
  "ascii-video": "字符视频制作",
  "baoyu-infographic": "中文信息图",
  "claude-design": "单页网页设计",
  comfyui: "ComfyUI 工作流",
  "design-md": "设计规范文档",
  excalidraw: "手绘图表",
  humanizer: "自然语言润色",
  "manim-video": "数学动画制作",
  p5js: "创意编程",
  "popular-web-designs": "流行网页设计",
  pretext: "文字视觉演示",
  "songwriting-and-ai-music": "歌曲与 AI 音乐",
  "touchdesigner-mcp": "TouchDesigner 控制",
  "jupyter-live-kernel": "Jupyter 实时分析",
  himalaya: "邮件处理",
  "codebase-inspection": "代码库检查",
  "github-auth": "GitHub 鉴权",
  "github-code-review": "GitHub 代码审查",
  "github-issues": "GitHub 问题管理",
  "github-pr-workflow": "GitHub 合并请求流程",
  "github-repo-management": "GitHub 仓库管理",
  "gif-search": "GIF 搜索",
  heartmula: "AI 音乐生成",
  songsee: "音频特征分析",
  "youtube-content": "YouTube 内容整理",
  "audiocraft-audio-generation": "AI 音频生成",
  "evaluating-llms-harness": "大模型评测",
  "huggingface-hub": "HuggingFace 资源管理",
  "llama-cpp": "本地模型推理",
  "segment-anything-model": "图像分割",
  "serving-llms-vllm": "vLLM 模型部署",
  "weights-and-biases": "机器学习实验管理",
  obsidian: "Obsidian 笔记管理",
  airtable: "Airtable 数据管理",
  "google-workspace": "Google 办公套件",
  maps: "地图与路线",
  "nano-pdf": "PDF 文本编辑",
  notion: "Notion 内容管理",
  "ocr-and-documents": "OCR 与文档识别",
  powerpoint: "演示文稿制作",
  "teams-meeting-pipeline": "Teams 会议纪要",
  arxiv: "学术论文检索",
  blogwatcher: "博客订阅监控",
  "llm-wiki": "大模型知识库",
  polymarket: "预测市场查询",
  "research-paper-writing": "研究论文写作",
  openhue: "智能灯光控制",
  xurl: "X 平台内容管理",
  "hermes-agent-skill-authoring": "Hermes 技能编写",
  "node-inspect-debugger": "Node.js 调试",
  plan: "执行计划编写",
  "python-debugpy": "Python 调试",
  "requesting-code-review": "代码审查请求",
  "simplify-code": "代码精简"
};

function adminSkillName(skill) {
  if (skill?.source === "business_workflow") {
    return String(skill.display_name || skill.name || "用户自建技能");
  }
  if (skill?.source === "web_managed" || isWebManagedSkill(skill?.name)) {
    return String(skill?.display_name || skill?.name || "自定义技能");
  }
  return localizedSkillName(skill, ADMIN_SKILL_CN_NAMES);
}

function adminSkillDescription(skill) {
  if (skill?.source === "web_managed" || isWebManagedSkill(skill?.name)) {
    return String(skill?.description || "暂无描述");
  }
  return localizedSkillDescription(skill, ADMIN_SKILL_CN_DESCRIPTIONS);
}

function adminSkillColor(skill) {
  const name = String(skill?.name || "");
  let sum = 0;
  for (const ch of name) sum += ch.charCodeAt(0);
  return skillColors[sum % skillColors.length] || "blue";
}

function adminSkillTags(skill) {
  const excluded = new Set([
    adminSkillDomain(skill),
    adminSkillDisplayCat(skill),
    String(skill?.category || "").trim()
  ]);
  return [...new Set((Array.isArray(skill?.tags) ? skill.tags : [])
    .map((tag) => String(tag || "").trim())
    .filter((tag) => tag && !excluded.has(tag)))];
}

function adminSkillSearchText(skill) {
  return [
    skill?.name,
    skill?.description,
    skill?.category,
    adminSkillName(skill),
    adminSkillDescription(skill),
    adminSkillDisplayCat(skill),
    ...adminSkillTags(skill)
  ].filter(Boolean).join(" ").toLowerCase();
}

// 技能管理页:展示后端真实技能(/v1/skills),按分类 + 关键词筛选,不再一大坨。
const filteredSkills = computed(() => {
  if (adminSkillDomainFilter.value === SKILL_DOMAIN_USER) {
    return adminUserWorkflows.value;
  }
  const keyword = skillSearch.value.trim().toLowerCase();
  return availableSkills.value.filter((skill) => {
    const inDomain = adminSkillDomainFilter.value === SKILL_DOMAIN_ALL || adminSkillDomain(skill) === adminSkillDomainFilter.value;
    const inCat = adminSkillCategory.value === "全部" || adminSkillDisplayCat(skill) === adminSkillCategory.value;
    const managed = isWebManagedSkill(skill.name);
    const inStatus =
      skillStatusFilter.value === "all" ||
      (skillStatusFilter.value === "managed" && managed) ||
      (skillStatusFilter.value === "system" && !managed);
    const inKw = !keyword || adminSkillSearchText(skill).includes(keyword);
    return inDomain && inCat && inStatus && inKw;
  });
});

const adminSkillResultCount = computed(() =>
  adminSkillDomainFilter.value === SKILL_DOMAIN_USER
    ? adminUserWorkflowTotal.value
    : filteredSkills.value.length
);

function resetSkillFilters() {
  adminSkillDomainFilter.value = SKILL_DOMAIN_ALL;
  adminSkillCategory.value = "全部";
  skillStatusFilter.value = "all";
  skillSearch.value = "";
}
const activeTeam = computed(() =>
  teams.value.find((team) => sameName(team.name, activeTeamName.value)) || filteredTeams.value[0] || teams.value[0] || null
);

const adminExpertCategory = ref("全部");
const adminExpertCategoryTabs = computed(() => ["全部", ...expertCategoryOptions]);
function countExpertsInCategory(category) {
  if (category === "全部") return experts.value.length;
  return experts.value.filter((expert) => expert.category === category).length;
}
const filteredExperts = computed(() => {
  const keyword = expertSearch.value.trim().toLowerCase();
  return experts.value.filter((expert) => {
    const inCat = adminExpertCategory.value === "全部" || expert.category === adminExpertCategory.value;
    const inKw =
      !keyword ||
      `${expert.name} ${expert.role} ${expert.category} ${expert.description}`.toLowerCase().includes(keyword);
    return inCat && inKw;
  });
});

const filteredKnowledgeBases = computed(() => {
  const keyword = knowledgeSearch.value.trim().toLowerCase();
  return knowledgeBases.value.filter((knowledgeBase) => {
    const status = knowledgeVectorStatus(knowledgeBase).key;
    if (knowledgeStatusFilter.value !== "all" && status !== knowledgeStatusFilter.value) return false;
    if (!keyword) return true;
    return `${knowledgeBase.name} ${knowledgeBase.description} ${knowledgeBase.category} ${knowledgeBase.owner} ${knowledgeBase.scope}`
      .toLowerCase()
      .includes(keyword);
  });
});

function knowledgeVectorStatus(knowledgeBase) {
  const docs = knowledgeDocCount(knowledgeBase.name);
  if (docs > 0) return { key: "ready", label: "已就绪", tone: "success", progress: 100 };
  if (knowledgeBase.source === "server") return { key: "indexing", label: "索引中", tone: "info", progress: 45 };
  return { key: "empty", label: "暂无文档", tone: "muted", progress: 0 };
}

async function setFeedbackStatus(item, status) {
  feedbackError.value = "";
  try {
    const updated = await updateUserFeedbackStatus(adminId.value, item.id, status);
    feedbackItems.value = updated?.status === "resolved"
      ? feedbackItems.value.filter((current) => current.id !== item.id)
      : feedbackItems.value.map((current) => current.id === item.id ? updated : current);
    if (updated?.status === "resolved" && selectedFeedbackId.value === item.id) selectedFeedbackId.value = "";
    if (updated?.status === "resolved") await refreshFeedbackList();
    await refreshDashboardAnalytics();
  } catch (error) {
    feedbackError.value = String((error && error.message) || error);
  }
}

function openFeedbackResolveConfirm(item) {
  feedbackResolveTarget.value = item;
  feedbackResolveError.value = "";
}

function closeFeedbackResolveConfirm() {
  if (feedbackResolveBusy.value) return;
  feedbackResolveTarget.value = null;
  feedbackResolveError.value = "";
}

async function confirmResolveFeedback() {
  const target = feedbackResolveTarget.value;
  if (!target || feedbackResolveBusy.value) return;
  feedbackResolveBusy.value = true;
  feedbackResolveError.value = "";
  feedbackError.value = "";
  try {
    const updated = await updateUserFeedbackStatus(adminId.value, target.id, "resolved");
    feedbackItems.value = feedbackItems.value.filter((item) => item.id !== (updated?.id || target.id));
    if (selectedFeedbackId.value === target.id) selectedFeedbackId.value = "";
    feedbackResolveTarget.value = null;
    await refreshFeedbackList();
    await refreshDashboardAnalytics();
  } catch (error) {
    feedbackResolveError.value = String((error && error.message) || error);
  } finally {
    feedbackResolveBusy.value = false;
  }
}

const toolModuleTabs = [
  { key: "system", label: "系统工具" },
  { key: "mcp", label: "MCP 管理" },
  { key: "plugin", label: "插件管理" }
];

const ADMIN_TOOLSET_CN = {
  web: { name: "网页搜索与内容提取", description: "搜索互联网并提取网页正文，适合资料查找、事实核验与页面内容整理。" },
  browser: { name: "浏览器自动化", description: "控制浏览器导航、点击、输入和滚动，完成真实网页操作流程。" },
  terminal: { name: "终端与进程", description: "运行终端命令并管理进程，用于服务器运维、构建和系统排查。" },
  file: { name: "文件操作", description: "读取、写入、修改和搜索文件，处理代码与业务文档。" },
  code_execution: { name: "代码执行", description: "在受控环境中运行代码，用于计算、数据处理和结果验证。" },
  vision: { name: "图片理解与分析", description: "识别并分析图片中的文字、对象、布局和视觉信息。" },
  video: { name: "视频分析", description: "分析视频画面和时间轴内容，提取关键事件与信息。" },
  image_gen: { name: "图片生成", description: "根据文字描述生成或编辑图片素材。" },
  video_gen: { name: "视频生成", description: "根据文字或图片生成视频内容。" },
  audio: { name: "音频处理", description: "分析、转录或生成音频内容。" },
  x_search: { name: "X 平台搜索", description: "搜索 X 平台公开内容，需要配置 xAI OAuth 或 API Key。" },
  moa: { name: "多模型协作", description: "并行调用多个模型并综合结果，提高复杂任务的回答质量。" },
  tts: { name: "文字转语音", description: "把文字内容转换为可播放的语音。" },
  todo: { name: "任务计划", description: "创建和维护分步任务清单，跟踪执行进度。" },
  context_engine: { name: "上下文引擎", description: "加载当前上下文引擎提供的运行时工具。" },
  session_search: { name: "历史会话搜索", description: "搜索过去的对话记录，查找曾经讨论或生成的内容。" },
  clarify: { name: "澄清问题", description: "在信息不足时向用户提出结构化澄清问题。" },
  cronjob: { name: "定时任务", description: "创建、查看、修改、暂停、恢复和立即运行定时任务。" },
  messaging: { name: "跨平台消息", description: "向已接入的消息平台发送文本或通知。" },
  homeassistant: { name: "智能家居控制", description: "通过 Home Assistant 查看设备状态并调用自动化服务。" },
  spotify: { name: "Spotify 音乐", description: "控制播放、搜索音乐并管理播放列表和个人音乐库。" },
  discord: { name: "Discord 消息协作", description: "读取消息、搜索成员并创建讨论线程。" },
  discord_admin: { name: "Discord 服务器管理", description: "管理频道、角色、置顶消息和成员权限。" },
  yuanbao: { name: "元宝群组协作", description: "查询群组和成员信息、搜索表情并发送私信。" },
  computer_use: { name: "桌面自动化（macOS）", description: "通过桌面控制驱动在后台操作 macOS 应用。" },
  kb_search: { name: "知识库检索", description: "检索公共知识库和当前用户有权访问的个人知识库。" },
  delegation: { name: "任务委派", description: "把子任务委派给其他代理并汇总执行结果。" },
  memory: { name: "长期记忆", description: "读取和保存跨会话的长期信息。" },
  skills: { name: "技能调用", description: "查找并加载系统或业务技能完成特定工作。" }
};

function adminToolsetName(toolset) {
  return ADMIN_TOOLSET_CN[toolset?.name]?.name || "系统工具";
}

function adminToolsetDescription(toolset) {
  return ADMIN_TOOLSET_CN[toolset?.name]?.description || toolset?.description || "系统工具集。";
}

const filteredToolsets = computed(() => {
  const keyword = toolSearch.value.trim().toLowerCase();
  const items = availableToolsets.value || [];
  if (!keyword) return items;
  return items.filter((toolset) =>
    `${toolset.name} ${toolset.label || ""} ${toolset.description || ""} ${(toolset.tools || []).join(" ")}`
      .toLowerCase()
      .includes(keyword)
  );
});

const filteredMcpServers = computed(() => {
  const keyword = toolSearch.value.trim().toLowerCase();
  const items = availableMcpServers.value || [];
  if (!keyword) return items;
  return items.filter((server) =>
    `${server.name} ${server.url || ""} ${server.transport || ""}`.toLowerCase().includes(keyword)
  );
});

const ADMIN_PLUGIN_SUMMARIES = {
  "kb-search": {
    name: "知识库检索",
    description: "检索当前用户有权访问的公共及个人知识库，个人知识库按工号隔离。"
  },
  "business-systems": {
    name: "业务系统连接",
    description: "注册业务系统，自动发现并执行已验证的只读操作，支持数据查询与 Excel 导出。"
  }
};

function adminPluginSummary(plugin) {
  return ADMIN_PLUGIN_SUMMARIES[String(plugin?.key || plugin?.name || "").trim()] || null;
}

function adminPluginName(plugin) {
  return adminPluginSummary(plugin)?.name || localizedPluginName(plugin);
}

function adminPluginDescription(plugin) {
  return adminPluginSummary(plugin)?.description || localizedPluginDescription(plugin);
}

function adminPluginState(plugin) {
  if (plugin?.enabled) return { label: "已加载", tone: "success", available: true };
  const error = String(plugin?.error || "").trim().toLowerCase();
  const notEnabled = !error || [
    "disabled via config",
    "not enabled in config",
    "exclusive plugin"
  ].some((reason) => error.startsWith(reason));
  return notEnabled
    ? { label: "未启用", tone: "muted", available: false }
    : { label: "加载失败", tone: "danger", available: false };
}

const filteredPlugins = computed(() => {
  const keyword = toolSearch.value.trim().toLowerCase();
  const items = availablePlugins.value || [];
  if (!keyword) return items;
  return items.filter((plugin) =>
    `${plugin.name} ${plugin.key || ""} ${adminPluginName(plugin)} ${plugin.kind || ""} ${plugin.version || ""} ${plugin.description || ""} ${adminPluginDescription(plugin)} ${plugin.error || ""}`
      .toLowerCase()
      .includes(keyword)
  );
});

const databaseMcpServers = computed(() =>
  (availableMcpServers.value || []).filter((mcp) => mcp.managed_by === "database_profile")
);

const externalMcpServers = computed(() =>
  (availableMcpServers.value || []).filter((mcp) => mcp.managed_by !== "database_profile")
);

const databaseMcpRows = computed(() => {
  const profiles = databaseMcpServers.value;
  if (!profiles.length) return [];
  const enabledCount = profiles.filter((profile) => profile.enabled !== false).length;
  const profileNames = profiles.map((profile) => profile.profile_id || profile.name).join(" ");
  return [{
    key: "mcp-database",
    name: "数据库 MCP",
    sub: `${profiles.length} 个数据库连接`,
    type: "MCP",
    method: "STDIO",
    endpoint: `统一数据库连接服务，支持 MySQL、PostgreSQL、TimescaleDB、Oracle 和 SQLite；当前 ${enabledCount} 个连接已启用。`,
    status: enabledCount ? "已加载" : "未启用",
    tone: enabledCount ? "success" : "muted",
    available: enabledCount > 0,
    raw: { managed_by: "database_profile", deletable: false, profiles },
    source: "mcp",
    originLabel: "系统组件",
    manageLabel: "数据库管理",
    searchText: profileNames
  }];
});

const adminToolRows = computed(() => [
  ...(availableToolsets.value || []).map((toolset) => ({
    key: `system-${toolset.name}`,
    name: adminToolsetName(toolset),
    sub: toolset.name,
    type: "System",
    method: "Built-in",
    endpoint: adminToolsetDescription(toolset),
    status: toolset.enabled ? "已加载" : "未启用",
    tone: toolset.enabled ? "success" : "muted",
    available: !!toolset.enabled,
    raw: toolset,
    source: "system"
  })),
  ...databaseMcpRows.value,
  ...externalMcpServers.value.map((mcp) => ({
    key: `mcp-${mcp.name}`,
    name: mcp.name,
    sub: `${mcp.toolCount || 0} 个工具`,
    type: "MCP",
    method: mcp.transport === "stdio" ? "STDIO" : "URL",
    endpoint: mcp.transport === "stdio" ? (mcp.command_summary || "服务器隔离进程（stdio）") : (mcp.url || "未配置 URL"),
    status: mcp.status || (mcp.enabled === false ? "未启用" : "已加载"),
    tone: (mcp.status === "加载失败") ? "danger" : (mcp.enabled === false ? "muted" : "success"),
    available: mcp.enabled !== false && mcp.status !== "加载失败",
    raw: mcp,
    source: "mcp",
    originLabel: mcp.managed_by === "web_url" ? "外部服务" : (mcp.managed_by === "web_command" ? "隔离命令" : "运维配置"),
    manageLabel: isMcpDeletable(mcp) ? "可管理" : "只读"
  })),
  ...(availablePlugins.value || []).map((plugin) => {
    const state = adminPluginState(plugin);
    return {
      key: `plugin-${plugin.key || plugin.name}`,
      name: adminPluginName(plugin),
      sub: plugin.version ? `v${plugin.version}` : (plugin.kind || "plugin"),
      type: "插件",
      method: "运行时",
      endpoint: adminPluginDescription(plugin),
      status: state.label,
      tone: state.tone,
      available: state.available,
      raw: plugin,
      source: "plugin",
      originLabel: "HERMES_HOME/plugins",
      manageLabel: "只读",
      footerLabel: "运维部署"
    };
  })
]);

const filteredToolRows = computed(() => {
  const keyword = toolSearch.value.trim().toLowerCase();
  return adminToolRows.value.filter((row) => {
    if (toolTypeFilter.value !== "all" && row.source !== toolTypeFilter.value) return false;
    if (toolStatusFilter.value !== "all") {
      const active = row.available ?? row.status === "已加载";
      if (toolStatusFilter.value === "active" && !active) return false;
      if (toolStatusFilter.value === "inactive" && active) return false;
    }
    if (!keyword) return true;
    return `${row.name} ${row.sub} ${row.type} ${row.method} ${row.endpoint} ${row.status} ${row.searchText || ""}`.toLowerCase().includes(keyword);
  });
});
const toolTypeTabs = computed(() => [
  { key: "all", label: "全部工具", count: adminToolRows.value.length },
  { key: "system", label: "系统工具", count: adminToolRows.value.filter((item) => item.source === "system").length },
  { key: "mcp", label: "MCP 服务", count: adminToolRows.value.filter((item) => item.source === "mcp").length },
  { key: "plugin", label: "插件", count: adminToolRows.value.filter((item) => item.source === "plugin").length }
]);

const publishedKnowledgeCount = computed(() => knowledgeBases.value.filter((knowledgeBase) => knowledgeBase.enabled !== false).length);
const knowledgeDocumentTotal = computed(() => Object.values(kbStats.value || {}).reduce((sum, count) => sum + (Number(count) || 0), 0));
const knowledgeReadyCount = computed(() => knowledgeBases.value.filter((kb) => knowledgeVectorStatus(kb).key === "ready").length);
const knowledgeIndexingCount = computed(() => knowledgeBases.value.filter((kb) => knowledgeVectorStatus(kb).key === "indexing").length);
const knowledgeVectorSuccessRate = computed(() => knowledgeBases.value.length
  ? Math.round((knowledgeReadyCount.value / knowledgeBases.value.length) * 100)
  : 0);
const dashboardKpis = computed(() => [
  { label: "已配置 Agent", value: dashboardSummary.value?.agents?.configured ?? "—", delta: `角色 ${dashboardSummary.value?.agents?.experts ?? 0} · 角色团 ${dashboardSummary.value?.agents?.teams ?? 0}`, icon: "bot", tone: "blue" },
  { label: "可用技能数", value: dashboardSummary.value?.skills?.available ?? "—", delta: "服务端实际可加载", icon: "spark", tone: "teal" },
  { label: "已登记数据库", value: dashboardSummary.value?.databases?.registered ?? "—", delta: "仅表示已配置，不等于在线", icon: "database", tone: "blue" },
  { label: "知识库文档数", value: dashboardSummary.value ? formatCompact(dashboardSummary.value.knowledge?.documents || 0) : "—", delta: `来自 ${dashboardSummary.value?.knowledge?.bases ?? 0} 个知识库`, icon: "file", tone: "cyan" },
  { label: "可用工具数", value: dashboardSummary.value?.tools?.available ?? "—", delta: `${dashboardSummary.value?.tools?.toolsets ?? 0} 个已启用工具集`, icon: "clock", tone: "teal" },
  { label: "待处理反馈", value: dashboardSummary.value?.feedback?.pending ?? "—", delta: `新反馈 ${dashboardSummary.value?.feedback?.new ?? 0} · 处理中 ${dashboardSummary.value?.feedback?.processing ?? 0}`, icon: "message", tone: "danger" }
]);
const trendMax = computed(() => Math.max(...dashboardTrend.value.map((point) => Number(point.value ?? point) || 0), 1));
const modelShareTotal = computed(() => dashboardModelShare.value.reduce((sum, item) => sum + (Number(item.value) || 0), 0));
const modelShareGradient = computed(() => {
  if (!dashboardModelShare.value.length) return "#e6edf5";
  let cursor = 0;
  const palette = ["#0b4f82", "#087c72", "#326b9a", "#0b4650"];
  const stops = dashboardModelShare.value.map((item, index) => {
    const start = cursor;
    cursor += Number(item.value) || 0;
    return `${item.color || palette[index % palette.length]} ${start}% ${cursor}%`;
  });
  return `conic-gradient(${stops.join(", ")})`;
});
const activeTitle = computed(() => {
  if (activeTab.value === "overview") return "概览";
  if (activeTab.value === "monitoring") return "监控管理";
  if (activeTab.value === "brand") return "基础设置";
  if (activeTab.value === "models") return modelCategoryTabs.value.find((item) => item.key === modelCategory.value)?.label || "模型管理";
  if (activeTab.value === "skills") return "技能管理";
  if (activeTab.value === "tools") return "工具管理";
  if (activeTab.value === "experts") return "角色管理";
  if (activeTab.value === "teams") return "角色团";
  if (activeTab.value === "knowledge") return "知识库";
  if (activeTab.value === "databases") return "数据库管理";
  if (activeTab.value === "business") return "业务系统";
  if (activeTab.value === "users") return "用户管理";
  if (activeTab.value === "conversations") return conversationViewerUser.value
    ? `${conversationViewerUser.value.name}的会话`
    : "会话管理";
  if (activeTab.value === "feedback") return "意见反馈";
  return "概览";
});
const adminOpenTabs = ref([{ key: "overview", tab: "overview", label: "概览" }]);
const currentAdminPageKey = computed(() => activeTab.value === "models" ? `models:${modelCategory.value}` : activeTab.value);

function adminPageLabel(tab) {
  if (tab === "models") return modelCategoryTabs.value.find((item) => item.key === modelCategory.value)?.label || "模型管理";
  return tabs.find((item) => item.key === tab)?.label || "概览";
}

function rememberAdminPage(tab) {
  const key = tab === "models" ? `models:${modelCategory.value}` : tab;
  const item = { key, tab, category: tab === "models" ? modelCategory.value : "", label: adminPageLabel(tab) };
  if (!adminOpenTabs.value.some((openTab) => openTab.key === key)) adminOpenTabs.value.push(item);
}

function selectModelCategory(category) {
  const target = ADMIN_MODEL_PATHS[category] ? category : "chat";
  modelCategory.value = target;
  modelSubnavOpen.value = true;
  const path = ADMIN_MODEL_PATHS[target];
  if (normalizeAdminPath() !== path) window.history.pushState({ adminTab: "models", modelCategory: target }, "", path);
  activateAdminTab("models");
}

function openAdminPage(item) {
  if (item.tab === "models") selectModelCategory(item.category);
  else switchAdminTab(item.tab);
}

function closeAdminPage(item) {
  if (item.key === "overview") return;
  const index = adminOpenTabs.value.findIndex((openTab) => openTab.key === item.key);
  if (index < 0) return;
  const wasActive = currentAdminPageKey.value === item.key;
  adminOpenTabs.value.splice(index, 1);
  if (wasActive) openAdminPage(adminOpenTabs.value[Math.max(0, index - 1)] || adminOpenTabs.value[0]);
}

function formatCompact(value) {
  const number = Number(value) || 0;
  if (number >= 10000) return `${(number / 1000).toFixed(number >= 100000 ? 0 : 1)}k`;
  return String(number);
}

const collaborationNodes = computed(() => {
  const team = activeTeam.value;
  const members = team?.members?.length ? team.members : experts.value.slice(0, 4).map((expert) => expert.name);
  return members.slice(0, 5).map((name, index) => {
    const expert = teamMemberProfile(name);
    const status = expert.enabled === false ? "Standby" : (index === 2 ? "Alert" : "Active");
    return {
      ...expert,
      status,
      tone: status === "Alert" ? "danger" : status === "Standby" ? "muted" : "success",
      model: expert.model || expert.modelId || "Auto"
    };
  });
});

// 网页建技能(文本 SOP)表单形态:name/description/category/version + Markdown 正文。
function createEmptySkill() {
  return {
    name: "",
    displayName: "",
    description: "",
    category: "效率提升",
    version: "1.0.0",
    content: "",
    toolsets: [],
    databaseBindings: [],
    databaseScopes: []
  };
}

function createEmptyExpert() {
  return {
    name: "",
    role: "",
    category: "污水运营",
    description: "",
    rolePrompt: "", // ① 人设
    methodology: "", // ② 方法论 / SOP
    outputSchema: "", // 输出格式约束
    toolsets: [], // ③ 工具链/工具集（阶段2）
    skills: [], // ③ 技能（阶段B）
    knowledgeBases: [], // ④ RAG（阶段3）
    team: { leader: "", members: [] }, // ⑤ 专家团（阶段4）
    color: "teal",
    initials: "",
    tags: [],
    enabled: true,
    updatedAt: todayLabel(),
    source: "admin"
  };
}

function createEmptyKnowledgeBase() {
  return {
    name: "",
    description: "",
    category: "运行台账",
    owner: "后台管理员",
    documentCount: 0,
    scope: "面向污水运营、化验、维保和合规岗位可检索使用。",
    initials: "",
    color: "teal",
    enabled: true,
    uploadedFile: "",
    chunkSize: 500,
    chunkOverlap: 80,
    embeddingModel: "bge-m3",
    rerankModel: "bge-reranker-v2-m3",
    topK: 5,
    scoreThreshold: 0,
    updatedAt: todayLabel(),
    source: "admin"
  };
}

// 是否为网页建技能(可编辑/删除);系统/打包技能为只读。
function isWebManagedSkill(name) {
  return managedSkills.value.some((s) => sameName(s.name, name));
}

function cloneExpert(expert) {
  return {
    ...expert,
    initials: expert.initials || makeInitials(expert.name),
    tags: [...(expert.tags || [])]
  };
}

function cloneKnowledgeBase(knowledgeBase) {
  return { ...knowledgeBase, initials: knowledgeBase.initials || makeInitials(knowledgeBase.name) };
}

function sameName(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

function isManagedSkill(name) {
  return adminCatalog.value.skills.some((skill) => sameName(skill.name, name));
}

function isManagedExpert(name) {
  return adminCatalog.value.experts.some((expert) => sameName(expert.name, name));
}

function isManagedKnowledgeBase(name) {
  return adminCatalog.value.knowledgeBases.some((knowledgeBase) => sameName(knowledgeBase.name, name));
}

function saveCatalog(nextCatalog) {
  const normalized = normalizeCatalog({
    ...adminCatalog.value,
    ...nextCatalog,
    brand: nextCatalog.brand ?? adminCatalog.value.brand
  });
  adminCatalog.value = normalized; // 乐观更新:UI 立即生效
  catalogError.value = "";
  if (!adminId.value) {
    catalogError.value = "请先在右上角填写管理员工号，再保存（写入需管理员身份）";
    return normalized;
  }
  // 后端持久化(全局共享);失败给出提示但不回滚本地视图
  saveAdminCatalog(normalized, adminId.value).catch((e) => {
    catalogError.value = `保存到服务器失败：${String((e && e.message) || e)}`;
  });
  return normalized;
}

function pushLog(title, detail, metadata = {}) {
  const log = { title, detail, time: todayLabel(), ...metadata };
  publishLogs.value = [log, ...publishLogs.value].slice(0, 100);
  if (!adminId.value) return;
  createPublishLog(adminId.value, log)
    .then((res) => {
      if (Array.isArray(res.data)) publishLogs.value = res.data;
    })
    .catch((e) => {
      catalogError.value = `发布记录写入服务器失败：${String((e && e.message) || e)}`;
    });
}

function goToKnowledgeStep(step) {
  knowledgeCreateError.value = "";
  knowledgeCreateStep.value = step;
}

function configureKnowledgeModel(type) {
  closeEditorDialog();
  switchAdminTab("models");
  openModelCreator();
  modelForm.value.type = type;
  if (type === "embedding") modelForm.value.dim = 1024;
}

function saveBrandSettings() {
  const saved = normalizeBrandSettings({
    ...brandForm.value,
    updatedAt: todayLabel()
  });

  saveCatalog({ brand: saved });
  brandForm.value = { ...saved };
  brandNotice.value = "基础设置已保存，刷新前台端即可看到效果。";
  pushLog("基础设置已更新", `${saved.companyName} · ${saved.pageTitle}`);
}

function resetBrandSettings() {
  brandForm.value = { ...defaultBrandSettings, updatedAt: todayLabel() };
  brandNotice.value = "已恢复默认值，点击保存后生效。";
}

function clearBrandImage(field) {
  brandForm.value[field] = "";
  brandNotice.value = field === "logoDataUrl" ? "已清除侧栏 logo，点击保存后生效。" : "已清除网页图标，点击保存后生效。";
}

function activateAdminTab(tab) {
  activeTab.value = tab;
  activeEditorDialog.value = "";
  if (tab === "tools") refreshToolLists();
  if (tab === "models") refreshModelList();
  if (tab === "databases") refreshDbProfiles();
  if (tab === "feedback") refreshFeedbackList();
  if (tab === "users") refreshWebUsers();
  if (tab === "conversations") {
    if (conversationViewerUser.value) refreshOpenUserConversations(false);
    else refreshConversationUsers();
  }
  rememberAdminPage(tab);
}

function switchAdminTab(tab) {
  const targetTab = ADMIN_TAB_PATHS[tab] ? tab : "overview";
  const targetPath = targetTab === "models" ? ADMIN_MODEL_PATHS[modelCategory.value] : ADMIN_TAB_PATHS[targetTab];
  if (normalizeAdminPath() !== targetPath) {
    window.history.pushState({ adminTab: targetTab }, "", targetPath);
  }
  modelSubnavOpen.value = targetTab === "models";
  activateAdminTab(targetTab);
}

function toggleModelNav() {
  if (activeTab.value === "models") {
    modelSubnavOpen.value = !modelSubnavOpen.value;
    return;
  }
  modelSubnavOpen.value = true;
  switchAdminTab("models");
}

function syncAdminTabFromHistory() {
  const tab = adminTabFromLocation();
  if (tab === "models") modelCategory.value = modelCategoryFromLocation();
  modelSubnavOpen.value = tab === "models";
  activateAdminTab(tab);
}

function closeEditorDialog() {
  if (activeEditorDialog.value === "model") {
    modelFormOpen.value = false;
    modelEditingId.value = "";
    modelError.value = "";
  }
  if (activeEditorDialog.value === "database") {
    dbEditingId.value = "";
    dbError.value = "";
  }
  if (activeEditorDialog.value === "knowledgeFiles") {
    knowledgePreviewRequestId += 1;
    releaseKnowledgePreview();
    knowledgeDocSearch.value = "";
    selectedKnowledgeDocId.value = null;
  }
  activeEditorDialog.value = "";
  openKnowledgeMenuName.value = "";
}

async function onBrandImageUpload(event, field) {
  const [file] = Array.from(event.target.files || []);
  event.target.value = "";
  if (!file) return;

  try {
    const size = field === "faviconDataUrl" ? 32 : 96;
    brandForm.value[field] = await imageFileToDataUrl(file, size);
    brandNotice.value = `${file.name} 已载入，点击保存后生效。`;
  } catch (error) {
    brandNotice.value = error.message || "图片处理失败，请换一张较小的图片。";
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("无法读取图片文件。"));
    reader.readAsDataURL(file);
  });
}

function imageFileToDataUrl(file, targetSize) {
  return new Promise((resolve, reject) => {
    if (file.type === "image/svg+xml" && file.size <= 2800) {
      readFileAsDataUrl(file).then(resolve).catch(reject);
      return;
    }

    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(targetSize / image.width, targetSize / image.height, 1);
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      canvas.width = targetSize;
      canvas.height = targetSize;
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, targetSize, targetSize);
      context.drawImage(image, (targetSize - width) / 2, (targetSize - height) / 2, width, height);
      URL.revokeObjectURL(image.src);
      resolve(canvas.toDataURL("image/webp", 0.72));
    };
    image.onerror = () => reject(new Error("图片格式不支持，请上传 png、jpg、webp 或 svg。"));
    image.src = URL.createObjectURL(file);
  });
}

// ── 网页建"文本 SOP 技能"(写 ~/.hermes/skills/.../SKILL.md,经 /api/skills) ──
function resetSkillForm() {
  selectedSkillName.value = "";
  skillForm.value = createEmptySkill();
  const targetDomain = SKILL_MANAGEABLE_DOMAINS.includes(adminSkillDomainFilter.value)
    ? adminSkillDomainFilter.value
    : SKILL_DOMAIN_GENERAL;
  skillForm.value.category = skillCategoriesForDomain(targetDomain)[0] || "";
  webSkillError.value = "";
  skillVersions.value = [];
  activeSkillVersion.value = "";
  skillRollbackBusy.value = "";
  skillRollbackConfirmItem.value = null;
  skillRenameConfirm.value = null;
  skillNameConflict.value = "";
  selectedSkillVersionPreview.value = null;
}

function openSkillCreator() {
  resetSkillForm();
  activeEditorDialog.value = "skill";
}

// ── 分类管理(创建/改名/删除);弹窗共用,可从"新建技能"或技能列表打开 ──
const skillCatModalOpen = ref(false);
const skillCatNewName = ref("");
const skillCatError = ref("");
const skillCatRenaming = ref(""); // 正在改名的分类(""=无)
const skillCatRenameInput = ref("");
const skillCatBusy = ref(false); // 改名级联中
const catCreateReturnToSkill = ref(false); // 从"新建技能"打开:新建后回选到技能表单
const skillCatDomainCategories = computed(() => skillCategoriesForDomain(adminSkillDomainFilter.value));

function _validCatName(name) {
  return !!name && name.length <= 32 && !/[\\/]|\.\./.test(name) && name !== SYSTEM_SKILL_CATEGORY;
}
function countSkillsInCategory(cat) {
  return availableSkills.value.filter((skill) =>
    adminSkillDomain(skill) === adminSkillDomainFilter.value && adminSkillDisplayCat(skill) === cat
  ).length;
}
function openSkillCatManager(returnToSkill = false) {
  if (!SKILL_MANAGEABLE_DOMAINS.includes(adminSkillDomainFilter.value)) {
    adminSkillDomainFilter.value = SKILL_DOMAIN_GENERAL;
  }
  catCreateReturnToSkill.value = returnToSkill;
  skillCatNewName.value = "";
  skillCatError.value = "";
  skillCatRenaming.value = "";
  skillCatModalOpen.value = true;
}
function closeSkillCatManager() {
  skillCatModalOpen.value = false;
  skillCatRenaming.value = "";
}
// 分类下拉选到"＋创建新分类":还原下拉,打开分类管理弹窗(建好回选)。
function onSkillCategoryChange(event) {
  if (event.target.value !== "__create_new__") return;
  const targetDomain = SKILL_MANAGEABLE_DOMAINS.includes(adminSkillDomainFilter.value)
    ? adminSkillDomainFilter.value
    : SKILL_DOMAIN_GENERAL;
  skillForm.value.category = skillCategoriesForDomain(targetDomain)[0] || "";
  openSkillCatManager(true);
}
function addSkillCategory() {
  const name = String(skillCatNewName.value || "").trim();
  if (!_validCatName(name)) {
    skillCatError.value = "分类名非法：≤32 字、不能含 / \\ .. 或保留名。";
    return;
  }
  if (skillCategoryDomains.value[name]) {
    skillCatError.value = "该分类已存在。";
    return;
  }
  saveCatalog({
    skillCategories: managedSkillCategories.value.includes(name) ? managedSkillCategories.value : [...managedSkillCategories.value, name],
    skillCategoryDomains: { ...skillCategoryDomains.value, [name]: adminSkillDomainFilter.value }
  });
  pushLog("技能分类已新建", `${adminSkillDomainFilter.value} / ${name}`);
  skillCatError.value = "";
  skillCatNewName.value = "";
  if (catCreateReturnToSkill.value) {
    skillForm.value.category = name;
    closeSkillCatManager();
  }
}
function removeSkillCategory(cat) {
  const n = countSkillsInCategory(cat);
  if (n > 0) {
    skillCatError.value = `还有 ${n} 个技能在用「${cat}」，请先在技能列表里把它们改到别的分类再删除。`;
    return;
  }
  openDeleteConfirm({
    title: "删除技能分类",
    name: cat,
    detail: "删除后，该分类会从技能筛选和新增技能分类选项中移除。",
    action: async () => {
      const nextDomains = { ...skillCategoryDomains.value };
      delete nextDomains[cat];
      saveCatalog({
        skillCategories: managedSkillCategories.value.filter((c) => c !== cat),
        skillCategoryDomains: nextDomains
      });
      pushLog("技能分类已删除", `${adminSkillDomainFilter.value} / ${cat}`);
      skillCatError.value = "";
    }
  });
}
function startRenameCategory(cat) {
  skillCatRenaming.value = cat;
  skillCatRenameInput.value = cat;
  skillCatError.value = "";
}
// 改名只调整展示目录，并为该分类下的现有技能写入显式覆盖；不猜测或移动技能文件。
async function confirmRenameCategory(oldCat) {
  const newName = String(skillCatRenameInput.value || "").trim();
  if (!_validCatName(newName)) {
    skillCatError.value = "分类名非法：≤32 字、不能含 / \\ .. 或保留名。";
    return;
  }
  if (newName === oldCat) {
    skillCatRenaming.value = "";
    return;
  }
  if (skillCategoryDomains.value[newName]) {
    skillCatError.value = "已有同名分类。";
    return;
  }
  const affected = availableSkills.value.filter((skill) =>
    adminSkillDomain(skill) === adminSkillDomainFilter.value && adminSkillDisplayCat(skill) === oldCat
  );
  skillCatBusy.value = true;
  skillCatError.value = "";
  const nextDomains = { ...skillCategoryDomains.value };
  delete nextDomains[oldCat];
  nextDomains[newName] = adminSkillDomainFilter.value;
  const nextOverrides = { ...skillClassificationOverrides.value };
  for (const skill of affected) {
    nextOverrides[skill.name] = { domain: adminSkillDomainFilter.value, category: newName };
  }
  const nextCategories = managedSkillCategories.value.includes(oldCat)
    ? managedSkillCategories.value.map((category) => (category === oldCat ? newName : category))
    : [...managedSkillCategories.value, newName];
  saveCatalog({
    skillCategories: nextCategories,
    skillCategoryDomains: nextDomains,
    skillClassificationOverrides: nextOverrides
  });
  pushLog("技能分类已改名", `${adminSkillDomainFilter.value} / ${oldCat} → ${newName}`);
  skillCatRenaming.value = "";
  skillCatBusy.value = false;
}

// 编辑已有网页建技能:正文来自 managedSkills(/v1/skills 列表不含正文)。
async function loadSkillVersions(name) {
  skillVersionsLoading.value = true;
  try {
    const result = await fetchSkillVersions(adminId.value, name);
    skillVersions.value = result.versions;
    activeSkillVersion.value = result.activeVersion;
    selectedSkillVersionPreview.value = null;
  } catch (e) {
    webSkillError.value = String((e && e.message) || e);
  } finally {
    skillVersionsLoading.value = false;
  }
}

function toggleSkillToolset(name) {
  const current = Array.isArray(skillForm.value.toolsets) ? skillForm.value.toolsets : [];
  skillForm.value.toolsets = current.includes(name)
    ? current.filter((item) => item !== name)
    : [...current, name];
}

// 技能按 profile ID 引用数据库(勾选式,镜像 toggleSkillToolset/toggleExpertSkill)。
async function toggleSkillDatabase(id) {
  const arr = Array.isArray(skillForm.value.databaseBindings) ? skillForm.value.databaseBindings : [];
  if (arr.includes(id)) {
    skillForm.value.databaseBindings = arr.filter((x) => x !== id);
    skillForm.value.databaseScopes = (skillForm.value.databaseScopes || []).filter((scope) => scope.profile_id !== id);
    return;
  }
  skillForm.value.databaseBindings = [...arr, id];
  const profile = availableDbProfiles.value.find((item) => item.id === id);
  if (profile) await loadSkillDbSchema(profile);
}

async function loadSkillDbSchema(profile) {
  if (!profile || skillDbSchemas.value[profile.id] || skillDbLoading.value[profile.id]) return;
  skillDbLoading.value = { ...skillDbLoading.value, [profile.id]: true };
  skillDbErrors.value = { ...skillDbErrors.value, [profile.id]: "" };
  try {
    const result = await fetchDbProfileSchema(adminId.value, profile.id);
    skillDbSchemas.value = { ...skillDbSchemas.value, [profile.id]: Array.isArray(result.data) ? result.data : [] };
  } catch (error) {
    skillDbErrors.value = { ...skillDbErrors.value, [profile.id]: String(error?.message || error) };
  } finally {
    skillDbLoading.value = { ...skillDbLoading.value, [profile.id]: false };
  }
}

function skillTableKey(table) {
  return [table.database_name || "", table.schema_name || "", table.table_name || table.name || ""].join("\u0000");
}

function skillScopeForProfile(profileId) {
  return (skillForm.value.databaseScopes || []).find((scope) => scope.profile_id === profileId);
}

function isSkillTableSelected(profileId, table) {
  const key = skillTableKey(table);
  return (skillScopeForProfile(profileId)?.tables || []).some((item) =>
    [item.database || "", item.schema || "", item.table || ""].join("\u0000") === key
  );
}

function toggleSkillTable(profileId, table) {
  const scopes = [...(skillForm.value.databaseScopes || [])];
  const index = scopes.findIndex((scope) => scope.profile_id === profileId);
  const current = index >= 0 ? { ...scopes[index], tables: [...(scopes[index].tables || [])] } : { profile_id: profileId, tables: [] };
  const selected = isSkillTableSelected(profileId, table);
  const normalized = {
    database: String(table.database_name || ""),
    schema: String(table.schema_name || ""),
    table: String(table.table_name || table.name || "")
  };
  current.tables = selected
    ? current.tables.filter((item) => [item.database || "", item.schema || "", item.table || ""].join("\u0000") !== skillTableKey(table))
    : [...current.tables, normalized];
  if (index >= 0) scopes.splice(index, 1);
  if (current.tables.length) scopes.push(current);
  skillForm.value.databaseScopes = scopes;
}

function skillDbGroups(profileId) {
  const groups = new Map();
  for (const table of skillDbSchemas.value[profileId] || []) {
    const database = String(table.database_name || "");
    const schema = String(table.schema_name || "");
    const key = `${database}\u0000${schema}`;
    if (!groups.has(key)) groups.set(key, { key, database, schema, tables: [] });
    groups.get(key).tables.push(table);
  }
  return [...groups.values()];
}

function isSkillDbGroupSelected(profileId, group) {
  return group.tables.length > 0 && group.tables.every((table) => isSkillTableSelected(profileId, table));
}

function toggleSkillDbGroup(profileId, group) {
  const select = !isSkillDbGroupSelected(profileId, group);
  for (const table of group.tables) {
    if (isSkillTableSelected(profileId, table) !== select) toggleSkillTable(profileId, table);
  }
}

async function openSkillEditor(skill) {
  const full = managedSkills.value.find((s) => sameName(s.name, skill.name)) || skill;
  const displayCategory = adminSkillDisplayCat(full);
  selectedSkillName.value = full.name;
  skillForm.value = {
    name: full.name,
    displayName: full.display_name || full.name,
    description: full.description || "",
    category: skillCategoryDomains.value[displayCategory] ? displayCategory : (full.category || ""),
    version: full.version || "1.0.0",
    content: full.content || "",
    toolsets: Array.isArray(full.toolsets) ? [...full.toolsets] : [],
    databaseBindings: Array.isArray(full.database_bindings) ? [...full.database_bindings] : [],
    databaseScopes: Array.isArray(full.database_scopes) ? JSON.parse(JSON.stringify(full.database_scopes)) : []
  };
  webSkillError.value = "";
  activeEditorDialog.value = "skill";
  await refreshDbProfiles();
  await Promise.all(
    availableDbProfiles.value
      .filter((profile) => skillForm.value.databaseBindings.includes(profile.id))
      .map(loadSkillDbSchema)
  );
  await loadSkillVersions(full.name);
}

function formatSkillVersionTime(value) {
  if (!value) return "历史版本";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
  }).format(date);
}

function previewSkillVersion(item) {
  selectedSkillVersionPreview.value = item || null;
}

function skillScopeTableLabel(table) {
  return [table?.database, table?.schema, table?.table].map((part) => String(part || "").trim()).filter(Boolean).join(" / ") || "未命名表";
}

function skillVersionPreviewScopes(item) {
  const bindings = Array.isArray(item?.database_bindings) ? item.database_bindings : [];
  const scopes = Array.isArray(item?.database_scopes) ? item.database_scopes : [];
  return bindings.map((profileId) => {
    const scope = scopes.find((entry) => entry?.profile_id === profileId);
    return {
      profileId,
      tables: Array.isArray(scope?.tables) ? scope.tables : []
    };
  });
}

async function activateSkillVersion(item) {
  const version = String(item.version || "");
  if (!version || version === activeSkillVersion.value) return;
  skillRollbackConfirmItem.value = item;
}

function closeSkillRollbackConfirm() {
  if (skillRollbackBusy.value) return;
  skillRollbackConfirmItem.value = null;
}

async function confirmSkillRollback() {
  const item = skillRollbackConfirmItem.value;
  const version = String((item && item.version) || "");
  if (!version || version === activeSkillVersion.value) {
    skillRollbackConfirmItem.value = null;
    return;
  }
  skillRollbackBusy.value = version;
  webSkillError.value = "";
  try {
    await rollbackSkill(adminId.value, selectedSkillName.value, version);
    await refreshSkillLists();
    const current = managedSkills.value.find((skill) => sameName(skill.name, selectedSkillName.value));
    if (current) {
      skillForm.value = {
        name: current.name,
        displayName: current.display_name || current.name,
        description: current.description || "",
        category: current.category || "效率提升",
        version: current.version || version,
        content: current.content || "",
        toolsets: Array.isArray(current.toolsets) ? [...current.toolsets] : [],
        databaseBindings: Array.isArray(current.database_bindings) ? [...current.database_bindings] : [],
        databaseScopes: Array.isArray(current.database_scopes) ? JSON.parse(JSON.stringify(current.database_scopes)) : []
      };
    }
    await loadSkillVersions(selectedSkillName.value);
    pushLog("技能版本已回退", `${skillForm.value.displayName} → v${version}`, {
      resource_type: "skill",
      resource_id: selectedSkillName.value,
      display_name: skillForm.value.displayName
    });
    skillRollbackConfirmItem.value = null;
  } catch (e) {
    webSkillError.value = String((e && e.message) || e);
  } finally {
    skillRollbackBusy.value = "";
  }
}

function normalizeSkillDisplayName(value) {
  return String(value || "").normalize("NFKC").replace(/\s+/gu, " ").trim();
}

function validateSkillDisplayName(value) {
  const raw = String(value || "");
  if (/[\u0000-\u001f\u007f-\u009f]/u.test(raw)) return "技能名称不能包含换行、制表符或控制字符。";
  const normalized = normalizeSkillDisplayName(raw);
  if (Array.from(normalized).length < 1 || Array.from(normalized).length > 40) return "技能名称长度必须为 1–40 个字符。";
  if (!/^[A-Za-z0-9 \u3400-\u4dbf\u4e00-\u9fff\u{20000}-\u{2ebef}\u{30000}-\u{323af}()（）\-–—]+$/u.test(normalized)) {
    return "技能名称仅支持中英文、数字、空格、括号和常用连字符。";
  }
  return "";
}

function skillDisplayNameKey(value) {
  return normalizeSkillDisplayName(value).toLowerCase();
}

function findSkillDisplayNameConflict(displayName, internalName = "") {
  const target = skillDisplayNameKey(displayName);
  const candidates = [...availableSkills.value, ...managedSkills.value];
  return candidates.find((skill) => {
    if (String(skill?.name || "") === internalName) return false;
    return skillDisplayNameKey(adminSkillName(skill)) === target;
  });
}

function closeSkillNameConflict() {
  skillNameConflict.value = "";
}

function closeSkillRenameConfirm() {
  if (webSkillSaving.value) return;
  skillRenameConfirm.value = null;
}

async function persistSkill(request) {
  const {
    editing, display_name, description, category, version, content,
    toolsets, database_bindings, database_scopes, contentChanged, displayChanged
  } = request;
  webSkillSaving.value = true;
  try {
    let result;
    if (editing) {
      result = await updateSkill(adminId.value, selectedSkillName.value, {
        display_name, description, version, content, category, toolsets, database_bindings, database_scopes
      });
      if (displayChanged) publishLogs.value = await fetchPublishLogs();
      if (contentChanged) {
        pushLog("技能已发布新版本", `${display_name} v${version}`, {
          resource_type: "skill",
          resource_id: selectedSkillName.value,
          display_name
        });
      }
    } else {
      result = await createSkill(adminId.value, {
        display_name, description, category, version, content, toolsets, database_bindings, database_scopes
      });
      pushLog("技能已新建", display_name, {
        resource_type: "skill",
        resource_id: result.name,
        display_name
      });
    }
    const savedName = editing ? selectedSkillName.value : result.name;
    const selectedDomain = skillCategoryDomains.value[category];
    if (selectedDomain) {
      saveCatalog({
        skillCategories: managedSkillCategories.value.includes(category)
          ? managedSkillCategories.value
          : [...managedSkillCategories.value, category],
        skillClassificationOverrides: {
          ...skillClassificationOverrides.value,
          [savedName]: { domain: selectedDomain, category }
        }
      });
    }
    skillRenameConfirm.value = null;
    await refreshSkillLists();
    closeEditorDialog();
    return true;
  } catch (e) {
    if (e?.status === 409 && (e?.code === "display_name_exists" || e?.code === "exists")) {
      skillNameConflict.value = `技能名称“${display_name}”已存在，请更换。`;
    } else {
      webSkillError.value = String((e && e.message) || e);
    }
    return false;
  } finally {
    webSkillSaving.value = false;
  }
}

async function confirmSkillRename() {
  if (!skillRenameConfirm.value || webSkillSaving.value) return;
  await persistSkill(skillRenameConfirm.value.request);
}

async function saveSkill() {
  webSkillError.value = "";
  const display_name = normalizeSkillDisplayName(skillForm.value.displayName);
  const description = String(skillForm.value.description || "").trim();
  const category = String(skillForm.value.category || "").trim();
  const version = String(skillForm.value.version || "").trim();
  const content = String(skillForm.value.content || "").trim();
  const toolsets = Array.isArray(skillForm.value.toolsets) ? skillForm.value.toolsets : [];
  const database_bindings = Array.isArray(skillForm.value.databaseBindings) ? skillForm.value.databaseBindings : [];
  const database_scopes = Array.isArray(skillForm.value.databaseScopes) ? skillForm.value.databaseScopes : [];
  const editing = !!selectedSkillName.value;
  const displayNameError = validateSkillDisplayName(skillForm.value.displayName);
  if (displayNameError) {
    webSkillError.value = displayNameError;
    return;
  }
  skillForm.value.displayName = display_name;
  if (!description) {
    webSkillError.value = "请填写技能描述。";
    return;
  }
  const conflict = findSkillDisplayNameConflict(display_name, editing ? selectedSkillName.value : "");
  if (conflict) {
    skillNameConflict.value = `技能名称“${display_name}”已存在，请更换。`;
    return;
  }
  const unscopedConnection = database_bindings.find((profileId) =>
    !(database_scopes.find((scope) => scope.profile_id === profileId)?.tables || []).length
  );
  if (unscopedConnection) {
    webSkillError.value = "每个数据库连接至少选择一张允许读取的表。";
    return;
  }
  if (!content) {
    webSkillError.value = "请填写技能正文(SOP 指引)。";
    return;
  }
  const current = editing
    ? managedSkills.value.find((skill) => sameName(skill.name, selectedSkillName.value))
    : null;
  const contentChanged = !editing || !current || [
    [description, String(current.description || "").trim()],
    [category, String(current.category || "").trim()],
    [version, String(current.version || "").trim()],
    [content, String(current.content || "").trim()],
    [JSON.stringify(toolsets), JSON.stringify(current.toolsets || [])],
    [JSON.stringify(database_bindings), JSON.stringify(current.database_bindings || [])],
    [JSON.stringify(database_scopes), JSON.stringify(current.database_scopes || [])]
  ].some(([next, previous]) => next !== previous);
  const request = {
    editing, display_name, description, category, version, content,
    toolsets, database_bindings, database_scopes, contentChanged
  };
  const previousDisplayName = current ? String(current.display_name || current.name) : "";
  request.displayChanged = editing && display_name !== previousDisplayName;
  if (request.displayChanged) {
    skillRenameConfirm.value = {
      oldDisplayName: previousDisplayName,
      newDisplayName: display_name,
      request
    };
    return;
  }
  await persistSkill(request);
}

function removeSkill(skill) {
  openDeleteConfirm({
    title: "删除技能",
    name: skill.name,
    detail: "删除后将从服务器移除该技能文件，不可恢复。",
    action: async () => {
      await deleteSkill(adminId.value, skill.name);
      if (sameName(selectedSkillName.value, skill.name)) resetSkillForm();
      const displayName = adminSkillName(skill);
      pushLog("技能已删除", displayName, {
        resource_type: "skill",
        resource_id: skill.name,
        display_name: displayName
      });
      await refreshSkillLists();
    }
  });
}

function editKnowledgeBase(knowledgeBase) {
  selectedKnowledgeName.value = knowledgeBase.name;
  knowledgeForm.value = cloneKnowledgeBase(knowledgeBase);
}

function openKnowledgeEditor(knowledgeBase) {
  editKnowledgeBase(knowledgeBase);
  openKnowledgeMenuName.value = "";
  activeEditorDialog.value = "knowledgeSettings";
}

function resetKnowledgeForm() {
  selectedKnowledgeName.value = "";
  knowledgeForm.value = createEmptyKnowledgeBase();
}

function openKnowledgeCreator() {
  resetKnowledgeForm();
  openKnowledgeMenuName.value = "";
  knowledgeCreateStep.value = "upload";
  knowledgeUploadSource.value = "file";
  knowledgeCreateFiles.value = [];
  knowledgeCreateError.value = "";
  knowledgeCreateResult.value = null;
  knowledgeCreateBusy.value = false;
  activeEditorDialog.value = "knowledgeCreate";
}

function openBlankKnowledgeSettings() {
  resetKnowledgeForm();
  knowledgeForm.value = {
    ...knowledgeForm.value,
    name: "空知识库",
    description: "用于沉淀污水运营、化验、设备和环保合规相关资料。",
    initials: "知"
  };
  activeEditorDialog.value = "knowledgeSettings";
}

function persistKnowledgeBase() {
  const saved = normalizeKnowledgeBase({
    ...knowledgeForm.value,
    initials: knowledgeForm.value.initials || makeInitials(knowledgeForm.value.name),
    updatedAt: todayLabel(),
    source: "admin"
  });
  if (!saved) return null;

  const nextKnowledgeBases = adminCatalog.value.knowledgeBases.filter(
    (knowledgeBase) =>
      !sameName(knowledgeBase.name, selectedKnowledgeName.value) && !sameName(knowledgeBase.name, saved.name)
  );

  saveCatalog({
    knowledgeBases: [saved, ...nextKnowledgeBases]
  });
  selectedKnowledgeName.value = saved.name;
  knowledgeForm.value = cloneKnowledgeBase(saved);
  return saved;
}

function saveKnowledgeBase() {
  const wasEditing = Boolean(selectedKnowledgeName.value);
  const saved = persistKnowledgeBase();
  if (!saved) return;

  pushLog(wasEditing ? "知识库设置已保存" : "知识库已发布", `${saved.name} · ${saved.documentCount} 份资料`);
  closeEditorDialog();
}

// 新建知识库:先建目录卡片(kb_name),再把选中的文件真正上传入库(解析→切块→建索引+向量)。
async function createKnowledgeFromUpload() {
  if (!knowledgeForm.value.name.trim()) return;
  if (knowledgeCreateFiles.value.length && !adminId.value) {
    knowledgeCreateError.value = "未登录管理员工号，无法上传文档。";
    return;
  }
  knowledgeCreateError.value = "";
  knowledgeCreateBusy.value = true;
  try {
    const saved = persistKnowledgeBase(); // 建/更新目录卡片
    if (!saved) {
      knowledgeCreateBusy.value = false;
      return;
    }
    const uploaded = [];
    const failed = [];
    for (const file of knowledgeCreateFiles.value) {
      try {
        const result = await uploadKbDocument(adminId.value, saved.name, file, saved);
        uploaded.push({ file: file.name, ...result });
      } catch (error) {
        failed.push({ file, message: String(error?.message || error) });
      }
    }
    knowledgeCreateResult.value = {
      files: uploaded,
      chunks: uploaded.reduce((sum, item) => sum + (Number(item.chunks) || 0), 0)
    };
    kbStats.value = await fetchKbStats();
    knowledgeForm.value.documentCount = (knowledgeForm.value.documentCount || 0) + uploaded.length;
    knowledgeForm.value.uploadedFile = failed.map(({ file }) => `${file.name} · ${formatFileSize(file.size)}`).join("；");
    persistKnowledgeBase();
    if (failed.length) {
      knowledgeCreateFiles.value = failed.map(({ file }) => file);
      knowledgeCreateError.value = `${uploaded.length} 个文件已入库，${failed.length} 个失败：${failed.map(({ file, message }) => `${file.name}（${message}）`).join("；")}`;
      return;
    }
    knowledgeCreateFiles.value = [];
    const chunks = knowledgeCreateResult.value.chunks;
    pushLog("知识库已创建", `${saved.name} · ${uploaded.length} 个文件、${chunks} 个分段已入库`);
    knowledgeCreateStep.value = "success";
  } catch (err) {
    knowledgeCreateError.value = `创建/上传失败：${String((err && err.message) || err)}`;
  } finally {
    knowledgeCreateBusy.value = false;
  }
}

function openKnowledgeMenu(knowledgeBase) {
  openKnowledgeMenuName.value = sameName(openKnowledgeMenuName.value, knowledgeBase.name) ? "" : knowledgeBase.name;
}

function openKnowledgeFiles(knowledgeBase) {
  selectedKnowledgeName.value = knowledgeBase.name;
  openKnowledgeMenuName.value = "";
  activeEditorDialog.value = "knowledgeFiles";
  loadKnowledgeDocs(knowledgeBase.name); // 拉真实入库文档
}

function toggleKnowledgeBase(knowledgeBase) {
  const updated = normalizeKnowledgeBase({
    ...knowledgeBase,
    enabled: knowledgeBase.enabled === false,
    updatedAt: todayLabel(),
    source: "admin"
  });
  const nextKnowledgeBases = adminCatalog.value.knowledgeBases.filter((item) => !sameName(item.name, knowledgeBase.name));

  saveCatalog({
    knowledgeBases: [updated, ...nextKnowledgeBases]
  });
  pushLog(updated.enabled ? "知识库已启用" : "知识库已停用", updated.name);
}

// 删除知识库:先弹站内确认,确认后清服务器文档/索引并移除目录定义。
function removeKnowledgeBase(knowledgeBase) {
  openKnowledgeMenuName.value = "";
  if (!adminId.value) {
    window.alert("未登录管理员工号，无法删除。");
    return;
  }
  knowledgeDeleteError.value = "";
  knowledgeDeleteTarget.value = knowledgeBase;
}

function closeKnowledgeDeleteConfirm() {
  if (!knowledgeDeleteBusy.value) knowledgeDeleteTarget.value = null;
}

async function confirmRemoveKnowledgeBase() {
  const target = knowledgeDeleteTarget.value;
  if (!target || knowledgeDeleteBusy.value) return;
  const name = target.name;
  knowledgeDeleteBusy.value = true;
  try {
    await purgeKb(adminId.value, name); // 清服务器内容
  } catch (err) {
    knowledgeDeleteError.value = `删除失败：${String((err && err.message) || err)}`;
    knowledgeDeleteBusy.value = false;
    return;
  }
  const nextKnowledgeBases = adminCatalog.value.knowledgeBases.filter((item) => !sameName(item.name, name));
  saveCatalog({ knowledgeBases: nextKnowledgeBases }); // 移除目录定义(乐观更新 + 持久化)
  if (sameName(selectedKnowledgeName.value, name)) resetKnowledgeForm();
  try {
    kbStats.value = await fetchKbStats();
  } catch (_) { /* 统计刷新失败不影响删除结果 */ }
  pushLog("知识库已删除", `${name}（含服务器文档/向量）`);
  knowledgeDeleteTarget.value = null;
  knowledgeDeleteBusy.value = false;
}

function applyKnowledgeFiles(files) {
  const [firstFile] = files;
  if (!firstFile) return;
  const name = firstFile.name.replace(/\.[^.]+$/, "");
  knowledgeForm.value = {
    ...knowledgeForm.value,
    name: knowledgeForm.value.name || name,
    initials: knowledgeForm.value.initials || makeInitials(name),
    description: knowledgeForm.value.description || `用于检索和回答与“${name}”相关的问题。`,
    uploadedFile: files.map((file) => `${file.name} · ${formatFileSize(file.size)}`).join("；"),
    documentCount: knowledgeForm.value.documentCount || 0,
    updatedAt: todayLabel()
  };
}

function addKnowledgeFiles(files) {
  const next = [...knowledgeCreateFiles.value];
  const seen = new Set(next.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
  for (const file of files) {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!seen.has(key)) {
      seen.add(key);
      next.push(file);
    }
  }
  knowledgeCreateFiles.value = next;
  applyKnowledgeFiles(next);
}

function removeKnowledgeCreateFile(file) {
  knowledgeCreateFiles.value = knowledgeCreateFiles.value.filter((item) => item !== file);
  if (knowledgeCreateFiles.value.length) {
    applyKnowledgeFiles(knowledgeCreateFiles.value);
  } else {
    knowledgeForm.value.uploadedFile = "";
  }
}

function onKnowledgeUpload(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;

  addKnowledgeFiles(files);
  knowledgeCreateError.value = "";
  event.target.value = "";
}

function onKnowledgeDrop(event) {
  const files = Array.from(event.dataTransfer?.files || []);
  if (!files.length) return;

  addKnowledgeFiles(files);
  knowledgeCreateError.value = "";
}

function editExpert(expert) {
  selectedExpertName.value = expert.name;
  expertForm.value = cloneExpert(expert);
}

function openExpertEditor(expert) {
  editExpert(expert);
  activeEditorDialog.value = "expert";
}

function resetExpertForm() {
  selectedExpertName.value = "";
  expertForm.value = createEmptyExpert();
}

function openExpertCreator() {
  resetExpertForm();
  activeEditorDialog.value = "expert";
}

function saveExpert() {
  const saved = normalizeExpert({
    ...expertForm.value,
    initials: expertForm.value.initials || makeInitials(expertForm.value.name),
    tags: expertForm.value.tags?.length ? expertForm.value.tags : [expertForm.value.category, expertForm.value.role],
    updatedAt: todayLabel(),
    source: "admin"
  });
  if (!saved) return;

  const nextExperts = adminCatalog.value.experts.filter(
    (expert) => !sameName(expert.name, selectedExpertName.value) && !sameName(expert.name, saved.name)
  );

  saveCatalog({
    skills: adminCatalog.value.skills,
    experts: [saved, ...nextExperts]
  });
  selectedExpertName.value = saved.name;
  expertForm.value = cloneExpert(saved);
  pushLog("角色已发布", `${saved.name} · ${saved.role}`);
  closeEditorDialog();
}

function toggleExpert(expert) {
  const updated = normalizeExpert({
    ...expert,
    enabled: expert.enabled === false,
    updatedAt: todayLabel(),
    source: "admin"
  });
  const nextExperts = adminCatalog.value.experts.filter((item) => !sameName(item.name, expert.name));

  saveCatalog({
    skills: adminCatalog.value.skills,
    experts: [updated, ...nextExperts]
  });
  pushLog(updated.enabled ? "角色已启用" : "角色已停用", updated.name);
}

function removeExpert(expert) {
  const wasManaged = isManagedExpert(expert.name);
  openDeleteConfirm({
    title: wasManaged ? "删除角色" : "还原角色",
    name: expert.name,
    detail: wasManaged
      ? "删除后，前台将无法再召唤该角色；已保存的历史对话不会被删除。"
      : "该操作会移除后台覆盖配置，使角色回到系统默认状态。",
    confirmText: wasManaged ? "确认删除" : "确认还原",
    busyText: wasManaged ? "删除中…" : "还原中…",
    action: async () => {
      const nextExperts = adminCatalog.value.experts.filter((item) => !sameName(item.name, expert.name));
      saveCatalog({
        skills: adminCatalog.value.skills,
        experts: nextExperts
      });
      if (sameName(selectedExpertName.value, expert.name)) resetExpertForm();
      pushLog(wasManaged ? "角色已删除" : "角色已还原", expert.name);
    }
  });
}

function updateExpertTags(value) {
  expertForm.value.tags = value
    .split(/[，,]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function formatFileSize(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function iconPath(name) {
  const paths = {
    box: ["M4 7l8-4 8 4-8 4-8-4Z", "M4 7v10l8 4 8-4V7", "M12 11v10"],
    user: ["M20 21a8 8 0 0 0-16 0", "M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z"],
    clock: ["M12 6v6l4 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"],
    search: ["m21 21-4.4-4.4", "M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4Z"],
    plus: ["M12 5v14", "M5 12h14"],
    upload: ["M12 15V3", "M7 8l5-5 5 5", "M5 21h14"],
    download: ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"],
    save: ["M5 4h12l2 2v14H5V4Z", "M8 4v6h8", "M8 20v-6h8v6"],
    edit: ["M4 20l4-1 11-11-3-3L5 16l-1 4Z"],
    trash: ["M4 7h16", "M10 11v6", "M14 11v6", "M6 7l1 14h10l1-14", "M9 7V4h6v3"],
    power: ["M12 3v8", "M6.3 6.8a8 8 0 1 0 11.4 0"],
    palette: ["M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h3a6 6 0 0 0 0-12h-3Z", "M7 10h.01M9 6h.01M15 6h.01"],
    database: ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z", "M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6", "M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"],
    close: ["M6 6l12 12", "M18 6 6 18"],
    more: ["M12 5h.01M12 12h.01M12 19h.01"],
    file: ["M6 2h9l5 5v15H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z", "M14 2v6h6"],
    bot: ["M12 8V4", "M7 12h10v6H7z", "M9 14h.01M15 14h.01", "M5 15H3M21 15h-2"],
    tag: ["M20 13 13 20 4 11V4h7l9 9Z", "M7.5 7.5h.01"],
    folder: ["M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"],
    globe: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M3 12h18", "M12 3c2.4 2.5 3.6 5.5 3.6 9S14.4 18.5 12 21M12 3C9.6 5.5 8.4 8.5 8.4 12S9.6 18.5 12 21"],
    refresh: ["M21 12a9 9 0 0 1-15.5 6.2L3 16", "M3 16v5h5", "M3 12A9 9 0 0 1 18.5 5.8L21 8", "M21 8V3h-5"],
    arrowRight: ["M5 12h14", "m13 6 6 6-6 6"],
    spark: ["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"],
    chart: ["M4 20V10", "M10 20V4", "M16 20v-7", "M22 20H2"],
    alert: ["M12 3 2.8 20h18.4L12 3Z", "M12 9v5", "M12 18h.01"],
    check: ["M5 12l4 4 10-10"],
    message: ["M4 5h16v12H8l-4 4V5Z", "M8 9h8M8 13h5"]
  };
  return paths[name] || paths.box;
}
</script>

<template>
  <div v-if="!adminId" class="login-screen">
    <form class="login-card" @submit.prevent="doAdminLogin">
      <img class="login-logo" :src="adminCatalog.brand.logoDataUrl || workbuddyMark" alt="" />
      <h1>{{ adminCatalog.brand.companyName || 'TL-Agent' }} 管理后台</h1>
      <p class="login-sub">请输入管理员工号和密码登录</p>
      <label class="login-field">
        <span>管理员工号</span>
        <input v-model="adminLoginInput" type="text" placeholder="如 admin" autocomplete="username" />
      </label>
      <label class="login-field">
        <span>密码</span>
        <input v-model="adminPasswordInput" type="password" placeholder="请输入密码" autocomplete="current-password" />
      </label>
      <p v-if="adminLoginError" class="login-error">{{ adminLoginError }}</p>
      <button class="login-button" type="submit">登 录</button>
      <p class="login-hint">账号需在服务端管理员白名单内方可保存修改</p>
    </form>
  </div>

  <div v-else class="admin-shell">
    <aside class="admin-sidebar">
      <div class="admin-brand">
        <span><img :src="adminCatalog.brand.logoDataUrl || workbuddyMark" alt="" /></span>
        <div>
          <strong>TL-Agent 管理平台</strong>
          <em>智能体运营控制台</em>
        </div>
      </div>

      <nav class="admin-nav" aria-label="后台导航">
        <template v-for="tab in tabs" :key="tab.key">
          <button type="button" :class="{ active: activeTab === tab.key }" @click="tab.key === 'models' ? toggleModelNav() : switchAdminTab(tab.key)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(tab.icon)" :key="path" :d="path" /></svg>
            {{ tab.label }}
            <span v-if="tab.key === 'models'" class="admin-nav-caret">⌄</span>
          </button>
          <div v-if="tab.key === 'models' && activeTab === 'models' && modelSubnavOpen" class="admin-model-subnav" aria-label="模型管理子菜单">
            <button v-for="category in modelCategoryTabs" :key="category.key" type="button" :class="{ active: modelCategory === category.key }" @click="selectModelCategory(category.key)">
              <i aria-hidden="true"></i><span>{{ category.label }}</span><small>{{ category.count }}</small>
            </button>
          </div>
        </template>
      </nav>
    </aside>

    <main class="admin-main">
      <header class="admin-topbar admin-global-topbar">
        <span class="admin-current-title"><em>控制台</em><b>/</b>{{ activeTitle }}</span>
        <label class="admin-topbar-search" aria-label="全局搜索">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
          <input v-model="adminGlobalSearch" type="search" :placeholder="'搜索' + activeTitle" />
        </label>
        <div class="admin-topbar-right">
          <span class="admin-id-badge">管理员：{{ adminId }}</span>
          <button class="admin-logout-btn" type="button" @click="adminLogout">退出</button>
        </div>
      </header>
      <nav class="admin-page-tabs" aria-label="已打开页面">
        <button v-for="item in adminOpenTabs" :key="item.key" type="button" :class="{ active: currentAdminPageKey === item.key }" @click="openAdminPage(item)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(item.tab === 'overview' ? 'spark' : item.tab === 'models' ? 'bot' : (tabs.find((tab) => tab.key === item.tab)?.icon || 'file'))" :key="path" :d="path" /></svg>
          <span>{{ item.label }}</span>
          <i v-if="item.key !== 'overview'" role="button" aria-label="关闭页面" @click.stop="closeAdminPage(item)">×</i>
        </button>
      </nav>
      <p v-if="catalogError && !(activeTab === 'skills' && skillListError)" class="admin-catalog-error" role="alert">{{ catalogError }}</p>

      <section v-if="activeTab === 'overview'" class="admin-overview-page">
        <section class="admin-overview-metrics" aria-label="发布概览">
          <article v-for="kpi in dashboardKpis" :key="kpi.label" :class="[`tone-${kpi.tone}`]">
            <div class="admin-kpi-heading">
              <span>{{ kpi.label }}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath(kpi.icon)" :key="path" :d="path" /></svg>
            </div>
            <strong>{{ kpi.value }}</strong>
            <em>{{ kpi.delta }}</em>
          </article>
        </section>

        <section class="admin-dashboard-primary">
          <article class="admin-overview-panel admin-trend-panel">
            <header>
              <div><h2>Agent 调用趋势</h2><small>真实运行记录</small></div>
              <div class="admin-range-tabs">
                <button v-for="range in ['24h', '7d', '30d']" :key="range" type="button" :class="{ active: dashboardRange === range }" @click="setDashboardRange(range)">{{ range }}</button>
              </div>
            </header>
            <div class="admin-trend-chart" aria-label="Agent 调用趋势柱状图">
              <i v-for="(point, index) in dashboardTrend" :key="index" :style="{ height: `${((Number(point.value ?? point) || 0) / trendMax) * 88}%` }"><span>{{ point.label || '' }}</span></i>
              <p v-if="!dashboardTrend.length" class="admin-dashboard-empty">暂无运行记录</p>
            </div>
          </article>

          <article class="admin-overview-panel admin-model-share-panel">
            <header>
              <div><h2>模型调用占比</h2><small>近 30 天真实调用</small></div>
            </header>
            <div class="admin-model-donut" :style="{ background: modelShareGradient }"><span><strong>{{ Math.round(modelShareTotal) }}%</strong><small>Total</small></span></div>
            <ul class="admin-model-legend">
              <li v-for="item in dashboardModelShare" :key="item.label"><i :style="{ background: item.color }"></i><span>{{ item.label }}</span><strong>{{ item.value }}%</strong></li>
              <li v-if="!dashboardModelShare.length" class="admin-dashboard-empty">暂无模型调用</li>
            </ul>
          </article>
        </section>

        <section class="admin-dashboard-secondary">
          <article class="admin-overview-panel admin-kb-rate-panel">
            <header><div><h2>知识库命中率</h2><small>近 30 天真实检索</small></div></header>
            <div class="admin-kb-rate-list">
              <div v-for="item in dashboardKnowledgeRates" :key="item.label"><p><span>{{ item.label }}</span><strong>{{ item.value }}%</strong></p><i><b :style="{ width: `${item.value}%` }"></b></i></div>
              <p v-if="!dashboardKnowledgeRates.length" class="admin-dashboard-empty">暂无知识库检索记录</p>
            </div>
          </article>
          <article class="admin-overview-panel admin-overview-log-panel">
            <header>
              <h2>最近操作记录</h2>
              <button type="button" @click="overviewSearch = ''">共 {{ filteredPublishLogs.length }} 条</button>
            </header>
            <div class="admin-overview-log-list">
              <div class="admin-log-table-head"><span>时间</span><span>操作/事件</span><span>详情</span><span>状态</span></div>
              <p v-for="log in filteredPublishLogs.slice(0, 5)" :key="`${log.title}-${log.time}`">
                <time>{{ log.time }}</time>
                <strong>{{ log.title }}</strong>
                <span>{{ log.detail }}</span>
                <em>已完成</em>
              </p>
              <p v-if="!filteredPublishLogs.length" class="admin-overview-empty-log">
                <strong>{{ publishLogs.length ? "没有匹配的操作记录" : "暂无发布记录" }}</strong>
                <span>{{ publishLogs.length ? "清空搜索可恢复全部记录。" : "后续保存技能、角色、知识库等操作会自动写入服务器记录。" }}</span>
                <time>—</time>
              </p>
            </div>
          </article>
        </section>
      </section>

      <MonitoringAdmin v-else-if="activeTab === 'monitoring'" :admin-id="adminId" />

      <section v-else-if="activeTab === 'brand'" class="admin-brand-workarea">
        <header class="admin-base-header">
          <div class="admin-base-actions">
            <button class="admin-base-reset" type="button" @click="resetBrandSettings">恢复默认</button>
            <button class="admin-base-save" type="submit" form="admin-base-settings-form">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('save')" :key="path" :d="path" /></svg>
              保存配置
            </button>
          </div>
        </header>

        <form id="admin-base-settings-form" class="admin-base-grid" @submit.prevent="saveBrandSettings">
          <section v-show="brandCardMatches('company')" class="admin-base-card">
            <header>
              <span class="admin-base-card-index">01</span>
              <div><h2>公司 / 系统名称</h2><p>用于后台品牌标题和系统主要识别。</p></div>
            </header>
            <label class="admin-base-field">
              <span>系统名称</span>
              <input v-model="brandForm.companyName" type="text" maxlength="28" required />
              <small>最多 28 个字符，保存后同步到后台品牌位置。</small>
            </label>
            <div class="admin-base-brand-row">
              <div class="admin-base-logo-preview">
                <img v-if="brandForm.logoDataUrl" :src="brandForm.logoDataUrl" alt="" />
                <span v-else>{{ makeInitials(brandForm.companyName, '水') }}</span>
              </div>
              <div class="admin-base-upload-copy">
                <strong>侧栏 Logo</strong>
                <p>用于后台侧栏和系统品牌标识。</p>
                <div class="admin-base-upload-actions">
                  <label>
                    上传 Logo
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" @change="onBrandImageUpload($event, 'logoDataUrl')" />
                  </label>
                  <button type="button" @click="clearBrandImage('logoDataUrl')">清除</button>
                </div>
              </div>
            </div>
            <div class="admin-base-preview"><span>实时预览</span><strong>{{ brandForm.companyName || '未命名系统' }}</strong></div>
          </section>

          <section v-show="brandCardMatches('browser')" class="admin-base-card">
            <header>
              <span class="admin-base-card-index">02</span>
              <div><h2>浏览器标题</h2><p>设置浏览器标签页和窗口中显示的名称。</p></div>
            </header>
            <label class="admin-base-field">
              <span>页面标题</span>
              <input v-model="brandForm.pageTitle" type="text" maxlength="48" required />
              <small>最多 48 个字符，建议保持精简，便于在标签页中识别。</small>
            </label>
            <div class="admin-base-brand-row">
              <div class="admin-base-favicon-preview">
                <img v-if="brandForm.faviconDataUrl || brandForm.logoDataUrl" :src="brandForm.faviconDataUrl || brandForm.logoDataUrl" alt="" />
                <span v-else>{{ makeInitials(brandForm.companyName, '水') }}</span>
              </div>
              <div class="admin-base-upload-copy">
                <strong>网页 Logo / Favicon</strong>
                <p>用于浏览器标签页左侧图标。</p>
                <div class="admin-base-upload-actions">
                  <label>
                    上传图标
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" @change="onBrandImageUpload($event, 'faviconDataUrl')" />
                  </label>
                  <button type="button" @click="clearBrandImage('faviconDataUrl')">清除</button>
                </div>
              </div>
            </div>
            <div class="admin-base-browser-preview">
              <i></i><i></i><i></i>
              <span class="admin-base-tab-icon">
                <img v-if="brandForm.faviconDataUrl || brandForm.logoDataUrl" :src="brandForm.faviconDataUrl || brandForm.logoDataUrl" alt="" />
                <b v-else>{{ makeInitials(brandForm.companyName, '水') }}</b>
              </span>
              <strong>{{ brandForm.pageTitle || '未命名页面' }}</strong><span>×</span>
            </div>
          </section>
        </form>

        <footer class="admin-base-footer">
          <p v-if="brandNotice" class="admin-brand-notice">{{ brandNotice }}</p>
          <span>上次更新：{{ adminCatalog.brand.updatedAt || "未保存" }}</span>
        </footer>
      </section>

      <section v-else-if="activeTab === 'models'" class="admin-page admin-model-management-page" :class="{ 'admin-editor-active': activeEditorDialog === 'model' }">
        <section v-if="activeEditorDialog !== 'model'" class="admin-filter-bar">
          <label class="admin-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
            <input v-model="modelSearch" type="search" placeholder="按模型名称搜索..." />
          </label>
          <select v-model="modelVendorFilter">
            <option value="all">全部供应商</option>
            <option v-for="vendor in modelVendorOptions" :key="vendor" :value="vendor.toLowerCase()">{{ vendor }}</option>
          </select>
          <select v-model="modelStatusFilter">
            <option value="all">状态：全部</option>
            <option value="enabled">已启用</option>
            <option value="disabled">已停用</option>
          </select>
          <button class="admin-primary-button admin-add-icon-button" type="button" aria-label="新增模型" title="新增模型" @click="openModelCreator">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>
          </button>
        </section>

        <p v-if="modelError" class="admin-catalog-error">{{ modelError }}</p>
        <div v-if="activeEditorDialog === 'model'" id="admin-inline-editor-host" class="admin-inline-editor-host"></div>
        <section v-else class="admin-table-card">
          <table class="admin-data-table">
            <thead>
              <tr>
                <th>模型名称</th>
                <th>供应商</th>
                <th>模型类型</th>
                <th>上下文长度</th>
                <th>调用地址</th>
                <th>状态</th>
                <th class="align-right">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="model in paginatedModels" :key="model.id">
                <td>
                  <div class="admin-model-title-row">
                    <strong>{{ model.name || model.id }}</strong>
                    <span v-if="model.is_default" class="admin-model-default-badge">默认</span>
                  </div>
                  <small>{{ model.model || model.id }}</small>
                </td>
                <td>{{ model.provider || "Gateway" }}</td>
                <td><span class="admin-tag">{{ modelTypeLabel(model.type) }}</span></td>
                <td>{{ model.type === 'embedding' ? (model.dim ? model.dim + ' 维' : '—') : (model.context_length ? model.context_length + 'k' : '—') }}</td>
                <td class="admin-url-cell">{{ modelEndpoint(model) }}</td>
                <td>
                  <button
                    class="admin-model-status-toggle"
                    :class="{ active: model.enabled !== false }"
                    type="button"
                    role="switch"
                    :aria-checked="model.enabled !== false"
                    :aria-label="`${model.name || model.id}状态`"
                    :disabled="model.id === 'auto' || model.is_default"
                    :title="model.is_default ? '请先指定新的默认模型' : ''"
                    @click="toggleModelEnabled(model)"
                  ><i></i><span>{{ model.enabled === false ? '已停用' : '已启用' }}</span></button>
                </td>
                <td>
                  <div class="admin-action-group">
                    <button
                      v-if="model.id !== 'auto' && (model.type || 'chat') === 'chat'"
                      class="admin-model-default-action"
                      type="button"
                      :class="{ active: model.is_default }"
                      :disabled="model.is_default || model.enabled === false || Boolean(modelDefaultSavingId)"
                      :title="model.is_default ? '当前默认模型' : (model.enabled === false ? '请先启用模型' : '设为默认模型')"
                      :aria-label="model.is_default ? `${model.name || model.id} 是当前默认模型` : `将 ${model.name || model.id} 设为默认模型`"
                      @click="setDefaultModel(model)"
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('check')" :key="path" :d="path" /></svg>
                    </button>
                    <button v-if="model.id !== 'auto'" type="button" title="编辑" @click="openModelEditor(model)">✎</button>
                    <button v-if="model.id !== 'auto'" type="button" :disabled="model.is_default" :title="model.is_default ? '请先指定新的默认模型' : '删除'" @click="removeModel(model)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
                  </div>
                </td>
              </tr>
              <tr v-if="!filteredModels.length"><td colspan="7" class="admin-empty-cell">没有匹配的模型。</td></tr>
            </tbody>
          </table>
          <footer class="admin-table-footer">
            <span>当前显示 {{ modelVisibleStart }}-{{ modelVisibleEnd }} / {{ filteredModels.length }} 条，该分类共 {{ currentModelCategoryCount }} 条</span>
            <div>
              <button type="button" :disabled="currentModelPage <= 1" @click="setModelPage(currentModelPage - 1)">上一页</button>
              <button class="active" type="button">{{ currentModelPage }} / {{ modelPageCount }}</button>
              <button type="button" :disabled="currentModelPage >= modelPageCount" @click="setModelPage(currentModelPage + 1)">下一页</button>
            </div>
          </footer>
        </section>
      </section>

      <section
        v-else-if="activeTab === 'databases'"
        class="admin-page admin-database-page"
        :class="{
          'admin-editor-active': activeEditorDialog === 'database',
          'admin-database-page-has-error': Boolean(dbError) && activeEditorDialog !== 'database',
        }"
      >
        <section v-if="activeEditorDialog !== 'database'" class="admin-filter-bar admin-database-filter-bar">
          <label class="admin-database-select"><span>类型：</span><select v-model="dbTypeFilter">
            <option value="all">全部类型</option>
            <option value="mysql">MySQL</option>
            <option value="postgres">PostgreSQL</option>
            <option value="sqlite">SQLite</option>
            <option value="oracle">Oracle</option>
            <option value="timescaledb">TimescaleDB</option>
          </select></label>
          <label class="admin-database-select"><span>状态：</span><select v-model="dbStatusFilter">
            <option value="all">全部状态</option>
            <option value="configured">已配置</option>
            <option value="warning">需要处理</option>
          </select></label>
          <label class="admin-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
            <input v-model="dbSearch" type="search" placeholder="按连接名称、ID 或地址搜索..." />
          </label>
          <div class="admin-inline-filter-actions">
            <button class="admin-secondary-button" type="button" @click="refreshDbProfiles">↻ 刷新</button>
            <button class="admin-primary-button" type="button" @click="openDbCreator"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>新增</button>
          </div>
        </section>

        <p v-if="dbError" class="admin-catalog-error" role="alert">{{ dbError }}</p>
        <div v-if="activeEditorDialog === 'database'" id="admin-inline-editor-host" class="admin-inline-editor-host"></div>
        <section v-else class="admin-table-card">
          <table class="admin-data-table">
            <thead>
              <tr>
                <th>数据库类型</th>
                <th>连接名称</th>
                <th>地址</th>
                <th>端口</th>
                <th>状态</th>
                <th>最后更新</th>
                <th class="align-right">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="db in paginatedDbProfiles" :key="db.id">
                <td><div class="admin-db-type-cell"><span class="admin-db-chip" :class="`type-${db.type}`">{{ dbTypeLabel(db.type).slice(0, 2).toUpperCase() }}</span><strong>{{ dbTypeLabel(db.type) }}</strong></div></td>
                <td><strong>{{ db.label || db.id }}</strong><small>{{ db.id }}</small></td>
                <td>{{ db.type === "sqlite" ? db.database_path : db.host }}</td>
                <td>{{ db.port || "—" }}</td>
                <td><span class="admin-status-badge" :class="'is-' + dbProfileStatus(db).tone">{{ dbProfileStatus(db).label }}</span></td>
                <td>{{ db.updated_at || db.updatedAt || "—" }}</td>
                <td>
                  <div class="admin-action-group">
                    <button class="admin-db-test-button" type="button" title="读取并查看数据库表结构" @click="viewDbSchema(db)">查看数据库表</button>
                    <button type="button" title="编辑" @click="openDbEditor(db)">✎</button>
                    <button type="button" title="删除" @click="removeDbProfile(db)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
                  </div>
                </td>
              </tr>
              <tr v-if="!filteredDbProfiles.length"><td colspan="7" class="admin-empty-cell">没有匹配的数据库连接。</td></tr>
            </tbody>
          </table>
          <footer class="admin-table-footer">
            <span>当前显示 {{ dbVisibleStart }}-{{ dbVisibleEnd }} / {{ filteredDbProfiles.length }} 条，共 {{ availableDbProfiles.length }} 个数据库连接</span>
            <div>
              <button type="button" :disabled="currentDbPage <= 1" @click="setDbPage(currentDbPage - 1)">上一页</button>
              <button class="active" type="button">{{ currentDbPage }} / {{ dbPageCount }}</button>
              <button type="button" :disabled="currentDbPage >= dbPageCount" @click="setDbPage(currentDbPage + 1)">下一页</button>
            </div>
          </footer>
        </section>
      </section>

      <BusinessSystemsAdmin v-else-if="activeTab === 'business'" :admin-id="adminId" />

      <section v-else-if="activeTab === 'skills'" class="admin-page admin-skills-page" :class="{ 'admin-editor-active': activeEditorDialog === 'skill' }">
        <section v-if="activeEditorDialog !== 'skill'" class="admin-skill-classification">
          <nav class="admin-tab-strip admin-skill-domain-tabs" aria-label="技能领域">
            <button v-for="domain in adminSkillDomainTabs" :key="domain" type="button" :class="{ active: adminSkillDomainFilter === domain }" @click="adminSkillDomainFilter = domain">
              {{ domain === '全部领域' ? '平台全部' : domain }}
              <span>{{ countSkillsInDomain(domain) }}</span>
            </button>
          </nav>
          <nav v-if="adminSkillCategoryTabs.length > 1" class="admin-tab-strip admin-skill-category-tabs" aria-label="技能场景分类">
            <button v-for="category in adminSkillCategoryTabs" :key="category" type="button" :class="{ active: adminSkillCategory === category }" @click="adminSkillCategory = category">
              {{ category === '全部' ? '全部分类' : category }}
              <span v-if="category !== '全部'">{{ countSkillsInDisplayCategory(category) }}</span>
            </button>
          </nav>
        </section>

        <section v-if="activeEditorDialog !== 'skill'" class="admin-filter-bar">
          <div
            v-if="adminSkillDomainFilter === SKILL_DOMAIN_USER"
            class="admin-user-workflow-filters"
            @keyup.enter="applyAdminUserWorkflowFilters"
          >
            <label>
              <span>用户名称</span>
              <input v-model="adminUserWorkflowName" type="search" placeholder="请输入用户名称" autocomplete="off" />
            </label>
            <label>
              <span>登录工号</span>
              <input v-model="adminUserWorkflowEmployee" type="search" placeholder="请输入登录工号" autocomplete="off" />
            </label>
            <button class="admin-secondary-button" type="button" @click="resetAdminUserWorkflowFilters">重置</button>
          </div>
          <template v-else>
            <label class="admin-search-field">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
              <input v-model="skillSearch" type="search" placeholder="搜索技能名称、ID、标签或描述..." />
            </label>
            <select v-model="skillStatusFilter" aria-label="技能来源">
              <option value="all">全部来源</option>
              <option value="managed">后台自建</option>
              <option value="system">平台预置</option>
            </select>
          </template>
          <span class="admin-skill-result-count" aria-live="polite">{{ adminSkillResultCount }} 个结果</span>
          <div v-if="adminSkillDomainFilter !== SKILL_DOMAIN_USER" class="admin-inline-filter-actions">
            <button
              class="admin-secondary-button"
              type="button"
              :title="SKILL_MANAGEABLE_DOMAINS.includes(adminSkillDomainFilter) ? `管理${adminSkillDomainFilter}的二级分类` : '管理通用能力的二级分类'"
              @click="openSkillCatManager(false)"
            ><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('tag')" :key="path" :d="path" /></svg>分类</button>
            <button class="admin-primary-button" type="button" @click="openSkillCreator"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>新增</button>
          </div>
        </section>

        <p v-if="webSkillError" class="admin-catalog-error">{{ webSkillError }}</p>
        <div v-if="activeEditorDialog === 'skill'" id="admin-inline-editor-host" class="admin-inline-editor-host"></div>
        <section v-else-if="adminSkillDomainFilter === SKILL_DOMAIN_USER && adminUserWorkflowLoading && !adminUserWorkflows.length" class="admin-skill-state" aria-live="polite">
          <span class="admin-skill-state-spinner" aria-hidden="true"></span>
          <strong>正在加载用户自建技能</strong>
          <p>正在按用户和个人分类读取业务工作流。</p>
        </section>
        <section v-else-if="adminSkillDomainFilter === SKILL_DOMAIN_USER && adminUserWorkflowError && !adminUserWorkflows.length" class="admin-skill-state admin-skill-state--error" role="alert">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('alert')" :key="path" :d="path" /></svg>
          <strong>用户自建技能加载失败</strong>
          <p>{{ adminUserWorkflowError }}</p>
          <button class="admin-secondary-button" type="button" :disabled="adminUserWorkflowLoading" @click="refreshAdminUserWorkflows">重试</button>
        </section>
        <section v-else-if="adminSkillDomainFilter !== SKILL_DOMAIN_USER && skillListLoading && !availableSkills.length" class="admin-skill-state" aria-live="polite">
          <span class="admin-skill-state-spinner" aria-hidden="true"></span>
          <strong>正在加载技能目录</strong>
          <p>正在同步平台预置与后台自建技能。</p>
        </section>
        <section v-else-if="adminSkillDomainFilter !== SKILL_DOMAIN_USER && skillListError && !availableSkills.length" class="admin-skill-state admin-skill-state--error" role="alert">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('alert')" :key="path" :d="path" /></svg>
          <strong>技能目录加载失败</strong>
          <p>{{ skillListError.replace('技能列表加载失败：', '') }}</p>
          <button class="admin-secondary-button" type="button" :disabled="skillListLoading" @click="refreshSkillLists">重新加载</button>
        </section>
        <section v-else class="admin-skill-list-region">
          <div v-if="adminSkillDomainFilter === SKILL_DOMAIN_USER && adminUserWorkflowError" class="admin-skill-list-alert" role="alert">
            <span>刷新失败，当前展示上次成功加载的数据。</span>
            <button type="button" :disabled="adminUserWorkflowLoading" @click="refreshAdminUserWorkflows">重试</button>
          </div>
          <div v-else-if="adminSkillDomainFilter !== SKILL_DOMAIN_USER && skillListError" class="admin-skill-list-alert" role="alert">
            <span>刷新失败，当前展示上次成功加载的数据。</span>
            <button type="button" :disabled="skillListLoading" @click="refreshSkillLists">重试</button>
          </div>
          <div v-if="filteredSkills.length" class="admin-skill-card-grid">
          <article v-for="skill in filteredSkills" :key="`${skill.owner_employee_id || 'platform'}:${skill.name}`" class="admin-skill-modern-card" :class="{ managed: isWebManagedSkill(skill.name), 'user-owned': skill.source === 'business_workflow' }">
            <header>
              <span class="admin-skill-modern-icon" :class="adminSkillColor(skill)">{{ adminSkillName(skill).slice(0, 1) }}</span>
              <div class="admin-skill-modern-title">
                <h2>{{ adminSkillName(skill) }}</h2>
                <code>{{ skill.name }}</code>
              </div>
              <span class="admin-skill-source" :class="{ managed: isWebManagedSkill(skill.name), 'user-owned': skill.source === 'business_workflow' }">{{ skill.source === 'business_workflow' ? '用户自建' : (isWebManagedSkill(skill.name) ? '后台自建' : '平台预置') }}</span>
            </header>
            <p>{{ adminSkillDescription(skill) }}</p>
            <div class="admin-skill-modern-tags">
              <span class="admin-skill-domain-chip">{{ adminSkillDomain(skill) }}</span>
              <span>{{ adminSkillDisplayCat(skill) }}</span>
              <span v-for="tag in adminSkillTags(skill).slice(0, 2)" :key="`${skill.name}-${tag}`">{{ tag }}</span>
              <span v-if="adminSkillTags(skill).length > 2" :title="adminSkillTags(skill).slice(2).join('、')">+{{ adminSkillTags(skill).length - 2 }}</span>
            </div>
            <footer>
              <span v-if="skill.source === 'business_workflow'" class="admin-skill-version" :title="`${skill.owner_name} · ${skill.owner_employee_id}`">{{ skill.owner_name }} · {{ skill.owner_employee_id }} · {{ String(skill.updated_at || skill.created_at || '').slice(0, 10) || '时间未记录' }}</span>
              <span v-else class="admin-skill-version">{{ skill.version ? `版本 v${skill.version}` : '版本未标注' }}</span>
              <div v-if="isWebManagedSkill(skill.name)" class="admin-skill-card-actions">
                <button type="button" title="编辑技能" :aria-label="`编辑技能：${adminSkillName(skill)}`" @click="openSkillEditor(skill)"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('edit')" :key="path" :d="path" /></svg></button>
                <button type="button" title="删除技能" :aria-label="`删除技能：${adminSkillName(skill)}`" @click="removeSkill(skill)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
              </div>
              <span v-else class="admin-skill-readonly">{{ skill.source === 'business_workflow' ? '用户只读' : '平台只读' }}</span>
            </footer>
          </article>
          </div>
          <nav v-if="adminSkillDomainFilter === SKILL_DOMAIN_USER && filteredSkills.length" class="admin-user-workflow-pagination" aria-label="用户自建技能分页">
            <button type="button" :disabled="adminUserWorkflowPage <= 1 || adminUserWorkflowLoading" @click="setAdminUserWorkflowPage(adminUserWorkflowPage - 1)">上一页</button>
            <span>第 {{ adminUserWorkflowPage }} / {{ adminUserWorkflowPageCount }} 页</span>
            <button type="button" :disabled="adminUserWorkflowPage >= adminUserWorkflowPageCount || adminUserWorkflowLoading" @click="setAdminUserWorkflowPage(adminUserWorkflowPage + 1)">下一页</button>
          </nav>
          <div v-if="!filteredSkills.length" class="admin-skill-state admin-skill-state--empty">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
            <strong>没有匹配的技能</strong>
            <p>调整搜索词、领域、分类或来源后再试。</p>
            <button class="admin-secondary-button" type="button" @click="adminSkillDomainFilter === SKILL_DOMAIN_USER ? resetAdminUserWorkflowFilters() : resetSkillFilters()">清除筛选</button>
          </div>
        </section>
      </section>

      <section v-else-if="activeTab === 'tools'" class="admin-page admin-tools-page admin-tools-card-page">
        <Teleport to="body">
          <div v-if="toolAddMode" class="admin-modal-backdrop admin-tool-add-backdrop" @click.self="closeToolAdd">
            <section v-if="toolAddMode === 'choice'" class="admin-modal-panel admin-tool-add-dialog" role="dialog" aria-modal="true" aria-labelledby="tool-add-title">
              <header>
                <div><h2 id="tool-add-title">新增工具</h2><p>选择接入方式，操作会在当前页面弹窗内完成。</p></div>
                <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeToolAdd">×</button>
              </header>
              <nav class="admin-editor-directory" aria-label="新增工具目录"><button type="button" class="active">选择接入方式</button></nav>
              <div class="admin-tool-add-choices">
                <button type="button" @click="openMcpCreator"><strong>接入 URL 型 MCP</strong><span>管理员可新增非代码 MCP 服务。</span></button>
                <button type="button" @click="openCommandMcpCreator"><strong>导入命令型 MCP</strong><span>粘贴标准 mcpServers JSON，在隔离环境中运行。</span></button>
                <button type="button" @click="doReloadPlugins"><strong>重扫服务器插件</strong><span>插件代码需先由运维放到服务器。</span></button>
              </div>
              <footer><button class="admin-secondary-button" type="button" @click="closeToolAdd">取消</button></footer>
            </section>
            <form v-else-if="toolAddMode === 'mcp'" class="admin-modal-panel admin-tool-add-dialog" role="dialog" aria-modal="true" aria-labelledby="tool-mcp-title" @submit.prevent="submitMcp">
              <header>
                <div><h2 id="tool-mcp-title">接入 MCP 服务</h2><p>登记服务地址和可选鉴权信息。</p></div>
                <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeToolAdd">×</button>
              </header>
              <nav class="admin-editor-directory" aria-label="MCP 配置目录">
                <button type="button" @click="scrollEditorSection('tool-mcp-basic')">基础信息</button>
                <button type="button" @click="scrollEditorSection('tool-mcp-auth')">鉴权信息</button>
              </nav>
              <div id="tool-mcp-basic" class="admin-field-grid admin-editor-anchor">
                <label class="admin-field"><span>MCP 名称</span><input v-model="mcpForm.name" type="text" placeholder="如 plant-data-mcp" maxlength="48" /></label>
                <label class="admin-field"><span>服务地址</span><input v-model="mcpForm.url" type="text" placeholder="https://host/mcp" /></label>
              </div>
              <label id="tool-mcp-auth" class="admin-field admin-editor-anchor"><span>Authorization（可选）</span><input v-model="mcpForm.auth" type="text" placeholder="Bearer ..." /></label>
              <p v-if="mcpAddError || pluginReloadMsg" class="admin-field-hint">{{ mcpAddError || pluginReloadMsg }}</p>
              <footer>
                <button class="admin-secondary-button" type="button" @click="closeToolAdd">取消</button>
                <button class="admin-primary-button" type="submit" :disabled="mcpAdding">{{ mcpAdding ? "接入中…" : "接入 MCP" }}</button>
              </footer>
            </form>
            <form v-else class="admin-modal-panel admin-tool-add-dialog admin-command-mcp-dialog" role="dialog" aria-modal="true" aria-labelledby="tool-command-mcp-title" @submit.prevent="submitCommandMcps">
              <header>
                <div><h2 id="tool-command-mcp-title">导入命令型 MCP</h2><p>服务器会固定依赖版本、隔离执行并逐项处理。</p></div>
                <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeToolAdd">×</button>
              </header>
              <nav class="admin-editor-directory" aria-label="命令 MCP 导入步骤">
                <button type="button" :class="{ active: !mcpCommandPreview.length }">1 粘贴配置</button>
                <button type="button" :class="{ active: !!mcpCommandPreview.length }" :disabled="!mcpCommandPreview.length">2 确认风险</button>
              </nav>
              <label class="admin-field">
                <span>mcpServers JSON</span>
                <textarea v-model="mcpCommandJson" rows="9" spellcheck="false" placeholder='{"mcpServers":{"12306-mcp":{"command":"npx","args":["-y","12306-mcp"]}}}'></textarea>
              </label>
              <div class="admin-command-mcp-actions">
                <button class="admin-secondary-button" type="button" :disabled="mcpCommandPreviewing || mcpCommandImporting" @click="previewMcpCommandJson">{{ mcpCommandPreviewing ? "解析中…" : "解析并预览" }}</button>
                <span>环境变量值不会回显；未指定的 npm 版本会在此步固定。</span>
              </div>
              <div v-if="mcpCommandParseErrors.length" class="admin-command-mcp-errors">
                <p v-for="error in mcpCommandParseErrors" :key="`${error.name}-${error.code}`"><strong>{{ error.name || "未命名条目" }}</strong>{{ error.message }}</p>
              </div>
              <section v-for="item in mcpCommandPreview" :key="item.name" class="admin-command-mcp-item">
                <header>
                  <div><strong>{{ item.name }}</strong><span>{{ item.operation === "update" ? "更新现有 MCP" : "新建 MCP" }}</span></div>
                  <code>{{ item.resolved_version ? `${item.package}@${item.resolved_version}` : [item.command, ...(item.args || [])].join(" ") }}</code>
                </header>
                <p v-for="warning in item.warnings" :key="warning" class="admin-command-mcp-warning">{{ warning }}</p>
                <dl>
                  <dt>环境变量</dt><dd>{{ item.env_keys?.length ? item.env_keys.join("、") : "无" }}</dd>
                  <dt>工作目录</dt><dd><code>{{ item.cwd || "/" }}</code></dd>
                </dl>
                <div v-if="item.requested_paths?.length" class="admin-command-mcp-paths">
                  <strong>检测到文件路径，逐项决定权限</strong>
                  <label v-for="path in item.requested_paths" :key="path">
                    <code>{{ path }}</code>
                    <select v-model="mcpCommandConfirmations[item.name].pathModes[path]">
                      <option value="deny">不授权</option>
                      <option value="ro">只读</option>
                      <option value="rw">读写</option>
                    </select>
                  </label>
                  <label v-if="Object.values(mcpCommandConfirmations[item.name].pathModes).includes('rw')" class="admin-check-row">
                    <input v-model="mcpCommandConfirmations[item.name].acceptWriteRisk" type="checkbox" />
                    <span>确认该路径允许第三方代码写入</span>
                  </label>
                </div>
                <label class="admin-field"><span>输入 MCP 名称确认</span><input v-model="mcpCommandConfirmations[item.name].typedName" type="text" :placeholder="item.name" autocomplete="off" /></label>
                <label class="admin-check-row"><input v-model="mcpCommandConfirmations[item.name].acceptRisk" type="checkbox" /><span>确认第三方命令将在受限网络与文件权限下执行</span></label>
                <p v-if="item.blocked_reason" class="admin-catalog-error">{{ item.blocked_reason }}</p>
              </section>
              <label v-if="mcpCommandPreview.length" class="admin-field"><span>管理员密码</span><input v-model="mcpCommandPassword" type="password" autocomplete="current-password" /></label>
              <div v-if="mcpCommandResults.length" class="admin-command-mcp-results">
                <p v-for="result in mcpCommandResults" :key="`${result.name}-${result.code || 'ok'}`" :class="{ success: result.ok }"><strong>{{ result.name }}</strong>{{ result.ok ? `已${result.operation === 'update' ? '更新' : '导入'}，发现 ${result.tools_total || 0} 个工具` : result.message }}</p>
              </div>
              <p v-if="mcpAddError" class="admin-catalog-error">{{ mcpAddError }}</p>
              <footer>
                <button class="admin-secondary-button" type="button" @click="closeToolAdd">取消</button>
                <button class="admin-primary-button" type="submit" :disabled="!mcpCommandPreview.length || mcpCommandImporting">{{ mcpCommandImporting ? "验证并导入中…" : "确认并导入" }}</button>
              </footer>
            </form>
          </div>
        </Teleport>

        <nav class="admin-tab-strip admin-tools-type-tabs" aria-label="工具类型">
          <button
            v-for="item in toolTypeTabs"
            :key="item.key"
            type="button"
            :class="{ active: toolTypeFilter === item.key }"
            @click="toolTypeFilter = item.key"
          >
            {{ item.label }} <span>{{ item.count }}</span>
          </button>
        </nav>

        <section class="admin-filter-bar">
          <label class="admin-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
            <input v-model="toolSearch" type="search" placeholder="搜索工具名称、标识或调用地址..." />
          </label>
          <select v-model="toolStatusFilter">
            <option value="all">全部状态</option>
            <option value="active">已启用</option>
            <option value="inactive">停用 / 待命</option>
          </select>
          <div class="admin-inline-filter-actions">
            <button class="admin-secondary-button" type="button" @click="doReloadPlugins">↻ 重载插件</button>
            <button class="admin-primary-button" type="button" @click="openToolAdd"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>新增</button>
          </div>
        </section>

        <section v-if="mcpAccessRequests.length" class="admin-command-mcp-access-band">
          <header><strong>待处理文件权限</strong><span>{{ mcpAccessRequests.length }} 项</span></header>
          <button v-for="request in mcpAccessRequests" :key="`${request.name}-${request.path}`" type="button" @click="openMcpAccessConfirm(request)">
            <span><strong>{{ request.name }}</strong><code>{{ request.path }}</code></span><em>审核</em>
          </button>
        </section>

        <section class="admin-tool-card-grid">
          <article v-for="tool in filteredToolRows" :key="tool.key" class="admin-tool-modern-card" :class="tool.source">
            <header>
              <span class="admin-tool-modern-icon">{{ String(tool.name || tool.type).slice(0, 1) }}</span>
              <div class="admin-tool-modern-title">
                <h2>{{ tool.name }}</h2>
                <code>{{ tool.sub }}</code>
              </div>
              <span class="admin-status-badge" :class="'is-' + tool.tone">{{ tool.status }}</span>
            </header>
            <p>{{ tool.endpoint }}</p>
            <div class="admin-tool-modern-meta">
              <span>{{ tool.type }}</span>
              <span>{{ tool.method }}</span>
              <span>{{ tool.originLabel || (tool.source === 'system' ? '系统内置' : tool.source === 'mcp' ? '外部服务' : '运行时插件') }}</span>
            </div>
            <footer>
              <span>{{ tool.manageLabel || (tool.source === 'mcp' && isMcpDeletable(tool.raw) ? '可管理' : '只读') }}</span>
              <div class="admin-skill-card-actions">
                <button v-if="tool.source === 'mcp' && isMcpDeletable(tool.raw)" type="button" title="删除 MCP" @click="openMcpDeleteConfirm(tool.raw)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
                <span v-else class="admin-skill-readonly">{{ tool.footerLabel || "Core" }}</span>
              </div>
            </footer>
          </article>
          <p v-if="!filteredToolRows.length" class="admin-skill-empty">没有匹配的工具。</p>
        </section>
      </section>

      <section v-else-if="activeTab === 'experts'" class="admin-page admin-experts-page" :class="{ 'admin-editor-active': activeEditorDialog === 'expert' }">
        <section v-if="activeEditorDialog !== 'expert'" class="admin-tab-strip">
          <button v-for="cat in adminExpertCategoryTabs" :key="cat" type="button" :class="{ active: adminExpertCategory === cat }" @click="adminExpertCategory = cat">
            {{ cat }} <span>{{ countExpertsInCategory(cat) }}</span>
          </button>
        </section>
        <section v-if="activeEditorDialog !== 'expert'" class="admin-filter-bar">
          <label class="admin-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
            <input v-model="expertSearch" type="search" placeholder="搜索角色名称、职能或标签" />
          </label>
          <div class="admin-inline-filter-actions">
            <button class="admin-primary-button" type="button" @click="openExpertCreator"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>新增</button>
          </div>
        </section>

        <div v-if="activeEditorDialog === 'expert'" id="admin-inline-editor-host" class="admin-inline-editor-host"></div>
        <section v-else class="admin-expert-card-grid">
          <article v-for="expert in filteredExperts" :key="expert.name" class="admin-expert-modern-card">
            <header>
              <span class="admin-expert-avatar" :class="expert.color">{{ expert.initials }}</span>
              <div>
                <h2>{{ expert.name }}</h2>
                <p>{{ expert.role }}</p>
              </div>
              <span class="admin-status-badge" :class="expert.enabled === false ? 'is-muted' : 'is-success'">{{ expert.enabled === false ? "Disabled" : "Active" }}</span>
            </header>
            <p>{{ expert.description }}</p>
            <div class="admin-chip-row">
              <span v-for="tag in expert.tags.slice(0, 4)" :key="expert.name + '-' + tag">{{ tag }}</span>
            </div>
            <footer>
              <small>{{ expert.category }} · {{ expert.model || expert.modelId || "Auto" }} · {{ expert.updatedAt }}</small>
              <div class="admin-action-group">
                <button type="button" title="编辑" @click="openExpertEditor(expert)">✎</button>
                <button type="button" :title="expert.enabled === false ? '启用角色' : '停用角色'" @click="toggleExpert(expert)">⏻</button>
                <button type="button" title="删除" @click="removeExpert(expert)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
              </div>
            </footer>
          </article>
        </section>
      </section>

      <section v-else-if="activeTab === 'teams'" class="admin-page admin-team-page admin-team-flow-page" :class="{ 'admin-editor-active': activeEditorDialog === 'team' }">
        <div v-if="activeEditorDialog === 'team'" id="admin-inline-editor-host" class="admin-inline-editor-host"></div>
        <section v-else class="admin-team-layout">
          <div class="admin-agent-map">
            <header class="admin-team-canvas-header">
              <div>
                <span>当前角色团</span>
                <h2>{{ activeTeam?.name || "尚未选择角色团" }}</h2>
                <p>{{ activeTeam?.description || "请从右侧选择或创建角色团。" }}</p>
              </div>
              <span v-if="activeTeam" class="admin-team-member-count">{{ collaborationNodes.length }} 位角色 · 顺序执行</span>
            </header>
            <svg v-if="collaborationNodes.length > 1" class="admin-team-flow-lines" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <marker id="team-flow-arrow" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto">
                  <path d="M0,0 L9,4.5 L0,9 Z" />
                </marker>
              </defs>
              <path v-if="collaborationNodes.length > 1" d="M285 165 L390 165" />
              <path v-if="collaborationNodes.length > 2" d="M610 165 L715 165" />
              <path v-if="collaborationNodes.length > 3" d="M825 245 C825 315 770 330 690 365" />
              <path v-if="collaborationNodes.length > 4" d="M555 445 L445 445" />
            </svg>
            <article v-for="(node, index) in collaborationNodes" :key="node.name" class="admin-agent-node" :class="'node-' + index">
              <header>
                <span class="admin-node-icon" :class="node.color">{{ node.initials }}</span>
                <span class="admin-team-step">步骤 {{ index + 1 }}</span>
              </header>
              <h2>{{ node.name }}</h2>
              <p>{{ node.role }}</p>
              <footer><span>模型</span><strong>{{ node.model }}</strong></footer>
            </article>
            <p v-if="!collaborationNodes.length" class="admin-empty-cell">还没有可视化成员，请先创建角色或角色团。</p>
          </div>

          <aside class="admin-team-list-panel">
            <header>
              <div>
                <h2>选择角色团</h2>
                <span>共 {{ teams.length }} 个</span>
              </div>
              <div class="admin-team-search-row">
                <label class="admin-team-search">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
                  <input v-model="teamSearch" type="search" placeholder="搜索角色团或成员" />
                </label>
                <button class="admin-add-icon-button admin-team-add-icon-button" type="button" aria-label="新增角色团" title="新增角色团" @click="openTeamCreator">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>
                </button>
              </div>
            </header>
            <article
              v-for="team in filteredTeams"
              :key="team.name"
              :class="{ active: activeTeam?.name === team.name }"
              role="button"
              tabindex="0"
              @click="activeTeamName = team.name"
              @keydown.enter="activeTeamName = team.name"
            >
              <div>
                <strong>{{ team.name }}</strong>
                <span>{{ team.members.length }} 位角色 · {{ team.category }}</span>
              </div>
              <p>{{ team.description }}</p>
              <footer>
                <span class="admin-status-badge" :class="team.enabled === false ? 'is-muted' : 'is-success'">{{ team.enabled === false ? "已停用" : "已启用" }}</span>
                <div class="admin-action-group">
                  <button type="button" title="编辑角色团" @click.stop="openTeamEditor(team)">✎</button>
                  <button type="button" title="删除角色团" @click.stop="removeTeam(team)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
                </div>
              </footer>
            </article>
            <p v-if="!filteredTeams.length" class="admin-team-list-empty">没有匹配的角色团。</p>
          </aside>
        </section>
      </section>

      <section v-else-if="activeTab === 'knowledge'" class="admin-page admin-knowledge-page" :class="{ 'admin-editor-active': activeEditorDialog === 'knowledgeFiles' }">
        <section v-if="activeEditorDialog !== 'knowledgeFiles'" class="admin-stat-grid three admin-knowledge-stats">
          <article class="admin-stat-card"><span>文档总数</span><strong>{{ knowledgeDocumentTotal }}</strong><em>来自 {{ knowledgeBases.length }} 个知识库</em></article>
          <article class="admin-stat-card"><span>向量化就绪率</span><strong>{{ knowledgeVectorSuccessRate }}%</strong><div class="admin-progress"><i :style="{ width: knowledgeVectorSuccessRate + '%' }"></i></div><em>{{ knowledgeReadyCount }} 个知识库已就绪</em></article>
          <article class="admin-stat-card"><span>索引处理中</span><strong>{{ knowledgeIndexingCount }}</strong><em>{{ knowledgeIndexingCount ? "存在待完成索引" : "当前无处理任务" }}</em></article>
        </section>

        <section v-if="activeEditorDialog !== 'knowledgeFiles'" class="admin-filter-bar">
          <label class="admin-search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
            <input v-model="knowledgeSearch" type="search" placeholder="搜索知识库名称、分类或负责人..." />
          </label>
          <select v-model="knowledgeStatusFilter">
            <option value="all">全部状态</option>
            <option value="ready">已就绪</option>
            <option value="indexing">索引中</option>
            <option value="empty">暂无文档</option>
          </select>
          <div class="admin-inline-filter-actions">
            <button class="admin-primary-button" type="button" @click="openKnowledgeCreator">
              <img class="admin-raster-icon admin-raster-icon--upload" :src="uploadIcon" alt="" aria-hidden="true" />
              上传文档
            </button>
          </div>
        </section>

        <div v-if="activeEditorDialog === 'knowledgeFiles'" id="admin-inline-editor-host" class="admin-inline-editor-host"></div>
        <section v-else class="admin-knowledge-card-grid">
          <article
            v-for="kb in filteredKnowledgeBases"
            :key="kb.name"
            class="admin-knowledge-modern-card"
            :class="{ selected: selectedKnowledgeName === kb.name }"
            @click="selectedKnowledgeName = kb.name"
          >
            <header>
              <span class="admin-knowledge-modern-icon" :class="kb.color">
                <svg class="admin-knowledge-mark" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 6.2C5 4.98 8.13 4 12 4s7 .98 7 2.2-3.13 2.2-7 2.2-7-.98-7-2.2Z" />
                  <path d="M5 6.2v5.6C5 13.02 8.13 14 12 14s7-.98 7-2.2V6.2" />
                  <path d="M5 11.8v5.8c0 1.22 3.13 2.2 7 2.2s7-.98 7-2.2v-5.8" />
                </svg>
              </span>
              <div class="admin-knowledge-modern-title">
                <h2>{{ kb.name }}</h2>
                <span>{{ kb.owner }} · {{ kb.category }}</span>
              </div>
              <span class="admin-status-badge" :class="'is-' + knowledgeVectorStatus(kb).tone">{{ knowledgeVectorStatus(kb).label }}</span>
            </header>
            <p>{{ kb.description }}</p>
            <div class="admin-knowledge-card-progress">
              <span>向量化状态</span>
              <div class="admin-progress"><i :style="{ width: knowledgeVectorStatus(kb).progress + '%' }"></i></div>
              <strong>{{ knowledgeVectorStatus(kb).progress }}%</strong>
            </div>
            <div class="admin-knowledge-modern-meta">
              <span>{{ knowledgeDocCount(kb.name) }} 份文档</span>
              <span>Embedding · {{ configuredModelName(kb.embeddingModel) }}</span>
              <span>Rerank · {{ configuredModelName(kb.rerankModel) }}</span>
            </div>
            <footer>
              <span>更新于 {{ kb.updatedAt || "—" }}</span>
              <div class="admin-card-actions admin-knowledge-card-actions">
                <button type="button" :aria-label="`编辑 ${kb.name}`" title="编辑" @click.stop="openKnowledgeEditor(kb)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('edit')" :key="path" :d="path" /></svg>
                </button>
                <button type="button" :aria-label="`管理 ${kb.name} 的文档`" title="管理文档" @click.stop="openKnowledgeFiles(kb)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('folder')" :key="path" :d="path" /></svg>
                </button>
                <button type="button" :aria-label="`重建 ${kb.name} 的索引`" title="重建索引" @click.stop="selectedKnowledgeName = kb.name; reindexKnowledge()">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('refresh')" :key="path" :d="path" /></svg>
                </button>
                <button class="is-danger" type="button" :aria-label="`删除 ${kb.name}`" title="删除" @click.stop="removeKnowledgeBase(kb)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('trash')" :key="path" :d="path" /></svg>
                </button>
              </div>
            </footer>
          </article>
          <p v-if="!filteredKnowledgeBases.length" class="admin-skill-empty">没有匹配的知识库。</p>
        </section>
      </section>

      <section v-else-if="activeTab === 'users'" class="admin-page admin-user-management-page">
        <section class="admin-filter-bar admin-multi-filter-bar">
          <div class="admin-field-filter-grid">
            <label><span>用户名称</span><input v-model="userNameSearch" type="search" placeholder="请输入用户名称" /></label>
            <label><span>登录工号</span><input v-model="userEmployeeSearch" type="search" placeholder="请输入登录工号" /></label>
            <label><span>部门 / 角色</span><input v-model="userDepartmentSearch" type="search" placeholder="请输入部门或角色" /></label>
            <label><span>用户状态</span><select v-model="userStatusFilter"><option value="all">全部状态</option><option value="active">已启用</option><option value="disabled">已停用</option></select></label>
          </div>
          <div class="admin-inline-filter-actions">
            <button class="admin-secondary-button" type="button" @click="resetUserFilters">↻ 重置</button>
            <button class="admin-primary-button" type="button" @click="openUserCreator">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('plus')" :key="path" :d="path" /></svg>
              新增用户
            </button>
          </div>
        </section>

        <p v-if="userError && !userEditorOpen && !userDeleteTarget && !userPasswordTarget" class="admin-catalog-error">{{ userError }}</p>
        <section class="admin-table-card">
          <table class="admin-data-table">
            <thead>
              <tr>
                <th>用户名</th>
                <th>角色</th>
                <th>工号</th>
                <th>来源</th>
                <th>状态</th>
                <th>创建时间</th>
                <th class="align-right">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in webUsers" :key="user.employee_id">
                <td><strong>{{ user.name }}</strong><small>{{ user.department || "未设置部门" }}</small></td>
                <td>{{ user.role }}</td>
                <td>{{ user.employee_id }}</td>
                <td>前台账号</td>
                <td><span class="admin-status-badge" :class="user.enabled === false ? 'is-muted' : 'is-success'">{{ user.enabled === false ? "已停用" : "已启用" }}</span></td>
                <td>{{ user.created_at ? user.created_at.slice(0, 10) : "—" }}</td>
                <td>
                  <div class="admin-action-group">
                    <button type="button" title="编辑" @click="openUserEditor(user)">✎</button>
                    <button type="button" title="重置密码" @click="openUserPasswordReset(user)">钥</button>
                    <button type="button" :title="user.enabled === false ? '启用用户' : '停用用户'" @click="toggleWebUser(user)">⏻</button>
                    <button type="button" title="删除" @click="removeWebUser(user)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
                  </div>
                </td>
              </tr>
              <tr v-if="userLoading"><td colspan="7" class="admin-empty-cell">正在加载用户…</td></tr>
              <tr v-else-if="!webUsers.length"><td colspan="7" class="admin-empty-cell">还没有匹配的用户账号。</td></tr>
            </tbody>
          </table>
          <footer class="admin-table-footer">
            <span>当前显示 {{ userVisibleStart }}-{{ userVisibleEnd }} / {{ userTotal }} 条用户</span>
            <div>
              <button type="button" :disabled="userPage <= 1 || userLoading" @click="setUserPage(userPage - 1)">上一页</button>
              <button class="active" type="button">{{ userPage }} / {{ userPageCount }}</button>
              <button type="button" :disabled="userPage >= userPageCount || userLoading" @click="setUserPage(userPage + 1)">下一页</button>
            </div>
          </footer>
        </section>
      </section>

      <section
        v-else-if="activeTab === 'conversations'"
        class="admin-page admin-user-management-page admin-conversation-management-page"
        :class="{ 'is-viewer': conversationViewerUser }"
      >
        <template v-if="!conversationViewerUser">
          <section class="admin-filter-bar admin-multi-filter-bar">
            <div class="admin-field-filter-grid">
              <label><span>用户名称</span><input v-model="conversationUserNameSearch" type="search" placeholder="请输入用户名称" /></label>
              <label><span>登录工号</span><input v-model="conversationUserEmployeeSearch" type="search" placeholder="请输入登录工号" /></label>
              <label><span>部门 / 角色</span><input v-model="conversationUserDepartmentSearch" type="search" placeholder="请输入部门或角色" /></label>
              <label><span>用户状态</span><select v-model="conversationUserStatusFilter"><option value="all">全部状态</option><option value="active">已启用</option><option value="disabled">已停用</option></select></label>
            </div>
            <div class="admin-inline-filter-actions">
              <button class="admin-secondary-button" type="button" @click="resetConversationUserFilters">↻ 重置</button>
            </div>
          </section>

          <p v-if="conversationUserError" class="admin-catalog-error">{{ conversationUserError }}</p>
          <section class="admin-table-card">
            <table class="admin-data-table">
              <thead>
                <tr>
                  <th>用户名</th>
                  <th>角色</th>
                  <th>工号</th>
                  <th>部门</th>
                  <th>状态</th>
                  <th>创建时间</th>
                  <th class="align-right">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in conversationUsers" :key="user.employee_id">
                  <td><strong>{{ user.name }}</strong><small>{{ user.department || "未设置部门" }}</small></td>
                  <td>{{ user.role }}</td>
                  <td>{{ user.employee_id }}</td>
                  <td>{{ user.department || "—" }}</td>
                  <td><span class="admin-status-badge" :class="user.enabled === false ? 'is-muted' : 'is-success'">{{ user.enabled === false ? "已停用" : "已启用" }}</span></td>
                  <td>{{ user.created_at ? user.created_at.slice(0, 10) : "—" }}</td>
                  <td>
                    <div class="admin-action-group">
                      <button class="admin-conversation-view-button" type="button" @click="openUserConversations(user)">查看会话</button>
                    </div>
                  </td>
                </tr>
                <tr v-if="conversationUserLoading"><td colspan="7" class="admin-empty-cell">正在加载用户…</td></tr>
                <tr v-else-if="!conversationUsers.length"><td colspan="7" class="admin-empty-cell">还没有匹配的用户账号。</td></tr>
              </tbody>
            </table>
            <footer class="admin-table-footer">
              <span>当前显示 {{ conversationUserVisibleStart }}-{{ conversationUserVisibleEnd }} / {{ conversationUserTotal }} 条用户</span>
              <div>
                <button type="button" :disabled="conversationUserPage <= 1 || conversationUserLoading" @click="setConversationUserPage(conversationUserPage - 1)">上一页</button>
                <button class="active" type="button">{{ conversationUserPage }} / {{ conversationUserPageCount }}</button>
                <button type="button" :disabled="conversationUserPage >= conversationUserPageCount || conversationUserLoading" @click="setConversationUserPage(conversationUserPage + 1)">下一页</button>
              </div>
            </footer>
          </section>
        </template>

        <section v-else class="admin-conversation-viewer">
          <header class="admin-conversation-viewer-header">
            <button class="admin-icon-button" type="button" aria-label="返回会话用户列表" @click="closeUserConversations">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /><path d="M9 12h12" /></svg>
            </button>
            <div>
              <h2>{{ conversationViewerUser.name }}的会话</h2>
              <p>{{ conversationViewerUser.employee_id }} · {{ conversationViewerUser.department || "未设置部门" }} · {{ conversationViewerUser.role }}</p>
            </div>
            <div class="admin-conversation-viewer-actions">
              <span>{{ conversationSummaries.length }} 个会话</span>
              <button
                class="admin-icon-button admin-conversation-refresh-button"
                type="button"
                aria-label="刷新会话"
                title="刷新会话"
                :disabled="conversationSyncing || conversationListLoading"
                @click="refreshOpenUserConversations(true)"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0 2 5.3" /><path d="M20 4v7h-7" /></svg>
              </button>
            </div>
          </header>

          <div class="admin-conversation-workspace">
            <aside class="admin-conversation-list-pane">
              <header><strong>会话列表</strong><span>{{ conversationSummaries.length }}</span></header>
              <div class="admin-conversation-list">
                <p v-if="conversationListLoading" class="admin-conversation-empty">正在加载会话…</p>
                <p v-else-if="!conversationSummaries.length" class="admin-conversation-empty">该用户还没有保存的会话。</p>
                <button
                  v-for="summary in conversationSummaries"
                  :key="summary.session_id"
                  type="button"
                  :class="{ selected: selectedConversationId === summary.session_id }"
                  @click="selectAdminConversation(summary)"
                >
                  <strong>{{ summary.title }}</strong>
                  <span>{{ summary.summary || "暂无会话摘要" }}</span>
                  <small>
                    <em>{{ summary.turn_count }} 轮</em>
                    <em>{{ summary.model || "未记录模型" }}</em>
                    <em>{{ conversationStatusLabel(summary.status) }}</em>
                  </small>
                </button>
              </div>
            </aside>

            <section class="admin-conversation-detail-pane">
              <p v-if="conversationViewerError" class="admin-conversation-empty is-error">{{ conversationViewerError }}</p>
              <p v-else-if="conversationDetailLoading" class="admin-conversation-empty">正在加载会话内容…</p>
              <p v-else-if="!selectedConversationDetail" class="admin-conversation-empty">从左侧选择一个会话查看完整问答。</p>
              <template v-else>
                <header class="admin-conversation-detail-header">
                  <div>
                    <h2>{{ selectedConversationDetail.title }}</h2>
                    <p>{{ selectedConversationDetail.model || "未记录模型" }}<template v-if="selectedConversationDetail.expert"> · {{ selectedConversationDetail.expert }}</template></p>
                  </div>
                  <span>{{ selectedConversationDetail.turn_count }} 轮对话</span>
                </header>
                <div class="admin-conversation-turns">
                  <p v-if="!selectedConversationDetail.turns.length" class="admin-conversation-empty">该会话没有可展示的问答内容。</p>
                  <article v-for="turn in selectedConversationDetail.turns" :key="turn.index" class="admin-conversation-turn">
                    <section class="is-user">
                      <header><strong>用户输入</strong><span>第 {{ turn.index }} 轮</span></header>
                      <pre>{{ turn.user || "（空输入）" }}</pre>
                    </section>
                    <section class="is-assistant">
                      <header><strong>LLM 输出</strong><span>{{ conversationStatusLabel(turn.status) }}</span></header>
                      <pre :class="{ 'is-unavailable': !turn.llm_output_recorded }">{{ turn.llm_output_recorded ? (turn.llm_output || "（模型返回空内容）") : "历史会话未记录 LLM 输出" }}</pre>
                    </section>
                  </article>
                </div>
              </template>
            </section>
          </div>
        </section>
      </section>

      <section v-else-if="activeTab === 'feedback'" class="admin-page admin-feedback-page admin-feedback-table-page">
        <div class="admin-feedback-toolbar admin-multi-filter-bar">
          <div class="admin-field-filter-grid">
            <label><span>提交工号</span><input v-model="feedbackUserSearch" type="search" placeholder="请输入提交工号" /></label>
            <label><span>反馈内容</span><input v-model="feedbackMessageSearch" type="search" placeholder="请输入反馈关键词" /></label>
            <label><span>联系方式</span><input v-model="feedbackContactSearch" type="search" placeholder="请输入联系方式" /></label>
            <label><span>反馈类型</span><select v-model="feedbackCategory"><option value="all">全部类型（{{ feedbackCounts.all }}）</option><option value="issue">问题反馈（{{ feedbackCounts.issue }}）</option><option value="suggestion">功能建议（{{ feedbackCounts.suggestion }}）</option><option value="other">其他（{{ feedbackCounts.other }}）</option></select></label>
          </div>
          <div class="admin-inline-filter-actions">
            <button class="admin-secondary-button" type="button" @click="resetFeedbackFilters">↻ 重置</button>
            <button class="admin-secondary-button" type="button" :disabled="feedbackLoading" @click="refreshFeedbackList">
              ↻ {{ feedbackLoading ? "刷新中…" : "刷新" }}
            </button>
          </div>
        </div>

        <p v-if="feedbackError" class="admin-catalog-error" role="alert">{{ feedbackError }}</p>

        <section class="admin-table-card admin-feedback-table-card">
          <table class="admin-data-table">
            <thead>
              <tr><th>类型</th><th>反馈内容</th><th>提交工号</th><th>联系方式</th><th>状态</th><th>提交时间</th><th class="align-right">操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in feedbackItems" :key="item.id">
                <td><span class="admin-feedback-kind" :class="`is-${item.category}`">{{ feedbackCategoryLabel(item.category) }}</span></td>
                <td class="admin-feedback-message-cell">{{ item.message }}</td>
                <td><strong>{{ item.user_id || "—" }}</strong></td>
                <td class="admin-desc-cell">{{ item.contact || "未填写" }}</td>
                <td>
                  <select :value="item.status || 'new'" aria-label="反馈处理状态" @change="setFeedbackStatus(item, $event.target.value)">
                    <option value="new">新反馈</option>
                    <option value="processing">处理中</option>
                  </select>
                </td>
                <td>{{ formatFeedbackTime(item.created_at) }}</td>
                <td>
                  <div class="admin-action-group">
                    <button type="button" title="查看详情" @click="selectedFeedbackId = item.id">查看</button>
                    <button type="button" title="处理完成" @click="openFeedbackResolveConfirm(item)">处理</button>
                  </div>
                </td>
              </tr>
              <tr v-if="feedbackLoading"><td colspan="7" class="admin-empty-cell">正在加载反馈…</td></tr>
              <tr v-else-if="!feedbackItems.length"><td colspan="7" class="admin-empty-cell">{{ feedbackTotal ? "没有匹配的反馈" : "暂时还没有用户反馈" }}</td></tr>
            </tbody>
          </table>
          <footer class="admin-table-footer">
            <span>当前显示 {{ feedbackVisibleStart }}-{{ feedbackVisibleEnd }} / {{ feedbackTotal }} 条反馈</span>
            <div>
              <button type="button" :disabled="feedbackPage <= 1 || feedbackLoading" @click="setFeedbackPage(feedbackPage - 1)">上一页</button>
              <button class="active" type="button">{{ feedbackPage }} / {{ feedbackPageCount }}</button>
              <button type="button" :disabled="feedbackPage >= feedbackPageCount || feedbackLoading" @click="setFeedbackPage(feedbackPage + 1)">下一页</button>
            </div>
          </footer>
        </section>

        <div v-if="selectedFeedback" class="admin-modal-backdrop admin-feedback-detail-backdrop" @click.self="selectedFeedbackId = ''">
          <article class="admin-feedback-detail admin-feedback-detail-dialog" role="dialog" aria-modal="true" aria-label="反馈详情">
            <header>
              <div><em :class="`is-${selectedFeedback.category}`">反馈详情</em></div>
              <time>{{ formatFeedbackTime(selectedFeedback.created_at) }}</time>
              <button class="admin-icon-button" type="button" aria-label="关闭反馈详情" @click="selectedFeedbackId = ''">×</button>
            </header>
            <section><h2>反馈内容</h2><p>{{ selectedFeedback.message }}</p></section>
            <dl>
              <div><dt>提交工号</dt><dd>{{ selectedFeedback.user_id || "—" }}</dd></div>
              <div><dt>界面语言</dt><dd>{{ selectedFeedback.locale || "—" }}</dd></div>
              <div><dt>联系方式</dt><dd>{{ selectedFeedback.contact || "未填写" }}</dd></div>
              <div><dt>反馈 ID</dt><dd>{{ selectedFeedback.id }}</dd></div>
            </dl>
          </article>
        </div>
        <div v-if="feedbackResolveTarget" class="admin-modal-backdrop admin-confirm-backdrop admin-feedback-resolve-backdrop" @click.self="closeFeedbackResolveConfirm">
          <article class="admin-confirm-dialog admin-feedback-resolve-dialog" role="dialog" aria-modal="true" aria-label="处理反馈确认">
            <button class="admin-icon-button admin-confirm-close" type="button" aria-label="关闭处理确认" :disabled="feedbackResolveBusy" @click="closeFeedbackResolveConfirm">×</button>
            <div class="admin-confirm-icon info">✓</div>
            <div>
              <h2>确认处理完成？</h2>
              <p>确认后，这条反馈会标记为已完成，并从当前反馈列表中移除。</p>
              <small>{{ feedbackResolveTarget.message }}</small>
              <p v-if="feedbackResolveError" class="admin-catalog-error" role="alert">{{ feedbackResolveError }}</p>
            </div>
            <footer>
              <button class="admin-secondary-button" type="button" :disabled="feedbackResolveBusy" @click="closeFeedbackResolveConfirm">取消</button>
              <button class="admin-save-button" type="button" :disabled="feedbackResolveBusy" @click="confirmResolveFeedback">
                {{ feedbackResolveBusy ? "处理中..." : "确认" }}
              </button>
            </footer>
          </article>
        </div>
      </section>

      <div v-if="skillCatModalOpen" class="admin-modal-backdrop" style="z-index: 40;" @click.self="closeSkillCatManager">
        <div class="admin-editor-panel admin-modal-panel admin-skill-category-dialog" role="dialog" aria-modal="true" aria-label="分类管理">
          <header>
            <h2>{{ adminSkillDomainFilter }} · 二级分类</h2>
            <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeSkillCatManager">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>
          <p class="admin-field-hint">
            此处只管理“{{ adminSkillDomainFilter }}”下的二级分类。新增分类会自动归入当前一级领域；有技能在用的分类需先迁移后才能删除。
          </p>
          <label class="admin-field">
            <span>在“{{ adminSkillDomainFilter }}”下新建二级分类</span>
            <div class="admin-skill-category-create-row">
              <input v-model="skillCatNewName" type="text" maxlength="32" placeholder="输入二级分类名称" @keyup.enter="addSkillCategory" />
              <button class="admin-save-button" type="button" @click="addSkillCategory">添加</button>
            </div>
          </label>
          <p v-if="skillCatError" class="admin-catalog-error">{{ skillCatError }}</p>
          <ul class="admin-cat-list">
            <li v-for="cat in skillCatDomainCategories" :key="cat" class="admin-cat-row">
              <template v-if="skillCatRenaming === cat">
                <input v-model="skillCatRenameInput" type="text" maxlength="32" class="admin-cat-rename-input" @keyup.enter="confirmRenameCategory(cat)" />
                <button type="button" class="admin-cat-op" :disabled="skillCatBusy" @click="confirmRenameCategory(cat)">{{ skillCatBusy ? '处理中…' : '确定' }}</button>
                <button type="button" class="admin-cat-op" :disabled="skillCatBusy" @click="skillCatRenaming = ''">取消</button>
              </template>
              <template v-else>
                <span class="admin-cat-name">{{ cat }}</span>
                <span class="admin-cat-count">{{ countSkillsInCategory(cat) }} 个技能</span>
                <button type="button" class="admin-cat-op" @click="startRenameCategory(cat)">改名</button>
                <button type="button" class="admin-cat-op danger" @click="removeSkillCategory(cat)">删除</button>
              </template>
            </li>
            <li v-if="!skillCatDomainCategories.length" class="admin-field-hint admin-skill-category-empty">当前一级领域还没有二级分类，可在上方新建。</li>
          </ul>
        </div>
      </div>

      <Teleport to="body">
        <div v-if="userEditorOpen" class="admin-modal-backdrop" @click.self="closeUserEditor">
          <form class="admin-modal-panel admin-user-editor" role="dialog" aria-modal="true" aria-labelledby="user-editor-title" @submit.prevent="saveWebUserAccount">
            <header>
              <div>
                <h2 id="user-editor-title">{{ userEditingId ? "编辑用户" : "新增用户" }}</h2>
              </div>
              <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeUserEditor"><svg viewBox="0 0 24 24"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg></button>
            </header>
            <label id="user-account-section" class="admin-field admin-editor-anchor"><span>工号</span><input v-model="userForm.employee_id" type="text" maxlength="64" pattern="[A-Za-z0-9_-]+" :disabled="!!userEditingId" required /></label>
            <label class="admin-field"><span>姓名</span><input v-model="userForm.name" type="text" maxlength="64" required /></label>
            <label v-if="!userEditingId" class="admin-field"><span>初始密码</span><input v-model="userForm.password" type="password" maxlength="256" autocomplete="new-password" placeholder="至少 8 位，包含字母和数字" required /></label>
            <div class="admin-kb-setting-grid">
              <label class="admin-field"><span>部门</span><input v-model="userForm.department" type="text" maxlength="64" placeholder="如 生产运营部" /></label>
              <label class="admin-field"><span>角色</span><input v-model="userForm.role" type="text" maxlength="64" placeholder="如 运行主管" /></label>
            </div>
            <label id="user-permission-section" class="admin-switch-field admin-editor-anchor"><span><strong>允许登录</strong></span><input v-model="userForm.enabled" type="checkbox" /></label>
            <p class="admin-user-permission-note">关闭后，该工号现有会话也会被网关拒绝。</p>
            <p v-if="userError" class="admin-catalog-error">{{ userError }}</p>
            <footer>
              <button class="admin-cancel-button" type="button" :disabled="userSaving" @click="closeUserEditor">取消</button>
              <button class="admin-save-button" type="submit" :disabled="userSaving">{{ userSaving ? "保存中…" : "保存用户" }}</button>
            </footer>
          </form>
        </div>
      </Teleport>

      <Teleport to="body">
        <div v-if="userPasswordTarget" class="admin-modal-backdrop admin-confirm-backdrop" @click.self="!userPasswordBusy && (userPasswordTarget = null)">
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="user-password-title">
            <span class="admin-confirm-icon info">密</span>
            <div>
              <h2 id="user-password-title">重置用户密码</h2>
              <p>为「{{ userPasswordTarget.name }}（{{ userPasswordTarget.employee_id }}）」设置新密码。</p>
              <label class="admin-field">
                <span>新密码</span>
                <input v-model="userPasswordInput" type="password" maxlength="256" autocomplete="new-password" placeholder="至少 8 位，包含字母和数字" />
              </label>
              <small>重置后，该用户现有登录态会失效，需要用新密码重新登录。</small>
              <p v-if="userPasswordError" class="admin-catalog-error">{{ userPasswordError }}</p>
            </div>
            <footer>
              <button class="admin-upload-button" type="button" :disabled="userPasswordBusy" @click="userPasswordTarget = null">取消</button>
              <button class="admin-save-button" type="button" :disabled="userPasswordBusy" @click="confirmResetWebUserPassword">{{ userPasswordBusy ? "重置中…" : "确认重置" }}</button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div v-if="userDeleteTarget" class="admin-modal-backdrop admin-confirm-backdrop" @click.self="!userDeleteBusy && (userDeleteTarget = null)">
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="user-delete-title">
            <span class="admin-confirm-icon danger"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></span>
            <div>
              <h2 id="user-delete-title">删除用户账号</h2>
              <p>确定删除「{{ userDeleteTarget.name }}（{{ userDeleteTarget.employee_id }}）」吗？</p>
              <small>删除后将失去前台访问权；历史对话和个人数据会保留。</small>
              <p v-if="userError" class="admin-catalog-error">{{ userError }}</p>
            </div>
            <footer>
              <button class="admin-upload-button" type="button" :disabled="userDeleteBusy" @click="userDeleteTarget = null">取消</button>
              <button class="admin-danger-button" type="button" :disabled="userDeleteBusy" @click="confirmRemoveWebUser">{{ userDeleteBusy ? "删除中…" : "确认删除" }}</button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="genericDeleteTarget"
          class="admin-modal-backdrop admin-confirm-backdrop"
          @click.self="closeGenericDeleteConfirm"
        >
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="generic-delete-title">
            <span class="admin-confirm-icon danger"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></span>
            <div>
              <h2 id="generic-delete-title">{{ genericDeleteTarget.title }}</h2>
              <p>{{ genericDeleteTarget.message || `确定删除「${genericDeleteTarget.name}」吗？` }}</p>
              <small>{{ genericDeleteTarget.detail }}</small>
              <p v-if="genericDeleteTarget.error" class="admin-catalog-error">{{ genericDeleteTarget.error }}</p>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="genericDeleteBusy" @click="closeGenericDeleteConfirm">取消</button>
              <button type="button" class="admin-danger-button" :disabled="genericDeleteBusy" @click="confirmGenericDelete">
                {{ genericDeleteBusy ? genericDeleteTarget.busyText : genericDeleteTarget.confirmText }}
              </button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="mcpDeleteTarget"
          class="admin-modal-backdrop admin-confirm-backdrop"
          @click.self="closeMcpDeleteConfirm"
        >
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="mcp-delete-title">
            <span class="admin-confirm-icon danger"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></span>
            <div>
              <h2 id="mcp-delete-title">删除 MCP 服务</h2>
              <p>确定删除「{{ mcpDeleteTarget.name }}」吗？</p>
              <small v-if="mcpDeleteReferencesLoading">正在检查角色和技能引用…</small>
              <div v-else-if="mcpDeleteReferences.length" class="admin-command-mcp-reference-list">
                <strong>请先解除以下绑定</strong>
                <span v-for="reference in mcpDeleteReferences" :key="`${reference.type}-${reference.name}`">{{ reference.type === "expert" ? "角色" : "技能" }} · {{ reference.name }}</span>
              </div>
              <template v-else>
                <small>删除后配置与独立凭据会一并移除。该操作不影响数据库连接。</small>
                <template v-if="mcpDeleteTarget.managed_by === 'web_command'">
                  <label class="admin-field"><span>输入 MCP 名称确认</span><input v-model="mcpDeleteForm.typedName" type="text" :placeholder="mcpDeleteTarget.name" autocomplete="off" /></label>
                  <label class="admin-field"><span>管理员密码</span><input v-model="mcpDeleteForm.password" type="password" autocomplete="current-password" /></label>
                  <label class="admin-check-row"><input v-model="mcpDeleteForm.acceptRisk" type="checkbox" /><span>确认删除命令、独立凭据和运行目录</span></label>
                </template>
              </template>
              <p v-if="mcpAddError" class="admin-catalog-error">{{ mcpAddError }}</p>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="mcpDeleteBusy" @click="closeMcpDeleteConfirm">取消</button>
              <button type="button" class="admin-danger-button" :disabled="mcpDeleteBusy || mcpDeleteReferencesLoading || !!mcpDeleteReferences.length" @click="confirmRemoveMcp">
                {{ mcpDeleteBusy ? "删除中…" : "确认删除" }}
              </button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div v-if="mcpAccessTarget" class="admin-modal-backdrop admin-confirm-backdrop" @click.self="closeMcpAccessConfirm">
          <section class="admin-confirm-dialog admin-command-mcp-access-dialog" role="dialog" aria-modal="true" aria-labelledby="mcp-access-title">
            <span class="admin-confirm-icon">权</span>
            <div>
              <h2 id="mcp-access-title">授权 MCP 文件访问</h2>
              <p><strong>{{ mcpAccessTarget.name }}</strong> 请求访问：</p>
              <code>{{ mcpAccessTarget.path }}</code>
              <label class="admin-field"><span>权限</span><select v-model="mcpAccessForm.mode"><option value="ro">只读</option><option value="rw">读写</option></select></label>
              <label class="admin-field"><span>输入 MCP 名称确认</span><input v-model="mcpAccessForm.typedName" type="text" :placeholder="mcpAccessTarget.name" autocomplete="off" /></label>
              <label class="admin-field"><span>管理员密码</span><input v-model="mcpAccessForm.password" type="password" autocomplete="current-password" /></label>
              <label class="admin-check-row"><input v-model="mcpAccessForm.acceptRisk" type="checkbox" /><span>确认授权后重启该 MCP，当前调用需由用户重试</span></label>
              <label v-if="mcpAccessForm.mode === 'rw'" class="admin-check-row"><input v-model="mcpAccessForm.acceptWriteRisk" type="checkbox" /><span>确认第三方代码可修改该路径中的文件</span></label>
              <p v-if="mcpAddError" class="admin-catalog-error">{{ mcpAddError }}</p>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="mcpAccessBusy" @click="closeMcpAccessConfirm">取消</button>
              <button type="button" class="admin-danger-button" :disabled="mcpAccessBusy" @click="confirmMcpAccess">{{ mcpAccessBusy ? "授权并重启中…" : "确认授权" }}</button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="skillRenameConfirm"
          class="admin-modal-backdrop admin-confirm-backdrop"
          @click.self="closeSkillRenameConfirm"
        >
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="skill-rename-title">
            <span class="admin-confirm-icon info">名</span>
            <div>
              <h2 id="skill-rename-title">修改技能名称</h2>
              <p>确定将“{{ skillRenameConfirm.oldDisplayName }}”改为“{{ skillRenameConfirm.newDisplayName }}”吗？</p>
              <small>历史 Run 和发布记录会同步显示新名称，内部 ID 保持不变。</small>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="webSkillSaving" @click="closeSkillRenameConfirm">取消</button>
              <button type="button" class="admin-save-button" :disabled="webSkillSaving" @click="confirmSkillRename">
                {{ webSkillSaving ? "保存中…" : "确认修改" }}
              </button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="skillNameConflict"
          class="admin-modal-backdrop admin-confirm-backdrop"
          @click.self="closeSkillNameConflict"
        >
          <section class="admin-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="skill-name-conflict-title">
            <span class="admin-confirm-icon danger">!</span>
            <div>
              <h2 id="skill-name-conflict-title">技能名称不可用</h2>
              <p>{{ skillNameConflict }}</p>
              <small>当前表单内容已保留。</small>
            </div>
            <footer>
              <button type="button" class="admin-save-button" @click="closeSkillNameConflict">返回修改</button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="skillRollbackConfirmItem"
          class="admin-modal-backdrop admin-skill-rollback-backdrop"
          @click.self="closeSkillRollbackConfirm"
        >
          <section class="admin-skill-rollback-dialog" role="dialog" aria-modal="true" aria-labelledby="skill-rollback-title">
            <span class="admin-skill-rollback-icon">↶</span>
            <div>
              <h2 id="skill-rollback-title">回退技能版本</h2>
              <p>确定将「{{ skillForm.displayName || selectedSkillName }}」切换到 <strong>v{{ skillRollbackConfirmItem.version }}</strong> 吗？</p>
              <small>当前及更高版本都会继续保留，之后仍可随时切换回来。</small>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="!!skillRollbackBusy" @click="closeSkillRollbackConfirm">取消</button>
              <button type="button" class="admin-save-button" :disabled="!!skillRollbackBusy" @click="confirmSkillRollback">
                {{ skillRollbackBusy ? "回退中…" : "确认回退" }}
              </button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="knowledgeDeleteTarget"
          class="admin-modal-backdrop admin-confirm-backdrop"
          @click.self="closeKnowledgeDeleteConfirm"
        >
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="knowledge-delete-title">
            <span class="admin-confirm-icon danger"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></span>
            <div>
              <h2 id="knowledge-delete-title">删除知识库</h2>
              <p>确定删除「{{ knowledgeDeleteTarget.name }}」吗？</p>
              <small>该知识库中的全部文档、全文索引和向量索引都会一并删除，且无法恢复。</small>
              <p v-if="knowledgeDeleteError" class="admin-catalog-error">{{ knowledgeDeleteError }}</p>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="knowledgeDeleteBusy" @click="closeKnowledgeDeleteConfirm">取消</button>
              <button type="button" class="admin-danger-button" :disabled="knowledgeDeleteBusy" @click="confirmRemoveKnowledgeBase">
                {{ knowledgeDeleteBusy ? "删除中…" : "确认删除" }}
              </button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport to="body">
        <div
          v-if="dbDeleteTarget"
          class="admin-modal-backdrop admin-confirm-backdrop"
          @click.self="closeDbDeleteConfirm"
        >
          <section class="admin-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="db-delete-title">
            <span class="admin-confirm-icon danger"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></span>
            <div>
              <h2 id="db-delete-title">删除数据库连接</h2>
              <p>确定删除「{{ dbDeleteTarget.label || dbDeleteTarget.id }}」吗？</p>
              <small>删除后，引用该连接的技能将无法继续查询；如果仍被技能引用，服务器会拒绝删除并提示先解绑。</small>
            </div>
            <footer>
              <button type="button" class="admin-upload-button" :disabled="dbDeleteBusy" @click="closeDbDeleteConfirm">取消</button>
              <button type="button" class="admin-danger-button" :disabled="dbDeleteBusy" @click="confirmRemoveDbProfile">
                {{ dbDeleteBusy ? "删除中…" : "确认删除" }}
              </button>
            </footer>
          </section>
        </div>
      </Teleport>

      <Teleport
        v-if="activeEditorDialog"
        :to="['model', 'database', 'skill', 'expert', 'team', 'knowledgeFiles'].includes(activeEditorDialog) ? '#admin-inline-editor-host' : 'body'"
      >
      <div
        class="admin-modal-backdrop"
        :class="{ 'admin-editor-page-backdrop': ['model', 'database', 'skill', 'expert', 'team', 'knowledgeFiles'].includes(activeEditorDialog) }"
        @click.self="closeEditorDialog"
      >
        <form
          v-if="activeEditorDialog === 'model'"
          class="admin-editor-panel admin-modal-panel admin-model-page-form"
          role="region"
          aria-labelledby="model-editor-title"
          @submit.prevent="submitModelForm"
        >
          <header>
            <div>
              <h2 id="model-editor-title">{{ modelEditingId ? "编辑模型" : "新增模型" }}</h2>
              <p>{{ modelForm.type === "embedding" ? "Embedding 模型" : modelForm.type === "rerank" ? "Rerank 模型" : "对话模型" }}</p>
            </div>
            <button class="admin-icon-button" type="button" aria-label="返回模型列表" @click="closeModelForm">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>

          <nav class="admin-editor-directory" aria-label="模型编辑目录">
            <button type="button" @click="scrollEditorSection('model-basic-section')">基础信息</button>
            <button type="button" @click="scrollEditorSection('model-connection-section')">连接配置</button>
            <button type="button" @click="scrollEditorSection('model-display-section')">类型与展示</button>
          </nav>

          <section id="model-basic-section" class="admin-model-editor-section admin-editor-anchor">
            <div class="admin-model-editor-section-title"><strong>基础信息</strong><span>用于模型目录展示和运行时路由</span></div>
            <div class="admin-field-grid">
              <label class="admin-field"><span>模型 ID <em>前台选择时提交</em></span><input v-model="modelForm.id" type="text" maxlength="96" placeholder="如 qwen-plus" /></label>
              <label class="admin-field"><span>展示名称</span><input v-model="modelForm.name" type="text" maxlength="80" placeholder="如 通义千问 Plus" /></label>
              <label class="admin-field"><span>真实模型名 <em>传给后端 Provider</em></span><input v-model="modelForm.model" type="text" maxlength="128" placeholder="如 qwen-plus" /></label>
            </div>
          </section>

          <section id="model-connection-section" class="admin-model-editor-section admin-editor-anchor">
            <div class="admin-model-editor-section-title"><strong>真实连接</strong><span>保存后同步写入服务器 Provider 配置与受权限保护的凭据池</span></div>
            <label class="admin-field">
              <span>API Base URL <em>包含服务版本路径，如 /v1</em></span>
              <input v-model="modelForm.baseUrl" type="url" maxlength="500" placeholder="https://api.example.com/v1" required />
            </label>
            <div class="admin-field-grid">
              <label class="admin-field">
                <span>API Key <em>{{ modelForm.credentialConfigured ? "已配置；留空表示保留原值" : "无密钥本地服务可留空" }}</em></span>
                <input v-model="modelForm.apiKey" type="password" maxlength="4096" autocomplete="new-password" :placeholder="modelForm.credentialConfigured ? '••••••••（留空不修改）' : '输入该模型服务的 API Key'" />
              </label>
              <label v-if="modelForm.type === 'chat'" class="admin-field">
                <span>接口协议</span>
                <select v-model="modelForm.apiMode">
                  <option value="chat_completions">OpenAI Chat Completions</option>
                  <option value="codex_responses">OpenAI Responses</option>
                  <option value="anthropic_messages">Anthropic Messages</option>
                </select>
              </label>
              <label class="admin-field">
                <span>上下文长度 <em>可选，0 表示由服务自动判断</em></span>
                <input v-model.number="modelForm.contextLength" type="number" min="0" max="10000000" step="1024" />
              </label>
            </div>
            <p class="admin-model-secret-note">
              API Key 只随本次保存请求发送，后端写入 Hermes 原生 auth.json 凭据池；不会写入模型目录、接口响应、浏览器存储或日志。
            </p>
          </section>

          <section id="model-display-section" class="admin-model-editor-section admin-editor-anchor">
            <div class="admin-model-editor-section-title"><strong>类型与展示</strong><span>Embedding 模型必须填写准确的输出维度</span></div>
            <div class="admin-field-grid">
              <label class="admin-field"><span>模型类型</span><select v-model="modelForm.type" :disabled="!!modelEditingId && modelForm.source === 'system'"><option value="chat">对话模型</option><option value="embedding">Embedding 模型</option><option value="rerank">Rerank 模型</option></select></label>
              <label v-if="modelForm.type === 'embedding'" class="admin-field"><span>向量维度</span><input v-model.number="modelForm.dim" type="number" min="1" max="65536" step="1" required /></label>
            </div>
          </section>

          <p v-if="modelError" class="admin-catalog-error">{{ modelError }}</p>
          <footer>
            <label class="admin-model-check"><input v-model="modelForm.enabled" type="checkbox" />启用该模型</label>
            <div class="admin-model-page-actions">
              <button class="admin-upload-button" type="button" @click="closeModelForm">取消</button>
              <button class="admin-save-button" type="submit" :disabled="modelSaving"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('save')" :key="path" :d="path" /></svg>{{ modelSaving ? "保存中..." : "保存模型" }}</button>
            </div>
          </footer>
        </form>

        <form
          v-else-if="activeEditorDialog === 'database'"
          class="admin-editor-panel admin-modal-panel admin-model-page-form"
          role="region"
          aria-labelledby="database-editor-title"
          @submit.prevent="submitDbForm"
        >
          <header>
            <div>
              <h2 id="database-editor-title">{{ dbEditingId ? "编辑数据库连接" : "新增数据库连接" }}</h2>
              <p>五类数据库连接 · Skill 按连接 ID 和表级范围调用数据库 MCP</p>
            </div>
            <button class="admin-icon-button" type="button" aria-label="返回数据库列表" @click="closeDbForm">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg>
            </button>
          </header>

          <nav class="admin-editor-directory" aria-label="数据库编辑目录">
            <button type="button" @click="scrollEditorSection('database-basic-section')">基础信息</button>
            <button type="button" @click="scrollEditorSection('database-connection-section')">连接与凭据</button>
          </nav>

          <section id="database-basic-section" class="admin-model-editor-section admin-editor-anchor">
            <div class="admin-model-editor-section-title"><strong>基础信息</strong><span>连接 ID 供技能勾选，创建后不可修改</span></div>
            <div class="admin-field-grid">
              <label class="admin-field"><span>连接 ID <em>字母/数字/-_，≤48</em></span><input v-model="dbForm.id" type="text" maxlength="48" :readonly="!!dbEditingId" placeholder="如 plant_server_a" required /></label>
              <label class="admin-field"><span>显示名称</span><input v-model="dbForm.label" type="text" maxlength="80" placeholder="如 A 厂生产数据库" /></label>
              <label class="admin-field"><span>数据库类型</span><select v-model="dbForm.type" @change="onDbTypeChange"><option value="mysql">MySQL</option><option value="postgres">PostgreSQL</option><option value="sqlite">SQLite</option><option value="oracle">Oracle</option><option value="timescaledb">TimescaleDB</option></select></label>
            </div>
          </section>

          <section id="database-connection-section" class="admin-model-editor-section admin-editor-anchor">
            <div class="admin-model-editor-section-title"><strong>连接与凭据</strong><span>保存后写入服务器凭据池并物化独立 stdio MCP</span></div>
            <div class="admin-field-grid">
              <label v-if="dbForm.type === 'sqlite'" class="admin-field admin-field-wide"><span>服务器数据库文件绝对路径</span><input v-model="dbForm.databasePath" type="text" maxlength="1024" placeholder="/data/databases/app.db" required /></label>
              <template v-else>
                <label class="admin-field"><span>Host</span><input v-model="dbForm.host" type="text" maxlength="255" placeholder="127.0.0.1" required /></label>
                <label class="admin-field"><span>Port</span><input v-model.number="dbForm.port" type="number" min="1" max="65535" required /></label>
                <label v-if="dbForm.type !== 'oracle'" class="admin-field"><span>默认数据库 <em>{{ dbForm.type === 'mysql' ? '可选；可跨授权库查询' : '必填' }}</em></span><input v-model="dbForm.defaultDatabase" type="text" maxlength="128" :placeholder="dbForm.type === 'mysql' ? '可留空' : 'postgres'" :required="dbForm.type !== 'mysql'" /></label>
                <label v-if="dbForm.type === 'oracle'" class="admin-field"><span>Service Name <em>与 SID 至少填一项</em></span><input v-model="dbForm.serviceName" type="text" maxlength="128" placeholder="XEPDB1" /></label>
                <label v-if="dbForm.type === 'oracle'" class="admin-field"><span>SID</span><input v-model="dbForm.sid" type="text" maxlength="128" placeholder="ORCL" /></label>
                <label class="admin-field"><span>用户名</span><input v-model="dbForm.username" type="text" maxlength="128" autocomplete="off" required /></label>
                <label v-if="['postgres', 'timescaledb'].includes(dbForm.type)" class="admin-field"><span>SSL Mode</span><select v-model="dbForm.sslMode"><option value="disable">disable</option><option value="prefer">prefer</option><option value="require">require</option><option value="verify-ca">verify-ca</option><option value="verify-full">verify-full</option></select></label>
              </template>
              <label class="admin-field">
                <span>{{ dbForm.type === 'sqlite' ? 'SQLCipher 密钥（可选）' : '密码' }} <em>{{ dbForm.passwordConfigured ? "已配置；留空表示保留原值" : "" }}</em></span>
                <input v-model="dbForm.password" type="password" maxlength="512" autocomplete="new-password" :placeholder="dbForm.passwordConfigured ? '••••••••（留空不修改）' : (dbForm.type === 'sqlite' ? '普通 SQLite 文件请留空' : '请输入数据库密码')" :required="dbForm.type !== 'sqlite' && !dbForm.passwordConfigured" />
              </label>
            </div>
            <p class="admin-model-secret-note">
              密码或 SQLCipher 密钥只随本次请求发送并写入服务器凭据池。SQLite 始终以只读模式打开；其余数据库请使用专用只读账号。Skill 运行时还会校验所选库表范围。
            </p>
          </section>

          <p v-if="dbError" class="admin-catalog-error">{{ dbError }}</p>
          <footer>
            <span class="admin-field-hint" style="margin: 0">仅登记连接，不含可执行代码</span>
            <div class="admin-model-page-actions">
              <button class="admin-upload-button" type="button" @click="closeDbForm">取消</button>
              <button class="admin-save-button" type="submit" :disabled="dbSaving"><svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('save')" :key="path" :d="path" /></svg>{{ dbSaving ? "保存中..." : "保存连接" }}</button>
            </div>
          </footer>
        </form>

        <form
          v-else-if="activeEditorDialog === 'skill'"
          class="admin-editor-panel admin-modal-panel"
          :class="{ 'admin-skill-rollback-open': skillRollbackConfirmItem }"
          role="region"
          aria-labelledby="skill-editor-title"
          @submit.prevent="saveSkill"
        >
          <header>
            <h2 id="skill-editor-title">{{ selectedSkillName ? "编辑技能" : "新建技能" }}</h2>
            <button class="admin-icon-button" type="button" aria-label="返回列表" @click="closeEditorDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <nav class="admin-editor-directory" aria-label="技能编辑目录">
            <button type="button" @click="scrollEditorSection('skill-basic-section')">基础信息</button>
            <button type="button" @click="scrollEditorSection('skill-content-section')">技能正文</button>
            <button type="button" @click="scrollEditorSection('skill-tools-section')">可用工具</button>
            <button type="button" @click="scrollEditorSection('skill-database-section')">数据库授权</button>
            <button v-if="selectedSkillName" type="button" @click="scrollEditorSection('skill-version-section')">版本历史</button>
          </nav>

          <p id="skill-basic-section" class="admin-field-hint admin-editor-anchor">
            纯文本 SOP 技能：写清楚“何时触发、按什么步骤做、输出什么”。保存后即写入服务器技能库，可被角色绑定、被用户在技能市场安装。
          </p>

          <div class="admin-field-grid">
            <label class="admin-field">
              <span>技能名称</span>
              <input
                v-model="skillForm.displayName"
                type="text"
                placeholder="如 华东区域生产日报"
                required
              />
            </label>
            <label class="admin-field">
              <span>版本</span>
              <input v-model="skillForm.version" type="text" maxlength="16" placeholder="1.0.0" />
            </label>
          </div>
          <label v-if="selectedSkillName" class="admin-field">
            <span>内部 ID（只读）</span>
            <input :value="selectedSkillName" type="text" readonly />
          </label>
          <label class="admin-field">
            <span>分类</span>
            <select v-model="skillForm.category" @change="onSkillCategoryChange">
              <option v-if="skillForm.category && !skillCategoryDomains[skillForm.category]" :value="skillForm.category">当前分类：{{ skillForm.category }}</option>
              <optgroup v-for="domain in SKILL_MANAGEABLE_DOMAINS" :key="domain" :label="domain">
                <option v-for="category in skillCategoriesForDomain(domain)" :key="`${domain}-${category}`" :value="category">{{ category }}</option>
              </optgroup>
              <option value="__create_new__">＋ 创建新分类</option>
            </select>
          </label>
          <label class="admin-field">
            <span>描述（一句话说明这个技能是干什么的）</span>
            <textarea v-model="skillForm.description" rows="2" maxlength="300" required></textarea>
          </label>
          <label id="skill-content-section" class="admin-field admin-editor-anchor">
            <span>技能正文 / SOP（Markdown，Agent 启用后按此执行）</span>
            <textarea
              v-model="skillForm.content"
              rows="12"
              placeholder="# 触发条件&#10;当用户需要……时使用。&#10;&#10;# 步骤&#10;1. ……&#10;2. ……&#10;&#10;# 输出要求&#10;……"
              required
            ></textarea>
          </label>

          <label id="skill-tools-section" class="admin-field admin-editor-anchor">
            <span>技能可用工具 <em>（启用该技能时自动加载；未勾选则沿用会话默认工具）</em></span>
          </label>
          <div class="admin-toolset-grid admin-expert-picker-grid compact">
            <label
              v-for="toolset in availableToolsets"
              :key="`skill-tool-${toolset.name}`"
              class="admin-toolset-item"
              :class="{ active: (skillForm.toolsets || []).includes(toolset.name) }"
            >
              <input
                type="checkbox"
                :checked="(skillForm.toolsets || []).includes(toolset.name)"
                @change="toggleSkillToolset(toolset.name)"
              />
              <span class="admin-toolset-text">
                <strong>{{ toolset.label || toolset.name }}</strong>
                <em>{{ toolset.description || `${(toolset.tools || []).length} 个工具` }}</em>
              </span>
            </label>
            <label
              v-for="mcp in availableMcpServers.filter((item) => item.enabled !== false)"
              :key="`skill-mcp-${mcp.name}`"
              class="admin-toolset-item"
              :class="{ active: (skillForm.toolsets || []).includes(mcp.name) }"
            >
              <input
                type="checkbox"
                :checked="(skillForm.toolsets || []).includes(mcp.name)"
                @change="toggleSkillToolset(mcp.name)"
              />
              <span class="admin-toolset-text">
                <strong>🔌 {{ mcp.name }}</strong>
                <em>MCP · {{ mcp.toolCount || 0 }} 个授权工具</em>
              </span>
            </label>
          </div>

          <label id="skill-database-section" class="admin-field admin-editor-anchor">
            <span>数据库授权范围 <em>（连接 → 库 / Schema → 表）</em></span>
          </label>
          <p class="admin-field-hint">
            运行时只允许查询勾选表。连接凭据仍集中存放在服务器端，不写入技能或版本正文。
          </p>
          <div v-if="!availableDbProfiles.length" class="admin-field-hint">
            尚未登记任何数据库连接。请先在「数据库管理」中新增，再回到此处勾选。
          </div>
          <div v-else class="admin-skill-db-scope-list">
            <section
              v-for="db in availableDbProfiles"
              :key="`skill-db-${db.id}`"
              class="admin-skill-db-scope"
              :class="{ active: (skillForm.databaseBindings || []).includes(db.id) }"
            >
              <label class="admin-skill-db-connection">
                <input
                  type="checkbox"
                  :checked="(skillForm.databaseBindings || []).includes(db.id)"
                  @change="toggleSkillDatabase(db.id)"
                />
                <span class="admin-toolset-text">
                  <strong>{{ db.label || db.id }}</strong>
                  <em>{{ db.type || 'mysql' }} · {{ db.host }}:{{ db.port }}</em>
                </span>
              </label>
              <div v-if="(skillForm.databaseBindings || []).includes(db.id)" class="admin-skill-db-tree">
                <p v-if="skillDbLoading[db.id]" class="admin-field-hint">正在读取库表结构…</p>
                <p v-else-if="skillDbErrors[db.id]" class="admin-catalog-error">{{ skillDbErrors[db.id] }}</p>
                <p v-else-if="!skillDbGroups(db.id).length" class="admin-field-hint">未发现当前账号可访问的业务表。</p>
                <details v-for="group in skillDbGroups(db.id)" :key="group.key" open>
                  <summary>
                    <label @click.stop>
                      <input
                        type="checkbox"
                        :checked="isSkillDbGroupSelected(db.id, group)"
                        @change="toggleSkillDbGroup(db.id, group)"
                      />
                      <strong>{{ [group.database, group.schema].filter(Boolean).join(' / ') || '默认库' }}</strong>
                      <span>{{ group.tables.length }} 张表</span>
                    </label>
                  </summary>
                  <div class="admin-skill-db-table-grid">
                    <label v-for="table in group.tables" :key="skillTableKey(table)" :class="{ active: isSkillTableSelected(db.id, table) }">
                      <input
                        type="checkbox"
                        :checked="isSkillTableSelected(db.id, table)"
                        @change="toggleSkillTable(db.id, table)"
                      />
                      <span>{{ table.table_name || table.name }}</span>
                      <em>{{ (table.columns || []).length }} 列</em>
                    </label>
                  </div>
                </details>
              </div>
            </section>
          </div>

          <section v-if="selectedSkillName" id="skill-version-section" class="admin-skill-version-panel admin-editor-anchor">
            <div class="admin-skill-version-title">
              <strong>版本历史</strong>
              <span>当前生效：v{{ activeSkillVersion || skillForm.version }}</span>
            </div>
            <p class="admin-field-hint">每次修改请填写未使用过的新版本号。回退只切换生效版本，不会删除后续版本。</p>
            <p v-if="skillVersionsLoading" class="admin-field-hint">正在加载版本历史…</p>
            <div v-else-if="selectedSkillVersionPreview" class="admin-skill-version-preview">
              <div class="admin-skill-version-preview-title">
                <strong>v{{ selectedSkillVersionPreview.version || "-" }} 内容预览</strong>
                <span v-if="selectedSkillVersionPreview.version === activeSkillVersion">当前生效</span>
              </div>
              <p>{{ selectedSkillVersionPreview.description || "无描述" }}</p>
              <div class="admin-skill-version-preview-permissions">
                <strong>数据库授权</strong>
                <p v-if="!skillVersionPreviewScopes(selectedSkillVersionPreview).length">该版本未授权数据库。</p>
                <ul v-else>
                  <li v-for="scope in skillVersionPreviewScopes(selectedSkillVersionPreview)" :key="scope.profileId">
                    <span>{{ scope.profileId }}</span>
                    <em>{{ scope.tables.length ? `${scope.tables.length} 张表` : "未选择表" }}</em>
                    <code v-if="scope.tables.length">{{ scope.tables.map(skillScopeTableLabel).join("、") }}</code>
                  </li>
                </ul>
              </div>
              <pre>{{ selectedSkillVersionPreview.content || "该版本没有正文内容。" }}</pre>
              <button type="button" class="admin-skill-version-back" @click="selectedSkillVersionPreview = null">返回版本列表</button>
            </div>
            <div v-else class="admin-skill-version-browser">
              <div class="admin-skill-version-list">
                <article
                  v-for="item in skillVersions"
                  :key="item.version"
                  class="admin-skill-version-item"
                  :class="{ active: item.version === activeSkillVersion }"
                >
                  <button type="button" class="admin-skill-version-select" @click="previewSkillVersion(item)">
                    <span><strong>v{{ item.version }}</strong><small>{{ formatSkillVersionTime(item.created_at) }}</small></span>
                    <em>{{ item.version === activeSkillVersion ? "当前版本" : "查看内容" }}</em>
                  </button>
                  <button
                    type="button"
                    class="admin-skill-version-rollback"
                    :disabled="item.version === activeSkillVersion || !!skillRollbackBusy"
                    @click="activateSkillVersion(item)"
                  >
                    {{ item.version === activeSkillVersion ? "当前生效" : (skillRollbackBusy === item.version ? "回退中…" : "回退") }}
                  </button>
                </article>
              </div>
            </div>
          </section>

          <p v-if="webSkillError" class="admin-catalog-error">{{ webSkillError }}</p>

          <footer>
            <span class="admin-field-hint" style="margin: 0">仅文本，不含可执行代码</span>
            <button class="admin-save-button" type="submit" :disabled="webSkillSaving">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('save')" :key="path" :d="path" />
              </svg>
              {{ webSkillSaving ? "保存中…" : "保存技能" }}
            </button>
          </footer>
        </form>

        <form
          v-else-if="activeEditorDialog === 'expert'"
          class="admin-editor-panel admin-modal-panel"
          role="region"
          aria-labelledby="expert-editor-title"
          @submit.prevent="saveExpert"
        >
          <header>
            <h2 id="expert-editor-title">{{ selectedExpertName ? "编辑角色" : "新增角色" }}</h2>
            <button class="admin-icon-button" type="button" aria-label="返回列表" @click="closeEditorDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <nav class="admin-editor-directory" aria-label="角色编辑目录">
            <button type="button" @click="scrollEditorSection('expert-basic-section')">基础信息</button>
            <button type="button" @click="scrollEditorSection('expert-prompt-section')">人设与方法</button>
            <button type="button" @click="scrollEditorSection('expert-tools-section')">工具链</button>
            <button type="button" @click="scrollEditorSection('expert-skills-section')">技能</button>
            <button type="button" @click="scrollEditorSection('expert-knowledge-section')">知识库</button>
            <button type="button" @click="scrollEditorSection('expert-display-section')">分类与展示</button>
          </nav>

          <div id="expert-basic-section" class="admin-field-grid admin-editor-anchor">
            <label class="admin-field">
              <span>角色昵称</span>
              <input v-model="expertForm.name" type="text" maxlength="16" required />
            </label>
            <label class="admin-field">
              <span>角色</span>
              <input v-model="expertForm.role" type="text" maxlength="24" required />
            </label>
          </div>
          <label class="admin-field">
            <span>描述</span>
            <textarea v-model="expertForm.description" rows="3" maxlength="140" required></textarea>
          </label>
          <label id="expert-prompt-section" class="admin-field admin-editor-anchor">
            <span>人设 <em>（角色身份/口吻/边界，留空则用角色+描述自动合成）</em></span>
            <textarea
              v-model="expertForm.rolePrompt"
              rows="4"
              placeholder="例：你是资深污水处理工艺顾问，精通 A²O/MBR/SBR…回答务实、给数据依据，超出领域时如实说明。"
            ></textarea>
          </label>
          <label class="admin-field">
            <span>方法论 / SOP <em>（固定工作流，让该角色按步骤推进）</em></span>
            <textarea
              v-model="expertForm.methodology"
              rows="5"
              placeholder="例：1. 先核对进出水关键指标 → 2. 定位异常工段 → 3. 给出工艺调整建议 → 4. 列风险与复核点"
            ></textarea>
          </label>
          <label class="admin-field">
            <span>输出格式约束 <em>（可选，规定结果结构）</em></span>
            <textarea
              v-model="expertForm.outputSchema"
              rows="3"
              placeholder="例：按【结论】【依据】【建议措施】【风险/待确认】四段输出，必要时用表格。"
            ></textarea>
          </label>
          <p class="admin-field-hint">
            以上"人设 + 方法论 + 输出格式"会合成为该角色的指令，用户召唤后随任务下发给 AI。知识库 / 角色团为后续阶段。
          </p>
          <label id="expert-tools-section" class="admin-field admin-editor-anchor">
            <span>工具链 <em>（勾选该角色可用的工具集；不勾 = 用平台默认全部）</em></span>
          </label>
          <div class="admin-toolset-grid admin-expert-picker-grid">
            <label
              v-for="ts in expertToolsetOptions"
              :key="ts.name"
              class="admin-toolset-item"
              :class="{ active: (expertForm.toolsets || []).includes(ts.name) }"
            >
              <input
                type="checkbox"
                :checked="(expertForm.toolsets || []).includes(ts.name)"
                @change="toggleExpertToolset(ts.name)"
              />
              <span class="admin-toolset-text">
                <strong>{{ ts.label || ts.name }}</strong>
                <em v-if="ts.description">{{ ts.description }}</em>
              </span>
            </label>
            <p v-if="!expertToolsetOptions.length" class="admin-field-hint">未获取到可用工具集（后端 /v1/toolsets 暂不可用）。</p>
          </div>

          <!-- 已接入的 MCP 工具(和内置工具集一样可勾给专家) -->
          <div v-if="availableMcpServers.length" class="admin-toolset-grid admin-expert-picker-grid compact">
            <label
              v-for="m in availableMcpServers"
              :key="'mcp-' + m.name"
              class="admin-toolset-item"
              :class="{ active: (expertForm.toolsets || []).includes(m.name) }"
            >
              <input
                type="checkbox"
                :checked="(expertForm.toolsets || []).includes(m.name)"
                @change="toggleExpertToolset(m.name)"
              />
              <span class="admin-toolset-text">
                <strong>🔌 {{ m.name }}</strong>
                <em>MCP · {{ m.transport === "stdio" ? "服务器本地进程" : m.url }}</em>
              </span>
              <button v-if="isMcpDeletable(m)" type="button" class="admin-mcp-del" title="删除该 MCP" @click.stop.prevent="openMcpDeleteConfirm(m)"><img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" /></button>
            </label>
          </div>

          <label id="expert-skills-section" class="admin-field admin-editor-anchor">
            <span>技能 <em>（勾选该角色加载的技能/SOP；召唤时随任务下发，让它按技能说明执行）</em></span>
          </label>
          <div class="admin-skill-picker-bar">
            <label class="admin-search admin-skill-search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('search')" :key="path" :d="path" />
              </svg>
              <input v-model="expertSkillSearch" type="search" placeholder="搜索技能名称 / 描述快速定位" />
            </label>
            <span class="admin-skill-selected-count">已选 {{ (expertForm.skills || []).length }} 个</span>
          </div>
          <div class="admin-toolset-grid admin-expert-picker-grid">
            <label
              v-for="sk in filteredExpertSkills"
              :key="sk.name"
              class="admin-toolset-item"
              :class="{ active: (expertForm.skills || []).includes(sk.name) }"
            >
              <input
                type="checkbox"
                :checked="(expertForm.skills || []).includes(sk.name)"
                @change="toggleExpertSkill(sk.name)"
              />
              <span class="admin-toolset-text">
                <strong>{{ adminSkillName(sk) }}</strong>
                <em>{{ adminSkillDescription(sk) }}</em>
                <code>{{ sk.name }}</code>
              </span>
            </label>
            <p v-if="!availableSkills.length" class="admin-field-hint">未获取到可用技能（后端 /v1/skills 暂不可用）。</p>
            <p v-else-if="!filteredExpertSkills.length" class="admin-field-hint">没有匹配的技能，换个关键词。</p>
          </div>

          <label id="expert-knowledge-section" class="admin-field admin-editor-anchor">
            <span>知识库 <em>（勾选该角色可检索的知识库；召唤时随任务授权 kb_search 的检索范围）</em></span>
          </label>
          <div class="admin-skill-picker-bar">
            <label class="admin-search admin-skill-search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('search')" :key="path" :d="path" />
              </svg>
              <input v-model="expertKnowledgeSearch" type="search" placeholder="搜索知识库名称 / 描述快速定位" />
            </label>
            <span class="admin-skill-selected-count">已选 {{ (expertForm.knowledgeBases || []).length }} 个</span>
          </div>
          <div class="admin-toolset-grid admin-expert-picker-grid">
            <label
              v-for="kb in filteredExpertKnowledge"
              :key="kb.name"
              class="admin-toolset-item"
              :class="{ active: (expertForm.knowledgeBases || []).includes(kb.name) }"
            >
              <input
                type="checkbox"
                :checked="(expertForm.knowledgeBases || []).includes(kb.name)"
                @change="toggleExpertKnowledge(kb.name)"
              />
              <span class="admin-toolset-text">
                <strong>{{ kb.name }}</strong>
                <em v-if="kb.description">{{ kb.description }}</em>
              </span>
            </label>
            <p v-if="!knowledgeBases.length" class="admin-field-hint">还没有知识库，先到「知识库」页创建并上传文档。</p>
            <p v-else-if="!filteredExpertKnowledge.length" class="admin-field-hint">没有匹配的知识库，换个关键词。</p>
          </div>

          <div id="expert-display-section" class="admin-field-grid admin-editor-anchor">
            <label class="admin-field">
              <span>分类</span>
              <select v-model="expertForm.category">
                <option v-for="category in expertCategoryOptions" :key="category" :value="category">{{ category }}</option>
              </select>
            </label>
            <label class="admin-field">
              <span>标识</span>
              <input v-model="expertForm.initials" type="text" maxlength="2" />
            </label>
          </div>
          <label class="admin-field">
            <span>标签</span>
            <input :value="expertForm.tags.join('，')" type="text" @input="updateExpertTags($event.target.value)" />
          </label>
          <div class="admin-color-row">
            <button
              v-for="color in expertColors"
              :key="color"
              type="button"
              class="admin-color-dot"
              :class="[color, { active: expertForm.color === color }]"
              :aria-label="`选择 ${color}`"
              @click="expertForm.color = color"
            ></button>
          </div>

          <footer>
            <label class="admin-switch">
              <input v-model="expertForm.enabled" type="checkbox" />
              <span></span>
              启用
            </label>
            <button class="admin-save-button" type="submit">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('save')" :key="path" :d="path" />
              </svg>
              保存角色
            </button>
          </footer>
        </form>

        <form
          v-else-if="activeEditorDialog === 'team'"
          class="admin-editor-panel admin-modal-panel"
          role="region"
          aria-labelledby="team-editor-title"
          @submit.prevent="saveTeam"
        >
          <header>
            <h2 id="team-editor-title">{{ selectedTeamName ? "编辑角色团" : "新增角色团" }}</h2>
            <button class="admin-icon-button" type="button" aria-label="返回列表" @click="closeEditorDialog">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <nav class="admin-editor-directory" aria-label="角色团编辑目录">
            <button type="button" @click="scrollEditorSection('team-basic-section')">基础信息</button>
            <button type="button" @click="scrollEditorSection('team-orchestration-section')">编排说明</button>
            <button type="button" @click="scrollEditorSection('team-members-section')">成员角色</button>
          </nav>

          <label id="team-basic-section" class="admin-field admin-editor-anchor">
            <span>团名</span>
            <input v-model="teamForm.name" type="text" maxlength="20" required />
          </label>
          <label class="admin-field">
            <span>描述</span>
            <textarea v-model="teamForm.description" rows="3" maxlength="160"></textarea>
          </label>
          <div class="admin-field-grid">
            <label class="admin-field">
              <span>分类</span>
              <select v-model="teamForm.category">
                <option v-for="category in expertCategoryOptions" :key="category" :value="category">{{ category }}</option>
              </select>
            </label>
            <label class="admin-field">
              <span>标识</span>
              <input v-model="teamForm.initials" type="text" maxlength="2" />
            </label>
          </div>
          <label id="team-orchestration-section" class="admin-field admin-editor-anchor">
            <span>团长编排说明 <em>（可选；团长拆解/分派/整合的总体要求，系统会自动补默认编排指令）</em></span>
            <textarea v-model="teamForm.leaderPrompt" rows="4" placeholder="例：按「现状 → 分析 → 建议 → 风险」组织；各成员结果须注明出处后再整合。"></textarea>
          </label>
          <label id="team-members-section" class="admin-field admin-editor-anchor">
            <span>成员角色 <em>（从已发布角色里选；召唤本团时由团长拆解任务并委派给他们）</em></span>
          </label>
          <div class="admin-skill-picker-bar">
            <span class="admin-skill-selected-count">已选 {{ (teamForm.members || []).length }} 名成员</span>
          </div>
          <div class="admin-toolset-grid">
            <label
              v-for="e in teamMemberOptions"
              :key="'team-' + e.name"
              class="admin-toolset-item"
              :class="{ active: (teamForm.members || []).includes(e.name) }"
            >
              <input
                type="checkbox"
                :checked="(teamForm.members || []).includes(e.name)"
                @change="toggleTeamMember(e.name)"
              />
              <span class="admin-toolset-text">
                <strong>{{ e.name }}</strong>
                <em>{{ e.role }}</em>
              </span>
            </label>
            <p v-if="!teamMemberOptions.length" class="admin-field-hint">还没有角色，先到「角色管理」创建。</p>
          </div>
          <footer>
            <button class="admin-cancel-button" type="button" @click="closeEditorDialog">取消</button>
            <button class="admin-save-button" type="submit">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('save')" :key="path" :d="path" />
              </svg>
              保存角色团
            </button>
          </footer>
        </form>

        <div
          v-else-if="activeEditorDialog === 'knowledgeFiles'"
          class="admin-modal-panel admin-knowledge-files-modal"
          role="region"
          aria-labelledby="knowledge-files-title"
        >
          <header class="admin-knowledge-files-header">
            <div class="admin-knowledge-files-heading">
              <button class="admin-icon-button" type="button" aria-label="返回知识库列表" @click="closeEditorDialog">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
              <div>
              <h2 id="knowledge-files-title">文件明细</h2>
              <p v-if="selectedKnowledgeForFiles">
                {{ selectedKnowledgeForFiles.name }} · 共 {{ knowledgeDocs.length }} 份资料
              </p>
              </div>
            </div>
            <div class="admin-knowledge-header-actions">
              <label class="admin-save-button admin-knowledge-upload-button">
                <img class="admin-raster-icon admin-raster-icon--upload" :src="uploadIcon" alt="" aria-hidden="true" />
                {{ knowledgeDocBusy ? "处理中…" : "上传文档" }}
                <input
                  type="file"
                  accept=".txt,.md,.markdown,.csv,.pdf,.docx,.xlsx"
                  multiple
                  hidden
                  :disabled="knowledgeDocBusy || !adminId"
                  @change="onKnowledgeDocUpload"
                />
              </label>
              <button
                class="admin-knowledge-reindex-button"
                type="button"
                :disabled="knowledgeDocBusy || !adminId || !knowledgeDocs.length"
                title="重建本知识库的语义向量索引"
                @click="reindexKnowledge"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('refresh')" :key="path" :d="path" />
                </svg>
                <span>{{ knowledgeDocBusy ? "处理中…" : "重建索引" }}</span>
              </button>
            </div>
          </header>

          <p v-if="knowledgeDocError" class="admin-knowledge-files-error">{{ knowledgeDocError }}</p>

          <div class="admin-knowledge-files-workspace">
            <aside class="admin-knowledge-file-sidebar">
              <div class="admin-knowledge-file-sidebar-head">
                <div><strong>文件列表</strong><span>{{ filteredKnowledgeDocs.length }} / {{ knowledgeDocs.length }}</span></div>
                <label class="admin-knowledge-file-search">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('search')" :key="path" :d="path" /></svg>
                  <input v-model="knowledgeDocSearch" type="search" placeholder="搜索文件名" />
                </label>
              </div>
              <div class="admin-knowledge-file-list">
                <p v-if="knowledgeDocsLoading" class="admin-knowledge-empty">正在加载文件…</p>
                <p v-else-if="!knowledgeDocs.length" class="admin-knowledge-empty">还没有文档，请先上传资料。</p>
                <p v-else-if="!filteredKnowledgeDocs.length" class="admin-knowledge-empty">没有匹配的文件。</p>
                <article
                  v-for="doc in filteredKnowledgeDocs"
                  :key="doc.id"
                  class="admin-knowledge-file-row"
                  :class="{ selected: selectedKnowledgeDocId === doc.id }"
                  tabindex="0"
                  role="button"
                  :aria-current="selectedKnowledgeDocId === doc.id ? 'true' : undefined"
                  @click="selectKnowledgeDoc(doc)"
                  @keydown.enter.prevent="selectKnowledgeDoc(doc)"
                  @keydown.space.prevent="selectKnowledgeDoc(doc)"
                >
                  <span class="admin-knowledge-file-icon">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path v-for="path in iconPath('file')" :key="path" :d="path" />
                    </svg>
                  </span>
                  <div>
                    <h3>{{ doc.filename }}</h3>
                    <small>{{ formatFileSize(doc.bytes || 0) }} · {{ doc.chunk_count }} 个分段</small>
                    <small>{{ doc.uploaded_by || "—" }} · {{ doc.uploaded_at }}</small>
                  </div>
                  <button class="admin-icon-button danger" type="button" :aria-label="`删除 ${doc.filename}`" :disabled="knowledgeDocBusy" @click.stop="removeKnowledgeDoc(doc)">
                    <img class="admin-raster-icon admin-raster-icon--delete" :src="deleteIcon" alt="" aria-hidden="true" />
                  </button>
                </article>
              </div>
            </aside>

            <section class="admin-knowledge-preview-pane">
              <header v-if="selectedKnowledgeDoc" class="admin-knowledge-preview-header">
                <div>
                  <strong>{{ selectedKnowledgeDoc.filename }}</strong>
                  <span>{{ formatFileSize(selectedKnowledgeDoc.bytes || 0) }} · {{ selectedKnowledgeDoc.mime || "未知格式" }}</span>
                </div>
                <button class="admin-secondary-button" type="button" @click="downloadKnowledgeDoc(selectedKnowledgeDoc)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('download')" :key="path" :d="path" /></svg>
                  下载原文件
                </button>
              </header>
              <div class="admin-knowledge-preview-body">
                <p v-if="!selectedKnowledgeDoc" class="admin-knowledge-preview-empty">从左侧选择一个文件查看原始内容。</p>
                <p v-else-if="knowledgeDocPreviewLoading" class="admin-knowledge-preview-empty">正在加载原文件…</p>
                <div v-else-if="knowledgeDocPreviewError" class="admin-knowledge-preview-empty is-error">
                  <strong>原文件加载失败</strong><span>{{ knowledgeDocPreviewError }}</span>
                </div>
                <iframe
                  v-else-if="knowledgeDocPreviewUrl && ['pdf', 'text'].includes(knowledgeDocumentPreviewMode(selectedKnowledgeDoc))"
                  :src="knowledgeDocPreviewUrl"
                  :title="`${selectedKnowledgeDoc.filename} 原文件预览`"
                />
                <div v-else class="admin-knowledge-preview-empty">
                  <strong>此格式暂不支持浏览器内原样预览</strong>
                  <span>DOCX、XLSX 文件请下载后使用本地应用打开。</span>
                  <button class="admin-primary-button" type="button" @click="downloadKnowledgeDoc(selectedKnowledgeDoc)">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('download')" :key="path" :d="path" /></svg>
                    下载原文件
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>

        <form
          v-else-if="activeEditorDialog === 'knowledgeSettings'"
          class="admin-editor-panel admin-modal-panel admin-knowledge-settings-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="knowledge-settings-title"
          @submit.prevent="saveKnowledgeBase"
        >
          <header class="admin-knowledge-settings-header">
            <div class="admin-knowledge-settings-heading">
              <span class="admin-knowledge-settings-avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path v-for="path in iconPath('database')" :key="path" :d="path" />
                </svg>
              </span>
              <div>
                <span>知识库配置</span>
                <h2 id="knowledge-settings-title">编辑知识库</h2>
                <p>{{ selectedKnowledgeName || knowledgeForm.name || "新知识库" }}</p>
              </div>
            </div>
            <button
              class="admin-icon-button"
              type="button"
              :aria-label="`关闭${selectedKnowledgeName || knowledgeForm.name || '知识库'}编辑弹窗`"
              @click="closeEditorDialog"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>

          <div class="admin-knowledge-settings-body">
            <section id="knowledge-basic-section" class="admin-knowledge-settings-section admin-editor-anchor">
              <header class="admin-knowledge-settings-section-heading">
                <div><span>01</span><h3>基础信息</h3></div>
              </header>
              <label class="admin-field">
                <span>知识库名称</span>
                <div class="admin-knowledge-name-field">
                  <span aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path v-for="path in iconPath('database')" :key="path" :d="path" />
                    </svg>
                  </span>
                  <input v-model="knowledgeForm.name" type="text" maxlength="32" autocomplete="off" required autofocus />
                </div>
              </label>
              <label class="admin-field">
                <span>描述</span>
                <textarea v-model="knowledgeForm.description" rows="4" maxlength="180" required></textarea>
                <small class="admin-knowledge-field-count">{{ knowledgeForm.description.length }} / 180</small>
              </label>
            </section>

            <section id="knowledge-index-section" class="admin-knowledge-settings-section admin-editor-anchor">
              <header class="admin-knowledge-settings-section-heading">
                <div><span>02</span><h3>索引与检索</h3></div>
              </header>

              <div class="admin-kb-setting-grid">
                <label class="admin-field">
                  <span>分段最大长度</span>
                  <div class="admin-kb-number-field">
                    <input v-model.number="knowledgeForm.chunkSize" type="number" min="100" max="4000" step="50" />
                    <em>字符</em>
                  </div>
                </label>
                <label class="admin-field">
                  <span>分段重叠长度</span>
                  <div class="admin-kb-number-field">
                    <input v-model.number="knowledgeForm.chunkOverlap" type="number" min="0" :max="Math.floor(knowledgeForm.chunkSize / 2)" step="10" />
                    <em>字符</em>
                  </div>
                </label>
              </div>
              <div class="admin-kb-setting-grid">
                <label class="admin-field">
                  <span>Embedding 模型</span>
                  <select v-model="knowledgeForm.embeddingModel">
                    <option v-for="model in embeddingModels" :key="model.id" :value="model.id">{{ model.name }}<template v-if="model.model"> · {{ model.model }}</template></option>
                  </select>
                </label>
                <label class="admin-field">
                  <span>Rerank 模型</span>
                  <select v-model="knowledgeForm.rerankModel">
                    <option v-for="model in rerankModels" :key="model.id" :value="model.id">{{ model.name }}<template v-if="model.model"> · {{ model.model }}</template></option>
                  </select>
                </label>
              </div>
              <div class="admin-kb-setting-grid">
                <label class="admin-field">
                  <span>Top K</span>
                  <div class="admin-kb-number-field">
                    <input v-model.number="knowledgeForm.topK" type="number" min="1" max="50" />
                    <em>条</em>
                  </div>
                </label>
                <label class="admin-field">
                  <span>Score 阈值</span>
                  <input v-model.number="knowledgeForm.scoreThreshold" type="number" min="0" max="1" step="0.05" />
                </label>
              </div>

              <div class="admin-knowledge-index-note" role="note">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('alert')" :key="path" :d="path" />
                </svg>
                <span>Embedding 模型变更后，需要在文件明细中重建索引。</span>
                <button class="admin-kb-config-model" type="button" @click="configureKnowledgeModel('embedding')">
                  模型管理
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('arrowRight')" :key="path" :d="path" />
                  </svg>
                </button>
              </div>
            </section>
          </div>

          <footer>
            <button class="admin-cancel-button" type="button" @click="closeEditorDialog">取消</button>
            <button class="admin-save-button" type="submit">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('check')" :key="path" :d="path" />
              </svg>
              保存设置
            </button>
          </footer>
        </form>

        <div
          v-else-if="activeEditorDialog === 'knowledgeCreate'"
          class="admin-modal-panel admin-knowledge-create-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="knowledge-create-title"
        >
          <nav v-if="knowledgeCreateStep !== 'success'" class="admin-editor-directory admin-knowledge-create-directory" aria-label="知识库创建目录">
            <button type="button" :class="{ active: knowledgeCreateStep === 'upload' }" @click="goToKnowledgeStep('upload')">1 数据源</button>
            <span class="admin-step-separator" aria-hidden="true">&gt;&gt;</span>
            <button type="button" :class="{ active: knowledgeCreateStep === 'chunk' }" :disabled="!knowledgeCreateFiles.length" @click="goToKnowledgeStep('chunk')">2 分段</button>
            <span class="admin-step-separator" aria-hidden="true">&gt;&gt;</span>
            <button type="button" :class="{ active: knowledgeCreateStep === 'index' }" :disabled="!knowledgeCreateFiles.length" @click="goToKnowledgeStep('index')">3 索引</button>
            <span class="admin-step-separator" aria-hidden="true">&gt;&gt;</span>
            <button type="button" :class="{ active: knowledgeCreateStep === 'retrieval' }" :disabled="!knowledgeCreateFiles.length" @click="goToKnowledgeStep('retrieval')">4 检索</button>
          </nav>
          <template v-if="knowledgeCreateStep === 'upload'">
            <header class="admin-knowledge-create-header">
              <h2 id="knowledge-create-title">选择数据源</h2>
              <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeEditorDialog">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('close')" :key="path" :d="path" />
                </svg>
              </button>
            </header>

            <div class="admin-source-grid" aria-label="选择数据源">
              <button
                type="button"
                class="admin-source-card"
                :class="{ active: knowledgeUploadSource === 'file' }"
                @click="knowledgeUploadSource = 'file'"
              >
                <span>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('file')" :key="path" :d="path" />
                  </svg>
                </span>
                导入已有文本
              </button>
            </div>

            <section class="admin-upload-section">
              <h3>上传文本文件</h3>
              <label class="admin-upload-dropzone" @dragover.prevent @drop.prevent="onKnowledgeDrop">
                <input type="file" multiple accept=".txt,.md,.markdown,.csv,.pdf,.docx,.xlsx" @change="onKnowledgeUpload" />
                <img class="admin-raster-icon admin-raster-icon--upload" :src="uploadIcon" alt="" aria-hidden="true" />
                <strong>
                  拖拽文件至此，或者
                  <span>选择文件</span>
                </strong>
                <p>
                  支持 TXT、Markdown、CSV、PDF、DOCX、XLSX，可一次选择多个文件，单文件最大 20 MB。
                </p>
              </label>
              <div v-if="knowledgeCreateFiles.length" class="admin-kb-selected-files">
                <article v-for="file in knowledgeCreateFiles" :key="`${file.name}-${file.size}-${file.lastModified}`">
                  <span>
                    <strong>{{ file.name }}</strong>
                    <small>{{ formatFileSize(file.size) }}</small>
                  </span>
                  <button type="button" :aria-label="`移除 ${file.name}`" @click="removeKnowledgeCreateFile(file)">×</button>
                </article>
                <p>已选择 {{ knowledgeCreateFiles.length }} 个文件，可继续选择或拖入更多文件。</p>
              </div>
              <p v-if="knowledgeCreateError" class="admin-field-hint" style="color:#c0392b">{{ knowledgeCreateError }}</p>
              <button class="admin-next-button" type="button" :disabled="!knowledgeCreateFiles.length" @click="goToKnowledgeStep('chunk')">
                下一步：分段设置
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('arrowRight')" :key="path" :d="path" />
                </svg>
              </button>
            </section>

            <button class="admin-empty-knowledge-button" type="button" @click="openBlankKnowledgeSettings">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('folder')" :key="path" :d="path" />
              </svg>
              创建一个空知识库
            </button>
          </template>

          <template v-else-if="knowledgeCreateStep === 'chunk'">
            <section class="admin-kb-config-step">
              <header class="admin-knowledge-create-header">
                <div><span>步骤 2 / 4</span><h2>分段设置</h2><p>文档将在确认全部设置后统一解析、切块并建立索引。</p></div>
                <button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeEditorDialog"><svg viewBox="0 0 24 24"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg></button>
              </header>
              <article class="admin-kb-mode-card active">
                <span class="admin-kb-mode-icon">段</span>
                <div><strong>通用分段</strong><p>按句末和换行聚合文本，并保留相邻块重叠。</p></div>
                <em>推荐</em>
              </article>
              <div class="admin-kb-setting-grid">
                <label class="admin-field"><span>分段最大长度</span><div class="admin-kb-number-field"><input v-model.number="knowledgeForm.chunkSize" type="number" min="100" max="4000" step="50" /><em>字符</em></div></label>
                <label class="admin-field"><span>分段重叠长度</span><div class="admin-kb-number-field"><input v-model.number="knowledgeForm.chunkOverlap" type="number" min="0" :max="Math.floor(knowledgeForm.chunkSize / 2)" step="10" /><em>字符</em></div></label>
              </div>
              <div class="admin-kb-step-actions"><button class="admin-cancel-button" type="button" @click="goToKnowledgeStep('upload')">上一步</button><button class="admin-next-button" type="button" @click="goToKnowledgeStep('index')">下一步：索引设置</button></div>
            </section>
          </template>

          <template v-else-if="knowledgeCreateStep === 'index'">
            <section class="admin-kb-config-step">
              <header class="admin-knowledge-create-header"><div><span>步骤 3 / 4</span><h2>索引设置</h2><p>平台固定采用带语义向量的高质量索引。</p></div><button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeEditorDialog"><svg viewBox="0 0 24 24"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg></button></header>
              <article class="admin-kb-mode-card active"><span class="admin-kb-mode-icon">优</span><div><strong>高质量索引</strong><p>FTS5 全文索引与 Embedding 向量索引同时构建。</p></div><em>唯一模式</em></article>
              <label class="admin-field admin-kb-model-select"><span>Embedding 模型</span><select v-model="knowledgeForm.embeddingModel" :disabled="!embeddingModels.length"><option v-for="model in embeddingModels" :key="model.id" :value="model.id">{{ model.name }} · {{ model.model }}<template v-if="model.dim"> · {{ model.dim }} 维</template></option></select></label>
              <div v-if="!embeddingModels.length" class="admin-kb-model-empty">尚无启用的 Embedding 模型，请先配置模型。</div>
              <button class="admin-kb-config-model" type="button" @click="configureKnowledgeModel('embedding')">配置 Embedding 模型 →</button>
              <div class="admin-kb-step-actions"><button class="admin-cancel-button" type="button" @click="goToKnowledgeStep('chunk')">上一步</button><button class="admin-next-button" type="button" :disabled="!embeddingModels.length" @click="goToKnowledgeStep('retrieval')">下一步：检索设置</button></div>
            </section>
          </template>

          <template v-else-if="knowledgeCreateStep === 'retrieval'">
            <section class="admin-kb-config-step">
              <header class="admin-knowledge-create-header"><div><span>步骤 4 / 4</span><h2>检索设置</h2><p>平台固定使用全文与向量召回、RRF 融合及 Rerank 精排。</p></div><button class="admin-icon-button" type="button" aria-label="关闭弹窗" @click="closeEditorDialog"><svg viewBox="0 0 24 24"><path v-for="path in iconPath('close')" :key="path" :d="path" /></svg></button></header>
              <article class="admin-kb-mode-card active"><span class="admin-kb-mode-icon">混</span><div><strong>混合检索</strong><p>FTS5 与向量并行召回，经过 RRF 融合后使用 Rerank 模型精排。</p></div><em>唯一模式</em></article>
              <label class="admin-field admin-kb-model-select"><span>Rerank 模型</span><select v-model="knowledgeForm.rerankModel" :disabled="!rerankModels.length"><option v-for="model in rerankModels" :key="model.id" :value="model.id">{{ model.name }} · {{ model.model }}</option></select></label>
              <button class="admin-kb-config-model" type="button" @click="configureKnowledgeModel('rerank')">配置 Rerank 模型 →</button>
              <div class="admin-kb-setting-grid"><label class="admin-field"><span>Top K</span><input v-model.number="knowledgeForm.topK" type="number" min="1" max="50" /></label><label class="admin-field"><span>Score 阈值</span><input v-model.number="knowledgeForm.scoreThreshold" type="number" min="0" max="1" step="0.05" /></label></div>
              <p v-if="knowledgeCreateError" class="admin-catalog-error">{{ knowledgeCreateError }}</p>
              <div class="admin-kb-step-actions"><button class="admin-cancel-button" type="button" @click="goToKnowledgeStep('index')">上一步</button><button class="admin-next-button" type="button" :disabled="knowledgeCreateBusy || !rerankModels.length" @click="createKnowledgeFromUpload">{{ knowledgeCreateBusy ? "正在解析并建立索引…" : "创建知识库" }}</button></div>
            </section>
          </template>

          <template v-else>
            <section class="admin-knowledge-success">
              <button class="admin-icon-button admin-knowledge-success-close" type="button" aria-label="关闭弹窗" @click="closeEditorDialog">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('close')" :key="path" :d="path" />
                </svg>
              </button>
              <h2>
                <span>🎉</span>
                知识库已创建
              </h2>
              <p>我们自动为该知识库起了个名称，您也可以随时修改</p>

              <label class="admin-field">
                <span>知识库名称</span>
                <div class="admin-knowledge-name-field">
                  <span class="admin-knowledge-success-book"></span>
                  <input v-model="knowledgeForm.name" type="text" maxlength="32" />
                </div>
              </label>

              <div class="admin-success-file">
                <span>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path v-for="path in iconPath('file')" :key="path" :d="path" />
                  </svg>
                  {{ knowledgeCreateResult?.files?.length ? `${knowledgeCreateResult.files.length} 个文件已真实入库` : knowledgeForm.name }}
                  <em>标准</em>
                </span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path v-for="path in iconPath('check')" :key="path" :d="path" />
                </svg>
              </div>

              <dl class="admin-success-meta">
                <dt>已入库分段</dt>
                <dd>{{ (knowledgeCreateResult && knowledgeCreateResult.chunks) || 0 }} 段<template v-if="knowledgeCreateResult && knowledgeCreateResult.vectors">（已向量化 {{ knowledgeCreateResult.vectors }} 段）</template></dd>
                <dt>切块方式</dt>
                <dd>通用分段 · {{ knowledgeForm.chunkSize }} 字符 · 重叠 {{ knowledgeForm.chunkOverlap }} 字符</dd>
                <dt>Embedding</dt>
                <dd>{{ embeddingModels.find((model) => model.id === knowledgeForm.embeddingModel)?.name || knowledgeForm.embeddingModel }}</dd>
                <dt>检索方式</dt>
                <dd>混合检索 · Top {{ knowledgeForm.topK }} · {{ rerankModels.find((model) => model.id === knowledgeForm.rerankModel)?.name || knowledgeForm.rerankModel }}</dd>
              </dl>
            </section>
          </template>
        </div>
      </div>
      </Teleport>
    </main>

    <Teleport to="body">
      <div v-if="dbSchemaDialog" class="admin-modal-backdrop" style="z-index: 50;" @click.self="closeDbSchemaDialog">
        <section class="admin-editor-panel admin-modal-panel admin-db-schema-modal" role="dialog" aria-modal="true" aria-labelledby="db-schema-title">
          <header>
            <h2 id="db-schema-title">数据库表结构</h2>
            <button type="button" class="admin-icon-button" @click="closeDbSchemaDialog" aria-label="关闭弹窗">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-for="path in iconPath('close')" :key="path" :d="path" />
              </svg>
            </button>
          </header>
          <div class="admin-db-schema-body">
            <p v-if="dbSchemaLoading" style="text-align: center; color: #666; padding: 40px;">
              正在查询数据库表结构...
            </p>
            <p v-else-if="dbSchemaError" style="color: #ef4444; padding: 16px; background: #fef2f2; border-radius: 6px; margin-bottom: 16px;">
              {{ dbSchemaError }}
            </p>
            <div v-else-if="dbSchemaData">
              <p v-if="Array.isArray(dbSchemaData) && dbSchemaData.length === 0" style="text-align: center; color: #6b7280; padding: 40px;">
                当前账号未发现可访问的业务库表
              </p>
              <div v-if="typeof dbSchemaData === 'string'" style="white-space: pre-wrap; font-family: monospace; background: #f9fafb; padding: 16px; border-radius: 6px; font-size: 13px; line-height: 1.6;">{{ dbSchemaData }}</div>
              <div v-else-if="Array.isArray(dbSchemaData) && dbSchemaData.length" style="display: flex; flex-direction: column; gap: 16px;">
                <div v-for="(table, idx) in dbSchemaData" :key="idx" style="background: #f9fafb; border-radius: 8px; padding: 16px; border: 1px solid #e5e7eb;">
                  <h4 style="margin: 0 0 12px 0; font-size: 15px; font-weight: 600; color: #111827;">
                    {{ [table.database_name, table.table_name || table.name].filter(Boolean).join(".") || `表 ${idx + 1}` }}
                  </h4>
                  <div v-if="table.columns && Array.isArray(table.columns)" style="overflow-x: auto;">
                    <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                      <thead>
                        <tr style="background: #fff; border-bottom: 2px solid #d1d5db;">
                          <th style="padding: 8px; text-align: left; font-weight: 600; color: #374151;">列名</th>
                          <th style="padding: 8px; text-align: left; font-weight: 600; color: #374151;">类型</th>
                          <th style="padding: 8px; text-align: left; font-weight: 600; color: #374151;">可空</th>
                          <th style="padding: 8px; text-align: left; font-weight: 600; color: #374151;">默认值</th>
                          <th style="padding: 8px; text-align: left; font-weight: 600; color: #374151;">备注</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(col, colIdx) in table.columns" :key="colIdx" style="border-bottom: 1px solid #e5e7eb;">
                          <td style="padding: 8px; color: #111827; font-weight: 500;">{{ col.column_name || col.name }}</td>
                          <td style="padding: 8px; color: #6b7280; font-family: monospace;">{{ col.data_type || col.type }}</td>
                          <td style="padding: 8px; color: #6b7280;">{{ col.is_nullable || col.nullable || '-' }}</td>
                          <td style="padding: 8px; color: #6b7280; font-family: monospace;">{{ col.column_default || col.default || '-' }}</td>
                          <td style="padding: 8px; color: #6b7280;">{{ col.column_comment || col.comment || '-' }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <pre v-else style="margin: 0; white-space: pre-wrap; font-family: monospace; font-size: 12px; color: #4b5563;">{{ JSON.stringify(table, null, 2) }}</pre>
                </div>
              </div>
              <pre v-else style="white-space: pre-wrap; font-family: monospace; background: #f9fafb; padding: 16px; border-radius: 6px; font-size: 13px; line-height: 1.6; color: #374151;">{{ JSON.stringify(dbSchemaData, null, 2) }}</pre>
            </div>
          </div>
          <footer>
            <button type="button" class="admin-upload-button" @click="closeDbSchemaDialog">关闭</button>
          </footer>
        </section>
      </div>
    </Teleport>

  </div>
</template>
