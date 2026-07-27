<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  cancelBusinessDiscoveryJob,
  deleteBusinessSystem,
  discoverBusinessSystem,
  fetchBusinessDiscoveryJobs,
  fetchBusinessSystems,
  saveBusinessSystem,
  testBusinessSystem
} from "./api/runsClient";
import deleteIcon from "./assets/icon-delete.png";

const props = defineProps({
  adminId: { type: String, required: true }
});

const systems = ref([]);
const loading = ref(false);
const createBusy = ref(false);
const rowBusyId = ref("");
const errorMessage = ref("");
const successMessage = ref("");
const progressMessage = ref("");
const jobsBySystem = ref({});
const expandedReports = ref({});
const formElement = ref(null);
const fieldErrors = ref({});
const form = ref(emptyForm());
let pollTimer = null;
const activeJob = computed(() => Object.values(jobsBySystem.value).find((job) => isActiveJob(job)) || null);

function isActiveJob(job) {
  return ["queued", "running", "cancelling"].includes(job?.status);
}

function jobFor(system) {
  return jobsBySystem.value[system?.id] || system?.discovery_job || null;
}

function rememberJob(job) {
  if (!job?.system_id) return;
  jobsBySystem.value = { ...jobsBySystem.value, [job.system_id]: job };
}

function jobSummary(system) {
  const job = jobFor(system);
  if (!job) return system.operations?.[0]?.summary || "待发现";
  if (isActiveJob(job)) return `${job.message || '正在自动发现'} · ${Number(job.progress || 0)}%`;
  if (job.status === "failed") return `发现失败：${job.error || '请重新发现'}`;
  if (job.status === "cancelled") return "自动发现已停止";
  return `${Number(job.operation_count || system.operations?.length || 0)} 个已验证操作`;
}

function isSystemDiscovering(system) {
  return isActiveJob(jobFor(system));
}

function reportFor(system) {
  return jobFor(system)?.report || null;
}

function hasDiscoveryReport(system) {
  const report = reportFor(system);
  return Boolean(report && Object.keys(report).length);
}

function toggleReport(system) {
  expandedReports.value = {
    ...expandedReports.value,
    [system.id]: !expandedReports.value[system.id]
  };
}

function candidateCount(report) {
  if (Number.isFinite(Number(report?.candidate_count))) return Number(report.candidate_count);
  if (Number.isFinite(Number(report?.candidate_operations))) return Number(report.candidate_operations);
  return (report?.candidate_ledger || []).filter((item) => item.operation_id).length;
}

function rejectedCount(report) {
  if (Number.isFinite(Number(report?.rejected_candidates))) return Number(report.rejected_candidates);
  return (report?.candidate_ledger || []).filter((item) => item.status === "rejected").length;
}

function coverageRows(report) {
  return (report?.module_coverage || []).slice(0, 24);
}

const rejectionLabels = {
  untrusted_origin: "跨域地址未获信任",
  unsafe_method: "HTTP 方法不是只读方法",
  http_not_success: "捕获请求未成功",
  credential_request: "认证或凭据请求",
  navigation_metadata: "权限菜单等导航元数据",
  unsafe_path: "路径包含写入语义",
  post_missing_safe_action: "POST 缺少明确查询动作",
  post_unsupported_encoding: "POST 编码不允许重放",
  post_write_semantics: "POST 包含写入语义",
  post_missing_read_semantics: "POST 读取语义不足",
  post_unsafe_parameters: "POST 参数超出筛选范围",
  post_mutation_response: "响应疑似写入结果",
  unsupported_response_shape: "响应结构不可读取",
  duplicate_operation: "重复接口",
  authentication_failed: "验证时认证失败",
  validation_timeout: "验证超时",
  missing_required_parameter: "缺少验证参数",
  empty_response: "验证返回空数据",
  validation_http_error: "验证请求失败",
  validation_failed: "未通过只读验证",
  script_only_unverified: "仅在脚本中出现，未执行"
};

