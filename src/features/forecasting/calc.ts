import type { MonthlyPoint } from "./api";

export const MIN_HISTORY_MONTHS = 3;
export const MIN_SALES = 1;
export const MAX_CUSTOM_MONTHS = 600;

export const HORIZON_PRESETS: { id: string; months: number }[] = [
  { id: "6M", months: 6 },
  { id: "1Y", months: 12 },
  { id: "2Y", months: 24 },
  { id: "5Y", months: 60 },
  { id: "10Y", months: 120 },
];

// ── Month helpers ("YYYY-MM" <-> integer month index) ────

export function monthIndex(key: string): number {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  return year * 12 + (month - 1);
}

export function monthKey(index: number): string {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

// ── Target projection (§22) ──────────────────────────────

/**
 * values[k] = planned value k months after the plan started.
 * k = 0 is the initial investment. Each month the value grows by the
 * expected rate and the planned contribution is added at the end of the month.
 */
export function targetSeries(
  initial: number,
  monthlyContribution: number,
  monthlyGrowthPercent: number,
  months: number,
): number[] {
  const g = monthlyGrowthPercent / 100;
  const values = [initial];
  for (let k = 1; k <= months; k++) {
    values.push(values[k - 1] * (1 + g) + monthlyContribution);
  }
  return values;
}

// ── Historical trend (§23) ───────────────────────────────

/**
 * Return of each month, with contributions kept out of it (§19):
 * realized profit of the month / (value at the start of the month +
 * money deposited that month). Null when there was no capital to measure.
 */
export function monthlyRates(months: MonthlyPoint[]): (number | null)[] {
  return months.map((m, i) => {
    const start = i === 0 ? 0 : months[i - 1].portfolioValueEnd;
    const base = start + Math.max(m.netContribution, 0);
    return base > 0 ? m.realizedProfit / base : null;
  });
}

export type TrendFit =
  | { status: "insufficient"; observations: number; salesCount: number }
  | {
      status: "ok";
      /** Fraction per month, e.g. 0.024 = 2.4% */
      monthlyRate: number;
      /** Average net contribution of the months after the first one */
      averageContribution: number;
      observations: number;
      salesCount: number;
    };

/**
 * Least-squares fit of ln(performance index) against time. The index
 * compounds only the monthly returns, so deposits never count as gains.
 */
export function fitTrend(months: MonthlyPoint[]): TrendFit {
  const rates = monthlyRates(months);
  const firstValid = rates.findIndex((r) => r !== null);
  const salesCount = months.reduce((sum, m) => sum + m.salesCount, 0);
  const observations = firstValid === -1 ? 0 : months.length - firstValid;

  if (observations < MIN_HISTORY_MONTHS || salesCount < MIN_SALES) {
    return { status: "insufficient", observations, salesCount };
  }

  const xs: number[] = [0];
  const ys: number[] = [0];
  let logIndex = 0;
  for (let i = firstValid, step = 1; i < months.length; i++, step++) {
    const rate = Math.max(rates[i] ?? 0, -0.99);
    logIndex += Math.log(1 + rate);
    xs.push(step);
    ys.push(logIndex);
  }

  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let k = 0; k < n; k++) {
    num += (xs[k] - meanX) * (ys[k] - meanY);
    den += (xs[k] - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;

  const later = months.slice(1);
  const averageContribution =
    later.length > 0 ? later.reduce((s, m) => s + m.netContribution, 0) / later.length : 0;

  return {
    status: "ok",
    monthlyRate: Math.exp(slope) - 1,
    averageContribution,
    observations,
    salesCount,
  };
}

/** values[h] = projected value h months from now (h = 0 is the current value). */
export function projectTrend(
  currentValue: number,
  monthlyRate: number,
  monthlyContribution: number,
  months: number,
): number[] {
  const values = [currentValue];
  for (let h = 1; h <= months; h++) {
    values.push(values[h - 1] * (1 + monthlyRate) + monthlyContribution);
  }
  return values;
}

// ── Alignment (§26, §27) ─────────────────────────────────

export type Standing = "above" | "on" | "slightly-below" | "below";

export const STANDING_LABEL: Record<Standing, string> = {
  above: "Above target",
  on: "On target",
  "slightly-below": "Slightly below target",
  below: "Below target",
};

/** ratio = what you have / what the plan says. Not a probability. */
export function classifyRatio(ratio: number): Standing {
  if (ratio >= 1) return "above";
  if (ratio >= 0.9) return "on";
  if (ratio >= 0.7) return "slightly-below";
  return "below";
}

// ── Horizons (§29) ───────────────────────────────────────

/** Rows for the comparison table: every preset up to the selected horizon. */
export function tableMilestones(selected: number): number[] {
  const all: number[] = HORIZON_PRESETS.map((p) => p.months).filter((m) => m <= selected);
  if (!all.includes(selected)) {
    all.push(selected);
  }
  return all;
}

export function horizonLabel(months: number): string {
  if (months % 12 === 0) {
    const years = months / 12;
    return years === 1 ? "1 year" : `${years} years`;
  }
  return months === 1 ? "1 month" : `${months} months`;
}