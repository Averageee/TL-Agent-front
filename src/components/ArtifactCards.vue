<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps({
  artifacts: {
    type: Array,
    default: () => [],
  },
});

const activeArtifact = ref(null);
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
  return /^\/api\/(?:business-)?artifacts\/[a-f0-9]{32}(?:\/[^?#]*)?(?:[?#].*)?$/.test(url) ? url : "";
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

function canPreview(artifact) {
  return ["table", "image", "pdf", "text", "archive-list"].includes(String(artifact?.preview?.kind || ""));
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

function openArtifact(artifact) {
  if (!canPreview(artifact)) {
    download(artifact);
    return;
  }
  activeArtifact.value = artifact;
}

function closePreview() {
  activeArtifact.value = null;
}

function onGlobalKeydown(event) {
  if (event.key === "Escape" && activeArtifact.value) closePreview();
}

onMounted(() => window.addEventListener("keydown", onGlobalKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onGlobalKeydown));
</script>

<template>
  <div v-if="files.length" class="artifact-grid" aria-label="生成的文件">
    <article
      v-for="artifact in files"
      :key="artifact.id"
      class="artifact-card"
      :class="`artifact-${extensionOf(artifact)}`"
    >
      <button
        class="artifact-open-hit"
        type="button"
        :aria-label="`${artifact.filename}，${canPreview(artifact) ? '打开预览' : '下载文件'}`"
        @click="openArtifact(artifact)"
      ></button>
      <header class="artifact-card-header">
        <span class="artifact-type-icon" aria-hidden="true">{{ extensionOf(artifact).slice(0, 4) }}</span>
        <span class="artifact-title-wrap">
          <strong>{{ artifact.filename }}</strong>
          <small>{{ metadata(artifact) }}</small>
        </span>
        <button
          class="artifact-download"
          type="button"
          title="下载文件"
          aria-label="下载文件"
          @click.stop="download(artifact)"
        >
          <span aria-hidden="true">↓</span>
        </button>
      </header>

      <div class="artifact-card-preview" aria-hidden="true">
        <div v-if="artifact.preview?.kind === 'table'" class="artifact-table-frame">
          <table>
            <tbody>
              <tr v-for="(row, rowIndex) in artifact.preview.rows || []" :key="rowIndex">
                <template v-if="rowIndex === 0">
                  <th v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</th>
                </template>
                <template v-else>
                  <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>
        <img
          v-else-if="artifact.preview?.kind === 'image' && safeArtifactUrl(artifact.preview.url)"
          :src="safeArtifactUrl(artifact.preview.url)"
          alt=""
        />
        <iframe
          v-else-if="artifact.preview?.kind === 'pdf' && safeArtifactUrl(artifact.preview.url)"
          :src="`${safeArtifactUrl(artifact.preview.url)}#page=1&toolbar=0&navpanes=0`"
          title=""
          tabindex="-1"
        ></iframe>
        <pre v-else-if="artifact.preview?.kind === 'text'">{{ artifact.preview.text }}</pre>
        <ul v-else-if="artifact.preview?.kind === 'archive-list'">
          <li v-for="entry in (artifact.preview.entries || []).slice(0, 6)" :key="entry.name">
            <span>{{ entry.name }}</span><small>{{ formatBytes(entry.bytes) }}</small>
          </li>
          <li v-if="Number(artifact.file_count) > 6" class="artifact-more">
            另有 {{ Number(artifact.file_count) - 6 }} 个文件
          </li>
        </ul>
        <div v-else class="artifact-generic-preview">
          <span>{{ extensionOf(artifact).toUpperCase() }}</span>
        </div>
      </div>
    </article>
  </div>

  <Teleport to="body">
    <div v-if="activeArtifact" class="artifact-modal-backdrop" @click.self="closePreview">
      <section class="artifact-modal" role="dialog" aria-modal="true" :aria-label="activeArtifact.filename">
        <header>
          <span class="artifact-type-icon" aria-hidden="true">{{ extensionOf(activeArtifact).slice(0, 4) }}</span>
          <span class="artifact-title-wrap">
            <strong>{{ activeArtifact.filename }}</strong>
            <small>{{ metadata(activeArtifact) }}</small>
          </span>
          <button type="button" title="下载文件" aria-label="下载文件" @click="download(activeArtifact)">↓</button>
          <button type="button" title="关闭" aria-label="关闭" @click="closePreview">×</button>
        </header>
        <div class="artifact-modal-body">
          <div v-if="activeArtifact.preview?.kind === 'table'" class="artifact-table-frame artifact-table-large">
            <table>
              <tbody>
                <tr v-for="(row, rowIndex) in activeArtifact.preview.rows || []" :key="rowIndex">
                  <template v-if="rowIndex === 0">
                    <th v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</th>
                  </template>
                  <template v-else>
                    <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                  </template>
                </tr>
              </tbody>
            </table>
          </div>
          <img
            v-else-if="activeArtifact.preview?.kind === 'image'"
            :src="safeArtifactUrl(activeArtifact.preview.url)"
            :alt="activeArtifact.filename"
          />
          <iframe
            v-else-if="activeArtifact.preview?.kind === 'pdf'"
            :src="`${safeArtifactUrl(activeArtifact.preview.url)}#toolbar=1&navpanes=0`"
            :title="activeArtifact.filename"
          ></iframe>
          <pre v-else-if="activeArtifact.preview?.kind === 'text'">{{ activeArtifact.preview.text }}</pre>
          <ul v-else-if="activeArtifact.preview?.kind === 'archive-list'" class="artifact-archive-list">
            <li v-for="entry in activeArtifact.preview.entries || []" :key="entry.name">
              <span>{{ entry.name }}</span><small>{{ formatBytes(entry.bytes) }}</small>
            </li>
          </ul>
        </div>
      </section>
    </div>
  </Teleport>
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
  position: relative;
  min-width: 0;
  height: 238px;
  overflow: hidden;
  border: 1px solid #dedbd8;
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}

.artifact-open-hit {
  position: absolute;
  z-index: 1;
  inset: 0;
  width: 100%;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.artifact-card:hover,
.artifact-card:has(.artifact-open-hit:focus-visible) {
  border-color: #aaa6a2;
  box-shadow: 0 4px 14px rgb(38 34 30 / 8%);
  outline: none;
}

.artifact-card-header,
.artifact-modal > header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.artifact-card-header {
  height: 62px;
  padding: 10px 12px;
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
  font-size: 11px;
  line-height: 16px;
}

.artifact-download,
.artifact-modal > header button {
  display: grid;
  place-items: center;
  flex: 0 0 30px;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #5c5753;
  font-size: 20px;
  cursor: pointer;
}

.artifact-download { position: relative; z-index: 2; }

.artifact-download:hover,
.artifact-modal > header button:hover { background: #f0eeec; }

.artifact-card-preview {
  height: 166px;
  margin: 0 10px 10px;
  overflow: hidden;
  border: 1px solid #ebe8e5;
  border-radius: 6px;
  background: #fbfbfa;
}

.artifact-card-preview > img,
.artifact-modal-body > img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.artifact-card-preview > iframe {
  width: 100%;
  height: 100%;
  border: 0;
  pointer-events: none;
}

.artifact-table-frame {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #fff;
}

.artifact-table-frame table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 8px;
  letter-spacing: 0;
}

.artifact-table-frame th,
.artifact-table-frame td {
  overflow: hidden;
  padding: 2px 4px;
  border: 1px solid #c9d6e3;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.artifact-table-frame th {
  background: #337ab7;
  color: #fff;
  font-weight: 700;
}

.artifact-table-frame tr:nth-child(odd) td { background: #e7f0f8; }

.artifact-card-preview > pre {
  height: 100%;
  margin: 0;
  overflow: hidden;
  padding: 10px;
  color: #45413e;
  font: 10px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace;
  white-space: pre-wrap;
}

.artifact-card-preview > ul,
.artifact-archive-list {
  margin: 0;
  padding: 8px 10px;
  list-style: none;
}

.artifact-card-preview li,
.artifact-archive-list li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 0;
  border-bottom: 1px solid #ece9e6;
  color: #45413e;
  font-size: 11px;
}

.artifact-card-preview li span,
.artifact-archive-list li span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.artifact-card-preview li small,
.artifact-archive-list li small {
  flex: none;
  color: #817b76;
}

.artifact-more { color: #77726e !important; }

.artifact-generic-preview {
  display: grid;
  place-items: center;
  height: 100%;
  color: #aaa5a0;
}

.artifact-generic-preview span {
  font-size: 26px;
  font-weight: 800;
}

.artifact-modal-backdrop {
  position: fixed;
  z-index: 1200;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(24 22 20 / 55%);
}

.artifact-modal {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  width: min(1040px, 94vw);
  height: min(780px, 90vh);
  overflow: hidden;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 24px 64px rgb(0 0 0 / 24%);
}

.artifact-modal > header {
  min-height: 64px;
  padding: 10px 16px;
  border-bottom: 1px solid #e4e1de;
}

.artifact-modal-body {
  min-height: 0;
  overflow: auto;
  padding: 16px;
  background: #f4f3f2;
}

.artifact-modal-body > iframe {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 4px;
  background: #fff;
}

.artifact-modal-body > pre {
  min-height: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 20px;
  border-radius: 4px;
  background: #fff;
  color: #302d2a;
  font: 13px/1.65 ui-monospace, SFMono-Regular, Consolas, monospace;
  white-space: pre-wrap;
}

.artifact-table-large {
  min-width: 720px;
  height: auto;
  min-height: 100%;
}

.artifact-table-large table { font-size: 12px; }
.artifact-table-large th,
.artifact-table-large td { padding: 7px 10px; }

.artifact-archive-list {
  max-width: 760px;
  margin: 0 auto;
  border-radius: 4px;
  background: #fff;
}

.artifact-archive-list li { padding: 10px 12px; font-size: 13px; }

@media (max-width: 900px) {
  .artifact-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 600px) {
  .artifact-grid { grid-template-columns: minmax(0, 1fr); }
  .artifact-card { height: 220px; }
  .artifact-card-preview { height: 148px; }
  .artifact-modal-backdrop { padding: 0; }
  .artifact-modal { width: 100vw; height: 100vh; border-radius: 0; }
}
</style>
