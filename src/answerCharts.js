import { marked } from "marked";
import DOMPurify from "dompurify";

const CHART_LANGUAGES = new Set(["chart", "echart", "echarts"]);
const CHART_COMPATIBLE_LANGUAGES = new Set(["", "json", "application/json"]);
const MAX_CHART_SOURCE_LENGTH = 50000;
const MAX_CATEGORIES = 100;
const MAX_SERIES = 8;
const MAX_PIE_ITEMS = 24;
const chartRenderVersions = new WeakMap();
let chartRuntimePromise = null;

function textValue(value, maxLength = 80) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function numberValue(value) {
  if (value === null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeCartesianSpec(source, type) {
  if (!Array.isArray(source.xAxis) || !source.xAxis.length || source.xAxis.length > MAX_CATEGORIES) return null;
  if (!Array.isArray(source.series) || !source.series.length || source.series.length > MAX_SERIES) return null;

  const xAxis = source.xAxis.map((item) => textValue(String(item), 60));
  if (xAxis.some((item) => !item)) return null;

  const series = [];
  for (const item of source.series) {
    if (!item || typeof item !== "object" || Array.isArray(item) || !Array.isArray(item.data)) return null;
    if (item.data.length !== xAxis.length) return null;
    const data = item.data.map(numberValue);
    if (data.every((value) => value === null)) return null;
    series.push({
      name: textValue(item.name, 60) || `系列 ${series.length + 1}`,
      data
    });
  }

  return {
    type,
    title: textValue(source.title, 120),
    unit: textValue(source.unit, 30),
    xAxis,
    series,
    horizontal: type === "bar" && source.horizontal === true,
    stacked: source.stacked === true,
    smooth: type === "line" && source.smooth === true
  };
}

function normalizePieSpec(source) {
  if (!Array.isArray(source.data) || source.data.length < 2 || source.data.length > MAX_PIE_ITEMS) return null;
  const data = [];
  for (const item of source.data) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const name = textValue(item.name, 60);
    const value = numberValue(item.value);
    if (!name || value === null || value < 0) return null;
    data.push({ name, value });
  }
  if (!data.some((item) => item.value > 0)) return null;
  return {
    type: "pie",
    title: textValue(source.title, 120),
    unit: textValue(source.unit, 30),
    data
  };
}

export function parseChartSpec(rawSource) {
  const raw = String(rawSource || "").trim();
  if (!raw || raw.length > MAX_CHART_SOURCE_LENGTH) return null;
  try {
    const source = JSON.parse(raw);
    if (!source || typeof source !== "object" || Array.isArray(source)) return null;
    const type = textValue(source.type, 20).toLowerCase();
    if (type === "bar" || type === "line") return normalizeCartesianSpec(source, type);
    if (type === "pie") return normalizePieSpec(source);
  } catch {
    return null;
  }
  return null;
}

function chartPlaceholder(spec) {
  const encoded = encodeURIComponent(JSON.stringify(spec));
  const typeLabel = spec.type === "bar" ? "柱状图" : spec.type === "line" ? "折线图" : "饼图";
  const label = encodeURIComponent(spec.title ? `${spec.title}，${typeLabel}` : typeLabel);
  return `<div class="answer-chart" data-echart-spec="${encoded}" data-echart-label="${label}" role="group"><span>图表将在回答完成后显示</span></div>`;
}

const fallbackRenderer = new marked.Renderer();
const answerRenderer = new marked.Renderer();
export function renderChartCode(token) {
  const language = String(token.lang || "").trim().split(/\s+/, 1)[0].toLowerCase();
  const spec = parseChartSpec(token.text);
  if (!CHART_LANGUAGES.has(language)) {
    return spec && CHART_COMPATIBLE_LANGUAGES.has(language) ? chartPlaceholder(spec) : fallbackRenderer.code(token);
  }
  if (!spec) {
    return '<div class="answer-chart-error" role="note">图表数据格式无效，请参考正文中的数据与结论。</div>';
  }
  return chartPlaceholder(spec);
}
answerRenderer.code = renderChartCode;

export function renderAnswerMarkdown(text) {
  const html = marked.parse(text || "", { gfm: true, breaks: true, renderer: answerRenderer });
  return DOMPurify.sanitize(html, { ADD_ATTR: ["data-echart-spec", "data-echart-label"] });
}

export function answerChartSpecs(text) {
  const specs = [];
  const visit = (tokens) => {
    for (const token of Array.isArray(tokens) ? tokens : []) {
      if (token?.type === "code") {
        const language = String(token.lang || "").trim().split(/\s+/, 1)[0].toLowerCase();
        const spec = parseChartSpec(token.text);
        if (spec && (CHART_LANGUAGES.has(language) || CHART_COMPATIBLE_LANGUAGES.has(language))) specs.push(spec);
      }
      if (Array.isArray(token?.tokens)) visit(token.tokens);
      if (Array.isArray(token?.items)) visit(token.items);
    }
  };
  visit(marked.lexer(String(text || ""), { gfm: true }));
  return specs;
}

export async function exportAnswerChartPngs(text) {
  const specs = answerChartSpecs(text);
  if (!specs.length) return [];
  const runtime = await import("./answerChartRuntime");
  const files = [];
  for (const spec of specs) files.push(await runtime.exportAnswerChartPng(spec));
  return files;
}

export function renderAnswerCharts(root) {
  if (!root) return;
  if (!root.querySelector(".answer-chart[data-echart-spec]")) {
    disposeAnswerCharts(root);
    return;
  }
  const version = (chartRenderVersions.get(root) || 0) + 1;
  chartRenderVersions.set(root, version);
  chartRuntimePromise ||= import("./answerChartRuntime").catch(() => null);
  chartRuntimePromise.then((runtime) => {
    if (chartRenderVersions.get(root) !== version || !root.isConnected) return;
    if (!runtime) {
      for (const element of root.querySelectorAll(".answer-chart[data-echart-spec]")) {
        element.classList.add("is-invalid");
        element.textContent = "图表组件加载失败，请参考正文中的数据与结论。";
      }
      return;
    }
    runtime.renderAnswerCharts(root, parseChartSpec);
  });
}

export function disposeAnswerCharts(root) {
  if (!root) return;
  chartRenderVersions.set(root, (chartRenderVersions.get(root) || 0) + 1);
  chartRuntimePromise?.then((runtime) => runtime?.disposeAnswerCharts(root));
}