function rejectionRows(report) {
  const counts = {};
  (report?.candidate_ledger || []).forEach((item) => {
    if (item.status !== "rejected" || !item.reason) return;
    counts[item.reason] = (counts[item.reason] || 0) + 1;
  });
  return Object.entries(counts)
    .map(([reason, count]) => ({ reason, count, label: rejectionLabels[reason] || reason }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 12);
}

function schedulePoll() {
  window.clearTimeout(pollTimer);
  if (!Object.values(jobsBySystem.value).some((job) => isActiveJob(job))) return;
  pollTimer = window.setTimeout(() => loadSystems({ clearMessages: false, polling: true }), 1500);
}

function emptyForm() {
  return {
    name: "",
    baseUrl: "",
    authType: "form",
    username: "",
    password: "",
    token: "",
    apiKey: "",
    apiKeyHeader: "X-API-Key",
    verifyTls: true
  };
}

async function loadSystems({ clearMessages = true, polling = false } = {}) {
  if (!props.adminId) return;
  loading.value = true;
  if (clearMessages) {
    errorMessage.value = "";
    successMessage.value = "";
  }
  try {
    const [loadedSystems, jobs] = await Promise.all([
      fetchBusinessSystems(props.adminId),
      fetchBusinessDiscoveryJobs(props.adminId)
    ]);
    systems.value = loadedSystems;
    const latest = {};
    jobs.forEach((job) => {
      if (job?.system_id && !latest[job.system_id]) latest[job.system_id] = job;
    });
    jobsBySystem.value = latest;
    const running = Object.values(latest).find((job) => isActiveJob(job));
    progressMessage.value = running ? `${running.message || '正在自动发现'} · ${Number(running.progress || 0)}%` : "";
    if (polling) {
      const latestJob = jobs[0];
      if (!running && ["completed", "partial"].includes(latestJob?.status)) {
        successMessage.value = latestJob.message || "自动发现完成";
      }
      if (!running && latestJob?.status === "failed") {
        errorMessage.value = latestJob.error || "自动发现失败";
      }
      if (!running && latestJob?.status === "cancelled") {
        errorMessage.value = "初次注册已停止，临时连接未保留";
      }
    }
  } catch (error) {
    errorMessage.value = String(error?.message || error);
  } finally {
    loading.value = false;
    schedulePoll();
  }
}

function resetForm() {
  form.value = emptyForm();
  fieldErrors.value = {};
}

function syncFormFromDom() {
  if (!formElement.value) return;
  const values = new FormData(formElement.value);
  const fields = {
    name: "name",
    baseUrl: "baseUrl",
    authType: "authType",
    username: "username",
    password: "password",
    token: "token",
    apiKeyHeader: "apiKeyHeader",
    apiKey: "apiKey"
  };
  Object.entries(fields).forEach(([name, key]) => {
    if (values.has(name)) form.value[key] = String(values.get(name) || "");
  });
}

function clearFieldError(field) {
  if (!fieldErrors.value[field]) return;
  const next = { ...fieldErrors.value };
  delete next[field];
  fieldErrors.value = next;
}

function validateConnection(value) {
  const errors = {};
  const name = value.name.trim();
  const baseUrl = value.baseUrl.trim();
  if (!name) errors.name = "请输入系统名称";
  if (!baseUrl) {
    errors.baseUrl = "请输入系统地址";
  } else {
    try {
      const parsed = new URL(baseUrl);
      if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) {
        errors.baseUrl = "请输入完整的 http:// 或 https:// 地址";
      } else if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        errors.baseUrl = "地址不能包含账号、密码、查询参数或锚点";
      }
    } catch {
      errors.baseUrl = "地址格式不正确，请输入完整 URL";
    }
  }
  if (["form", "basic"].includes(value.authType)) {
    if (!value.username.trim()) errors.username = "请输入用户名";
    if (!value.password) errors.password = "请输入密码";
  }
  if (value.authType === "bearer" && !value.token) errors.token = "请输入 Bearer Token";
  if (value.authType === "api_key") {
    if (!value.apiKeyHeader.trim()) errors.apiKeyHeader = "请输入 Header 名称";
    if (!value.apiKey) errors.apiKey = "请输入 API Key";
  }
  return errors;
}

