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
      element.setAttribute("aria-label", decodeURIComponent(element.dataset.echartLabel || "数据图表"));
      const chart = echarts.init(element, null, { renderer: "canvas" });
      chart.setOption(chartOption(spec), { notMerge: true });
      state.charts.set(element, { chart, encoded });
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
