<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import {
  acknowledgeMonitoringAlert,
  fetchMonitoringAlerts,
  fetchMonitoringRunTrace,
  fetchMonitoringRuns,
  fetchMonitoringSettings,
  fetchMonitoringSummary,
  updateMonitoringSettings
} from "./api/runsClient";

const props = defineProps({
  adminId: { type: String, required: true }
});

const views = [
  { key: "overview", label: "运行概览" },
  { key: "runs", label: "Run 追踪" },
  { key: "alerts", label: "告警事件" },
  { key: "settings", label: "监控设置" }
];
const entrypointLabels = {
  conversation: "前台对话",
  run_now: "立即自动化",
  scheduled: "定时自动化"
};
const statusLabels = {
  queued: "排队中",
  running: "运行中",
  completed: "已完成",
  failed: "失败",
  cancelled: "已取消",
  open: "待处理",
  acknowledged: "已确认",
  resolved: "已恢复"
};
const traceStatusLabels = {
  success: "成功",
  error: "失败",
  pending: "进行中",
  completed: "已完成",
  failed: "失败"
};
const alertKindLabels = {
  run_stuck: "Run 无进展",
  error_rate: "错误率",
  model_slow: "慢 Run",
  tool_failure: "工具 / MCP",
  knowledge_failure: "知识库",
  trace_export: "Trace 上报",
  run_failure: "Run 失败"
};

const activeView = ref("overview");
const range = ref("7d");
const summary = ref(null);
const runs = ref([]);
const runTotal = ref(0);
const runPage = ref(1);
const runPageSize = 20;
const runFilters = ref({ search: "", status: "", entrypoint: "" });
const alerts = ref([]);
const alertFilter = ref("");
const settings = ref(null);
const exporter = ref(null);
const loading = ref(false);
const saving = ref(false);
const acknowledgingId = ref(null);
const errorMessage = ref("");
const successMessage = ref("");
const lastUpdatedAt = ref(null);
const traceRun = shallowRef(null);
const traceDetail = shallowRef(null);
const traceSelectedId = ref("");
const traceLoading = ref(false);
const traceError = ref("");
const traceDrawer = ref(null);
let pollTimer = null;
let refreshing = false;
let traceRequestId = 0;
let traceReturnFocus = null;

const runPageCount = computed(() => Math.max(1, Math.ceil(runTotal.value / runPageSize)));
const traceNodes = computed(() => Array.isArray(traceDetail.value?.nodes) ? traceDetail.value.nodes : []);
const selectedTraceNode = computed(() => (
  traceNodes.value.find((node) => node.id === traceSelectedId.value) || traceNodes.value[0] || null
));
const chartMax = computed(() => Math.max(1, ...(summary.value?.points || []).map((point) => Number(point.started_at) || 0)));
const kpis = computed(() => [
  { label: "Run 总数", value: formatNumber(summary.value?.total), hint: range.value.toUpperCase(), tone: "neutral" },
  { label: "运行中", value: formatNumber(summary.value?.running), hint: "排队与执行中", tone: "active" },
  { label: "成功率", value: `${Number(summary.value?.success_rate || 0).toFixed(1)}%`, hint: `${formatNumber(summary.value?.failed)} 个失败`, tone: "success" },
  { label: "P95 耗时", value: formatDuration(summary.value?.p95_duration_ms), hint: "已结束 Run", tone: "warning" },
  { label: "Token", value: formatCompact(summary.value?.total_tokens), hint: "输入与输出合计", tone: "neutral" },
  { label: "当前告警", value: formatNumber(summary.value?.open_alerts), hint: "待处理与已确认", tone: "danger" }
]);

function formatNumber(value) {
  return new Intl.NumberFormat("zh-CN").format(Number(value) || 0);
}

function formatCompact(value) {
  const number = Number(value) || 0;
  if (number >= 1000000) return `${(number / 1000000).toFixed(1)}m`;
  if (number >= 1000) return `${(number / 1000).toFixed(1)}k`;
  return String(number);
}

function formatDuration(milliseconds) {
  const value = Number(milliseconds) || 0;
  if (value < 1000) return `${value} ms`;
  if (value < 60000) return `${(value / 1000).toFixed(1)} s`;
  return `${(value / 60000).toFixed(1)} min`;
}

function formatDate(timestamp) {
  if (!timestamp) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date(Number(timestamp) * 1000));
}

function formatRefreshTime(timestamp) {
  if (!timestamp) return "尚未刷新";
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(timestamp);
}

function safeTraceUrl(url) {
  return /^https:\/\//i.test(String(url || "")) ? String(url) : "";
}