async function createConnection() {
  syncFormFromDom();
  if (createBusy.value) return;
  if (rowBusyId.value) {
    errorMessage.value = "正在处理已有连接，请稍后再新增系统。";
    return;
  }
  const errors = validateConnection(form.value);
  fieldErrors.value = errors;
  if (Object.keys(errors).length) {
    errorMessage.value = Object.values(errors)[0];
    successMessage.value = "";
    return;
  }

  const value = form.value;
  createBusy.value = true;
  errorMessage.value = "";
  successMessage.value = "";
  progressMessage.value = "正在保存连接并启动自动发现...";
  try {
    const connected = await saveBusinessSystem(props.adminId, {
      system_id: `business-${Date.now().toString(36)}`,
      name: value.name.trim(),
      base_url: value.baseUrl.trim(),
      connector_type: "rest_json",
      auth_type: value.authType,
      username: value.username,
      password: value.password,
      token: value.token,
      api_key: value.apiKey,
      api_key_header: value.apiKeyHeader,
      verify_tls: value.verifyTls
    });
    resetForm();
    rememberJob(connected.job);
    successMessage.value = "临时连接已保存，自动发现成功后才会正式启用";
    progressMessage.value = connected.job?.message || "等待自动发现";
    await loadSystems({ clearMessages: false });
  } catch (error) {
    errorMessage.value = `业务系统注册失败：${String(error?.message || error)}`;
  } finally {
    createBusy.value = false;
    progressMessage.value = "";
  }
}

function beginRowAction(system) {
  if (!system?.id) return false;
  if (createBusy.value || rowBusyId.value) {
    errorMessage.value = "另一项连接操作正在进行，请稍后再试。";
    return false;
  }
  rowBusyId.value = system.id;
  errorMessage.value = "";
  successMessage.value = "";
  return true;
}

function canRediscover(system) {
  const operations = Array.isArray(system?.operations) ? system.operations : [];
  return !operations.length || operations.some((operation) => operation?.source !== "manual");
}

async function testConnection(system) {
  if (!beginRowAction(system)) return;
  try {
    const tested = await testBusinessSystem(props.adminId, system.id);
    successMessage.value = `${system.name} 连接正常，已通过 ${tested.operation_id} 读取 ${Number(tested.count || 0)} 条记录`;
  } catch (error) {
    errorMessage.value = String(error?.message || error);
  } finally {
    rowBusyId.value = "";
  }
}

async function rediscover(system) {
  if (!beginRowAction(system)) return;
  try {
    const discovered = await discoverBusinessSystem(props.adminId, system.id);
    rememberJob(discovered.job);
    successMessage.value = `${system.name} 已开始自动发现`;
    progressMessage.value = discovered.job?.message || "等待自动发现";
    await loadSystems({ clearMessages: false });
  } catch (error) {
    errorMessage.value = String(error?.message || error);
  } finally {
    rowBusyId.value = "";
  }
}

async function stopDiscovery(job) {
  if (!job?.id) return;
  try {
    const stopped = await cancelBusinessDiscoveryJob(props.adminId, job.id);
    rememberJob(stopped);
    progressMessage.value = stopped?.message || "正在停止自动发现";
    schedulePoll();
  } catch (error) {
    errorMessage.value = String(error?.message || error);
  }
}

async function removeConnection(system) {
  if (!system?.id || !window.confirm(`确认删除业务系统“${system.name}”及其连接凭据？`)) return;
  if (!beginRowAction(system)) return;
  try {
    await deleteBusinessSystem(props.adminId, system.id);
    successMessage.value = `${system.name} 已删除`;
    await loadSystems({ clearMessages: false });
  } catch (error) {
    errorMessage.value = String(error?.message || error);
  } finally {
    rowBusyId.value = "";
  }
}

onMounted(loadSystems);
onBeforeUnmount(() => window.clearTimeout(pollTimer));
</script>

