import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { LineChart as EchartsLine } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsOption } from "echarts";
import { CHART_COLORS } from "./chartTheme";

echarts.use([EchartsLine, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

export interface ChartSeries {
  name: string;
  color: string;
  data: (number | null)[];
  dashed?: boolean;
  width?: number;
}

interface LineChartProps {
  categories: string[];
  series: ChartSeries[];
  formatValue: (n: number) => string;
  formatAxis: (n: number) => string;
  height?: number;
}

export default function LineChart({
  categories,
  series,
  formatValue,
  formatAxis,
  height = 340,
}: LineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof echarts.init> | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el);
    chartRef.current = chart;
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(el);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const option: EChartsOption = {
      animationDuration: 500,
      grid: { left: 8, right: 16, top: 40, bottom: 8, containLabel: true },
      legend: {
        top: 0,
        icon: "roundRect",
        textStyle: { color: CHART_COLORS.muted, fontSize: 12 },
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: CHART_COLORS.card,
        borderColor: CHART_COLORS.border,
        textStyle: { color: CHART_COLORS.foreground, fontSize: 12 },
        valueFormatter: (value) => (typeof value === "number" ? formatValue(value) : "—"),
      },
      xAxis: {
        type: "category",
        data: categories,
        boundaryGap: false,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: CHART_COLORS.border } },
        axisLabel: { color: CHART_COLORS.muted, hideOverlap: true },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: CHART_COLORS.muted, formatter: (value: number) => formatAxis(value) },
        splitLine: { lineStyle: { color: CHART_COLORS.border, type: "dashed" } },
      },
      series: series.map((s) => ({
        name: s.name,
        type: "line" as const,
        data: s.data,
        showSymbol: false,
        connectNulls: false,
        lineStyle: {
          color: s.color,
          width: s.width ?? 2,
          type: s.dashed ? ("dashed" as const) : ("solid" as const),
        },
        itemStyle: { color: s.color },
      })),
    };
    chartRef.current?.setOption(option, { replaceMerge: ["series"] });
  }, [categories, series, formatValue, formatAxis]);

  return <div ref={containerRef} style={{ width: "100%", height }} />;
}