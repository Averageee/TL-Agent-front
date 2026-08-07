<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  acknowledgeMonitoringAlert,
  fetchMonitoringAlerts,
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
let pollTimer = null;
let refreshing = false;

const runPageCount = computed(() => Math.max(1, Math.ceil(runTotal.value / runPageSize)));
const chartMax = computed(() => Math.max(1, ...(summary.value?.points || []).map((point) => Number(point.started_at) || 0)));
const kpis = computed(() => [
  { label: "Run 总数", value: formatNumber(summary.value?.total), hint: range.value.toUpperCase(), tone: "blue" },
  { label: "运行中", value: formatNumber(summary.value?.running), hint: "排队与执行中", tone: "teal" },
  { label: "成功率", value: `${Number(summary.value?.success_rate || 0).toFixed(1)}%`, hint: `${formatNumber(summary.value?.failed)} 个失败`, tone: "green" },
  { label: "P95 耗时", value: formatDuration(summary.value?.p95_duration_ms), hint: "已结束 Run", tone: "amber" },
  { label: "Token", value: formatCompact(summary.value?.total_tokens), hint: "输入与输出合计", tone: "indigo" },
  { label: "当前告警", value: formatNumber(summary.value?.open_alerts), hint: "待处理与已确认", tone: "red" }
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

function safeTraceUrl(url) {
  return /^https:\/\//i.test(String(url || "")) ? String(url) : "";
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

onMounted(async () => {
  document.addEventListener("visibilitychange", onVisibilityChange);
  loading.value = true;
  try {
    await Promise.all([loadSummary(), loadAlerts(), loadSettings()]);
  } catch (error) {
    showError(error);
  } finally {
    loading.value = false;
    schedulePoll();
  }
});

onBeforeUnmount(() => {
  window.clearTimeout(pollTimer);
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
</script>

<template>
  <section class="monitoring-page" :aria-busy="loading">
    <header class="monitoring-heading">
      <div>
        <h1>监控管理</h1>
        <p>生产 Run 状态、告警与 LangSmith Trace</p>
      </div>
      <div class="monitoring-cloud-state" :class="{ active: exporter?.enabled, warning: exporter?.tracing_requested && !exporter?.configured }">
        <i aria-hidden="true"></i>
        <span>{{ exporter?.enabled ? "LangSmith 已连接" : (exporter?.tracing_requested && !exporter?.configured ? "等待 API Key" : "Trace 未启用") }}</span>
      </div>
    </header>

    <nav class="monitoring-tabs" aria-label="监控视图">
      <button v-for="view in views" :key="view.key" type="button" :class="{ active: activeView === view.key }" @click="selectView(view.key)">
        {{ view.label }}
      </button>
    </nav>

    <p v-if="errorMessage" class="monitoring-message error" role="alert">{{ errorMessage }}</p>
    <p v-if="successMessage" class="monitoring-message success" role="status">{{ successMessage }}</p>
    <p v-if="loading && !summary" class="monitoring-empty" role="status">监控数据加载中...</p>

    <template v-if="activeView === 'overview'">
      <div class="monitoring-range" aria-label="统计时间范围">
        <button v-for="item in ['24h', '7d', '30d']" :key="item" type="button" :class="{ active: range === item }" @click="range = item">{{ item }}</button>
      </div>
      <section class="monitoring-kpis" aria-label="运行指标">
        <article v-for="item in kpis" :key="item.label" :class="`tone-${item.tone}`">
          <span>{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
          <small>{{ item.hint }}</small>
        </article>
      </section>
      <section class="monitoring-overview-grid">
        <div class="monitoring-panel trend-panel">
          <header><h2>Run 趋势</h2><span>完成 / 失败</span></header>
          <div class="monitoring-chart" role="img" :aria-label="`Run 数量趋势：共 ${summary?.total || 0} 个，完成 ${summary?.completed || 0} 个，失败 ${summary?.failed || 0} 个`" :style="{ gridTemplateColumns: `repeat(${Math.max(1, summary?.points?.length || 1)}, minmax(24px, 1fr))` }">
            <div v-for="point in summary?.points || []" :key="point.label" class="chart-column">
              <div class="chart-bars">
                <i class="completed" :style="{ height: `${Math.max(2, Number(point.completed || 0) / chartMax * 100)}%` }"></i>
                <i class="failed" :style="{ height: `${Number(point.failed || 0) ? Math.max(2, Number(point.failed) / chartMax * 100) : 0}%` }"></i>
              </div>
              <span>{{ point.label }}</span>
            </div>
            <p v-if="!(summary?.points || []).some((point) => point.started_at)" class="monitoring-empty">当前范围暂无 Run</p>
          </div>
          <footer><span><i class="legend-completed"></i>已完成</span><span><i class="legend-failed"></i>失败</span></footer>
        </div>
        <div class="monitoring-panel alert-preview">
          <header><h2>当前告警</h2><button type="button" @click="selectView('alerts')">查看全部</button></header>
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
              <td><a v-if="safeTraceUrl(run.trace_url)" :href="safeTraceUrl(run.trace_url)" target="_blank" rel="noopener noreferrer">打开</a><span v-else>-</span></td>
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
        <article v-for="alert in alerts" :key="alert.id">
          <i :class="`severity-${alert.severity}`" aria-hidden="true"></i>
          <div class="alert-main"><header><strong>{{ alert.title }}</strong><em :class="`status-${alert.status}`">{{ statusLabels[alert.status] || alert.status }}</em></header><p>{{ alert.detail || '无附加信息' }}</p><footer><span>{{ alertKindLabels[alert.kind] || alert.kind }}</span><span>最近：{{ formatDate(alert.last_seen_at) }}</span><span>次数：{{ alert.occurrences }}</span><span v-if="alert.run_id">Run：{{ alert.run_id }}</span></footer></div>
          <button v-if="alert.status === 'open'" type="button" :disabled="acknowledgingId === alert.id" @click="acknowledge(alert)">{{ acknowledgingId === alert.id ? '确认中' : '确认告警' }}</button>
        </article>
        <p v-if="!alerts.length" class="monitoring-empty">没有匹配的告警</p>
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
          <div v-for="(label, key) in entrypointLabels" :key="key" class="threshold-row"><strong>{{ label }}</strong><input v-model.number="settings.thresholds[key].slow_seconds" type="number" min="10" max="86400" required /><input v-model.number="settings.thresholds[key].no_progress_seconds" type="number" min="10" max="86400" required /></div>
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
        <header><h2>LangSmith Projects</h2><span>按环境隔离 Trace</span></header>
        <div class="settings-fields three"><label><span>Production</span><input v-model.trim="settings.projects.production" maxlength="120" required /></label><label><span>Staging</span><input v-model.trim="settings.projects.staging" maxlength="120" required /></label><label><span>Development</span><input v-model.trim="settings.projects.development" maxlength="120" required /></label></div>
      </section>
      <footer><span>最近更新：{{ formatDate(settings.updated_at) }}<template v-if="settings.updated_by"> · {{ settings.updated_by }}</template></span><button type="submit" :disabled="saving">{{ saving ? '保存中' : '保存设置' }}</button></footer>
    </form>
  </section>
</template>

<style scoped>
.monitoring-page { display: grid; gap: 16px; min-width: 0; color: #172033; }
.monitoring-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 4px 2px 0; }
.monitoring-heading h1 { margin: 0; font-size: 22px; line-height: 1.25; letter-spacing: 0; }
.monitoring-heading p { margin: 5px 0 0; color: #6b7485; font-size: 13px; }
.monitoring-cloud-state { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 12px; border: 1px solid #d9e0e9; border-radius: 6px; background: #fff; color: #6b7485; font-size: 13px; white-space: nowrap; }
.monitoring-cloud-state i { width: 8px; height: 8px; border-radius: 50%; background: #98a1b1; }
.monitoring-cloud-state.active { color: #17634f; border-color: #badfd3; background: #f2faf7; }
.monitoring-cloud-state.active i { background: #1f9d76; }
.monitoring-cloud-state.warning { color: #8a5a12; border-color: #ead3a5; background: #fff9ed; }
.monitoring-cloud-state.warning i { background: #d89524; }
.monitoring-tabs { display: flex; gap: 4px; min-height: 44px; border-bottom: 1px solid #dce2ea; }
.monitoring-tabs button, .monitoring-range button { border: 0; background: transparent; color: #687386; cursor: pointer; }
.monitoring-tabs button { min-height: 44px; padding: 0 16px; border-bottom: 2px solid transparent; font-weight: 600; }
.monitoring-tabs button:hover, .monitoring-tabs button:focus-visible { color: #0b4f82; background: #f4f7fa; }
.monitoring-tabs button.active { color: #0b4f82; border-bottom-color: #0b6ea8; }
.monitoring-message { margin: 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; }
.monitoring-message.error, .monitoring-inline-error { color: #9d3030; background: #fff2f1; border: 1px solid #f0c7c3; }
.monitoring-message.success { color: #17634f; background: #eef9f5; border: 1px solid #bde3d6; }
.monitoring-range { display: inline-flex; justify-self: end; padding: 3px; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.monitoring-range button { min-width: 52px; min-height: 40px; border-radius: 4px; }
.monitoring-range button.active { color: #fff; background: #0b5c8f; }
.monitoring-kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; }
.monitoring-kpis article { position: relative; display: grid; min-height: 116px; padding: 15px; overflow: hidden; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.monitoring-kpis article::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 3px; background: #0b6ea8; }
.monitoring-kpis span, .monitoring-kpis small { color: #737d8f; font-size: 12px; }
.monitoring-kpis strong { align-self: center; font-size: 25px; line-height: 1.1; letter-spacing: 0; }
.monitoring-kpis .tone-teal::before { background: #13877c; } .monitoring-kpis .tone-green::before { background: #27875e; } .monitoring-kpis .tone-amber::before { background: #c4811e; } .monitoring-kpis .tone-indigo::before { background: #5268a5; } .monitoring-kpis .tone-red::before { background: #bd4c4c; }
.monitoring-overview-grid { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(320px, .8fr); gap: 12px; }
.monitoring-panel { min-width: 0; padding: 16px; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.monitoring-panel > header, .monitoring-settings section > header { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 32px; }
.monitoring-panel h2, .monitoring-settings h2 { margin: 0; font-size: 15px; letter-spacing: 0; }
.monitoring-panel header span, .monitoring-settings header span { color: #7b8493; font-size: 12px; }
.monitoring-panel header button { min-height: 36px; border: 0; background: transparent; color: #0b5c8f; cursor: pointer; }
.monitoring-chart { position: relative; display: grid; grid-template-columns: repeat(12, minmax(24px, 1fr)); gap: 7px; height: 235px; margin-top: 12px; padding-top: 10px; border-bottom: 1px solid #dce2ea; }
.chart-column { display: grid; grid-template-rows: 1fr 22px; min-width: 0; }
.chart-bars { display: flex; align-items: end; justify-content: center; gap: 2px; min-height: 0; }
.chart-bars i { width: min(11px, 42%); min-height: 0; border-radius: 2px 2px 0 0; }
.chart-bars .completed { background: #148477; } .chart-bars .failed { background: #c94d4d; }
.chart-column > span { align-self: end; overflow: hidden; color: #858e9d; font-size: 10px; text-align: center; white-space: nowrap; }
.trend-panel footer { display: flex; gap: 18px; padding-top: 10px; color: #687386; font-size: 12px; }
.trend-panel footer span { display: inline-flex; align-items: center; gap: 6px; }
.trend-panel footer i { width: 9px; height: 9px; border-radius: 2px; } .legend-completed { background: #148477; } .legend-failed { background: #c94d4d; }
.alert-preview { align-content: start; }
.alert-preview-row { display: grid; grid-template-columns: 9px minmax(0, 1fr) auto; align-items: center; gap: 10px; min-height: 57px; border-bottom: 1px solid #edf0f4; }
.alert-preview-row > i, .monitoring-alert-list article > i { width: 8px; height: 8px; border-radius: 50%; background: #d89524; }
.alert-preview-row > div { display: grid; min-width: 0; gap: 3px; }
.alert-preview-row strong { overflow: hidden; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.alert-preview-row span { color: #798292; font-size: 11px; }
.severity-critical { background: #c53f3f !important; } .severity-high { background: #d66f2f !important; } .severity-low { background: #4c77a5 !important; }
.monitoring-empty { align-self: center; justify-self: center; margin: 24px; color: #8992a0; font-size: 13px; }
.monitoring-filter-bar { display: grid; grid-template-columns: minmax(240px, 1fr) 190px 170px auto; align-items: end; gap: 10px; padding: 12px; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.monitoring-filter-bar label, .monitoring-alert-toolbar label, .settings-fields label { display: grid; gap: 6px; min-width: 0; color: #5f6979; font-size: 12px; }
.monitoring-page input, .monitoring-page select { width: 100%; min-width: 0; min-height: 38px; box-sizing: border-box; border: 1px solid #cfd7e2; border-radius: 5px; background: #fff; color: #172033; padding: 0 10px; font: inherit; }
.monitoring-page input:focus, .monitoring-page select:focus, .monitoring-page button:focus-visible { outline: 2px solid #77aed2; outline-offset: 2px; }
.monitoring-filter-bar > button, .monitoring-alert-list article > button, .monitoring-settings > footer button { min-height: 40px; padding: 0 18px; border: 1px solid #0b5c8f; border-radius: 5px; background: #0b5c8f; color: #fff; cursor: pointer; font-weight: 600; }
.monitoring-page button:disabled { opacity: .55; cursor: not-allowed; }
.monitoring-page button:active:not(:disabled) { opacity: .82; }
.monitoring-table-wrap { min-width: 0; overflow-x: auto; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.monitoring-table { width: 100%; min-width: 1040px; border-collapse: collapse; font-size: 12px; }
.monitoring-table th { height: 42px; padding: 0 12px; background: #f5f7fa; color: #657083; text-align: left; white-space: nowrap; }
.monitoring-table td { height: 56px; padding: 6px 12px; border-top: 1px solid #e7ebf0; color: #343e4f; }
.monitoring-table td:first-child { max-width: 210px; }
.monitoring-table td:first-child strong, .monitoring-table td:first-child small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.monitoring-table td:first-child small { margin-top: 3px; color: #7c8594; }
.monitoring-table a { color: #0b5c8f; font-weight: 600; text-decoration: none; }
.monitoring-table em, .alert-preview-row em, .monitoring-alert-list em { display: inline-flex; align-items: center; width: max-content; min-height: 24px; padding: 0 8px; border-radius: 4px; background: #eef1f5; color: #596476; font-size: 11px; font-style: normal; white-space: nowrap; }
.status-completed, .status-resolved { background: #eaf7f2 !important; color: #17634f !important; } .status-failed, .status-open { background: #fff0ef !important; color: #9d3030 !important; } .status-running, .status-acknowledged { background: #fff6e7 !important; color: #8a5a12 !important; } .status-queued { background: #edf5fb !important; color: #245f88 !important; }
.monitoring-pagination { display: flex; align-items: center; justify-content: space-between; min-height: 42px; color: #697385; font-size: 12px; }
.monitoring-pagination div { display: flex; align-items: center; gap: 8px; }
.monitoring-pagination button { min-height: 36px; padding: 0 12px; border: 1px solid #d2d9e2; border-radius: 5px; background: #fff; color: #3d4858; cursor: pointer; }
.monitoring-alert-toolbar { display: flex; align-items: end; justify-content: space-between; gap: 16px; padding: 12px; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; color: #697385; font-size: 12px; }
.monitoring-alert-toolbar label { width: 220px; }
.monitoring-alert-list { display: grid; gap: 8px; }
.monitoring-alert-list article { display: grid; grid-template-columns: 9px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 92px; padding: 12px 14px; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.alert-main { display: grid; gap: 6px; min-width: 0; }
.alert-main header, .alert-main footer { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.alert-main p { margin: 0; overflow-wrap: anywhere; color: #555f70; font-size: 13px; line-height: 1.5; }
.alert-main footer { color: #7b8493; font-size: 11px; }
.monitoring-settings { display: grid; gap: 12px; }
.monitoring-settings > section { display: grid; gap: 16px; padding: 16px; border: 1px solid #dce2ea; border-radius: 6px; background: #fff; }
.monitoring-exporter-state { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 0; }
.monitoring-exporter-state div { padding: 10px; border-left: 3px solid #9aa8b9; background: #f6f8fa; }
.monitoring-exporter-state dt { color: #737d8f; font-size: 11px; } .monitoring-exporter-state dd { margin: 5px 0 0; overflow: hidden; font-size: 13px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.monitoring-inline-error { margin: 0; padding: 9px 10px; border-radius: 5px; font-size: 12px; overflow-wrap: anywhere; }
.threshold-table { display: grid; border: 1px solid #e0e5eb; border-radius: 5px; overflow: hidden; }
.threshold-head, .threshold-row { display: grid; grid-template-columns: minmax(140px, 1fr) minmax(130px, .65fr) minmax(130px, .65fr); align-items: center; gap: 10px; min-height: 50px; padding: 6px 10px; }
.threshold-head { min-height: 38px; background: #f5f7fa; color: #6c7687; font-size: 11px; }
.threshold-row + .threshold-row { border-top: 1px solid #e6eaf0; }
.threshold-row strong { font-size: 13px; }
.settings-fields { display: grid; gap: 12px; } .settings-fields.three { grid-template-columns: repeat(3, minmax(0, 1fr)); } .settings-fields.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.monitoring-settings > footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 54px; color: #747e8e; font-size: 12px; }

@media (max-width: 1180px) { .monitoring-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } .monitoring-overview-grid { grid-template-columns: 1fr; } }
@media (max-width: 780px) { .monitoring-heading { align-items: flex-start; flex-direction: column; } .monitoring-tabs { width: 100%; overflow-x: auto; } .monitoring-tabs button { flex: 0 0 auto; } .monitoring-filter-bar { grid-template-columns: 1fr 1fr; } .monitoring-filter-bar label:first-child { grid-column: 1 / -1; } .monitoring-exporter-state, .settings-fields.four { grid-template-columns: repeat(2, minmax(0, 1fr)); } .settings-fields.three { grid-template-columns: 1fr; } .monitoring-page input, .monitoring-page select, .monitoring-page button { min-height: 44px; font-size: 16px; } }
@media (max-width: 520px) { .monitoring-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } .monitoring-kpis article { min-height: 104px; } .monitoring-filter-bar { grid-template-columns: 1fr; } .monitoring-filter-bar label:first-child { grid-column: auto; } .monitoring-chart { gap: 3px; } .chart-column > span { display: none; } .monitoring-alert-list article { grid-template-columns: 9px minmax(0, 1fr); } .monitoring-alert-list article > button { grid-column: 2; justify-self: start; } .monitoring-exporter-state { grid-template-columns: 1fr; } .threshold-head { display: none; } .threshold-row { grid-template-columns: 1fr 1fr; } .threshold-row strong { grid-column: 1 / -1; } .settings-fields.four { grid-template-columns: 1fr; } .monitoring-settings > footer, .monitoring-pagination { align-items: stretch; flex-direction: column; } .monitoring-settings > footer button { width: 100%; } }
</style>
