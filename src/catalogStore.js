const COOKIE_NAME = "tsingluo_admin_catalog";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const skillColors = ["purple", "orange", "rose", "green", "blue", "teal", "amber", "indigo"];
const expertColors = ["teal", "blue", "violet", "green", "amber", "rose"];

export const defaultBrandSettings = {
  companyName: "TL-Agent",
  pageTitle: "TL-Agent Web",
  logoDataUrl: "",
  faviconDataUrl: "",
  updatedAt: ""
};

export const skillCategoryOptions = ["开发工具", "通讯协作", "效率提升", "数据分析", "内容创作", "综合办公", "环保合规"];

// 内置/打包技能(非业务,如 apple/creative/mlops…)统一归到这个保留大类。
export const SYSTEM_SKILL_CATEGORY = "系统/内置";

export const defaultSkillCategoryDomains = {
  "工艺运行": "水务业务",
  "水质监测": "水务业务",
  "环保合规": "水务业务",
  "设备运维": "水务业务",
  "报告交接": "水务业务",
  "内容创作": "通用能力",
  "文档办公": "通用能力",
  "信息研究": "通用能力",
  "沟通协作": "通用能力",
  "数据分析": "通用能力",
  "开发工具": "平台工具",
  "AI 与自动化": "平台工具",
  "AI 与模型": "平台工具",
  "自动化编排": "平台工具"
};

const skillDomainNames = new Set(["水务业务", "通用能力", "平台工具"]);

export function normalizeSkillCategoryDomains(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...defaultSkillCategoryDomains };
  }
  const normalized = {};
  for (const [rawCategory, rawDomain] of Object.entries(value)) {
    const category = String(rawCategory || "").trim();
    const domain = String(rawDomain || "").trim();
    if (!category || category.length > 32 || !skillDomainNames.has(domain)) continue;
    normalized[category] = domain;
  }
  return normalized;
}

export function normalizeSkillClassificationOverrides(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const normalized = {};
  for (const [rawName, rawClassification] of Object.entries(value)) {
    const name = String(rawName || "").trim();
    const domain = String(rawClassification?.domain || "").trim();
    const category = String(rawClassification?.category || "").trim();
    if (!name || name.length > 64 || !skillDomainNames.has(domain) || !category || category.length > 32) continue;
    normalized[name] = { domain, category };
  }
  return normalized;
}

