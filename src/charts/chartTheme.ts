// Mirrors the theme tokens in src/App.css. ECharts draws on a canvas and
// can't read Tailwind classes, so keep these in sync with that file.
export const CHART_COLORS = {
  card: "#191d26",
  border: "#262b36",
  foreground: "#edeef2",
  muted: "#8b90a0",
  brand: "#6e5bff",
  info: "#22d3ee",
  forecast: "#a78bfa",
} as const;