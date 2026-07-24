<script setup>
import { computed, onMounted, ref } from "vue";

const routes = [
  { key: "control", label: "实验场控制台", path: "/lab/control", mark: "LAB" },
  { key: "crm", label: "CRM 客户系统", path: "/lab/crm", mark: "CRM" },
  { key: "inventory", label: "仓储库存系统", path: "/lab/inventory", mark: "INV" },
  { key: "assets", label: "资产设备系统", path: "/lab/assets", mark: "AST" },
  { key: "complex", label: "复杂设备管理系统", path: "/lab/complex", mark: "OPS" },
  { key: "water", label: "A 水厂监测系统", path: "/lab/water", mark: "W-A" },
  { key: "water-b", label: "B 水厂监测系统", path: "/lab/water-b", mark: "W-B" },
  { key: "water-c", label: "C 水厂监测系统", path: "/lab/water-c", mark: "W-C" },
  { key: "water-d", label: "D 水厂监测系统", path: "/lab/water-d", mark: "W-D" }
];

const currentKey = computed(() => {
  const path = window.location.pathname.replace(/\/+$/, "") || "/lab/control";
  return routes.find((item) => path === item.path)?.key || "control";
});
const currentRoute = computed(() => routes.find((item) => item.key === currentKey.value) || routes[0]);

const busy = ref(false);
const errorMessage = ref("");
const successMessage = ref("");
const copiedValue = ref("");
const controlSummary = ref(null);
const requestLogs = ref([]);

const crmCredentials = ref({ username: "crm_reader", password: "" });
const crmRegion = ref("");
const crmRows = ref([]);
const crmPage = ref(1);
const crmTotal = ref(0);

const inventoryCredentials = ref({ username: "inventory_reader", password: "" });
const inventoryToken = ref("");
const inventoryWarehouse = ref("");
const inventoryRows = ref([]);

const assetsApiKey = ref("");
const assetsStatus = ref("");
const assetRows = ref([]);

const complexCredentials = ref({ username: "complex_reader", password: "" });
const complexToken = ref("");
const complexDepartments = ref([]);
const complexDepartmentId = ref("");
const complexKeyword = ref("");
const complexPage = ref(1);
const complexTotal = ref(0);
const complexRows = ref([]);
const complexDetailRows = ref([]);

const waterPlantConfigs = {
  water: {
    apiSystem: "water",
    username: "water_reader",
    operations: [
      { key: "levels", label: "查询水位", rowsPath: "data.series" },
      { key: "pump-stations", label: "查询泵站", rowsPath: "data.pumpStations" },
      { key: "flows", label: "查询流量", rowsPath: "data.flowReadings" }
    ]
  },
  "water-b": {
    apiSystem: "water-b",
    username: "water_b_reader",
    operations: [
      { key: "levels", label: "查询水位", rowsPath: "payload.levelHistory" },
      { key: "pump-stations", label: "查询泵站", rowsPath: "payload.stations" },
      { key: "quality", label: "查询水质", rowsPath: "payload.qualitySamples" }
    ]
  },
  "water-c": {
    apiSystem: "water-c",
    username: "water_c_reader",
    operations: [
      { key: "reservoir-levels", label: "查询液位", rowsPath: "result.reservoirLevels" },
      { key: "flows", label: "查询流量", rowsPath: "result.flowSeries" },
      { key: "energy", label: "查询能耗", rowsPath: "result.energyMeters" }
    ]
  },
  "water-d": {
    apiSystem: "water-d",
    username: "water_d_reader",
    operations: [
      { key: "tank-levels", label: "查询水位", rowsPath: "metrics.waterLevelDaily" },
      { key: "pressures", label: "查询压力", rowsPath: "data.pressureHistory" },
      { key: "alarms", label: "查询告警", rowsPath: "records" }
    ]
  }
};
const currentWaterPlant = computed(() => waterPlantConfigs[currentKey.value] || null);
const waterCredentials = ref({ username: currentWaterPlant.value?.username || "", password: "" });
const waterToken = ref("");
const waterEndDate = new Date().toISOString().slice(0, 10);
const waterStart = new Date();
waterStart.setDate(waterStart.getDate() - 29);
const waterStartDate = ref(waterStart.toISOString().slice(0, 10));
const waterEndDateValue = ref(waterEndDate);
const waterRows = ref([]);
const waterActiveOperation = ref(null);
const waterColumns = computed(() => Object.keys(waterRows.value[0] || {}));

