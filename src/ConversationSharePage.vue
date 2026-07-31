<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { fetchPublicConversationShare } from "./api/runsClient";
import { disposeAnswerCharts, renderAnswerCharts, renderAnswerMarkdown } from "./answerCharts";
import workbuddyMark from "./assets/workbuddy-mark.svg";

const share = ref(null);
const loading = ref(true);
const gone = ref(false);
const error = ref("");
const token = decodeURIComponent(window.location.pathname.match(/^\/share\/([^/]+)\/?$/)?.[1] || "");
const previousTitle = document.title;

const vAnswerCharts = {
  mounted(element) {
    renderAnswerCharts(element);
  },
  updated(element) {
    renderAnswerCharts(element);
  },
  beforeUnmount(element) {
    disposeAnswerCharts(element);
  }
};

function formatDate(value, includeTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {})
  }).format(date);
}

function formatBytes(value) {
  const bytes = Number(value) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

onMounted(async () => {
  document.title = "分享对话 - TL-Agent";
  if (!token) {
    gone.value = true;
    loading.value = false;
    return;
  }
  try {
    share.value = await fetchPublicConversationShare(token);
  } catch (requestError) {
    if (requestError?.status === 410) gone.value = true;
    else error.value = "分享内容暂时无法加载，请稍后重试。";
  } finally {
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  document.title = previousTitle;
});
</script>

<template>
  <main class="public-share-page">
    <header class="public-share-brand">
      <div>
        <img :src="workbuddyMark" alt="" />
        <strong>TL-Agent</strong>
      </div>
    </header>

    <section v-if="loading" class="public-share-state" aria-live="polite">
      <span class="public-share-spinner" aria-hidden="true"></span>
      <p>正在加载分享内容</p>
    </section>

    <section v-else-if="gone" class="public-share-state">
      <div class="public-share-state-icon" aria-hidden="true">×</div>
      <h1>分享已失效</h1>
      <p>该链接已被撤销或已超过七天有效期。</p>
    </section>

    <section v-else-if="error" class="public-share-state">
      <div class="public-share-state-icon" aria-hidden="true">!</div>
      <h1>无法打开分享</h1>
      <p>{{ error }}</p>
    </section>

    <article v-else-if="share" class="public-share-content">
      <header class="public-share-heading">
        <p class="public-share-kicker">TL-Agent 对话分享</p>
        <h1>{{ share.title }}</h1>
        <div class="public-share-meta">
          <span class="public-share-avatar">{{ (share.owner_name || 'TL-Agent 用户').slice(0, 1) }}</span>
          <span>
            <strong>{{ share.owner_name }}</strong>
            <small>分享于 {{ formatDate(share.shared_at) }} · 有效期至 {{ formatDate(share.expires_at, true) }}</small>
          </span>
        </div>
      </header>

      <section
        v-for="turn in share.turns"
        :key="turn.index"
        class="public-share-turn"
      >
        <div v-if="turn.include_question !== false" class="public-share-question">{{ turn.user }}</div>
        <div v-if="turn.include_answer !== false" class="public-share-answer-head">
          <img :src="workbuddyMark" alt="" />
          <strong>TL-Agent</strong>
        </div>
        <div
          v-if="turn.include_answer !== false"
          v-answer-charts
          class="answer-md public-share-answer"
          v-html="renderAnswerMarkdown(turn.answer)"
        ></div>
        <div v-if="turn.include_answer !== false && turn.files?.length" class="public-share-files" aria-label="可下载文件">
          <a
            v-for="file in turn.files"
            :key="file.id"
            :href="file.download_url"
            :download="file.filename"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M5 21h14" />
            </svg>
            <span>{{ file.filename }}</span>
            <small>{{ formatBytes(file.bytes) }}</small>
          </a>
        </div>
      </section>
    </article>

    <footer class="public-share-footer">由 TL-Agent 生成并分享</footer>
  </main>
</template>

<style scoped>
.public-share-page {
  min-height: 100vh;
  color: #1f2937;
  background: #ffffff;
  font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.public-share-brand {
  height: 64px;
  border-bottom: 1px solid #e5e7eb;
}

.public-share-brand > div {
  display: flex;
  width: min(1040px, calc(100% - 40px));
  height: 100%;
  margin: 0 auto;
  align-items: center;
  gap: 10px;
  color: #111827;
}

.public-share-brand img,
.public-share-answer-head img {
  width: 28px;
  height: 28px;
  object-fit: contain;
}

.public-share-brand strong {
  font-size: 18px;
}

.public-share-content {
  width: min(1040px, calc(100% - 40px));
  margin: 0 auto;
  padding: 42px 0 72px;
}

.public-share-heading {
  padding-bottom: 32px;
  border-bottom: 1px solid #e5e7eb;
}

.public-share-kicker {
  margin: 0 0 8px;
  color: #667085;
  font-size: 13px;
}

.public-share-heading h1 {
  margin: 0;
  overflow-wrap: anywhere;
  color: #111827;
  font-size: 28px;
  line-height: 1.35;
  letter-spacing: 0;
}

.public-share-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}

.public-share-avatar {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  place-items: center;
  color: #ffffff;
  border-radius: 50%;
  background: #344054;
  font-weight: 700;
}

.public-share-meta > span:last-child {
  display: grid;
  gap: 2px;
}

.public-share-meta small {
  color: #667085;
  font-size: 12px;
}

.public-share-turn {
  padding: 34px 0;
  border-bottom: 1px solid #e5e7eb;
}

.public-share-question {
  width: fit-content;
  max-width: min(76%, 720px);
  margin-left: auto;
  padding: 10px 16px;
  overflow-wrap: anywhere;
  border-radius: 8px;
  background: #f3f4f6;
  line-height: 1.65;
  white-space: pre-wrap;
}

.public-share-answer-head {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 30px 0 14px;
  color: #111827;
}

.public-share-answer {
  max-width: 920px;
}

.public-share-files {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 18px;
}

.public-share-files a {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: 7px;
  color: #175cd3;
  font-size: 14px;
  text-decoration: none;
}

.public-share-files a:hover span {
  text-decoration: underline;
}

.public-share-files svg {
  width: 17px;
  height: 17px;
  flex: 0 0 17px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.public-share-files span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.public-share-files small {
  flex: 0 0 auto;
  color: #98a2b3;
}

.public-share-state {
  display: grid;
  min-height: calc(100vh - 130px);
  padding: 32px;
  align-content: center;
  justify-items: center;
  text-align: center;
}

.public-share-state h1,
.public-share-state p {
  margin: 0;
}

.public-share-state h1 {
  margin-top: 16px;
  font-size: 24px;
}

.public-share-state p {
  margin-top: 8px;
  color: #667085;
}

.public-share-state-icon {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  color: #667085;
  border: 1px solid #d0d5dd;
  border-radius: 50%;
  font-size: 22px;
}

.public-share-spinner {
  width: 28px;
  height: 28px;
  border: 2px solid #d0d5dd;
  border-top-color: #344054;
  border-radius: 50%;
  animation: public-share-spin 700ms linear infinite;
}

.public-share-footer {
  padding: 20px;
  color: #98a2b3;
  text-align: center;
  font-size: 12px;
}

@keyframes public-share-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 640px) {
  .public-share-content {
    width: min(100% - 28px, 1040px);
    padding-top: 28px;
  }

  .public-share-heading h1 {
    font-size: 23px;
  }

  .public-share-meta {
    align-items: flex-start;
  }

  .public-share-meta small {
    display: block;
    line-height: 1.6;
  }

  .public-share-question {
    max-width: 90%;
  }
}
</style>
