// 与 Hermes-2 后端 /v1/runs + SSE 的对接客户端。
//
// 设计要点:
//  - 只发相对路径 /v1/...,由 vite proxy(开发) / nginx(生产) 转发到 Hermes。
//  - Authorization(Bearer key) 由 proxy 注入,前端不持有 key,也天然无跨域。
//  - 登录态由后端 HttpOnly cookie 决定；X-Hermes-Session-Key 仅作为记忆 scope / 兼容参数。
//  - SSE 用 fetch + ReadableStream 解析:原生 EventSource 不支持自定义请求头,
//    没法带 X-Hermes-Session-Key,所以必须手动读流。

function sessionIdentityHeaders(sessionKey, extra = {}) {
  return {
    ...extra,
    ...(sessionKey
      ? {
          "X-Hermes-Session-Key": sessionKey,
          "X-Hermes-Expected-User": sessionKey
        }
      : {})
  };
}

const JSON_GZIP_THRESHOLD_BYTES = 512 * 1024;

async function jsonRequestBody(payload) {
  const json = JSON.stringify(payload);
  if (typeof CompressionStream !== "function" || new Blob([json]).size < JSON_GZIP_THRESHOLD_BYTES) {
    return { body: json, headers: {} };
  }
  try {
    const compressed = new Blob([json])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    return {
      body: await new Response(compressed).blob(),
      headers: { "Content-Encoding": "gzip" }
    };
  } catch {
    // 压缩能力异常时保持旧浏览器的原始 JSON 请求路径。
    return { body: json, headers: {} };
  }
}

async function structuredRunError(response, fallback) {
  const body = await response.json().catch(() => ({}));
  const detail = body?.error && typeof body.error === "object" ? body.error : {};
  const error = new Error(detail.message || fallback);
  error.status = response.status;
  error.code = String(detail.code || "unknown");
  error.retryable = detail.retryable !== false;
  error.action = String(detail.action || "retry");
  return error;
}

/**
 * 启动一次 run,返回 run_id。
 * @param {{input:string, sessionId:string, conversationHistory?:Array, sessionKey:string}} opts
 */