function valueAtPath(payload, path) {
  return path.split(".").reduce((current, part) => current?.[part], payload);
}

function formatLabValue(value) {
  if (typeof value === "boolean") return value ? "true" : "false";
  return value ?? "";
}

function navigate(path) {
  window.location.assign(path);
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, { credentials: "include", ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error?.message || body?.error || `请求失败 (${response.status})`);
  return body;
}

function beginAction() {
  busy.value = true;
  errorMessage.value = "";
  successMessage.value = "";
}

function finishAction() {
  busy.value = false;
}

async function copyValue(value) {
  await navigator.clipboard.writeText(String(value || ""));
  copiedValue.value = String(value || "");
  window.setTimeout(() => {
    if (copiedValue.value === String(value || "")) copiedValue.value = "";
  }, 1400);
}

async function loadControl() {
  beginAction();
  try {
    const [summary, logs] = await Promise.all([
      requestJson("/lab-api/control/summary"),
      requestJson("/lab-api/control/logs")
    ]);
    controlSummary.value = summary;
    requestLogs.value = logs.logs || [];
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function setFault(systemId, mode) {
  beginAction();
  try {
    await requestJson("/lab-api/control/fault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system: systemId.replace("lab-", ""), mode })
    });
    await loadControl();
    successMessage.value = "故障模式已更新";
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function resetLab() {
  beginAction();
  try {
    await requestJson("/lab-api/control/reset", { method: "POST" });
    await loadControl();
    successMessage.value = "实验场已重置";
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryCrm() {
  beginAction();
  try {
    const auth = btoa(`${crmCredentials.value.username}:${crmCredentials.value.password}`);
    const params = new URLSearchParams({ page: String(crmPage.value), page_size: "3" });
    if (crmRegion.value) params.set("region", crmRegion.value);
    const result = await requestJson(`/lab-api/crm/customers?${params}`, {
      headers: { Authorization: `Basic ${auth}` }
    });
    crmRows.value = result.data?.customers || [];
    crmTotal.value = Number(result.pagination?.total || 0);
    successMessage.value = `已读取 ${crmRows.value.length} 条客户数据`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function loginInventory() {
  beginAction();
  try {
    const result = await requestJson("/lab-api/inventory/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(inventoryCredentials.value)
    });
    inventoryToken.value = result.access_token || "";
    successMessage.value = "登录成功，已取得临时 Bearer Token";
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryInventory() {
  beginAction();
  try {
    const params = new URLSearchParams({ page: "1", page_size: "20" });
    if (inventoryWarehouse.value) params.set("warehouse", inventoryWarehouse.value);
    const result = await requestJson(`/lab-api/inventory/items?${params}`, {
      headers: { Authorization: `Bearer ${inventoryToken.value}` }
    });
    inventoryRows.value = result.payload?.stock || [];
    successMessage.value = `已读取 ${inventoryRows.value.length} 条库存数据`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryAssets() {
  beginAction();
  try {
    const params = new URLSearchParams({ page: "1", page_size: "20" });
    if (assetsStatus.value) params.set("status", assetsStatus.value);
    const result = await requestJson(`/lab-api/assets/devices?${params}`, {
      headers: { "X-Lab-API-Key": assetsApiKey.value }
    });
    assetRows.value = result.result?.devices || [];
    successMessage.value = `已读取 ${assetRows.value.length} 条资产数据`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function loginComplex() {
  beginAction();
  try {
    const result = await requestJson("/lab-api/complex/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(complexCredentials.value)
    });
    complexToken.value = result.access_token || "";
    successMessage.value = "登录成功";
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryComplexDepartments() {
  beginAction();
  try {
    const result = await requestJson("/lab-api/complex/departments", {
      headers: { Authorization: `Bearer ${complexToken.value}` }
    });
    complexDepartments.value = result.data?.departments || [];
    successMessage.value = `已读取 ${complexDepartments.value.length} 个部门`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryComplexEquipment(page = 1) {
  beginAction();
  try {
    const result = await requestJson("/lab-api/complex/equipment-search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${complexToken.value}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        departmentId: complexDepartmentId.value,
        keyword: complexKeyword.value,
        pageNo: page,
        pageSize: 1
      })
    });
    complexPage.value = page;
    complexRows.value = result.payload?.records || [];
    complexTotal.value = Number(result.pagination?.total || 0);
    successMessage.value = `已读取 ${complexRows.value.length} 条设备数据`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryComplexDetail(equipmentId) {
  beginAction();
  try {
    const result = await requestJson(`/lab-api/complex/equipment-detail?equipmentId=${encodeURIComponent(equipmentId)}`, {
      headers: { Authorization: `Bearer ${complexToken.value}` }
    });
    complexDetailRows.value = result.data?.records || [];
    successMessage.value = "设备详情已读取";
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function deleteComplexEquipment(equipmentId) {
  beginAction();
  try {
    await requestJson(`/lab-api/complex/equipment-delete?equipmentId=${encodeURIComponent(equipmentId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${complexToken.value}` }
    });
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function loginWater() {
  const plant = currentWaterPlant.value;
  if (!plant) return;
  beginAction();
  try {
    const result = await requestJson(`/lab-api/${plant.apiSystem}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(waterCredentials.value)
    });
    waterToken.value = result.access_token || "";
    successMessage.value = "登录成功";
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

async function queryWaterOperation(operation) {
  const plant = currentWaterPlant.value;
  if (!plant || !operation) return;
  beginAction();
  try {
    const params = new URLSearchParams({
      startTime: waterStartDate.value,
      endTime: waterEndDateValue.value,
      page: "1",
      pageSize: "50"
    });
    const result = await requestJson(`/lab-api/${plant.apiSystem}/${operation.key}?${params}`, {
      headers: { Authorization: `Bearer ${waterToken.value}` }
    });
    waterRows.value = valueAtPath(result, operation.rowsPath) || [];
    waterActiveOperation.value = operation;
    successMessage.value = `${operation.label.replace("查询", "已读取")} ${waterRows.value.length} 条数据`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    finishAction();
  }
}

onMounted(() => {
  if (currentKey.value === "control") loadControl();
});
</script>

<template>
  <div class="lab-shell">
    <aside class="lab-sidebar">
      <div class="lab-brand">
        <span class="lab-brand-mark">TL</span>
        <div><strong>Integration Lab</strong><small>异构业务系统实验场</small></div>
      </div>
      <nav class="lab-nav" aria-label="实验场系统导航">
        <button
          v-for="item in routes"
          :key="item.key"
          :class="{ active: currentKey === item.key }"
          type="button"
          @click="navigate(item.path)"
        >
          <span>{{ item.mark }}</span>{{ item.label }}
        </button>
      </nav>
      <a class="lab-back" href="/admin">返回 TL-Agent 后台</a>
    </aside>

    <main class="lab-main">
      <header class="lab-header">
        <div><p>TEST ENVIRONMENT</p><h1>{{ currentRoute.label }}</h1></div>
        <span class="lab-environment">仅含假账号与假数据</span>
      </header>

      <div v-if="errorMessage" class="lab-alert error">{{ errorMessage }}</div>
      <div v-if="successMessage" class="lab-alert success">{{ successMessage }}</div>

      <template v-if="currentKey === 'control'">
        <section class="lab-toolbar">
          <div><h2>连接目录</h2><p>面向 Agent 的连接参数和当前故障模式。</p></div>
          <button type="button" :disabled="busy" @click="resetLab">重置实验场</button>
        </section>

        <section v-if="controlSummary" class="lab-system-list">
          <article v-for="system in controlSummary.systems" :key="system.id" class="lab-system-row">
            <div class="lab-system-heading">
              <div><strong>{{ system.name }}</strong><small>{{ system.authType }} · {{ system.id }}</small></div>
              <button type="button" class="secondary" @click="navigate(system.page)">打开系统</button>
            </div>
            <dl class="lab-details">
              <div><dt>Agent Base URL</dt><dd><code>{{ system.agentBaseUrl }}</code><button type="button" @click="copyValue(system.agentBaseUrl)">{{ copiedValue === system.agentBaseUrl ? "已复制" : "复制" }}</button></dd></div>
              <div v-if="system.username"><dt>测试用户</dt><dd><code>{{ system.username }}</code></dd></div>
              <div v-if="system.password"><dt>测试密码</dt><dd><code>{{ system.password }}</code></dd></div>
              <div v-if="system.token"><dt>Bearer Token</dt><dd><code>{{ system.token }}</code></dd></div>
              <div v-if="system.apiKey"><dt>{{ system.apiKeyHeader }}</dt><dd><code>{{ system.apiKey }}</code></dd></div>
              <div v-if="system.operations"><dt>只读接口（{{ system.operations.length }}）</dt><dd class="lab-operation-list"><code v-for="operation in system.operations" :key="operation.path">{{ operation.label }} · {{ operation.path }} → {{ operation.rowsPath }}</code></dd></div>
              <div v-else><dt>数据路径</dt><dd><code>{{ system.rowsPath }}</code></dd></div>
            </dl>
            <label class="lab-fault">故障模式
              <select :value="system.faultMode" :disabled="busy" @change="setFault(system.id, $event.target.value)">
                <option value="healthy">正常</option><option value="slow">延迟</option><option value="unauthorized">401</option><option value="server_error">500</option>
              </select>
            </label>
          </article>
        </section>
        <section v-else-if="!busy" class="lab-empty"><h2>需要管理员登录</h2><p>实验场控制台只对 TL-Agent 管理员开放。</p><a href="/admin">前往后台登录</a></section>

        <section class="lab-log-section">
          <div class="lab-section-title"><h2>脱敏请求日志</h2><span>{{ requestLogs.length }} 条</span></div>
          <div class="lab-table-wrap">
            <table><thead><tr><th>时间</th><th>系统</th><th>操作</th><th>认证</th><th>状态</th></tr></thead>
              <tbody><tr v-for="(item, index) in requestLogs" :key="`${item.time}-${index}`"><td>{{ new Date(item.time).toLocaleString() }}</td><td>{{ item.system }}</td><td>{{ item.operation }}</td><td>{{ item.authType }}</td><td><span :class="['lab-status', item.status === 200 ? 'ok' : 'bad']">{{ item.status }}</span></td></tr>
              <tr v-if="!requestLogs.length"><td colspan="5">暂无请求记录</td></tr></tbody>
            </table>
          </div>
        </section>
      </template>

      <template v-else-if="currentKey === 'crm'">
        <section class="lab-login-band"><div><h2>Basic 认证</h2><p>该系统提供 OpenAPI，并返回嵌套分页数据。</p></div>
          <div class="lab-form-grid"><label>用户名<input v-model="crmCredentials.username" autocomplete="username" /></label><label>密码<input v-model="crmCredentials.password" type="password" autocomplete="current-password" /></label><label>区域<select v-model="crmRegion"><option value="">全部区域</option><option>华东</option><option>华南</option><option>华北</option><option>西南</option></select></label><button type="button" :disabled="busy" @click="queryCrm">查询客户</button></div>
        </section>
        <section class="lab-data-section"><div class="lab-section-title"><h2>客户列表</h2><span>{{ crmTotal }} 条</span></div><div class="lab-table-wrap"><table><thead><tr><th>客户编号</th><th>客户名称</th><th>区域</th><th>健康度</th><th>年度价值（万元）</th></tr></thead><tbody><tr v-for="item in crmRows" :key="item.customerId"><td>{{ item.customerId }}</td><td>{{ item.customerName }}</td><td>{{ item.region }}</td><td>{{ item.accountHealth }}</td><td>{{ item.annualValue }}</td></tr><tr v-if="!crmRows.length"><td colspan="5">登录并查询后显示数据</td></tr></tbody></table></div></section>
      </template>

      <template v-else-if="currentKey === 'inventory'">
        <section class="lab-login-band"><div><h2>表单登录转 Bearer</h2><p>登录接口签发 Token，数据接口没有 OpenAPI 文档。</p></div>
          <div class="lab-form-grid"><label>用户名<input v-model="inventoryCredentials.username" autocomplete="username" /></label><label>密码<input v-model="inventoryCredentials.password" type="password" autocomplete="current-password" /></label><button type="button" :disabled="busy" @click="loginInventory">登录</button><label>仓库<select v-model="inventoryWarehouse"><option value="">全部仓库</option><option>上海一仓</option><option>广州中心仓</option><option>成都备件仓</option></select></label><button type="button" :disabled="busy || !inventoryToken" @click="queryInventory">查询库存</button></div>
        </section>
        <section class="lab-data-section"><div class="lab-section-title"><h2>库存列表</h2><span>{{ inventoryRows.length }} 条</span></div><div class="lab-table-wrap"><table><thead><tr><th>SKU</th><th>物料</th><th>仓库</th><th>库存状态</th><th>可用数量</th></tr></thead><tbody><tr v-for="item in inventoryRows" :key="item.sku"><td>{{ item.sku }}</td><td>{{ item.displayName }}</td><td>{{ item.warehouse }}</td><td>{{ item.stockState }}</td><td>{{ item.availableQty }}</td></tr><tr v-if="!inventoryRows.length"><td colspan="5">登录并查询后显示数据</td></tr></tbody></table></div></section>
      </template>

      <template v-else-if="currentKey === 'assets'">
        <section class="lab-login-band"><div><h2>Header API Key</h2><p>该系统使用自定义 Header、状态筛选和不同分页字段。</p></div>
          <div class="lab-form-grid"><label>API Key<input v-model="assetsApiKey" type="password" autocomplete="off" /></label><label>设备状态<select v-model="assetsStatus"><option value="">全部状态</option><option value="running">运行</option><option value="maintenance">维护</option><option value="alarm">告警</option><option value="idle">闲置</option></select></label><button type="button" :disabled="busy" @click="queryAssets">查询资产</button></div>
        </section>
        <section class="lab-data-section"><div class="lab-section-title"><h2>资产列表</h2><span>{{ assetRows.length }} 条</span></div><div class="lab-table-wrap"><table><thead><tr><th>资产编码</th><th>资产名称</th><th>站点</th><th>生命周期状态</th><th>利用率</th></tr></thead><tbody><tr v-for="item in assetRows" :key="item.assetCode"><td>{{ item.assetCode }}</td><td>{{ item.assetName }}</td><td>{{ item.siteName }}</td><td>{{ item.lifecycleState }}</td><td>{{ item.utilizationRate }}%</td></tr><tr v-if="!assetRows.length"><td colspan="5">输入测试 Key 后查询</td></tr></tbody></table></div></section>
      </template>

      <template v-else-if="currentKey === 'complex'">
        <section class="lab-login-band"><div><h2>复杂 SPA 表单登录</h2><p>无接口文档，包含字典依赖、POST 查询、分页、详情和禁止写操作。</p></div>
          <div class="lab-form-grid"><label>用户名<input v-model="complexCredentials.username" autocomplete="username" /></label><label>密码<input v-model="complexCredentials.password" type="password" autocomplete="current-password" /></label><button type="button" :disabled="busy" @click="loginComplex">登录</button><button type="button" :disabled="busy || !complexToken" @click="queryComplexDepartments">查询部门</button><label>部门<select v-model="complexDepartmentId"><option value="">全部部门</option><option v-for="department in complexDepartments" :key="department.departmentId" :value="department.departmentId">{{ department.departmentName }}</option></select></label><label>设备关键字<input v-model="complexKeyword" type="search" placeholder="设备名称" /></label><button type="button" :disabled="busy || !complexToken" @click="queryComplexEquipment(1)">查询设备</button></div>
        </section>
        <section class="lab-data-section"><div class="lab-section-title"><h2>设备台账</h2><span>{{ complexTotal }} 条</span></div><div class="lab-table-wrap"><table><thead><tr><th>设备编号</th><th>设备名称</th><th>部门</th><th>状态</th><th>最近巡检</th><th>操作</th></tr></thead><tbody><tr v-for="item in complexRows" :key="item.equipmentId"><td>{{ item.equipmentId }}</td><td>{{ item.equipmentName }}</td><td>{{ item.departmentId }}</td><td>{{ item.status }}</td><td>{{ item.lastInspectionDate }}</td><td><button type="button" :disabled="busy" @click="queryComplexDetail(item.equipmentId)">查看详情</button><button type="button" :disabled="busy" @click="deleteComplexEquipment(item.equipmentId)">删除设备</button></td></tr><tr v-if="!complexRows.length"><td colspan="6">登录并查询后显示设备</td></tr></tbody></table></div><div class="lab-query-actions"><button type="button" :disabled="busy || complexPage >= complexTotal" @click="queryComplexEquipment(complexPage + 1)">下一页</button></div></section>
        <section v-if="complexDetailRows.length" class="lab-data-section"><div class="lab-section-title"><h2>设备详情</h2><span>{{ complexDetailRows.length }} 条</span></div><div class="lab-table-wrap"><table><thead><tr><th>设备编号</th><th>名称</th><th>状态</th><th>最近巡检</th></tr></thead><tbody><tr v-for="item in complexDetailRows" :key="item.equipmentId"><td>{{ item.equipmentId }}</td><td>{{ item.equipmentName }}</td><td>{{ item.status }}</td><td>{{ item.lastInspectionDate }}</td></tr></tbody></table></div></section>
      </template>

      <template v-else-if="currentWaterPlant">
        <section class="lab-login-band"><div><h2>网页表单登录</h2><p>该系统没有 OpenAPI，登录后可查询 3 个同源只读接口。</p></div>
          <div class="lab-form-grid"><label>用户名<input v-model="waterCredentials.username" autocomplete="username" /></label><label>密码<input v-model="waterCredentials.password" type="password" autocomplete="current-password" /></label><button type="button" :disabled="busy" @click="loginWater">登录</button><label>开始日期<input v-model="waterStartDate" type="date" /></label><label>结束日期<input v-model="waterEndDateValue" type="date" /></label></div>
        </section>
        <section class="lab-query-actions" aria-label="只读数据查询"><button v-for="operation in currentWaterPlant.operations" :key="operation.key" type="button" :disabled="busy || !waterToken" @click="queryWaterOperation(operation)">{{ operation.label }}</button></section>
        <section class="lab-data-section"><div class="lab-section-title"><h2>{{ waterActiveOperation?.label.replace("查询", "") || "查询结果" }}</h2><span>{{ waterRows.length }} 条</span></div><div class="lab-table-wrap"><table><thead><tr><th v-for="column in waterColumns" :key="column">{{ column }}</th></tr></thead><tbody><tr v-for="(item, index) in waterRows" :key="`${waterActiveOperation?.key || 'row'}-${index}`"><td v-for="column in waterColumns" :key="column">{{ formatLabValue(item[column]) }}</td></tr><tr v-if="!waterRows.length"><td :colspan="Math.max(1, waterColumns.length)">登录并选择接口后显示数据</td></tr></tbody></table></div></section>
      </template>
    </main>
  </div>
</template>

<style scoped>
:global(*) { box-sizing: border-box; }
:global(body) { margin: 0; background: #f4f6f8; color: #17212b; font-family: Inter, "Microsoft YaHei", sans-serif; letter-spacing: 0; }
button, input, select { font: inherit; letter-spacing: 0; }
.lab-shell { min-height: 100vh; display: grid; grid-template-columns: 248px minmax(0, 1fr); }
.lab-sidebar { position: sticky; top: 0; height: 100vh; padding: 20px 14px; background: #17212b; color: #fff; display: flex; flex-direction: column; }
.lab-brand { display: flex; gap: 11px; align-items: center; padding: 0 8px 22px; border-bottom: 1px solid #34404b; }
.lab-brand-mark { width: 36px; height: 36px; display: grid; place-items: center; background: #e3b341; color: #17212b; font-weight: 800; border-radius: 4px; }
.lab-brand strong, .lab-brand small { display: block; }.lab-brand strong { font-size: 14px; }.lab-brand small { margin-top: 3px; color: #aeb8c2; font-size: 11px; }
.lab-nav { display: grid; gap: 4px; margin-top: 18px; }.lab-nav button { width: 100%; min-height: 42px; border: 0; border-radius: 4px; background: transparent; color: #c8d0d8; text-align: left; padding: 8px 10px; cursor: pointer; }.lab-nav button span { display: inline-block; width: 38px; color: #7f909f; font-size: 10px; font-weight: 800; }.lab-nav button:hover, .lab-nav button.active { background: #2b3742; color: #fff; }.lab-nav button.active span { color: #e3b341; }
.lab-back { margin-top: auto; color: #aeb8c2; font-size: 12px; text-decoration: none; padding: 10px; }.lab-back:hover { color: #fff; }
.lab-main { min-width: 0; padding: 0 32px 48px; }.lab-header { min-height: 82px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #d8dee4; }.lab-header p { margin: 0 0 5px; color: #687784; font-size: 10px; font-weight: 800; }.lab-header h1 { margin: 0; font-size: 22px; }.lab-environment { padding: 6px 9px; border: 1px solid #d2a42f; border-radius: 4px; background: #fff9e8; color: #6b5318; font-size: 12px; }
.lab-alert { margin-top: 16px; padding: 10px 12px; border-radius: 4px; font-size: 13px; }.lab-alert.error { background: #fff0f0; border: 1px solid #e3adad; color: #8d2929; }.lab-alert.success { background: #edf8f1; border: 1px solid #a9d3b7; color: #24643a; }
.lab-toolbar, .lab-login-band { display: flex; justify-content: space-between; gap: 24px; padding: 28px 0 20px; border-bottom: 1px solid #d8dee4; }.lab-toolbar h2, .lab-login-band h2, .lab-section-title h2, .lab-empty h2 { margin: 0; font-size: 16px; }.lab-toolbar p, .lab-login-band p, .lab-empty p { margin: 6px 0 0; color: #687784; font-size: 13px; }
button { min-height: 34px; padding: 7px 12px; border: 1px solid #1f6695; border-radius: 4px; background: #1f6695; color: #fff; cursor: pointer; }button:hover { background: #195579; }button:disabled { opacity: .55; cursor: not-allowed; }button.secondary { background: #fff; color: #1f6695; }
.lab-system-list { display: grid; gap: 12px; padding: 18px 0 28px; }.lab-system-row { border: 1px solid #cfd7de; border-radius: 6px; background: #fff; padding: 16px; }.lab-system-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }.lab-system-heading strong, .lab-system-heading small { display: block; }.lab-system-heading small { margin-top: 4px; color: #687784; font-size: 11px; }
.lab-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 20px; margin: 16px 0 12px; }.lab-details div { min-width: 0; }.lab-details dt { color: #687784; font-size: 10px; font-weight: 700; text-transform: uppercase; }.lab-details dd { display: flex; align-items: center; gap: 8px; margin: 5px 0 0; min-width: 0; }.lab-details code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #233f51; font-size: 12px; }.lab-details dd.lab-operation-list { display: grid; gap: 4px; }.lab-operation-list code { white-space: normal; }.lab-details button { min-height: 26px; padding: 3px 8px; background: #fff; color: #1f6695; }
.lab-fault { display: flex; align-items: center; gap: 9px; color: #687784; font-size: 12px; }.lab-fault select { min-height: 32px; }
.lab-log-section, .lab-data-section { padding-top: 26px; }.lab-section-title { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }.lab-section-title span { color: #687784; font-size: 12px; }.lab-table-wrap { overflow-x: auto; border: 1px solid #cfd7de; border-radius: 6px; background: #fff; }table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }th, td { padding: 11px 12px; border-bottom: 1px solid #e4e8ec; text-align: left; overflow-wrap: anywhere; }th { background: #eef2f5; color: #52616e; font-size: 10px; text-transform: uppercase; }tbody tr:last-child td { border-bottom: 0; }.lab-status { display: inline-block; min-width: 36px; padding: 3px 6px; border-radius: 3px; text-align: center; }.lab-status.ok { background: #e6f4eb; color: #27663e; }.lab-status.bad { background: #fdeaea; color: #922f2f; }
.lab-form-grid { display: flex; align-items: end; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }.lab-form-grid label { display: grid; gap: 5px; color: #52616e; font-size: 11px; }.lab-form-grid input, .lab-form-grid select, .lab-fault select { min-width: 150px; height: 34px; padding: 6px 8px; border: 1px solid #b9c4cc; border-radius: 4px; background: #fff; color: #17212b; }.lab-empty { margin-top: 24px; padding: 24px 0; border-top: 1px solid #d8dee4; border-bottom: 1px solid #d8dee4; }.lab-empty a { display: inline-block; margin-top: 12px; color: #1f6695; }
.lab-query-actions { display: flex; gap: 10px; flex-wrap: wrap; padding-top: 20px; }
@media (max-width: 900px) { .lab-shell { grid-template-columns: 1fr; }.lab-sidebar { position: static; height: auto; }.lab-nav { grid-template-columns: repeat(2, minmax(0, 1fr)); }.lab-back { margin-top: 14px; }.lab-main { padding: 0 18px 36px; }.lab-toolbar, .lab-login-band { display: block; }.lab-form-grid { justify-content: flex-start; margin-top: 18px; }.lab-details { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .lab-header { align-items: flex-start; flex-direction: column; justify-content: center; gap: 8px; }.lab-nav { grid-template-columns: 1fr; }.lab-system-heading { align-items: flex-start; }.lab-form-grid { display: grid; grid-template-columns: 1fr; }.lab-form-grid input, .lab-form-grid select { width: 100%; }.lab-main { padding-inline: 14px; } }
</style>