function formatTracePayload(value) {
  if (value === null || value === undefined || value === "") return "无数据";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function traceStatusLabel(status) {
  return traceStatusLabels[status] || status || "未知";
}

function traceTypeLabel(type) {
  return { chain: "Agent", tool: "工具", retriever: "检索", llm: "模型" }[type] || type || "Run";
}

function cloneSettings(value) {
  return JSON.parse(JSON.stringify(value || {}));
}

async function loadSummary() {
  summary.value = await fetchMonitoringSummary(props.adminId, range.value);
  if (summary.value?.exporter) exporter.value = summary.value.exporter;
}

async function loadRuns() {
  const data = await fetchMonitoringRuns(props.adminId, {
    page: runPage.value,
    page_size: runPageSize,
    ...runFilters.value
  });
  runs.value = Array.isArray(data?.items) ? data.items : [];
  runTotal.value = Number(data?.total) || 0;
}

async function loadAlerts() {
  const data = await fetchMonitoringAlerts(props.adminId, alertFilter.value);
  alerts.value = Array.isArray(data?.items) ? data.items : [];
}

async function loadSettings() {
  const data = await fetchMonitoringSettings(props.adminId);
  settings.value = cloneSettings(data?.settings);
  exporter.value = data?.exporter || null;
}

async function refreshCurrent(silent = false) {
  if (!props.adminId || refreshing) return;
  refreshing = true;
  if (!silent) loading.value = true;
  try {
    const tasks = [loadSummary()];
    if (activeView.value === "runs") tasks.push(loadRuns());
    if (activeView.value === "alerts" || activeView.value === "overview") tasks.push(loadAlerts());
    if (activeView.value === "settings" && !settings.value) tasks.push(loadSettings());
    await Promise.all(tasks);
    lastUpdatedAt.value = new Date();
    errorMessage.value = "";
  } catch (error) {
    errorMessage.value = String(error?.message || error);
  } finally {
    loading.value = false;
    refreshing = false;
  }
}

function schedulePoll() {
  window.clearTimeout(pollTimer);
  if (document.hidden) return;
  const seconds = Math.max(5, Number(settings.value?.refresh_seconds) || 15);
  pollTimer = window.setTimeout(async () => {
    await refreshCurrent(true);
    schedulePoll();
  }, seconds * 1000);
}

function onVisibilityChange() {
  if (document.hidden) {
    window.clearTimeout(pollTimer);
    return;
  }
  refreshCurrent(true).finally(schedulePoll);
}

async function selectView(view) {
  activeView.value = view;
  successMessage.value = "";
  if (view === "runs") await loadRuns().catch(showError);
  if (view === "alerts") await loadAlerts().catch(showError);
  if (view === "settings" && !settings.value) await loadSettings().catch(showError);
}

function showError(error) {
  errorMessage.value = String(error?.message || error);
}

async function applyRunFilters() {
  runPage.value = 1;
  await loadRuns().catch(showError);
}

async function setRunPage(page) {
  runPage.value = Math.max(1, Math.min(runPageCount.value, page));
  await loadRuns().catch(showError);
}

async function loadTraceDetail() {
  if (!traceRun.value?.run_id || traceLoading.value) return;
  const requestId = ++traceRequestId;
  traceLoading.value = true;
  traceError.value = "";
  try {
    const data = await fetchMonitoringRunTrace(props.adminId, traceRun.value.run_id);
    if (requestId !== traceRequestId) return;
    traceDetail.value = data || null;
    const nodes = Array.isArray(data?.nodes) ? data.nodes : [];
    traceSelectedId.value = (nodes.find((node) => node.is_root) || nodes[0])?.id || "";
  } catch (error) {
    if (requestId !== traceRequestId) return;
    traceError.value = String(error?.message || error);
  } finally {
    if (requestId === traceRequestId) traceLoading.value = false;
  }
}

async function openTrace(run, event) {
  if (!safeTraceUrl(run?.trace_url)) return;
  traceReturnFocus = event?.currentTarget || null;
  traceRun.value = run;
  traceDetail.value = null;
  traceSelectedId.value = "";
  traceError.value = "";
  await nextTick();
  traceDrawer.value?.focus();
  await loadTraceDetail();
}

function closeTrace() {
  traceRequestId += 1;
  traceLoading.value = false;
  traceRun.value = null;
  traceDetail.value = null;
  traceSelectedId.value = "";
  traceError.value = "";
  nextTick(() => traceReturnFocus?.focus?.());
}

async function acknowledge(alert) {
  if (alert.status !== "open" || acknowledgingId.value) return;
  acknowledgingId.value = alert.id;
  try {
    await acknowledgeMonitoringAlert(props.adminId, alert.id);
    await Promise.all([loadAlerts(), loadSummary()]);
    successMessage.value = "告警已确认。";
    errorMessage.value = "";
  } catch (error) {
    showError(error);
  } finally {
    acknowledgingId.value = null;
  }
}

async function saveSettings() {
  if (!settings.value || saving.value) return;
  saving.value = true;
  try {
    const payload = cloneSettings(settings.value);
    delete payload.updated_at;
    delete payload.updated_by;
    const data = await updateMonitoringSettings(props.adminId, payload);
    settings.value = cloneSettings(data?.settings);
    successMessage.value = "监控设置已保存。";
    errorMessage.value = "";
    schedulePoll();
  } catch (error) {
    showError(error);
  } finally {
    saving.value = false;
  }
}

watch(range, () => refreshCurrent());
watch(alertFilter, () => loadAlerts().catch(showError));
watch(activeView, (view) => {
  if (view !== "runs" && traceRun.value) closeTrace();
});

onMounted(async () => {
  document.addEventListener("visibilitychange", onVisibilityChange);
  loading.value = true;
  try {
    await Promise.all([loadSummary(), loadAlerts(), loadSettings()]);
    lastUpdatedAt.value = new Date();
  } catch (error) {
    showError(error);
  } finally {
    loading.value = false;
    schedulePoll();
  }
});

onBeforeUnmount(() => {
  traceRequestId += 1;
  window.clearTimeout(pollTimer);
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
</script>

<template>
  <section class="monitoring-page" :aria-busy="loading">
    <div class="monitoring-toolbar">
      <nav class="monitoring-tabs" aria-label="监控视图">
        <button
          v-for="view in views"
          :key="view.key"
          type="button"
          :class="{ active: activeView === view.key }"
          :aria-current="activeView === view.key ? 'page' : undefined"
          @click="selectView(view.key)"
        >
          {{ view.label }}
        </button>
      </nav>
      <div class="monitoring-toolbar-controls">
        <div class="monitoring-toolbar-actions">
          <span class="monitoring-refresh-time">最近刷新 <time :datetime="lastUpdatedAt?.toISOString()">{{ formatRefreshTime(lastUpdatedAt) }}</time></span>
          <button class="monitoring-refresh-button" type="button" :disabled="loading" @click="refreshCurrent()">
            {{ loading ? "刷新中" : "刷新数据" }}
          </button>
          <div class="monitoring-cloud-state" :class="{ active: exporter?.enabled, warning: exporter?.tracing_requested && !exporter?.configured }">
            <i aria-hidden="true"></i>
            <span>{{ exporter?.enabled ? "LangSmith 已连接" : (exporter?.tracing_requested && !exporter?.configured ? "等待 API Key" : "Trace 未启用") }}</span>
          </div>
        </div>
        <div v-if="activeView === 'overview'" class="monitoring-range" aria-label="统计时间范围">
          <button
            v-for="item in ['24h', '7d', '30d']"
            :key="item"
            type="button"
            :class="{ active: range === item }"
            :aria-pressed="range === item"
            @click="range = item"
          >
            {{ item }}
          </button>
        </div>
      </div>
    </div>

    <p v-if="errorMessage" class="monitoring-message error" role="alert">{{ errorMessage }}</p>
    <p v-if="successMessage" class="monitoring-message success" role="status">{{ successMessage }}</p>
    <p v-if="loading && !summary" class="monitoring-empty" role="status">监控数据加载中...</p>

    <template v-if="activeView === 'overview'">
      <section class="monitoring-kpis" aria-label="运行指标">
        <article v-for="item in kpis" :key="item.label" :class="`tone-${item.tone}`">
          <span>{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
          <small>{{ item.hint }}</small>
        </article>
      </section>
      <section class="monitoring-overview-grid">
        <div class="monitoring-panel trend-panel">
          <header>
            <div><h2>Run 趋势</h2><p>完成 {{ formatNumber(summary?.completed) }} · 失败 {{ formatNumber(summary?.failed) }}</p></div>
            <div class="monitoring-legend" aria-label="图例"><span><i class="legend-completed"></i>已完成</span><span><i class="legend-failed"></i>失败</span></div>
          </header>
          <div class="monitoring-chart" role="img" :aria-label="`Run 数量趋势：共 ${summary?.total || 0} 个，完成 ${summary?.completed || 0} 个，失败 ${summary?.failed || 0} 个`" :style="{ gridTemplateColumns: `repeat(${Math.max(1, summary?.points?.length || 1)}, minmax(24px, 1fr))` }">
            <div class="chart-gridlines" aria-hidden="true"><i></i><i></i><i></i></div>
            <div
              v-for="point in summary?.points || []"
              :key="point.label"
              class="chart-column"
              role="group"
              :aria-label="`${point.label}：共 ${point.started_at}，完成 ${point.completed}，失败 ${point.failed}`"
              :title="`${point.label} · 共 ${point.started_at} · 完成 ${point.completed} · 失败 ${point.failed}`"
            >
              <div class="chart-bars">
                <i class="completed" :style="{ height: `${Math.max(2, Number(point.completed || 0) / chartMax * 100)}%` }"></i>
                <i class="failed" :style="{ height: `${Number(point.failed || 0) ? Math.max(2, Number(point.failed) / chartMax * 100) : 0}%` }"></i>
              </div>
              <span>{{ point.label }}</span>
            </div>
            <p v-if="!(summary?.points || []).some((point) => point.started_at)" class="monitoring-empty">当前范围暂无 Run</p>
          </div>
        </div>
        <div class="monitoring-panel alert-preview">
          <header><div><h2>当前告警</h2><p>{{ formatNumber(summary?.open_alerts) }} 项需要关注</p></div><button type="button" @click="selectView('alerts')">查看全部</button></header>
          <div v-for="alert in alerts.slice(0, 5)" :key="alert.id" class="alert-preview-row">
            <i :class="`severity-${alert.severity}`" aria-hidden="true"></i>
            <div><strong>{{ alert.title }}</strong><span>{{ alertKindLabels[alert.kind] || alert.kind }} · {{ formatDate(alert.last_seen_at) }}</span></div>
            <em :class="`status-${alert.status}`">{{ statusLabels[alert.status] || alert.status }}</em>
          </div>
          <p v-if="!alerts.length" class="monitoring-empty">当前没有告警</p>
        </div>
      </section>
    </template>

    <template v-else-if="activeView === 'runs'">
      <form class="monitoring-filter-bar" @submit.prevent="applyRunFilters">
        <label><span>搜索</span><input v-model.trim="runFilters.search" type="search" placeholder="Run ID、工号、模型或错误" /></label>
        <label><span>入口</span><select v-model="runFilters.entrypoint"><option value="">全部入口</option><option v-for="(label, key) in entrypointLabels" :key="key" :value="key">{{ label }}</option></select></label>
        <label><span>状态</span><select v-model="runFilters.status"><option value="">全部状态</option><option v-for="key in ['queued', 'running', 'completed', 'failed', 'cancelled']" :key="key" :value="key">{{ statusLabels[key] }}</option></select></label>
        <button type="submit">查询</button>
      </form>
      <div class="monitoring-table-wrap">
        <table class="monitoring-table">
          <caption class="monitoring-sr-only">生产 Run 追踪列表</caption>
          <thead><tr><th>Run</th><th>入口</th><th>状态</th><th>模型</th><th>耗时</th><th>Token</th><th>工具</th><th>开始时间</th><th>Trace</th></tr></thead>
          <tbody>
            <tr v-for="run in runs" :key="run.run_id">
              <td><strong>{{ run.run_id }}</strong><small>{{ run.user_id || '匿名用户' }}</small></td>
              <td>{{ entrypointLabels[run.entrypoint] || run.entrypoint }}</td>
              <td><em :class="`status-${run.status}`">{{ statusLabels[run.status] || run.status }}</em></td>
              <td>{{ run.model || '-' }}</td>
              <td>{{ formatDuration(run.duration_ms) }}</td>
              <td>{{ formatNumber(run.total_tokens) }}</td>
              <td>{{ formatNumber(run.tool_count) }}</td>
              <td>{{ formatDate(run.started_at) }}</td>
              <td>
                <button
                  v-if="safeTraceUrl(run.trace_url)"
                  class="monitoring-trace-button"
                  type="button"
                  :aria-label="`查看 Run ${run.run_id} 的 Trace 详情`"
                  @click="openTrace(run, $event)"
                >查看</button>
                <span v-else class="monitoring-trace-pending">待同步</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="!runs.length" class="monitoring-empty">没有匹配的 Run</p>
      </div>
      <footer class="monitoring-pagination"><span>共 {{ formatNumber(runTotal) }} 条</span><div><button type="button" :disabled="runPage <= 1" @click="setRunPage(runPage - 1)">上一页</button><strong>{{ runPage }} / {{ runPageCount }}</strong><button type="button" :disabled="runPage >= runPageCount" @click="setRunPage(runPage + 1)">下一页</button></div></footer>
    </template>

    <template v-else-if="activeView === 'alerts'">
      <div class="monitoring-alert-toolbar">
        <label><span>告警状态</span><select v-model="alertFilter"><option value="">全部状态</option><option value="open">待处理</option><option value="acknowledged">已确认</option><option value="resolved">已恢复</option></select></label>
        <span>共 {{ alerts.length }} 条</span>
      </div>
      <div class="monitoring-alert-list">
        <article v-for="alert in alerts" :key="alert.id" :class="`severity-card-${alert.severity}`">
          <i :class="`severity-${alert.severity}`" aria-hidden="true"></i>
          <div class="alert-main"><header><div><strong>{{ alert.title }}</strong><span>{{ alertKindLabels[alert.kind] || alert.kind }}</span></div><em :class="`status-${alert.status}`">{{ statusLabels[alert.status] || alert.status }}</em></header><p>{{ alert.detail || '无附加信息' }}</p><footer><span>最近 {{ formatDate(alert.last_seen_at) }}</span><span>发生 {{ alert.occurrences }} 次</span><span v-if="alert.run_id">Run {{ alert.run_id }}</span></footer></div>
          <button v-if="alert.status === 'open'" type="button" :disabled="acknowledgingId === alert.id" @click="acknowledge(alert)">{{ acknowledgingId === alert.id ? '确认中' : '确认告警' }}</button>
        </article>
        <p v-if="!alerts.length" class="monitoring-empty" role="status">没有匹配的告警</p>
      </div>
    </template>

    <form v-else-if="activeView === 'settings' && settings" class="monitoring-settings" @submit.prevent="saveSettings">
      <section>
        <header><h2>采集状态</h2><span>运行环境变量只读</span></header>
        <dl class="monitoring-exporter-state">
          <div><dt>采集状态</dt><dd>{{ exporter?.enabled ? '已启用' : '未启用' }}</dd></div>
          <div><dt>API Key</dt><dd>{{ exporter?.configured ? '已配置' : '未配置' }}</dd></div>
          <div><dt>Project</dt><dd>{{ exporter?.project || '-' }}</dd></div>
          <div><dt>待上传</dt><dd>{{ exporter?.queue_size || 0 }} / {{ exporter?.queue_capacity || 256 }}</dd></div>
        </dl>
        <p v-if="exporter?.last_error" class="monitoring-inline-error">{{ exporter.last_error }}</p>
      </section>
      <section>
        <header><h2>告警阈值</h2><span>按运行入口分别生效</span></header>
        <div class="threshold-table">
          <div class="threshold-head"><span>运行入口</span><span>慢 Run（秒）</span><span>无进展（秒）</span></div>
          <div v-for="(label, key) in entrypointLabels" :key="key" class="threshold-row">
            <strong>{{ label }}</strong>
            <label><span>慢 Run（秒）</span><input v-model.number="settings.thresholds[key].slow_seconds" type="number" min="10" max="86400" required /></label>
            <label><span>无进展（秒）</span><input v-model.number="settings.thresholds[key].no_progress_seconds" type="number" min="10" max="86400" required /></label>
          </div>
        </div>
        <div class="settings-fields three">
          <label><span>错误率窗口（秒）</span><input v-model.number="settings.error_rate.window_seconds" type="number" min="60" max="86400" required /></label>
          <label><span>最小样本数</span><input v-model.number="settings.error_rate.minimum_runs" type="number" min="3" max="1000" required /></label>
          <label><span>错误率阈值（%）</span><input v-model.number="settings.error_rate.percent" type="number" min="1" max="100" required /></label>
        </div>
      </section>
      <section>
        <header><h2>保留与刷新</h2><span>Cloud 保留期需同步到 LangSmith Workspace</span></header>
        <div class="settings-fields four">
          <label><span>页面刷新（秒）</span><input v-model.number="settings.refresh_seconds" type="number" min="5" max="300" required /></label>
          <label><span>Cloud Trace（天）</span><input v-model.number="settings.cloud_trace_days" type="number" min="1" max="365" required /></label>
          <label><span>本地 Run（天）</span><input v-model.number="settings.run_retention_days" type="number" min="7" max="730" required /></label>
          <label><span>本地告警（天）</span><input v-model.number="settings.alert_retention_days" type="number" min="30" max="1825" required /></label>
        </div>
      </section>
      <section>
        <header><h2>LangSmith Project</h2><span>按环境隔离 Trace</span></header>
        <div class="settings-fields three"><label><span>Production</span><input v-model.trim="settings.projects.production" maxlength="120" required /></label><label><span>Staging</span><input v-model.trim="settings.projects.staging" maxlength="120" required /></label><label><span>Development</span><input v-model.trim="settings.projects.development" maxlength="120" required /></label></div>
      </section>
      <footer><span>最近更新：{{ formatDate(settings.updated_at) }}<template v-if="settings.updated_by"> · {{ settings.updated_by }}</template></span><button type="submit" :disabled="saving">{{ saving ? '保存中' : '保存设置' }}</button></footer>
    </form>

    <Teleport to="body">
      <div v-if="traceRun" class="trace-drawer-overlay" @mousedown.self="closeTrace">
        <aside
          ref="traceDrawer"
          class="trace-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trace-drawer-title"
          tabindex="-1"
          @keydown.esc="closeTrace"
        >
          <header class="trace-drawer-header">
            <div>
              <span>Run Trace</span>
              <h2 id="trace-drawer-title">{{ traceRun.run_id }}</h2>
            </div>
            <div class="trace-drawer-actions">
              <a :href="safeTraceUrl(traceRun.trace_url)" target="_blank" rel="noopener noreferrer">LangSmith</a>
              <button type="button" aria-label="关闭 Trace 详情" title="关闭" @click="closeTrace">×</button>
            </div>
          </header>

          <div v-if="traceLoading" class="trace-loading" role="status" aria-live="polite">
            <span>正在读取 Trace...</span>
            <i></i><i></i><i></i><i></i>
          </div>

          <div v-else-if="traceError" class="trace-error" role="alert">
            <strong>Trace 暂时无法读取</strong>
            <p>{{ traceError }}</p>
            <div>
              <button type="button" @click="loadTraceDetail">重试</button>
              <a :href="safeTraceUrl(traceRun.trace_url)" target="_blank" rel="noopener noreferrer">前往 LangSmith</a>
            </div>
          </div>

          <template v-else-if="traceDetail">
            <div class="trace-summary-wrap">
              <dl class="trace-summary">
                <div><dt>节点</dt><dd>{{ formatNumber(traceNodes.length) }}</dd></div>
                <div><dt>状态</dt><dd>{{ traceStatusLabel(traceNodes[0]?.status) }}</dd></div>
                <div><dt>总耗时</dt><dd>{{ formatDuration(traceNodes[0]?.duration_ms) }}</dd></div>
                <div><dt>总 Token</dt><dd>{{ formatNumber(traceNodes[0]?.total_tokens) }}</dd></div>
              </dl>
              <p v-if="traceDetail.truncated" class="trace-truncated" role="status">节点数量超过展示上限，仅显示前 200 个。</p>
            </div>
            <div class="trace-drawer-body">
              <nav class="trace-tree" aria-label="Trace 调用树">
                <button
                  v-for="node in traceNodes"
                  :key="node.id"
                  type="button"
                  :class="{ active: selectedTraceNode?.id === node.id }"
                  :style="{ paddingLeft: `${12 + Math.min(Number(node.depth) || 0, 8) * 16}px` }"
                  @click="traceSelectedId = node.id"
                >
                  <i :class="`status-${node.status}`" aria-hidden="true"></i>
                  <span><strong>{{ node.name }}</strong><small>{{ traceTypeLabel(node.run_type) }} · {{ formatDuration(node.duration_ms) }}</small></span>
                </button>
                <p v-if="!traceNodes.length" class="monitoring-empty">Trace 中没有可展示的节点</p>
              </nav>

              <article v-if="selectedTraceNode" class="trace-node-detail">
                <header>
                  <div><span>{{ traceTypeLabel(selectedTraceNode.run_type) }}</span><h3>{{ selectedTraceNode.name }}</h3></div>
                  <em :class="`status-${selectedTraceNode.status}`">{{ traceStatusLabel(selectedTraceNode.status) }}</em>
                </header>
                <dl class="trace-node-meta">
                  <div><dt>开始时间</dt><dd>{{ formatDate(selectedTraceNode.started_at) }}</dd></div>
                  <div><dt>耗时</dt><dd>{{ formatDuration(selectedTraceNode.duration_ms) }}</dd></div>
                  <div><dt>Token</dt><dd>{{ formatNumber(selectedTraceNode.total_tokens) }}</dd></div>
                  <div><dt>类型</dt><dd>{{ selectedTraceNode.run_type || '-' }}</dd></div>
                </dl>
                <p v-if="selectedTraceNode.error" class="trace-node-error" role="alert">{{ formatTracePayload(selectedTraceNode.error) }}</p>
                <details>
                  <summary>输入</summary>
                  <pre>{{ formatTracePayload(selectedTraceNode.inputs) }}</pre>
                </details>
                <details>
                  <summary>输出</summary>
                  <pre>{{ formatTracePayload(selectedTraceNode.outputs) }}</pre>
                </details>
              </article>
            </div>
          </template>
        </aside>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
/* 2026-08-07: dense operations layout for monitoring workflows. */
.monitoring-page {
  --monitor-text: #202939;
  --monitor-muted: #667085;
  --monitor-subtle: #f7f8fa;
  --monitor-border: #dfe3e8;
  --monitor-accent: #176b87;
  --monitor-accent-soft: #edf6f8;
  --monitor-success: #18765f;
  --monitor-warning: #9a6518;
  --monitor-danger: #b43d42;
  display: grid;
  min-width: 0;
  min-height: 0;
  align-content: start;
  gap: 12px;
  color: var(--monitor-text);
}

.monitoring-toolbar-controls,
.monitoring-toolbar-actions {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.monitoring-toolbar-controls {
  margin-left: auto;
}

.monitoring-refresh-time {
  color: #7b8492;
  font-size: 11px;
  white-space: nowrap;
}

.monitoring-refresh-time time {
  margin-left: 4px;
  color: #475467;
  font-variant-numeric: tabular-nums;
}

.monitoring-refresh-button {
  box-sizing: border-box;
  height: 34px;
  min-height: 34px;
  padding: 0 12px;
  color: #344054;
  border: 1px solid #cfd5dd;
  border-radius: 5px;
  background: #fff;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  transition: border-color .16s ease, background-color .16s ease, color .16s ease;
}

.monitoring-refresh-button:hover:not(:disabled) {
  color: var(--monitor-accent);
  border-color: #8bb6c5;
  background: var(--monitor-accent-soft);
}

.monitoring-cloud-state {
  display: flex;
  box-sizing: border-box;
  height: 34px;
  min-height: 34px;
  align-items: center;
  gap: 8px;
  padding: 0 11px;
  border: 1px solid var(--monitor-border);
  border-radius: 5px;
  color: #596273;
  background: var(--monitor-subtle);
  font-size: 12px;
  white-space: nowrap;
}

.monitoring-cloud-state i,
.alert-preview-row > i,
.monitoring-alert-list article > i {
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #d29a43;
}

.monitoring-cloud-state.active { color: var(--monitor-success); border-color: #b8dbd0; background: #eff8f5; }
.monitoring-cloud-state.active i { background: var(--monitor-success); }
.monitoring-cloud-state.warning { color: var(--monitor-warning); border-color: #ead7ad; background: #fff9ed; }
.monitoring-cloud-state.warning i { background: #d39126; }

.monitoring-toolbar {
  display: flex;
  min-width: 0;
  min-height: 46px;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  border-bottom: 1px solid var(--monitor-border);
}

.monitoring-tabs {
  display: flex;
  min-width: 0;
  min-height: 45px;
  gap: 2px;
  border-bottom: 0;
}

.monitoring-tabs button {
  min-height: 45px;
  padding: 0 15px;
  color: #5f6978;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  transition: color .16s ease, background-color .16s ease, border-color .16s ease;
}

.monitoring-tabs button:hover,
.monitoring-tabs button:focus-visible {
  color: var(--monitor-accent);
  background: #f5f8f9;
}

.monitoring-tabs button.active {
  color: #105c76;
  border-bottom-color: var(--monitor-accent);
  background: transparent;
}

.monitoring-range {
  display: inline-flex;
  box-sizing: border-box;
  height: 34px;
  justify-self: auto;
  flex: 0 0 auto;
  padding: 2px;
  border: 1px solid #d7dce2;
  border-radius: 5px;
  background: var(--monitor-subtle);
}

.monitoring-range button {
  min-width: 48px;
  min-height: 28px;
  border: 0;
  border-radius: 4px;
  color: #687386;
  background: transparent;
  cursor: pointer;
  font-size: 11px;
  font-weight: 650;
  transition: color .16s ease, background-color .16s ease, box-shadow .16s ease;
}

.monitoring-range button:hover:not(.active) {
  color: var(--monitor-accent);
  background: #fff;
}

.monitoring-range button.active {
  color: #17485a;
  background: #fff;
  box-shadow: 0 1px 3px rgba(16, 24, 40, .1);
}

.monitoring-message {
  margin: 0;
  padding: 9px 11px;
  border-radius: 5px;
  font-size: 13px;
}

.monitoring-message.error,
.monitoring-inline-error { color: #9d3030; border: 1px solid #f0c7c3; background: #fff2f1; }
.monitoring-message.success { color: var(--monitor-success); border: 1px solid #bde3d6; background: #eef9f5; }

.monitoring-kpis {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0;
  overflow: hidden;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .03);
}

.monitoring-kpis article {
  position: relative;
  display: grid;
  min-height: 92px;
  padding: 13px 14px;
  border: 0;
  border-right: 1px solid #e8ebef;
  border-radius: 0;
  background: #fff;
  overflow: hidden;
}

.monitoring-kpis article:last-child {
  border-right: 0;
}

.monitoring-kpis article::before {
  display: none;
}

.monitoring-kpis span {
  color: #687386;
  font-size: 11px;
  font-weight: 600;
}

.monitoring-kpis small {
  color: #8a93a2;
  font-size: 10px;
}

.monitoring-kpis strong {
  align-self: center;
  color: #273142;
  font-size: 23px;
  font-weight: 720;
  font-variant-numeric: tabular-nums;
}

.monitoring-kpis .tone-active strong { color: var(--monitor-accent); }
.monitoring-kpis .tone-success strong { color: var(--monitor-success); }
.monitoring-kpis .tone-warning strong { color: var(--monitor-warning); }
.monitoring-kpis .tone-danger strong { color: var(--monitor-danger); }

.monitoring-overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(310px, .8fr);
  gap: 12px;
}

.monitoring-panel {
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .03);
}

.monitoring-panel > header,
.monitoring-settings section > header {
  display: flex;
  min-height: 57px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.monitoring-panel > header {
  padding: 10px 14px;
  border-bottom: 1px solid #e8ebef;
}

.monitoring-panel > header > div {
  display: grid;
  gap: 3px;
}

.monitoring-panel h2,
.monitoring-settings h2 {
  margin: 0;
  color: #273142;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0;
}

.monitoring-settings header span { color: #7b8493; font-size: 11px; }

.monitoring-panel header p {
  margin: 0;
  color: #7b8493;
  font-size: 11px;
}

.monitoring-panel header button {
  min-height: 34px;
  padding: 0 8px;
  border: 0;
  border-radius: 4px;
  color: var(--monitor-accent);
  background: transparent;
  cursor: pointer;
  font-size: 12px;
  font-weight: 650;
}

.monitoring-panel header button:hover {
  background: var(--monitor-accent-soft);
}

.monitoring-legend {
  display: flex !important;
  grid-auto-flow: column;
  gap: 14px !important;
  color: #667085;
  font-size: 11px;
}

.monitoring-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.monitoring-legend i {
  width: 9px;
  height: 9px;
  border-radius: 2px;
}

.monitoring-chart {
  position: relative;
  display: grid;
  grid-template-columns: repeat(12, minmax(24px, 1fr));
  gap: 7px;
  height: 247px;
  margin: 0;
  padding: 18px 14px 0;
  border-bottom: 0;
  background: #fff;
}

.chart-gridlines {
  position: absolute;
  z-index: 0;
  inset: 18px 14px 22px;
  display: grid;
  grid-template-rows: repeat(3, 1fr);
  pointer-events: none;
}

.chart-gridlines i {
  border-top: 1px dashed #e6e9ed;
}

.chart-column {
  z-index: 1;
  display: grid;
  grid-template-rows: minmax(0, 1fr) 22px;
  min-width: 0;
}

.chart-bars {
  display: flex;
  min-height: 0;
  align-items: end;
  justify-content: center;
  gap: 3px;
}

.chart-bars i {
  width: min(13px, 40%);
  min-height: 0;
  border-radius: 2px 2px 0 0;
  transition: opacity .16s ease;
}

.chart-column:hover .chart-bars i {
  opacity: .72;
}

.chart-bars .completed,
.legend-completed {
  background: #198170;
}

.chart-bars .failed,
.legend-failed {
  background: #c84d52;
}

.chart-column > span {
  align-self: end;
  overflow: hidden;
  color: #778190;
  font-size: 9px;
  font-variant-numeric: tabular-nums;
  text-align: center;
  white-space: nowrap;
}

.alert-preview {
  align-content: start;
  min-height: 305px;
}

.alert-preview-row {
  display: grid;
  grid-template-columns: 9px minmax(0, 1fr) auto;
  min-height: 49px;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  border-bottom: 1px solid #edf0f4;
}

.alert-preview-row > div { display: grid; min-width: 0; gap: 3px; }

.alert-preview-row:last-of-type {
  border-bottom: 0;
}

.alert-preview-row strong {
  overflow: hidden;
  color: #303a4b;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alert-preview-row span {
  color: #7d8694;
  font-size: 10px;
}

.severity-critical { background: #c53f46 !important; }
.severity-high { background: #d27137 !important; }
.severity-low { background: #47769b !important; }

.monitoring-empty {
  align-self: center;
  justify-self: center;
  margin: 22px;
  color: #7f8997;
  font-size: 13px;
}

.monitoring-filter-bar {
  display: grid;
  grid-template-columns: minmax(260px, 1fr) minmax(150px, 180px) minmax(140px, 160px) auto;
  align-items: end;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .03);
}

.monitoring-filter-bar label,
.monitoring-alert-toolbar label,
.settings-fields label,
.threshold-row label {
  display: grid;
  min-width: 0;
  gap: 6px;
  color: #596273;
  font-size: 11px;
  font-weight: 600;
}

.monitoring-page input,
.monitoring-page select {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 38px;
  padding: 0 10px;
  border: 1px solid #cfd5dd;
  border-radius: 5px;
  color: #273142;
  background: #fff;
  font-family: inherit;
  font-size: 12px;
  transition: border-color .16s ease, box-shadow .16s ease;
}

.monitoring-page input:hover,
.monitoring-page select:hover {
  border-color: #aeb7c3;
}

.monitoring-page input:focus,
.monitoring-page select:focus,
.monitoring-page button:focus-visible {
  outline: 2px solid #68a8bd;
  outline-offset: 2px;
}

.monitoring-filter-bar > button,
.monitoring-alert-list article > button,
.monitoring-settings > footer button {
  min-height: 38px;
  padding: 0 16px;
  color: #fff;
  border: 1px solid var(--monitor-accent);
  border-radius: 5px;
  background: var(--monitor-accent);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  transition: background-color .16s ease, border-color .16s ease, opacity .16s ease;
}

.monitoring-page button:disabled { opacity: .5; cursor: not-allowed; }
.monitoring-page button:active:not(:disabled) { opacity: .82; }

.monitoring-filter-bar > button:hover:not(:disabled),
.monitoring-alert-list article > button:hover:not(:disabled),
.monitoring-settings > footer button:hover:not(:disabled) {
  border-color: #105a73;
  background: #105a73;
}

.monitoring-table-wrap {
  min-width: 0;
  overflow-x: auto;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .03);
}

.monitoring-table {
  width: 100%;
  min-width: 1000px;
  border-collapse: collapse;
  font-size: 11px;
}

.monitoring-table th {
  position: sticky;
  z-index: 1;
  top: 0;
  height: 38px;
  padding: 0 11px;
  color: #5f6978;
  border-bottom: 1px solid var(--monitor-border);
  background: #f5f6f8;
  font-size: 10px;
  font-weight: 700;
  text-align: left;
  white-space: nowrap;
}

.monitoring-table td {
  height: 50px;
  padding: 6px 11px;
  color: #3d4655;
  border-top: 1px solid #eaedf0;
  font-variant-numeric: tabular-nums;
}

.monitoring-table td:first-child { max-width: 210px; }
.monitoring-table td:first-child strong,
.monitoring-table td:first-child small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.monitoring-table tbody tr:hover td {
  background: #f8fafb;
}

.monitoring-table td:first-child strong {
  color: #273142;
  font-size: 11px;
}

.monitoring-table td:first-child small {
  color: #858e9c;
  font-size: 10px;
}

.monitoring-table a {
  color: var(--monitor-accent);
  font-weight: 600;
  text-decoration: none;
}

.monitoring-trace-button {
  min-height: 30px;
  padding: 0 8px;
  color: var(--monitor-accent);
  border: 0;
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}

.monitoring-trace-button:hover {
  background: var(--monitor-accent-soft);
}

.monitoring-trace-pending {
  color: #8a93a2;
}

.monitoring-table em,
.alert-preview-row em,
.monitoring-alert-list em {
  display: inline-flex;
  width: max-content;
  min-height: 22px;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  border-radius: 999px;
  color: #596476;
  background: #eef1f5;
  font-size: 10px;
  font-style: normal;
  white-space: nowrap;
}

.monitoring-table em::before,
.alert-preview-row em::before,
.monitoring-alert-list em::before {
  width: 5px;
  height: 5px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: currentColor;
  content: "";
}

.status-completed,
.status-resolved,
.status-success { color: var(--monitor-success) !important; background: #eaf7f2 !important; }
.status-failed,
.status-open,
.status-error { color: #9d3030 !important; background: #fff0ef !important; }
.status-running,
.status-acknowledged,
.status-pending { color: var(--monitor-warning) !important; background: #fff6e7 !important; }
.status-queued { color: #245f88 !important; background: #edf5fb !important; }

.monitoring-pagination {
  display: flex;
  min-height: 40px;
  align-items: center;
  justify-content: space-between;
  color: #697385;
  font-size: 11px;
}

.monitoring-pagination div { display: flex; align-items: center; gap: 8px; }

.monitoring-pagination button {
  min-height: 34px;
  padding: 0 12px;
  color: #3d4858;
  border: 1px solid #d2d9e2;
  border-radius: 5px;
  background: #fff;
  cursor: pointer;
  font-size: 11px;
  transition: border-color .16s ease, background-color .16s ease, color .16s ease;
}

.monitoring-pagination button:hover:not(:disabled) {
  color: var(--monitor-accent);
  border-color: #8bb6c5;
  background: var(--monitor-accent-soft);
}

.monitoring-alert-toolbar {
  display: flex;
  min-height: 62px;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 12px;
  color: #697385;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  font-size: 11px;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .03);
}

.monitoring-alert-toolbar label {
  width: 200px;
}

.monitoring-alert-list {
  display: grid;
  gap: 7px;
}

.monitoring-alert-list > .monitoring-empty {
  box-sizing: border-box;
  display: grid;
  width: 100%;
  min-height: 92px;
  place-items: center;
  margin: 0;
  padding: 20px;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .025);
}

.monitoring-alert-list article {
  display: grid;
  grid-template-columns: 9px minmax(0, 1fr) auto;
  min-height: 84px;
  align-items: center;
  gap: 12px;
  padding: 11px 13px 11px 11px;
  border: 1px solid var(--monitor-border);
  border-left: 3px solid #d29a43;
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .025);
}

.monitoring-alert-list article.severity-card-critical { border-left-color: #c53f46; }
.monitoring-alert-list article.severity-card-high { border-left-color: #d27137; }
.monitoring-alert-list article.severity-card-low { border-left-color: #47769b; }

.alert-main {
  display: grid;
  min-width: 0;
  gap: 5px;
}

.alert-main header,
.alert-main footer {
  display: flex;
  align-items: center;
  gap: 10px;
}

.alert-main header {
  flex-wrap: nowrap;
  justify-content: space-between;
}

.alert-main header > div {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 8px;
}

.alert-main header > div strong {
  overflow: hidden;
  color: #2d3748;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alert-main header > div span {
  color: #7b8493;
  font-size: 10px;
  white-space: nowrap;
}

.alert-main p {
  margin: 0;
  color: #596273;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.alert-main footer {
  flex-wrap: wrap;
  gap: 12px;
  color: #818a98;
  font-size: 10px;
}

.monitoring-settings {
  display: grid;
  gap: 0;
  overflow: hidden;
  border: 1px solid var(--monitor-border);
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(16, 24, 40, .03);
}

.monitoring-settings > section {
  display: grid;
  gap: 14px;
  padding: 15px 16px;
  border: 0;
  border-bottom: 1px solid #e8ebef;
  border-radius: 0;
}

.monitoring-settings section > header {
  min-height: 28px;
}

.monitoring-exporter-state {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
  margin: 0;
  overflow: hidden;
  border: 1px solid #e2e6ea;
  border-radius: 5px;
}

.monitoring-exporter-state div {
  padding: 10px 12px;
  border-left: 0;
  border-right: 1px solid #e2e6ea;
  background: var(--monitor-subtle);
}

.monitoring-exporter-state div:last-child {
  border-right: 0;
}

.monitoring-exporter-state dt {
  color: #737d8c;
  font-size: 10px;
}

.monitoring-exporter-state dd {
  margin: 5px 0 0;
  overflow: hidden;
  color: #344054;
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.monitoring-inline-error {
  margin: 0;
  padding: 9px 10px;
  border-radius: 5px;
  font-size: 12px;
  overflow-wrap: anywhere;
}

.threshold-table {
  display: grid;
  overflow: hidden;
  border: 1px solid #e0e4e8;
  border-radius: 5px;
}

.threshold-head,
.threshold-row {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(130px, .65fr) minmax(130px, .65fr);
  min-height: 46px;
  align-items: center;
  gap: 10px;
  padding: 5px 10px;
}

.threshold-row + .threshold-row { border-top: 1px solid #e6eaf0; }

.threshold-head {
  min-height: 34px;
  color: #697386;
  background: #f5f6f8;
  font-size: 10px;
}

.threshold-row label {
  display: grid;
  min-width: 0;
}

.threshold-row label > span {
  display: none;
}

.threshold-row strong {
  color: #344054;
  font-size: 12px;
}

.settings-fields {
  display: grid;
  gap: 10px;
}

.settings-fields.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.settings-fields.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }

.monitoring-settings > footer {
  display: flex;
  min-height: 58px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  color: #747e8e;
  background: #fafbfc;
  font-size: 11px;
}

.monitoring-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.trace-drawer-overlay {
  position: fixed;
  z-index: 4000;
  inset: 0;
  display: flex;
  justify-content: flex-end;
  background: rgba(17, 24, 39, .38);
}

.trace-drawer {
  display: grid;
  width: min(860px, calc(100vw - 24px));
  height: 100dvh;
  grid-template-rows: auto auto minmax(0, 1fr);
  overflow: hidden;
  color: #273142;
  border-left: 1px solid #d9dee5;
  background: #fff;
  box-shadow: -12px 0 28px rgba(17, 24, 39, .16);
}

.trace-drawer:focus-visible {
  outline: 2px solid #68a8bd;
  outline-offset: -2px;
}

.trace-drawer-header {
  display: flex;
  min-height: 68px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 16px 10px 20px;
  border-bottom: 1px solid #e2e6eb;
  background: #fff;
}

.trace-drawer-header > div:first-child {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.trace-drawer-header span {
  color: #727d8d;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
}

.trace-drawer-header h2 {
  margin: 0;
  overflow: hidden;
  color: #273142;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trace-drawer-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.trace-drawer-actions a,
.trace-error a {
  display: inline-flex;
  min-height: 36px;
  align-items: center;
  padding: 0 11px;
  color: #176b87;
  border: 1px solid #b9d1d9;
  border-radius: 5px;
  background: #f4fafb;
  font-size: 12px;
  font-weight: 650;
  text-decoration: none;
}

.trace-drawer-actions button {
  width: 38px;
  height: 38px;
  padding: 0;
  color: #526071;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  cursor: pointer;
  font-size: 24px;
  line-height: 1;
}

.trace-drawer-actions button:hover {
  border-color: #d7dde4;
  background: #f5f7f9;
}

.trace-loading {
  display: grid;
  align-content: start;
  gap: 12px;
  padding: 28px 22px;
  color: #697386;
  font-size: 13px;
}

.trace-loading i {
  display: block;
  width: 100%;
  height: 48px;
  border-radius: 5px;
  background: #f0f2f5;
  animation: trace-pulse 1.2s ease-in-out infinite alternate;
}

.trace-loading i:nth-of-type(2) { width: 82%; }
.trace-loading i:nth-of-type(3) { width: 94%; }
.trace-loading i:nth-of-type(4) { width: 68%; }

@keyframes trace-pulse {
  from { opacity: .55; }
  to { opacity: 1; }
}

.trace-error {
  display: grid;
  max-width: 520px;
  align-self: start;
  justify-self: center;
  gap: 9px;
  margin: 48px 20px;
  padding: 18px;
  color: #5e6877;
  border: 1px solid #ecc7c4;
  border-radius: 6px;
  background: #fff7f6;
  font-size: 12px;
}

.trace-error strong { color: #8e3131; font-size: 14px; }
.trace-error p { margin: 0; line-height: 1.6; }
.trace-error > div { display: flex; gap: 8px; }
.trace-error button {
  min-height: 36px;
  padding: 0 14px;
  color: #fff;
  border: 1px solid #176b87;
  border-radius: 5px;
  background: #176b87;
  cursor: pointer;
  font-size: 12px;
  font-weight: 650;
}

.trace-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  border-bottom: 1px solid #e2e6eb;
  background: #f8f9fb;
}

.trace-summary div {
  min-width: 0;
  padding: 10px 14px;
  border-right: 1px solid #e2e6eb;
}

.trace-summary div:last-child { border-right: 0; }
.trace-summary dt,
.trace-node-meta dt { color: #788292; font-size: 10px; }
.trace-summary dd,
.trace-node-meta dd {
  margin: 4px 0 0;
  overflow: hidden;
  color: #303a4a;
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trace-truncated {
  margin: 0;
  padding: 7px 14px;
  color: #815b1b;
  border-bottom: 1px solid #eadbbd;
  background: #fff9ed;
  font-size: 11px;
}

.trace-drawer-body {
  display: grid;
  min-height: 0;
  grid-template-columns: 260px minmax(0, 1fr);
  overflow: hidden;
}

.trace-tree {
  min-width: 0;
  overflow-y: auto;
  border-right: 1px solid #e2e6eb;
  background: #fafbfc;
}

.trace-tree > button {
  display: grid;
  width: 100%;
  min-height: 54px;
  grid-template-columns: 7px minmax(0, 1fr);
  align-items: center;
  gap: 9px;
  padding-top: 7px;
  padding-right: 10px;
  padding-bottom: 7px;
  color: #394456;
  border: 0;
  border-bottom: 1px solid #eceff2;
  background: transparent;
  cursor: pointer;
  text-align: left;
}

.trace-tree > button:hover { background: #f1f5f7; }
.trace-tree > button.active { background: #eaf4f7; box-shadow: inset 3px 0 #176b87; }
.trace-tree > button > i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #8c96a5;
}
.trace-tree > button > i.status-success { background: #18765f !important; }
.trace-tree > button > i.status-error { background: #b13f43 !important; }
.trace-tree > button > i.status-pending { background: #b27a25 !important; }
.trace-tree > button > span { display: grid; min-width: 0; gap: 3px; }
.trace-tree strong { overflow: hidden; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.trace-tree small { color: #7d8795; font-size: 10px; }

.trace-node-detail {
  min-width: 0;
  overflow-y: auto;
  padding: 18px 20px 28px;
}

.trace-node-detail > header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid #e5e8ec;
}

.trace-node-detail > header > div { display: grid; min-width: 0; gap: 4px; }
.trace-node-detail > header span { color: #788292; font-size: 10px; font-weight: 700; }
.trace-node-detail h3 {
  margin: 0;
  overflow-wrap: anywhere;
  color: #273142;
  font-size: 16px;
  letter-spacing: 0;
}

.trace-node-detail em {
  display: inline-flex;
  min-height: 24px;
  align-items: center;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 10px;
  font-style: normal;
  white-space: nowrap;
}

.trace-node-meta {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  padding: 14px 0;
  border-bottom: 1px solid #e5e8ec;
}

.trace-node-meta div { min-width: 0; padding-right: 10px; }
.trace-node-error {
  margin: 14px 0 0;
  padding: 10px 12px;
  color: #8e3131;
  border-left: 3px solid #bd4a4e;
  background: #fff3f2;
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.trace-node-detail details {
  border-bottom: 1px solid #e5e8ec;
}

.trace-node-detail summary {
  padding: 14px 2px;
  color: #394456;
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
}

.trace-node-detail pre {
  max-height: 340px;
  margin: 0 0 14px;
  padding: 12px;
  overflow: auto;
  color: #314052;
  border: 1px solid #e1e5ea;
  border-radius: 5px;
  background: #f7f8fa;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 1180px) {
  .monitoring-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .monitoring-kpis article:nth-child(3) { border-right: 0; }
  .monitoring-kpis article:nth-child(-n + 3) { border-bottom: 1px solid #e8ebef; }
  .monitoring-overview-grid { grid-template-columns: 1fr; }
}

@media (max-width: 900px) {
  .monitoring-toolbar { flex-wrap: wrap; }
  .monitoring-filter-bar { grid-template-columns: minmax(220px, 1fr) 1fr 1fr; }
  .monitoring-filter-bar > button { grid-column: 3; }
  .monitoring-exporter-state,
  .settings-fields.four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .monitoring-exporter-state div:nth-child(2) { border-right: 0; }
  .monitoring-exporter-state div:nth-child(-n + 2) { border-bottom: 1px solid #e2e6ea; }
}

@media (max-width: 720px) {
  .monitoring-toolbar {
    align-items: stretch;
    flex-wrap: wrap;
    gap: 0 8px;
    overflow: visible;
  }

  .monitoring-tabs {
    width: 100%;
    flex: 1 0 100%;
    overflow-x: auto;
  }

  .monitoring-tabs button {
    min-height: 44px;
  }

  .monitoring-range {
    align-self: center;
  }

  .monitoring-toolbar-controls {
    flex-wrap: wrap;
  }

  .monitoring-filter-bar {
    grid-template-columns: 1fr 1fr;
  }

  .monitoring-filter-bar label:first-child {
    grid-column: 1 / -1;
  }

  .monitoring-filter-bar > button {
    grid-column: auto;
  }

  .monitoring-page input,
  .monitoring-page select {
    min-height: 44px;
    font-size: 16px;
  }

  .monitoring-refresh-button,
  .monitoring-filter-bar > button,
  .monitoring-alert-list article > button,
  .monitoring-settings > footer button,
  .monitoring-pagination button {
    min-height: 44px;
  }

  .settings-fields.three {
    grid-template-columns: 1fr;
  }

  .trace-drawer { width: 100vw; }
  .trace-drawer-body {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(120px, 32vh) minmax(0, 1fr);
  }
  .trace-tree { border-right: 0; border-bottom: 1px solid #e2e6eb; }
  .trace-node-detail { padding: 15px 14px 24px; }
  .trace-drawer-actions a { display: none; }
  .trace-drawer-actions button { width: 44px; height: 44px; }
  .trace-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .trace-summary div:nth-child(2) { border-right: 0; }
  .trace-summary div:nth-child(-n + 2) { border-bottom: 1px solid #e2e6eb; }
  .trace-node-meta { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 8px; }
}

@media (max-width: 520px) {
  .monitoring-page { gap: 10px; }

  .monitoring-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }

  .monitoring-refresh-button,
  .monitoring-cloud-state {
    box-sizing: border-box;
    min-width: 0;
    justify-content: center;
    width: 100%;
  }

  .monitoring-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }

  .monitoring-tabs {
    display: grid;
    width: 100%;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .monitoring-tabs button {
    min-width: 0;
    padding: 0 4px;
    font-size: 12px;
  }

  .monitoring-range {
    height: 44px;
    align-self: center;
    justify-self: end;
  }

  .monitoring-range button {
    min-height: 38px;
  }

  .monitoring-toolbar-controls {
    display: grid;
    width: 100%;
    grid-template-columns: minmax(0, 1fr);
    margin-left: 0;
  }

  .monitoring-toolbar-actions {
    display: grid;
    width: 100%;
    flex: 1 0 100%;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .monitoring-refresh-time {
    grid-column: 1 / -1;
  }

  .monitoring-refresh-button,
  .monitoring-cloud-state {
    height: 44px;
    min-height: 44px;
  }

  .monitoring-kpis article {
    min-height: 84px;
    padding: 11px 12px;
    border-right: 1px solid #e8ebef;
    border-bottom: 1px solid #e8ebef;
  }

  .monitoring-kpis article:nth-child(2n) { border-right: 0; }
  .monitoring-kpis article:nth-last-child(-n + 2) { border-bottom: 0; }
  .monitoring-kpis strong { font-size: 21px; }

  .monitoring-chart {
    height: 218px;
    padding-inline: 10px;
    gap: 3px;
  }

  .chart-gridlines { right: 10px; left: 10px; }
  .chart-column > span { display: none; }
  .monitoring-legend { gap: 9px !important; }

  .monitoring-filter-bar { grid-template-columns: 1fr; }
  .monitoring-filter-bar label:first-child { grid-column: auto; }

  .monitoring-alert-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .monitoring-alert-toolbar label { width: 100%; }

  .monitoring-alert-list article {
    grid-template-columns: 7px minmax(0, 1fr);
  }

  .monitoring-alert-list article > button {
    grid-column: 2;
    justify-self: stretch;
  }

  .alert-main header {
    align-items: flex-start;
  }

  .alert-main header > div {
    display: grid;
    gap: 2px;
  }

  .alert-main header > div span { white-space: normal; }
  .monitoring-exporter-state { grid-template-columns: 1fr; }
  .monitoring-exporter-state div { border-right: 0; border-bottom: 1px solid #e2e6ea; }
  .monitoring-exporter-state div:last-child { border-bottom: 0; }

  .threshold-head { display: none; }
  .threshold-row { grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px; }
  .threshold-row strong { grid-column: 1 / -1; }
  .threshold-row label { gap: 5px; }
  .threshold-row label > span { display: block; color: #697386; font-size: 10px; }
  .settings-fields.four { grid-template-columns: 1fr; }

  .monitoring-settings > footer,
  .monitoring-pagination {
    align-items: stretch;
    flex-direction: column;
  }

  .monitoring-settings > footer button { width: 100%; }
}

@media (prefers-reduced-motion: reduce) {
  .monitoring-page *,
  .monitoring-page *::before,
  .monitoring-page *::after {
    scroll-behavior: auto !important;
    transition-duration: .01ms !important;
  }
}
</style>
