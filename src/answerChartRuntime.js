import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart } from "echarts/charts";
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([
  AriaComponent,
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer
]);

const CHART_COLORS = ["#1677a8", "#1f8a70", "#d48806", "#c2415d", "#6b62b5", "#64748b", "#0f766e", "#b45309"];
const CHART_FONT_FAMILY = '"Alibaba PuHuiTi", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const chartRoots = new WeakMap();
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

function chartDownloadName(spec) {
  const title = String(spec.title || "TL-Agent 图表")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 80);
  return `${title || "TL-Agent 图表"}.png`;
}

function renderedChartCanvas(chart) {
  return chart.getRenderedCanvas({ pixelRatio: 2, backgroundColor: "#ffffff" });
}

function downloadChart(chart, spec) {
  const canvas = renderedChartCanvas(chart);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = chartDownloadName(spec);
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 0);
  }, "image/png");
}

export async function exportAnswerChartPng(spec) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:760px;height:480px;pointer-events:none";
  document.body.appendChild(host);
  const chart = echarts.init(host, null, { renderer: "canvas", width: 760, height: 480 });
  try {
    chart.setOption(chartOption(spec), { notMerge: true });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const dataUrl = renderedChartCanvas(chart).toDataURL("image/png");
    if (!dataUrl.startsWith("data:image/png;base64,") || dataUrl.length > 2_800_000) {
      throw new Error("图表 PNG 生成失败或超过 2 MB");
    }
    return { filename: chartDownloadName(spec), data_url: dataUrl };
  } finally {
    chart.dispose();
    host.remove();
  }
}

function createDownloadButton(chart, spec) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "answer-chart-download";
  button.title = "下载图表 PNG";
  button.setAttribute("aria-label", `下载${spec.title || "图表"} PNG`);

  const icon = document.createElementNS(SVG_NAMESPACE, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NAMESPACE, "path");
  path.setAttribute("d", "M12 3v12m0 0 4-4m-4 4-4-4M5 20h14");
  icon.appendChild(path);
  button.appendChild(icon);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    downloadChart(chart, spec);
  });
  return button;
}

function commonOption(spec) {
  return {
    animationDuration: 420,
    aria: { enabled: true, decal: { show: false } },
    color: CHART_COLORS,
    textStyle: {
      color: "#344054",
      fontFamily: CHART_FONT_FAMILY,
      fontSize: 13,
      fontWeight: 500
    },
    title: spec.title
      ? { text: spec.title, left: 12, top: 10, textStyle: { color: "#172b3f", fontSize: 16, fontWeight: 700 } }
      : undefined,
    tooltip: {
      trigger: spec.type === "pie" ? "item" : "axis",
      confine: true,
      textStyle: { color: "#344054", fontFamily: CHART_FONT_FAMILY, fontSize: 13, fontWeight: 500 }
    },
    legend: {
      left: "center",
      bottom: 8,
      type: "scroll",
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { color: "#475467", fontFamily: CHART_FONT_FAMILY, fontSize: 13, fontWeight: 600 }
    },
    backgroundColor: "transparent"
  };
}

function chartOption(spec) {
  const common = commonOption(spec);
  if (spec.type === "pie") {
    return {
      ...common,
      series: [{
        type: "pie",
        name: spec.unit || spec.title || "占比",
        radius: ["38%", "68%"],
        center: ["50%", "48%"],
        avoidLabelOverlap: true,
        data: spec.data,
        label: { formatter: "{b}\n{d}%", color: "#344054", fontSize: 13, fontWeight: 600 },
        emphasis: { scaleSize: 6 }
      }]
    };
  }

  const categoryAxis = {
    type: "category",
    data: spec.xAxis,
    axisLabel: { color: "#475467", fontSize: 13, fontWeight: 600, hideOverlap: true },
    axisLine: { lineStyle: { color: "#d0d5dd" } },
    axisTick: { alignWithLabel: true }
  };
  const valueAxis = {
    type: "value",
    name: spec.unit,
    nameTextStyle: { color: "#475467", fontSize: 12, fontWeight: 600 },
    axisLabel: { color: "#475467", fontSize: 13, fontWeight: 600 },
    splitLine: { lineStyle: { color: "#e8edf2" } }
  };
  const series = spec.series.map((item) => ({
    type: spec.type,
    name: item.name,
    data: item.data,
    stack: spec.stacked ? "total" : undefined,
    smooth: spec.smooth,
    connectNulls: false,
    barMaxWidth: 42,
    symbolSize: 7,
    emphasis: { focus: "series" }
  }));
  return {
    ...common,
    grid: { top: spec.title ? 56 : 26, right: 24, bottom: 58, left: 20, containLabel: true },
    xAxis: spec.horizontal ? valueAxis : categoryAxis,
    yAxis: spec.horizontal ? categoryAxis : valueAxis,
    series
  };
}

function createRootState(root) {
  const state = {
    charts: new Map(),
    observer: new ResizeObserver((entries) => {
      for (const entry of entries) state.charts.get(entry.target)?.chart.resize();
    })
  };
  chartRoots.set(root, state);
  return state;
}

function disposeRecord(state, element) {
  const record = state.charts.get(element);
  if (!record) return;
  state.observer.unobserve(element);
  record.chart.dispose();
  state.charts.delete(element);
}

export function renderAnswerCharts(root, parseChartSpec) {
  const state = chartRoots.get(root) || createRootState(root);
  const elements = new Set(root.querySelectorAll(".answer-chart[data-echart-spec]"));

  for (const element of state.charts.keys()) {
    if (!elements.has(element)) disposeRecord(state, element);
  }

  for (const element of elements) {
    const encoded = element.dataset.echartSpec || "";
    const existing = state.charts.get(element);
    if (existing?.encoded === encoded) continue;
    if (existing) disposeRecord(state, element);
    try {
      const spec = parseChartSpec(decodeURIComponent(encoded));
      if (!spec) throw new Error("invalid chart spec");
      element.replaceChildren();
      const label = decodeURIComponent(element.dataset.echartLabel || "数据图表");
      element.setAttribute("aria-label", label);
      const chartHost = document.createElement("div");
      chartHost.className = "answer-chart-canvas";
      chartHost.setAttribute("role", "img");
      chartHost.setAttribute("aria-label", label);
      element.appendChild(chartHost);
      const chart = echarts.init(chartHost, null, { renderer: "canvas" });
      chart.setOption(chartOption(spec), { notMerge: true });
      element.appendChild(createDownloadButton(chart, spec));
      state.charts.set(element, { chart, encoded, chartHost });
      state.observer.observe(element);
    } catch {
      element.classList.add("is-invalid");
      element.textContent = "图表渲染失败，请参考正文中的数据与结论。";
    }
  }
}

export function disposeAnswerCharts(root) {
  const state = chartRoots.get(root);
  if (!state) return;
  for (const element of [...state.charts.keys()]) disposeRecord(state, element);
  state.observer.disconnect();
  chartRoots.delete(root);
}