<template>
  <section class="business-admin-page">
    <form ref="formElement" class="connection-form" novalidate @submit.prevent="createConnection">
      <label>系统名称
        <input v-model="form.name" name="name" maxlength="100" placeholder="A 水厂" autocomplete="organization" :class="{ invalid: fieldErrors.name }" @input="clearFieldError('name')" />
        <small v-if="fieldErrors.name">{{ fieldErrors.name }}</small>
      </label>
      <label class="address-field">系统地址
        <input v-model="form.baseUrl" name="baseUrl" type="url" placeholder="https://system.example.com" autocomplete="url" :class="{ invalid: fieldErrors.baseUrl }" @input="clearFieldError('baseUrl')" />
        <small v-if="fieldErrors.baseUrl">{{ fieldErrors.baseUrl }}</small>
      </label>
      <label>认证方式
        <select v-model="form.authType" name="authType">
          <option value="form">网页账号密码</option>
          <option value="basic">HTTP Basic</option>
          <option value="bearer">Bearer Token</option>
          <option value="api_key">API Key</option>
          <option value="none">无认证</option>
        </select>
      </label>
      <template v-if="['form', 'basic'].includes(form.authType)">
        <label>用户名
          <input v-model="form.username" name="username" autocomplete="username" :class="{ invalid: fieldErrors.username }" @input="clearFieldError('username')" />
          <small v-if="fieldErrors.username">{{ fieldErrors.username }}</small>
        </label>
        <label>密码
          <input v-model="form.password" name="password" type="password" autocomplete="current-password" :class="{ invalid: fieldErrors.password }" @input="clearFieldError('password')" />
          <small v-if="fieldErrors.password">{{ fieldErrors.password }}</small>
        </label>
      </template>
      <label v-else-if="form.authType === 'bearer'">Token
        <input v-model="form.token" name="token" type="password" autocomplete="off" :class="{ invalid: fieldErrors.token }" @input="clearFieldError('token')" />
        <small v-if="fieldErrors.token">{{ fieldErrors.token }}</small>
      </label>
      <template v-else-if="form.authType === 'api_key'">
        <label>Header
          <input v-model="form.apiKeyHeader" name="apiKeyHeader" autocomplete="off" :class="{ invalid: fieldErrors.apiKeyHeader }" @input="clearFieldError('apiKeyHeader')" />
          <small v-if="fieldErrors.apiKeyHeader">{{ fieldErrors.apiKeyHeader }}</small>
        </label>
        <label>API Key
          <input v-model="form.apiKey" name="apiKey" type="password" autocomplete="off" :class="{ invalid: fieldErrors.apiKey }" @input="clearFieldError('apiKey')" />
          <small v-if="fieldErrors.apiKey">{{ fieldErrors.apiKey }}</small>
        </label>
      </template>
      <label class="tls-field"><input v-model="form.verifyTls" type="checkbox" />校验 TLS 证书</label>
      <button class="primary-button" type="submit" :disabled="createBusy" :aria-busy="createBusy">
        {{ createBusy ? '正在注册' : '注册并自动发现' }}
      </button>
    </form>

    <div v-if="progressMessage" class="status-message info" aria-live="polite"><span>{{ progressMessage }}</span><button v-if="activeJob" type="button" @click="stopDiscovery(activeJob)">停止</button></div>
    <p v-if="errorMessage" class="status-message error" role="alert">{{ errorMessage }}</p>
    <p v-if="successMessage" class="status-message success" aria-live="polite">{{ successMessage }}</p>

    <div class="system-list-toolbar">
      <button type="button" class="secondary-button" :disabled="loading" @click="loadSystems()">刷新</button>
    </div>

    <div class="system-table">
      <div class="table-head" aria-hidden="true">
        <span>系统</span><span>连接</span><span>只读接口</span><span>操作</span>
      </div>
      <template v-for="system in systems" :key="system.id">
        <div class="system-row">
          <div class="system-name"><strong>{{ system.name }}</strong><small>{{ system.id }}</small></div>
          <div class="system-connection"><code>{{ system.base_url }}</code><span>{{ system.status === 'provisioning' ? '等待自动发现' : system.auth_type }} · {{ system.credential_configured ? '凭据已配置' : '无凭据' }}</span></div>
          <div class="system-operations"><strong>{{ system.operations?.length || 0 }}</strong><span :class="{ 'job-status': isSystemDiscovering(system) }">{{ jobSummary(system) }}</span></div>
          <div class="row-actions">
            <button v-if="hasDiscoveryReport(system)" type="button" :aria-expanded="Boolean(expandedReports[system.id])" @click="toggleReport(system)">{{ expandedReports[system.id] ? '收起报告' : '发现报告' }}</button>
            <button type="button" :disabled="rowBusyId === system.id || isSystemDiscovering(system)" @click="testConnection(system)">测试</button>
            <button v-if="isSystemDiscovering(system)" type="button" @click="stopDiscovery(jobFor(system))">停止</button>
            <button v-else-if="canRediscover(system)" type="button" :disabled="rowBusyId === system.id" @click="rediscover(system)">重新发现</button>
            <button class="delete-button" type="button" :disabled="rowBusyId === system.id || isSystemDiscovering(system)" title="删除连接" @click="removeConnection(system)"><img :src="deleteIcon" alt="" /></button>
          </div>
        </div>
        <section v-if="expandedReports[system.id]" class="discovery-report" :aria-label="`${system.name}发现报告`">
          <div class="report-stats">
            <span><strong>{{ candidateCount(reportFor(system)) }}</strong>候选操作</span>
            <span><strong>{{ Number(reportFor(system)?.validated_operations || 0) }}</strong>验证通过</span>
            <span><strong>{{ rejectedCount(reportFor(system)) }}</strong>已拒绝</span>
            <span><strong>{{ Number(reportFor(system)?.script_candidates || 0) }}</strong>脚本线索</span>
          </div>
          <div class="report-columns">
            <div class="coverage-list">
              <h3>模块覆盖</h3>
              <p v-if="!coverageRows(reportFor(system)).length" class="report-empty">暂无模块覆盖记录</p>
              <div v-for="(item, index) in coverageRows(reportFor(system))" :key="`${item.route}-${index}`" class="report-line">
                <span>{{ item.module || item.route }}</span><code>{{ item.route }}</code><b :data-status="item.status">{{ item.status }}</b>
              </div>
            </div>
            <div class="rejection-list">
              <h3>拒绝原因</h3>
              <p v-if="!rejectionRows(reportFor(system)).length" class="report-empty">无拒绝候选</p>
              <div v-for="item in rejectionRows(reportFor(system))" :key="item.reason" class="reason-line"><span>{{ item.label }}</span><strong>{{ item.count }}</strong></div>
            </div>
          </div>
        </section>
      </template>
      <div v-if="loading" class="empty-state">正在加载</div>
      <div v-else-if="!systems.length" class="empty-state">暂无业务系统连接</div>
    </div>
  </section>