export async function startRun({ input, sessionId, conversationHistory, sessionKey, model, instructions, toolsets, skills, skillInputs, teamMembers, knowledgeBases, attachmentIds, captureWorkflow }) {
  const body = {
    input,
    session_id: sessionId,
    conversation_history: conversationHistory || [],
  };
  // 前台只选择模型；后端按 id 映射到服务器已配置的 provider 凭据。
  if (model) body.model = model;
  // 专家人设/方法论合成的 system prompt(可选)。后端 /v1/runs 已支持 instructions。
  if (instructions) body.instructions = instructions;
  // 专家工具链(可选):按 run 收窄工具集。后端做"请求∩平台默认"交集。
  if (Array.isArray(toolsets) && toolsets.length) body.toolsets = toolsets;
  // 专家技能(可选):后端按名加载技能内容并拼进 system prompt。
  if (Array.isArray(skills) && skills.length) body.skills = skills;
  if (skillInputs && typeof skillInputs === "object" && Object.keys(skillInputs).length) {
    body.skill_inputs = skillInputs;
  }
  // 专家团(可选):成员完整配置,后端组装团长前导 + 自动加 delegation 工具集。
  if (Array.isArray(teamMembers) && teamMembers.length) body.team_members = teamMembers;
  // 知识库(可选,阶段3a):授权这些公共库供本次 run 检索,后端确保 kb_search 工具可用 + 注入范围。
  if (Array.isArray(knowledgeBases) && knowledgeBases.length) body.knowledge_bases = knowledgeBases;
  if (Array.isArray(attachmentIds) && attachmentIds.length) body.attachment_ids = attachmentIds;
  if (captureWorkflow === true) body.capture_workflow = true;
  const res = await fetch("/v1/runs", {
    method: "POST",
    headers: sessionIdentityHeaders(sessionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw await structuredRunError(res, `启动失败 ${res.status}`);
  }
  const data = await res.json();
  return data.run_id;
}

/** 读取后端保存的真实 run 状态，供工作面板与 SSE 断线恢复使用。 */
export async function fetchRunStatus(runId, sessionKey) {
  const res = await fetch(`/v1/runs/${encodeURIComponent(runId)}`, {
    headers: sessionIdentityHeaders(sessionKey),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error((json.error && json.error.message) || `读取运行状态失败 ${res.status}`);
    error.status = res.status;
    error.code = json.error && json.error.code;
    throw error;
  }
  return json;
}

/** Resolve one owner-scoped generated file for history-link compatibility. */
export async function fetchArtifactMetadata(artifactId, sessionKey) {
  const res = await fetch(`/api/artifacts/${encodeURIComponent(artifactId)}`, {
    headers: sessionIdentityHeaders(sessionKey),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `读取文件信息失败 ${res.status}`);
  return json.artifact || null;
}

function attachmentHeaders(sessionKey, extra = {}) {
  return sessionIdentityHeaders(sessionKey, extra);
}

async function attachmentJson(res, fallback) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `${fallback} ${res.status}`);
  return json;
}

/** 分片上传单个附件，并等待服务端解析完成。 */
export async function uploadAttachment({ sessionKey, sessionId, file, onProgress }) {
  const initRes = await fetch("/api/attachment-uploads", {
    method: "POST",
    headers: attachmentHeaders(sessionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({ session_id: sessionId, name: file.name, size: file.size, type: file.type || "" })
  });
  const state = await attachmentJson(initRes, "初始化附件上传失败");
  const uploaded = new Set(state.uploaded_chunks || []);
  const chunkSize = state.chunk_bytes;
  for (let index = 0; index < state.chunk_count; index += 1) {
    if (uploaded.has(index)) continue;
    const start = index * chunkSize;
    const chunk = file.slice(start, Math.min(file.size, start + chunkSize));
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await fetch(`/api/attachment-uploads/${encodeURIComponent(sessionId)}/${state.upload_id}/chunks/${index}`, {
          method: "PUT",
          headers: attachmentHeaders(sessionKey, { "Content-Type": "application/octet-stream" }),
          body: chunk
        });
        await attachmentJson(res, "附件分片上传失败");
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) throw lastError;
    onProgress?.(Math.round(((index + 1) / state.chunk_count) * 90));
  }
  const completeRes = await fetch(`/api/attachment-uploads/${encodeURIComponent(sessionId)}/${state.upload_id}/complete`, {
    method: "POST",
    headers: attachmentHeaders(sessionKey)
  });
  const attachment = await attachmentJson(completeRes, "附件合并失败");
  onProgress?.(95);
  for (let attempt = 0; attempt < 1200; attempt += 1) {
    const page = await fetchAttachments({ sessionKey, sessionId, page: 1, pageSize: 100 });
    const current = (page.data || []).find((item) => item.id === attachment.id);
    if (current?.status === "ready") {
      onProgress?.(100);
      return current;
    }
    if (current?.status === "failed") throw new Error(current.error || `附件「${file.name}」解析失败`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`附件「${file.name}」解析超时`);
}

export async function fetchAttachments({ sessionKey, sessionId, page = 1, pageSize = 20 }) {
  const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  const res = await fetch(`/api/attachments/${encodeURIComponent(sessionId)}?${params}`, {
    headers: attachmentHeaders(sessionKey, { Accept: "application/json" })
  });
  return attachmentJson(res, "附件列表加载失败");
}

/** 拉取后端可用工具集(GET /v1/toolsets),给管理端"专家工具链"选择器用。
 *  返回 [{name,label,description,enabled,tools}]。 */
export async function fetchToolsets() {
  try {
    const res = await fetch("/v1/toolsets", { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** 拉取后端真实技能(GET /v1/skills),给管理端"专家技能"选择器用。
 *  返回 [{name,description,category}]。 */
export async function fetchSkills(sessionKey) {
  const res = await fetch("/v1/skills", {
    cache: "no-store",
    headers: sessionIdentityHeaders(sessionKey, { Accept: "application/json" })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `请求失败 ${res.status}`);
  if (!Array.isArray(json.data)) throw new Error("响应格式错误");
  return json.data;
}

/** 把一次已完成的业务查询保存为当前用户的个人工作流 Skill。 */
export async function saveBusinessWorkflowSkill(sessionKey, payload) {
  const res = await fetch("/api/business-workflows", {
    method: "POST",
    headers: sessionIdentityHeaders(sessionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload || {})
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || json.error || `保存失败 ${res.status}`);
  return json;
}

/** 删除当前用户一个已卸载的个人业务工作流 Skill。 */
export async function deleteBusinessWorkflowSkill(sessionKey, workflowId) {
  const res = await fetch(`/api/business-workflows/${encodeURIComponent(workflowId)}`, {
    method: "DELETE",
    headers: sessionIdentityHeaders(sessionKey)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || json.error || `删除失败 ${res.status}`);
  return json;
}

export async function fetchBusinessWorkflowCategories(sessionKey) {
  const response = await fetch("/api/business-workflow-categories", {
    cache: "no-store",
    headers: businessSystemHeaders(sessionKey)
  });
  const body = await businessSystemResponse(response, "加载个人 Skill 分类失败");
  return {
    categories: Array.isArray(body.categories) ? body.categories : [],
    defaultCategoryId: String(body.default_category_id || "")
  };
}

export async function createBusinessWorkflowCategory(sessionKey, name) {
  const response = await fetch("/api/business-workflow-categories", {
    method: "POST",
    headers: businessSystemHeaders(sessionKey, true),
    body: JSON.stringify({ name })
  });
  return businessSystemResponse(response, "新增个人 Skill 分类失败");
}

export async function renameBusinessWorkflowCategory(sessionKey, categoryId, name) {
  const response = await fetch(`/api/business-workflow-categories/${encodeURIComponent(categoryId)}`, {
    method: "PATCH",
    headers: businessSystemHeaders(sessionKey, true),
    body: JSON.stringify({ name })
  });
  return businessSystemResponse(response, "修改个人 Skill 分类失败");
}

export async function deleteBusinessWorkflowCategory(sessionKey, categoryId) {
  const response = await fetch(`/api/business-workflow-categories/${encodeURIComponent(categoryId)}`, {
    method: "DELETE",
    headers: businessSystemHeaders(sessionKey)
  });
  return businessSystemResponse(response, "删除个人 Skill 分类失败");
}

export async function updateBusinessWorkflowCategory(sessionKey, workflowId, categoryId) {
  const response = await fetch(`/api/business-workflows/${encodeURIComponent(workflowId)}`, {
    method: "PATCH",
    headers: businessSystemHeaders(sessionKey, true),
    body: JSON.stringify({ category_id: categoryId })
  });
  return businessSystemResponse(response, "修改 Skill 分类失败");
}

// ── 用户自助技能("安装"集合,按工号隔离;opt-in) ──────────────────────

/** 拉取当前工号已安装的技能名列表(GET /api/my-skills)。 */
export async function fetchMySkills(sessionKey) {
  const res = await fetch("/api/my-skills", {
    headers: { Accept: "application/json", ...(sessionKey ? { "X-Hermes-Session-Key": sessionKey } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `请求失败 ${res.status}`);
  if (!Array.isArray(json.data)) throw new Error("响应格式错误");
  return json.data;
}

/** 覆盖当前工号已安装的技能名列表(PUT /api/my-skills)。失败抛错。 */
export async function saveMySkills(sessionKey, skills) {
  const res = await fetch("/api/my-skills", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(sessionKey ? { "X-Hermes-Session-Key": sessionKey } : {})
    },
    body: JSON.stringify({ skills: Array.isArray(skills) ? skills : [] })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `保存失败 ${res.status}`);
  return json;
}

// ── 用户账号偏好 / 帮助与反馈 ─────────────────────────────────────

/** 使用工号 + 密码登录，后端签发 HttpOnly session cookie。 */
export async function loginWebUser(employeeId, password) {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ employee_id: employeeId, password })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `登录失败 ${res.status}`);
  return json.data;
}

/** 读取当前 session 用户。未登录会抛错。 */
export async function fetchCurrentWebUser() {
  const res = await fetch("/api/auth/me", {
    headers: { Accept: "application/json" },
    credentials: "same-origin"
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `登录态无效 ${res.status}`);
  return json.data;
}

/** 退出当前 session。 */
export async function logoutWebUser() {
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin"
  }).catch(() => {});
}

/** 管理端登录，后端签发独立的管理员 HttpOnly session cookie。 */
export async function loginAdminUser(employeeId, password) {
  const res = await fetch("/api/admin/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ employee_id: employeeId, password })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `登录失败 ${res.status}`);
  return json.data;
}

/** 读取当前管理员 session。 */
export async function fetchCurrentAdminUser() {
  const res = await fetch("/api/admin/auth/me", {
    headers: { Accept: "application/json" },
    credentials: "same-origin"
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `登录态无效 ${res.status}`);
  return json.data;
}

/** 只退出管理员 session，不影响同一浏览器中的前台用户。 */
export async function logoutAdminUser() {
  await fetch("/api/admin/auth/logout", {
    method: "POST",
    credentials: "same-origin"
  }).catch(() => {});
}

/** 管理员读取用户白名单。 */
export async function fetchWebUsers(adminId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    const text = String(value ?? "").trim();
    if (text) query.set(key, text);
  });
  const res = await fetch(`/api/users${query.toString() ? `?${query.toString()}` : ""}`, {
    headers: { Accept: "application/json", "X-Hermes-Session-Key": adminId }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `加载用户失败 ${res.status}`);
  return {
    data: Array.isArray(json.data) ? json.data : [],
    page: Number(json.page || params.page || 1),
    total: Number(json.total ?? (Array.isArray(json.data) ? json.data.length : 0)),
    pageCount: Number(json.page_count || 1)
  };
}

/** 管理员分页查看全部用户沉淀的个人业务工作流 Skill。 */
export async function fetchAdminBusinessWorkflows(adminId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    const text = String(value ?? "").trim();
    if (text) query.set(key, text);
  });
  const res = await fetch(
    `/api/admin/business-workflows${query.toString() ? `?${query.toString()}` : ""}`,
    {
      cache: "no-store",
      headers: { Accept: "application/json", "X-Hermes-Session-Key": adminId }
    }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `加载用户自建技能失败 ${res.status}`);
  return {
    data: Array.isArray(json.data) ? json.data : [],
    page: Number(json.page || params.page || 1),
    total: Number(json.total ?? 0),
    totalAll: Number(json.total_all ?? 0),
    pageCount: Number(json.page_count || 1),
    categories: Array.isArray(json.categories) ? json.categories : []
  };
}

export async function createWebUser(adminId, payload) {
  const res = await fetch("/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Hermes-Session-Key": adminId },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `新增用户失败 ${res.status}`);
  return json.data;
}

export async function updateWebUser(adminId, employeeId, payload) {
  const res = await fetch(`/api/users/${encodeURIComponent(employeeId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Hermes-Session-Key": adminId },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `更新用户失败 ${res.status}`);
  return json.data;
}

export async function deleteWebUser(adminId, employeeId) {
  const res = await fetch(`/api/users/${encodeURIComponent(employeeId)}`, {
    method: "DELETE",
    headers: { "X-Hermes-Session-Key": adminId }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `删除用户失败 ${res.status}`);
  return json;
}

export async function resetWebUserPassword(adminId, employeeId, password) {
  const res = await fetch(`/api/users/${encodeURIComponent(employeeId)}/password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Hermes-Session-Key": adminId },
    body: JSON.stringify({ password })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `重置密码失败 ${res.status}`);
  return json.data;
}

/** 拉取当前工号的界面偏好。 */
export async function fetchUserPreferences(sessionKey) {
  const res = await fetch("/api/user-preferences", {
    headers: {
      Accept: "application/json",
      ...(sessionKey ? { "X-Hermes-Session-Key": sessionKey } : {})
    }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `加载偏好失败 ${res.status}`);
  return json.data || { locale: "zh-CN" };
}

/** 保存当前工号的界面语言。 */
export async function saveUserPreferences(sessionKey, preferences) {
  const res = await fetch("/api/user-preferences", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(sessionKey ? { "X-Hermes-Session-Key": sessionKey } : {})
    },
    body: JSON.stringify(preferences || {})
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `保存偏好失败 ${res.status}`);
  return json.data || preferences;
}

/** 提交站内意见反馈，后端按当前工号记录。 */
export async function submitUserFeedback(sessionKey, feedback) {
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(sessionKey ? { "X-Hermes-Session-Key": sessionKey } : {})
    },
    body: JSON.stringify(feedback || {})
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `提交反馈失败 ${res.status}`);
  return json;
}

/** 管理员读取站内反馈列表。 */
export async function fetchUserFeedback(adminId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    const text = String(value ?? "").trim();
    if (text) query.set(key, text);
  });
  const res = await fetch(`/api/feedback${query.toString() ? `?${query.toString()}` : ""}`, {
    headers: {
      Accept: "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `加载反馈失败 ${res.status}`);
  return {
    data: Array.isArray(json.data) ? json.data : [],
    page: Number(json.page || params.page || 1),
    total: Number(json.total ?? (Array.isArray(json.data) ? json.data.length : 0)),
    pageCount: Number(json.page_count || 1),
    counts: json.counts || null
  };
}

export async function updateUserFeedbackStatus(adminId, feedbackId, status) {
  const res = await fetch(`/api/feedback/${encodeURIComponent(feedbackId)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify({ status })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `更新反馈状态失败 ${res.status}`);
  return json.data;
}

// ── 网页建"文本 SOP 技能"(仅管理员;含正文,供编辑/删除) ──────────────

/** 列网页建技能含正文(GET /api/skills,仅管理员)。返回 [{name,description,category,version,content}]。 */
export async function fetchManagedSkills(adminId) {
  try {
    const res = await fetch("/api/skills", {
      headers: { Accept: "application/json", ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

function skillRequestError(json, status, fallback) {
  const error = new Error((json.error && json.error.message) || fallback);
  error.status = status;
  error.code = String((json.error && json.error.code) || "");
  return error;
}

/** 新建文本 SOP 技能(仅管理员)。payload: {display_name, description, category?, version?, content}。失败抛错。 */
export async function createSkill(adminId, payload) {
  const res = await fetch("/api/skills", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw skillRequestError(json, res.status, `新建失败 ${res.status}`);
  return json;
}

/** 编辑网页建技能(仅管理员;只能改 web_managed)。display_name 可改，内部 name 不变。 */
export async function updateSkill(adminId, name, payload) {
  const res = await fetch(`/api/skills/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw skillRequestError(json, res.status, `保存失败 ${res.status}`);
  return json;
}

/** 查询网页技能全部历史版本；普通用户不调用该接口。 */
export async function fetchSkillVersions(adminId, name) {
  const res = await fetch(`/api/skills/${encodeURIComponent(name)}/versions`, {
    headers: { Accept: "application/json", ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `加载版本失败 ${res.status}`);
  return {
    activeVersion: String(json.active_version || ""),
    versions: Array.isArray(json.data) ? json.data : []
  };
}

/** 将指定历史快照切换为当前生效版本；不会删除任何较新版本。 */
export async function rollbackSkill(adminId, name, version) {
  const res = await fetch(`/api/skills/${encodeURIComponent(name)}/rollback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify({ version })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `回退失败 ${res.status}`);
  return json;
}

/** 删除网页建技能(仅管理员;只能删 web_managed)。 */
export async function deleteSkill(adminId, name) {
  const res = await fetch(`/api/skills/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error((json.error && json.error.message) || `删除失败 ${res.status}`);
  }
  return res.json().catch(() => ({}));
}

// ── 新增工具:MCP(全局,管理员) + 自写插件重载 ───────────────────────

/** 列已配置的 MCP 服务。stdio 只返回安全摘要，不暴露服务器命令或凭据。 */
export async function fetchMcpServers() {
  try {
    const res = await fetch("/api/mcp-servers", { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** 列出可绑定到技能的安全数据库服务器连接摘要；响应不包含密码。 */
export async function fetchDatabaseConnections() {
  try {
    const res = await fetch("/api/db-connections", { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

// ── 数据库服务器连接管理:中心注册表,技能按连接 ID 引用 ───────────────
// 密码只随请求进入后端凭据池,不会返回;响应恒脱敏(password_configured 标记)。

/** 读取中心数据库连接注册表(GET /api/db-profiles,仅管理员)。响应不含密码。 */
export async function fetchDbProfiles(adminId = "") {
  try {
    const res = await fetch("/api/db-profiles", { headers: {
      Accept: "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** 新增数据库连接(仅管理员)。密码仅随请求进入后端凭据池,不会返回。 */
export async function createDbProfile(adminId, payload) {
  const res = await fetch("/api/db-profiles", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `新增数据库失败 ${res.status}`);
  return json;
}

/** 更新数据库连接(仅管理员)。password 留空表示保留后端现有凭据;id 不可修改。 */
export async function updateDbProfile(adminId, id, payload) {
  const res = await fetch(`/api/db-profiles/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `保存数据库失败 ${res.status}`);
  return json;
}

/** 删除数据库连接(仅管理员)。被技能引用时后端返回 409。 */
export async function deleteDbProfile(adminId, id) {
  const res = await fetch(`/api/db-profiles/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `删除数据库失败 ${res.status}`);
  return json;
}

/** 查看数据库表结构(仅管理员)。调用 MCP schema 工具获取表信息。 */
export async function fetchDbProfileSchema(adminId, id) {
  const res = await fetch(`/api/db-profiles/${encodeURIComponent(id)}/schema`, {
    method: "GET",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `查询表结构失败 ${res.status}`);
  return json;
}

/** 新增 url 型 MCP(仅管理员)。payload: {name, url, headers?}。失败抛错。 */
export async function addMcpServer(adminId, payload) {
  const res = await fetch("/api/mcp-servers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `新增失败 ${res.status}`);
  return json;
}

async function commandMcpRequest(path, adminId, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}),
      ...(options.headers || {})
    }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error((json.error && json.error.message) || `MCP 操作失败 ${res.status}`);
    error.code = json.error && json.error.code;
    error.details = json.error || json;
    throw error;
  }
  return json;
}

/** 解析并固定命令 MCP 配置；只返回环境变量名称，不返回值。 */
export function previewCommandMcps(adminId, config) {
  return commandMcpRequest("/api/mcp-commands/preview", adminId, {
    method: "POST",
    body: JSON.stringify({ config })
  });
}

/** 经密码、名称、风险和文件权限逐项确认后导入命令 MCP。 */
export function importCommandMcps(adminId, payload) {
  return commandMcpRequest("/api/mcp-commands/import", adminId, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export function fetchMcpReferences(adminId, name) {
  return commandMcpRequest(`/api/mcp-servers/${encodeURIComponent(name)}/references`, adminId)
    .then((json) => Array.isArray(json.data) ? json.data : []);
}

export function fetchCommandMcpAccessRequests(adminId) {
  return commandMcpRequest("/api/mcp-commands/access-requests", adminId)
    .then((json) => Array.isArray(json.data) ? json.data : []);
}

export function grantCommandMcpAccess(adminId, name, payload) {
  return commandMcpRequest(`/api/mcp-commands/${encodeURIComponent(name)}/access`, adminId, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

/** 删除一个 MCP(仅管理员)。 */
export async function deleteMcpServer(adminId, name, payload = null) {
  const res = await fetch(`/api/mcp-servers/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: {
      ...(payload ? { "Content-Type": "application/json" } : {}),
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    ...(payload ? { body: JSON.stringify(payload) } : {})
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error((json.error && json.error.message) || `删除失败 ${res.status}`);
    error.code = json.error && json.error.code;
    error.details = json.error || json;
    throw error;
  }
  return json;
}

/** 重载 ~/.hermes/plugins 下的自写插件(仅管理员)。 */
export async function reloadPlugins(adminId) {
  const res = await fetch("/api/plugins/reload", {
    method: "POST",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `重载失败 ${res.status}`);
  return json;
}

/** 列服务器已发现插件(GET /api/plugins)。返回 PluginManager introspection 清单。 */
export async function fetchPlugins() {
  try {
    const res = await fetch("/api/plugins", { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** 读取后台全局发布记录(GET /api/publish-logs)。 */
export async function fetchPublishLogs() {
  try {
    const res = await fetch("/api/publish-logs", { headers: { Accept: "application/json" } });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** 追加一条后台发布记录(POST /api/publish-logs,仅管理员)。 */
export async function createPublishLog(adminId, payload) {
  const res = await fetch("/api/publish-logs", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `发布记录写入失败 ${res.status}`);
  return json;
}

// ── 模型管理:后台配置,前台只读选择 ─────────────────────────────

// 概览分析接口尚未实现时返回 null，页面使用明确标记的模拟数据。
async function fetchDashboardMetric(path) {
  try {
    const res = await fetch(path, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const json = await res.json();
    return json && json.data ? json.data : null;
  } catch {
    return null;
  }
}

/** Agent 调用趋势(GET /api/dashboard/agent-trend?range=24h|7d|30d)。 */
export function fetchAgentCallTrend(range = "7d") {
  return fetchDashboardMetric(`/api/dashboard/agent-trend?range=${encodeURIComponent(range)}`);
}

/** 模型实际调用占比(GET /api/dashboard/model-usage-share)。 */
export function fetchModelUsageShare() {
  return fetchDashboardMetric("/api/dashboard/model-usage-share");
}

/** 知识库命中率(GET /api/dashboard/kb-hit-rates)。 */
export function fetchKnowledgeHitRates() {
  return fetchDashboardMetric("/api/dashboard/kb-hit-rates");
}

/** 概览顶部统计的统一服务端口径。 */
export function fetchDashboardSummary() {
  return fetchDashboardMetric("/api/dashboard/summary");
}

async function monitoringRequest(adminId, path, options = {}) {
  const headers = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
  };
  const response = await fetch(path, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
    credentials: "same-origin"
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((json.error && json.error.message) || `监控接口请求失败 ${response.status}`);
  }
  return json.data;
}

export function fetchMonitoringSummary(adminId, range = "7d") {
  return monitoringRequest(adminId, `/api/monitoring/summary?range=${encodeURIComponent(range)}`);
}

export function fetchMonitoringRuns(adminId, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined) query.set(key, String(value));
  });
  return monitoringRequest(adminId, `/api/monitoring/runs?${query.toString()}`);
}

export function fetchMonitoringRunTrace(adminId, runId) {
  return monitoringRequest(
    adminId,
    `/api/monitoring/runs/${encodeURIComponent(runId)}/trace`
  );
}

export function fetchMonitoringAlerts(adminId, status = "") {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return monitoringRequest(adminId, `/api/monitoring/alerts${query}`);
}

export function acknowledgeMonitoringAlert(adminId, alertId) {
  return monitoringRequest(adminId, `/api/monitoring/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
    method: "PATCH"
  });
}

export function fetchMonitoringSettings(adminId) {
  return monitoringRequest(adminId, "/api/monitoring/settings");
}

export function updateMonitoringSettings(adminId, settings) {
  return monitoringRequest(adminId, "/api/monitoring/settings", {
    method: "PUT",
    body: JSON.stringify({ settings })
  });
}

/** 读取可选模型清单(GET /api/models)。模型目录不包含密钥。 */
export async function fetchModels(adminId = "") {
  try {
    const res = await fetch("/api/models", { headers: {
      Accept: "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    }, credentials: "same-origin" });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** 读取单个模型的管理员脱敏连接详情。API key 永不返回。 */
export async function fetchModel(adminId, id) {
  const res = await fetch(`/api/models/${encodeURIComponent(id)}`, {
    headers: {
      Accept: "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    credentials: "same-origin"
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `读取模型配置失败 ${res.status}`);
  return json.data;
}

/** 新增模型并配置真实连接(仅管理员)。API key 仅随请求进入后端凭据池，不会返回。 */
export async function createModel(adminId, payload) {
  const res = await fetch("/api/models", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `新增模型失败 ${res.status}`);
  return json;
}

/** 更新模型及真实连接(仅管理员)。api_key 留空表示保留后端现有凭据。 */
export async function updateModel(adminId, id, payload) {
  const res = await fetch(`/api/models/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(adminId ? { "X-Hermes-Session-Key": adminId } : {})
    },
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `保存模型失败 ${res.status}`);
  return json;
}

/** 把一个已启用的具体对话模型设为 Auto 的后台默认模型。 */
export async function setDefaultModel(adminId, id) {
  const res = await fetch(`/api/models/${encodeURIComponent(id)}/default`, {
    method: "PUT",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) },
    credentials: "same-origin"
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `设置默认模型失败 ${res.status}`);
  return json;
}

/** 删除模型配置(仅管理员)。Auto 兜底模型不可删除。 */
export async function deleteModel(adminId, id) {
  const res = await fetch(`/api/models/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok && json?.error?.code === "model_not_found") {
    return { object: "deleted", data: await fetchModels(adminId) };
  }
  if (!res.ok) throw new Error((json.error && json.error.message) || `删除模型失败 ${res.status}`);
  return json;
}

// ── 知识库 / RAG(阶段3a):文档入库 / 列出 / 删除 / 统计 ───────────────────
// KB 的定义(名/分类/描述)走 catalog;这里只管文档内容与 FTS5 索引。仅管理员可写。

/** 各公共库真实文档数(GET /api/kb/stats,全员可读)。返回 {kbName: count}。失败返回 {}。 */
export async function fetchKbStats() {
  try {
    const res = await fetch("/api/kb/stats", { headers: { Accept: "application/json" } });
    if (!res.ok) return {};
    const json = await res.json();
    return json && json.data && typeof json.data === "object" ? json.data : {};
  } catch {
    return {};
  }
}

/** 列某公共库的文档(GET /api/kb/documents?kb=,仅管理员)。返回 [{id,filename,bytes,uploaded_by,uploaded_at,chunk_count}]。 */
export async function fetchKbDocuments(adminId, kbName) {
  try {
    const res = await fetch(`/api/kb/documents?kb=${encodeURIComponent(kbName)}`, {
      headers: { Accept: "application/json", ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

/** Fetch an original KB document with the administrator session header. */
export async function fetchKbDocumentFile(adminId, kbName, docId, download = false) {
  const suffix = download ? "?download=1" : "";
  const res = await fetch(
    `/api/kb/${encodeURIComponent(kbName)}/documents/${encodeURIComponent(docId)}/file${suffix}`,
    { headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) } }
  );
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error((json.error && json.error.message) || `读取原文件失败 ${res.status}`);
  }
  return res.blob();
}

/** 上传一份文档入公共库(仅管理员,multipart)。返回 {doc_id, chunks}。失败抛错。 */
export async function uploadKbDocument(adminId, kbName, file, settings = {}) {
  const form = new FormData();
  for (const key of ["chunkSize", "chunkOverlap", "embeddingModel", "rerankModel", "topK", "scoreThreshold"]) {
    if (settings[key] !== undefined && settings[key] !== null) form.append(key, String(settings[key]));
  }
  form.append("file", file, file.name);
  const res = await fetch(`/api/kb/${encodeURIComponent(kbName)}/documents`, {
    method: "POST",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }, // 不设 Content-Type,让浏览器带 boundary
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `上传失败 ${res.status}`);
  return json;
}

/** 删某公共库的一篇文档(仅管理员)。 */
export async function deleteKbDocument(adminId, kbName, docId) {
  const res = await fetch(`/api/kb/${encodeURIComponent(kbName)}/documents/${encodeURIComponent(docId)}`, {
    method: "DELETE",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `删除失败 ${res.status}`);
  return json;
}

/** 删除整个公共库:连同该库已上传的全部文档 / FTS5 索引 / 向量一并清空(仅管理员)。 */
export async function purgeKb(adminId, kbName) {
  const res = await fetch(`/api/kb/${encodeURIComponent(kbName)}`, {
    method: "DELETE",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `删除失败 ${res.status}`);
  return json;
}

/** 重建某公共库的语义向量(仅管理员)。回填老文档/换模型后重嵌。返回 {reindexed} 或 {skipped}。 */
export async function reindexKb(adminId, kbName) {
  const res = await fetch(`/api/kb/${encodeURIComponent(kbName)}/reindex`, {
    method: "POST",
    headers: { ...(adminId ? { "X-Hermes-Session-Key": adminId } : {}) }
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error && json.error.message) || `重建索引失败 ${res.status}`);
  return json;
}

/**
 * 订阅某个 run 的 SSE 事件流。逐条把事件对象交给 onEvent。
 * 返回一个 abort 函数,调用即断开。
 * @param {string} runId
 * @param {{sessionKey:string, onEvent?:Function, onError?:Function, onDone?:Function}} handlers
 */
export function streamRunEvents(runId, { sessionKey, onEvent, onError, onDone }) {
  const controller = new AbortController();

  (async () => {
    try {
      const res = await fetch(`/v1/runs/${runId}/events`, {
        headers: sessionIdentityHeaders(sessionKey, { Accept: "text/event-stream" }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        throw new Error(`事件流连接失败 ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE 事件之间以空行分隔。兼容 \n\n 与 \r\n\r\n。
        let sepIndex;
        while (
          (sepIndex = indexOfEventBoundary(buffer)) !== -1
        ) {
          const rawEvent = buffer.slice(0, sepIndex.index);
          buffer = buffer.slice(sepIndex.index + sepIndex.length);

          // 取所有 data: 行(忽略 ": keepalive" 这类注释行)
          const dataLines = rawEvent
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim());
          if (!dataLines.length) continue;

          const payload = dataLines.join("\n");
          try {
            const evt = JSON.parse(payload);
            onEvent && onEvent(evt);
          } catch {
            // 非 JSON 的 data 行,忽略
          }
        }
      }
      onDone && onDone();
    } catch (err) {
      if (err && err.name === "AbortError") {
        onDone && onDone();
      } else {
        onError && onError(err);
      }
    }
  })();

  return () => controller.abort();
}

// 找到下一个事件边界(空行),返回 {index, length},找不到返回 -1。
function indexOfEventBoundary(buffer) {
  const lf = buffer.indexOf("\n\n");
  const crlf = buffer.indexOf("\r\n\r\n");
  if (lf === -1 && crlf === -1) return -1;
  if (crlf === -1 || (lf !== -1 && lf < crlf)) return { index: lf, length: 2 };
  return { index: crlf, length: 4 };
}

/** 中断一个正在跑的 run。 */
export async function stopRun(runId, sessionKey) {
  try {
    await fetch(`/v1/runs/${runId}/stop`, {
      method: "POST",
      headers: sessionIdentityHeaders(sessionKey),
    });
  } catch {
    // 中断失败不阻塞 UI
  }
}

/** 回应一个待审批请求:choice ∈ once | session | always | deny。 */
export async function resolveApproval(runId, approvalId, choice, sessionKey) {
  const res = await fetch(`/v1/runs/${runId}/approval`, {
    method: "POST",
    headers: sessionIdentityHeaders(sessionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({ approval_id: approvalId, choice }),
  });
  if (!res.ok) {
    let message = `审批操作失败 ${res.status}`;
    let code = "";
    try {
      const body = await res.json();
      message = body?.error?.message || body?.error || message;
      code = String(body?.error?.code || "");
    } catch {
      // 非 JSON 错误响应沿用状态码提示。
    }
    const error = new Error(message);
    error.status = res.status;
    error.code = code;
    throw error;
  }
  return res.json();
}

/** 确认浏览器已收到一个审批请求，供后端快速识别 SSE/轮询是否可达。 */
export async function acknowledgeApproval(runId, approvalId, sessionKey) {
  const res = await fetch(`/v1/runs/${encodeURIComponent(runId)}/approval/ack`, {
    method: "POST",
    headers: sessionIdentityHeaders(sessionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({ approval_id: approvalId }),
  });
  if (!res.ok) {
    let message = `审批确认失败 ${res.status}`;
    let code = "";
    try {
      const body = await res.json();
      message = body?.error?.message || body?.error || message;
      code = String(body?.error?.code || "");
    } catch {
      // 非 JSON 错误响应沿用状态码提示。
    }
    const error = new Error(message);
    error.status = res.status;
    error.code = code;
    throw error;
  }
  return res.json();
}

// ── 服务端对话历史(按工号隔离) ──────────────────────────────────────

/** 拉取当前工号(sessionKey)在服务端保存的对话列表。 */
export async function fetchWebConversations(sessionKey) {
  const res = await fetch("/api/web-conversations", {
    headers: sessionIdentityHeaders(sessionKey),
  });
  if (!res.ok) throw new Error(`加载对话失败 ${res.status}`);
  const json = await res.json();
  return {
    data: Array.isArray(json.data) ? json.data : [],
    revision: String(json.revision || "").trim(),
  };
}

/** 把当前工号的对话列表保存到服务端。 */
export async function saveWebConversations(sessionKey, data, baseRevision = "", deletedFolderIds = []) {
  const payload = { data };
  if (baseRevision) payload.base_revision = baseRevision;
  if (Array.isArray(deletedFolderIds) && deletedFolderIds.length) {
    payload.deleted_folder_ids = deletedFolderIds;
  }
  const requestBody = await jsonRequestBody(payload);
  const res = await fetch("/api/web-conversations", {
    method: "POST",
    headers: sessionIdentityHeaders(sessionKey, {
      "Content-Type": "application/json",
      ...requestBody.headers
    }),
    body: requestBody.body,
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const error = new Error((json.error && json.error.message) || `保存对话失败 ${res.status}`);
    error.status = res.status;
    error.code = String((json.error && json.error.code) || "");
    error.data = Array.isArray(json.data) ? json.data : null;
    error.revision = String(json.revision || "").trim();
    throw error;
  }
  return res.json().catch(() => ({}));
}

/** 导出当前工号拥有的一条任务对话，返回 Markdown Blob 与服务端文件名。 */
export async function exportWebConversation(sessionKey, sessionId) {
  const res = await fetch(`/api/web-conversations/${encodeURIComponent(sessionId)}/export`, {
    headers: sessionIdentityHeaders(sessionKey),
  });
  if (!res.ok) throw new Error(`导出对话失败 ${res.status}`);
  const disposition = res.headers.get("Content-Disposition") || "";
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  return {
    blob: await res.blob(),
    filename: encodedName ? decodeURIComponent(encodedName) : "conversation.md",
  };
}

async function conversationShareJson(res, fallback) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(json?.error?.message || `${fallback} ${res.status}`);
    error.status = res.status;
    error.code = String(json?.error?.code || "");
    throw error;
  }
  return json;
}

/** 创建或更新当前会话唯一的七天分享链接。 */
export async function upsertConversationShare(sessionKey, sessionId, turnSelections) {
  const res = await fetch("/api/conversation-shares", {
    method: "POST",
    headers: sessionIdentityHeaders(sessionKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({ session_id: sessionId, turn_selections: turnSelections }),
  });
  return conversationShareJson(res, "创建分享失败");
}

/** 读取当前用户对指定会话的分享状态。 */
export async function fetchConversationShare(sessionKey, sessionId) {
  const res = await fetch(`/api/conversation-shares/${encodeURIComponent(sessionId)}`, {
    headers: sessionIdentityHeaders(sessionKey),
  });
  return conversationShareJson(res, "读取分享状态失败");
}

/** 撤销当前用户对指定会话的分享并删除快照。 */
export async function revokeConversationShare(sessionKey, sessionId) {
  const res = await fetch(`/api/conversation-shares/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    headers: sessionIdentityHeaders(sessionKey),
  });
  return conversationShareJson(res, "撤销分享失败");
}

/** 匿名读取公开分享快照。 */
export async function fetchPublicConversationShare(token) {
  const res = await fetch(`/api/conversation-shares/public/${encodeURIComponent(token)}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const json = await conversationShareJson(res, "读取分享失败");
  return json.data || null;
}

/** 获取服务端按热度或创建时间排序的专家。 */
export async function fetchRankedExperts(sort = "hot") {
  const res = await fetch(`/api/experts?sort=${encodeURIComponent(sort)}`);
  if (!res.ok) throw new Error(`加载角色排序失败 ${res.status}`);
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

/** 记录一次真实专家召唤，用于热门排序。 */
export async function recordExpertUse(sessionKey, name) {
  if (!sessionKey || !name) return;
  const res = await fetch(`/api/experts/${encodeURIComponent(name)}/use`, {
    method: "POST",
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  if (!res.ok) throw new Error(`记录角色使用失败 ${res.status}`);
}

// ── 定时任务(cron jobs,按工号隔离) ──────────────────────────────────

/** 列出当前工号的定时任务。 */
function businessSystemHeaders(sessionKey, json = false) {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(sessionKey ? {
      "X-Hermes-Session-Key": sessionKey,
      "X-Hermes-Expected-User": sessionKey,
    } : {}),
  };
}

async function businessSystemResponse(response, fallback) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    throw new Error(body.error || `${fallback} (${response.status})`);
  }
  return body;
}

export async function fetchBusinessSystems(sessionKey) {
  const response = await fetch("/api/business-systems", {
    cache: "no-store",
    headers: businessSystemHeaders(sessionKey),
  });
  const body = await businessSystemResponse(response, "加载业务系统失败");
  return Array.isArray(body.systems) ? body.systems : [];
}

export async function saveBusinessSystem(sessionKey, payload) {
  const response = await fetch("/api/business-systems", {
    method: "POST",
    headers: businessSystemHeaders(sessionKey, true),
    body: JSON.stringify(payload),
  });
  return businessSystemResponse(response, "保存业务系统失败");
}

export async function discoverBusinessSystem(sessionKey, systemId, openapiPath = "") {
  const response = await fetch(`/api/business-systems/${encodeURIComponent(systemId)}/discover`, {
    method: "POST",
    headers: businessSystemHeaders(sessionKey, true),
    body: JSON.stringify({ openapi_path: openapiPath }),
  });
  return businessSystemResponse(response, "发现业务系统接口失败");
}

export async function fetchBusinessDiscoveryJobs(sessionKey, systemId = "") {
  const query = systemId ? `?system_id=${encodeURIComponent(systemId)}` : "";
  const response = await fetch(`/api/business-discovery-jobs${query}`, {
    cache: "no-store",
    headers: businessSystemHeaders(sessionKey),
  });
  const body = await businessSystemResponse(response, "加载自动发现任务失败");
  return Array.isArray(body.jobs) ? body.jobs : [];
}

export async function fetchBusinessDiscoveryJob(sessionKey, jobId) {
  const response = await fetch(`/api/business-discovery-jobs/${encodeURIComponent(jobId)}`, {
    cache: "no-store",
    headers: businessSystemHeaders(sessionKey),
  });
  const body = await businessSystemResponse(response, "加载自动发现进度失败");
  return body.job || null;
}

export async function cancelBusinessDiscoveryJob(sessionKey, jobId) {
  const response = await fetch(`/api/business-discovery-jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
    headers: businessSystemHeaders(sessionKey),
  });
  const body = await businessSystemResponse(response, "停止自动发现失败");
  return body.job || null;
}

export async function testBusinessSystem(sessionKey, systemId) {
  const response = await fetch(`/api/business-systems/${encodeURIComponent(systemId)}/test`, {
    method: "POST",
    headers: businessSystemHeaders(sessionKey),
  });
  return businessSystemResponse(response, "测试业务系统连接失败");
}

export async function deleteBusinessSystem(sessionKey, systemId) {
  const response = await fetch(`/api/business-systems/${encodeURIComponent(systemId)}`, {
    method: "DELETE",
    headers: businessSystemHeaders(sessionKey),
  });
  return businessSystemResponse(response, "删除业务系统失败");
}

export async function listJobs(sessionKey) {
  const res = await fetch("/api/jobs?include_disabled=true", {
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  if (!res.ok) throw new Error(`加载定时任务失败 ${res.status}`);
  const json = await res.json();
  return Array.isArray(json.jobs) ? json.jobs.filter((job) => job?.state !== "completed") : [];
}

/** 当前用户获权的自动化数据库连接与明确表范围。 */
export async function fetchJobDatabaseOptions(sessionKey) {
  const res = await fetch("/api/jobs/database-options", {
    cache: "no-store",
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || json?.error || `加载自动化数据权限失败 ${res.status}`);
  }
  return Array.isArray(json.data) ? json.data : [];
}

/** 创建定时任务。payload: {name, prompt, schedule, repeat?, deliver?} */
export async function createJob(sessionKey, payload) {
  const res = await fetch("/api/jobs", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Hermes-Session-Key": sessionKey,
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || json.error || `创建定时任务失败 ${res.status}`);
  return json.job;
}

/** 更新定时任务的名称、提示词与执行计划。 */
export async function updateJob(sessionKey, jobId, payload) {
  const res = await fetch(`/api/jobs/${jobId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Hermes-Session-Key": sessionKey,
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || json.error || `更新定时任务失败 ${res.status}`);
  return json.job;
}

/** 删除定时任务。 */
export async function deleteJob(sessionKey, jobId) {
  const res = await fetch(`/api/jobs/${jobId}`, {
    method: "DELETE",
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `删除定时任务失败 ${res.status}`);
  return json;
}

/** 暂停 / 恢复定时任务。 */
export async function setJobPaused(sessionKey, jobId, paused) {
  await fetch(`/api/jobs/${jobId}/${paused ? "pause" : "resume"}`, {
    method: "POST",
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
}

/** 立即在后台执行一次(不等 cron tick),返回 {status:"started"}。 */
export async function runJobNowSync(sessionKey, jobId) {
  const res = await fetch(`/api/jobs/${jobId}/run-now`, {
    method: "POST",
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  if (!res.ok) throw await structuredRunError(res, `触发失败 ${res.status}`);
  return res.json();
}

/** 取某定时任务最近的执行记录。返回 [{timestamp, content}]。 */
export async function fetchJobOutput(sessionKey, jobId) {
  const res = await fetch(`/api/jobs/${jobId}/output`, {
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  if (!res.ok) throw new Error(`加载运行记录失败 ${res.status}`);
  const json = await res.json();
  return Array.isArray(json.runs) ? json.runs : [];
}

/** 删除一条或多条已结束的自动化执行记录及其关联数据。 */
export async function deleteJobRuns(sessionKey, jobId, runIds) {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/output/delete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Hermes-Session-Key": sessionKey,
    },
    body: JSON.stringify({ run_ids: runIds }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(json?.error?.message || `删除执行记录失败 ${res.status}`);
    error.status = res.status;
    error.code = String(json?.error?.code || "");
    throw error;
  }
  return json;
}

/** 物化定时任务的稳定会话，供前台继续追问。 */
export async function fetchJobConversation(sessionKey, jobId) {
  const res = await fetch(`/api/jobs/${jobId}/conversation`, {
    headers: { "X-Hermes-Session-Key": sessionKey },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(json?.error?.message || `加载任务对话失败 ${res.status}`);
    error.status = res.status;
    error.code = String(json?.error?.code || "");
    throw error;
  }
  return json.task;
}

/** 将某一次自动化执行结果物化为固定的独立对话。 */
export async function fetchJobRunConversation(sessionKey, jobId, runId) {
  const res = await fetch(
    `/api/jobs/${encodeURIComponent(jobId)}/output/${encodeURIComponent(runId)}/conversation`,
    { headers: { "X-Hermes-Session-Key": sessionKey } }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(json?.error?.message || `加载执行结果对话失败 ${res.status}`);
    error.status = res.status;
    error.code = String(json?.error?.code || "");
    throw error;
  }
  return json.task;
}

/** 成功且无源文件的执行结果使用该地址下载 Markdown。 */
export function jobRunTextDownloadUrl(jobId, runId) {
  return `/api/jobs/${encodeURIComponent(jobId)}/output/${encodeURIComponent(runId)}/download`;
}

/** 所选执行的 Markdown、源文件和派生图表由后端校验并流式打包为 ZIP。 */
export async function downloadJobOutputArchive(sessionKey, jobId, items) {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/output/download`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Hermes-Session-Key": sessionKey,
    },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const error = new Error(json?.error?.message || `批量下载失败 ${res.status}`);
    error.status = res.status;
    error.code = String(json?.error?.code || "");
    error.unsupportedRunIds = Array.isArray(json?.unsupported_run_ids)
      ? json.unsupported_run_ids
      : [];
    throw error;
  }
  const disposition = String(res.headers.get("Content-Disposition") || "");
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || "";
  return {
    blob: await res.blob(),
    filename: encodedName ? decodeURIComponent(encodedName) : "自动化执行结果.zip",
  };
}