// 归一化"技能分类表"(统一的分类来源,管理员维护、前台读取):
// 去空白/去重/保序、剔除保留大类;缺省(catalog 无此字段)时用 skillCategoryOptions 兜底。
export function normalizeSkillCategories(list) {
  if (!Array.isArray(list)) return [...skillCategoryOptions];
  const seen = new Set();
  const out = [];
  for (const c of list) {
    const name = String(c || "").trim();
    if (!name || name.length > 32 || name === SYSTEM_SKILL_CATEGORY || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}
export const knowledgeCategoryOptions = [
  "制度规范",
  "项目资料",
  "运行台账",
  "环保合规",
  "设备档案",
  "化验记录",
  "数据报表",
  "合同档案",
  "通用知识"
];
export const expertCategoryOptions = [
  "污水运营",
  "污水管网",
  "水质化验",
  "设备维保",
  "环保合规",
  "综合办公",
  "数据分析"
];

export function todayLabel() {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date());
}

export function makeInitials(name, fallback = "新") {
  const first = Array.from(String(name || "").trim())[0];
  return first ? first.toUpperCase() : fallback;
}

export function normalizeSkill(skill = {}) {
  const name = String(skill.name || "").trim();
  if (!name) return null;

  return {
    name,
    description: String(skill.description || "暂无描述，可稍后补充。").trim(),
    initials: String(skill.initials || makeInitials(name)).trim().slice(0, 2),
    color: skillColors.includes(skill.color) ? skill.color : "blue",
    category: String(skill.category || "效率提升").trim(),
    version: String(skill.version || "1.0.0").trim(),
    badge: String(skill.badge || "后台").trim(),
    enabled: skill.enabled !== false,
    uploadedFile: String(skill.uploadedFile || "").trim(),
    updatedAt: String(skill.updatedAt || todayLabel()).trim(),
    source: String(skill.source || "admin").trim()
  };
}

export function normalizeExpert(expert = {}) {
  const name = String(expert.name || "").trim();
  const role = String(expert.role || "").trim();
  if (!name || !role) return null;

  const team = expert.team && typeof expert.team === "object" ? expert.team : {};

  return {
    name,
    role,
    category: String(expert.category || "综合办公").trim(),
    description: String(expert.description || "暂无描述，可稍后补充。").trim(),
    color: expertColors.includes(expert.color) ? expert.color : "teal",
    initials: String(expert.initials || makeInitials(name)).trim().slice(0, 2),
    tags: Array.isArray(expert.tags) && expert.tags.length ? expert.tags : [expert.category || "综合办公", role],
    enabled: expert.enabled !== false,
    // —— 专家配置五层（阶段1点亮①②与输出格式；③④⑤先留空，后续阶段接入）——
    rolePrompt: String(expert.rolePrompt || "").trim(), // ① 人设
    methodology: String(expert.methodology || "").trim(), // ② 方法论 / SOP
    outputSchema: String(expert.outputSchema || "").trim(), // 输出格式约束
    toolsets: Array.isArray(expert.toolsets) ? expert.toolsets : [], // ③ 工具链/工具集（阶段2）
    skills: Array.isArray(expert.skills) ? expert.skills.map((s) => String(s).trim()).filter(Boolean) : [], // ③ 技能（阶段B）
    knowledgeBases: Array.isArray(expert.knowledgeBases) ? expert.knowledgeBases : [], // ④ RAG（阶段3）
    team: {
      // ⑤ 专家团（阶段4）：团长 + 团员专家名
      leader: String(team.leader || "").trim(),
      members: Array.isArray(team.members) ? team.members.map((m) => String(m).trim()).filter(Boolean) : []
    },
    updatedAt: String(expert.updatedAt || todayLabel()).trim(),
    source: String(expert.source || "admin").trim()
  };
}

/**
 * 把一个专家的"人设 + 方法论 + 输出格式"合成为发给后端的 system prompt（instructions）。
 * 缺人设时用 role/description 兜底合成，保证任何专家被召唤都有像样的身份。
 * ③工具链/④知识库/⑤专家团 不在此处（由后续阶段在 run 层接入）。
 */
export function composeExpertInstructions(expert) {
  if (!expert) return "";
  const parts = [];

  const rolePrompt = String(expert.rolePrompt || "").trim();
  if (rolePrompt) {
    parts.push(rolePrompt);
  } else {
    // 兜底人设：未单独配人设时，用职称+描述合成
    const role = String(expert.role || expert.name || "专家").trim();
    const desc = String(expert.description || "").trim();
    parts.push(`你是${role}。${desc}\n请以该领域资深专家的专业度、严谨度和口吻回答，超出该领域时如实说明。`);
  }

  const methodology = String(expert.methodology || "").trim();
  if (methodology) {
    parts.push(`# 工作方法（请严格按此方法论分步推进，不要跳步）\n${methodology}`);
  }

  const outputSchema = String(expert.outputSchema || "").trim();
  if (outputSchema) {
    parts.push(`# 输出要求\n${outputSchema}`);
  }

  return parts.join("\n\n").trim();
}

export function normalizeKnowledgeBase(knowledgeBase = {}) {
  const name = String(knowledgeBase.name || "").trim();
  if (!name) return null;

  return {
    name,
    description: String(knowledgeBase.description || "暂无描述，可稍后补充。").trim(),
    category: String(knowledgeBase.category || "通用知识").trim(),
    owner: String(knowledgeBase.owner || "后台管理员").trim(),
    documentCount: Math.max(0, Number.parseInt(knowledgeBase.documentCount, 10) || 0),
    scope: String(knowledgeBase.scope || "面向全员可检索使用。").trim(),
    initials: String(knowledgeBase.initials || makeInitials(name)).trim().slice(0, 2),
    color: skillColors.includes(knowledgeBase.color) ? knowledgeBase.color : "teal",
    enabled: knowledgeBase.enabled !== false,
    uploadedFile: String(knowledgeBase.uploadedFile || "").trim(),
    chunkSize: Math.max(100, Math.min(4000, Number.parseInt(knowledgeBase.chunkSize, 10) || 500)),
    chunkOverlap: Math.max(0, Math.min(1000, Number.parseInt(knowledgeBase.chunkOverlap, 10) || 80)),
    embeddingModel: String(knowledgeBase.embeddingModel || "bge-m3").trim(),
    rerankModel: String(knowledgeBase.rerankModel || "bge-reranker-v2-m3").trim(),
    topK: Math.max(1, Math.min(50, Number.parseInt(knowledgeBase.topK, 10) || 5)),
    scoreThreshold: Math.max(0, Math.min(1, Number.parseFloat(knowledgeBase.scoreThreshold) || 0)),
    updatedAt: String(knowledgeBase.updatedAt || todayLabel()).trim(),
    source: String(knowledgeBase.source || "admin").trim()
  };
}

// 专家团:一等实体(与专家平级)。团长(orchestrator) + 成员专家。
export function normalizeTeam(team = {}) {
  const name = String(team.name || "").trim();
  if (!name) return null;

  return {
    name,
    description: String(team.description || "暂无描述，可稍后补充。").trim(),
    category: String(team.category || "综合办公").trim(),
    owner: String(team.owner || "后台管理员").trim(),
    color: expertColors.includes(team.color) ? team.color : "teal",
    initials: String(team.initials || makeInitials(name)).trim().slice(0, 2),
    members: Array.isArray(team.members) ? team.members.map((m) => String(m).trim()).filter(Boolean) : [],
    leaderPrompt: String(team.leaderPrompt || "").trim(), // 团长编排说明(可选;后端会补默认编排指令)
    tags: Array.isArray(team.tags) && team.tags.length ? team.tags : [],
    enabled: team.enabled !== false,
    updatedAt: String(team.updatedAt || todayLabel()).trim(),
    source: String(team.source || "admin").trim()
  };
}

/** 团长的 system prompt(可选额外编排说明);成员套件与默认编排指令由后端 _compose_team_preamble 补。 */
export function composeTeamInstructions(team) {
  return team && team.leaderPrompt ? String(team.leaderPrompt).trim() : "";
}

export function normalizeBrandSettings(brand = {}) {
  const rawCompanyName = String(brand.companyName || defaultBrandSettings.companyName).trim();
  const companyName = rawCompanyName === "TsingluoAI" ? defaultBrandSettings.companyName : rawCompanyName;
  const rawPageTitle = String(brand.pageTitle || `${companyName} Web`).trim();
  const pageTitle = rawPageTitle === "TsingluoAI Web" ? defaultBrandSettings.pageTitle : rawPageTitle;

  return {
    companyName: companyName || defaultBrandSettings.companyName,
    pageTitle: pageTitle || defaultBrandSettings.pageTitle,
    logoDataUrl: String(brand.logoDataUrl || "").trim(),
    faviconDataUrl: String(brand.faviconDataUrl || "").trim(),
    updatedAt: String(brand.updatedAt || "").trim()
  };
}

export function mergeByName(items) {
  const seen = new Set();
  const merged = [];

  for (const item of items) {
    const key = String(item?.name || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }

  return merged;
}

export function normalizeCatalog(catalog = {}) {
  const skillCategoryDomains = normalizeSkillCategoryDomains(catalog.skillCategoryDomains);
  return {
    brand: normalizeBrandSettings(catalog.brand),
    skills: mergeByName((catalog.skills || []).map(normalizeSkill).filter(Boolean)),
    knowledgeBases: mergeByName((catalog.knowledgeBases || []).map(normalizeKnowledgeBase).filter(Boolean)),
    experts: mergeByName((catalog.experts || []).map(normalizeExpert).filter(Boolean)),
    teams: mergeByName((catalog.teams || []).map(normalizeTeam).filter(Boolean)),
    skillCategories: normalizeSkillCategories(catalog.skillCategories), // 兼容前台市场和技能目录
    skillCategoryDomains,
    skillClassificationOverrides: normalizeSkillClassificationOverrides(catalog.skillClassificationOverrides)
  };
}

export function readAdminCatalog() {
  if (typeof document === "undefined") return normalizeCatalog();

  const cookie = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${COOKIE_NAME}=`));

  if (!cookie) return normalizeCatalog();

  try {
    const value = decodeURIComponent(cookie.slice(COOKIE_NAME.length + 1));
    return normalizeCatalog(JSON.parse(value));
  } catch {
    return normalizeCatalog();
  }
}

export function writeAdminCatalog(catalog) {
  const normalized = normalizeCatalog(catalog);

  if (typeof document !== "undefined") {
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(normalized))}; Max-Age=${COOKIE_MAX_AGE}; Path=/; SameSite=Lax`;
  }

  return normalized;
}

// ── 后端全局目录(管理员写、全员读) ─────────────────────────────
// GET /api/catalog 任何已认证请求可读;PUT 仅管理员工号。Bearer 由 proxy 注入。
const CATALOG_API = "/api/catalog";

/** 从后端拉取全局管理目录。失败/为空时返回归一化后的空目录(种子仍在组件侧兜底)。 */
export async function fetchAdminCatalog() {
  try {
    const res = await fetch(CATALOG_API, { headers: { Accept: "application/json" } });
    if (!res.ok) return normalizeCatalog();
    const json = await res.json();
    const data = json && json.data ? json.data : json;
    return normalizeCatalog(data && typeof data === "object" ? data : {});
  } catch {
    return normalizeCatalog();
  }
}

/** 管理员保存全局目录(PUT)。adminId=管理员工号(X-Hermes-Session-Key)。失败抛错。 */
export async function saveAdminCatalog(catalog, adminId) {
  const normalized = normalizeCatalog(catalog);
  const res = await fetch(CATALOG_API, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify({ data: normalized })
  });
  if (!res.ok) {
    let msg = `保存失败 ${res.status}`;
    try {
      const j = await res.json();
      msg = (j && j.error && j.error.message) || msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return normalized;
}
