<script setup>
import { computed } from "vue";

const props = defineProps({
  artifacts: {
    type: Array,
    default: () => [],
  },
});

const files = computed(() => {
  const seen = new Set();
  return props.artifacts.filter((item) => {
    const id = String(item?.id || "");
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
});

function safeArtifactUrl(value) {
  const url = String(value || "");
  return /^\/api\/(?:business-)?artifacts\/[a-f0-9]{32}\/download(?:[?#].*)?$/.test(url) ? url : "";
}

function extensionOf(artifact) {
  return String(artifact?.extension || artifact?.filename?.split(".").pop() || "file").toLowerCase();
}

function typeLabel(artifact) {
  const extension = extensionOf(artifact);
  const labels = {
    xlsx: "Excel",
    csv: "CSV",
    docx: "Word",
    pptx: "PowerPoint",
    pdf: "PDF",
    zip: "ZIP",
    json: "JSON",
    md: "Markdown",
    txt: "Text",
    log: "Log",
    png: "Image",
    jpg: "Image",
    jpeg: "Image",
    webp: "Image",
    gif: "Image",
  };
  return labels[extension] || extension.toUpperCase();
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function metadata(artifact) {
  const parts = [typeLabel(artifact), formatBytes(artifact?.bytes)];
  if (Number(artifact?.file_count) > 0) parts.push(`${artifact.file_count}个文件`);
  else if (Number(artifact?.page_count) > 0) parts.push(`${artifact.page_count}页`);
  else if (Number(artifact?.row_count) > 0) parts.push(`${artifact.row_count}行`);
  return parts.join(" · ");
}

function download(artifact) {
  const url = safeArtifactUrl(artifact?.download_url);
  if (!url) return;
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = String(artifact?.filename || "file");
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
</script>

<template>
  <div v-if="files.length" class="artifact-grid" aria-label="生成的文件">
    <button
      v-for="artifact in files"
      :key="artifact.id"
      class="artifact-card"
      :class="`artifact-${extensionOf(artifact)}`"
      type="button"
      :title="`下载 ${artifact.filename}`"
      :aria-label="`下载 ${artifact.filename}，${metadata(artifact)}`"
      @click="download(artifact)"
    >
      <span class="artifact-type-icon" aria-hidden="true">{{ extensionOf(artifact).slice(0, 4) }}</span>
      <span class="artifact-title-wrap">
        <strong>{{ artifact.filename }}</strong>
        <small>{{ metadata(artifact) }}</small>
      </span>
      <span class="artifact-download" aria-hidden="true">↓</span>
    </button>
  </div>
</template>

<style scoped>
.artifact-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 18px 0 8px;
  width: 100%;
}

.artifact-card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
  min-height: 64px;
  box-sizing: border-box;
  overflow: hidden;
  padding: 10px 12px;
  border: 1px solid #dedbd8;
  border-radius: 8px;
  background: #fff;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  transition: border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease;
}

.artifact-card:hover {
  border-color: #aaa6a2;
  background: #fbfbfa;
  box-shadow: 0 4px 14px rgb(38 34 30 / 8%);
}

.artifact-card:active { background: #f3f1ef; }

.artifact-card:focus-visible {
  border-color: #2563a9;
  box-shadow: 0 0 0 3px rgb(37 99 169 / 18%);
  outline: none;
}

.artifact-type-icon {
  display: grid;
  place-items: center;
  flex: 0 0 28px;
  height: 28px;
  border-radius: 5px;
  background: #525252;
  color: #fff;
  font-size: 9px;
  font-weight: 800;
  line-height: 1;
  text-transform: uppercase;
}

.artifact-xlsx .artifact-type-icon,
.artifact-csv .artifact-type-icon { background: #0f9f62; }
.artifact-docx .artifact-type-icon { background: #2563a9; }
.artifact-pptx .artifact-type-icon { background: #ca5a2e; }
.artifact-pdf .artifact-type-icon { background: #cf3f45; }
.artifact-zip .artifact-type-icon { background: #8a6a16; }
.artifact-json .artifact-type-icon { background: #486677; }
.artifact-html .artifact-type-icon { background: #b45309; }
.artifact-png .artifact-type-icon,
.artifact-jpg .artifact-type-icon,
.artifact-jpeg .artifact-type-icon,
.artifact-webp .artifact-type-icon { background: #287f83; }

.artifact-title-wrap {
  min-width: 0;
  flex: 1;
}

.artifact-title-wrap strong,
.artifact-title-wrap small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: 0;
}

.artifact-title-wrap strong {
  color: #272422;
  font-size: 14px;
  line-height: 20px;
}

.artifact-title-wrap small {
  margin-top: 1px;
  color: #77726e;
  font-size: 12px;
  line-height: 16px;
}

.artifact-download {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  color: #5c5753;
  font-size: 20px;
}

@media (max-width: 900px) {
  .artifact-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 600px) {
  .artifact-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