</template>

<style scoped>
.business-admin-page { position: relative; display: flex; min-width: 0; min-height: 0; flex-direction: column; overflow: hidden; padding: 20px 24px 0; color: #182433; }
.connection-form { display: grid; flex: 0 0 auto; grid-template-columns: minmax(150px, .8fr) minmax(260px, 1.7fr) minmax(150px, .8fr); gap: 14px 16px; padding: 18px 0; border-bottom: 1px solid #dce3eb; }
.connection-form label { display: flex; min-width: 0; flex-direction: column; gap: 7px; color: #425064; font-size: 13px; font-weight: 600; }
.connection-form input, .connection-form select { width: 100%; min-width: 0; height: 38px; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; padding: 0 10px; color: #182433; outline: none; }
.connection-form input:focus, .connection-form select:focus { border-color: #18765c; box-shadow: 0 0 0 3px rgba(24, 118, 92, .12); }
.connection-form input.invalid { border-color: #c43d4b; }
.connection-form small { color: #b52d3b; font-size: 12px; font-weight: 400; }
.address-field { grid-column: span 2; }
.tls-field { align-self: end; flex-direction: row !important; align-items: center; height: 38px; }
.tls-field input { width: 16px; height: 16px; accent-color: #18765c; }
.primary-button, .secondary-button, .row-actions button { min-height: 36px; border: 1px solid transparent; border-radius: 4px; padding: 0 14px; font: inherit; cursor: pointer; }
.primary-button { align-self: end; background: #18765c; color: #fff; font-weight: 700; }
.secondary-button { border-color: #bdc9d6; background: #fff; color: #27445f; }
button:disabled { cursor: not-allowed; opacity: .55; }
.status-message { margin: 12px 0 0; border-left: 3px solid; padding: 9px 12px; font-size: 13px; }
.status-message.info { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.status-message.info button { min-height: 30px; border: 1px solid #8eb6ce; border-radius: 4px; background: #fff; padding: 0 10px; color: #225a7c; cursor: pointer; }
.status-message.info { border-color: #2a6f9e; background: #edf6fb; color: #225a7c; }
.status-message.error { border-color: #c43d4b; background: #fff1f2; color: #9f2532; }
.status-message.success { border-color: #20845c; background: #edf9f3; color: #176747; }
.system-list-toolbar { position: absolute; z-index: 2; top: 0; right: 24px; display: flex; justify-content: flex-end; }
.system-table { min-height: 0; flex: 1 1 0; margin-top: 12px; overflow-y: auto; border-top: 1px solid #dce3eb; }
.table-head, .system-row { display: grid; grid-template-columns: minmax(150px, .8fr) minmax(260px, 1.7fr) minmax(170px, 1fr) minmax(220px, auto); gap: 16px; align-items: center; }
.table-head { position: sticky; z-index: 1; top: 0; min-height: 42px; border-bottom: 1px solid #dce3eb; background: #f6f7f9; color: #728092; font-size: 12px; font-weight: 700; }
.system-row { min-height: 72px; border-bottom: 1px solid #e6ebf1; }
.system-name, .system-connection, .system-operations { display: flex; min-width: 0; flex-direction: column; gap: 5px; }
.system-name strong, .system-operations strong { font-size: 14px; }
.system-name small, .system-connection span, .system-operations span { overflow: hidden; color: #718093; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.system-operations .job-status { color: #1d6e93; }
.system-connection code { overflow: hidden; color: #1d5678; font-family: Consolas, monospace; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.row-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.row-actions button { border-color: #c9d3de; background: #fff; color: #27445f; font-size: 12px; }
.row-actions .delete-button { width: 36px; padding: 0; border-color: #e4bcc1; }
.delete-button img { width: 15px; height: 15px; object-fit: contain; }
.discovery-report { border-bottom: 1px solid #d7e0e8; background: #f8fafb; padding: 16px 18px 18px; }
.report-stats { display: grid; grid-template-columns: repeat(4, minmax(110px, 1fr)); border-bottom: 1px solid #dde5ec; padding-bottom: 14px; }
.report-stats span { display: flex; flex-direction: column; gap: 3px; color: #667587; font-size: 12px; }
.report-stats strong { color: #1b3448; font-size: 18px; }
.report-columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(220px, .8fr); gap: 28px; padding-top: 14px; }
.report-columns h3 { margin: 0 0 9px; color: #34475a; font-size: 12px; }
.report-line { display: grid; grid-template-columns: minmax(100px, .8fr) minmax(180px, 1.6fr) 72px; gap: 10px; align-items: center; min-height: 28px; border-top: 1px solid #e5eaf0; font-size: 12px; }
.report-line span, .report-line code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.report-line code { color: #5c6d7e; }
.report-line b { color: #536577; font-size: 11px; font-weight: 700; text-align: right; }
.report-line b[data-status="visited"] { color: #16704f; }
.report-line b[data-status="failed"] { color: #a62e3a; }
.reason-line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 28px; border-top: 1px solid #e5eaf0; color: #536273; font-size: 12px; }
.reason-line strong { color: #9f3540; }
.report-empty { margin: 0; color: #7a8796; font-size: 12px; }
.empty-state { padding: 34px 0; color: #7a8796; text-align: center; }
@media (max-width: 1100px) {
  .connection-form { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .address-field { grid-column: span 1; }
  .table-head { display: none; }
  .system-row { grid-template-columns: minmax(140px, .7fr) minmax(220px, 1.4fr) minmax(140px, .8fr); padding: 12px 0; }
  .row-actions { grid-column: 1 / -1; justify-content: flex-start; }
  .report-columns { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .business-admin-page { overflow-y: auto; padding: 16px; }
  .connection-form, .system-row { grid-template-columns: 1fr; }
  .system-list-toolbar { position: static; flex: 0 0 auto; padding-top: 12px; }
  .system-table { flex: 0 0 auto; overflow: visible; }
  .row-actions { grid-column: auto; }
  .row-actions button { flex: 1; }
  .report-stats { grid-template-columns: repeat(2, 1fr); gap: 12px; }
  .report-line { grid-template-columns: minmax(100px, 1fr) 64px; }
  .report-line code { display: none; }
}
</style>
