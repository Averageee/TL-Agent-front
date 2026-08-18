<script setup>
defineProps({
  taskName: { type: String, default: "" },
  status: { type: String, default: "" },
  steps: { type: Array, default: () => [] },
  tools: { type: Array, default: () => [] },
  knowledge: { type: Array, default: () => [] },
  modelName: { type: String, default: "" },
  modelIcon: { type: String, default: "bot" },
  attachments: { type: Array, default: () => [] },
  backend: { type: Object, default: null },
  generatedFiles: { type: Array, default: () => [] },
  iconPath: { type: Function, required: true },
  stepStatusLabel: { type: Function, required: true }
});
const emit = defineEmits(["close"]);
</script>

<template>
  <aside class="workspace-inspector" aria-label="Agent 工作面板">
    <header class="workspace-inspector-header">
      <strong>Agent 工作面板</strong>
      <button type="button" aria-label="收起 Agent 工作面板" @click="emit('close')">×</button>
    </header>
    <section class="inspector-card inspector-current-task">
      <span>当前任务</span>
      <strong>{{ taskName || "等待开始新任务" }}</strong>
      <div class="inspector-progress"><i :class="{ running: status === '执行中' }"></i></div>
    </section>
    <section class="inspector-card">
      <h2>推理步骤</h2>
      <div v-if="steps.length" class="inspector-step-list" role="list">
        <div v-for="(step, index) in steps" :key="step.key" :class="`is-${step.status}`" role="listitem" :aria-label="`${step.label}，${stepStatusLabel(step.status)}`">
          <span aria-hidden="true">{{ step.status === 'completed' ? '✓' : step.status === 'failed' ? '!' : step.status === 'running' ? '•' : index + 1 }}</span>
          <p>{{ step.label }}</p>
        </div>
      </div>
      <p v-else class="inspector-empty">提交任务后将在这里显示执行过程</p>
    </section>
    <div class="inspector-grid">
      <section class="inspector-card">
        <h2>工具 / MCP 调用</h2>
        <div class="inspector-code">
          <template v-if="tools.length"><p v-for="(tool, index) in tools" :key="index">{{ tool.text }}</p></template>
          <p v-else>尚无调用</p>
        </div>
      </section>
      <section class="inspector-card">
        <h2>知识库命中</h2>
        <div class="inspector-code inspector-knowledge">
          <p v-for="name in knowledge" :key="name">{{ name }}</p>
          <p v-if="!knowledge.length">未选择知识库</p>
        </div>
      </section>
    </div>
    <section class="inspector-card">
      <h2>模型执行状态</h2>
      <div class="inspector-model-status">
        <span class="inspector-model-icon"><svg viewBox="0 0 24 24"><path v-for="path in iconPath(modelIcon)" :key="path" :d="path" /></svg></span>
        <span><strong>{{ modelName }}</strong><small>{{ status }}</small></span>
        <i :class="{ running: status === '执行中' }"></i>
      </div>
    </section>
    <section class="inspector-card inspector-files">
      <h2>任务资源</h2>
      <div v-if="attachments.length" class="inspector-file-list">
        <span v-for="file in attachments.slice(0, 3)" :key="file.id || `${file.name}-${file.size}`"><svg viewBox="0 0 24 24"><path v-for="path in iconPath('file')" :key="path" :d="path" /></svg>{{ file.name }}</span>
      </div>
      <p v-else class="inspector-empty">后端记录附件 {{ backend?.attachment_count || 0 }} 个</p>
    </section>
    <section class="inspector-card inspector-generated-files">
      <h2>产物</h2>
      <div v-if="generatedFiles.length" class="inspector-generated-file-list">
        <a v-for="file in generatedFiles" :key="file.id" :href="file.downloadUrl" :download="file.filename" :title="`下载 ${file.filename}`">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('file')" :key="path" :d="path" /></svg>
          <span>{{ file.filename }}</span>
          <svg class="inspector-generated-download" viewBox="0 0 24 24" aria-hidden="true"><path v-for="path in iconPath('download')" :key="path" :d="path" /></svg>
        </a>
      </div>
      <p v-else class="inspector-empty">本次对话暂无产物</p>
    </section>
  </aside>
</template>
